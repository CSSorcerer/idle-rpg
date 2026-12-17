/**
 * Karanlık Orman dekoru (Görev 11): kıvrık, yapraksız ağaç gövdeleri ve yerden kavis yapan kökler.
 * Geometriler bir kez üretilir; dağıtım `props.ts` içinde tür başına tek `InstancedMesh` (ART_ASSETS §5).
 */
import { BufferAttribute, CylinderGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, type Rng } from '../../core/rng';

/** Gövde ekseni boyunca kıvrım: y (0..h) → (x, z) sapması. */
function bend(rng: Rng, h: number): (y: number) => [number, number] {
  const fx = rng.range(0.8, 1.6);
  const fz = rng.range(0.8, 1.6);
  const px = rng.range(0, Math.PI * 2);
  const pz = rng.range(0, Math.PI * 2);
  const amp = rng.range(0.12, 0.22) * h * 0.25;
  const lean = rng.range(-0.08, 0.08);
  return (y) => {
    const t = y / h;
    return [Math.sin(t * Math.PI * fx + px) * amp * t + lean * y, Math.sin(t * Math.PI * fz + pz) * amp * t];
  };
}

/** Konik, kıvrılmış silindir: taban y=0, uç yarıçapı tabanın `tip` oranı; kökte genişleme (flare). */
function crookedLimb(rng: Rng, h: number, r: number, tip: number, segs: number, flare: number): BufferGeometry {
  const g = new CylinderGeometry(r * tip, r, h, 7, segs, true);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position as BufferAttribute;
  const b = bend(rng, h);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = y / h;
    const f = 1 + flare * Math.max(0, 1 - t * 6) ** 2;
    const [ox, oz] = b(y);
    // Kabuk pürüzü: açıya + yüksekliğe bağlı hafif radyal dalga.
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const rough = 1 + 0.08 * Math.sin(a * 3 + y * 5.3) + 0.05 * Math.sin(a * 7 - y * 9.1);
    p.setXYZ(i, p.getX(i) * f * rough + ox, y, p.getZ(i) * f * rough + oz);
  }
  return g;
}

/**
 * Kıvrık ağaç: konik gövde (kökte genişleyen) + 2–3 yukarı kıvrılan dal. Taban y=0, boy ~`height`.
 * Düz gölgeli (flat) malzemeyle kullanılır → toNonIndexed + normaller.
 */
export function treeGeometry(height: number, radius: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const trunk = crookedLimb(rng, height, radius, 0.28, 10, 0.9);
  parts.push(trunk);
  const trunkBend = bend(mulberry32(seed), height); // yaklaşık dal çıkış noktası için
  const branches = 2 + (rng.next() < 0.5 ? 1 : 0);
  for (let i = 0; i < branches; i++) {
    const y0 = height * rng.range(0.45, 0.8);
    const len = height * rng.range(0.3, 0.5);
    const br = crookedLimb(rng, len, radius * rng.range(0.35, 0.5), 0.2, 5, 0);
    br.rotateZ(rng.range(0.6, 1.1) * (i % 2 === 0 ? 1 : -1));
    br.rotateY(rng.range(0, Math.PI * 2));
    const [ox, oz] = trunkBend(y0);
    br.translate(ox, y0, oz);
    parts.push(br);
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  for (const g of parts) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Yerden çıkıp geri giren kök kavisi: yarım torus, basık, ucu incelen. Taban y≈0, uzunluk ~1 m. */
export function rootGeometry(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const g = new TorusGeometry(0.5, 0.07, 5, 10, Math.PI);
  const p = g.attributes.position as BufferAttribute;
  const lift = rng.range(0.35, 0.55);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Kavis merkezine göre: bir uca doğru incelme, basık yükseklik, hafif yana kıvrım.
    const th = Math.min(Math.PI, Math.max(0, Math.atan2(y, x)));
    const t = th / Math.PI;
    const cx = 0.5 * Math.cos(th);
    const cy = 0.5 * Math.sin(th);
    const thin = 1 - 0.55 * t;
    p.setXYZ(i, cx + (x - cx) * thin, cy * lift + (y - cy) * thin - 0.04, z * thin + Math.sin(t * Math.PI) * 0.12);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  return ng;
}
