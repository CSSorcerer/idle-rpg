/** Humanoid karakter tanımları (TD-16). Oranlar metre, renkler sRGB hex. */
import type { HumanoidDef } from '../procgen/humanoid/types';

export const HERO_KNIGHT: HumanoidDef = {
  id: 'hero_knight',
  head: 'human',
  detail: 1.5,
  variance: 0,
  proportions: {
    legUpper: 0.44,
    legLower: 0.42,
    footHeight: 0.07,
    hipWidth: 0.1,
    spineLength: 0.15,
    chestLength: 0.24,
    neckLength: 0.08,
    headRadius: 0.11,
    shoulderWidth: 0.22,
    armUpper: 0.3,
    armLower: 0.27,
    armSpread: 14,
    bulk: 1.1,
  },
  palette: {
    skin: 0xb08a72,
    cloth: 0x5a1416,
    leather: 0x3a2a20,
    metal: 0x6b6e75,
    trim: 0xa88a4a,
    rune: 0xff6a2a,
  },
  armor: {
    helmet: 'great',
    pauldrons: { size: 1.35, spikes: 3 },
    chest: true,
    belt: true,
    tassets: true,
    gauntlets: true,
    boots: true,
    weapon: 'greatsword',
  },
};

export const ENEMY_GRAVE_SOLDIER: HumanoidDef = {
  id: 'grave_soldier',
  head: 'skull',
  detail: 1,
  variance: 0.06,
  proportions: {
    legUpper: 0.42,
    legLower: 0.4,
    footHeight: 0.06,
    hipWidth: 0.09,
    spineLength: 0.15,
    chestLength: 0.21,
    neckLength: 0.08,
    headRadius: 0.1,
    shoulderWidth: 0.18,
    armUpper: 0.3,
    armLower: 0.28,
    armSpread: 10,
    bulk: 0.72,
  },
  palette: {
    skin: 0xc9c0a8,
    cloth: 0x2b2a30,
    leather: 0x2a221c,
    metal: 0x5a4c40,
    trim: 0x6e5a3a,
    rune: 0x58c8ff,
  },
  armor: {
    helmet: 'hood',
    pauldrons: { size: 0.9, spikes: 0 },
    belt: true,
    gauntlets: true,
    weapon: 'axe',
  },
};

export const HUMANOID_DEFS: readonly HumanoidDef[] = [HERO_KNIGHT, ENEMY_GRAVE_SOLDIER];
