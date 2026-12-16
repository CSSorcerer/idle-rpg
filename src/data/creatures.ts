/** Dört ayaklı canavar tanımları (TD-16). Oranlar metre, renkler sRGB hex. */
import type { QuadrupedDef } from '../procgen/quadruped/types';

/** Mezarlık kurdu: iri, derin göğüslü, sırtı kemik dikenli, gözleri parlayan. */
export const ENEMY_DIRE_WOLF: QuadrupedDef = {
  id: 'dire_wolf',
  detail: 1,
  variance: 0.06,
  proportions: {
    bodyLength: 0.78,
    frontLeg: 0.56,
    backLeg: 0.52,
    pawHeight: 0.045,
    bodyRadius: 0.2,
    stance: 0.11,
    neckLength: 0.24,
    headRadius: 0.11,
    snoutLength: 0.17,
    tailLength: 0.5,
    earLength: 0.11,
    bulk: 1,
  },
  palette: {
    fur: 0x4a4440,
    furDark: 0x1e1b1a,
    bone: 0xd6cbb0,
    mouth: 0x4a1212,
    rune: 0xffb020,
  },
  furVariants: [
    [0x4a4440, 0x1e1b1a],
    [0x5a4a3a, 0x261d16],
    [0x3a3c42, 0x141518],
  ],
  spineSpikes: [3, 6],
  maneTufts: 9,
};

export const QUADRUPED_DEFS: readonly QuadrupedDef[] = [ENEMY_DIRE_WOLF];
