/** Stat hesapları (saf TS, Three.js yok). */
import {
  BOSS_RULES,
  ENEMY_UNITS,
  HERO_BASE,
  HERO_PER_LEVEL,
  STAGE_SCALING,
  type CombatStats,
} from '../data/combat';
import type { EnemyId } from '../data/enemies';
import { applyGear, sumGear, type Item } from './items';
import type { SkillBonus } from './skills';
import { compound, roundAmount } from './num';

/**
 * Kahraman statları: seviye (1 = taban) + kuşanılmış ekipman (Görev 6) + yetenek pasifleri (Görev 10).
 * Pasif yüzdeler ekipman yüzdeleriyle toplanır (düz ekle → yüzde çarp); can çalma yalnızca pasiften.
 */
export function heroStats(level = 1, gear: Iterable<Item | null | undefined> = [], skills: SkillBonus | null = null): CombatStats {
  const b = HERO_BASE.stats;
  const n = Math.max(0, level - 1);
  const base: CombatStats = {
    ...b,
    hp: b.hp + HERO_PER_LEVEL.hp * n,
    atk: b.atk + HERO_PER_LEVEL.atk * n,
    def: b.def + HERO_PER_LEVEL.def * n,
  };
  const g = sumGear(gear);
  if (!skills) return applyGear(base, g);
  g.atkPct += skills.atkPct;
  g.hpPct += skills.hpPct;
  g.critRate += skills.critRate;
  g.critDmg += skills.critDmg;
  g.atkSpeed += skills.atkSpeed;
  const s = applyGear(base, g);
  if (skills.lifesteal > 0) s.lifesteal = skills.lifesteal;
  return s;
}

/** Düşman statları: taban × aşama büyümesi (× boss çarpanları). HP/ATK/DEF tamsayıya yuvarlanır. */
export function enemyStats(id: EnemyId, stage: number, boss = false): CombatStats {
  const b = ENEMY_UNITS[id].stats;
  const n = Math.max(0, stage - 1);
  return {
    ...b,
    hp: roundAmount(compound(b.hp, STAGE_SCALING.hp, n) * (boss ? BOSS_RULES.hpMult : 1)),
    atk: roundAmount(compound(b.atk, STAGE_SCALING.atk, n) * (boss ? BOSS_RULES.atkMult : 1)),
    def: roundAmount(compound(b.def, STAGE_SCALING.def, n) * (boss ? BOSS_RULES.defMult : 1), 0),
  };
}

/** Saldırı aralığı (ms, tamsayı). */
export function attackIntervalMs(stats: CombatStats): number {
  return Math.max(1, Math.round(1000 / stats.atkSpeed));
}
