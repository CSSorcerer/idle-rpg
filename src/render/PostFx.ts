/**
 * Post-fx (Görev 15 → Görsel kalite aşama 1, TD-10). Zincir: RenderPass (doğrudan HDR yarı-float hedef, MSAA)
 * → [yalnız high: UnrealBloomPass (eşikli; dahili mip zinciri yarım çözünürlükten başlar)] → tek birleşik
 * derecelendirme + çıkış geçişi: doğrusal HDR'de kontrast/doygunluk/ton → ACES (pozlama) → görüntü uzayında
 * lift/gamma/gain (soğuk gölge, sıcak parlak) + vinyet → sRGB → film grain. Eski ayrı OutputPass yok (bir tam
 * ekran geçiş tasarrufu). `medium` = bloom'suz zincir, `low` = composer yok (doğrudan render + CSS vinyet,
 * `Renderer`). Kalite değişiminde `PostFxSwitch` kurar/söker/değiştirir (sızıntı yok).
 * Toplamsal efektler (`toneMapped: false`, Görev 14) HDR değerleriyle eşiği aşar → bloom'dan faydalanır.
 */
import { Color, HalfFloatType, Vector2, Vector3, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { Pass } from 'three/addons/postprocessing/Pass.js';
import type { GradeDef } from '../data/arenas';
import { POST_FX } from '../data/presentation';

export type PostFxMode = 'grade' | 'bloom';

/** Derecelendirme + çıkış shader'ı (test: uniform adları/aralıklar). */
export const GradeOutputShader = {
  name: 'GradeOutputShader',
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uTint: { value: new Color(1, 1, 1) },
    uVignette: { value: 0 },
    uVignetteColor: { value: new Color(0, 0, 0) },
    uAspect: { value: 1 },
    uLift: { value: new Vector3(0, 0, 0) },
    uGamma: { value: new Vector3(1, 1, 1) },
    uGain: { value: new Vector3(1, 1, 1) },
    uGrain: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    #include <common>
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uTint;
    uniform float uVignette;
    uniform vec3 uVignetteColor;
    uniform float uAspect;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    // three'nin ACESFilmicToneMapping'i ile aynı (OutputPass eşdeğeri).
    vec3 gradeRRT(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }
    vec3 gradeAces(vec3 color) {
      const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      color = gradeRRT(color);
      color = ACESOutputMat * color;
      return saturate(color);
    }
    vec3 toSRGB(vec3 c) {
      return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
    }

    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = max(src.rgb, vec3(0.0));
      // Doğrusal HDR: kontrast (orta gri 0.18 etrafında üs), doygunluk, ton.
      c = 0.18 * pow(c / 0.18 + 1e-5, vec3(uContrast));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation) * uTint;
      c = gradeAces(c);
      // Görüntü uzayı (0..1): lift/gamma/gain.
      c = uGain * (c + uLift * (1.0 - c));
      c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
      // Vinyet: en-boy düzeltilmiş merkez uzaklığı (portrede dikey eksen uzun).
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
      float v = smoothstep(0.32, 1.25, length(d)) * uVignette;
      c = mix(c, uVignetteColor, v);
      c = toSRGB(saturate(c));
      // Film grain: orta tonlarda en belirgin, zamanla değişen hash (tek örnek).
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime * 7.31) * 97.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c += g * uGrain * (1.0 - abs(lum * 2.0 - 1.0) * 0.6);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class PostFx {
  readonly composer: EffectComposer;
  readonly renderPass: RenderPass;
  /** Yalnız `bloom` modunda (high). */
  readonly bloom: UnrealBloomPass | null;
  readonly grade: ShaderPass;
  private readonly passes: Pass[];
  private time = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    readonly mode: PostFxMode = 'bloom',
    msaa: number = POST_FX.msaa,
  ) {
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
    this.bloom = mode === 'bloom' ? new UnrealBloomPass(new Vector2(Math.max(1, size.x), Math.max(1, size.y)), B.strength, B.radius, B.threshold) : null;
    this.grade = new ShaderPass(GradeOutputShader);
    // Ton eşleme + sRGB bu geçişin kendi kodunda (three ön ekinin ikinci kez eklemesini önle).
    this.grade.material.toneMapped = false;
    this.passes = this.bloom ? [this.renderPass, this.bloom, this.grade] : [this.renderPass, this.grade];
    for (const p of this.passes) this.composer.addPass(p);
    this.updateAspect(size.x, size.y);
  }

  /** Arena derecelendirmesi (pozlama renderer'dan her karede okunur). */
  setGrade(g: GradeDef): void {
    if (this.bloom) this.bloom.strength = POST_FX.bloom.strength * g.bloom;
    const u = this.grade.uniforms;
    u['uSaturation']!.value = g.saturation;
    u['uContrast']!.value = g.contrast;
    (u['uTint']!.value as Color).set(g.tint);
    u['uVignette']!.value = g.vignette;
    (u['uVignetteColor']!.value as Color).set(g.vignetteColor);
    (u['uLift']!.value as Vector3).fromArray(g.lift);
    (u['uGamma']!.value as Vector3).fromArray(g.gamma);
    (u['uGain']!.value as Vector3).fromArray(g.gain);
    u['uGrain']!.value = g.grain;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.updateAspect(width, height);
  }

  render(scene: Scene, camera: Camera, dt?: number): void {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.time += dt ?? 0;
    const u = this.grade.uniforms;
    u['uExposure']!.value = this.renderer.toneMappingExposure;
    u['uTime']!.value = this.time;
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

/**
 * Kaliteye göre composer'ı kurar/söker/değiştirir (TD-10). Anahtar (mod) değişirse eskisi dispose edilip yenisi
 * kurulur; null → yok. Fabrika enjekte edilir → WebGL'siz test edilebilir.
 */
export class PostFxSwitch<T extends { dispose(): void }, K = PostFxMode> {
  private current: T | null = null;
  private key: K | null = null;
  created = 0;
  disposed = 0;

  constructor(private readonly factory: (key: K) => T) {}

  get instance(): T | null {
    return this.current;
  }

  get mode(): K | null {
    return this.key;
  }

  /** key → yoksa ya da farklıysa (yeniden) kur; null → varsa dispose et. Döner: etkin örnek (yoksa null). */
  sync(key: K | null): T | null {
    if (key === this.key) return this.current;
    if (this.current) {
      this.current.dispose();
      this.current = null;
      this.disposed++;
    }
    this.key = key;
    if (key !== null) {
      this.current = this.factory(key);
      this.created++;
    }
    return this.current;
  }

  dispose(): void {
    this.sync(null);
  }
}
