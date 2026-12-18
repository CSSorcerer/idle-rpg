import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';
import type { Camera, DirectionalLight, Scene } from 'three';
import { QUALITY_PRESETS, type QualityLevel } from './QualitySettings';
import { PostFx, PostFxSwitch, type PostFxMode } from './PostFx';
import type { GradeDef } from '../data/arenas';

/** Kalite → post-fx modu (null = composer yok). */
export function postFxMode(level: QualityLevel): PostFxMode | null {
  const p = QUALITY_PRESETS[level];
  return p.bloom ? 'bloom' : p.grade ? 'grade' : null;
}

/**
 * low'da (composer yok) vinyet: tuvalin üstünde CSS radyal gradyan katmanı (GPU kompozitörü; WebGL maliyeti 0).
 * Görünürlük + renk/şiddet `GradeDef`ten. Saf fonksiyon → test edilebilir.
 */
export function cssVignette(g: GradeDef): string {
  const c = g.vignetteColor;
  const rgb = `${(c >> 16) & 255},${(c >> 8) & 255},${c & 255}`;
  const a = Math.max(0, Math.min(1, g.vignette));
  return `radial-gradient(ellipse 120% 85% at 50% 48%, rgba(${rgb},0) 45%, rgba(${rgb},${(a * 0.55).toFixed(3)}) 78%, rgba(${rgb},${(a * 0.95).toFixed(3)}) 112%)`;
}

/** WebGL2 renderer sarmalayıcı: resize, renk uzayı, tone mapping, kalite. */
export class Renderer {
  readonly three: WebGLRenderer;
  private quality: QualityLevel;
  private readonly shadowLights = new Set<DirectionalLight>();
  private readonly canvas: HTMLCanvasElement;
  private camera: (Camera & { aspect?: number; updateProjectionMatrix?: () => void }) | null = null;
  /** Post-fx (Görev 15 + aşama 1): medium = derecelendirme, high = bloom + derecelendirme, low = yok. */
  readonly post: PostFxSwitch<PostFx>;
  private grade: GradeDef | null = null;
  /** low'da CSS vinyet katmanı (tuvalin hemen üstünde, dokunmayı engellemez). */
  private readonly vignetteEl: HTMLDivElement | null;

  constructor(canvas: HTMLCanvasElement, quality: QualityLevel) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 desteklenmiyor');
    this.canvas = canvas;
    this.three = new WebGLRenderer({ canvas, context: gl });
    this.three.outputColorSpace = SRGBColorSpace;
    this.three.toneMapping = ACESFilmicToneMapping;
    this.three.toneMappingExposure = 1;
    this.three.shadowMap.type = PCFSoftShadowMap;
    // Composer karede birden çok render yapar → istatistikleri kare başında elle sıfırla (dc/tri tüm geçişlerin toplamı).
    this.three.info.autoReset = false;
    this.quality = quality;
    this.post = new PostFxSwitch((mode) => {
      const fx = new PostFx(this.three, mode);
      if (this.grade) fx.setGrade(this.grade);
      return fx;
    });
    this.vignetteEl = typeof document !== 'undefined' ? document.createElement('div') : null;
    if (this.vignetteEl) {
      this.vignetteEl.id = 'vignette';
      this.vignetteEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none;';
      canvas.after(this.vignetteEl);
    }
    this.applyQuality();
    window.addEventListener('resize', this.resize);
  }

  get level(): QualityLevel {
    return this.quality;
  }

  /** Kalite değişince gölge haritası boyutu güncellenecek ışıkları kaydeder. */
  addShadowLight(light: DirectionalLight): void {
    this.shadowLights.add(light);
    this.applyShadow(light);
  }

  setCamera(camera: Camera & { aspect?: number; updateProjectionMatrix?: () => void }): void {
    this.camera = camera;
    this.resize();
  }

  setQuality(level: QualityLevel): void {
    if (level === this.quality) return;
    this.quality = level;
    this.applyQuality();
  }

  /** Composer etkin mi (high). */
  get postFx(): PostFx | null {
    return this.post.instance;
  }

  /** Arena ışık/renk ayarı (Görev 15): pozlama tüm kalitelerde, gerisi post-fx'te. */
  setGrade(g: GradeDef): void {
    this.grade = g;
    this.three.toneMappingExposure = g.exposure;
    this.post.instance?.setGrade(g);
    this.syncVignette();
  }

  render(scene: Scene, camera: Camera, dt?: number): void {
    this.three.info.reset();
    const fx = this.post.instance;
    if (fx) fx.render(scene, camera, dt);
    else this.three.render(scene, camera);
  }

  dispose(): void {
    this.post.dispose();
    this.vignetteEl?.remove();
    window.removeEventListener('resize', this.resize);
    this.three.dispose();
  }

  private applyQuality(): void {
    const p = QUALITY_PRESETS[this.quality];
    this.three.setPixelRatio(p.pixelRatio(window.devicePixelRatio || 1));
    this.three.shadowMap.enabled = p.shadowMapSize > 0;
    // Gölge aç/kapa malzemelerin yeniden derlenmesini gerektirir.
    this.three.shadowMap.needsUpdate = true;
    for (const l of this.shadowLights) this.applyShadow(l);
    this.post.sync(postFxMode(this.quality));
    this.syncVignette();
    this.resize();
  }

  /** CSS vinyet yalnız composer yokken (low). */
  private syncVignette(): void {
    const el = this.vignetteEl;
    if (!el) return;
    const on = !this.post.instance && !!this.grade && this.grade.vignette > 0;
    el.style.display = on ? 'block' : 'none';
    if (on) el.style.background = cssVignette(this.grade!);
  }

  private applyShadow(light: DirectionalLight): void {
    const size = QUALITY_PRESETS[this.quality].shadowMapSize;
    light.castShadow = size > 0;
    if (size > 0 && light.shadow.mapSize.x !== size) {
      light.shadow.mapSize.set(size, size);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
  }

  private readonly resize = (): void => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.three.setSize(w, h, false);
    this.post.instance?.setSize(w, h, this.three.getPixelRatio());
    const cam = this.camera;
    if (cam && cam.aspect !== undefined && cam.updateProjectionMatrix) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
  };
}
