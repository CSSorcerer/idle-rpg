/**
 * Prosedürel humanoid üreteci (TD-16, ART_ASSETS §3).
 * Tanım + seed → tek SkinnedMesh (malzeme grupları, ≤3 draw call) + 19 kemikli iskelet.
 * Aynı (tanım, seed) için şablon bir kez üretilir; örnekler SkeletonUtils.clone ile
 * geometri/malzemeyi paylaşır (TD-08).
 */
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hashSeed, mulberry32, type Rng } from '../../core/rng';
import { normalize, setDetail } from '../geom';
import { getMaterial } from '../materials';
import { buildArmor, buildBody, type MaterialSlot, type Part } from './parts';
import { BONE_NAMES, RIG_NAME, boneIndex, buildBones, computeJoints, type Proportions } from './skeleton';
import type { HumanoidDef } from './types';

export const SLOT_ORDER: readonly MaterialSlot[] = ['body', 'metal', 'rune'];

export interface HumanoidTemplate {
  root: Group;
  mesh: SkinnedMesh;
  triangles: number;
  buildMs: number;
}

const cache = new Map<string, HumanoidTemplate>();

const _c = new Color();
const _axis = new Vector3();
const _rel = new Vector3();
const _p = new Vector3();

function vary(p: Proportions, amount: number, rng: Rng): Proportions {
  if (amount <= 0) return p;
  const out = { ...p };
  for (const k of Object.keys(out) as (keyof Proportions)[]) {
    if (k === 'armSpread') continue;
    out[k] = out[k] * (1 + rng.range(-amount, amount));
  }
  return out;
}

/** Parçaya vertex color + skinIndex/skinWeight ekler. */
function skinPart(part: Part, colorJitter: number, rng: Rng): BufferGeometry {
  const g = normalize(part.geo);
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  if (!g.hasAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);

  _c.setHex(part.color);
  if (colorJitter > 0 && part.mat !== 'rune') _c.offsetHSL(0, 0, rng.range(-colorJitter, colorJitter));
  // Color.setHex sRGB'yi doğrusala çevirir (ColorManagement); vertex color doğrusal beklenir.
  const lin = _c;

  const primary = boneIndex(part.bone);
  const blend = part.blend;
  let parent = 0;
  let len = 1;
  if (blend) {
    parent = boneIndex(blend.parent);
    _axis.subVectors(blend.to, blend.from);
    len = _axis.length();
    _axis.divideScalar(len);
  }

  for (let i = 0; i < n; i++) {
    col[i * 3] = lin.r;
    col[i * 3 + 1] = lin.g;
    col[i * 3 + 2] = lin.b;
    let w = 1;
    if (blend) {
      _p.fromBufferAttribute(pos, i);
      const t = _rel.subVectors(_p, blend.from).dot(_axis) / len;
      const k = Math.min(Math.max(t / blend.range, 0), 1);
      w = 0.5 + 0.5 * (k * k * (3 - 2 * k));
    }
    si[i * 4] = primary;
    sw[i * 4] = w;
    if (w < 1) {
      si[i * 4 + 1] = parent;
      sw[i * 4 + 1] = 1 - w;
    }
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  return g;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Şablonu üretir (önbelleksiz). */
export function buildHumanoid(def: HumanoidDef, seed: number): HumanoidTemplate {
  const t0 = now();
  const rng = mulberry32(seed ^ hashSeed(def.id));
  const props = vary(def.proportions, def.variance, rng);
  const joints = computeJoints(props);
  setDetail(def.detail);
  let parts: Part[];
  try {
    parts = [...buildBody(def, props, joints), ...buildArmor(def, props, joints, rng)];
  } finally {
    setDetail(1);
  }
  const jitter = def.variance > 0 ? 0.04 : 0;

  const buckets: BufferGeometry[] = [];
  const materials: Material[] = [];
  for (const slot of SLOT_ORDER) {
    const geos = parts.filter((p) => p.mat === slot).map((p) => skinPart(p, jitter, rng));
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error(`mergeGeometries başarısız: ${def.id}/${slot}`);
    for (const g of geos) g.dispose();
    buckets.push(merged);
    materials.push(getMaterial(slot, def.palette.rune));
  }
  const geometry = mergeGeometries(buckets, true);
  if (!geometry) throw new Error(`mergeGeometries başarısız: ${def.id}`);
  for (const g of buckets) g.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const bones = buildBones(joints);
  const mesh = new SkinnedMesh(geometry, materials);
  mesh.name = `${def.id}_mesh`;
  mesh.castShadow = true;
  // Kök kemik "rig" düğümünün altında: klipler rig'i dinlenmeye göre (oranlardan bağımsız)
  // taşıyıp döndürebilir (koşu zıplaması, ölümde yere düşme).
  const rig = new Object3D();
  rig.name = RIG_NAME;
  mesh.add(rig);
  rig.add(bones[0] as Bone);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));

  const root = new Group();
  root.name = def.id;
  root.add(mesh);

  const triangles = (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
  return { root, mesh, triangles, buildMs: now() - t0 };
}

function key(def: HumanoidDef, seed: number): string {
  return `${def.id}#${def.variance > 0 ? seed : 0}`;
}

/** Önbellekli şablon. variance=0 ise seed yok sayılır. */
export function getHumanoidTemplate(def: HumanoidDef, seed = 0): HumanoidTemplate {
  const k = key(def, seed);
  let t = cache.get(k);
  if (!t) {
    t = buildHumanoid(def, def.variance > 0 ? seed : 0);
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
