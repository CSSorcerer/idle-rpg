/**
 * Çevrimdışı ödül (Görev 8, TD-06): savaş simülasyonu değil, analitik hesap.
 *   öldürme hızı(kahraman gücü, farm aşaması) × süre → öldürme / aşama sayısı → altın + eşya sayısı.
 * Farm aşaması = mevcut aşamadan aşağı doğru, kahramanın tam aşamayı (5 dalga) ölmeden temizleyebildiği
 * en yüksek boss olmayan aşama. Dalga bileşimi `composeWave` ile gerçek oyunla aynıdır.
 * Eşyalar ganimet RNG'siyle üretilir (`applyOffline`), alım kuralı oyun içiyle aynı (`Inventory.receive`).
 * Saf TS, Three.js yok.
 */
import { ENEMY_UNITS, HERO_BASE, WAVE_RULES, type CombatStats } from '../data/combat';
import { LOOT_RULES, RARITIES, type RarityId } from '../data/items';
import { OFFLINE_RULES } from '../data/save';
import { composeWave, isBossStage } from './Combat';
import { baseDamage, expectedDps } from './damage';
import type { Inventory } from './inventory';
import type { Loot } from './loot';
import { killGold } from './loot';
import { attackIntervalMs, enemyStats } from './stats';
import { clamp } from './num';
import { killXp } from './progression';
import { skillAttackRate, skillLifestealRate } from './skills';
import type { ActiveSkillDef } from '../data/skills';

/** Geçen süre: saat geri alınmışsa 0, üst sınır `capMs`. */
export function offlineElapsedMs(savedAt: number, now: number, capMs: number = OFFLINE_RULES.capMs): number {
  if (!Number.isFinite(savedAt) || !Number.isFinite(now) || now <= savedAt) return 0;
  return Math.min(now - savedAt, capMs);
}

export interface StageRate {
  stage: number;
  /** Bir aşamanın (5 dalga + bekleme) beklenen süresi (ms). */
  stageMs: number;
  /** Aşama başına öldürme. */
  kills: number;
  /** Kahraman aşamayı güvenle bitirebiliyor mu (beklenen HP ≥ `survivalMargin`). */
  survives: boolean;
}

/**
 * Bir düşmanı öldürmek için beklenen vuruş sayısı (varyans yok sayılır, kritik dağılımı tam).
 * Az vuruşta (≤ `exactMaxHits`) kritik/normal dizileri üzerinden kesin beklenen değer, çok vuruşta
 * ortalama hasar + yarım vuruş fazlası (overkill).
 */
export function expectedHitsToKill(hp: number, hit: number, critRate: number, critDmg: number, exactMaxHits = 40): number {
  const c = clamp(critRate, 0, 1);
  const crit = hit * Math.max(1, critDmg);
  if (hp / hit > exactMaxHits) return hp / (hit * (1 + c * (Math.max(1, critDmg) - 1))) + 0.5;
  // alive[j] = n vuruştan sonra j kritikle hâlâ canlı olma olasılığı (normal = n − j).
  let alive = [1];
  let expected = 0;
  for (let n = 0; alive.length > 0 && n <= exactMaxHits + 1; n++) {
    let mass = 0;
    for (const p of alive) mass += p;
    if (mass < 1e-12) break;
    expected += mass; // n. vuruş atılır
    const next: number[] = new Array(alive.length + 1).fill(0);
    for (let j = 0; j < alive.length; j++) {
      const p = alive[j]!;
      if (p === 0) continue;
      const k = n - j;
      if (hp - (k + 1) * hit - j * crit > 0) next[j]! += p * (1 - c);
      if (hp - k * hit - (j + 1) * crit > 0) next[j + 1]! += p * c;
    }
    alive = next;
  }
  return expected;
}

