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
import { RIG_NAME, type BoneName } from '../humanoid/skeleton';
import { HUMANOID_CLIPS } from './humanoidPoses';
import type { ClipDef, PoseKey, Vec3 } from './types';

const DEG = Math.PI / 180;
const ZERO: Vec3 = [0, 0, 0];
const _e = new Euler();
const _q = new Quaternion();

function mirrorName(n: BoneName): BoneName {
  if (n.endsWith('_L')) return (n.slice(0, -2) + '_R') as BoneName;
  if (n.endsWith('_R')) return (n.slice(0, -2) + '_L') as BoneName;
  return n;
}

/** YZ düzlemine göre ayna: X ekseni dönüşü aynı, Y/Z ters; konumda x ters. */
function mirrorRot(v: Vec3): Vec3 {
  return [v[0], 0 - v[1], 0 - v[2]];
}

export function mirrorKey(k: PoseKey, dt: number): PoseKey {
  const bones: PoseKey['bones'] = {};
  for (const [n, v] of Object.entries(k.bones) as [BoneName, Vec3][]) bones[mirrorName(n)] = mirrorRot(v);
  const out: PoseKey = { t: k.t + dt, bones };
  if (k.rigPos) out.rigPos = [0 - k.rigPos[0], k.rigPos[1], k.rigPos[2]];
  if (k.rigRot) out.rigRot = mirrorRot(k.rigRot);
  return out;
}

/** Aynalama ve döngü kapanışı uygulanmış, zamana göre sıralı anahtar listesi. */
export function expandKeys(def: ClipDef): PoseKey[] {
  let keys = [...def.keys];
  if (def.mirrorHalf) keys = keys.concat(def.keys.map((k) => mirrorKey(k, def.duration / 2)));
  keys.sort((a, b) => a.t - b.t);
  const first = keys[0];
  if (!first || first.t !== 0) throw new Error(`${def.name}: ilk anahtar t=0 olmalı`);
  const last = keys[keys.length - 1] as PoseKey;
  if (last.t > def.duration) throw new Error(`${def.name}: anahtar süre dışında`);
  // Döngü: son kare ilk kareye eşit olmalı (kesintisiz).
  if (def.loop && last.t < def.duration) keys.push({ ...first, t: def.duration });
  return keys;
}

function quatValues(keys: PoseKey[], get: (k: PoseKey) => Vec3 | undefined): number[] {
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

export function buildClip(def: ClipDef): AnimationClip {
  const keys = expandKeys(def);
  const times = keys.map((k) => k.t);
  const used = new Set<BoneName>();
  for (const k of keys) for (const n of Object.keys(k.bones) as BoneName[]) used.add(n);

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

export interface HumanoidClipSet {
  clips: ReadonlyMap<string, AnimationClip>;
  defs: ReadonlyMap<string, ClipDef>;
}

let shared: HumanoidClipSet | null = null;

/** Paylaşılan humanoid klipleri (bir kez üretilir). */
export function getHumanoidClips(): HumanoidClipSet {
  if (!shared) {
    const clips = new Map<string, AnimationClip>();
    const defs = new Map<string, ClipDef>();
    for (const d of HUMANOID_CLIPS) {
      clips.set(d.name, buildClip(d));
      defs.set(d.name, d);
    }
    shared = { clips, defs };
  }
  return shared;
}
