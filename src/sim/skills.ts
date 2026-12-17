/**
 * Yetenek ağacı (Görev 10): puan hesabı, öğren/sıfırla, pasif stat bonusları, aktif yetenek listesi.
 * Saf TS, Three.js yok. Puan = başlangıç + (seviye − 1) × seviye başına (`SKILL_RULES`).
 */
import {
  ACTIVE_SKILL_IDS,
  ACTIVE_SKILLS,
  PASSIVE_SKILL_IDS,
  PASSIVE_SKILLS,
  SKILL_RULES,
  isActiveSkill,
  isSkillId,
  skillMaxRank,
  skillUnlockLevel,
  type ActiveSkillDef,
  type SkillId,
  type SkillStatId,
} from '../data/skills';

export type SkillBonus = Record<SkillStatId, number>;
export type SkillRanks = Partial<Record<SkillId, number>>;
export type LearnResult = 'ok' | 'unknown' | 'level' | 'points' | 'max';

export function emptySkillBonus(): SkillBonus {
  return { atkPct: 0, hpPct: 0, critRate: 0, critDmg: 0, atkSpeed: 0, lifesteal: 0 };
}

/** Seviyedeki toplam yetenek puanı. */
export function skillPointsAt(level: number): number {
  return SKILL_RULES.startPoints + Math.max(0, Math.floor(level) - 1) * SKILL_RULES.pointsPerLevel;
}

/** Rank başına puan maliyeti (aktif = activeCost, pasif = 1). */
function rankCost(id: SkillId): number {
  return isActiveSkill(id) ? SKILL_RULES.activeCost : 1;
}

/** Harcanan puan. */
export function spentPoints(ranks: SkillRanks): number {
  let n = 0;
  for (const k in ranks) n += (ranks[k as SkillId] ?? 0) * rankCost(k as SkillId);
  return n;
}

/** Pasiflerin stat bonusu. */
export function passiveBonus(ranks: SkillRanks, out: SkillBonus = emptySkillBonus()): SkillBonus {
  for (const k in out) out[k as SkillStatId] = 0;
  for (const id of PASSIVE_SKILL_IDS) {
    const r = ranks[id] ?? 0;
    if (r > 0) out[PASSIVE_SKILLS[id].stat] += PASSIVE_SKILLS[id].perRank * r;
  }
  return out;
}

/** Öğrenilmiş aktif yetenekler, öncelik sırasıyla. */
export function learnedActives(ranks: SkillRanks): ActiveSkillDef[] {
  const out: ActiveSkillDef[] = [];
  for (const id of ACTIVE_SKILL_IDS) if ((ranks[id] ?? 0) > 0) out.push(ACTIVE_SKILLS[id]);
  return out.sort((a, b) => a.priority - b.priority);
}

/**
 * Aktif yeteneklerin saniyedeki "normal saldırı eşdeğeri" (tek hedef): Σ skillMult × vuruş / bekleme(sn).
 * CP ve çevrimdışı hesap bunu normal saldırı hızına ekler.
 */
export function skillAttackRate(actives: readonly ActiveSkillDef[]): number {
  let r = 0;
  for (const s of actives) r += (s.skillMult * s.hits) / (s.cooldownMs / 1000);
  return r;
}

/** Saniyedeki yetenek can çalma eşdeğeri (normal saldırı hasarı birimiyle): Σ mult × vuruş × lifesteal / bekleme. */
export function skillLifestealRate(actives: readonly ActiveSkillDef[]): number {
  let r = 0;
  for (const s of actives) r += (s.skillMult * s.hits * s.lifesteal) / (s.cooldownMs / 1000);
  return r;
}

/** Yetenek ağacı durumu. `level` dışarıdan (kahraman seviyesi) verilir. */
export class SkillTree {
  readonly ranks: SkillRanks = {};

  rank(id: SkillId): number {
    return this.ranks[id] ?? 0;
  }

  spent(): number {
    return spentPoints(this.ranks);
  }

  /** Kullanılabilir (harcanmamış) puan. */
  available(level: number): number {
    return skillPointsAt(level) - this.spent();
  }

  canLearn(id: string, level: number): LearnResult {
    if (!isSkillId(id)) return 'unknown';
    if (this.rank(id) >= skillMaxRank(id)) return 'max';
    if (level < skillUnlockLevel(id)) return 'level';
    if (this.available(level) < rankCost(id)) return 'points';
    return 'ok';
  }

  /** Bir rank öğren. */
  learn(id: string, level: number): LearnResult {
    const r = this.canLearn(id, level);
    if (r !== 'ok') return r;
    const sid = id as SkillId;
    this.ranks[sid] = this.rank(sid) + 1;
    return 'ok';
  }

  /** Tüm puanları geri ver. Döner: değişiklik oldu mu. */
  reset(): boolean {
    let any = false;
    for (const k in this.ranks) {
      delete this.ranks[k as SkillId];
      any = true;
    }
    return any;
  }

  /** Kayıttan yükle: bilinmeyen/aşan değerler atılır; bütçe aşılırsa hepsi sıfırlanır. */
  load(ranks: SkillRanks, level: number): void {
    this.reset();
    for (const k in ranks) {
      if (!isSkillId(k)) continue;
      const r = Math.floor(ranks[k] ?? 0);
      if (r > 0) this.ranks[k] = Math.min(r, skillMaxRank(k));
    }
    if (this.spent() > skillPointsAt(level)) this.reset();
  }

  bonus(out?: SkillBonus): SkillBonus {
    return passiveBonus(this.ranks, out);
  }

  actives(): ActiveSkillDef[] {
    return learnedActives(this.ranks);
  }

  /** JSON'a uygun kopya. */
  toJSON(): SkillRanks {
    return { ...this.ranks };
  }
}
