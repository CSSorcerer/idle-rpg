/**
 * Anlatı dekoru (Görsel kalite aşama 5): mezar taşı, iri yontulmuş kaya bloğu (liken + yosun katmanlı), ahşap iskele
 * (direk/kalas/çapraz destek/korkuluk/merdiven/demir bağlantı), kalas yığını geometrileri ve bunları `ArenaDef.props`
 * yerleşimlerine dağıtan InstancedMesh'ler (tür başına tek draw call). Renk vertex'te (yüz başına ton/AO/yosun),
 * doku yok. Ceset: `corpse.ts`. Deterministik (seed).
 */
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  Vector3,
  Euler,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, type Rng } from '../../core/rng';
import type { ArenaDef, DecorSpot } from '../../data/arenas';
import { PeriodicValueNoise } from '../textures/noise';
import { createCorpseMesh } from './corpse';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const frac = (x: number): number => x - Math.floor(x);

type Rgb = readonly [number, number, number];

/** Parçaları indekssiz birleştirir; `color` verilen parçaya düz renk yazar (yoksa mevcut renk). */
function mergeParts(parts: { g: BufferGeometry; color?: Rgb }[]): BufferGeometry {
  const ng = parts.map(({ g, color }) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute('uv');
    if (color) {
      const c = new Float32Array(n.attributes.position!.count * 3);
      for (let i = 0; i < c.length; i += 3) c.set(color, i);
      n.setAttribute('color', new BufferAttribute(c, 3));
    }
    return n;
  });
  const merged = mergeGeometries(ng)!;
  for (const g of ng) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

const _v = new Vector3();
const _e = new Euler();
const _q = new Quaternion();
const _m = new Matrix4();
const _p = new Vector3();
const _s = new Vector3();

/** Kutu: merkez, boyut, Euler dönüşü (radyan). */
function box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0, segX = 1): BufferGeometry {
  const g = new BoxGeometry(sx, sy, sz, segX, 1, 1);
  if (rx || ry || rz) g.applyQuaternion(_q.setFromEuler(_e.set(rx, ry, rz)));
  g.translate(cx, cy, cz);
  return g;
}

/** a → b arası dikdörtgen kesitli kiriş (en `w`, kalınlık `t`). */
function beam(a: Vector3, b: Vector3, w: number, t: number): BufferGeometry {
  const len = a.distanceTo(b);
  const g = new BoxGeometry(w, len, t);
  _v.subVectors(b, a).normalize();
  _q.setFromUnitVectors(new Vector3(0, 1, 0), _v);
  g.applyQuaternion(_q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Ahşap tonu: taban × parlaklık sapması (ıslak koyu ↔ solmuş gri). */
function woodTone(base: Color, rng: Rng): Rgb {
  const k = rng.range(0.7, 1.15);
  const gray = rng.range(0, 0.35);
  const l = (base.r + base.g + base.b) / 3;
  return [(base.r + (l - base.r) * gray) * k, (base.g + (l - base.g) * gray) * k, (base.b + (l - base.b) * gray) * k];
}

/** Kalasa uç koyulaşması + boyuna damar (vertex başına; `axis` uzun eksen, `len` boy). */
function grainPlank(g: BufferGeometry, axis: 'x' | 'y' | 'z', len: number, seed: number): BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  const p = n.attributes.position as BufferAttribute;
  const c = n.attributes.color as BufferAttribute;
  const noise = new PeriodicValueNoise(16, seed);
  n.computeBoundingBox();
  const bb = n.boundingBox!;
  const lo = bb.min[axis];
  for (let i = 0; i < p.count; i++) {
    const u = (_v.fromBufferAttribute(p, i)[axis] - lo) / Math.max(1e-3, len);
    const end = 1 - 0.35 * (1 - smooth(0, 0.08, Math.min(u, 1 - u)));
    const gr = 0.85 + 0.3 * noise.sample(frac(u * 0.5), frac((_v.x + _v.z) * 3.1));
    c.setXYZ(i, c.getX(i) * end * gr, c.getY(i) * end * gr, c.getZ(i) * end * gr);
  }
  return n;
}

/** Hafif gürültü aşınması (köşe konumuna göre, kenarlar çentikli). */
function weather(g: BufferGeometry, amount: number, seed: number): void {
  const p = g.attributes.position as BufferAttribute;
  const n = new PeriodicValueNoise(6, seed);
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = amount * (n.sample(frac(_v.x * 1.7 + 0.5), frac(_v.y * 1.3 + _v.z * 1.9 + 0.5)) - 0.5);
    p.setXYZ(i, _v.x * (1 + k), _v.y + k * 0.05, _v.z * (1 + k));
  }
}

