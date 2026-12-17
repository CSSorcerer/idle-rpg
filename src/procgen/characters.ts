/**
 * Karakter fabrikası: iskelet türünden (humanoid / dört ayaklı) bağımsız olarak örnek + uygun klip seti
 * döndürür. Render/sunum katmanı yalnızca bunu kullanır.
 */
import type { Object3D } from 'three';
import type { CharacterDef } from '../data/enemies';
import { getBossClips, getHumanoidClips, getQuadrupedClips, type ClipSet } from './anim/clipBuilder';
import { createBoss } from './boss/BossGenerator';
import { createHumanoid } from './humanoid/HumanoidGenerator';
import { createQuadruped } from './quadruped/QuadrupedGenerator';

export interface CharacterInstance {
  object: Object3D;
  clips: ClipSet;
}

export function createCharacter(c: CharacterDef, seed = 0): CharacterInstance {
  if (c.kind === 'quadruped') return { object: createQuadruped(c.def, seed), clips: getQuadrupedClips() };
  if (c.kind === 'boss') return { object: createBoss(c.def), clips: getBossClips() };
  return { object: createHumanoid(c.def, seed), clips: getHumanoidClips() };
}
