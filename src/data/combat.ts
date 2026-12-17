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
    stats: { hp: 120, atk: 8, def: 12, atkSpeed: 0.7, critRate: 0.05, critDmg: 1.5 },
    windupMs: 450,
  },
  skeleton_warrior: {
    stats: { hp: 90, atk: 7, def: 8, atkSpeed: 0.8, critRate: 0.05, critDmg: 1.5 },
    windupMs: 400,
  },
  dire_wolf: {
    stats: { hp: 70, atk: 6, def: 4, atkSpeed: 1.1, critRate: 0.08, critDmg: 1.4 },
    windupMs: 300,
  },
} as const satisfies Record<EnemyId, UnitDef>;

/** Aşama başına bileşik büyüme: stat × growth^(aşama-1). */
export const STAGE_SCALING = { hp: 1.13, atk: 1.1, def: 1.08 } as const;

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

export const BOSS_RULES = {
  /** Her N. aşama boss aşaması (tek dalga, tek boss). */
  every: 10,
  timeLimitMs: 30000,
  hpMult: 8,
  atkMult: 1.6,
  defMult: 1.3,
} as const;

/** Bölge düşman listesi (şimdilik tek bölge; Görev 11'de `data/zones`'a taşınır). */
export const STAGE_ROSTER: readonly EnemyId[] = ['skeleton_warrior', 'grave_soldier', 'dire_wolf'];
/** Boss aşamasında kullanılan düşman türü (Görev 13'te gerçek boss gelir). */
export const STAGE_BOSS: EnemyId = 'grave_soldier';
