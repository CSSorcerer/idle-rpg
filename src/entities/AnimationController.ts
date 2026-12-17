/**
 * AnimationMixer sarmalayıcı (TD-08, TD-16). Paylaşılan humanoid kliplerini bir karaktere bağlar,
 * crossfade ile geçiş yapar; tek seferlik klip (Attack1, Hit) bitince taban döngüye (Idle/Run)
 * döner, `hold` klipler (Death) son karede kalır.
 * update() tahsis yapmaz.
 */
import {
  AnimationMixer,
  LoopOnce,
  LoopRepeat,
  type AnimationAction,
  type AnimationMixerEventMap,
  type Event,
  type Object3D,
} from 'three';
import { getHumanoidClips, type ClipSet } from '../procgen/anim/clipBuilder';

export const DEFAULT_FADE = 0.18;

export class AnimationController {
  readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly holds = new Set<string>();
  private readonly loops = new Set<string>();
  private readonly impacts = new Map<string, number>();
  private current: AnimationAction | null = null;
  private currentName = '';
  private baseName: string;
  private locked = false;
  private readonly onFinished: (e: AnimationMixerEventMap['finished'] & Event<'finished', AnimationMixer>) => void;

  constructor(root: Object3D, set: ClipSet = getHumanoidClips(), base = 'Idle') {
    this.mixer = new AnimationMixer(root);
    for (const [name, clip] of set.clips) {
      const def = set.defs.get(name);
      const a = this.mixer.clipAction(clip);
      if (def?.loop) {
        a.setLoop(LoopRepeat, Infinity);
        this.loops.add(name);
      } else {
        a.setLoop(LoopOnce, 1);
        a.clampWhenFinished = true;
        if (def?.hold) this.holds.add(name);
      }
      if (def?.impact !== undefined) this.impacts.set(name, def.impact);
      this.actions.set(name, a);
    }
    if (!this.actions.has(base)) throw new Error(`Taban klip yok: ${base}`);
    this.baseName = base;
    this.onFinished = (e) => {
      if (e.action !== this.current || this.holds.has(this.currentName)) return;
      this.play(this.baseName);
    };
    this.mixer.addEventListener('finished', this.onFinished);
    this.play(base, 0);
  }

  get clip(): string {
    return this.currentName;
  }

  get isLocked(): boolean {
    return this.locked;
  }

  has(name: string): boolean {
    return this.actions.has(name);
  }

  /** Döngüsel taban klibi değiştirir (ör. Idle ↔ Run). Tek seferlik klip oynuyorsa bitince ona dönülür. */
  setBase(name: string, fade = DEFAULT_FADE): void {
    if (!this.loops.has(name)) throw new Error(`Taban klip döngüsel olmalı: ${name}`);
    this.baseName = name;
    if (this.current && this.loops.has(this.currentName)) this.play(name, fade);
  }

  /**
   * Klibi crossfade ile başlatır. Tek seferlik klipler her çağrıda baştan oynar.
   * Ölüm (hold) sonrası kilitlidir; `revive()` ile açılır. Kabul edilmezse false.
   */
  play(name: string, fade = DEFAULT_FADE, timeScale = 1, startAt = 0): boolean {
    if (this.locked) return false;
    const next = this.actions.get(name);
    if (!next) throw new Error(`Bilinmeyen klip: ${name}`);
    const prev = this.current;
    if (prev === next && this.loops.has(name)) return true;
    next.reset();
    next.time = startAt;
    next.enabled = true;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next && fade > 0) next.crossFadeFrom(prev, fade, false);
    else if (prev && prev !== next) prev.stop();
    this.current = next;
    this.currentName = name;
    if (this.holds.has(name)) this.locked = true;
    return true;
  }

  /** Klibin vuruş anı (sn); tanımsızsa süresinin yarısı. */
  impactTime(name: string): number {
    const i = this.impacts.get(name);
    if (i !== undefined) return i;
    const a = this.actions.get(name);
    return a ? a.getClip().duration * 0.5 : 0;
  }

  /**
   * Tek seferlik klibi, vuruş anı `leadSec` saniye sonra gelecek şekilde başlatır (sim windup senkronu):
   * süre vuruş anından kısaysa klip ortadan başlar, uzunsa yavaşlatılır.
   */
  playSynced(name: string, leadSec: number, fade = DEFAULT_FADE): boolean {
    const impact = this.impactTime(name);
    if (leadSec >= impact) return this.play(name, fade, impact / Math.max(leadSec, 1e-3), 0);
    return this.play(name, fade, 1, impact - leadSec);
  }

  /** Ölüm kilidini kaldırır ve taban klibe döner. */
  revive(fade = DEFAULT_FADE): void {
    this.locked = false;
    this.play(this.baseName, fade);
  }

  /** Belirli bir zamana atlar (test/ekran görüntüsü için): klibi geçişsiz başlatır. */
  pose(name: string, time: number): void {
    this.locked = false;
    this.mixer.stopAllAction();
    this.current = null;
    this.play(name, 0);
    this.mixer.update(time);
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.removeEventListener('finished', this.onFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
