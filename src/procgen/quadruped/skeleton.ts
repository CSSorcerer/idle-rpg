/**
 * Dört ayaklı iskelet şablonu (ART_ASSETS §3.1 "canavarlar için ayrı iskelet"). 21 kemik.
 * Dinlenme pozu: tüm kemik dönüşleri birim; Y yukarı, hayvan +Z'ye bakar, solu +X.
 * Ön bacak: legF (omuz→dirsek) → shinF (dirsek→bilek) → pawF. Arka bacak: legB (kalça→diz) →
 * shinB (diz→topuk) → pawB (topuk→pençe). Sol/sağ `_L`/`_R` (klip aynalaması bu soneki kullanır).
 */
import { Bone, Vector3 } from 'three';

export const QUAD_BONE_NAMES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'jaw',
  'tail_1',
  'tail_2',
  'tail_3',
  'legF_L',
  'shinF_L',
  'pawF_L',
  'legF_R',
  'shinF_R',
  'pawF_R',
  'legB_L',
  'shinB_L',
  'pawB_L',
  'legB_R',
  'shinB_R',
  'pawB_R',
] as const;

export type QuadBoneName = (typeof QUAD_BONE_NAMES)[number];

const PARENT: Readonly<Record<QuadBoneName, QuadBoneName | null>> = {
  hips: null,
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  jaw: 'head',
  tail_1: 'hips',
  tail_2: 'tail_1',
  tail_3: 'tail_2',
  legF_L: 'chest',
  shinF_L: 'legF_L',
  pawF_L: 'shinF_L',
  legF_R: 'chest',
  shinF_R: 'legF_R',
  pawF_R: 'shinF_R',
  legB_L: 'hips',
  shinB_L: 'legB_L',
  pawB_L: 'shinB_L',
  legB_R: 'hips',
  shinB_R: 'legB_R',
  pawB_R: 'shinB_R',
};

export function quadBoneIndex(name: QuadBoneName): number {
  return QUAD_BONE_NAMES.indexOf(name);
}

/** Dört ayaklı oranları (metre). Veri: src/data/creatures.ts */
export interface QuadProportions {
  /** Kalça eklemi → omuz eklemi (Z). */
  bodyLength: number;
  /** Ön bacak toplam uzunluğu (üst + alt). */
  frontLeg: number;
  /** Arka bacak toplam uzunluğu (uyluk + incik). */
  backLeg: number;
  pawHeight: number;
  /** Gövde (göğüs) yarıçapı. */
  bodyRadius: number;
  /** Bacaklar arası yarı genişlik. */
  stance: number;
  neckLength: number;
  /** Kafatası yarıçapı. */
  headRadius: number;
  /** Burun uzunluğu. */
  snoutLength: number;
  tailLength: number;
  earLength: number;
  /** Kalınlık çarpanı. */
  bulk: number;
}

export type QuadJoints = Record<QuadBoneName, Vector3> & {
  /** Pençe uçlarının zemindeki konumu (kemik değil, geometri için). */
  toeF_L: Vector3;
  toeF_R: Vector3;
  toeB_L: Vector3;
  toeB_R: Vector3;
};

/** Bağlama pozundaki eklem konumları (mesh uzayı). */
export function computeQuadJoints(p: QuadProportions): QuadJoints {
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const L = p.bodyLength;
  const fu = p.frontLeg * 0.5;
  const fl = p.frontLeg * 0.5;
  const bu = p.backLeg * 0.5;
  const bl = p.backLeg * 0.5;
  const hockH = p.pawHeight + p.backLeg * 0.36;
  const shoulderY = p.pawHeight + fu * 0.98 + fl;
  const hipY = hockH + bl * 0.8 + bu * 0.85;
  const zF = L / 2;
  const zB = -L / 2;

  const hips = v(0, hipY + 0.03, zB);
  const spine = v(0, (hipY + shoulderY) / 2 + 0.06, zB + L * 0.42);
  const chest = v(0, shoulderY + 0.07, zF - L * 0.18);
  const neck = v(0, shoulderY + 0.13, zF + 0.05);
  const head = neck.clone().add(v(0, p.neckLength * 0.55, p.neckLength * 0.85));
  const jaw = head.clone().add(v(0, -p.headRadius * 0.5, p.headRadius * 0.35));
  const tail_1 = v(0, hipY + 0.08, zB - 0.11);
  const tl = p.tailLength / 3;
  const tail_2 = tail_1.clone().add(v(0, -tl * 0.45, -tl * 0.9));
  const tail_3 = tail_2.clone().add(v(0, -tl * 0.5, -tl * 0.85));

  const side = (s: 1 | -1) => {
    const x = p.stance * s;
    const legF = v(x, shoulderY, zF);
    const shinF = legF.clone().add(v(0, -fu * 0.98, -0.05));
    const pawF = v(x, p.pawHeight, shinF.z + 0.03);
    const toeF = v(x, 0, pawF.z + 0.09);
    const legB = v(x * 1.05, hipY, zB);
    const shinB = legB.clone().add(v(0, -bu * 0.85, bu * 0.52));
    const pawB = v(x * 1.05, hockH, shinB.z - bl * 0.6);
    const toeB = v(x * 1.05, 0, pawB.z + 0.12);
    return { legF, shinF, pawF, toeF, legB, shinB, pawB, toeB };
  };
  const Ls = side(1);
  const Rs = side(-1);
  return {
    hips,
    spine,
    chest,
    neck,
    head,
    jaw,
    tail_1,
    tail_2,
    tail_3,
    legF_L: Ls.legF,
    shinF_L: Ls.shinF,
    pawF_L: Ls.pawF,
    legF_R: Rs.legF,
    shinF_R: Rs.shinF,
    pawF_R: Rs.pawF,
    legB_L: Ls.legB,
    shinB_L: Ls.shinB,
    pawB_L: Ls.pawB,
    legB_R: Rs.legB,
    shinB_R: Rs.shinB,
    pawB_R: Rs.pawB,
    toeF_L: Ls.toeF,
    toeF_R: Rs.toeF,
    toeB_L: Ls.toeB,
    toeB_R: Rs.toeB,
  };
}

/** Eklem konumlarından Bone hiyerarşisi (birim dönüşlü). Dizi sırası = QUAD_BONE_NAMES. */
export function buildQuadBones(j: QuadJoints): Bone[] {
  const bones = QUAD_BONE_NAMES.map((name) => {
    const b = new Bone();
    b.name = name;
    return b;
  });
  QUAD_BONE_NAMES.forEach((name, i) => {
    const b = bones[i] as Bone;
    const parent = PARENT[name];
    if (parent) {
      (bones[quadBoneIndex(parent)] as Bone).add(b);
      b.position.subVectors(j[name], j[parent]);
    } else {
      b.position.copy(j[name]);
    }
  });
  return bones;
}
