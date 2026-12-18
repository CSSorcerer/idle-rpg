/**
 * Humanoid gövde ve zırh parçaları. Her parça mesh uzayında (bağlama pozu) geometri,
 * bağlı olduğu kemik, malzeme yuvası ve renk taşır. Birleştirme: HumanoidGenerator.
 */
import {
  BoxGeometry,
  BufferAttribute,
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

import type { MaterialSlot, Part as SkinPart, SkinOut } from '../skinned';
import { SURF } from '../characterSurface';

export type { MaterialSlot };
export type Part = SkinPart<BoneName>;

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


/** Deterministik [0,1) karma (rng akışını değiştirmeden: yeni parçalar eski seed sonuçlarını bozmasın). */
function hash01(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Gövde yüksekliğine göre omurga zinciri ağırlığı (pelerin/etek, aşama 4): göğüs → omurga → kalça arası
 * yumuşak geçiş; `side` verilirse alt kısım o tarafın uyluğuna da kayar (yürürken bacak içinden geçmesin).
 */
function trunkSkin(j: Joints, sideReach: number) {
  return (p: Vector3, o: SkinOut<BoneName>): void => {
    const y = p.y;
    if (y >= j.chest.y) {
      o.a = 'chest';
      o.b = 'spine';
      o.w = Math.min(1, 0.5 + (y - j.chest.y) / Math.max(0.05, j.neck.y - j.chest.y));
    } else if (y >= j.spine.y) {
      o.a = 'spine';
      o.b = 'chest';
      o.w = 0.5 + 0.5 * (1 - (y - j.spine.y) / Math.max(0.05, j.chest.y - j.spine.y));
    } else if (y >= j.hips.y || sideReach <= 0) {
      o.a = 'hips';
      o.b = 'spine';
      o.w = Math.min(1, 0.5 + (j.spine.y - y) / Math.max(0.05, j.spine.y - j.hips.y) * 0.5);
    } else {
      // Kalça altı: dışa doğru uyluğa kayar.
      const side = p.x >= 0 ? 'thigh_L' : 'thigh_R';
      const depth = Math.min(1, (j.hips.y - y) / 0.35);
      const lateral = Math.min(1, Math.abs(p.x) / Math.max(0.05, Math.abs(j.thigh_L.x) * 2));
      o.a = 'hips';
      o.b = side;
      o.w = 1 - sideReach * depth * lateral;
    }
  };
}

/** Sırt pelerini: omuzdan sarkan, alta doğru genişleyip geriye açılan kıvrımlı kumaş tabaka (tek yüz, DoubleSide). */
function capeGeo(j: Joints, b: number, cape: NonNullable<HumanoidDef['armor']['cape']>, salt: number): BufferGeometry {
  const cols = seg(10);
  const rows = 9;
  const top = j.neck.y - 0.035;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const rx = (0.2 + 0.09 * Math.min(1, t * 4)) * b * cape.width * (1 + 0.3 * t);
    const rz = 0.12 + 0.11 * Math.min(1, t * 3.5) + 0.07 * t;
    const A = 1.05 + 0.15 * t;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const a = (u - 0.5) * 2 * A;
      // Dikey kıvrımlar alta doğru derinleşir.
      const fold = Math.sin(u * Math.PI * 6) * 0.018 * t;
      let y = top - t * cape.length;
      if (r === rows && cape.tatter > 0) y += hash01(c, salt) * cape.tatter * 0.22;
      else if (r === rows - 1 && cape.tatter > 0) y += hash01(c + 50, salt) * cape.tatter * 0.05;
      pos.push(Math.sin(a) * rx, y, j.chest.z - Math.cos(a) * (rz + fold) - 0.03 * t);
    }
  }
  const w = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * w + c;
      idx.push(i, i + w, i + 1, i + 1, i + w, i + w + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Kafatası (çene, koyu göz çukurları + parlayan gözler). */
function skullHead(hr: number, headC: Vector3, bone: number, rune: number): Part[] {
  const parts: Part[] = [];
  parts.push({ geo: place(new SphereGeometry(hr, seg(12), seg(10)), headC, [0, 0, 0], [0.88, 1.05, 1]), bone: 'head', mat: 'body', color: bone });
  parts.push({
    geo: place(new BoxGeometry(hr * 1.1, hr * 0.45, hr * 0.9), headC.clone().add(v(0, -hr * 0.75, hr * 0.25))),
    bone: 'head',
    mat: 'body',
    color: bone,
  });
  for (const s of SIDES) {
    const e = headC.clone().add(v(0.035 * s, 0.01, hr * 0.84));
    parts.push({ geo: place(new SphereGeometry(hr * 0.26, seg(8), seg(6)), e), bone: 'head', mat: 'body', color: 0x050405 });
    parts.push({ geo: place(new SphereGeometry(hr * 0.1, seg(6), seg(4)), e.clone().add(v(0, 0, hr * 0.12))), bone: 'head', mat: 'rune', color: rune });
  }
  return parts;
}

/**
 * İskelet gövdesi (body: 'bone'): omurlar, kaburga kafesi, ince kemik uzuvlar + eklem topuzları,
 * kafatası ve yırtık peştamal. Renk: palette.skin = kemik.
 */
function buildBoneBody(def: HumanoidDef, p: Proportions, j: Joints): Part[] {
  const c = def.palette;
  const k = c.skin;
  const parts: Part[] = [];
  const add = (geo: BufferGeometry, bone: BoneName, color = k, blend?: Part['blend']): void => {
    parts.push(blend ? { geo, bone, mat: 'body', color, blend } : { geo, bone, mat: 'body', color });
  };
  const knob = (pos: Vector3, r: number, bone: BoneName): void =>
    add(place(new SphereGeometry(r, seg(7), seg(5)), pos), bone);

  // Leğen kemiği: yatık halka + sakrum
  add(place(new TorusGeometry(0.085, 0.026, 5, seg(12)), j.hips.clone().add(v(0, -0.03, 0)), [Math.PI / 2.4, 0, 0], [1.45, 1, 0.9]), 'hips');
  add(place(new BoxGeometry(0.06, 0.07, 0.04), j.hips.clone().add(v(0, -0.02, -0.07))), 'hips');

  // Omurga: hafif S eğrili omurlar + ince bağlayıcı
  const nV = 10;
  const top = j.neck.clone();
  for (let i = 0; i < nV; i++) {
    const t = i / (nV - 1);
    const pt = j.hips.clone().lerp(top, t);
    pt.z -= 0.035 + 0.025 * Math.sin(t * Math.PI);
    const bone: BoneName = pt.y < j.spine.y + 0.02 ? 'hips' : pt.y < j.chest.y ? 'spine' : 'chest';
    add(place(new CylinderGeometry(0.022, 0.024, 0.028, 6), pt), bone);
  }
  add(limb(j.spine.clone().add(v(0, -0.06, -0.05)), j.chest.clone().add(v(0, 0.02, -0.055)), 0.013, 0.013, 5), 'spine', k, {
    parent: 'hips',
    from: j.spine,
    to: j.chest,
    range: 0.4,
  });

  // Kaburga kafesi: önü açık eliptik halkalar (aşağı doğru daralır)
  const chH = j.neck.y - j.chest.y;
  for (let i = 0; i < 5; i++) {
    const y = j.chest.y + chH * (0.12 + 0.17 * i);
    const R = 0.1 + 0.035 * Math.sin(((i + 1) / 6) * Math.PI) - 0.012 * Math.max(0, i - 3);
    const ring = place(new TorusGeometry(R, 0.011, 4, seg(14), Math.PI * 2 * 0.8), v(0, 0, 0), [Math.PI / 2, 0, (126 * Math.PI) / 180]);
    add(place(ring, v(0, y, -0.035), [0.12, 0, 0], [1.3, 1, 0.92]), 'chest');
  }
  // Göğüs kemiği
  add(place(new BoxGeometry(0.03, chH * 0.55, 0.018), v(0, j.chest.y + chH * 0.52, 0.09)), 'chest');

  // Boyun omurları
  add(limb(j.neck.clone().add(v(0, -0.02, -0.02)), j.head.clone().add(v(0, 0.04, 0)), 0.022, 0.02, 6), 'neck');

  // Kafatası
  const hr = p.headRadius;
  parts.push(...skullHead(hr, j.head.clone().add(v(0, hr * 0.95, 0.01)), k, c.rune));

  for (const s of SIDES) {
    const S = sfx(s);
    const arm = j[`arm_${S}`];
    const fore = j[`forearm_${S}`];
    const hand = j[`hand_${S}`];
    const thigh = j[`thigh_${S}`];
    const shin = j[`shin_${S}`];
    const foot = j[`foot_${S}`];

    // Köprücük kemiği + omuz başı
    add(limb(j.neck.clone().add(v(0.02 * s, -0.04, 0.02)), arm.clone().add(v(-0.01 * s, 0.02, 0)), 0.014, 0.014, 5), 'chest');
    knob(arm.clone().add(v(0.005 * s, 0, 0)), 0.035, `arm_${S}`);
    // Üst kol + dirsek
    add(limb(arm, fore, 0.024, 0.019, 6), `arm_${S}`);
    knob(fore, 0.025, `forearm_${S}`);
    // Önkol: iki ince kemik
    for (const o of [-0.012, 0.012]) {
      add(limb(fore.clone().add(v(0, 0, o)), hand.clone().add(v(0, 0, o * 0.6)), 0.012, 0.011, 5), `forearm_${S}`);
    }
    // El: avuç + parmaklar
    const hd = hand.clone().sub(fore).normalize();
    const palm = hand.clone().addScaledVector(hd, 0.035);
    add(place(new BoxGeometry(0.035, 0.05, 0.045), palm), `hand_${S}`);
    for (const o of [-0.014, 0, 0.014]) {
      add(limb(palm.clone().add(v(0, -0.02, o)), palm.clone().add(v(-0.008 * s, -0.07, o * 1.2)), 0.007, 0.005, 4), `hand_${S}`);
    }

    // Uyluk + diz kapağı
    add(limb(thigh, shin, 0.03, 0.024, 6), `thigh_${S}`, k, { parent: 'hips', from: thigh, to: shin, range: 0.2 });
    knob(shin.clone().add(v(0, 0.01, 0.015)), 0.032, `shin_${S}`);
    // Kaval (iki kemik)
    add(limb(shin, foot, 0.022, 0.017, 6), `shin_${S}`);
    add(limb(shin.clone().add(v(0.018 * s, -0.02, -0.01)), foot.clone().add(v(0.014 * s, 0.02, -0.01)), 0.01, 0.009, 4), `shin_${S}`);
    // Ayak: topuk + tarak
    const fh = foot.y;
    knob(v(foot.x, fh * 0.8, foot.z - 0.02), 0.03, `foot_${S}`);
    add(place(new BoxGeometry(0.06, fh * 0.55, 0.19), v(foot.x, fh * 0.3, foot.z + 0.07)), `foot_${S}`);
  }

  // Yırtık peştamal (ön + arka şerit)
  for (const [z, w, h] of [
    [0.085, 0.14, 0.32],
    [-0.1, 0.12, 0.26],
  ] as const) {
    add(place(new BoxGeometry(w, h, 0.01), j.hips.clone().add(v(0, -0.05 - h / 2, z)), [z > 0 ? -0.06 : 0.08, 0, 0]), 'hips', c.cloth);
  }
  return parts;
}

export function buildBody(def: HumanoidDef, p: Proportions, j: Joints): Part[] {
  if (def.body === 'bone') return buildBoneBody(def, p, j);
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
    parts.push(...skullHead(hr, headC, c.skin, c.rune));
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
      if (a.pauldrons.rim) {
        // Kubbe kenarında süs şeridi (aşınmış kenar okunur) + altta deri kayış.
        const ring = new TorusGeometry(R * Math.sin(1.3) * 1.01, R * 0.07, 4, seg(16));
        ring.rotateX(Math.PI / 2);
        ring.translate(0, R * Math.cos(1.3), 0);
        parts.push({ geo: place(ring, center.clone(), [0, 0, tilt], [1.15, 0.8, 1.05]), bone: `shoulder_${S}`, mat: 'metal', color: c.trim });
        const strap = new TorusGeometry(0.075 * b, 0.012, 3, seg(12));
        parts.push({
          geo: place(strap, arm.clone().add(v(0.01 * s, -0.075, 0)), [Math.PI / 2, 0, 0], [1, 1, 3.2]),
          bone: `arm_${S}`,
          mat: 'body',
          color: c.leather,
          surf: SURF.leather,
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

  // --- Aşama 4: karın lamları ---
  if (a.lames) {
    const y0 = j.chest.y - 0.03;
    const y1 = j.spine.y + 0.02;
    for (let i = 0; i < a.lames; i++) {
      const yc = y1 + ((y0 - y1) * (i + 0.5)) / a.lames;
      const h = ((y0 - y1) / a.lames) * 1.15;
      const r = (0.142 + 0.008 * i) * b;
      parts.push({
        geo: trunk(v(0, yc - h / 2, 0.004), h, [[r * 0.97, 0], [r, 0.5], [r * 1.03, 1]], 1.2, 0.95, 12),
        bone: 'spine',
        mat: 'metal',
        color: i % 2 === 0 ? c.metal : c.trim,
        blend: { parent: 'hips', from: j.spine, to: j.chest, range: 0.5 },
      });
    }
  }

  // --- Aşama 4: boyun koruması ---
  if (a.gorget) {
    const y = j.neck.y - 0.05;
    parts.push({
      geo: trunk(v(0, y, 0.005), 0.09, [[0.15 * b, 0], [0.12 * b, 0.55], [0.075 * b, 1]], 1.25, 1.05, 14),
      bone: 'chest',
      mat: 'metal',
      color: c.metal,
    });
    parts.push({
      geo: place(new TorusGeometry(0.15 * b, 0.011, 4, seg(16)), v(0, y + 0.004, 0.005), [Math.PI / 2, 0, 0], [1.25, 1.05, 1]),
      bone: 'chest',
      mat: 'metal',
      color: c.trim,
    });
  }

  // --- Aşama 4: göğüs çapraz kayışı (sol omuzdan sağ kalçaya) ---
  if (a.baldric) {
    const mid = j.chest.clone().add(v(0, (j.neck.y - j.chest.y) * 0.25, 0));
    // Yalnız ön yarı (+ yanlara taşan uçlar): arkası pelerinin altında kalır, sırtta havada çizgi gibi durmasın.
    const sash = new TorusGeometry(0.205 * b, 0.022, 3, seg(16), Math.PI + 0.5);
    sash.rotateZ(-0.25);
    sash.rotateX(Math.PI / 2);
    sash.scale(1.16, 1, 1.02);
    sash.rotateZ(0.72);
    parts.push({
      geo: place(sash, mid),
      bone: 'chest',
      mat: 'body',
      color: c.leather,
      surf: SURF.leather,
      blend: { parent: 'spine', from: j.spine, to: j.chest, range: 0.4 },
    });
    // Kayış tokası (göğüs önü)
    parts.push({
      geo: place(new BoxGeometry(0.045, 0.045, 0.02), j.chest.clone().add(v(0.035, (j.neck.y - j.chest.y) * 0.4, 0.205 * b * 1.0)), [0, 0, 0.75]),
      bone: 'chest',
      mat: 'metal',
      color: c.trim,
    });
  }

  // --- Aşama 4: keseler (kemer yanları/arka) ---
  if (a.pouches) {
    const y = j.spine.clone().add(v(0, -0.04, 0));
    const R = 0.135 * b;
    for (let i = 0; i < a.pouches; i++) {
      const ang = Math.PI * (0.62 + (0.75 * i) / Math.max(1, a.pouches - 1)) * (i % 2 === 0 ? 1 : -1);
      const p0 = y.clone().add(v(Math.sin(ang) * R * 1.22, 0, Math.cos(ang) * R * 1.0));
      parts.push({ geo: place(new BoxGeometry(0.075, 0.085, 0.045), p0, [0, ang, 0]), bone: 'hips', mat: 'body', color: c.leather, surf: SURF.leather });
      parts.push({
        geo: place(new BoxGeometry(0.08, 0.03, 0.05), p0.clone().add(v(0, 0.035, 0)), [0, ang, 0]),
        bone: 'hips',
        mat: 'body',
        color: c.leather,
        surf: SURF.leather,
        wear: 0.6,
      });
    }
  }

  // --- Aşama 4: katmanlı etek (zincir alt kat + deri şeritler) ---
  if (a.skirt) {
    const sk = a.skirt;
    const yTop = j.spine.y - 0.035;
    const rTop = 0.14 * b;
    if (sk.mail) {
      const g = new CylinderGeometry(rTop * 1.02, rTop * 1.32, sk.length * 0.8, seg(14), 3, true);
      parts.push({
        geo: place(g, v(0, yTop - sk.length * 0.4, 0), [0, 0, 0], [1.18, 1, 0.92]),
        bone: 'hips',
        mat: 'metal',
        color: c.metal,
        surf: SURF.mail,
        skin: trunkSkin(j, 0.8),
      });
    }
    for (let i = 0; i < sk.strips; i++) {
      const ang = (i / sk.strips) * Math.PI * 2 + Math.PI / sk.strips;
      const len = sk.length * (0.9 + 0.2 * hash01(i, 7));
      const w = ((2 * Math.PI * rTop * 1.2) / sk.strips) * 0.82;
      const strip = new BoxGeometry(w, len, 0.014, 1, 3, 1);
      // Dışa açılma: üst kemerde, alt uç dışarı.
      strip.translate(0, -len / 2, 0);
      strip.rotateX(0.16);
      const r = rTop * 1.28;
      parts.push({
        geo: place(strip, v(Math.sin(ang) * r * 1.15, yTop + 0.02, Math.cos(ang) * r * 0.95), [0, ang, 0]),
        bone: 'hips',
        mat: 'body',
        color: i % 2 === 0 ? c.leather : c.cloth,
        surf: i % 2 === 0 ? SURF.leather : SURF.cloth,
        skin: trunkSkin(j, 0.85),
      });
    }
  }

  // --- Aşama 4: sırt pelerini ---
  if (a.cape) {
    parts.push({
      geo: capeGeo(j, b, a.cape, def.id.length + a.cape.length * 10),
      bone: 'chest',
      mat: 'body',
      color: c.cloth,
      surf: SURF.cloth,
      skin: trunkSkin(j, 0),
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

  // --- Kalkan (sol önkol) ---
  if (a.shield) {
    const fore = j.forearm_L;
    const mid = fore.clone().lerp(j.hand_L, 0.45).add(v(0.075, 0, 0.02));
    const R = 0.2;
    const disc = place(new CylinderGeometry(R, R, 0.025, seg(14)), v(0, 0, 0), [0, 0, Math.PI / 2]);
    const yaw: readonly [number, number, number] = [0, -0.3, 0];
    parts.push({ geo: place(disc, mid, yaw), bone: 'forearm_L', mat: 'body', color: c.leather });
    const rim = place(new TorusGeometry(R, 0.014, 4, seg(16)), v(0, 0, 0), [0, Math.PI / 2, 0]);
    parts.push({ geo: place(rim, mid, yaw), bone: 'forearm_L', mat: 'metal', color: c.metal });
    const boss = place(new SphereGeometry(0.055, seg(8), seg(5), 0, Math.PI * 2, 0, Math.PI / 2), v(0.012, 0, 0), [0, 0, -Math.PI / 2]);
    parts.push({ geo: place(boss, mid, yaw), bone: 'forearm_L', mat: 'metal', color: c.trim });
    // Kırık tahta çizgisi (koyu)
    const crack = place(new BoxGeometry(0.004, R * 1.7, 0.02), v(0.014, 0, 0.06), [0.4, 0, 0]);
    parts.push({ geo: place(crack, mid, yaw), bone: 'forearm_L', mat: 'body', color: 0x15100c });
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
  } else if (def.armor.weapon === 'sword') {
    // Paslı kısa kılıç: çentikli bıçak (rengi palette.metal)
    const blade = 0.62 + rng.range(-0.05, 0.05);
    add(place(new CylinderGeometry(0.015, 0.017, 0.15, 6), v(0, 0.0, 0)), 'body', c.leather);
    add(place(new BoxGeometry(0.17, 0.025, 0.035), v(0, 0.08, 0)), 'metal', c.trim);
    add(place(lathe([[0.045, 0], [0.04, 0.55], [0.048, 0.78], [0, 1]], blade, 4), v(0, 0.09, 0), [0, Math.PI / 4, 0], [1, 1, 0.2]), 'metal', c.metal);
    add(place(new BoxGeometry(0.006, blade * 0.4, 0.012), v(0, 0.12 + blade * 0.25, 0)), 'rune', c.rune);
  }
  return parts;
}
