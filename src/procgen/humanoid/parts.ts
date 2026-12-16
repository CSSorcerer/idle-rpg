/**
 * Humanoid gövde ve zırh parçaları. Her parça mesh uzayında (bağlama pozu) geometri,
 * bağlı olduğu kemik, malzeme yuvası ve renk taşır. Birleştirme: HumanoidGenerator.
 */
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  OctahedronGeometry,
  Shape,
  ExtrudeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Rng } from '../../core/rng';
import { alignY, lathe, limb, place, seg } from '../geom';
import type { BoneName, Joints, Proportions } from './skeleton';
import type { HumanoidDef } from './types';

export type MaterialSlot = 'body' | 'metal' | 'rune';

export interface Part {
  geo: BufferGeometry;
  bone: BoneName;
  mat: MaterialSlot;
  color: number;
  /** Eklemde yumuşak geçiş: from→to ekseninde başlangıçtaki `range` oranı parent ile karışır. */
  blend?: { parent: BoneName; from: Vector3; to: Vector3; range: number };
}

type Side = 1 | -1;
const SIDES: readonly Side[] = [1, -1];
const sfx = (s: Side): 'L' | 'R' => (s === 1 ? 'L' : 'R');

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Dikey gövde parçası: Y'de lathe, x/z ölçekli, p0'a taşınır. */
function trunk(
  p0: Vector3,
  height: number,
  profile: ReadonlyArray<readonly [number, number]>,
  sx: number,
  sz: number,
  seg = 12,
): BufferGeometry {
  return place(lathe(profile, height, seg), p0, [0, 0, 0], [sx, 1, sz]);
}

