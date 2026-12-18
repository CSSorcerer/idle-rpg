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
    pauldrons: { size: 1.35, spikes: 3, rim: true },
    chest: true,
    belt: true,
    tassets: true,
    gauntlets: true,
    boots: true,
    weapon: 'greatsword',
    // Görsel kalite aşama 4: siluet katmanları.
    cape: { length: 0.78, width: 0.78, tatter: 0.4 },
    skirt: { length: 0.36, strips: 8, mail: true },
    baldric: true,
    pouches: 2,
    gorget: true,
    lames: 2,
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
    // Aşama 4: yırtık pelerin + deri etek şeritleri (koyu siluete katman).
    cape: { length: 0.92, width: 0.95, tatter: 1 },
    skirt: { length: 0.3, strips: 6, mail: false },
  },
};

/**
 * Görsel kalite aşama 5: yerde yatan zırhlı savaşçı cesedi (dekor, `procgen/env/corpse` ölüm pozunda statik
 * geometriye pişirir). Kahramandan ayrı: paslı/soluk metal, solgun ten, soluk mavi-gri kumaş, kalkan + kılıç.
 * Savaşa girmez (HUMANOID_DEFS dışında).
 */
export const FALLEN_KNIGHT: HumanoidDef = {
  id: 'fallen_knight',
  head: 'human',
  detail: 1,
  variance: 0,
  proportions: { ...HERO_KNIGHT.proportions, bulk: 1 },
  palette: {
    skin: 0x7c6c62,
    cloth: 0x2e3440,
    leather: 0x2c2119,
    metal: 0x55524e,
    trim: 0x6a5634,
    rune: 0x140806,
  },
  armor: {
    helmet: 'great',
    pauldrons: { size: 1.1, spikes: 0, rim: true },
    chest: true,
    belt: true,
    tassets: true,
    gauntlets: true,
    boots: true,
    weapon: 'sword',
    shield: true,
    cape: { length: 0.7, width: 0.8, tatter: 0.9 },
    gorget: true,
  },
};

/** İskelet savaşçı: kemik gövde, ince uzuvlar; seed'e göre silah/kask/kalkan/peştamal rengi. */
export const ENEMY_SKELETON_WARRIOR: HumanoidDef = {
  id: 'skeleton_warrior',
  head: 'skull',
  body: 'bone',
  detail: 1,
  variance: 0.07,
  proportions: {
    legUpper: 0.43,
    legLower: 0.41,
    footHeight: 0.05,
    hipWidth: 0.085,
    spineLength: 0.16,
    chestLength: 0.22,
    neckLength: 0.09,
    headRadius: 0.1,
    shoulderWidth: 0.19,
    armUpper: 0.3,
    armLower: 0.28,
    armSpread: 11,
    bulk: 0.8,
  },
  palette: {
    skin: 0xcfc5ac,
    cloth: 0x3a2622,
    leather: 0x4a3626,
    metal: 0x6a4a36,
    trim: 0x5c5248,
    rune: 0x7dff9a,
  },
  armor: {
    helmet: 'horned',
    pauldrons: { size: 0.85, spikes: 1 },
    belt: true,
    weapon: 'sword',
  },
  loadout: {
    weapons: ['sword', 'sword', 'axe'],
    helmets: ['horned', 'none', 'none'],
    shieldChance: 0.5,
    pauldronChance: 0.5,
    clothColors: [0x3a2622, 0x23262e, 0x2e2a1c],
  },
};

export const HUMANOID_DEFS: readonly HumanoidDef[] = [HERO_KNIGHT, ENEMY_GRAVE_SOLDIER, ENEMY_SKELETON_WARRIOR];
