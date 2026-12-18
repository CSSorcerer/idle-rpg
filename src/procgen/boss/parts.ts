/**
 * Kül Tacı heykel parçaları (Görsel kalite aşama 2, TD-16). Humanoid zırh/gövdesi yerine boss'a özgü kütleler:
 * kambur gövde (göğüs/sırt tümseği, trapez, kaburga yanları, karın), kafatası yüzlü baş + boynuz tacı, kaslı
 * uzuvlar (süpürme), pençeli el/ayak, sırt/omuz/dirsek kemik dikenleri, göğüs kor yarığı + kaburgalar, peştamal,
 * dev satır. Deri parçalarında gürültü kıvrımı (geometri) + köşe boyası (kül kabarık/üst yüzlerde, oyuk koyu)
 * + kor maskesi (`ember` → shader çatlakları). Mesh uzayı (bağlama pozu): karakter +Z'ye bakar, solu +X.
 */
import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, ExtrudeGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import type { Rng } from '../../core/rng';
import { alignY, place, seg } from '../geom';
import type { Part, SkinOut } from '../skinned';
import type { BoneName, Joints, Proportions } from '../humanoid/skeleton';
import { Noise3 } from './noise3';
import { blob, bump, smooth, sweep, type SweepRadius } from './sculpt';
import type { BossDef } from './types';

type BPart = Part<BoneName>;
type Side = 1 | -1;
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const sideName = (s: Side): 'L' | 'R' => (s === 1 ? 'L' : 'R');

/** Üretim bağlamı: tanım, eklemler, gürültü, renkler (doğrusal). */
interface Ctx {
  def: BossDef;
  p: Proportions;
  j: Joints;
  rng: Rng;
  noise: Noise3;
  col: { skin: Color; ash: Color; bone: Color; horn: Color; iron: Color; cloth: Color };
  torsoC: Vector3;
}

export function buildBossParts(def: BossDef, p: Proportions, j: Joints, rng: Rng): BPart[] {
  const c = def.palette;
  const ctx: Ctx = {
    def,
    p,
    j,
    rng,
    noise: new Noise3(0x6b55),
    col: {
      skin: new Color(c.skin),
      ash: new Color(c.ash),
      bone: new Color(c.bone),
      horn: new Color(c.horn),
      iron: new Color(c.iron),
      cloth: new Color(c.cloth),
    },
    torsoC: v(0, j.chest.y + 0.13, -0.03),
  };
  return [...torso(ctx), ...head(ctx), ...arms(ctx), ...legs(ctx), ...ridges(ctx), ...fissure(ctx), ...loin(ctx), ...cleaver(ctx)];
}

// ── deri: kıvrım + boya ────────────────────────────────────────────────────

