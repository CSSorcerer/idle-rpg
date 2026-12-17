/**
 * İlerleme verisi (Görev 9, GAME_DESIGN §2–3): kahraman XP eğrisi, düşman öldürme XP'si,
 * ekipman geliştirme (+0…+20) maliyet/stat kuralları. Saf veri — sim okur. Denge Görev 21'de ayarlandı (tools/balance).
 */

/** Seviye n → n+1 için gereken XP: round(base × n^exp) (GAME_DESIGN §2: 100 × n^1.6). */
export const XP_CURVE = {
  base: 100,
  exp: 2.0,
  /** Seviye üst sınırı (sonsuz döngü koruması; denge fazında gözden geçirilir). */
  maxLevel: 500,
} as const;

/** Öldürme XP'si: base × growth^(aşama-1), boss × bossMult. */
export const KILL_XP = {
  base: 5,
  growth: 1.06,
  bossMult: 20,
} as const;

/**
 * Ekipman geliştirme. Başarısızlık yok (GAME_DESIGN §3).
 *   ana stat = taban × (1 + mainPerPlus × plus)
 *   altın(plus → plus+1) = goldBase × goldLevelGrowth^(eşyaSv-1) × goldPlusGrowth^plus
 *   taş(plus → plus+1)   = plus ≥ stoneFromPlus ? stoneBase × stoneGrowth^(plus − stoneFromPlus) : 0
 *   satış değeri × (1 + sellPerPlus × plus)
 */
export const UPGRADE_RULES = {
  maxPlus: 20,
  mainPerPlus: 0.08,
  goldBase: 50,
  goldLevelGrowth: 1.1,
  goldPlusGrowth: 1.32,
  stoneFromPlus: 10,
  stoneBase: 5,
  stoneGrowth: 1.4,
  sellPerPlus: 0.15,
} as const;
