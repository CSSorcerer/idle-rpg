/** Boss karakter tanımları (Görev 13, TD-16). Oranlar metre (ölçek 1), renkler sRGB hex. */
import type { BossDef } from '../procgen/boss/types';

/**
 * Kül Tacı — Boss Arenası'nın çok fazlı boss'u (GAME_DESIGN §7): kömürleşmiş dev, kafatası yüz, başı
 * saran sivri demir taç, kor çatlaklı kollar, göğüste kor çekirdek, dikenli dev omuzluklar, yırtık kül
 * rengi pelerin, kor ağızlı dev satır. ~2.35 m (sahnede `view.scale` ×2.6 → ~6.1 m, kahramanın ~3.2 katı; arena arka planını doldurur).
 */
export const BOSS_ASH_CROWN: BossDef = {
  id: 'ash_crown',
  head: 'skull',
  detail: 1.2,
  variance: 0,
  proportions: {
    legUpper: 0.56,
    legLower: 0.52,
    footHeight: 0.09,
    hipWidth: 0.15,
    spineLength: 0.2,
    chestLength: 0.33,
    neckLength: 0.08,
    headRadius: 0.13,
    shoulderWidth: 0.34,
    armUpper: 0.42,
    armLower: 0.38,
    armSpread: 18,
    bulk: 1.5,
  },
  palette: {
    skin: 0x3c322c,
    cloth: 0x32262a,
    leather: 0x2a1e18,
    metal: 0x4a4644,
    trim: 0x8a6a3a,
    rune: 0xff5a1e,
  },
  armor: {
    pauldrons: { size: 1.9, spikes: 4 },
    chest: true,
    belt: true,
    tassets: true,
    gauntlets: true,
    boots: true,
  },
  crown: { spikes: 9, height: 0.34, band: 1.02 },
  cloak: { length: 1.45, flare: 1.55, tatters: 9, color: 0x4a3e3a },
  embers: { cracks: 5, core: 0.09 },
  cleaver: { length: 1.35, width: 0.34, teeth: 6 },
};