/**
 * Tek aşamanın analitik hızı: dalga bileşimi gerçek oyunla aynı, hasar beklenen değer.
 * Aktif yetenekler (Görev 10) beklenen değerle: saniyedeki normal saldırı eşdeğeri (`skillAttackRate`)
 * vuruş hasarını ölçekler; çok hedefli yeteneklerin fazla hedefleri `skillSplashEff` ile sayılır.
 * Can çalma (pasif + yetenek) verilen hasarla orantılı iyileşme olarak alınan hasardan düşülür.
 */
export function stageRate(
  hero: CombatStats,
  heroLevel: number,
  stage: number,
  seed: number,
  actives: readonly ActiveSkillDef[] = [],
): StageRate {
  const heroInterval = attackIntervalMs(hero);
  const basicRate = 1000 / heroInterval;
  let splash = 0;
  for (const sk of actives) splash += ((sk.targets - 1) * sk.skillMult * sk.hits) / (sk.cooldownMs / 1000);
  const skillRate = skillAttackRate(actives);
  const totalRate = basicRate + skillRate;
  // Ortalama ölçek: normal saldırı aralığı başına düşen toplam hasar (normal = 1).
  const dmgScale = totalRate / basicRate;
  const splashScale = (splash * OFFLINE_RULES.skillSplashEff) / basicRate;
  const lsRatio = (hero.lifesteal ?? 0) + (totalRate > 0 ? skillLifestealRate(actives) / totalRate : 0);
  let hp = hero.hp;
  let survives = true;
  let stageMs = 0;
  let kills = 0;
  for (let w = 1; w <= WAVE_RULES.wavesPerStage; w++) {
    const ids = composeWave(seed, stage, w);
    // Kahraman öndeki düşmandan başlar; ilk vuruş windup sonra, sonra her aralıkta bir.
    let t = 0;
    let damage = 0;
    let dealt = 0;
    for (let i = 0; i < ids.length; i++) {
      const e = enemyStats(ids[i]!, stage);
      dealt += e.hp;
      const more = i < ids.length - 1 ? splashScale : 0;
      const hit = Math.max(1, baseDamage(hero.atk, e.def, heroLevel) * (dmgScale + more));
      t += expectedHitsToKill(e.hp, hit, hero.critRate, hero.critDmg) * heroInterval;
      // Bu düşman t anına kadar canlı: kademeli ilk saldırıdan sonra beklenen DPS ile vurur.
      const eInterval = attackIntervalMs(e);
      const first = Math.round(eInterval * (0.5 + 0.25 * i)) + ENEMY_UNITS[ids[i]!].windupMs;
      const aliveMs = t - heroInterval + HERO_BASE.windupMs;
      if (aliveMs > first) damage += expectedDps(e, hero.def, stage) * (aliveMs / 1000);
    }
    kills += ids.length;
    stageMs += t - heroInterval + HERO_BASE.windupMs + WAVE_RULES.nextWaveDelayMs;
    hp -= Math.max(0, damage - dealt * lsRatio);
    if (hp < hero.hp * OFFLINE_RULES.survivalMargin) survives = false;
    hp = Math.min(hero.hp, hp + hero.hp * WAVE_RULES.healOnWaveClear);
  }
  return { stage, stageMs, kills, survives };
}

export interface OfflineInput {
  hero: CombatStats;
  heroLevel: number;
  /** Mevcut aşama (boss ise bir altındaki boss olmayan aşamadan başlanır). */
  stage: number;
  seed: number;
  /** Öğrenilmiş aktif yetenekler (Görev 10). */
  actives?: readonly ActiveSkillDef[];
  /** Verim çarpanı (Görev 21); yoksa `OFFLINE_RULES.efficiency`. 1 = ham analitik hız (model doğruluk testleri). */
  efficiency?: number;
}

export interface OfflineEstimate {
  elapsedMs: number;
  farmStage: number;
  kills: number;
  stages: number;
  /** Öldürme altını (satış altını hariç). */
  gold: number;
  itemCount: number;
  /** Öldürme XP'si (Görev 9). */
  xp: number;
}