/**
 * Mezar taşı (taban y=0, ön yüz +Z): kemerli üst levha (pahlı ekstrüzyon) + kabartma haç + kaba kaide; üst köşede
 * kırık. Boy ~0.9 m, en 0.55 m.
 */
export function gravestoneGeometry(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const w = 0.27;
  const h = 0.62;
  const s = new Shape();
  s.moveTo(-w, 0);
  s.lineTo(w, 0);
  s.lineTo(w, h);
  // Kemer (sağ üst köşesi kırık: kısa düz çentik).
  s.lineTo(w * 0.72, h + 0.12);
  s.lineTo(w * 0.45, h + 0.16);
  s.absarc(0, h, w, Math.PI * 0.32, Math.PI, false);
  s.lineTo(-w, 0);
  const slab = new ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 6 });
  slab.translate(0, 0.12, -0.06);
  weather(slab, 0.06, seed + 1);
  const parts: { g: BufferGeometry }[] = [{ g: slab }];
  // Kabartma haç (ön yüzde 1 cm çıkıntı).
  parts.push({ g: box(0, 0.5, 0.085, 0.05, 0.36, 0.02) }, { g: box(0, 0.6, 0.085, 0.22, 0.05, 0.02) });
  // Kaide: hafif dönük, kaba.
  const base = box(0, 0.06, 0, 0.7, 0.14, 0.3, 0, rng.range(-0.06, 0.06), 0);
  weather(base, 0.08, seed + 2);
  parts.push({ g: base });
  const g = mergeParts(parts);
  g.deleteAttribute('normal');
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** Pahlı, kenarları kırık kaya bloğu (birim küp, taban y=0); yüzler alt bölümlü (yosun/liken izi çözünürlüğü). */
export function carvedBlockGeometry(seed: number): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1, 3, 3, 3);
  const p = g.attributes.position as BufferAttribute;
  const n = new PeriodicValueNoise(5, seed);
  const chip = new PeriodicValueNoise(9, seed + 3);
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    // Pah: kenarlara (iki eksende sınırda) yakın köşeleri içeri çek, köşelerde daha çok + kırık.
    const ex = Math.abs(_v.x) > 0.49 ? 1 : 0;
    const ey = Math.abs(_v.y) > 0.49 ? 1 : 0;
    const ez = Math.abs(_v.z) > 0.49 ? 1 : 0;
    const edges = ex + ey + ez;
    const k = edges >= 2 ? 0.05 + 0.07 * chip.sample(frac(_v.x + 0.5), frac(_v.y * 0.7 + _v.z + 0.5)) * (edges - 1) : 0;
    const bulge = 0.025 * (n.sample(frac(_v.x * 0.8 + 0.5), frac(_v.z * 0.8 + _v.y * 0.5 + 0.5)) - 0.5);
    _v.multiplyScalar(1 - k + bulge);
    p.setXYZ(i, _v.x, _v.y + 0.5, _v.z);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.deleteAttribute('uv');
  ng.computeVertexNormals();
  return ng;
}

/**
 * Blok yüz katmanları: taban taş × yüz tonu × tabanda AO; yukarı bakan yüzde koyu sarı liken + yeşil yosun lekeleri,
 * yan yüzlerde üst kenardan aşağı sızan yosun izleri (gürültü şeritleri). Geometri indekssiz.
 */
