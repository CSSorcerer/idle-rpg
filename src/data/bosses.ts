/** Boss karakter tanımları (Görev 13 → Görsel kalite aşama 2, TD-16). Oranlar metre (ölçek 1), renkler sRGB hex. */
import type { BossDef } from '../procgen/boss/types';

/**
 * Kül Tacı — Boss Arenası'nın çok fazlı boss'u (GAME_DESIGN §7), aşama 2 yeniden yapımı: kambur, iri omuzlu
 * kömürleşmiş iblis-dev. Başı saran kemik-boynuz tacı (iki ana boynuz + halka dikenler, kökünde kor halkası),
 * sırt boyunca kemik diken sırası, deri kıvrımları ve çatlaklarından sızan kor (shader), göğüste kor yarığı ve
 * üstünden geçen kaburgalar, pençeli eller/ayaklar, kor ağızlı dev satır. ~2.6 m (boynuz ucu); sahnede
 * `view.scale` (data/zones) ile büyütülür.
 */
export const BOSS_ASH_CROWN: BossDef = {
  id: 'ash_crown',
  detail: 1,
  proportions: {
    legUpper: 0.56,
    legLower: 0.52,
    footHeight: 0.09,
    hipWidth: 0.17,
    spineLength: 0.2,
    chestLength: 0.36,
    neckLength: 0.07,
    headRadius: 0.155,
    shoulderWidth: 0.44,
    armUpper: 0.46,
    armLower: 0.44,
    armSpread: 20,
    bulk: 1.6,
  },
  palette: {
    skin: 0x342824,
    ash: 0x7a6a62,
    bone: 0xb8a68a,
    horn: 0x2a2320,
    iron: 0x3c3836,
    cloth: 0x2e2422,
    rune: 0xff5a1e,
  },
  body: { hunch: 0.16, mass: 1, fold: 0.014, foldScale: 7 },
  horns: { length: 0.88, radius: 0.075, spread: 1, crownSpikes: 7, crownHeight: 0.22 },
  ridges: { count: 7, height: 0.2, shoulderSpikes: 3 },
  fissure: { length: 0.34, width: 0.07, ribs: 3 },
  claws: { hand: 0.13, foot: 0.075 },
  cleaver: { length: 1.45, width: 0.36, teeth: 7 },
  surface: { crackScale: 8.5, crackWidth: 0.06, bump: 0.5, bumpScale: 22, ember: 2.6 },
};
