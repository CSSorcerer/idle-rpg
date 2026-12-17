/** Düşman kayıtları: id → iskelet türü + üreteç tanımı. Sim (Görev 4) statları ayrıca ekleyecek. */
import type { HumanoidDef } from '../procgen/humanoid/types';
import type { QuadrupedDef } from '../procgen/quadruped/types';
import { ENEMY_GRAVE_SOLDIER, ENEMY_SKELETON_WARRIOR } from './characters';
import { ENEMY_DIRE_WOLF } from './creatures';

export type CharacterDef = { kind: 'humanoid'; def: HumanoidDef } | { kind: 'quadruped'; def: QuadrupedDef };

export const ENEMIES = {
  grave_soldier: { kind: 'humanoid', def: ENEMY_GRAVE_SOLDIER },
  skeleton_warrior: { kind: 'humanoid', def: ENEMY_SKELETON_WARRIOR },
  dire_wolf: { kind: 'quadruped', def: ENEMY_DIRE_WOLF },
} as const satisfies Record<string, CharacterDef>;

export type EnemyId = keyof typeof ENEMIES;
