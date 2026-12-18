/**
 * Prosedürel humanoid üreteci (TD-16, ART_ASSETS §3).
 * Tanım + seed → tek SkinnedMesh (malzeme grupları, ≤3 draw call) + 19 kemikli iskelet.
 * Aynı (tanım, seed) için şablon bir kez üretilir; örnekler SkeletonUtils.clone ile
 * geometri/malzemeyi paylaşır (TD-08).
 */
import { Group, SkinnedMesh, type Object3D } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hashSeed, mulberry32, type Rng } from '../../core/rng';
import { setDetail } from '../geom';
import { assembleSkinned, now, type Part } from '../skinned';
import { buildArmor, buildBody } from './parts';
import { BONE_NAMES, boneIndex, buildBones, computeJoints, type BoneName, type Proportions } from './skeleton';
import type { HumanoidDef } from './types';
import { SURF } from '../characterSurface';
import type { Part as HumanoidPart } from './parts';

/** Parça → yüzey türü (aşama 4): palet rengine göre kumaş/deri/ten/kemik; metal yuvası süs (trim) ya da metal. */
export function humanoidSurface(def: HumanoidDef): (p: HumanoidPart) => number {
  const c = def.palette;
  const boneSkin = def.body === 'bone' || def.head === 'skull';
  return (p) => {
    if (p.mat === 'rune') return SURF.plain;
    if (p.mat === 'metal') return p.color === c.trim ? SURF.trim : SURF.metal;
    if (p.color === c.cloth) return SURF.cloth;
    if (p.color === c.leather) return SURF.leather;
    if (p.color === c.skin) return boneSkin ? SURF.bone : SURF.skin;
    if (p.color === BONE_IVORY) return SURF.bone;
    return SURF.plain;
  };
}
/** Boynuz kemiği rengi (parts.ts boynuzlu kask). */
const BONE_IVORY = 0xd8ccb0;

export { SLOT_ORDER } from '../skinned';

export interface HumanoidTemplate {
  root: Group;
  mesh: SkinnedMesh;
  triangles: number;
  buildMs: number;
}

const cache = new Map<string, HumanoidTemplate>();

function vary(p: Proportions, amount: number, rng: Rng): Proportions {
  if (amount <= 0) return p;
  const out = { ...p };
  for (const k of Object.keys(out) as (keyof Proportions)[]) {
    if (k === 'armSpread') continue;
    out[k] = out[k] * (1 + rng.range(-amount, amount));
  }
  return out;
}

/** Seed'e göre ekipman seçimi (def.loadout). Loadout yoksa rng tüketilmez. */
export function resolveLoadout(def: HumanoidDef, rng: Rng): HumanoidDef {
  const l = def.loadout;
  if (!l) return def;
  const armor = { ...def.armor };
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rng.next() * arr.length) % arr.length] as T;
  if (l.weapons?.length) armor.weapon = pick(l.weapons);
  if (l.helmets?.length) {
    const h = pick(l.helmets);
    if (h === 'none') delete armor.helmet;
    else armor.helmet = h;
  }
  if (l.shieldChance !== undefined) armor.shield = rng.next() < l.shieldChance;
  if (l.pauldronChance !== undefined && rng.next() >= l.pauldronChance) delete armor.pauldrons;
  let palette = def.palette;
  if (l.clothColors?.length) palette = { ...palette, cloth: pick(l.clothColors) };
  return { ...def, armor, palette };
}

/** Şablonu üretir (önbelleksiz). */
export function buildHumanoid(baseDef: HumanoidDef, seed: number): HumanoidTemplate {
  const t0 = now();
  const rng = mulberry32(seed ^ hashSeed(baseDef.id));
  const props = vary(baseDef.proportions, baseDef.variance, rng);
  const def = resolveLoadout(baseDef, rng);
  const joints = computeJoints(props);
  setDetail(def.detail);
  let parts: Part<BoneName>[];
  try {
    parts = [...buildBody(def, props, joints), ...buildArmor(def, props, joints, rng)];
  } finally {
    setDetail(1);
  }
  const { mesh, triangles } = assembleSkinned({
    id: def.id,
    parts,
    boneIndex,
    bones: buildBones(joints),
    runeColor: def.palette.rune,
    colorJitter: def.variance > 0 ? 0.04 : 0,
    rng,
    surface: humanoidSurface(def),
  });
  const root = new Group();
  root.name = def.id;
  root.add(mesh);
  return { root, mesh, triangles, buildMs: now() - t0 };
}

function key(def: HumanoidDef, seed: number): string {
  return `${def.id}#${def.variance > 0 || def.loadout ? seed : 0}`;
}

/** Önbellekli şablon. variance=0 ve loadout yoksa seed yok sayılır. */
export function getHumanoidTemplate(def: HumanoidDef, seed = 0): HumanoidTemplate {
  const k = key(def, seed);
  let t = cache.get(k);
  if (!t) {
    t = buildHumanoid(def, def.variance > 0 || def.loadout ? seed : 0);
    cache.set(k, t);
  }
  return t;
}

/** Sahneye eklenebilir örnek: geometri/malzeme şablonla paylaşılır, iskelet ayrıdır. */
export function createHumanoid(def: HumanoidDef, seed = 0): Object3D {
  return cloneSkinned(getHumanoidTemplate(def, seed).root);
}

export function clearHumanoidCache(): void {
  for (const t of cache.values()) t.mesh.geometry.dispose();
  cache.clear();
}

export { BONE_NAMES };