/** Normal boyunca gürültü kıvrımı (deri kırışığı/kas lifi) → normaller yeniden. */
function folds(ctx: Ctx, g: BufferGeometry, amp = 1, extra?: (p: Vector3) => number): BufferGeometry {
  const { fold, foldScale: f } = ctx.def.body;
  const pos = g.getAttribute('position') as BufferAttribute;
  const nor = g.getAttribute('normal') as BufferAttribute;
  const P = v(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    P.fromBufferAttribute(pos, i);
    // Uzun kıvrımlar (gerilmiş deri) + ince kırışık.
    let d = ctx.noise.fbm(P.x * f, P.y * f * 1.6, P.z * f, 3) * fold * amp;
    d += (ctx.noise.ridge(P.x * f * 3, P.y * f * 5, P.z * f * 3) - 0.6) * fold * 0.5 * amp;
    if (extra) d += extra(P);
    pos.setXYZ(i, P.x + nor.getX(i) * d, P.y + nor.getY(i) * d, P.z + nor.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
}

/** Kömür deri: kabarık + yukarı bakan yüzlerde kül, oyuklarda koyu; dönüş = kor maskesi. */
function skinPaint(ctx: Ctx, ember: number | ((p: Vector3) => number)): NonNullable<BPart['paint']> {
  const f = ctx.def.body.foldScale;
  return (p, n, c) => {
    const h = ctx.noise.fbm(p.x * f, p.y * f * 1.6, p.z * f, 3);
    const raised = smooth(-0.2, 0.45, h);
    const up = Math.max(n.y, 0);
    c.copy(ctx.col.skin).lerp(ctx.col.ash, raised * (0.25 + 0.6 * up));
    c.multiplyScalar(0.7 + 0.3 * raised);
    return typeof ember === 'number' ? ember : ember(p);
  };
}

/** Kemik/boynuz: kökte `base` → uçta kemik rengi, halka oyukları koyu (sweep `userData.t`). */
function bonePaint(ctx: Ctx, g: BufferGeometry, base: Color, tipBone = 0.85, rings = 0): NonNullable<BPart['paint']> {
  const ts = g.userData['t'] as Float32Array | undefined;
  return (_p, n, c, i) => {
    const t = ts ? (ts[i] ?? 1) : 0.5;
    c.copy(base).lerp(ctx.col.bone, Math.pow(t, 1.4) * tipBone);
    if (rings > 0) c.multiplyScalar(0.72 + 0.28 * Math.pow(Math.abs(Math.cos(t * Math.PI * rings)), 0.5));
    c.multiplyScalar(0.8 + 0.2 * Math.max(n.y, 0));
    return 0;
  };
}

/** Sivri, hafif kavisli kemik diken (taban → uç). */
function spike(base: Vector3, dir: Vector3, len: number, r: number, curl: Vector3, radial = 7): BufferGeometry {
  const d = dir.clone().normalize();
  const mid = base.clone().addScaledVector(d, len * 0.5).addScaledVector(curl, len * 0.08);
  const tip = base.clone().addScaledVector(d, len).addScaledVector(curl, len * 0.3);
  const start = base.clone().addScaledVector(d, -r * 0.8);
  return sweep([start, mid, tip], (t) => r * Math.pow(1 - t, 1.1) + 0.002, { radial: seg(radial), segments: seg(6), capStart: true });
}

// ── gövde ──────────────────────────────────────────────────────────────────

/** Gövde yüzey eşlemesi (birim yön → konum). Sırt dikenleri / yarık bunu yüzeye oturmak için de kullanır. */
function torsoMap(ctx: Ctx, d: Vector3, o: Vector3): Vector3 {
  const m = ctx.def.body.mass;
  const hunch = ctx.def.body.hunch;
  let x = d.x * 0.4 * m;
  let y = d.y * 0.4;
  let z = d.z * 0.27 * m;
  if (d.y < 0) {
    const k = -d.y;
    x *= 1 - 0.34 * Math.pow(k, 1.5);
    z *= 1 - 0.12 * k;
  }
  // Kambur: üst sırt tümseği (yukarı + arkaya).
  const hump = bump(d, 0, 0.55, -0.85, 0.55);
  z -= hump * hunch * 0.7;
  y += hump * hunch * 0.45;
  // Trapez: omuzdan boyuna kalkan kas.
  const trap = bump(d, 0.5, 0.85, -0.2, 0.3) + bump(d, -0.5, 0.85, -0.2, 0.3);
  y += trap * 0.11;
  // Göğüs kasları + ortada sternum oluğu.
  const pec = bump(d, 0.45, 0.32, 0.85, 0.28) + bump(d, -0.45, 0.32, 0.85, 0.28);
  z += pec * 0.07;
  const front = Math.max(d.z, 0);
  z -= front * (1 - smooth(0, 0.16, Math.abs(d.x))) * smooth(-0.6, 0.1, d.y) * 0.035;
  // Karın: yatay kas blokları.
  const ab = bump(d, 0, -0.45, 1, 0.5);
  z += ab * 0.018 * (0.5 + 0.5 * Math.cos(d.y * 26)) * (1 - smooth(0.05, 0.3, Math.abs(d.x)) * 0.5);
  // Yan kaburgalar (tırtıklı).
  const flank = bump(d, 1, 0.1, 0.25, 0.45) + bump(d, -1, 0.1, 0.25, 0.45);
  x += Math.sign(d.x) * flank * 0.014 * Math.sin(d.y * 30);
  return o.set(x + ctx.torsoC.x, y + ctx.torsoC.y, z + ctx.torsoC.z);
}

/** Gövde ağırlığı: dikey zincir (kalça → bel → göğüs), üst yanlar omuz kemiğiyle. */
function torsoSkin(ctx: Ctx): (p: Vector3, out: SkinOut<BoneName>) => void {
  const j = ctx.j;
  return (p, out) => {
    const ax = Math.abs(p.x);
    const sh = smooth(0.24, 0.4, ax) * smooth(j.chest.y + 0.12, j.chest.y + 0.28, p.y);
    if (sh > 0.01) {
      out.a = 'chest';
      out.b = p.x > 0 ? 'shoulder_L' : 'shoulder_R';
      out.w = 1 - sh * 0.5;
      return;
    }
    if (p.y >= j.chest.y) {
      out.a = 'chest';
      out.b = 'spine';
      out.w = 0.5 + 0.5 * smooth(j.chest.y, j.chest.y + 0.12, p.y);
    } else if (p.y >= j.spine.y) {
      out.a = 'spine';
      out.b = 'chest';
      out.w = 1 - 0.5 * smooth(j.spine.y + 0.08, j.chest.y, p.y);
    } else {
      out.a = 'spine';
      out.b = 'hips';
      out.w = 0.5 + 0.5 * smooth(j.hips.y - 0.02, j.spine.y, p.y);
    }
  };
}

function torso(ctx: Ctx): BPart[] {
  const j = ctx.j;
  const g = blob(seg(46), seg(34), (d, o) => torsoMap(ctx, d, o));
  folds(ctx, g, 1);
  const C = ctx.torsoC;
  const emberAt = (p: Vector3): number => {
    // Göğüs yarığı çevresi en yoğun; sırt tümseği + yanlar orta; karın alt.
    const fr = Math.exp(-((p.x * p.x) / 0.03 + ((p.y - (C.y + 0.05)) ** 2) / 0.05)) * smooth(-0.05, 0.12, p.z - C.z);
    const back = smooth(0.05, -0.2, p.z - C.z) * 0.6;
    return Math.min(1, 0.32 + fr * 0.75 + back);
  };
  const out: BPart[] = [{ geo: g, bone: 'chest', mat: 'body', color: 0, skin: torsoSkin(ctx), paint: skinPaint(ctx, emberAt) }];
  // Leğen: kalçayı kapatan basık kütle.
  const pel = blob(seg(24), seg(16), (d, o) => {
    o.set(d.x * 0.27, d.y * 0.17, d.z * 0.2 - 0.02);
    if (d.y < 0) o.x *= 1 - 0.2 * -d.y;
    o.y += j.hips.y - 0.02;
  });
  folds(ctx, pel, 0.7);
  out.push({ geo: pel, bone: 'hips', mat: 'body', color: 0, paint: skinPaint(ctx, 0.3) });
  // Demir kemer + kemik toka.
  out.push({
    geo: place(new TorusGeometry(1, 0.035, seg(5), seg(28)), v(0, j.hips.y + 0.07, -0.02), [Math.PI / 2, 0, 0], [0.31, 0.24, 1]),
    bone: 'hips',
    mat: 'metal',
    color: ctx.def.palette.iron,
  });
  out.push({
    geo: place(new SphereGeometry(0.06, seg(8), seg(6)), v(0, j.hips.y + 0.07, 0.235), [0, 0, 0], [1.2, 1, 0.6]),
    bone: 'hips',
    mat: 'metal',
    color: ctx.def.palette.bone,
  });
  // Boyun: kalın, kısa, öne eğik (başı kamburun önüne taşır).
  const nb = v(0, j.neck.y - 0.14, -0.04);
  const nt = v(0, j.head.y + 0.04, 0.05);
  const neck = sweep([nb, nb.clone().lerp(nt, 0.5).add(v(0, 0, -0.01)), nt], (t, a) => (0.15 - 0.03 * t) * (1 + 0.08 * Math.cos(a * 2)), {
    radial: seg(18),
    segments: seg(6),
    side: v(1, 0, 0),
  });
  folds(ctx, neck, 1, (p) => Math.sin(p.y * 90) * 0.004);
  out.push({ geo: neck, bone: 'neck', mat: 'body', color: 0, blend: { parent: 'chest', from: nb, to: nt, range: 0.8 }, paint: skinPaint(ctx, 0.35) });
  return out;
}

// ── baş + boynuz tacı ──────────────────────────────────────────────────────

function head(ctx: Ctx): BPart[] {
  const { j, p, def, rng } = ctx;
  const hr = p.headRadius;
  const H = j.head.clone().add(v(0, hr * 0.75, 0.07));
  const out: BPart[] = [];
  const skull = blob(seg(30), seg(22), (d, o) => {
    let x = d.x * hr;
    let y = d.y * hr * 0.92;
    let z = d.z * hr * 1.08;
    // Kalın kaş kemiği (öne taşar), göz çukurları, elmacık, öne uzayan çene.
    const brow = bump(d, 0, 0.38, 0.92, 0.22);
    z += brow * 0.04;
    y += brow * 0.012;
    const eye = bump(d, 0.38, 0.12, 0.92, 0.06) + bump(d, -0.38, 0.12, 0.92, 0.06);
    x *= 1 - eye * 0.1;
    y *= 1 - eye * 0.1;
    z *= 1 - eye * 0.14;
    const cheek = bump(d, 0.72, -0.12, 0.68, 0.2) + bump(d, -0.72, -0.12, 0.68, 0.2);
    x *= 1 + cheek * 0.12;
    const jaw = bump(d, 0, -0.55, 0.85, 0.5);
    z += jaw * 0.085;
    y -= jaw * 0.04;
    x *= 1 + jaw * 0.12;
    // Arka kafa basık, tepe hafif sırtlı.
    if (d.z < 0) z *= 0.88;
    y += bump(d, 0, 1, 0.1, 0.3) * 0.015 * (1 - Math.abs(d.x) * 3);
    o.set(x + H.x, y + H.y, z + H.z);
  });
  folds(ctx, skull, 0.6);
  out.push({
    geo: skull,
    bone: 'head',
    mat: 'body',
    color: 0,
    blend: { parent: 'neck', from: H.clone().add(v(0, -hr * 1.1, 0)), to: H, range: 0.6 },
    paint: skinPaint(ctx, (q) => 0.12 + 0.2 * smooth(H.y, H.y - hr, q.y)),
  });
  // Gözler (kaş altında, çekik) + ağız yarığı (kor) + dişler.
  for (const s of [1, -1] as const) {
    out.push({
      geo: place(new SphereGeometry(0.03, seg(8), seg(6)), v(H.x + s * hr * 0.37, H.y + hr * 0.08, H.z + hr * 0.9), [0, 0, s * 0.35], [1.6, 0.6, 0.7]),
      bone: 'head',
      mat: 'rune',
      color: def.palette.rune,
    });
  }
  const mouthC = v(H.x, H.y - hr * 0.5, H.z + hr * 1.08);
  out.push({ geo: place(new SphereGeometry(1, seg(12), seg(6)), mouthC, [0, 0, 0], [hr * 0.6, hr * 0.16, hr * 0.14]), bone: 'head', mat: 'rune', color: def.palette.rune });
  const teeth = 6;
  for (let i = 0; i < teeth; i++) {
    const x = (i / (teeth - 1) - 0.5) * hr * 0.9;
    const z = mouthC.z + 0.012 - Math.abs(x) * 0.25;
    const g = spike(v(mouthC.x + x, mouthC.y + hr * 0.1, z), v(0, -1, 0.15), 0.035 * rng.range(0.8, 1.2), 0.009, v(0, 0, 0.3), 5);
    out.push({ geo: g, bone: 'head', mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.bone, 0) });
  }
  // Çene köşelerinden yukarı kıvrılan iki diş (tusk).
  for (const s of [1, -1] as const) {
    const b0 = v(H.x + s * hr * 0.42, H.y - hr * 0.62, H.z + hr * 0.82);
    const g = sweep([b0, b0.clone().add(v(s * 0.02, 0.04, 0.03)), b0.clone().add(v(s * 0.035, 0.085, 0.02))], (t) => 0.017 * (1 - t) + 0.002, {
      radial: seg(6),
      segments: seg(5),
      capStart: true,
    });
    out.push({ geo: g, bone: 'head', mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.bone, 0) });
  }
  // Ana boynuzlar: şakaktan dışa-arkaya → yukarı → uç öne-içe kıvrılır; halka sırtlı, basık kesit.
  const L = def.horns.length;
  const sp = def.horns.spread;
  for (const s of [1, -1] as const) {
    const B = v(H.x + s * hr * 0.72, H.y + hr * 0.42, H.z - hr * 0.05);
    const pts = [
      B.clone().add(v(-s * 0.03, -0.02, 0.01)),
      B.clone().add(v(s * 0.22 * sp * L, 0.04 * L, -0.06 * L)),
      B.clone().add(v(s * 0.46 * sp * L, 0.15 * L, -0.07 * L)),
      B.clone().add(v(s * 0.62 * sp * L, 0.33 * L, 0.0)),
      B.clone().add(v(s * 0.63 * sp * L, 0.5 * L, 0.14 * L)),
      B.clone().add(v(s * 0.52 * sp * L, 0.6 * L, 0.27 * L)),
    ];
    const R = def.horns.radius;
    const rad: SweepRadius = (t, a) => {
      const ring = 1 + 0.09 * Math.pow(Math.abs(Math.cos(t * Math.PI * 11)), 6);
      return (R * Math.pow(1 - t, 0.9) + 0.003) * ring * (1 + 0.16 * Math.cos(2 * a));
    };
    const g = sweep(pts, rad, { radial: seg(12), segments: seg(30), capStart: true });
    out.push({ geo: g, bone: 'head', mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.8, 11) });
  }
  // Taç: başın arkasını yelpaze gibi saran sivri boynuz halkası (ortada en uzun) + kökünde kor halkası.
  const n = def.horns.crownSpikes;
  const ringC = v(H.x, H.y + hr * 0.62, H.z - hr * 0.1);
  const ringR = hr * 0.82;
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1) - 0.5; // −0.5..0.5
    const th = Math.PI + u * Math.PI * 1.25; // arka merkezli
    const out2 = v(Math.sin(th), 0, Math.cos(th));
    const base = ringC.clone().addScaledVector(out2, ringR);
    const len = def.horns.crownHeight * (1 - Math.abs(u) * 0.9) * rng.range(0.85, 1.12) + 0.04;
    const dir = out2.clone().multiplyScalar(0.35).add(v(0, 1, 0));
    const g = spike(base, dir, len, 0.026, out2, 7);
    out.push({ geo: g, bone: 'head', mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.7) });
  }
  out.push({
    geo: place(new TorusGeometry(ringR * 1.02, 0.011, seg(5), seg(30)), ringC.clone().add(v(0, 0.012, 0)), [Math.PI / 2 - 0.12, 0, 0]),
    bone: 'head',
    mat: 'rune',
    color: def.palette.rune,
  });
  return out;
}