/** Farm aşaması: mevcut aşamadan aşağı, tam aşamayı ölmeden temizlenebilen ilk boss olmayan aşama. */
export function farmStageFor(input: OfflineInput): StageRate | null {
  for (let s = Math.max(1, input.stage); s >= 1; s--) {
    if (isBossStage(s)) continue;
    const r = stageRate(input.hero, input.heroLevel, s, input.seed, input.actives ?? []);
    if (r.survives) return r;
  }
  return null;
}

/**
 * Analitik çevrimdışı tahmin. `elapsedMs` zaten sınırlanmış olmalı (`offlineElapsedMs`). Süreyle monoton. `capMs` üyelikle 24 sa (Görev 18).
 * Ödül = farm hızı × süre × verim (`OFFLINE_RULES.efficiency`, Görev 21).
 */
export function estimateOffline(input: OfflineInput, elapsedMs: number, capMs: number = OFFLINE_RULES.capMs): OfflineEstimate {
  const ms = clamp(Number.isFinite(elapsedMs) ? elapsedMs : 0, 0, capMs);
  const r = ms > 0 ? farmStageFor(input) : null;
  if (!r) return { elapsedMs: ms, farmStage: 0, kills: 0, stages: 0, gold: 0, itemCount: 0, xp: 0 };
  const eff = clamp(input.efficiency ?? OFFLINE_RULES.efficiency, 0, 1);
  const stagesF = (ms / r.stageMs) * eff;
  const kills = Math.floor(stagesF * r.kills);
  const stages = Math.floor(stagesF);
  return {
    elapsedMs: ms,
    farmStage: r.stage,
    kills,
    stages,
    gold: kills * killGold(r.stage, false),
    itemCount: Math.floor(kills * LOOT_RULES.killDropChance) + stages * LOOT_RULES.stageClearDrops,
    xp: kills * killXp(r.stage, false),
  };
}

export interface OfflineReward {
  elapsedMs: number;
  farmStage: number;
  kills: number;
  /** Toplam altın (öldürme + çanta dolunca satılanlar). */
  gold: number;
  items: number;
  equipped: number;
  stored: number;
  sold: number;
  bestRarity: RarityId | null;
  /** Kazanılan XP ve atlanan seviye (Görev 9). */
  xp: number;
  levels: number;
  /** Reklamla 2× uygulandı (Görev 18). */
  doubled?: boolean;
}

/** XP alıcısı (Combat yapısal olarak uyar). */
export interface XpTarget {
  gainXp(amount: number): number;
}

/**
 * Tahmini uygula: XP verilir (önce — seviye otomatik kuşanma CP karşılaştırmasını etkiler), altın eklenir, `itemCount` eşya ganimet RNG'siyle üretilip `receive` ile alınır
 * (otomatik kuşanma / çanta / dolu çantada satış — oyun içi kuralla aynı).
 */
export function applyOffline(est: OfflineEstimate, inv: Inventory, loot: Loot, hero: XpTarget | null = null): OfflineReward {
  const goldBefore = inv.gold;
  let equipped = 0, stored = 0, sold = 0, best = -1;
  const xp = hero && est.xp > 0 ? est.xp : 0;
  const levels = xp > 0 ? hero!.gainXp(xp) : 0;
  if (est.gold > 0) inv.addGold(est.gold);
  for (let i = 0; i < est.itemCount; i++) {
    const item = loot.roll(est.farmStage, false);
    best = Math.max(best, RARITIES.indexOf(item.rarity));
    const o = inv.receive(item);
    if (o === 'equipped') equipped++;
    else if (o === 'stored') stored++;
    else sold++;
  }
  return {
    elapsedMs: est.elapsedMs,
    farmStage: est.farmStage,
    kills: est.kills,
    gold: inv.gold - goldBefore,
    items: est.itemCount,
    equipped,
    stored,
    sold,
    bestRarity: best >= 0 ? RARITIES[best]! : null,
    xp,
    levels,
  };
}
