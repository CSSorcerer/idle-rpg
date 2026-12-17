/**
 * Ekipman verisi (Görev 6, GAME_DESIGN §3): yuvalar, nadirlikler, eşya taban tipleri, stat havuzları,
 * ganimet/envanter/CP kuralları. Saf veri — sim okur. Değerler denge fazında (ROADMAP #21) ayarlanır.
 */
import type { CombatStats } from './combat';

/** İlk sürüm: 5 yuva (Kolye/Yüzük sonra). */
export const SLOTS = ['weapon', 'helmet', 'chest', 'gloves', 'boots'] as const;
export type SlotId = (typeof SLOTS)[number];

export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;
export type RarityId = (typeof RARITIES)[number];

export interface RarityDef {
  /** Düşme ağırlığı (normal düşman). */
  weight: number;
  /** Ana stat çarpanı. */
  mainMult: number;
  /** Ek (alt) stat sayısı. */
  subCount: number;
  /** UI/efekt rengi (sRGB hex). */
  color: string;
  /** Satış/parçalama değeri çarpanı. */
  valueMult: number;
}

export const RARITY_DEFS: Record<RarityId, RarityDef> = {
  common: { weight: 600, mainMult: 1.0, subCount: 0, color: '#9a9a9a', valueMult: 1 },
  uncommon: { weight: 260, mainMult: 1.3, subCount: 1, color: '#4fbf4f', valueMult: 2 },
  rare: { weight: 100, mainMult: 1.7, subCount: 2, color: '#3f7fe0', valueMult: 4 },
  epic: { weight: 32, mainMult: 2.3, subCount: 3, color: '#a347e0', valueMult: 10 },
  legendary: { weight: 7, mainMult: 3.2, subCount: 4, color: '#f08a24', valueMult: 25 },
  mythic: { weight: 1, mainMult: 4.5, subCount: 5, color: '#e0342b', valueMult: 60 },
};

/**
 * Eşya statları. Düz: hp/atk/def. Yüzde (0.01 = %1): critRate/critDmg eklenir, atkSpeed taban hızı
 * çarpar (×(1+x)), hpPct/atkPct düz toplamı çarpar.
 */
export const ITEM_STATS = ['hp', 'atk', 'def', 'critRate', 'critDmg', 'atkSpeed', 'hpPct', 'atkPct'] as const;
export type ItemStatId = (typeof ITEM_STATS)[number];
export type FlatStat = keyof Pick<CombatStats, 'hp' | 'atk' | 'def'>;

export interface ItemBaseDef {
  slot: SlotId;
  /** Ana stat (her zaman düz). */
  main: FlatStat;
  /** Eşya seviyesi 1'deki ana stat; seviyeyle `ITEM_LEVEL.mainGrowth` bileşik büyür. */
  mainBase: number;
}

/** Eşya taban tipleri. Görsel/isim UI'da (Görev 7). */
export const ITEM_BASES = {
  rusted_sword: { slot: 'weapon', main: 'atk', mainBase: 10 },
  war_axe: { slot: 'weapon', main: 'atk', mainBase: 12 },
  iron_helm: { slot: 'helmet', main: 'hp', mainBase: 80 },
  bone_crown: { slot: 'helmet', main: 'def', mainBase: 6 },
  chain_mail: { slot: 'chest', main: 'hp', mainBase: 120 },
  plate_armor: { slot: 'chest', main: 'def', mainBase: 9 },
  leather_gloves: { slot: 'gloves', main: 'atk', mainBase: 5 },
  iron_gauntlets: { slot: 'gloves', main: 'def', mainBase: 5 },
  worn_boots: { slot: 'boots', main: 'hp', mainBase: 60 },
  greaves: { slot: 'boots', main: 'def', mainBase: 5 },
} as const satisfies Record<string, ItemBaseDef>;
export type ItemBaseId = keyof typeof ITEM_BASES;

export interface SubStatDef {
  /** Seviye 1'de [min, max]; `scales` ise seviyeyle ana stat gibi büyür. */
  min: number;
  max: number;
  scales: boolean;
  weight: number;
}

/** Alt stat havuzu (aynı eşyada tekrar yok, ana statla aynı düz stat çıkabilir). */
export const SUB_STATS: Record<ItemStatId, SubStatDef> = {
  hp: { min: 20, max: 50, scales: true, weight: 10 },
  atk: { min: 2, max: 6, scales: true, weight: 10 },
  def: { min: 2, max: 4, scales: true, weight: 8 },
  critRate: { min: 0.01, max: 0.03, scales: false, weight: 6 },
  critDmg: { min: 0.04, max: 0.1, scales: false, weight: 6 },
  atkSpeed: { min: 0.02, max: 0.05, scales: false, weight: 5 },
  hpPct: { min: 0.02, max: 0.05, scales: false, weight: 5 },
  atkPct: { min: 0.02, max: 0.05, scales: false, weight: 5 },
};

export const ITEM_LEVEL = {
  /** Eşya seviyesi = aşama + [minOffset, maxOffset] (en az 1). */
  minOffset: -1,
  maxOffset: 1,
  /** Boss düşüşleri bu kadar üst seviyeden. */
  bossBonus: 2,
  /** Ölçeklenen statlar: base × growth^(seviye-1). Düşman büyümesinden (1.1–1.13) biraz yavaş. */
  mainGrowth: 1.09,
  /** Yüzde alt statlarda seviye başına küçük artış (×(1 + x·(seviye-1))), üst sınırlı. */
  pctPerLevel: 0.01,
  pctCapMult: 3,
} as const;

export const LOOT_RULES = {
  /** Normal düşman ölümünde eşya düşme şansı. */
  killDropChance: 0.1,
  /** Aşama temizliğinde garanti eşya sayısı (boss aşaması hariç). */
  stageClearDrops: 1,
  /** Boss ölümünde garanti eşya sayısı ve en düşük nadirlik. */
  bossDrops: 2,
  bossMinRarity: 'rare' as RarityId,
  /** Boss nadirlik ağırlıkları: weight × bossWeightMult^(nadirlik sırası) → üst nadirlikler kayar. */
  bossWeightMult: 2.5,
  /** Ölüm başına altın: goldBase × goldGrowth^(aşama-1) (boss × goldBossMult). */
  goldBase: 2,
  goldGrowth: 1.1,
  goldBossMult: 20,
} as const;

export const INVENTORY_RULES = {
  capacity: 60,
  /** Satış: sellBase × valueMult × eşyaSeviyesi. Parçalama: altının bu oranı + taş. */
  sellBase: 5,
  salvageGoldRatio: 0.4,
  /** Parçalama → geliştirme taşı: stoneBase × valueMult. */
  stoneBase: 1,
} as const;

/**
 * CP (savaş gücü) ağırlıkları: CP = offense × offenseW + hp × hpW + def × defW.
 * offense = ATK × (1 + critRate × (critDmg − 1)) × atkSpeed (beklenen vuruş gücü / sn).
 */
export const POWER_WEIGHTS = { offense: 8, hp: 0.5, def: 4, lifesteal: 6 } as const;
