/**
 * Standart humanoid iskelet (ART_ASSETS §3.1). Dinlenme pozu: kollar yanlarda hafif açık,
 * tüm kemik dönüşleri birim (animasyon klipleri buradan döndürür). Y yukarı, karakter +Z'ye bakar,
 * karakterin solu +X.
 */
import { Bone, Vector3 } from 'three';

export const BONE_NAMES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'shoulder_L',
  'arm_L',
  'forearm_L',
  'hand_L',
  'shoulder_R',
  'arm_R',
  'forearm_R',
  'hand_R',
  'thigh_L',
  'shin_L',
  'foot_L',
  'thigh_R',
  'shin_R',
  'foot_R',
] as const;

/** Kök kemiğin (hips) ebeveyni olan, mesh uzayında orijinde (zemin) duran düğümün adı. */
export const RIG_NAME = 'rig';

export type BoneName = (typeof BONE_NAMES)[number];

const PARENT: Readonly<Record<BoneName, BoneName | null>> = {
  hips: null,
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  shoulder_L: 'chest',
  arm_L: 'shoulder_L',
  forearm_L: 'arm_L',
  hand_L: 'forearm_L',
  shoulder_R: 'chest',
  arm_R: 'shoulder_R',
  forearm_R: 'arm_R',
  hand_R: 'forearm_R',
  thigh_L: 'hips',
  shin_L: 'thigh_L',
  foot_L: 'shin_L',
  thigh_R: 'hips',
  shin_R: 'thigh_R',
  foot_R: 'shin_R',
};

export function boneIndex(name: BoneName): number {
  return BONE_NAMES.indexOf(name);
}

/** Vücut oranları (metre). Veri: src/data/characters.ts */
export interface Proportions {
  legUpper: number;
  legLower: number;
  footHeight: number;
  hipWidth: number;
  spineLength: number;
  chestLength: number;
  neckLength: number;
  headRadius: number;
  shoulderWidth: number;
  armUpper: number;
  armLower: number;
  /** Kolun dikeyden açısı (derece). */
  armSpread: number;
  /** Kalınlık çarpanı. */
  bulk: number;
}

export type Joints = Record<BoneName, Vector3>;

/** Bağlama pozundaki eklem konumları (mesh uzayı). */
export function computeJoints(p: Proportions): Joints {
  const hipY = p.legUpper + p.legLower + p.footHeight + 0.04;
  const hips = new Vector3(0, hipY, 0);
  const spine = hips.clone().add(new Vector3(0, 0.08, 0));
  const chest = spine.clone().add(new Vector3(0, p.spineLength, 0));
  const neck = chest.clone().add(new Vector3(0, p.chestLength, 0));
  const head = neck.clone().add(new Vector3(0, p.neckLength, 0));
  const a = (p.armSpread * Math.PI) / 180;
  const armDir = new Vector3(Math.sin(a), -Math.cos(a), 0);
  const foreDir = new Vector3(Math.sin(a * 0.6), -Math.cos(a * 0.6), 0.12).normalize();

  const side = (s: 1 | -1) => {
    const shoulder = chest.clone().add(new Vector3(0.05 * s, p.chestLength * 0.82, 0));
    const arm = new Vector3(p.shoulderWidth * s, shoulder.y, 0);
    const forearm = arm.clone().addScaledVector(armDir.clone().setX(armDir.x * s), p.armUpper);
    const hand = forearm.clone().addScaledVector(foreDir.clone().setX(foreDir.x * s), p.armLower);
    const thigh = new Vector3(p.hipWidth * s, hipY - 0.04, 0);
    const shin = thigh.clone().add(new Vector3(0.01 * s, -p.legUpper, 0.01));
    const foot = shin.clone().add(new Vector3(0, -p.legLower, -0.01));
    return { shoulder, arm, forearm, hand, thigh, shin, foot };
  };
  const L = side(1);
  const R = side(-1);
  return {
    hips,
    spine,
    chest,
    neck,
    head,
    shoulder_L: L.shoulder,
    arm_L: L.arm,
    forearm_L: L.forearm,
    hand_L: L.hand,
    shoulder_R: R.shoulder,
    arm_R: R.arm,
    forearm_R: R.forearm,
    hand_R: R.hand,
    thigh_L: L.thigh,
    shin_L: L.shin,
    foot_L: L.foot,
    thigh_R: R.thigh,
    shin_R: R.shin,
    foot_R: R.foot,
  };
}

/** Eklem konumlarından Bone hiyerarşisi kurar (birim dönüşlü). Dizi sırası = BONE_NAMES. */
export function buildBones(j: Joints): Bone[] {
  const bones = BONE_NAMES.map((name) => {
    const b = new Bone();
    b.name = name;
    return b;
  });
  BONE_NAMES.forEach((name, i) => {
    const b = bones[i] as Bone;
    const parent = PARENT[name];
    if (parent) {
      const pb = bones[boneIndex(parent)] as Bone;
      pb.add(b);
      b.position.subVectors(j[name], j[parent]);
    } else {
      b.position.copy(j[name]);
    }
  });
  return bones;
}
