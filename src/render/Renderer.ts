import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';
import type { Camera, DirectionalLight, Scene } from 'three';
import { QUALITY_PRESETS, type QualityLevel } from './QualitySettings';

/** WebGL2 renderer sarmalayıcı: resize, renk uzayı, tone mapping, kalite. */
export class Renderer {
  readonly three: WebGLRenderer;
  private quality: QualityLevel;
  private readonly shadowLights = new Set<DirectionalLight>();
  private readonly canvas: HTMLCanvasElement;
  private camera: (Camera & { aspect?: number; updateProjectionMatrix?: () => void }) | null = null;

  constructor(canvas: HTMLCanvasElement, quality: QualityLevel) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 desteklenmiyor');
    this.canvas = canvas;
    this.three = new WebGLRenderer({ canvas, context: gl });
    this.three.outputColorSpace = SRGBColorSpace;
    this.three.toneMapping = ACESFilmicToneMapping;
    this.three.toneMappingExposure = 1;
    this.three.shadowMap.type = PCFSoftShadowMap;
    this.quality = quality;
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

  render(scene: Scene, camera: Camera): void {
    this.three.render(scene, camera);
  }

  dispose(): void {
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
    this.resize();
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
    const cam = this.camera;
    if (cam && cam.aspect !== undefined && cam.updateProjectionMatrix) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
  };
}
