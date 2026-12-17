/**
 * Boss'a özgü parçalar (Görev 13): sivri taç, kor çekirdek + çatlaklar, yırtık pelerin, dev satır.
 * Mesh uzayında (bağlama pozu) geometri; humanoid gövde/zırh parçalarıyla birlikte tek SkinnedMesh'e
 * birleştirilir. Yön: karakter +Z'ye bakar, solu +X.
 */
import { BoxGeometry, BufferAttribute, ConeGeometry, CylinderGeometry, ExtrudeGeometry, OctahedronGeometry, Shape, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import type { Rng } from '../../core/rng';
import { alignY, place, seg } from '../geom';
import type { Part } from '../humanoid/parts';
import type { Joints, Proportions } from '../humanoid/skeleton';
import type { BossDef } from './types';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

export function buildBossParts(def: BossDef, p: Proportions, j: Joints, rng: Rng): Part[] {
  return [...crown(def, p, j, rng), ...embers(def, p, j, rng), ...cloak(def, p, j, rng), ...cleaver(def, j, rng)];
}

/** Başı saran demir bant + öne doğru uzayan, dışa eğik sivri dikenler + alında kor taş. */
function crown(def: BossDef, p: Proportions, j: Joints, rng: Rng): Part[] {
  const c = def.palette;
  const hr = p.headRadius;
  const out: Part[] = [];
  const headC = j.head.clone().add(v(0, hr * 0.95, 0.01));
  const R = hr * def.crown.band;
  const bandY = headC.y + hr * 0.45;
  out.push({
    geo: place(new CylinderGeometry(R * 1.04, R * 0.98, hr * 0.42, seg(14), 1, true), v(headC.x, bandY, headC.z)),
    bone: 'head',
    mat: 'metal',
    color: c.metal,
  });
  out.push({
    geo: place(new TorusGeometry(R * 1.02, hr * 0.06, 5, seg(16)), v(headC.x, bandY - hr * 0.2, headC.z), [Math.PI / 2, 0, 0]),
    bone: 'head',
    mat: 'metal',
    color: c.trim,
  });
  const n = def.crown.spikes;
  for (let i = 0; i < n; i++) {
    // Ön (θ=0, +Z) en uzun; arkaya doğru kısalır.
    const th = (i / n) * Math.PI * 2;
    const front = 0.5 + 0.5 * Math.cos(th);
    const len = def.crown.height * (0.45 + 0.55 * front) * rng.range(0.85, 1.1);
    const base = v(headC.x + Math.sin(th) * R, bandY + hr * 0.12, headC.z + Math.cos(th) * R);
    const out2 = v(Math.sin(th), 0, Math.cos(th));
    const tip = base.clone().addScaledVector(out2, len * 0.32).add(v(0, len, 0));
    out.push({
      geo: alignY(place(new ConeGeometry(hr * 0.13 * (0.7 + 0.3 * front), len, 5), v(0, len / 2, 0)), base, tip),
      bone: 'head',
      mat: 'metal',
      color: i % 2 === 0 ? c.metal : c.trim,
    });
  }
  // Alında kor taş.
  out.push({
    geo: place(new OctahedronGeometry(hr * 0.17, 0), v(headC.x, bandY, headC.z + R * 1.06), [0, 0, 0], [0.8, 1.3, 0.6]),
    bone: 'head',
    mat: 'rune',
    color: c.rune,
  });
  return out;
}

/** Göğüste kor çekirdek (göğüslüğün önünde) + önkol ve üst kollarda kor çatlak şeritleri. */
function embers(def: BossDef, p: Proportions, j: Joints, rng: Rng): Part[] {
  const c = def.palette;
  const b = p.bulk;
  const out: Part[] = [];
  const coreC = j.chest.clone().add(v(0, (j.neck.y - j.chest.y) * 0.52, 0.2 * b));
  const r = def.embers.core;
  out.push({ geo: place(new OctahedronGeometry(r, 1), coreC, [0, 0, 0], [1, 1.25, 0.55]), bone: 'chest', mat: 'rune', color: c.rune });
  // Çekirdeği tutan demir çerçeve.
  out.push({
    geo: place(new TorusGeometry(r * 1.25, r * 0.22, 5, seg(10)), coreC.clone().add(v(0, 0, -0.01)), [0, 0, 0], [1, 1.25, 1]),
    bone: 'chest',
    mat: 'metal',
    color: c.trim,
  });
  // Çekirdekten yayılan çatlaklar.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const len = r * rng.range(1.4, 2.1);
    const p0 = coreC.clone().add(v(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.5, -0.01));
    const p1 = p0.clone().add(v(Math.cos(a) * len, Math.sin(a) * len, -0.02));
    out.push({ geo: alignY(place(new BoxGeometry(0.014, p0.distanceTo(p1), 0.02), v(0, p0.distanceTo(p1) / 2, 0)), p0, p1), bone: 'chest', mat: 'rune', color: c.rune });
  }
  // Kollarda çatlaklar (çıplak, kömürleşmiş deri üzerinde zikzak şerit).
  for (const s of [1, -1] as const) {
    const S = s === 1 ? 'L' : 'R';
    const segs: [Vector3, Vector3, 'arm' | 'forearm', number][] = [
      [j[`arm_${S}`], j[`forearm_${S}`], 'arm', 0.066 * b],
      [j[`forearm_${S}`], j[`hand_${S}`], 'forearm', 0.054 * b],
    ];
    for (const [a0, a1, bone, rad] of segs) {
      const axis = a1.clone().sub(a0);
      for (let k = 0; k < def.embers.cracks; k++) {
        const t0 = 0.12 + (k / def.embers.cracks) * 0.75;
        const t1 = t0 + 0.13;
        const ang = rng.range(-1.2, 1.6) + (k % 2) * 0.6;
        // Dış yüz (yana + öne) üzerinde.
        const off = v(Math.cos(ang) * s, 0, Math.sin(ang)).multiplyScalar(rad * 1.02);
        const q0 = a0.clone().addScaledVector(axis, t0).add(off);
        const q1 = a0.clone().addScaledVector(axis, t1).add(off.clone().applyAxisAngle(axis.clone().normalize(), 0.5));
        out.push({
          geo: alignY(place(new BoxGeometry(0.016, q0.distanceTo(q1), 0.016), v(0, q0.distanceTo(q1) / 2, 0)), q0, q1),
          bone: `${bone}_${S}`,
          mat: 'rune',
          color: c.rune,
        });
      }
    }
  }
  return out;
}

