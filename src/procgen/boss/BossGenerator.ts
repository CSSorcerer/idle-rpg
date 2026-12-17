/**
 * Büyük boss üreteci (Görev 13, TD-16). Humanoid iskeletini (19 kemik) iri oranlarla kurar; gövde +
 * zırh humanoid parçalarından, taç/pelerin/kor/satır boss parçalarından gelir → tek SkinnedMesh
 * (body/metal/rune, ≤3 draw call). Seed yok sayılır (boss tektir); önbellek + SkeletonUtils.clone.
 */
import { Group, SkinnedMesh, type Object3D } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hashSeed, mulberry32 } from '../../core/rng';
import { setDetail } from '../geom';
import { assembleSkinned, now, type Part } from '../skinned';
import { buildArmor, buildBody } from '../humanoid/parts';
import { boneIndex, buildBones, computeJoints, type BoneName } from '../humanoid/skeleton';
import { buildBossParts } from './parts';
import type { BossDef } from './types';

export interface BossTemplate {
  root: Group;
  mesh: SkinnedMesh;
  triangles: number;
  buildMs: number;
}

const cache = new Map<string, BossTemplate>();

export function buildBoss(def: BossDef): BossTemplate {
  const t0 = now();
  const rng = mulberry32(hashSeed(`boss|${def.id}`));
  const p = def.proportions;
  const joints = computeJoints(p);
  setDetail(def.detail);
  let parts: Part<BoneName>[];
  try {
    parts = [...buildBody(def, p, joints), ...buildArmor(def, p, joints, rng), ...buildBossParts(def, p, joints, rng)];
  } finally {
    setDetail(1);
  }
  const { mesh, triangles } = assembleSkinned({
    id: def.id,
    parts,
    boneIndex,
    bones: buildBones(joints),
    runeColor: def.palette.rune,
    colorJitter: 0,
    rng,
  });
  const root = new Group();
  root.name = def.id;
  root.add(mesh);
  return { root, mesh, triangles, buildMs: now() - t0 };
}

export function getBossTemplate(def: BossDef): BossTemplate {
  let t = cache.get(def.id);
  if (!t) {
    t = buildBoss(def);
    cache.set(def.id, t);
  }
  return t;
}

/** Sahneye eklenebilir örnek (geometri/malzeme paylaşılır, iskelet ayrı). */
export function createBoss(def: BossDef): Object3D {
  return cloneSkinned(getBossTemplate(def).root);
}
