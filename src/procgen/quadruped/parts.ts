/**
 * Dört ayaklı canavar (kurt) parçaları: gövde, yele, sırt dikenleri, baş (burun, kulak, parlayan göz,
 * çene + dişler), kuyruk, bacaklar + pençeler. Mesh uzayında geometri; birleştirme: skinned.ts.
 */
import { BufferGeometry, ConeGeometry, SphereGeometry, Vector3 } from 'three';
import type { Rng } from '../../core/rng';
import { alignY, lathe, limb, place, seg } from '../geom';
import type { Part as SkinPart } from '../skinned';
import type { QuadBoneName, QuadJoints, QuadProportions } from './skeleton';
import type { QuadrupedDef } from './types';

export type QuadPart = SkinPart<QuadBoneName>;

type Side = 1 | -1;
const SIDES: readonly Side[] = [1, -1];
const sfx = (s: Side): 'L' | 'R' => (s === 1 ? 'L' : 'R');
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

function ellipsoid(c: Vector3, rx: number, ry: number, rz: number, ws = 10, hs = 7, rot: readonly [number, number, number] = [0, 0, 0]): BufferGeometry {
  return place(new SphereGeometry(1, seg(ws), seg(hs)), c, rot, [rx, ry, rz]);
}

/** p0→p1 ekseninde eliptik kesitli gövde: sx yatay, sz dikey ölçek. */
function tube(p0: Vector3, p1: Vector3, profile: ReadonlyArray<readonly [number, number]>, sx: number, sz: number, segments = 10): BufferGeometry {
  const g = place(lathe(profile, p0.distanceTo(p1), segments), v(0, 0, 0), [0, 0, 0], [sx, 1, sz]);
  return alignY(g, p0, p1);
}

/** Taban noktasından yöne doğru koni (diken, diş, pençe, kulak). */
function spike(base: Vector3, tip: Vector3, r: number, sides = 5): BufferGeometry {
  const len = base.distanceTo(tip);
  return alignY(place(new ConeGeometry(r, len, sides), v(0, len / 2, 0)), base, tip);
}