/** Omuzlardan arkaya sarkan, alt kenarı yırtık açık yarım silindir (çift yüzlü body malzemesi). */
function cloak(def: BossDef, p: Proportions, j: Joints, rng: Rng): Part[] {
  const d = def.cloak;
  const top = j.arm_L.y + 0.06;
  const rTop = p.shoulderWidth * 1.08;
  const rBot = p.shoulderWidth * d.flare;
  const rows = 8;
  const cols = 16;
  const span = Math.PI * 1.05;
  const g = new CylinderGeometry(rTop, rBot, d.length, cols, rows, true, Math.PI - span / 2, span);
  // Silindir merkezi y=0 → üst kenar `top`'a. Z'de basıklaştır (sırta yaslansın), hafif arkaya.
  g.translate(0, top - d.length / 2, 0);
  const pos = g.getAttribute('position') as BufferAttribute;
  const cut: number[] = [];
  for (let i = 0; i <= d.tatters; i++) cut.push(rng.range(0, 0.32));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const u = (top - y) / d.length; // 0 üst .. 1 alt
    // Yırtık alt kenar: saçak dişleri (açıya göre), yalnızca alt kısımda.
    const th = Math.atan2(x, -z) / span + 0.5; // 0..1
    const f = th * d.tatters;
    const tooth = Math.abs((f % 1) - 0.5) * 2; // 0 ortada 1 uçta
    const lift = (cut[Math.floor(f)] ?? 0) + tooth * 0.12;
    if (u > 0.55) y += lift * d.length * ((u - 0.55) / 0.45);
    // Arkada dalgalanma + aşağı doğru arkaya açılma.
    z = z * 0.62 - 0.05 - u * 0.16 + Math.sin(th * Math.PI * 5) * 0.025 * u;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return [
    {
      geo: g,
      bone: 'chest',
      mat: 'body',
      color: d.color,
      blend: { parent: 'spine', from: v(0, top, 0), to: v(0, top - d.length, 0), range: 0.9 },
    },
    // Yaka: omuz hattında kalın kürk/kül rulosu.
    {
      geo: place(new TorusGeometry(rTop * 0.82, 0.07 * p.bulk, 6, seg(14), Math.PI * 1.25), v(0, top - 0.02, -0.02), [Math.PI / 2, 0, Math.PI * 0.125 + Math.PI], [1, 0.75, 1]),
      bone: 'chest',
      mat: 'body',
      color: d.color,
    },
  ];
}

