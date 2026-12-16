/** CP (savaş gücü) — Görev 6. Her stat'ta monoton artan; UI ve otomatik kuşanma karşılaştırması bunu kullanır. */
import type { CombatStats } from '../data/combat';
import { POWER_WEIGHTS } from '../data/items';
import type { Item } from './items';
import { clamp } from './num';
import { heroStats } from './stats';

/** Statlardan CP (tamsayı). */
export function combatPower(s: CombatStats): number {
  const crit = 1 + clamp(s.critRate, 0, 1) * Math.max(0, s.critDmg - 1);
  const offense = Math.max(0, s.atk) * crit * Math.max(0, s.atkSpeed);
  return Math.round(offense * POWER_WEIGHTS.offense + Math.max(0, s.hp) * POWER_WEIGHTS.hp + Math.max(0, s.def) * POWER_WEIGHTS.def);
}

/** Kahraman CP'si: seviye + ekipman. */
export function heroPower(level: number, gear: Iterable<Item | null | undefined>): number {
  return combatPower(heroStats(level, gear));
}
