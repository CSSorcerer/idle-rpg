/**
 * Poz verisinden (ClipDef) Three.js AnimationClip üretir. Kemik dönüşleri → QuaternionKeyframeTrack,
 * rig konumu → VectorKeyframeTrack. Klipler modül düzeyinde önbelleklenir ve tüm humanoidlerde
 * paylaşılır (TD-08).
 */
import {
  AnimationClip,
  Euler,
  Quaternion,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
  type KeyframeTrack,
} from 'three';
import { RIG_NAME } from '../skinned';
import { BOSS_CLIPS } from './bossPoses';
import { HUMANOID_CLIPS } from './humanoidPoses';
import { QUADRUPED_CLIPS } from './quadrupedPoses';
import type { ClipDef, PoseKey, Vec3 } from './types';

const DEG = Math.PI / 180;
const ZERO: Vec3 = [0, 0, 0];
const _e = new Euler();
const _q = new Quaternion();

function mirrorName<B extends string>(n: B): B {
  if (n.endsWith('_L')) return (n.slice(0, -2) + '_R') as B;
  if (n.endsWith('_R')) return (n.slice(0, -2) + '_L') as B;
  return n;
}

/** YZ düzlemine göre ayna: X ekseni dönüşü aynı, Y/Z ters; konumda x ters. */
function mirrorRot(v: Vec3): Vec3 {
  return [v[0], 0 - v[1], 0 - v[2]];
}

export function mirrorKey<B extends string>(k: PoseKey<B>, dt: number): PoseKey<B> {
  const bones: Partial<Record<B, Vec3>> = {};
  for (const [n, v] of Object.entries(k.bones) as [B, Vec3][]) bones[mirrorName(n)] = mirrorRot(v);
  const out: PoseKey<B> = { t: k.t + dt, bones };
  if (k.rigPos) out.rigPos = [0 - k.rigPos[0], k.rigPos[1], k.rigPos[2]];
  if (k.rigRot) out.rigRot = mirrorRot(k.rigRot);
  return out;
}

/** Aynalama ve döngü kapanışı uygulanmış, zamana göre sıralı anahtar listesi. */
export function expandKeys<B extends string>(def: ClipDef<B>): PoseKey<B>[] {
  let keys = [...def.keys];
  if (def.mirrorHalf) keys = keys.concat(def.keys.map((k) => mirrorKey(k, def.duration / 2)));
  keys.sort((a, b) => a.t - b.t);
  const first = keys[0];
  if (!first || first.t !== 0) throw new Error(`${def.name}: ilk anahtar t=0 olmalı`);
  const last = keys[keys.length - 1] as PoseKey<B>;
  if (last.t > def.duration) throw new Error(`${def.name}: anahtar süre dışında`);
  // Döngü: son kare ilk kareye eşit olmalı (kesintisiz).
  if (def.loop && last.t < def.duration) keys.push({ ...first, t: def.duration });
  return keys;
}

function quatValues<B extends string>(keys: PoseKey<B>[], get: (k: PoseKey<B>) => Vec3 | undefined): number[] {
  const out: number[] = [];
  let prev: Quaternion | null = null;
  for (const k of keys) {
    const v = get(k) ?? ZERO;
    _q.setFromEuler(_e.set(v[0] * DEG, v[1] * DEG, v[2] * DEG));
    // Kısa yoldan slerp için işaret sürekliliği.
    if (prev && prev.dot(_q) < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    out.push(_q.x, _q.y, _q.z, _q.w);
    prev = (prev ?? new Quaternion()).copy(_q);
  }
  return out;
}

export function buildClip<B extends string>(def: ClipDef<B>): AnimationClip {
  const keys = expandKeys(def);
  const times = keys.map((k) => k.t);
  const used = new Set<B>();
  for (const k of keys) for (const n of Object.keys(k.bones) as B[]) used.add(n);

  const tracks: KeyframeTrack[] = [];
  for (const n of used) {
    tracks.push(new QuaternionKeyframeTrack(`${n}.quaternion`, times, quatValues(keys, (k) => k.bones[n])));
  }
  if (keys.some((k) => k.rigRot)) {
    tracks.push(new QuaternionKeyframeTrack(`${RIG_NAME}.quaternion`, times, quatValues(keys, (k) => k.rigRot)));
  }
  if (keys.some((k) => k.rigPos)) {
    const v: number[] = [];
    for (const k of keys) v.push(...(k.rigPos ?? ZERO));
    tracks.push(new VectorKeyframeTrack(`${RIG_NAME}.position`, times, v));
  }
  const clip = new AnimationClip(def.name, def.duration, tracks);
  if (!clip.validate()) throw new Error(`${def.name}: geçersiz klip`);
  return clip;
}

/** Bir iskelet türünün klip seti (AnimationController bunu bağlar). */
export interface ClipSet {
  clips: ReadonlyMap<string, AnimationClip>;
  /** Yalnızca loop/hold/impact bilgisi okunur; kemik türünden bağımsız. */
  defs: ReadonlyMap<string, Pick<ClipDef<string>, 'name' | 'duration' | 'loop' | 'hold' | 'impact'>>;
}
/** @deprecated ClipSet kullan. */
export type HumanoidClipSet = ClipSet;

export function buildClipSet<B extends string>(defs: readonly ClipDef<B>[]): ClipSet {
  const clips = new Map<string, AnimationClip>();
  const out = new Map<string, ClipDef<B>>();
  for (const d of defs) {
    clips.set(d.name, buildClip(d));
    out.set(d.name, d);
  }
  return { clips, defs: out };
}

let shared: ClipSet | null = null;

/** Paylaşılan humanoid klipleri (bir kez üretilir). */
export function getHumanoidClips(): ClipSet {
  shared ??= buildClipSet(HUMANOID_CLIPS);
  return shared;
}

let sharedQuad: ClipSet | null = null;

/** Paylaşılan dört ayaklı klipleri (bir kez üretilir). Klip adları humanoid ile aynı. */
export function getQuadrupedClips(): ClipSet {
  sharedQuad ??= buildClipSet(QUADRUPED_CLIPS);
  return sharedQuad;
}

let sharedBoss: ClipSet | null = null;

/** Büyük boss klipleri (Görev 13; humanoid iskeleti + Attack2 / PhaseChange). */
export function getBossClips(): ClipSet {
  sharedBoss ??= buildClipSet(BOSS_CLIPS);
  return sharedBoss;
}
