/**
 * Boss Arenası dekoru (Görev 13, GAME_DESIGN §7 "ritüel arena, kırmızı ay"): dikili taş (monolit) +
 * yüzündeki kor rünler, zemindeki ritüel çember (emissive çıkartma), kırmızı ay diski + hale.
 * Geometriler bir kez üretilir; dağıtım `props.ts` (tür başına tek InstancedMesh).
 */
import { BoxGeometry, BufferAttribute, Color, RingGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import { PeriodicValueNoise } from '../textures/noise';

function merge(parts: BufferGeometry[]): BufferGeometry {
  const ng = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(ng);
  for (const g of parts) g.dispose();
  for (const g of ng) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** Dikili taş: yukarı doğru incelen, kenarları kırık, hafif eğik yontulmamış levha. Taban y=0, ön yüz +Z. */
export function monolithGeometry(height: number, width: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const depth = width * 0.42;
  const g = new BoxGeometry(width, height, depth, 3, 6, 1);
  g.translate(0, height / 2, 0);
  const p = g.attributes.position as BufferAttribute;
  const tipX = rng.range(-0.15, 0.15) * width;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const u = y / height;
    const taper = 1 - 0.38 * u;
    x = x * taper + tipX * u * u;
    z *= 1 - 0.25 * u;
    // Sivri, kırık tepe: kenara göre eğim.
    if (u > 0.99) y -= Math.abs(x - tipX) * 0.9 + rng.range(0, 0.12);
    // Yüzey pürüzü (ızgara noktası başına deterministik).
    const j = 0.035 * width;
    x += Math.sin(y * 4.1 + z * 2) * j;
    z += Math.sin(y * 3.3 + x * 5) * j * 0.6;
    p.setXYZ(i, x, y, z);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  return ng;
}

/** Monolit ön yüzündeki kor rün çizgileri (taşın +Z yüzünün hemen önünde). Yükseklik/genişlik taşla aynı. */
export function monolithRuneGeometry(height: number, width: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const zf = width * 0.21 + 0.015;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const y = height * (0.22 + i * 0.13);
    const s = width * (0.32 - i * 0.03);
    const kind = Math.floor(rng.range(0, 3));
    const zAt = zf * (1 - 0.25 * (y / height));
    // Dikey çizgi + kollar (her rün farklı).
    const stem = new BoxGeometry(0.035, s, 0.02);
    stem.translate(0, y, zAt);
    parts.push(stem);
    const arm = new BoxGeometry(s * 0.55, 0.035, 0.02);
    arm.translate(kind === 0 ? s * 0.2 : -s * 0.2, y + (kind === 2 ? s * 0.3 : 0), zAt);
    parts.push(arm);
    if (kind !== 1) {
      const d = new BoxGeometry(s * 0.5, 0.03, 0.02);
      d.rotateZ(kind === 0 ? 0.8 : -0.8);
      d.translate(0, y - s * 0.25, zAt);
      parts.push(d);
    }
  }
  return merge(parts);
}

/**
 * Ritüel çember: iç ve dış halka + aralarında rün çentikleri + içte yıldız (5 çizgi). Yatay (XZ),
 * y = 0.012 (zeminin hemen üstünde). Merkez (0,0); yarıçap `r`.
 */
export function ritualCircleGeometry(r: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const flat = (g: BufferGeometry): BufferGeometry => {
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.012, 0);
    return g;
  };
  parts.push(flat(new RingGeometry(r * 0.98, r, 72, 1)));
  parts.push(flat(new RingGeometry(r * 0.845, r * 0.858, 64, 1)));
  // Halkalar arası rün çentikleri.
  const ticks = 18;
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2 + rng.range(-0.04, 0.04);
    const len = r * rng.range(0.05, 0.09);
    const b = new BoxGeometry(0.05, 0.001, len);
    b.translate(0, 0.012, r * 0.915);
    b.rotateY(a);
    parts.push(b);
  }
  // Yıldız: 5 köşe, her ikinci köşeye çizgi.
  const pts: [number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    pts.push([Math.sin(a) * r * 0.84, Math.cos(a) * r * 0.84]);
  }
  for (let i = 0; i < 5; i++) {
    const [x0, z0] = pts[i]!;
    const [x1, z1] = pts[(i + 2) % 5]!;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const b = new BoxGeometry(0.03, 0.001, len);
    b.rotateY(Math.atan2(x1 - x0, z1 - z0));
    b.translate((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
    parts.push(b);
  }
  return merge(parts);
}

/**
 * Kırmızı ay: kamera yönüne (+Z) bakan disk. Vertex color: merkezden kenara koyulaşan kırmızı +
 * gürültüyle "kraterler"; ayrı hale halkası (RGBA vertex color, kenara doğru saydam).
 */
export function moonGeometry(radius: number, color: number, seed: number): { disc: BufferGeometry; halo: BufferGeometry } {
  const disc = new RingGeometry(0, radius, 48, 10);
  const n = new PeriodicValueNoise(5, seed);
  const p = disc.attributes.position as BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const base = new Color(color);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const r = Math.hypot(x, y) / radius;
    const k = (0.62 + 0.45 * n.sample(x / radius / 2 + 0.5, y / radius / 2 + 0.5)) * (1 - 0.35 * r * r);
    c.copy(base).multiplyScalar(k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  disc.setAttribute('color', new BufferAttribute(col, 3));
  disc.deleteAttribute('uv');

  const halo = new RingGeometry(radius * 0.98, radius * 1.9, 48, 4);
  const hp = halo.attributes.position as BufferAttribute;
  const hc = new Float32Array(hp.count * 4);
  for (let i = 0; i < hp.count; i++) {
    const r = Math.hypot(hp.getX(i), hp.getY(i)) / radius;
    const a = Math.max(0, 1 - (r - 0.98) / 0.92);
    hc.set([base.r, base.g * 0.8, base.b * 0.8, 0.45 * a * a], i * 4);
  }
  halo.setAttribute('color', new BufferAttribute(hc, 4));
  halo.deleteAttribute('uv');
  return { disc, halo };
}