export function buildBody(def: HumanoidDef, p: Proportions, j: Joints): Part[] {
  const b = p.bulk;
  const c = def.palette;
  const parts: Part[] = [];

  // Pelvis
  parts.push({
    geo: place(new SphereGeometry(0.14 * b, seg(12), seg(8)), j.hips.clone().add(v(0, -0.03, 0)), [0, 0, 0], [1.2, 0.85, 0.85]),
    bone: 'hips',
    mat: 'body',
    color: c.cloth,
  });

  // Karın (spine)
  const abH = j.chest.y - j.spine.y + 0.06;
  parts.push({
    geo: trunk(j.spine.clone().add(v(0, -0.06, 0)), abH, [[0.13 * b, 0], [0.135 * b, 0.5], [0.15 * b, 1]], 1.15, 0.9),
    bone: 'spine',
    mat: 'body',
    color: c.cloth,
    blend: { parent: 'hips', from: j.spine, to: j.chest, range: 0.5 },
  });

  // Göğüs kafesi (V siluet)
  const chH = j.neck.y - j.chest.y + 0.02;
  parts.push({
    geo: trunk(
      j.chest.clone(),
      chH,
      [[0.15 * b, 0], [0.18 * b, 0.45], [0.18 * b, 0.75], [0.1 * b, 0.97], [0, 1]],
      1.32,
      0.9,
    ),
    bone: 'chest',
    mat: 'body',
    color: c.cloth,
    blend: { parent: 'spine', from: j.chest, to: j.neck, range: 0.3 },
  });

  // Boyun
  parts.push({
    geo: limb(j.neck.clone().add(v(0, -0.02, 0)), j.head.clone().add(v(0, 0.04, 0)), 0.05 * b, 0.045 * b, 8),
    bone: 'neck',
    mat: 'body',
    color: c.skin,
  });

  // Baş
  const hr = p.headRadius;
  const headC = j.head.clone().add(v(0, hr * 0.95, 0.01));
  if (def.head === 'skull') {
    parts.push({ geo: place(new SphereGeometry(hr, seg(12), seg(10)), headC, [0, 0, 0], [0.88, 1.05, 1]), bone: 'head', mat: 'body', color: c.skin });
    // Çene
    parts.push({
      geo: place(new BoxGeometry(hr * 1.1, hr * 0.45, hr * 0.9), headC.clone().add(v(0, -hr * 0.75, hr * 0.25))),
      bone: 'head',
      mat: 'body',
      color: c.skin,
    });
    // Göz çukurları (koyu) + parıltı
    for (const s of SIDES) {
      const e = headC.clone().add(v(0.035 * s, 0.01, hr * 0.84));
      parts.push({ geo: place(new SphereGeometry(hr * 0.26, seg(8), seg(6)), e), bone: 'head', mat: 'body', color: 0x050405 });
      parts.push({ geo: place(new SphereGeometry(hr * 0.1, seg(6), seg(4)), e.clone().add(v(0, 0, hr * 0.12))), bone: 'head', mat: 'rune', color: c.rune });
    }
  } else {
    parts.push({ geo: place(new SphereGeometry(hr, seg(14), seg(10)), headC, [0, 0, 0], [0.9, 1.08, 1]), bone: 'head', mat: 'body', color: c.skin });
  }

  for (const s of SIDES) {
    const S = sfx(s);
    const arm = j[`arm_${S}`];
    const fore = j[`forearm_${S}`];
    const hand = j[`hand_${S}`];
    const thigh = j[`thigh_${S}`];
    const shin = j[`shin_${S}`];
    const foot = j[`foot_${S}`];

    // Omuz kası (deltoid)
    parts.push({
      geo: place(new SphereGeometry(0.085 * b, seg(10), seg(8)), arm.clone().add(v(0.01 * s, -0.01, 0))),
      bone: `arm_${S}`,
      mat: 'body',
      color: c.cloth,
      blend: { parent: `shoulder_${S}`, from: arm, to: fore, range: 0.35 },
    });
    parts.push({
      geo: limb(arm, fore, 0.068 * b, 0.056 * b),
      bone: `arm_${S}`,
      mat: 'body',
      color: c.cloth,
      blend: { parent: `shoulder_${S}`, from: arm, to: fore, range: 0.2 },
    });
    parts.push({
      geo: limb(fore, hand, 0.056 * b, 0.044 * b),
      bone: `forearm_${S}`,
      mat: 'body',
      color: c.skin,
      blend: { parent: `arm_${S}`, from: fore, to: hand, range: 0.15 },
    });
    // Yumruk
    const hd = hand.clone().sub(fore).normalize();
    parts.push({
      geo: place(new SphereGeometry(0.05 * Math.max(b, 0.85), 8, 6), hand.clone().addScaledVector(hd, 0.05), [0, 0, 0], [0.85, 1.25, 1]),
      bone: `hand_${S}`,
      mat: 'body',
      color: c.skin,
    });

    parts.push({
      geo: limb(thigh, shin, 0.095 * b, 0.068 * b),
      bone: `thigh_${S}`,
      mat: 'body',
      color: c.cloth,
      blend: { parent: 'hips', from: thigh, to: shin, range: 0.25 },
    });
    parts.push({
      geo: limb(shin, foot, 0.066 * b, 0.048 * b),
      bone: `shin_${S}`,
      mat: 'body',
      color: c.leather,
      blend: { parent: `thigh_${S}`, from: shin, to: foot, range: 0.15 },
    });
    const fh = foot.y;
    parts.push({
      geo: place(new BoxGeometry(0.1 * Math.max(b, 0.9), fh, 0.25), v(foot.x, fh / 2, foot.z + 0.05)),
      bone: `foot_${S}`,
      mat: 'body',
      color: c.leather,
    });
  }
  return parts;
}