export function buildQuadruped(def: QuadrupedDef, p: QuadProportions, j: QuadJoints, rng: Rng, fur: number, furDark: number): QuadPart[] {
  const c = def.palette;
  const b = p.bulk;
  const R = p.bodyRadius * b;
  const parts: QuadPart[] = [];
  const add = (geo: BufferGeometry, bone: QuadBoneName, color: number, blend?: QuadPart['blend'], mat: QuadPart['mat'] = 'body'): void => {
    parts.push(blend ? { geo, bone, mat, color, blend } : { geo, bone, mat, color });
  };

  // --- Gövde ---
  // Kalça (hips)
  add(ellipsoid(j.hips.clone().add(v(0, -0.03, 0.02)), R * 0.78, R * 0.85, R * 1.15), 'hips', fur);
  // Bel (spine): kalçadan göğse incelen gövde
  add(
    tube(j.hips.clone().add(v(0, -0.02, 0.05)), j.chest.clone().add(v(0, -0.05, 0)), [[R * 0.75, 0], [R * 0.68, 0.45], [R * 0.85, 1]], 0.95, 1.05, 10),
    'spine',
    fur,
    { parent: 'hips', from: j.hips, to: j.chest, range: 0.4 },
  );
  // Derin göğüs (chest)
  add(ellipsoid(j.chest.clone().add(v(0, -0.06, 0.04)), R * 0.92, R * 1.18, R * 1.3), 'chest', fur, {
    parent: 'spine',
    from: j.spine,
    to: j.chest.clone().add(v(0, 0, R)),
    range: 0.35,
  });
  // Sırt şeridi (koyu kürk)
  add(
    tube(j.hips.clone().add(v(0, R * 0.55, -0.02)), j.chest.clone().add(v(0, R * 0.75, 0.05)), [[R * 0.35, 0], [R * 0.3, 0.5], [R * 0.4, 1]], 1.3, 0.45, 8),
    'spine',
    furDark,
    { parent: 'hips', from: j.hips, to: j.chest, range: 0.4 },
  );

  // Yele: boyun/omuz etrafında geriye-yukarı tutamlar
  for (let i = 0; i < def.maneTufts; i++) {
    const a = ((i / (def.maneTufts - 1)) * 1.7 - 0.85) * Math.PI * 0.62;
    const base = j.neck.clone().lerp(j.chest, 0.35).add(v(Math.sin(a) * R * 0.85, Math.cos(a) * R * 0.8, 0));
    const len = R * rng.range(0.9, 1.35) * (1 - Math.abs(a) * 0.25);
    const tip = base.clone().add(v(Math.sin(a) * len * 0.35, Math.cos(a) * len * 0.45 + len * 0.25, -len * 0.85));
    add(spike(base, tip, R * 0.28, 5), 'chest', furDark);
  }

  // Sırt kemik dikenleri
  const nSp = Math.round(rng.range(def.spineSpikes[0], def.spineSpikes[1] + 0.999) - 0.5);
  for (let i = 0; i < nSp; i++) {
    const t = nSp === 1 ? 0.5 : i / (nSp - 1);
    const pt = j.hips.clone().lerp(j.chest, 0.15 + t * 0.7);
    const bone: QuadBoneName = t < 0.35 ? 'hips' : t < 0.75 ? 'spine' : 'chest';
    const base = pt.add(v(0, R * (0.82 + 0.1 * Math.sin(t * Math.PI)), 0));
    const len = R * (0.45 + 0.55 * Math.sin(t * Math.PI * 0.9 + 0.2)) * rng.range(0.85, 1.15);
    add(spike(base, base.clone().add(v(0, len, -len * 0.55)), R * 0.11, 5), bone, c.bone);
  }

  // --- Boyun + baş ---
  add(limb(j.chest.clone().add(v(0, 0.0, 0.08)), j.head.clone().add(v(0, -0.01, -0.02)), R * 0.72, R * 0.5, 9), 'neck', fur, {
    parent: 'chest',
    from: j.neck,
    to: j.head,
    range: 0.3,
  });
  const hr = p.headRadius * b;
  const skull = j.head.clone().add(v(0, hr * 0.15, hr * 0.15));
  add(ellipsoid(skull, hr * 0.95, hr * 0.85, hr * 1.05), 'head', fur);
  // Alın çıkıntısı (koyu)
  add(ellipsoid(skull.clone().add(v(0, hr * 0.45, hr * 0.35)), hr * 0.8, hr * 0.32, hr * 0.6), 'head', furDark);
  // Burun: alından öne incelen
  const snBase = skull.clone().add(v(0, -hr * 0.1, hr * 0.55));
  const snTip = snBase.clone().add(v(0, -p.snoutLength * 0.12, p.snoutLength));
  add(tube(snBase, snTip, [[hr * 0.62, 0], [hr * 0.48, 0.55], [hr * 0.36, 0.92], [hr * 0.15, 1]], 1, 0.82, 8), 'head', fur);
  add(ellipsoid(snTip.clone().add(v(0, hr * 0.12, -0.01)), hr * 0.17, hr * 0.13, hr * 0.12, 6, 4), 'head', 0x0a0808);
  // Üst dişler (köpek dişleri)
  for (const s of SIDES) {
    const base = snBase.clone().lerp(snTip, 0.82).add(v(hr * 0.24 * s, -hr * 0.28, 0));
    add(spike(base, base.clone().add(v(0, -hr * 0.42, 0.01)), hr * 0.07, 4), 'head', c.bone);
  }
  // Gözler: koyu çukur + parlayan göz (rune)
  for (const s of SIDES) {
    const e = skull.clone().add(v(hr * 0.5 * s, hr * 0.2, hr * 0.68));
    add(ellipsoid(e, hr * 0.2, hr * 0.13, hr * 0.12, 6, 4), 'head', 0x050405);
    add(ellipsoid(e.clone().add(v(0.004 * s, 0, hr * 0.06)), hr * 0.12, hr * 0.07, hr * 0.07, 6, 4), 'head', c.rune, undefined, 'rune');
  }
  // Kulaklar: geriye yatık sivri
  for (const s of SIDES) {
    const base = skull.clone().add(v(hr * 0.5 * s, hr * 0.62, -hr * 0.15));
    const tip = base.clone().add(v(hr * 0.25 * s, p.earLength * 0.85, -p.earLength * 0.55));
    add(spike(base, tip, hr * 0.28, 4), 'head', furDark);
  }
  // Alt çene + dişler + ağız içi
  const jw0 = j.jaw.clone();
  const jw1 = snTip.clone().add(v(0, -hr * 0.42, -0.03));
  add(tube(jw0, jw1, [[hr * 0.42, 0], [hr * 0.34, 0.6], [hr * 0.18, 1]], 0.95, 0.5, 7), 'jaw', fur);
  add(tube(jw0.clone().add(v(0, hr * 0.12, 0.02)), jw1.clone().add(v(0, hr * 0.12, -0.03)), [[hr * 0.3, 0], [hr * 0.25, 0.7], [hr * 0.1, 1]], 0.9, 0.25, 6), 'jaw', c.mouth);
  for (const s of SIDES) {
    for (const t of [0.55, 0.85]) {
      const base = jw0.clone().lerp(jw1, t).add(v(hr * 0.2 * s, hr * 0.12, 0));
      add(spike(base, base.clone().add(v(0, hr * (t > 0.7 ? 0.3 : 0.2), 0)), hr * 0.06, 4), 'jaw', c.bone);
    }
  }

  // --- Kuyruk ---
  const tailTip = j.tail_3.clone().add(j.tail_3.clone().sub(j.tail_2).multiplyScalar(0.9));
  add(limb(j.tail_1.clone().add(v(0, 0, 0.05)), j.tail_2, R * 0.32, R * 0.36, 7), 'tail_1', fur, { parent: 'hips', from: j.tail_1, to: j.tail_2, range: 0.25 });
  add(limb(j.tail_2, j.tail_3, R * 0.36, R * 0.34, 7), 'tail_2', fur, { parent: 'tail_1', from: j.tail_2, to: j.tail_3, range: 0.2 });
  add(limb(j.tail_3, tailTip, R * 0.34, R * 0.12, 7), 'tail_3', furDark, { parent: 'tail_2', from: j.tail_3, to: tailTip, range: 0.2 });

  // --- Bacaklar ---
  const claws = (bone: QuadBoneName, toe: Vector3, s: Side): void => {
    for (const o of [-1, 0, 1]) {
      const base = toe.clone().add(v(o * 0.018 * b - 0.005 * s, 0.022, -0.015));
      add(spike(base, base.clone().add(v(o * 0.006, -0.018, 0.045)), 0.009, 4), bone, c.bone);
    }
  };
  for (const s of SIDES) {
    const S = sfx(s);
    const legF = j[`legF_${S}`];
    const shinF = j[`shinF_${S}`];
    const pawF = j[`pawF_${S}`];
    const toeF = j[`toeF_${S}`];
    // Kürek/omuz kası
    add(ellipsoid(legF.clone().add(v(-0.01 * s, 0.03, 0.0)), R * 0.42, R * 0.7, R * 0.55), `legF_${S}`, fur, {
      parent: 'chest',
      from: legF.clone().add(v(0, 0.1, 0)),
      to: shinF,
      range: 0.35,
    });
    add(limb(legF, shinF, 0.07 * b, 0.048 * b, 8), `legF_${S}`, fur, { parent: 'chest', from: legF, to: shinF, range: 0.2 });
    add(limb(shinF, pawF, 0.045 * b, 0.034 * b, 7), `shinF_${S}`, fur, { parent: `legF_${S}`, from: shinF, to: pawF, range: 0.15 });
    add(limb(pawF, toeF.clone().add(v(0, 0.03, -0.02)), 0.036 * b, 0.04 * b, 6), `pawF_${S}`, furDark);
    claws(`pawF_${S}`, toeF, s);

    const legB = j[`legB_${S}`];
    const shinB = j[`shinB_${S}`];
    const pawB = j[`pawB_${S}`];
    const toeB = j[`toeB_${S}`];
    // Güçlü uyluk
    add(limb(legB.clone().add(v(0, 0.04, -0.03)), shinB, 0.095 * b, 0.05 * b, 9), `legB_${S}`, fur, {
      parent: 'hips',
      from: legB,
      to: shinB,
      range: 0.3,
    });
    add(limb(shinB, pawB, 0.048 * b, 0.032 * b, 7), `shinB_${S}`, fur, { parent: `legB_${S}`, from: shinB, to: pawB, range: 0.15 });
    add(limb(pawB, toeB.clone().add(v(0, 0.03, -0.03)), 0.028 * b, 0.032 * b, 6), `pawB_${S}`, furDark, {
      parent: `shinB_${S}`,
      from: pawB,
      to: toeB,
      range: 0.12,
    });
    claws(`pawB_${S}`, toeB, s);
  }
  return parts;
}
