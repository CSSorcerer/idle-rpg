/**
 * Kamera rig'i: hedefi yumuşak takip (üstel yaklaşma) + trauma tabanlı sarsıntı + sinematik ipuçları (Görev 15).
 * Sarsıntı `camera:shake`, sinematik `camera:cue` ile tetiklenir (ipucu tanımları `data/presentation`
 * `CAMERA_CUES`; zarf birikmiş süreye bağlı → kare hızından bağımsız). update() tahsissizdir.
 */
import { MathUtils, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { CameraRigDef } from '../data/arenas';
import { CAMERA_CUE_IDS, CAMERA_CUES, type CameraCueDef, type CameraCueId } from '../data/presentation';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';

const _target = new Vector3();
const _offset = new Vector3();
const _look = new Vector3();
const _up = new Vector3(0, 1, 0);
const _base = new Vector3();

const smooth = (x: number): number => x * x * (3 - 2 * x);

/** İpucu zarfı (0..1): yumuşak giriş → tutma → yumuşak çıkış; t ∉ [0, duration) → 0. */
export function cueEnvelope(def: CameraCueDef, t: number): number {
  if (!(t >= 0) || t >= def.duration) return 0;
  const a = def.attack > 0 ? smooth(Math.min(1, t / def.attack)) : 1;
  const r = def.release > 0 ? smooth(Math.min(1, (def.duration - t) / def.release)) : 1;
  return Math.min(a, r);
}

/** smooth(x) = e'nin tersi (ikiye bölme) — yeniden tetiklemede zarf sürekliliği. */
function invSmooth(e: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) * 0.5;
    if (smooth(m) < e) lo = m;
    else hi = m;
  }
  return (lo + hi) * 0.5;
}

interface CueState {
  readonly def: CameraCueDef;
  /** İpucundaki süre (sn); < 0 = etkin değil. */
  t: number;
  hasTarget: boolean;
  x: number;
  z: number;
}

export class CameraRig {
  /** Yumuşatılmış odak noktası (dünya). */
  readonly focus = new Vector3();
  /** Ofsetin hedef etrafındaki ek dönüşü (radyan) — debug/sinematik için. */
  yaw = 0;
  private target: Object3D | null = null;
  private _trauma = 0;
  private time = 0;
  private readonly unsubs: (() => void)[] = [];
  private readonly cues: Record<CameraCueId, CueState>;
  /** Son uygulanan sinematik değerleri (debug/smoke/test). */
  readonly cine = { weight: 0, zoom: 0, fov: 0, lift: 0, leanX: 0, leanZ: 0 };
  private appliedFov = 0;

  constructor(
    readonly camera: PerspectiveCamera,
    private def: CameraRigDef,
    bus?: EventBus<GameEvents>,
  ) {
    camera.fov = def.fov;
    camera.updateProjectionMatrix();
    this.appliedFov = def.fov;
    this.cues = {} as Record<CameraCueId, CueState>;
    for (const id of CAMERA_CUE_IDS) this.cues[id] = { def: CAMERA_CUES[id], t: -1, hasTarget: false, x: 0, z: 0 };
    if (bus) {
      this.unsubs.push(bus.on('camera:shake', (e) => this.shake(e.strength)));
      this.unsubs.push(bus.on('camera:cue', (e) => this.cue(e.cue, e.x, e.z)));
    }
  }

  /**
   * Sinematik ipucu oynat. (x, z) verilirse odak oraya `lean` oranında kayar. Aynı ipucu oynarken yeniden
   * tetiklenirse zarf sürekli kalır (tutmadaysa tutma yeniden başlar, değilse aynı ağırlıktan girişe döner).
   */
  cue(id: CameraCueId, x?: number, z?: number): void {
    const c = this.cues[id];
    if (!c) return;
    const e = c.t >= 0 ? cueEnvelope(c.def, c.t) : 0;
    c.t = e >= 1 ? c.def.attack : e > 0 && c.def.attack > 0 ? c.def.attack * invSmooth(e) : 0;
    c.hasTarget = x !== undefined && z !== undefined && Number.isFinite(x) && Number.isFinite(z);
    c.x = c.hasTarget ? x! : 0;
    c.z = c.hasTarget ? z! : 0;
  }

  /** Oynayan ipucu var mı. */
  cueActive(id?: CameraCueId): boolean {
    if (id) return this.cues[id].t >= 0;
    for (const k of CAMERA_CUE_IDS) if (this.cues[k].t >= 0) return true;
    return false;
  }

  /** Ayarları değiştir (bölge/arena geçişi, Görev 11). Odak korunur; FOV hemen uygulanır. */
  setDef(def: CameraRigDef): void {
    if (def === this.def) return;
    this.def = def;
    this.camera.fov = def.fov + this.cine.fov;
    this.camera.updateProjectionMatrix();
    this.appliedFov = this.camera.fov;
  }