export function buildArmor(def: HumanoidDef, p: Proportions, j: Joints, rng: Rng): Part[] {
  const a = def.armor;
  const c = def.palette;
  const b = p.bulk;
  const hr = p.headRadius;
  const parts: Part[] = [];
  const headC = j.head.clone().add(v(0, hr * 0.95, 0.01));

  // --- Kask ---
  if (a.helmet === 'great') {
    const R = hr * 1.2;
    parts.push({
      geo: trunk(
        j.head.clone().add(v(0, -0.02, 0)),
        hr * 2.35,
        [[R * 0.92, 0], [R, 0.25], [R * 1.02, 0.6], [R * 0.88, 0.86], [R * 0.45, 1], [0, 1.02]],
        0.95,
        1.05,
        12,
      ),
      bone: 'head',
      mat: 'metal',
      color: c.metal,
    });
    // Tepe sırtı
    parts.push({
      geo: place(new BoxGeometry(0.02, hr * 0.5, hr * 2.2), headC.clone().add(v(0, hr * 0.95, -0.01))),
      bone: 'head',
      mat: 'metal',
      color: c.trim,
    });
    // Vizör yarığı (parlayan gözler)
    parts.push({
      geo: place(new BoxGeometry(hr * 1.05, 0.016, 0.03), headC.clone().add(v(0, hr * 0.05, R * 1.02))),
      bone: 'head',
      mat: 'rune',
      color: c.rune,
    });
    // Dikey burun siperi
    parts.push({
      geo: place(new BoxGeometry(0.022, hr * 0.9, 0.03), headC.clone().add(v(0, -hr * 0.4, R * 1.04))),
      bone: 'head',
      mat: 'metal',
      color: c.trim,
    });
  } else if (a.helmet === 'horned') {
    parts.push({
      geo: place(new SphereGeometry(hr * 1.15, seg(12), seg(8), 0, Math.PI * 2, 0, Math.PI * 0.55), headC.clone()),
      bone: 'head',
      mat: 'metal',
      color: c.metal,
    });
    for (const s of SIDES) {
      const base = headC.clone().add(v(hr * 0.95 * s, hr * 0.3, 0));
      const mid = base.clone().add(v(0.09 * s, 0.07, 0.02));
      const tip = mid.clone().add(v(0.02 * s, 0.14, 0.05));
      parts.push({ geo: limb(base, mid, 0.032, 0.022, 8), bone: 'head', mat: 'body', color: 0xd8ccb0 });
      parts.push({ geo: alignY(place(new ConeGeometry(0.022, mid.distanceTo(tip), 8), v(0, mid.distanceTo(tip) / 2, 0)), mid, tip), bone: 'head', mat: 'body', color: 0xd8ccb0 });
    }
  } else if (a.helmet === 'hood') {
    const gap = 1.5;
    parts.push({
      geo: place(
        new SphereGeometry(hr * 1.3, seg(14), seg(10), Math.PI / 2 + gap / 2, Math.PI * 2 - gap, 0, Math.PI * 0.78),
        headC.clone().add(v(0, 0.01, -0.015)),
        [0, 0, 0],
        [1, 1.12, 1.08],
      ),
      bone: 'head',
      mat: 'body',
      color: c.cloth,
    });
    // Omuzlara dökülen pelerin yakası
    parts.push({
      geo: trunk(j.neck.clone().add(v(0, -0.07, -0.01)), 0.14, [[0.21 * b + 0.04, 0], [0.12 * b + 0.04, 0.7], [0.07, 1]], 1.4, 1.0, 12),
      bone: 'chest',
      mat: 'body',
      color: c.cloth,
    });
  }

  // --- Omuzluklar ---
  if (a.pauldrons) {
    const sz = a.pauldrons.size;
    for (const s of SIDES) {
      const S = sfx(s);
      const arm = j[`arm_${S}`];
      const R = 0.11 * sz * Math.max(b, 0.8);
      const center = arm.clone().add(v(0.015 * s, 0.035, 0));
      const tilt = -0.45 * s;
      // Ana kubbe + 2 alt kat
      parts.push({
        geo: place(new SphereGeometry(R, seg(14), seg(8), 0, Math.PI * 2, 0, 1.3), center.clone(), [0, 0, tilt], [1.15, 0.8, 1.05]),
        bone: `shoulder_${S}`,
        mat: 'metal',
        color: c.metal,
      });
      for (let k = 1; k <= 2; k++) {
        const o = center.clone().add(v(0.035 * k * s, -0.045 * k, 0));
        parts.push({
          geo: place(new SphereGeometry(R * (1 - 0.08 * k), seg(12), seg(6), 0, Math.PI * 2, 0.75, 0.55), o, [0, 0, tilt * 1.4], [1.1, 0.8, 1.05]),
          bone: `shoulder_${S}`,
          mat: 'metal',
          color: k === 2 ? c.trim : c.metal,
        });
      }
      // Dikenler
      const n = a.pauldrons.spikes;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5;
        const len = R * rng.range(0.7, 1.0) * (1 - Math.abs(t) * 0.5);
        const base = center.clone().add(v(R * 0.25 * s, R * 0.55, t * R * 1.1));
        const tip = base.clone().add(v(len * 0.55 * s, len, t * len * 0.3));
        parts.push({
          geo: alignY(place(new ConeGeometry(R * 0.13, len, 6), v(0, len / 2, 0)), base, tip),
          bone: `shoulder_${S}`,
          mat: 'metal',
          color: c.trim,
        });
      }
    }
  }

  // --- Göğüslük ---
  if (a.chest) {
    const chH = j.neck.y - j.chest.y;
    parts.push({
      geo: trunk(
        j.chest.clone().add(v(0, -0.03, 0.005)),
        chH,
        [[0.16 * b, 0], [0.195 * b, 0.45], [0.195 * b, 0.78], [0.12 * b, 0.97], [0.06, 1]],
        1.3,
        0.97,
        10,
      ),
      bone: 'chest',
      mat: 'metal',
      color: c.metal,
      blend: { parent: 'spine', from: j.chest, to: j.neck, range: 0.25 },
    });
    // Ön sırt + rün taşı
    const front = 0.195 * b * 0.97;
    parts.push({
      geo: place(new BoxGeometry(0.025, chH * 0.75, 0.03), j.chest.clone().add(v(0, chH * 0.42, front + 0.005))),
      bone: 'chest',
      mat: 'metal',
      color: c.trim,
    });
    parts.push({
      geo: place(new OctahedronGeometry(0.032, 0), j.chest.clone().add(v(0, chH * 0.55, front + 0.02)), [0, 0, 0], [1, 1.3, 0.6]),
      bone: 'chest',
      mat: 'rune',
      color: c.rune,
    });
  }

  // --- Kemer ---
  if (a.belt) {
    const y = j.spine.clone().add(v(0, -0.01, 0));
    parts.push({
      geo: place(new TorusGeometry(0.135 * b, 0.022, 5, 18), y, [Math.PI / 2, 0, 0], [1.16, 0.82, 1.4]),
      bone: 'spine',
      mat: 'body',
      color: c.leather,
    });
    parts.push({
      geo: place(new BoxGeometry(0.06, 0.05, 0.02), y.clone().add(v(0, 0, 0.135 * b * 0.82 + 0.015))),
      bone: 'spine',
      mat: 'metal',
      color: c.trim,
    });
    // Ön peştamal
    parts.push({
      geo: place(new BoxGeometry(0.13 * b, 0.3, 0.012), j.hips.clone().add(v(0, -0.17, 0.125 * b))),
      bone: 'hips',
      mat: 'body',
      color: c.cloth,
    });
  }

  // --- Uyluk plakaları ---
  if (a.tassets) {
    for (const s of SIDES) {
      const S = sfx(s);
      const t = j[`thigh_${S}`];
      const r = 0.11 * b;
      parts.push({
        geo: place(new CylinderGeometry(r, r * 1.25, 0.22, 10, 1, true, 0.55 * s - 1.0, 2.0), t.clone().add(v(0, -0.08, 0))),
        bone: `thigh_${S}`,
        mat: 'metal',
        color: c.metal,
        blend: { parent: 'hips', from: t, to: j[`shin_${S}`], range: 0.15 },
      });
    }
  }

  // --- Eldivenler ---
  if (a.gauntlets) {
    for (const s of SIDES) {
      const S = sfx(s);
      const fore = j[`forearm_${S}`];
      const hand = j[`hand_${S}`];
      const p0 = fore.clone().lerp(hand, 0.38);
      const r = 0.05 * Math.max(b, 0.85);
      parts.push({
        geo: alignY(lathe([[r * 1.15, 0], [r * 1.2, 0.55], [r * 1.55, 1]], p0.distanceTo(hand), 10), p0, hand),
        bone: `forearm_${S}`,
        mat: 'metal',
        color: c.metal,
      });
    }
  }

  // --- Çizmeler ---
  if (a.boots) {
    for (const s of SIDES) {
      const S = sfx(s);
      const shin = j[`shin_${S}`];
      const foot = j[`foot_${S}`];
      const top = shin.clone().lerp(foot, 0.4);
      const r = 0.058 * b;
      parts.push({
        geo: alignY(lathe([[r * 1.2, 0], [r * 1.25, 0.8], [r * 1.7, 1]], foot.distanceTo(top), 10), foot, top),
        bone: `shin_${S}`,
        mat: 'metal',
        color: c.metal,
      });
      // Diz kapağı
      parts.push({
        geo: place(new SphereGeometry(r * 1.2, seg(8), seg(6), 0, Math.PI * 2, 0, Math.PI / 2), shin.clone().add(v(0, 0, r * 0.55)), [Math.PI / 2.2, 0, 0], [1, 1, 0.7]),
        bone: `shin_${S}`,
        mat: 'metal',
        color: c.trim,
      });
      const fh = foot.y;
      parts.push({
        geo: place(new BoxGeometry(0.12 * b, fh * 0.6, 0.27), v(foot.x, fh * 0.75, foot.z + 0.06)),
        bone: `foot_${S}`,
        mat: 'metal',
        color: c.metal,
      });
    }
  }

  // --- Silah (sağ el) ---
  if (a.weapon) parts.push(...buildWeapon(def, j, rng));
  return parts;
}