export function applyMossLayers(g: BufferGeometry, def: { color: number; moss: number; lichen: number; amount: number }, seed: number): BufferGeometry {
  const p = g.attributes.position as BufferAttribute;
  g.computeBoundingBox();
  const minY = g.boundingBox!.min.y;
  const h = Math.max(1e-3, g.boundingBox!.max.y - minY);
  const tone = new PeriodicValueNoise(8, seed);
  const patch = new PeriodicValueNoise(4, seed + 7);
  const drip = new PeriodicValueNoise(12, seed + 11);
  const cBase = new Color(def.color);
  const cMoss = new Color(def.moss);
  const cLichen = new Color(def.lichen);
  const out = new Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i + 2 < p.count; i += 3) {
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < 3; k++) {
      mx += p.getX(i + k) / 3;
      my += p.getY(i + k) / 3;
      mz += p.getZ(i + k) / 3;
    }
    const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i);
    const vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const up = ny / (Math.hypot(nx, ny, nz) || 1);
    const t = (my - minY) / h;
    const occl = 1 - 0.5 * (1 - smooth(0, 0.4, t));
    const var1 = 0.82 + 0.3 * tone.sample(frac(mx * 1.3 + 0.5), frac(mz * 1.3 + my * 0.9 + 0.5));
    const pt = patch.sample(frac(mx * 0.6 + 0.5), frac(mz * 0.6 + my * 0.4 + 0.5));
    // Üst yüz: liken (koyu sarı) + yosun (yeşil) lekeleri.
    const top = smooth(0.4, 0.9, up) * smooth(1 - def.amount, 1 - def.amount + 0.3, pt);
    // Yan yüz: üstten aşağı sızan yosun şeritleri (yükseklikle azalır).
    const side = (1 - Math.abs(up)) * smooth(0.45, 0.8, drip.sample(frac((mx + mz) * 1.7 + 0.5), 0.5)) * smooth(0.25, 0.95, t) * def.amount;
    const lichenMix = smooth(0.35, 0.65, frac(pt * 3.7));
    out.copy(cBase).multiplyScalar(var1);
    out.lerp(cMoss, Math.min(1, side * 0.9 + top * 0.7 * (1 - lichenMix)));
    out.lerp(cLichen, top * 0.75 * lichenMix);
    out.multiplyScalar(occl);
    for (let k = 0; k < 3; k++) col.set([out.r, out.g, out.b], (i + k) * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}

/** İskele boyutları (m): genişlik (x), derinlik (z), döşeme yüksekliği. Merdiven +Z yüzüne dayalı. */
export const SCAFFOLD = { width: 1.7, depth: 1.05, deck: 1.45, post: 0.13 } as const;

/**
 * Ahşap iskele (taban y=0, merdiven +Z'de): 4 direk (döşemeden yukarı korkuluk direği olarak uzar), kenar kirişleri,
 * ayrık kalas döşeme (biri eksik, biri kayık), arka + yan çapraz destek, arka korkuluk, dayalı merdiven, demir
 * bağlantı plakaları. Renk vertex'te (kalas başına ton + uç koyulaşma + damar).
 */