  get trauma(): number {
    return this._trauma;
  }

  /** Takip hedefi; null → odak yerinde kalır. */
  follow(target: Object3D | null, snap = true): void {
    this.target = target;
    if (snap) this.snap();
  }

  /** Odağı yumuşatmasız hedefe taşır. */
  snap(): void {
    if (this.target) this.target.getWorldPosition(this.focus);
    this.apply(0, 0, 0, 0);
  }

  /** Trauma ekler (0..1, toplam 1'de kırpılır). Sarsıntı genliği trauma²'ye orantılı. */
  shake(strength: number): void {
    if (!(strength > 0)) return;
    this._trauma = Math.min(1, this._trauma + strength);
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.time += dt;
    if (this.target) {
      this.target.getWorldPosition(_target);
      // Kare hızından bağımsız üstel yaklaşma.
      const k = 1 - Math.exp(-this.def.followRate * dt);
      this.focus.lerp(_target, k);
    }
    let ox = 0;
    let oy = 0;
    let oz = 0;
    let roll = 0;
    if (this._trauma > 0) {
      const a = this._trauma * this._trauma;
      const f = this.def.shakeFrequency * this.time;
      // Birbirine oranı irrasyonel frekanslı sinüs toplamları: ucuz, tahsissiz, düzgün "gürültü".
      ox = a * this.def.shakeMaxOffset * (Math.sin(f * 1.0) * 0.6 + Math.sin(f * 2.37 + 1.3) * 0.4);
      oy = a * this.def.shakeMaxOffset * (Math.sin(f * 1.21 + 4.1) * 0.6 + Math.sin(f * 2.93 + 0.7) * 0.4);
      oz = a * this.def.shakeMaxOffset * 0.5 * Math.sin(f * 1.73 + 2.2);
      roll = a * this.def.shakeMaxRoll * MathUtils.DEG2RAD * Math.sin(f * 1.37 + 3.3);
      this._trauma = Math.max(0, this._trauma - this.def.shakeDecay * dt);
    }
    this.updateCues(dt);
    this.apply(ox, oy, oz, roll);
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }

  /** İpuçlarını ilerletip ağırlıklı toplamı `cine`ye yazar (eşzamanlı ipuçları toplanır, zoom ≤ 0.6). */
  private updateCues(dt: number): void {
    const o = this.cine;
    o.weight = 0;
    o.zoom = 0;
    o.fov = 0;
    o.lift = 0;
    o.leanX = 0;
    o.leanZ = 0;
    for (const id of CAMERA_CUE_IDS) {
      const c = this.cues[id];
      if (c.t < 0) continue;
      c.t += dt;
      if (c.t >= c.def.duration) {
        c.t = -1;
        continue;
      }
      const w = cueEnvelope(c.def, c.t);
      o.weight = Math.max(o.weight, w);
      o.zoom += w * c.def.zoom;
      o.fov += w * c.def.fov;
      o.lift += w * c.def.lift;
      if (c.hasTarget) {
        o.leanX += w * c.def.lean * (c.x - this.focus.x);
        o.leanZ += w * c.def.lean * (c.z - this.focus.z);
      }
    }
    if (o.zoom > 0.6) o.zoom = 0.6;
  }

  private apply(ox: number, oy: number, oz: number, roll: number): void {
    const [x, y, z] = this.def.offset;
    const [lx, ly, lz] = this.def.lookOffset;
    const c = this.cine;
    // Sinematik: odak hedefe kayar, kamera bakış noktasına `zoom` oranında yaklaşır, `lift` kadar yükselir.
    _base.set(this.focus.x + c.leanX, this.focus.y, this.focus.z + c.leanZ);
    _offset.set(x, y, z).applyAxisAngle(_up, this.yaw);
    _look.set(lx, ly, lz).applyAxisAngle(_up, this.yaw).add(_base);
    const cam = this.camera;
    cam.position.copy(_base).add(_offset);
    if (c.zoom !== 0) cam.position.lerp(_look, c.zoom);
    cam.position.y += c.lift;
    cam.lookAt(_look);
    const fov = this.def.fov + c.fov;
    if (fov !== this.appliedFov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.appliedFov = fov;
    }
    if (ox !== 0 || oy !== 0 || oz !== 0) {
      // Sarsıntı kamera yerel ekseninde: görüntü düzleminde kayma.
      cam.translateX(ox);
      cam.translateY(oy);
      cam.translateZ(oz);
    }
    if (roll !== 0) cam.rotateZ(roll);
  }
}