// ── kollar ─────────────────────────────────────────────────────────────────

function arms(ctx: Ctx): BPart[] {
  const out: BPart[] = [];
  for (const s of [1, -1] as const) out.push(...arm(ctx, s));
  return out;
}

function arm(ctx: Ctx, s: Side): BPart[] {
  const { j, def, rng } = ctx;
  const S = sideName(s);
  const a0 = j[`arm_${S}`];
  const f0 = j[`forearm_${S}`];
  const h0 = j[`hand_${S}`];
  const out: BPart[] = [];
  // Omuz (deltoid) kütlesi — üst yarısı göğüsle karışır.
  // Basık, içe (trapeze) doğru uzayan kütle: küre değil, gövdeye kaynaşan kas.
  const dc = a0.clone().add(v(-s * 0.01, 0.01, -0.02));
  const del = blob(seg(22), seg(16), (d, o) => {
    const inner = Math.max(0, -d.x * s);
    o.set(d.x * (0.2 + inner * 0.06), d.y * (0.14 - inner * 0.03), d.z * 0.18);
    o.y += bump(d, s, 0.5, 0, 0.6) * 0.035 - Math.max(0, -d.y) * 0.03;
    o.add(dc);
  });
  folds(ctx, del, 0.9);
  out.push({
    geo: del,
    bone: `arm_${S}`,
    mat: 'body',
    color: 0,
    skin: (q, o) => {
      o.a = `arm_${S}`;
      o.b = `shoulder_${S}`;
      o.w = 1 - 0.5 * smooth(a0.y - 0.02, a0.y + 0.12, q.y);
    },
    paint: skinPaint(ctx, 0.55),
  });
  // Omuz dikenleri (yukarı-dışa).
  for (let k = 0; k < def.ridges.shoulderSpikes; k++) {
    const u = (k + 0.5) / def.ridges.shoulderSpikes - 0.5;
    const base = dc.clone().add(v(s * 0.05, 0.12, u * 0.2 - 0.02));
    const dir = v(s * 0.55, 1, u * 0.5 - 0.25);
    const g = spike(base, dir, def.ridges.height * (0.9 - Math.abs(u) * 0.8) * rng.range(0.85, 1.1), 0.032, v(s, 0, -0.3).normalize(), 7);
    out.push({ geo: g, bone: `arm_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.8) });
  }
  // Üst kol: ön (biceps) ve arka (triceps) şişkinliği.
  const upper = sweep(
    [a0, a0.clone().lerp(f0, 0.5), f0],
    (t, a) => {
      const belly = Math.sin(Math.PI * Math.min(1, t * 1.15));
      const bi = Math.pow(Math.max(0, Math.cos(a)), 2) * 0.18 + Math.pow(Math.max(0, -Math.cos(a)), 2) * 0.12;
      return (0.135 - 0.035 * t) * (1 + bi * belly);
    },
    { radial: seg(16), segments: seg(12), side: v(0, 0, 1) },
  );
  folds(ctx, upper, 1);
  out.push({ geo: upper, bone: `arm_${S}`, mat: 'body', color: 0, blend: { parent: `shoulder_${S}`, from: a0, to: f0, range: 0.3 }, paint: skinPaint(ctx, 0.5) });
  // Önkol: dirsekte kalın, bilekte incelir; dış sırtta kemik plakaları.
  const fore = sweep(
    [f0, f0.clone().lerp(h0, 0.5), h0],
    (t, a) => {
      const mus = Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.9));
      return (0.118 - 0.042 * t) * (1 + 0.14 * mus * Math.pow(Math.abs(Math.cos(a)), 1.5));
    },
    { radial: seg(16), segments: seg(12), side: v(0, 0, 1) },
  );
  folds(ctx, fore, 1);
  out.push({ geo: fore, bone: `forearm_${S}`, mat: 'body', color: 0, blend: { parent: `arm_${S}`, from: f0, to: h0, range: 0.15 }, paint: skinPaint(ctx, 0.9) });
  const axis = h0.clone().sub(f0);
  const outward = v(s, 0, -0.35).normalize();
  for (let k = 0; k < 3; k++) {
    const t = 0.25 + k * 0.22;
    const base = f0.clone().addScaledVector(axis, t).addScaledVector(outward, 0.08);
    const g = spike(base, outward.clone().add(v(0, 0.55, 0)), 0.09 + 0.03 * (2 - k), 0.024, v(0, 1, 0), 6);
    out.push({ geo: g, bone: `forearm_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.75) });
  }
  // Dirsek dikeni (geriye).
  {
    const g = spike(f0.clone().add(v(0, 0.02, -0.07)), v(s * 0.2, -0.25, -1), 0.17, 0.035, v(0, -1, 0), 7);
    out.push({ geo: g, bone: `forearm_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.8) });
  }
  out.push(...hand(ctx, s));
  return out;
}

/** Pençeli el: avuç kütlesi + içe kıvrılan 4 parmak + başparmak, uçlarda kemik pençe. */
function hand(ctx: Ctx, s: Side): BPart[] {
  const { j, def } = ctx;
  const S = sideName(s);
  const f0 = j[`forearm_${S}`];
  const h0 = j[`hand_${S}`];
  const dir = h0.clone().sub(f0).normalize();
  const inward = v(-s, 0, 0);
  const fwd = v(0, 0, 1);
  const out: BPart[] = [];
  const pc = h0.clone().addScaledVector(dir, 0.07);
  const palm = blob(seg(16), seg(12), (d, o) => {
    // Yerel: x yana (avuç kalınlığı ince), y el boyunca, z öne (genişlik).
    o.set(0, 0, 0)
      .addScaledVector(v(s, 0, 0), d.x * 0.055)
      .addScaledVector(dir, d.y * 0.09)
      .addScaledVector(fwd, d.z * 0.085)
      .add(pc);
  });
  folds(ctx, palm, 0.6);
  out.push({ geo: palm, bone: `hand_${S}`, mat: 'body', color: 0, blend: { parent: `forearm_${S}`, from: h0.clone().addScaledVector(dir, -0.02), to: pc, range: 0.5 }, paint: skinPaint(ctx, 0.3) });
  const clawLen = def.claws.hand;
  for (let k = 0; k < 5; k++) {
    const thumb = k === 4;
    const zOff = thumb ? 0.085 : (k / 3 - 0.5) * 0.12;
    const base = thumb ? pc.clone().addScaledVector(fwd, 0.08).addScaledVector(dir, -0.02) : pc.clone().addScaledVector(dir, 0.08).addScaledVector(fwd, zOff);
    const len = thumb ? 0.09 : 0.12 + (k === 1 || k === 2 ? 0.02 : 0);
    const d0 = thumb ? dir.clone().add(fwd).normalize() : dir.clone();
    const p1 = base.clone().addScaledVector(d0, len * 0.55);
    const p2 = p1.clone().addScaledVector(d0, len * 0.35).addScaledVector(inward, len * 0.3);
    const p3 = p2.clone().addScaledVector(inward, len * 0.35).addScaledVector(d0, len * 0.1);
    const finger = sweep([base, p1, p2, p3], (t) => 0.024 - 0.008 * t, { radial: seg(7), segments: seg(7), capStart: true, capEnd: true });
    folds(ctx, finger, 0.3);
    out.push({ geo: finger, bone: `hand_${S}`, mat: 'body', color: 0, paint: skinPaint(ctx, 0.15) });
    const tipDir = p3.clone().sub(p2).normalize();
    const claw = sweep(
      [p3.clone().addScaledVector(tipDir, -0.01), p3.clone().addScaledVector(tipDir, clawLen * 0.5).addScaledVector(dir, clawLen * 0.1), p3.clone().addScaledVector(tipDir, clawLen * 0.8).addScaledVector(dir, -clawLen * 0.15)],
      (t) => 0.017 * Math.pow(1 - t, 1.2) + 0.0015,
      { radial: seg(6), segments: seg(6), capStart: true },
    );
    out.push({ geo: claw, bone: `hand_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, claw, ctx.col.horn, 0.9) });
  }
  return out;
}