export function scaffoldGeometry(wood: number, iron: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const base = new Color(wood);
  const ir = new Color(iron);
  const IRON: Rgb = [ir.r, ir.g, ir.b];
  const { width: W, depth: D, deck: H, post: P } = SCAFFOLD;
  const parts: { g: BufferGeometry; color?: Rgb }[] = [];
  const wood3 = (g: BufferGeometry, axis: 'x' | 'y' | 'z', len: number) => {
    const n = g.index ? g.toNonIndexed() : g;
    const t = woodTone(base, rng);
    const c = new Float32Array(n.attributes.position!.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set(t, i);
    n.setAttribute('color', new BufferAttribute(c, 3));
    parts.push({ g: grainPlank(n, axis, len, seed + parts.length) });
  };
  const hx = W / 2 - P / 2;
  const hz = D / 2 - P / 2;
  // Direkler (arka ikisi korkuluk için uzun).
  for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]] as const) {
    const top = z < 0 ? H + 0.85 : H + rng.range(0.05, 0.3);
    wood3(box(x + rng.range(-0.02, 0.02), top / 2, z, P, top, P, rng.range(-0.02, 0.02), 0, rng.range(-0.025, 0.025)), 'y', top);
  }
  // Kenar kirişleri (döşeme altı) + orta yükseklikte yan kuşaklar.
  for (const z of [-hz, hz]) wood3(box(0, H - 0.08, z, W + 0.1, 0.12, 0.09), 'x', W);
  for (const x of [-hx, hx]) wood3(box(x, H - 0.08, 0, 0.09, 0.12, D), 'z', D);
  wood3(box(0, 0.55, -hz, W, 0.09, 0.07), 'x', W);
  // Döşeme kalasları (z boyunca dizili, x uzunlukta); biri eksik, biri kayık/eğik.
  const planks = 7;
  const pw = (D + 0.12) / planks;
  const missing = 1 + Math.floor(rng.next() * (planks - 2));
  for (let i = 0; i < planks; i++) {
    if (i === missing) continue;
    const z = -D / 2 - 0.06 + (i + 0.5) * pw;
    const len = W + rng.range(0, 0.22);
    const off = i === missing + 1 ? rng.range(0.15, 0.3) : rng.range(-0.06, 0.06);
    wood3(box(off, H + 0.02, z, len, 0.045, pw - 0.018, 0, rng.range(-0.03, 0.03), i === missing + 1 ? 0.06 : rng.range(-0.012, 0.012), 3), 'x', len);
  }
  // Çapraz destekler: arka yüz X, yan yüzlerde tek çapraz.
  wood3(beam(new Vector3(-hx, 0.1, -hz - 0.08), new Vector3(hx, H - 0.15, -hz - 0.08), 0.09, 0.045), 'y', 2);
  wood3(beam(new Vector3(hx, 0.1, -hz - 0.12), new Vector3(-hx, H - 0.15, -hz - 0.12), 0.09, 0.045), 'y', 2);
  for (const sx of [-1, 1]) wood3(beam(new Vector3(sx * (hx + 0.08), 0.12, hz), new Vector3(sx * (hx + 0.08), H - 0.15, -hz), 0.045, 0.09), 'y', 1.8);
  // Arka korkuluk (iki sıra, biri kırık sarkık).
  wood3(box(0, H + 0.78, -hz, W + 0.05, 0.08, 0.06), 'x', W);
  wood3(box(-0.25, H + 0.42, -hz + 0.01, W * 0.65, 0.07, 0.05, 0, 0, 0.16), 'x', W * 0.65);
  // Merdiven: +Z yüzüne dayalı, iki ray + basamaklar.
  const foot = D / 2 + 0.75;
  const lx = rng.range(-0.35, 0.15);
  for (const s of [-1, 1]) wood3(beam(new Vector3(lx + s * 0.22, 0, foot), new Vector3(lx + s * 0.22, H + 0.4, D / 2 - 0.02), 0.06, 0.05), 'y', 1.8);
  const rungs = 6;
  for (let i = 0; i < rungs; i++) {
    const u = (i + 0.7) / (rungs + 0.6);
    const y = u * (H + 0.4);
    const z = foot + (D / 2 - 0.02 - foot) * u;
    if (i === 3) continue; // kırık basamak
    wood3(box(lx, y, z, 0.5, 0.04, 0.05), 'x', 0.5);
  }
  // Demir bağlantı plakaları (direk-kiriş birleşimleri) + yerde birkaç çivi kutusu yok: yalnız plakalar.
  for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]] as const) {
    parts.push({ g: box(x, H - 0.08, z + Math.sign(z) * (P / 2 + 0.006), P + 0.04, 0.16, 0.012), color: IRON });
  }
  const g = mergeParts(parts);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** Yerde kalas yığını (taban y=0): üç çapraz yatan kalas (biri kırık, sivri uçlu) + bir dayalı kısa parça. */
