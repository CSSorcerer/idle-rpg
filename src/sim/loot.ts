/**
 * Ganimet (Görev 6): seed'li düşme (TD-14). Kendi RNG'si (`loot|seed`) — savaş RNG'sinden ayrı, böylece
 * ganimet ayarları savaş akışını değiştirmez. Saf TS.
 */
import { hashSeed, mulberry32, type Rng } from '../core/rng';
import {
  ITEM_BASES,
  ITEM_LEVEL,
  LOOT_RULES,
  RARITIES,
  RARITY_DEFS,
  SUB_STATS,
  ITEM_STATS,
  type ItemBaseId,
  type ItemStatId,
  type RarityId,
} from '../data/items';
import type { Item, ItemStat } from './items';
import { compound, roundAmount, roundTo } from './num';

const BASE_IDS = Object.keys(ITEM_BASES) as ItemBaseId[];

/** Nadirlik ağırlıkları (RARITIES sırasıyla). Boss: üst nadirliklere kaydırılmış + alt sınır. */
export function rarityWeights(boss: boolean): number[] {
  return boss ? rarityWeightsFrom(LOOT_RULES.bossMinRarity, LOOT_RULES.bossWeightMult) : rarityWeightsFrom(RARITIES[0], 1);
}

/** Nadirlik ağırlıkları: `min` altı 0, weight × mult^(sıra) (Görev 18: sandık). */
export function rarityWeightsFrom(min: RarityId, mult: number): number[] {
  const lo = RARITIES.indexOf(min);
  return RARITIES.map((r, i) => (i < lo ? 0 : RARITY_DEFS[r].weight * (mult === 1 ? 1 : Math.pow(mult, i))));
}

const WEIGHTS_NORMAL = rarityWeights(false);
const WEIGHTS_BOSS = rarityWeights(true);

/** Ağırlıklı seçim (1 RNG çağrısı). */
export function pickWeighted(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let x = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i]!;
    if (x < 0 && weights[i]! > 0) return i;
  }
  // Kayan nokta kenarı: son pozitif ağırlık.
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i]! > 0) return i;
  throw new Error('pickWeighted: tüm ağırlıklar 0');
}

export function rollRarity(rng: Rng, boss: boolean): RarityId {
  return RARITIES[pickWeighted(rng, boss ? WEIGHTS_BOSS : WEIGHTS_NORMAL)]!;
}

/** Eşya seviyesi: aşama + [minOffset, maxOffset] (+ boss bonusu), en az 1. */
export function rollItemLevel(rng: Rng, stage: number, boss: boolean): number {
  const off = rng.int(ITEM_LEVEL.minOffset, ITEM_LEVEL.maxOffset);
  return Math.max(1, stage + off + (boss ? ITEM_LEVEL.bossBonus : 0));
}

/** Ana stat değeri (yuvarlanmış). Seviye ve nadirlikle monoton. */
export function mainStatValue(base: ItemBaseId, level: number, rarity: RarityId): number {
  const b = ITEM_BASES[base];
  return roundAmount(compound(b.mainBase, ITEM_LEVEL.mainGrowth, level - 1) * RARITY_DEFS[rarity].mainMult);
}

function subStatValue(rng: Rng, stat: ItemStatId, level: number): number {
  const d = SUB_STATS[stat];
  const t = d.min + (d.max - d.min) * rng.next();
  if (d.scales) return roundAmount(compound(t, ITEM_LEVEL.mainGrowth, level - 1));
  const m = Math.min(ITEM_LEVEL.pctCapMult, 1 + ITEM_LEVEL.pctPerLevel * (level - 1));
  return roundTo(t * m, 4);
}

/** Tek eşya üret. RNG tüketimi: taban 1 + her alt stat 2. */
export function rollItem(rng: Rng, uid: number, level: number, rarity: RarityId): Item {
  const base = rng.pick(BASE_IDS);
  const def = ITEM_BASES[base];
  const subs: ItemStat[] = [];
  const pool = ITEM_STATS.slice();
  const weights = pool.map((s) => SUB_STATS[s].weight);
  for (let i = 0; i < RARITY_DEFS[rarity].subCount; i++) {
    const k = pickWeighted(rng, weights);
    weights[k] = 0; // aynı alt stat tekrar çıkmaz
    subs.push({ stat: pool[k]!, value: subStatValue(rng, pool[k]!, level) });
  }
  return { uid, base, slot: def.slot, rarity, level, main: { stat: def.main, value: mainStatValue(base, level, rarity) }, subs, plus: 0 };
}

/** Ölüm başına altın. */
export function killGold(stage: number, boss: boolean): number {
  return roundAmount(compound(LOOT_RULES.goldBase, LOOT_RULES.goldGrowth, Math.max(0, stage - 1)) * (boss ? LOOT_RULES.goldBossMult : 1));
}

export interface LootState {
  nextItemUid: number;
  rng: number;
}

/** Ganimet üreteci: seed'li RNG + eşya uid sayacı (kayıt dosyasına yazılacak durum). */
export class Loot {
  readonly seed: number;
  nextItemUid = 1;
  private readonly rng: Rng;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(hashSeed(`loot|${this.seed}`));
  }

  /** Kayıt (Görev 8): uid sayacı + RNG durumu. */
  getState(): LootState {
    return { nextItemUid: this.nextItemUid, rng: this.rng.getState() };
  }

  setState(st: LootState): void {
    this.nextItemUid = st.nextItemUid;
    this.rng.setState(st.rng);
  }

  /** Düşman ölümü: normal düşmanda şansa bağlı 0–1 eşya, boss'ta garanti `bossDrops` eşya. */
  onKill(stage: number, boss: boolean): Item[] {
    if (boss) return this.make(LOOT_RULES.bossDrops, stage, true);
    if (this.rng.next() >= LOOT_RULES.killDropChance) return [];
    return this.make(1, stage, false);
  }

  /** Aşama temizliği ödülü (boss aşamasında ödül boss ölümündedir). */
  onStageClear(stage: number, boss: boolean): Item[] {
    return boss ? [] : this.make(LOOT_RULES.stageClearDrops, stage, false);
  }

  /** Doğrudan üret (test/araçlar). */
  roll(stage: number, boss: boolean): Item {
    const level = rollItemLevel(this.rng, stage, boss);
    return rollItem(this.rng, this.nextItemUid++, level, rollRarity(this.rng, boss));
  }

  /** Belirli ağırlıklarla üret (Görev 18: mağaza sandığı). RNG tüketimi `roll` ile aynı biçimde. */
  rollWeighted(stage: number, weights: readonly number[]): Item {
    const level = rollItemLevel(this.rng, stage, false);
    return rollItem(this.rng, this.nextItemUid++, level, RARITIES[pickWeighted(this.rng, weights)]!);
  }

  /** Sabit nadirlikte üret (Görev 18: başlangıç paketi). */
  rollRarity(stage: number, rarity: RarityId): Item {
    const level = rollItemLevel(this.rng, stage, false);
    return rollItem(this.rng, this.nextItemUid++, level, rarity);
  }

  private make(n: number, stage: number, boss: boolean): Item[] {
    const out: Item[] = [];
    for (let i = 0; i < n; i++) out.push(this.roll(stage, boss));
    return out;
  }
}
