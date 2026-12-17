/**
 * Prosedürel geometri yardımcıları. Tüm üreteçler "mesh uzayında" (bağlama pozunda dünya)
 * geometri döndürür; atama/ağırlık HumanoidGenerator'da yapılır.
 */
import { BufferGeometry, Euler, LatheGeometry, Matrix4, Quaternion, Vector2, Vector3 } from 'three';

let detail = 1;
/** Segment çarpanı (karakter tanımındaki `detail`). Üretim sırasında ayarlanır. */
export function setDetail(d: number): void {
  detail = d;
}
/** Detay çarpanıyla segment sayısı. */
export function seg(n: number): number {
  return Math.max(3, Math.round(n * detail));
}

const _up = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _s = new Vector3();
const _e = new Euler();

/** Profil noktaları (yarıçap, yükseklik 0..1) ile Y ekseninde döner gövde; uçlar kapalı. */
export function lathe(profile: ReadonlyArray<readonly [number, number]>, length: number, segments = 10): BufferGeometry {
  const pts = profile.map(([r, y]) => new Vector2(Math.max(r, 0.0001), y * length));
  const g = new LatheGeometry(pts, segments < 6 ? segments : seg(segments));
  g.deleteAttribute('uv');
  return g;
}

/** Ucu yuvarlak, sivrilen uzuv: p0'dan p1'e. */
export function limb(p0: Vector3, p1: Vector3, r0: number, r1: number, segments = 10): BufferGeometry {
  const len = p0.distanceTo(p1);
  const capA = Math.min(r0 / len, 0.3);
  const capB = Math.min(r1 / len, 0.3);
  const g = lathe(
    [
      [0, -capA * 0.6],
      [r0 * 0.7, -capA * 0.35],
      [r0, 0.05],
      [(r0 + r1) * 0.55, 0.45],
      [r1, 0.95],
      [r1 * 0.7, 1 + capB * 0.35],
      [0, 1 + capB * 0.6],
    ],
    len,
    segments,
  );
  return alignY(g, p0, p1);
}

/** Y ekseninde (0..len) kurulmuş geometriyi p0→p1 doğrultusuna döndürüp taşır. */
export function alignY(g: BufferGeometry, p0: Vector3, p1: Vector3, roll = 0): BufferGeometry {
  _dir.subVectors(p1, p0).normalize();
  _q.setFromUnitVectors(_up, _dir);
  if (roll) _q.multiply(new Quaternion().setFromAxisAngle(_up, roll));
  _m.compose(p0, _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/** Konum + Euler (rad) + ölçek ile dönüştür. */
export function place(
  g: BufferGeometry,
  pos: Vector3,
  rot: readonly [number, number, number] = [0, 0, 0],
  scale: readonly [number, number, number] = [1, 1, 1],
): BufferGeometry {
  _e.set(rot[0], rot[1], rot[2]);
  _q.setFromEuler(_e);
  _m.compose(pos, _q, _s.set(scale[0], scale[1], scale[2]));
  g.applyMatrix4(_m);
  return g;
}

/** X ekseninde ayna (sol/sağ). Üçgen sarımını düzeltir. */
export function mirrorX(g: BufferGeometry): BufferGeometry {
  g.applyMatrix4(_m.makeScale(-1, 1, 1));
  const idx = g.index;
  if (idx) {
    const a = idx.array;
    for (let i = 0; i < a.length; i += 3) {
      const t = a[i + 1] as number;
      a[i + 1] = a[i + 2] as number;
      a[i + 2] = t;
    }
    idx.needsUpdate = true;
  }
  return g;
}

/** İndeksi olmayan geometriye ardışık indeks ekler; uv'yi kaldırır (birleştirme uyumu). */
export function normalize(g: BufferGeometry): BufferGeometry {
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  if (!g.index) {
    const n = g.getAttribute('position').count;
    const arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) arr[i] = i;
    g.setIndex(Array.from(arr));
  }
  return g;
}