export function plankPileGeometry(wood: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const base = new Color(wood);
  const parts: { g: BufferGeometry }[] = [];
  const specs = [
    { len: 1.7, y: 0.025, rot: 0.1, z: 0, broken: false },
    { len: 1.5, y: 0.07, rot: -0.45, z: 0.1, broken: false },
    { len: 0.95, y: 0.115, rot: 0.75, z: -0.1, broken: true },
  ];
  for (const s of specs) {
    const g = new BoxGeometry(s.len, 0.04, 0.17, 5, 1, 1);
    const p = g.attributes.position as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const u = x / s.len + 0.5;
      // Eğilme + kırık uçta sivri, çentikli kenar.
      let y = p.getY(i) - 0.02 * Math.sin(u * Math.PI);
      let xx = x;
      if (s.broken && u > 0.99) xx = x + rng.range(-0.18, 0.04);
      if (s.broken && u > 0.99) y += rng.range(-0.01, 0.01);
      p.setXYZ(i, xx, y, p.getZ(i));
    }
    g.rotateY(s.rot);
    g.translate(rng.range(-0.05, 0.05), s.y, s.z);
    const n = g.toNonIndexed();
    g.dispose();
    const t = woodTone(base, rng);
    const c = new Float32Array(n.attributes.position!.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set(t, i);
    n.setAttribute('color', new BufferAttribute(c, 3));
    n.rotateY(-s.rot);
    grainPlank(n, 'x', s.len, seed + parts.length);
    n.rotateY(s.rot);
    parts.push({ g: n });
  }
  // Dayalı kısa parça (yığına yaslanmış).
  const lean = new BoxGeometry(0.75, 0.035, 0.15, 3, 1, 1).toNonIndexed();
  lean.rotateZ(0.42);
  lean.translate(0.65, 0.18, -0.2);
  const t = woodTone(base, rng);
  const c = new Float32Array(lean.attributes.position!.count * 3);
  for (let i = 0; i < c.length; i += 3) c.set(t, i);
  lean.setAttribute('color', new BufferAttribute(c, 3));
  parts.push({ g: lean });
  const g = mergeParts(parts);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** Yerleşim matrisi: konum (y taban), yaw, tilt (yerel X), ölçek. */
export function decorMatrix(sp: DecorSpot, out: Matrix4): Matrix4 {
  _p.set(sp.x, sp.y ?? 0, sp.z);
  _q.setFromEuler(_e.set(((sp.tilt ?? 0) * Math.PI) / 180, (sp.yaw * Math.PI) / 180, 0, 'YXZ'));
  const s = sp.scale ?? 1;
  if (typeof s === 'number') _s.set(s, s, s);
  else _s.set(s[0], s[1], s[2]);
  return out.compose(_p, _q, _s);
}

function place(im: InstancedMesh, spots: readonly DecorSpot[]): InstancedMesh {
  spots.forEach((sp, i) => im.setMatrixAt(i, decorMatrix(sp, _m)));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/** Aşama 5 anlatı dekoru: tanımda olan her tür için tek InstancedMesh (ceset dahil). */
export function createNarrativeProps(def: ArenaDef): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  const d = def.props;
  const seed = def.seed * 31 + 9;
  if (d.gravestones?.spots.length) {
    const g = d.gravestones;
    // Mezar taşı: blok katmanlarıyla aynı (üstte liken, yanlardan sızan yosun), daha az kapsam.
    const lich = d.stoneLayers?.lichen ?? 0x8a7a34;
    const layers = { color: g.color, moss: g.moss ?? 0x3c4422, lichen: lich, amount: 0.55 };
    const mat = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, flatShading: true });
    mat.name = 'env_gravestone';
    const im = new InstancedMesh(applyMossLayers(gravestoneGeometry(seed + 1), layers, seed + 2), mat, g.spots.length);
    im.name = 'gravestones';
    out.push(place(im, g.spots));
  }
  if (d.blocks?.spots.length) {
    const b = d.blocks;
    const mat = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88, flatShading: true });
    mat.name = 'env_block';
    const im = new InstancedMesh(applyMossLayers(carvedBlockGeometry(seed + 3), b, seed + 4), mat, b.spots.length);
    im.name = 'blocks';
    out.push(place(im, b.spots));
  }
  // İskele + kalas yığını aynı ıslak ahşap malzemesini paylaşır (draw call tür başına).
  let wood: MeshStandardMaterial | null = null;
  const woodMat = () => {
    if (!wood) {
      wood = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.05, flatShading: true });
      wood.name = 'env_wood';
    }
    return wood;
  };
  if (d.scaffolds?.spots.length) {
    const s = d.scaffolds;
    const im = new InstancedMesh(scaffoldGeometry(s.color, s.iron, seed + 5), woodMat(), s.spots.length);
    im.name = 'scaffolds';
    out.push(place(im, s.spots));
  }
  if (d.planks?.spots.length) {
    const pl = d.planks;
    const im = new InstancedMesh(plankPileGeometry(pl.color, seed + 6), woodMat(), pl.spots.length);
    im.name = 'planks';
    // İskele de varsa malzeme paylaşılır → dispose iki kez çağrılabilir (zararsız).
    out.push(place(im, pl.spots));
  }
  if (d.corpses?.spots.length) {
    const c = d.corpses;
    const im = createCorpseMesh(c.def, c.rim, c.spots.length);
    out.push(place(im, c.spots));
  }
  return out;
}
