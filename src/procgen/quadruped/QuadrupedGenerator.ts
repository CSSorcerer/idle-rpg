/**
 * Prosedürel dört ayaklı canavar üreteci (TD-16, ART_ASSETS §3). Tanım + seed → tek SkinnedMesh
 * (body + rune grupları, 2 draw call) + 21 kemikli iskelet. Önbellek + SkeletonUtils.clone (TD-08).
 */
import { Group, type Object3D, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hashSeed, mulberry32, type Rng } from '../../core/rng';
import { setDetail } from '../geom';
import { assembleSkinned, now } from '../skinned';
import { buildQuadruped, type QuadPart } from './parts';
import { buildQuadBones, computeQuadJoints, quadBoneIndex, type QuadProportions } from './skeleton';
import type { QuadrupedDef } from './types';
import { SURF } from '../characterSurface';

export interface QuadrupedTemplate {
  root: Group;
  mesh: SkinnedMesh;
  triangles: number;
  buildMs: number;
}

const cache = new Map<string, QuadrupedTemplate>();

function vary(p: QuadProportions, amount: number, rng: Rng): QuadProportions {
  if (amount <= 0) return p;
  const out = { ...p };
  for (const k of Object.keys(out) as (keyof QuadProportions)[]) out[k] = out[k] * (1 + rng.range(-amount, amount));
  return out;
}

export function buildQuadrupedTemplate(def: QuadrupedDef, seed: number): QuadrupedTemplate {
  const t0 = now();
  const rng = mulberry32(seed ^ hashSeed(def.id));
  const props = vary(def.proportions, def.variance, rng);
  let fur = def.palette.fur;
  let furDark = def.palette.furDark;
  if (def.furVariants?.length) {
    const pick = def.furVariants[Math.floor(rng.next() * def.furVariants.length) % def.furVariants.length]!;
    [fur, furDark] = pick;
  }
  const joints = computeQuadJoints(props);
  setDetail(def.detail);
  let parts: QuadPart[];
  try {
    parts = buildQuadruped(def, props, joints, rng, fur, furDark);
  } finally {
    setDetail(1);
  }
  const { mesh, triangles } = assembleSkinned({
    id: def.id,
    parts,
    boneIndex: quadBoneIndex,
    bones: buildQuadBones(joints),
    runeColor: def.palette.rune,
    colorJitter: def.variance > 0 ? 0.035 : 0,
    rng,
    // Aşama 4: kürk (iki ton) / kemik diş-diken-pençe / ağız içi; geri kalan (burun, göz çukuru) düz.
    surface: (p) =>
      p.mat === 'rune' ? SURF.plain : p.color === fur || p.color === furDark ? SURF.fur : p.color === def.palette.bone ? SURF.bone : p.color === def.palette.mouth ? SURF.skin : SURF.plain,
  });
  const root = new Group();
  root.name = def.id;
  root.add(mesh);
  return { root, mesh, triangles, buildMs: now() - t0 };
}

export function getQuadrupedTemplate(def: QuadrupedDef, seed = 0): QuadrupedTemplate {
  const s = def.variance > 0 || def.furVariants ? seed : 0;
  const k = `${def.id}#${s}`;
  let t = cache.get(k);
  if (!t) {
    t = buildQuadrupedTemplate(def, s);
    cache.set(k, t);
  }
  return t;
}

export function createQuadruped(def: QuadrupedDef, seed = 0): Object3D {
  return cloneSkinned(getQuadrupedTemplate(def, seed).root);
}

export function clearQuadrupedCache(): void {
  for (const t of cache.values()) t.mesh.geometry.dispose();
  cache.clear();
}
