/** CP (savaş gücü) — Görev 6. Her stat'ta monoton artan; UI ve otomatik kuşanma karşılaştırması bunu kullanır. */
import type { CombatStats } from '../data/combat';
import { POWER_WEIGHTS } from '../data/items';
import type { Item } from './items';
import { clamp } from './num';
import { heroStats } from './stats';
import { skillAttackRate, type SkillTree } from './skills';

/**
 * Statlardan CP (tamsayı). `skillRate` = aktif yeteneklerin saniyedeki normal saldırı eşdeğeri
 * (`skillAttackRate`, Görev 10) — saldırı hızına eklenir. Can çalma, saldırı gücüyle orantılı katkı verir.
 */
export function combatPower(s: CombatStats, skillRate = 0): number {
  const crit = 1 + clamp(s.critRate, 0, 1) * Math.max(0, s.critDmg - 1);
  const offense = Math.max(0, s.atk) * crit * (Math.max(0, s.atkSpeed) + Math.max(0, skillRate));
  const sustain = offense * Math.max(0, s.lifesteal ?? 0);
  return Math.round(
    offense * POWER_WEIGHTS.offense +
      sustain * POWER_WEIGHTS.lifesteal +
      Math.max(0, s.hp) * POWER_WEIGHTS.hp +
      Math.max(0, s.def) * POWER_WEIGHTS.def,
  );
}

/** Kahraman CP'si: seviye + ekipman (+ yetenek ağacı). */
export function heroPower(level: number, gear: Iterable<Item | null | undefined>, skills: SkillTree | null = null): number {
  if (!skills) return combatPower(heroStats(level, gear));
  return combatPower(heroStats(level, gear, skills.bonus()), skillAttackRate(skills.actives()));
}