function buildWeapon(def: HumanoidDef, j: Joints, rng: Rng): Part[] {
  const c = def.palette;
  const hand = j.hand_R;
  const fist = hand.clone().addScaledVector(hand.clone().sub(j.forearm_R).normalize(), 0.05);
  // Kabza yönü: ileri-aşağı (dinlenme tutuşu)
  const dir = v(-0.12, -0.68, 0.72).normalize();
  const to = fist.clone().add(dir);
  const parts: Part[] = [];
  const add = (geo: BufferGeometry, mat: MaterialSlot, color: number): void => {
    parts.push({ geo: alignY(geo, fist, to, Math.PI / 2), bone: 'hand_R', mat, color });
  };

  if (def.armor.weapon === 'greatsword') {
    const blade = 0.88 + rng.range(-0.04, 0.04);
    add(place(new CylinderGeometry(0.018, 0.02, 0.26, 8), v(0, -0.02, 0)), 'body', c.leather);
    add(place(new SphereGeometry(0.032, seg(8), seg(6)), v(0, -0.17, 0)), 'metal', c.trim);
    add(place(new BoxGeometry(0.3, 0.035, 0.05), v(0, 0.12, 0)), 'metal', c.trim);
    // Elmas kesitli bıçak
    add(place(lathe([[0.065, 0], [0.058, 0.82], [0, 1]], blade, 4), v(0, 0.13, 0), [0, Math.PI / 4, 0], [1, 1, 0.22]), 'metal', 0x9aa0a8);
    // Rün oluğu
    add(place(new BoxGeometry(0.012, blade * 0.55, 0.026), v(0, 0.13 + blade * 0.35, 0)), 'rune', c.rune);
  } else if (def.armor.weapon === 'axe') {
    const haft = 0.85;
    add(place(new CylinderGeometry(0.016, 0.019, haft, 8), v(0, haft * 0.32, 0)), 'body', c.leather);
    const shape = new Shape();
    shape.moveTo(0, 0.06);
    shape.quadraticCurveTo(0.12, 0.1, 0.2, 0.17);
    shape.quadraticCurveTo(0.15, 0, 0.2, -0.13);
    shape.quadraticCurveTo(0.1, -0.06, 0, -0.06);
    shape.lineTo(0, 0.06);
    const head = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1, curveSegments: 6 });
    add(place(head, v(0.01, haft * 0.7, -0.01)), 'metal', c.metal);
    add(place(new BoxGeometry(0.008, 0.2, 0.04), v(0.19, haft * 0.7 + 0.02, 0)), 'rune', c.rune);
  }
  return parts;
}
