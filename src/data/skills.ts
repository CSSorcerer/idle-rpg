/**
 * Yetenek verisi (Görev 10, GAME_DESIGN §2/§4): 3 dal (Kılıç / Gölge / Kan), dal başına 1 aktif
 * otomatik yetenek + 2 pasif. Saf veri — sim okur, render/UI yalnızca ad/renk/klip için okur.
 * Değerler denge fazında (ROADMAP #21) ayarlanır.
 */

export const SKILL_BRANCHES = ['sword', 'shadow', 'blood'] as const;
export type SkillBranch = (typeof SKILL_BRANCHES)[number];

export const ACTIVE_SKILL_IDS = ['cleave', 'shadowStrike', 'bloodDrain'] as const;
export type ActiveSkillId = (typeof ACTIVE_SKILL_IDS)[number];

export const PASSIVE_SKILL_IDS = ['bladeMastery', 'executioner', 'swiftness', 'precision', 'vitality', 'thirst'] as const;
export type PassiveSkillId = (typeof PASSIVE_SKILL_IDS)[number];

export type SkillId = ActiveSkillId | PassiveSkillId;

/** Pasiflerin etkileyebildiği statlar (yüzdeler oran: 0.04 = %4). */
export type SkillStatId = 'atkPct' | 'hpPct' | 'critRate' | 'critDmg' | 'atkSpeed' | 'lifesteal';

export interface ActiveSkillDef {
  id: ActiveSkillId;
  branch: SkillBranch;
  /** Bekleme süresi (ms, tamsayı). İlk kullanım öğrenince hemen hazır. */
  cooldownMs: number;
  /** Başlangıçtan ilk vuruşa (ms) — `Skill1..3` klibinin vuruş anına hizalanır. */
  windupMs: number;
  /** Vuruş başına hasar çarpanı (GAME_DESIGN §4 `skillMult`). */
  skillMult: number;
  /** Vuruş sayısı; >1 ise vuruşlar `hitIntervalMs` arayla. */
  hits: number;
  hitIntervalMs: number;
  /** Hedef sayısı: öndeki canlı düşmandan başlayarak sıradaki N düşman (yarma = 2). */
  targets: number;
  /** Bu yetenekle verilen hasarın can olarak geri alınan oranı (pasif can çalmaya eklenir). */
  lifesteal: number;
  /** Öğrenmek için gereken kahraman seviyesi. */
  unlockLevel: number;
  /** Aynı anda hazır olanlardan küçük öncelik önce kullanılır. */
  priority: number;
  /** Kahraman klibi (humanoidPoses) ve hasar sayısı / efekt rengi (sRGB hex). */
  clip: 'Skill1' | 'Skill2' | 'Skill3';
  color: number;
}

export interface PassiveSkillDef {
  id: PassiveSkillId;
  branch: SkillBranch;
  stat: SkillStatId;
  /** Puan (rank) başına eklenen değer. */
  perRank: number;
  maxRank: number;
  unlockLevel: number;
}

export const ACTIVE_SKILLS: Record<ActiveSkillId, ActiveSkillDef> = {
  cleave: {
    id: 'cleave',
    branch: 'sword',
    cooldownMs: 6000,
    windupMs: 400,
    skillMult: 2.2,
    hits: 1,
    hitIntervalMs: 0,
    targets: 2,
    lifesteal: 0,
    unlockLevel: 1,
    priority: 2,
    clip: 'Skill1',
    color: 0xff9a3c,
  },
  shadowStrike: {
    id: 'shadowStrike',
    branch: 'shadow',
    cooldownMs: 8000,
    windupMs: 300,
    skillMult: 0.8,
    hits: 4,
    hitIntervalMs: 100,
    targets: 1,
    lifesteal: 0,
    unlockLevel: 3,
    priority: 1,
    clip: 'Skill2',
    color: 0xb48cff,
  },
  bloodDrain: {
    id: 'bloodDrain',
    branch: 'blood',
    cooldownMs: 10000,
    windupMs: 500,
    skillMult: 2.6,
    hits: 1,
    hitIntervalMs: 0,
    targets: 1,
    lifesteal: 0.5,
    unlockLevel: 5,
    priority: 3,
    clip: 'Skill3',
    color: 0xff3048,
  },
};

export const PASSIVE_SKILLS: Record<PassiveSkillId, PassiveSkillDef> = {
  bladeMastery: { id: 'bladeMastery', branch: 'sword', stat: 'atkPct', perRank: 0.05, maxRank: 5, unlockLevel: 2 },
  executioner: { id: 'executioner', branch: 'sword', stat: 'critDmg', perRank: 0.1, maxRank: 5, unlockLevel: 6 },
  swiftness: { id: 'swiftness', branch: 'shadow', stat: 'atkSpeed', perRank: 0.04, maxRank: 5, unlockLevel: 2 },
  precision: { id: 'precision', branch: 'shadow', stat: 'critRate', perRank: 0.02, maxRank: 5, unlockLevel: 6 },
  vitality: { id: 'vitality', branch: 'blood', stat: 'hpPct', perRank: 0.06, maxRank: 5, unlockLevel: 2 },
  thirst: { id: 'thirst', branch: 'blood', stat: 'lifesteal', perRank: 0.02, maxRank: 5, unlockLevel: 6 },
};

/** Dal → [aktif, pasif, pasif] (UI düzeni). */
export const SKILL_TREE: Record<SkillBranch, { active: ActiveSkillId; passives: readonly PassiveSkillId[]; color: number }> = {
  sword: { active: 'cleave', passives: ['bladeMastery', 'executioner'], color: 0xff9a3c },
  shadow: { active: 'shadowStrike', passives: ['swiftness', 'precision'], color: 0xb48cff },
  blood: { active: 'bloodDrain', passives: ['vitality', 'thirst'], color: 0xff3048 },
};

export const SKILL_RULES = {
  /** Toplam puan = başlangıç + (seviye − 1) × seviye başına. */
  startPoints: 1,
  pointsPerLevel: 1,
  /** Aktif yetenek bir puanla öğrenilir (rank 0/1). */
  activeCost: 1,
} as const;

export function isActiveSkill(id: string): id is ActiveSkillId {
  return (ACTIVE_SKILL_IDS as readonly string[]).includes(id);
}

export function isSkillId(id: string): id is SkillId {
  return isActiveSkill(id) || (PASSIVE_SKILL_IDS as readonly string[]).includes(id);
}

export function skillMaxRank(id: SkillId): number {
  return isActiveSkill(id) ? 1 : PASSIVE_SKILLS[id].maxRank;
}

export function skillUnlockLevel(id: SkillId): number {
  return isActiveSkill(id) ? ACTIVE_SKILLS[id].unlockLevel : PASSIVE_SKILLS[id].unlockLevel;
}
