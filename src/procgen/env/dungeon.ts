/**
 * Unutulmuş Zindan dekoru (Görev 12): taş duvar parçası, duvara yaslanan kemer, asılı zincir, mum
 * kümesi + alevleri. Geometriler bir kez üretilir; dağıtım `props.ts` içinde tür başına tek
 * `InstancedMesh` (ART_ASSETS §5). Hepsi düz gölgeli (toNonIndexed + normaller).
 */
import { BoxGeometry, BufferAttribute, CylinderGeometry, OctahedronGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';

function merge(parts: BufferGeometry[]): BufferGeometry {
  const ng = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(ng);
  for (const g of parts) g.dispose();
  for (const g of ng) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Duvar parçası: genişlik `w` (yerel X), yükseklik `h`, kalınlık `t` (yerel Z, iç yüz +Z). Taban y=0.
 * Üst kenar düzensiz (aşınmış), iç yüz hafif dalgalı. UV dünya metresi / `tileMeters` → taş dokusu
 * parçalar arasında aynı ölçekte tekrarlar.
 */
export function wallGeometry(w: number, h: number, t: number, tileMeters: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const g = new BoxGeometry(w, h, t, 6, 8, 1);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position as BufferAttribute;
  const n = g.attributes.normal as BufferAttribute;
  const uv = g.attributes.uv as BufferAttribute;
  const top = Array.from({ length: 7 }, () => rng.range(-0.35, 0.05) * h * 0.12);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    // Üst kenar aşınması (uçlar komşu parçayla buluşsun diye sıfıra yakın).
    if (y > h * 0.99) {
      const k = Math.round(((x / w) + 0.5) * 6);
      const edge = k === 0 || k === 6 ? 0 : 1;
      y += top[k]! * edge;
    }
    // İç yüz pürüzü.
    if (z > t * 0.49 && y > 0.01 && y < h * 0.99) z += 0.05 * Math.sin(x * 3.1 + y * 1.7) * Math.sin(y * 2.3);
    p.setXYZ(i, x, y, z);
    // Baskın normal eksenine göre metre tabanlı UV.
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    if (ay > 0.5) uv.setXY(i, x / tileMeters, z / tileMeters);
    else if (ax > 0.5) uv.setXY(i, z / tileMeters, y / tileMeters);
    else uv.setXY(i, x / tileMeters, y / tileMeters);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  return ng;
}

/**
 * Kemer: iki kare ayak (pilaster) + yarım daire kemer bandı + kilit taşı. Genişlik `w` (ayak eksenleri
 * arası), ayak boyu `h`; yerel XY düzleminde, +Z'ye (iç taraf) bakar. Taban y=0.
 */
export function archGeometry(w: number, h: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const s = 0.42; // ayak kesiti
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const leg = new BoxGeometry(s, h, s);
    leg.translate((side * w) / 2, h / 2, 0);
    const base = new BoxGeometry(s * 1.35, 0.3, s * 1.35);
    base.translate((side * w) / 2, 0.15, 0);
    const cap = new BoxGeometry(s * 1.25, 0.18, s * 1.25);
    cap.translate((side * w) / 2, h + 0.09, 0);
    parts.push(leg, base, cap);
  }
  // Kare kesitli yarım halka (radialSegments 4 → kare tüp).
  const band = new TorusGeometry(w / 2, s * 0.55, 4, 12, Math.PI);
  band.translate(0, h + 0.18, 0);
  const bp = band.attributes.position as BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    // Taş blok kırıklığı: hafif yarıçap gürültüsü.
    const k = 1 + rng.range(-0.02, 0.02);
    bp.setX(i, bp.getX(i) * k);
  }
  const key = new BoxGeometry(s * 0.9, s * 1.3, s * 1.3);
  key.translate(0, h + 0.18 + w / 2, 0);
  parts.push(band, key);
  return merge(parts);
}

/**
 * Asılı zincir: tepede y=0'dan aşağı (−Y) `links` halka, birbirine dik sıralı. Uzunluk ≈ links × pitch.
 */
export function chainGeometry(links: number, linkRadius: number, wire: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const pitch = linkRadius * 1.55;
  for (let i = 0; i < links; i++) {
    const l = new TorusGeometry(linkRadius, wire, 4, 8);
    l.scale(0.72, 1, 1); // oval halka (yerel XY düzleminde)
    if (i % 2 === 1) l.rotateY(Math.PI / 2);
    l.translate(0, -linkRadius - i * pitch, 0);
    parts.push(l);
  }
  // Uçta asılı ağırlık / kanca: küçük kesik koni.
  const hook = new CylinderGeometry(wire * 2.2, wire * 3.6, linkRadius * 2.2, 6);
  hook.translate(0, -links * pitch - linkRadius * 1.6, 0);
  parts.push(hook);
  return merge(parts);
}

/** Mum kümesi gövdeleri: 3–4 farklı boyda mum + erimiş mum tabanı. Taban y=0. */
export function candleGeometry(seed: number): BufferGeometry {
  return merge(candleLayout(seed).map(({ x, z, h, r }): BufferGeometry => {
    const c = new CylinderGeometry(r * 0.92, r, h, 7, 2);
    const p = c.attributes.position as BufferAttribute;
    // Damlamalar: üst yarıda düzensiz şişkinlik.
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > -h * 0.2 && y < h * 0.49) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const d = 1 + 0.12 * Math.max(0, Math.sin(a * 3 + x * 17));
        p.setX(i, p.getX(i) * d);
        p.setZ(i, p.getZ(i) * d);
      }
    }
    c.translate(x, h / 2, z);
    return c;
  }).concat(puddle(seed)));
}

function puddle(seed: number): BufferGeometry {
  const rng = mulberry32(seed + 3);
  const g = new CylinderGeometry(0.2, 0.25, 0.03, 9);
  g.translate(rng.range(-0.02, 0.02), 0.015, 0);
  return g;
}

/** Mum alevleri: her mumun tepesinde küçük damla koni (emissive / temel malzemeyle). */
export function flameGeometry(seed: number): BufferGeometry {
  return merge(candleLayout(seed).map(({ x, z, h, r }): BufferGeometry => {
    // Damla: altı yuvarlak, üstü sivri (oktahedronun üst yarısı uzatılır).
    const f = new OctahedronGeometry(r * 0.75, 1);
    const p = f.attributes.position as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setY(i, y > 0 ? y * 2.8 : y * 1.1);
      if (y > 0) {
        const k = 1 - (y / (r * 0.75)) * 0.55;
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    f.translate(x, h + r * 0.95, z);
    return f;
  }));
}

/** Mum kümesindeki mumların deterministik yerleşimi (gövde ve alev aynı düzeni paylaşır). */
function candleLayout(seed: number): { x: number; z: number; h: number; r: number }[] {
  const rng = mulberry32(seed);
  const n = 3 + (rng.next() < 0.5 ? 1 : 0);
  const out: { x: number; z: number; h: number; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = i === 0 ? 0 : rng.range(0.1, 0.15);
    out.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, h: i === 0 ? rng.range(0.24, 0.32) : rng.range(0.1, 0.2), r: rng.range(0.045, 0.065) });
  }
  return out;
}
