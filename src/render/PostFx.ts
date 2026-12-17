/**
 * Post-fx (Görev 15, TD-10): yalnız `high` kalitede. Zincir: RenderPass (doğrudan HDR yarı-float hedef, MSAA)
 * → UnrealBloomPass (eşikli; dahili mip zinciri yarım çözünürlükten başlar) → derecelendirme (vinyet, doygunluk,
 * kontrast, renk tonu — doğrusal HDR'de) → OutputPass (ACES ton eşleme + sRGB). `low/medium`'da composer
 * yoktur (doğrudan render); kalite değişiminde `PostFxSwitch` kurar/söker (sızıntı yok).
 * Toplamsal efektler (`toneMapped: false`, Görev 14) HDR değerleriyle eşiği aşar → bloom'dan faydalanır.
 */
import { Color, HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Pass } from 'three/addons/postprocessing/Pass.js';
import type { GradeDef } from '../data/arenas';
import { POST_FX } from '../data/presentation';

const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uTint: { value: new Color(1, 1, 1) },
    uVignette: { value: 0 },
    uVignetteColor: { value: new Color(0, 0, 0) },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform vec3 uVignetteColor;
    uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = max(src.rgb, vec3(0.0));
      // Kontrast: doğrusal orta gri (0.18) etrafında üs (HDR'de güvenli).
      c = 0.18 * pow(c / 0.18 + 1e-5, vec3(uContrast));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation) * uTint;
      // Vinyet: en-boy düzeltilmiş merkez uzaklığı (portrede dikey eksen uzun).
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
      float v = smoothstep(0.45, 1.35, length(d)) * uVignette;
      c = mix(c, uVignetteColor, v);
      gl_FragColor = vec4(c, src.a);
    }`,
};

export class PostFx {
  readonly composer: EffectComposer;
  readonly renderPass: RenderPass;
  readonly bloom: UnrealBloomPass;
  readonly grade: ShaderPass;
  readonly output: OutputPass;
  private readonly passes: Pass[];

  constructor(renderer: WebGLRenderer, msaa: number = POST_FX.msaa) {
    const size = renderer.getSize(new Vector2());
    const pr = renderer.getPixelRatio();
    const target = new WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), {
      type: HalfFloatType,
      samples: msaa,
    });
    target.texture.name = 'PostFx.rt';
    this.composer = new EffectComposer(renderer, target);
    // RenderPass sahne/kamera her karede `render()`'da verilir.
    this.renderPass = new RenderPass(null as unknown as Scene, null as unknown as Camera);
    const B = POST_FX.bloom;
    this.bloom = new UnrealBloomPass(new Vector2(Math.max(1, size.x), Math.max(1, size.y)), B.strength, B.radius, B.threshold);
    this.grade = new ShaderPass(GradeShader);
    this.output = new OutputPass();
    this.passes = [this.renderPass, this.bloom, this.grade, this.output];
    for (const p of this.passes) this.composer.addPass(p);
    this.updateAspect(size.x, size.y);
  }

  /** Arena derecelendirmesi (pozlama renderer'da; burada bloom/doygunluk/kontrast/ton/vinyet). */
  setGrade(g: GradeDef): void {
    this.bloom.strength = POST_FX.bloom.strength * g.bloom;
    const u = this.grade.uniforms;
    u['uSaturation']!.value = g.saturation;
    u['uContrast']!.value = g.contrast;
    (u['uTint']!.value as Color).set(g.tint);
    u['uVignette']!.value = g.vignette;
    (u['uVignetteColor']!.value as Color).set(g.vignetteColor);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.updateAspect(width, height);
  }

  render(scene: Scene, camera: Camera, dt?: number): void {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render(dt);
  }

  dispose(): void {
    for (const p of this.passes) p.dispose();
    this.composer.dispose();
  }

  private updateAspect(w: number, h: number): void {
    this.grade.uniforms['uAspect']!.value = h > 0 ? w / h : 1;
  }
}

/** Kaliteye göre composer'ı kurar/söker (TD-10). Fabrika enjekte edilir → WebGL'siz test edilebilir. */
export class PostFxSwitch<T extends { dispose(): void }> {
  private current: T | null = null;
  created = 0;
  disposed = 0;

  constructor(private readonly factory: () => T) {}

  get instance(): T | null {
    return this.current;
  }

  /** enabled → yoksa kur; değilse varsa dispose et. Döner: etkin örnek (yoksa null). */
  sync(enabled: boolean): T | null {
    if (enabled && !this.current) {
      this.current = this.factory();
      this.created++;
    } else if (!enabled && this.current) {
      this.current.dispose();
      this.current = null;
      this.disposed++;
    }
    return this.current;
  }

  dispose(): void {
    this.sync(false);
  }
}
