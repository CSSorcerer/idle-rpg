/**
 * İlerleme formülleri (Görev 9): XP eğrisi, öldürme XP'si, çoklu seviye atlama, geliştirme maliyeti.
 * Saf TS, Three.js yok; çevrimdışı hesap da bunları kullanır.
 */
import { KILL_XP, UPGRADE_RULES, XP_CURVE } from '../data/progression';
import type { Item } from './items';
import { compound, roundAmount } from './num';

/** Seviye `level` → `level+1` için gereken XP. */
export function xpToNext(level: number): number {
  return roundAmount(XP_CURVE.base * Math.pow(Math.max(1, level), XP_CURVE.exp));
}

/** Düşman öldürme XP'si (aşamayla bileşik, boss çarpanı). */
export function killXp(stage: number, boss: boolean): number {
  return roundAmount(compound(KILL_XP.base, KILL_XP.growth, Math.max(0, stage - 1)) * (boss ? KILL_XP.bossMult : 1));
}

export interface LevelState {
  level: number;
  /** Mevcut seviyede biriken XP (< xpToNext(level), üst sınırda 0). */
  xp: number;
}

/** XP ekle; gerektiği kadar seviye atla (tek seferde çoklu). `out` yerinde güncellenir. Döner: atlanan seviye sayısı. */
export function addXp(out: LevelState, amount: number): number {
  if (!(amount > 0)) return 0;
  const start = out.level;
  out.xp += amount;
  while (out.level < XP_CURVE.maxLevel) {
    const need = xpToNext(out.level);
    if (out.xp < need) break;
    out.xp -= need;
    out.level++;
  }
  if (out.level >= XP_CURVE.maxLevel) out.xp = 0;
  return out.level - start;
}

export function plusOf(item: Item): number {
  return item.plus ?? 0;
}

export interface UpgradeCost {
  gold: number;
  stones: number;
}

/** `plus` → `plus+1` maliyeti (eşya seviyesiyle ve plus ile üstel). Üst sınırdaysa null. */
export function upgradeCost(level: number, plus: number): UpgradeCost | null {
  const R = UPGRADE_RULES;
  if (plus >= R.maxPlus) return null;
  const gold = roundAmount(compound(R.goldBase, R.goldLevelGrowth, Math.max(0, level - 1)) * Math.pow(R.goldPlusGrowth, plus));
  const stones = plus >= R.stoneFromPlus ? roundAmount(compound(R.stoneBase, R.stoneGrowth, plus - R.stoneFromPlus)) : 0;
  return { gold, stones };
}

export function itemUpgradeCost(item: Item): UpgradeCost | null {
  return upgradeCost(item.level, plusOf(item));
}

/** Geliştirmenin ana stat çarpanı. */
export function plusMult(plus: number): number {
  return 1 + UPGRADE_RULES.mainPerPlus * plus;
}

/** `plus` seviyesindeki ana stat değeri. */
export function mainValueAt(item: Item, plus: number): number {
  return roundAmount(item.main.value * plusMult(plus), 0);
}

/** Geliştirme dahil ana stat değeri. */
export function itemMainValue(item: Item): number {
  const p = plusOf(item);
  return p > 0 ? mainValueAt(item, p) : item.main.value;
}
