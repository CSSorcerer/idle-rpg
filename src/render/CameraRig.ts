/**
 * Kamera rig'i: hedefi yumuşak takip (üstel yaklaşma) + trauma tabanlı sarsıntı.
 * Sarsıntı EventBus'taki `camera:shake` ile tetiklenir. update() tahsissizdir.
 */
import { MathUtils, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { CameraRigDef } from '../data/arenas';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';

const _target = new Vector3();
const _offset = new Vector3();
const _look = new Vector3();
const _up = new Vector3(0, 1, 0);

export class CameraRig {
  /** Yumuşatılmış odak noktası (dünya). */
  readonly focus = new Vector3();
  /** Ofsetin hedef etrafındaki ek dönüşü (radyan) — debug/sinematik için. */
  yaw = 0;
  private target: Object3D | null = null;
  private _trauma = 0;
  private time = 0;
  private readonly unsub: (() => void) | null;

  constructor(
    readonly camera: PerspectiveCamera,
    private def: CameraRigDef,
    bus?: EventBus<GameEvents>,
  ) {
    camera.fov = def.fov;
    camera.updateProjectionMatrix();
    this.unsub = bus ? bus.on('camera:shake', (e) => this.shake(e.strength)) : null;
  }

  /** Ayarları değiştir (bölge/arena geçişi, Görev 11). Odak korunur; FOV hemen uygulanır. */
  setDef(def: CameraRigDef): void {
    if (def === this.def) return;
    this.def = def;
    this.camera.fov = def.fov;
    this.camera.updateProjectionMatrix();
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
    this.apply(ox, oy, oz, roll);
  }

  dispose(): void {
    this.unsub?.();
  }

  private apply(ox: number, oy: number, oz: number, roll: number): void {
    const [x, y, z] = this.def.offset;
    const [lx, ly, lz] = this.def.lookOffset;
    _offset.set(x, y, z).applyAxisAngle(_up, this.yaw);
    _look.set(lx, ly, lz).applyAxisAngle(_up, this.yaw).add(this.focus);
    const cam = this.camera;
    cam.position.copy(this.focus).add(_offset);
    cam.lookAt(_look);
    if (ox !== 0 || oy !== 0 || oz !== 0) {
      // Sarsıntı kamera yerel ekseninde: görüntü düzleminde kayma.
      cam.translateX(ox);
      cam.translateY(oy);
      cam.translateZ(oz);
    }
    if (roll !== 0) cam.rotateZ(roll);
  }
}