// ── bacaklar ───────────────────────────────────────────────────────────────

function legs(ctx: Ctx): BPart[] {
  const out: BPart[] = [];
  for (const s of [1, -1] as const) out.push(...leg(ctx, s));
  return out;
}

function leg(ctx: Ctx, s: Side): BPart[] {
  const { j, def } = ctx;
  const S = sideName(s);
  const t0 = j[`thigh_${S}`];
  const k0 = j[`shin_${S}`];
  const f0 = j[`foot_${S}`];
  const out: BPart[] = [];
  const thigh = sweep(
    [t0.clone().add(v(s * 0.01, 0.06, 0)), t0.clone().lerp(k0, 0.5), k0],
    (t, a) => {
      const quad = Math.pow(Math.max(0, Math.cos(a)), 2) * 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      return (0.165 - 0.065 * t) * (1 + quad);
    },
    { radial: seg(16), segments: seg(12), side: v(0, 0, 1) },
  );
  folds(ctx, thigh, 1);
  out.push({ geo: thigh, bone: `thigh_${S}`, mat: 'body', color: 0, blend: { parent: 'hips', from: t0, to: k0, range: 0.25 }, paint: skinPaint(ctx, 0.35) });
  // Diz kemiği dikeni (öne-yukarı).
  {
    const g = spike(k0.clone().add(v(0, 0.02, 0.07)), v(0, 0.5, 1), 0.11, 0.035, v(0, 1, 0), 7);
    out.push({ geo: g, bone: `shin_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.8) });
  }
  const shin = sweep(
    [k0, k0.clone().lerp(f0, 0.5), f0.clone().add(v(0, 0.02, 0))],
    (t, a) => {
      const calf = Math.pow(Math.max(0, -Math.cos(a)), 2) * 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.6));
      return (0.105 - 0.035 * t) * (1 + calf);
    },
    { radial: seg(16), segments: seg(12), side: v(0, 0, 1) },
  );
  folds(ctx, shin, 1);
  out.push({ geo: shin, bone: `shin_${S}`, mat: 'body', color: 0, blend: { parent: `thigh_${S}`, from: k0, to: f0, range: 0.15 }, paint: skinPaint(ctx, 0.6) });
  // Kaval önünde kemik sırtı.
  for (let k = 0; k < 2; k++) {
    const base = k0.clone().lerp(f0, 0.3 + k * 0.25).add(v(0, 0, 0.085));
    const g = spike(base, v(0, 0.7, 1), 0.06, 0.02, v(0, 1, 0), 6);
    out.push({ geo: g, bone: `shin_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.7) });
  }
  // Ayak: tabanı zemine basık kütle + 3 öne pençe + topuk mahmuzu.
  const fc = f0.clone().add(v(0, -0.03, 0.06));
  const foot = blob(seg(18), seg(12), (d, o) => {
    o.set(d.x * 0.09, d.y * 0.065, d.z * 0.14);
    o.add(fc);
    if (o.y < 0.004) o.y = 0.004;
  });
  folds(ctx, foot, 0.5);
  out.push({ geo: foot, bone: `foot_${S}`, mat: 'body', color: 0, blend: { parent: `shin_${S}`, from: fc.clone().add(v(0, 0.08, 0)), to: fc, range: 0.6 }, paint: skinPaint(ctx, 0.2) });
  for (let k = 0; k < 3; k++) {
    const x = (k - 1) * 0.055;
    const base = fc.clone().add(v(x, -0.01, 0.1));
    const tipDir = v(x * 1.5, 0, 1).normalize();
    const L = def.claws.foot * (k === 1 ? 1.15 : 1);
    const p1 = base.clone().addScaledVector(tipDir, L * 0.5).add(v(0, 0.01, 0));
    const p2 = base.clone().addScaledVector(tipDir, L).setY(0.006);
    const g = sweep([base, p1, p2], (t) => 0.026 * Math.pow(1 - t, 1.1) + 0.002, { radial: seg(7), segments: seg(6), capStart: true });
    out.push({ geo: g, bone: `foot_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.9) });
  }
  {
    const g = spike(fc.clone().add(v(0, 0.02, -0.12)), v(0, 0.3, -1), 0.08, 0.024, v(0, -1, 0), 6);
    out.push({ geo: g, bone: `foot_${S}`, mat: 'metal', color: 0, paint: bonePaint(ctx, g, ctx.col.horn, 0.8) });
  }
  return out;
}

// ── sırt dikenleri, göğüs yarığı, peştamal ─────────────────────────────────

function ridges(ctx: Ctx): BPart[] {
  const { def, rng } = ctx;
  const out: BPart[] = [];
  const n = def.ridges.count;
  const d = v(0, 0, 0);
  const S = v(0, 0, 0);
  const skin = torsoSkin(ctx);
  for (let k = 0; k < n; k++) {
    const u = k / Math.max(1, n - 1);
    // Boyun dibinden (önde-yukarı) bele (aşağı) sırt orta hattı.
    d.set(0, 0.9 - u * 1.25, -0.55).normalize();
    torsoMap(ctx, d, S);
    const at = S.clone();
    const nrm = S.clone().sub(ctx.torsoC).normalize();
    const h = def.ridges.height * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.25 + u * 1.1))) * rng.range(0.85, 1.1);
    const g = spike(S.clone().addScaledVector(nrm, -0.01), nrm.clone().add(v(0, 0.5, 0)), h, 0.045, v(0, 0.3, -1), 7);
    out.push({ geo: g, bone: 'chest', mat: 'metal', color: 0, skin: (_p, o) => skin(at, o), paint: bonePaint(ctx, g, ctx.col.horn, 0.8) });
    // Kürek kemikleri boyunca yan küçük dikenler (üst yarı).
    if (u < 0.6) {
      for (const s of [1, -1] as const) {
        d.set(s * 0.32, 0.75 - u * 1.1, -0.6).normalize();
        const Q = torsoMap(ctx, d, v(0, 0, 0));
        const qn = Q.clone().sub(ctx.torsoC).normalize();
        const g2 = spike(Q.clone().addScaledVector(qn, -0.01), qn.clone().add(v(0, 0.4, 0)), h * 0.45, 0.026, v(s * 0.3, 0.3, -1), 6);
        out.push({ geo: g2, bone: 'chest', mat: 'metal', color: 0, skin: (_p, o) => skin(Q, o), paint: bonePaint(ctx, g2, ctx.col.horn, 0.7) });
      }
    }
  }
  return out;
}

/** Göğüs ortasında dikey kor yarığı (gövde yüzeyine gömülü basık şerit) + üstünden geçen kaburgalar. */
function fissure(ctx: Ctx): BPart[] {
  const { def, rng } = ctx;
  const out: BPart[] = [];
  const F = def.fissure;
  const d = v(0, 0, 0);
  // Yüzeyde dikey çizgi: yön y'si → konum; uzunluğu F.length olacak şekilde ölçekle.
  const pts: Vector3[] = [];
  for (let k = 0; k <= 4; k++) {
    const u = k / 4;
    d.set(0.03 * Math.sin(u * 9), 0.55 - u * 0.75, 1).normalize();
    pts.push(torsoMap(ctx, d, v(0, 0, 0)).add(v(0, 0, -0.006)));
  }
  const jag: number[] = [];
  for (let k = 0; k <= 8; k++) jag.push(rng.range(0.7, 1.25));
  const rad: SweepRadius = (t, a) => {
    const prof = Math.pow(Math.sin(Math.PI * t), 0.7) * (jag[Math.round(t * 8)] ?? 1);
    const w = F.width * prof + 0.002;
    const dz = 0.022 * prof + 0.002;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return 1 / Math.sqrt((c * c) / (w * w) + (s * s) / (dz * dz));
  };
  out.push({ geo: sweep(pts, rad, { radial: seg(10), segments: seg(16), side: v(1, 0, 0) }), bone: 'chest', mat: 'rune', color: def.palette.rune, skin: torsoSkin(ctx) });
  // Kaburgalar: yarığın üstünden yana kavisli kemik çubuklar.
  for (let r = 0; r < F.ribs; r++) {
    const u = 0.25 + (r / Math.max(1, F.ribs - 1)) * 0.5;
    const yd = 0.55 - u * 0.75;
    const a = torsoMap(ctx, d.set(0.2, yd + 0.02, 1).normalize(), v(0, 0, 0));
    const m = torsoMap(ctx, d.set(0, yd, 1).normalize(), v(0, 0, 0)).add(v(0, 0, 0.022));
    const b = torsoMap(ctx, d.set(-0.2, yd + 0.02, 1).normalize(), v(0, 0, 0));
    const g = sweep([a, m, b], (t) => 0.014 + 0.006 * Math.sin(Math.PI * t), { radial: seg(7), segments: seg(8), capStart: true, capEnd: true });
    out.push({ geo: g, bone: 'chest', mat: 'metal', color: 0, skin: torsoSkin(ctx), paint: bonePaint(ctx, g, ctx.col.bone, 0, 0) });
  }
  return out;
}

/** Ön/arka yırtık peştamal (kalçaya bağlı, alt kenarı saçaklı, hafif kavisli). */
function loin(ctx: Ctx): BPart[] {
  const { j, rng } = ctx;
  const out: BPart[] = [];
  for (const side of [1, -1] as const) {
    const w = side === 1 ? 0.3 : 0.4;
    const len = side === 1 ? 0.5 : 0.62;
    const g = new PlaneGeometry(w, len, seg(6), seg(8));
    const pos = g.getAttribute('position') as BufferAttribute;
    const cuts: number[] = [];
    for (let k = 0; k <= 6; k++) cuts.push(rng.range(0, 0.18));
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      let y = pos.getY(i);
      const u = 0.5 - y / len; // 0 üst .. 1 alt
      const col = Math.min(6, Math.floor((x / w + 0.5) * 6.999));
      if (u > 0.6) y += (cuts[col] ?? 0) * len * ((u - 0.6) / 0.4);
      const z = side * (0.23 + u * 0.06 - Math.abs(x) * 0.25) + Math.sin(x * 20) * 0.01;
      pos.setXYZ(i, x * (1 + u * 0.15), j.hips.y + 0.05 - (0.5 * len - y), z - 0.02);
    }
    g.computeVertexNormals();
    out.push({
      geo: g,
      bone: 'hips',
      mat: 'body',
      color: 0,
      paint: (p, _n, c) => {
        c.copy(ctx.col.cloth).multiplyScalar(0.75 + 0.5 * ctx.noise.sample(p.x * 30, p.y * 12, p.z * 30));
        return 0;
      },
    });
  }
  return out;
}

// ── silah ──────────────────────────────────────────────────────────────────

/** Dev satır: sağ elde dinlenme tutuşu, dişli sırt, kor ağız + rün oyukları. */
function cleaver(ctx: Ctx): BPart[] {
  const { j, def, rng } = ctx;
  const c = def.palette;
  const d = def.cleaver;
  const hand = j.hand_R;
  const fist = hand.clone().addScaledVector(hand.clone().sub(j.forearm_R).normalize(), 0.08);
  const dir = v(-0.1, -0.62, 0.78).normalize();
  const to = fist.clone().add(dir);
  const out: BPart[] = [];
  const add = (geo: BufferGeometry, mat: BPart['mat'], color: number): void => {
    out.push({ geo: alignY(geo, fist, to, Math.PI / 2), bone: 'hand_R', mat, color });
  };
  add(place(new CylinderGeometry(0.03, 0.035, 0.52, seg(8)), v(0, 0.02, 0)), 'body', c.cloth);
  add(place(new SphereGeometry(0.055, seg(8), seg(6)), v(0, -0.26, 0)), 'metal', c.bone);
  add(place(new BoxGeometry(0.38, 0.065, 0.1), v(0, 0.25, 0)), 'metal', c.iron);
  const L = d.length;
  const W = d.width;
  const s = new Shape();
  const y0 = 0.28;
  s.moveTo(-W * 0.3, y0);
  for (let i = 0; i < d.teeth; i++) {
    const a = y0 + ((i + 0.3) / d.teeth) * L * 0.85;
    const b = y0 + ((i + 0.8) / d.teeth) * L * 0.85;
    s.lineTo(-W * 0.3, a);
    s.lineTo(-W * 0.3 - 0.075 * rng.range(0.7, 1.2), (a + b) / 2);
  }
  s.lineTo(-W * 0.32, y0 + L * 0.9);
  s.lineTo(-W * 0.1, y0 + L);
  s.quadraticCurveTo(W * 0.75, y0 + L * 1.02, W * 0.7, y0 + L * 0.78);
  s.lineTo(W * 0.62, y0 + L * 0.3);
  s.quadraticCurveTo(W * 0.55, y0 + 0.02, W * 0.2, y0);
  s.lineTo(-W * 0.3, y0);
  const blade = new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1, curveSegments: seg(6) });
  blade.translate(0, 0, -0.025);
  add(blade, 'metal', c.iron);
  const edge = (a: number, b: number, x0: number, x1: number): void => {
    const p0 = v(x0, y0 + L * a, 0);
    const p1 = v(x1, y0 + L * b, 0);
    add(alignY(place(new BoxGeometry(0.024, p0.distanceTo(p1), 0.085), v(0, p0.distanceTo(p1) / 2, 0)), p0, p1), 'rune', c.rune);
  };
  edge(0.06, 0.3, W * 0.56, W * 0.66);
  edge(0.3, 0.76, W * 0.66, W * 0.74);
  add(place(new BoxGeometry(0.03, L * 0.35, 0.07), v(W * 0.12, y0 + L * 0.35, 0)), 'rune', c.rune);
  add(place(new BoxGeometry(0.03, L * 0.12, 0.07), v(W * 0.12, y0 + L * 0.62, 0)), 'rune', c.rune);
  return out;
}
