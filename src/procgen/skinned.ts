/**
 * İskelet türünden bağımsız skinned mesh birleştirme (TD-16, ART_ASSETS §3.2).
 * Parçalar (mesh uzayında geometri + kemik + malzeme yuvası + renk) → vertex color + skin ağırlıkları →
 * malzeme yuvası başına birleştirme → tek SkinnedMesh (≤3 grup/draw call). Humanoid ve dört ayaklı
 * üreteçler bunu paylaşır.
 */
import { Bone, BufferAttribute, BufferGeometry, Color, Object3D, Skeleton, SkinnedMesh, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../core/rng';
import { normalize } from './geom';
import { getMaterial } from './materials';

export type MaterialSlot = 'body' | 'metal' | 'rune';
export const SLOT_ORDER: readonly MaterialSlot[] = ['body', 'metal', 'rune'];

/** Kök kemiğin ebeveyni olan, mesh uzayında orijinde (zemin) duran düğümün adı. */
export const RIG_NAME = 'rig';

export interface Part<B extends string = string> {
  geo: BufferGeometry;
  bone: B;
  mat: MaterialSlot;
  color: number;
  /** Eklemde yumuşak geçiş: from→to ekseninde başlangıçtaki `range` oranı parent ile karışır. */
  blend?: { parent: B; from: Vector3; to: Vector3; range: number };
  /**
   * Köşe başına serbest ağırlık (boss heykel gövdesi, aşama 2): `out.a` birincil kemik, `out.b` ikincil, `out.w`
   * birincil ağırlık. Verilirse `bone`/`blend` yerine geçer. `p` paylaşılan geçici vektör (saklama).
   */
  skin?: (p: Vector3, out: SkinOut<B>) => void;
  /**
   * Köşe başına boyama: `c` parça rengiyle (doğrusal) başlar, değiştirilebilir; dönüş = kor maskesi (0..1,
   * `ember` özniteliği — yalnız `AssembleOptions.ember` açıkken yazılır).
   */
  paint?: (p: Vector3, n: Vector3, c: Color, i: number) => number;
}

export interface SkinOut<B extends string = string> {
  a: B;
  b: B;
  w: number;
}

const _c = new Color();
const _axis = new Vector3();
const _rel = new Vector3();
const _p = new Vector3();
const _n = new Vector3();
const _pc = new Color();

/** Parçaya vertex color + skinIndex/skinWeight (+ isteğe bağlı `ember`) ekler. */
function skinPart<B extends string>(part: Part<B>, boneIndex: (b: B) => number, colorJitter: number, rng: Rng, ember: boolean): BufferGeometry {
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
  const em = ember ? new Float32Array(n) : null;
  const nor = g.getAttribute('normal');
  const so: SkinOut<B> = { a: part.bone, b: part.bone, w: 1 };

  // Color.setHex sRGB'yi doğrusala çevirir (ColorManagement); vertex color doğrusal beklenir.
  _c.setHex(part.color);
  if (colorJitter > 0 && part.mat !== 'rune') _c.offsetHSL(0, 0, rng.range(-colorJitter, colorJitter));

  const primary = boneIndex(part.bone);
  if (primary < 0) throw new Error(`Bilinmeyen kemik: ${part.bone}`);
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
    if (part.paint) {
      _pc.copy(_c);
      const e = part.paint(_p.fromBufferAttribute(pos, i), _n.fromBufferAttribute(nor, i), _pc, i);
      if (em) em[i] = e;
      col[i * 3] = _pc.r;
      col[i * 3 + 1] = _pc.g;
      col[i * 3 + 2] = _pc.b;
    } else {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    if (part.skin) {
      part.skin(_p.fromBufferAttribute(pos, i), so);
      const a = boneIndex(so.a);
      const b = boneIndex(so.b);
      if (a < 0 || b < 0) throw new Error(`Bilinmeyen kemik: ${so.a}/${so.b}`);
      const w = Math.min(Math.max(so.w, 0), 1);
      si[i * 4] = a;
      sw[i * 4] = w;
      if (w < 1) {
        si[i * 4 + 1] = b;
        sw[i * 4 + 1] = 1 - w;
      }
      continue;
    }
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
  if (em) g.setAttribute('ember', new BufferAttribute(em, 1));
  return g;
}

export interface AssembleOptions<B extends string> {
  id: string;
  parts: Part<B>[];
  boneIndex: (b: B) => number;
  /** Dizi sırası = skinIndex; [0] kök kemik (rig'e bağlanır). */
  bones: Bone[];
  runeColor: number;
  colorJitter: number;
  rng: Rng;
  /** Köşe başına `ember` özniteliği (boss kor derisi, aşama 2). Tüm parçalara yazılır (paint yoksa 0). */
  ember?: boolean;
  /** Yuva malzemesi (varsayılan paylaşılan karakter malzemeleri). */
  material?: (slot: MaterialSlot) => Material;
}

/** Parçaları tek SkinnedMesh'te birleştirir; kök kemik `rig` düğümünün altına bağlanır. */
export function assembleSkinned<B extends string>(o: AssembleOptions<B>): { mesh: SkinnedMesh; triangles: number } {
  const buckets: BufferGeometry[] = [];
  const materials: Material[] = [];
  for (const slot of SLOT_ORDER) {
    const geos = o.parts.filter((p) => p.mat === slot).map((p) => skinPart(p, o.boneIndex, o.colorJitter, o.rng, o.ember === true));
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error(`mergeGeometries başarısız: ${o.id}/${slot}`);
    for (const g of geos) g.dispose();
    buckets.push(merged);
    materials.push(o.material ? o.material(slot) : getMaterial(slot, o.runeColor));
  }
  const geometry = mergeGeometries(buckets, true);
  if (!geometry) throw new Error(`mergeGeometries başarısız: ${o.id}`);
  for (const g of buckets) g.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const mesh = new SkinnedMesh(geometry, materials);
  mesh.name = `${o.id}_mesh`;
  mesh.castShadow = true;
  // Kök kemik "rig" düğümünün altında: klipler rig'i dinlenmeye göre (oranlardan bağımsız)
  // taşıyıp döndürebilir (koşu zıplaması, ölümde yere düşme).
  const rig = new Object3D();
  rig.name = RIG_NAME;
  mesh.add(rig);
  rig.add(o.bones[0] as Bone);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(o.bones));

  const triangles = (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
  return { mesh, triangles };
}

export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
