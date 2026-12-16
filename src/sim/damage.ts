/** Hasar formülü (GAME_DESIGN §4): dmg = ATK × skillMult × (1 − DEF/(DEF + 200 + 10×lvl)), kritikte × CritDmg, ±%5. */
import type { Rng } from '../core/rng';
import { WAVE_RULES, type CombatStats } from '../data/combat';
import { clamp, roundAmount } from './num';

/** Hasar azaltma sonrası kalan oran (0..1]. lvl = saldıranın seviyesi (düşman için aşama). */
export function defenseFactor(def: number, attackerLevel: number): number {
  const d = Math.max(0, def);
  return 1 - d / (d + WAVE_RULES.defBase + WAVE_RULES.defPerLevel * Math.max(0, attackerLevel));
}

/** Rastgelelik ve kritik olmadan beklenen tek vuruş hasarı (yuvarlanmamış). */
export function baseDamage(atk: number, def: number, attackerLevel: number, skillMult = 1): number {
  return atk * skillMult * defenseFactor(def, attackerLevel);
}

export interface DamageRoll {
  amount: number;
  crit: boolean;
}

/**
 * Tek vuruş. RNG tüketimi sabit: önce kritik (1 çağrı), sonra varyans (1 çağrı) —
 * böylece seed'li sonuç tekrarlanabilir. `out` verilirse yeniden kullanılır (tahsis yok).
 */
export function rollDamage(
  attacker: CombatStats,
  defenderDef: number,
  attackerLevel: number,
  rng: Rng,
  skillMult = 1,
  out: DamageRoll = { amount: 0, crit: false },
): DamageRoll {
  const crit = rng.next() < clamp(attacker.critRate, 0, 1);
  const v = WAVE_RULES.damageVariance;
  const variance = 1 - v + 2 * v * rng.next();
  let dmg = baseDamage(attacker.atk, defenderDef, attackerLevel, skillMult) * variance;
  if (crit) dmg *= attacker.critDmg;
  out.amount = roundAmount(dmg);
  out.crit = crit;
  return out;
}

/** Beklenen DPS (kritik ortalamalı) — çevrimdışı analitik hesap (TD-06, Görev 8) için. */
export function expectedDps(attacker: CombatStats, defenderDef: number, attackerLevel: number): number {
  const critAvg = 1 + clamp(attacker.critRate, 0, 1) * (attacker.critDmg - 1);
  return baseDamage(attacker.atk, defenderDef, attackerLevel) * critAvg * attacker.atkSpeed;
}