/** Dev satır: sağ elde dinlenme tutuşu (humanoid silahıyla aynı yön), dişli sırt, kor ağız. */
function cleaver(def: BossDef, j: Joints, rng: Rng): Part[] {
  const c = def.palette;
  const d = def.cleaver;
  const hand = j.hand_R;
  const fist = hand.clone().addScaledVector(hand.clone().sub(j.forearm_R).normalize(), 0.06);
  const dir = v(-0.1, -0.62, 0.78).normalize();
  const to = fist.clone().add(dir);
  const out: Part[] = [];
  const add = (geo: BufferGeometry, mat: Part['mat'], color: number): void => {
    out.push({ geo: alignY(geo, fist, to, Math.PI / 2), bone: 'hand_R', mat, color });
  };
  // Sap + kabza topuzu + balçak.
  add(place(new CylinderGeometry(0.028, 0.032, 0.5, 8), v(0, 0.02, 0)), 'body', c.leather);
  add(place(new SphereGeometry(0.05, seg(8), seg(6)), v(0, -0.25, 0)), 'metal', c.trim);
  add(place(new BoxGeometry(0.34, 0.06, 0.09), v(0, 0.24, 0)), 'metal', c.trim);
  // Bıçak: X'te genişlik (sırt −, ağız +), Y boyunca; dişli sırt.
  const L = d.length;
  const W = d.width;
  const s = new Shape();
  const y0 = 0.27;
  s.moveTo(-W * 0.3, y0);
  const n = d.teeth;
  for (let i = 0; i < n; i++) {
    const a = y0 + ((i + 0.3) / n) * L * 0.85;
    const b = y0 + ((i + 0.8) / n) * L * 0.85;
    s.lineTo(-W * 0.3, a);
    s.lineTo(-W * 0.3 - 0.07 * rng.range(0.7, 1.2), (a + b) / 2);
  }
  s.lineTo(-W * 0.32, y0 + L * 0.9);
  s.lineTo(-W * 0.1, y0 + L);
  s.quadraticCurveTo(W * 0.75, y0 + L * 1.02, W * 0.7, y0 + L * 0.78);
  s.lineTo(W * 0.62, y0 + L * 0.3);
  s.quadraticCurveTo(W * 0.55, y0 + 0.02, W * 0.2, y0);
  s.lineTo(-W * 0.3, y0);
  const blade = new ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1, curveSegments: 5 });
  blade.translate(0, 0, -0.025);
  add(blade, 'metal', c.metal);
  // Kor ağız şeridi (kesici kenar boyunca, bıçaktan biraz kalın).
  const edge = (a: number, b: number, x0: number, x1: number): void => {
    const p0 = v(x0, y0 + L * a, 0);
    const p1 = v(x1, y0 + L * b, 0);
    add(alignY(place(new BoxGeometry(0.022, p0.distanceTo(p1), 0.085), v(0, p0.distanceTo(p1) / 2, 0)), p0, p1), 'rune', c.rune);
  };
  edge(0.06, 0.3, W * 0.56, W * 0.66);
  edge(0.3, 0.76, W * 0.66, W * 0.74);
  // Bıçak gövdesinde iki rün oyuğu.
  add(place(new BoxGeometry(0.03, L * 0.35, 0.07), v(W * 0.12, y0 + L * 0.35, 0)), 'rune', c.rune);
  add(place(new BoxGeometry(0.03, L * 0.12, 0.07), v(W * 0.12, y0 + L * 0.62, 0)), 'rune', c.rune);
  return out;
}

