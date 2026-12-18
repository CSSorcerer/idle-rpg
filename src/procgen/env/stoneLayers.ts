/**
 * Taş dekor malzeme katmanları (Görsel kalite aşama 1): düz gölgeli (toNonIndexed) geometrilere yüz başına
 * vertex rengi — taban rengi × yüz başına parlaklık sapması × tabana doğru ortam kapanması + yukarı bakan
 * yüzlerde gürültü maskeli liken/yosun lekeleri (koyu sarı/yeşil). Malzeme rengi beyaz + `vertexColors`; ek doku
 * ya da draw call yok. Deterministik (seed).
 */
import { BufferAttribute, Color, type BufferGeometry } from 'three';
import { PeriodicValueNoise } from '../textures/noise';
import type { StoneLayerDef } from '../../data/arenas';

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const frac = (x: number): number => x - Math.floor(x);

/** Geometriye yüz başına katmanlı renk yazar (geometri indekssiz olmalı). Döner: aynı geometri. */
export function applyStoneLayers(geo: BufferGeometry, base: number, def: StoneLayerDef, seed: number): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position as BufferAttribute;
  g.computeBoundingBox();
  const minY = g.boundingBox!.min.y;
  const h = Math.max(1e-3, g.boundingBox!.max.y - minY);
  const tone = new PeriodicValueNoise(8, seed);
  const patch = new PeriodicValueNoise(5, seed + 7);
  const cBase = new Color(base);
  const cLichen = new Color(def.lichen);
  const out = new Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i + 2 < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
    const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
    // Yüz normali (çapraz çarpım) ve merkez.
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const my = (ay + by + cy) / 3;
    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const t = (my - minY) / h;
    const occl = 1 - def.ao * (1 - smooth(0, 0.45, t));
    const var1 = 0.86 + 0.28 * tone.sample(frac(mx * 0.9 + 0.5), frac(mz * 0.9 + my * 0.6 + 0.5));
    const up = smooth(0.25, 0.85, ny / nl);
    const lich = up * smooth(1 - def.amount, 1 - def.amount + 0.25, patch.sample(frac(mx * 0.45), frac(mz * 0.45 + my * 0.3)));
    out.copy(cBase).lerp(cLichen, lich * 0.85).multiplyScalar(occl * var1);
    for (let k = 0; k < 3; k++) col.set([out.r, out.g, out.b], (i + k) * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}
