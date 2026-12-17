/**
 * Ekonomi verisi (Görev 17, GAME_DESIGN §6): elmas, 7 günlük giriş döngüsü, 5 günlük görev. Saf veri.
 * Altın ödülleri "öldürme altını" birimiyle (`goldKills` × mevcut aşamanın düşman altını) — ilerledikçe anlamlı kalır.
 */

/** Ödül: altın (öldürme altını katı), taş, elmas. */
export interface RewardDef {
  goldKills?: number;
  stones?: number;
  diamonds?: number;
}

export const ECONOMY_RULES = {
  /** Gün sınırı: UTC + bu ofset gece yarısı (ms). Cihazın yerel saat dilimine bağlı değil (deterministik). +3 sa = TSİ. */
  dayOffsetMs: 3 * 3600 * 1000,
  dayMs: 24 * 3600 * 1000,
  /** Giriş döngüsü uzunluğu (gün). */
  loginCycle: 7,
  /** Gün kaçırılınca döngü başa dönsün mü (false = kaldığı yerden devam). */
  loginResetOnMiss: false,
  /** Elmas üst sınırı (taşma/bozuk kayıt koruması). */
  maxDiamonds: 1_000_000_000,
} as const;

/** 7 günlük giriş ödülleri (indeks = döngü günü − 1). 7. gün büyük ödül. */
export const LOGIN_REWARDS: readonly RewardDef[] = [
  { goldKills: 60, diamonds: 5 },
  { stones: 3 },
  { diamonds: 10 },
  { goldKills: 120 },
  { stones: 6 },
  { goldKills: 200, diamonds: 10 },
  { diamonds: 40, stones: 10 },
];

/** Görev sayaç türleri — sim olaylarından beslenir (`sim/economy.ts` `trackEconomy`). */
export const QUEST_KINDS = ['kill', 'boss', 'upgrade', 'skill', 'offline'] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];

export interface QuestDef {
  kind: QuestKind;
  /** Tamamlanma eşiği. */
  target: number;
  reward: RewardDef;
}

export const QUEST_IDS = ['slayer', 'bossHunter', 'forge', 'skillful', 'returner'] as const;
export type QuestId = (typeof QUEST_IDS)[number];

/** Günlük 5 görev (her gün sıfırlanır). */
export const QUESTS: Record<QuestId, QuestDef> = {
  slayer: { kind: 'kill', target: 300, reward: { diamonds: 5, goldKills: 50 } },
  bossHunter: { kind: 'boss', target: 1, reward: { diamonds: 5, goldKills: 80 } },
  forge: { kind: 'upgrade', target: 3, reward: { diamonds: 5, goldKills: 40 } },
  skillful: { kind: 'skill', target: 40, reward: { diamonds: 5, goldKills: 40 } },
  returner: { kind: 'offline', target: 1, reward: { diamonds: 5, goldKills: 40 } },
};

export const isQuestId = (x: string): x is QuestId => (QUEST_IDS as readonly string[]).includes(x);
