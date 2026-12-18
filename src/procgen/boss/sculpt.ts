/**
 * Boss heykel yardımcıları (Görsel kalite aşama 2, TD-16): küre tabanlı serbest biçimli kütle (`blob`) ve eğri
 * boyunca değişken kesitli süpürme (`sweep`: boynuz, pençe, kemik diken, kas uzvu). Hepsi indeksli, normalleri
 * kaynaşmış köşelerden hesaplanır (dikişsiz pürüzsüz gölgeleme). Yalnız üretimde çalışır (update döngüsü değil).
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, SphereGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Birim küre yönünden konuma eşleyen serbest kütle. `map(d, out)`: d birim yön (paylaşılan; saklama),
 * out'a mesh uzayı konumu yazılır.
 */
export function blob(segW: number, segH: number, map: (d: Vector3, out: Vector3) => void): BufferGeometry {
  const s = new SphereGeometry(1, segW, segH);
  s.deleteAttribute('uv');
  s.deleteAttribute('normal');
  const g = mergeVertices(s, 1e-6);
  s.dispose();
  const pos = g.getAttribute('position') as BufferAttribute;
  const d = new Vector3();
  const o = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    map(d, o);
    pos.setXYZ(i, o.x, o.y, o.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Süpürme kesit yarıçapı: t ∈ [0,1] eğri boyunca, a ∈ [0,2π) kesit açısı (0 = yan vektör yönü). */
export type SweepRadius = (t: number, a: number) => number;

export interface SweepOptions {
  radial: number;
  segments: number;
  /** Başlangıç ucunu kapat (taban). Uç yarıçapı ~0 ise sivri biter, ayrıca kapak gerekmez. */
  capStart?: boolean;
  capEnd?: boolean;
  /** İlk kesitin "yan" yönü için ipucu (yoksa dünya Y/X'ten seçilir). */
  side?: Vector3;
}

/**
 * Noktalardan geçen Catmull-Rom eğrisi boyunca, paralel taşımalı çerçeveyle (bükülmesiz) kesit süpürme.
 * Yan vektör = kesitte a=0 yönü; üst vektör = a=π/2.
 */
export function sweep(points: readonly Vector3[], radius: SweepRadius, o: SweepOptions): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => p.clone()), false, 'centripetal');
  const S = o.segments;
  const R = o.radial;
  const ps: Vector3[] = [];
  const ts: Vector3[] = [];
  for (let i = 0; i <= S; i++) {
    ps.push(curve.getPointAt(i / S));
    ts.push(curve.getTangentAt(i / S).normalize());
  }
  // Paralel taşıma.
  const t0 = ts[0]!;
  let side = (o.side ? o.side.clone() : Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).projectOnPlane(t0).normalize();
  const sides: Vector3[] = [side.clone()];
  for (let i = 1; i <= S; i++) {
    side = side.clone().projectOnPlane(ts[i]!).normalize();
    sides.push(side.clone());
  }
  const verts: number[] = [];
  const idx: number[] = [];
  const up = new Vector3();
  for (let i = 0; i <= S; i++) {
    const t = i / S;
    const p = ps[i]!;
    const sd = sides[i]!;
    up.crossVectors(ts[i]!, sd).normalize();
    for (let k = 0; k < R; k++) {
      const a = (k / R) * Math.PI * 2;
      const r = radius(t, a);
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      verts.push(p.x + sd.x * c + up.x * s, p.y + sd.y * c + up.y * s, p.z + sd.z * c + up.z * s);
    }
  }
  for (let i = 0; i < S; i++) {
    for (let k = 0; k < R; k++) {
      const a = i * R + k;
      const b = i * R + ((k + 1) % R);
      const c = (i + 1) * R + k;
      const d = (i + 1) * R + ((k + 1) % R);
      idx.push(a, c, b, b, c, d);
    }
  }
  const cap = (ring: number, center: Vector3, flip: boolean): void => {
    const ci = verts.length / 3;
    verts.push(center.x, center.y, center.z);
    for (let k = 0; k < R; k++) {
      const a = ring * R + k;
      const b = ring * R + ((k + 1) % R);
      if (flip) idx.push(ci, a, b);
      else idx.push(ci, b, a);
    }
  };
  if (o.capStart) cap(0, ps[0]!.clone().addScaledVector(ts[0]!, -radius(0, 0) * 0.4), true);
  if (o.capEnd) cap(S, ps[S]!.clone().addScaledVector(ts[S]!, radius(1, 0) * 0.4), false);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Köşe başına eğri parametresi (boyama: boynuz kökü → uç). Kapak merkezleri uçlarda.
  const tArr = new Float32Array(verts.length / 3);
  for (let i = 0; i < tArr.length; i++) tArr[i] = i < (S + 1) * R ? Math.floor(i / R) / S : i === (S + 1) * R && o.capStart ? 0 : 1;
  g.userData['t'] = tArr;
  return g;
}

/** Yumuşak tümsek: merkez yöne açısal yakınlık (d·c) → [0,1], `width` ~ kosinüs eşiği aralığı. */
export function bump(d: Vector3, cx: number, cy: number, cz: number, width: number): number {
  const l = Math.hypot(cx, cy, cz);
  const k = (d.x * cx + d.y * cy + d.z * cz) / l;
  const t = Math.max(0, (k - (1 - width)) / width);
  return t * t * (3 - 2 * t);
}

export function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}
