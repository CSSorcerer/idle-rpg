/**
 * Savaş verisi (Görev 4): kahraman/düşman taban statları, aşama ölçeklemesi, dalga/boss kuralları.
 * Saf veri — Three.js import yok (sim bunu okur). Değerler denge fazında (ROADMAP #21) ayarlanır.
 */
import type { EnemyId } from './enemies';

/** Savaş statları. atkSpeed = saldırı/sn, critRate 0..1, critDmg çarpan (1.5 = +%50). */
export interface CombatStats {
  hp: number;
  atk: number;
  def: number;
  atkSpeed: number;
  critRate: number;
  critDmg: number;
  /** Can çalma oranı (yalnızca kahraman, yetenek pasifi — Görev 10). Yoksa 0. */
  lifesteal?: number;
}

export interface UnitDef {
  stats: CombatStats;
  /** Saldırı başlangıcından vuruş anına kadar geçen süre (ms) — animasyon senkronu için. Aralıktan kısa olmalı. */
  windupMs: number;
}

export const HERO_BASE: UnitDef = {
  stats: { hp: 1000, atk: 40, def: 30, atkSpeed: 1.25, critRate: 0.1, critDmg: 1.5 },
  windupMs: 350,
};

/** Seviye başına sabit stat artışı (GAME_DESIGN §2). Seviye sistemi Görev 9'da. */
export const HERO_PER_LEVEL: Pick<CombatStats, 'hp' | 'atk' | 'def'> = { hp: 60, atk: 4, def: 2 };

export const ENEMY_UNITS = {
  grave_soldier: {
    stats: { hp: 420, atk: 20, def: 12, atkSpeed: 0.7, critRate: 0.05, critDmg: 1.5 },
    windupMs: 450,
  },
  skeleton_warrior: {
    stats: { hp: 315, atk: 18, def: 8, atkSpeed: 0.8, critRate: 0.05, critDmg: 1.5 },
    windupMs: 400,
  },
  dire_wolf: {
    stats: { hp: 245, atk: 15, def: 4, atkSpeed: 1.1, critRate: 0.08, critDmg: 1.4 },
    windupMs: 300,
  },
  /** Kül Tacı (Görev 13): yalnızca Boss Arenası boss'u — yavaş, ağır vuruşlu dev. */
  ash_crown: {
    stats: { hp: 525, atk: 28, def: 14, atkSpeed: 0.6, critRate: 0.05, critDmg: 1.6 },
    windupMs: 650,
  },
} as const satisfies Record<EnemyId, UnitDef>;

/** Aşama başına bileşik büyüme: stat × growth^(aşama-1). */
export const STAGE_SCALING = { hp: 1.14, atk: 1.11, def: 1.08 } as const;

/**
 * Erken rampa (Görev 21): ilk `stages` aşamada düşman HP/ATK'si × [start → 1] (doğrusal). İlk aşamalar
 * ekipmansız Sv 1 kahramanla ölmeden geçilir; zorluk bölge 2 ortasına kadar tam güce çıkar.
 */
export const STAGE_RAMP = { stages: 15, start: 0.3 } as const;

export const WAVE_RULES = {
  wavesPerStage: 5,
  minEnemies: 3,
  maxEnemies: 6,
  /** Dalga temizlendikten sonra sıradaki dalganın gelmesine kadar (ms). */
  nextWaveDelayMs: 1500,
  /** Kahraman ölümü / boss başarısızlığından sonra yeniden başlama (ms). */
  restartDelayMs: 3000,
  /** Dalga temizlenince kahraman maxHP'nin bu oranı kadar iyileşir; aşama başında tam iyileşir. */
  healOnWaveClear: 0.3,
  /** Hasar rastgeleliği: ±%5 (GAME_DESIGN §4). */
  damageVariance: 0.05,
  /** DEF formülündeki sabitler: DEF/(DEF + base + perLevel×lvl). */
  defBase: 200,
  defPerLevel: 10,
} as const;

/** Boss kuralları. Boss türü/stat çarpanları bölgeye göre: `data/zones.ts` `ZoneDef.boss` (Görev 11). */
export const BOSS_RULES = {
  /** Her N. aşama boss aşaması (tek dalga, tek boss). */
  every: 10,
  timeLimitMs: 30000,
} as const;

/**
 * Geri çekilme + otomatik ilerleme (Görev 22). Normal aşamada art arda `deathsToRetreat` ölümde kahraman bir alt
 * (boss olmayan) aşamaya çekilir ve farm'a geçer (boss başarısızlığı gibi; "İlerle" ile döner). Otomatik ilerleme
 * (ayar, varsayılan açık): farm sırasında bir aşama temizlenince CP farm başından beri `autoAdvanceCpGain` kat
 * arttıysa ya da `autoAdvanceMs` savaş süresi geçtiyse yeniden ilerlenir (tools/balance oyuncusunun kuralı).
 */
export const RETREAT_RULES = {
  deathsToRetreat: 3,
  autoAdvanceCpGain: 1.03,
  autoAdvanceMs: 10 * 60 * 1000,
} as const;
