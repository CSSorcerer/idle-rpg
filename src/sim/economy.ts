/**
 * Ekonomi (Görev 17, GAME_DESIGN §6): elmas bakiyesi, 7 günlük giriş döngüsü, 5 günlük görev. Saf TS (Three yok).
 * Saat her zaman dışarıdan verilir (`now`, ms) → deterministik ve test edilebilir.
 *
 * Gün = `floor((now + dayOffsetMs) / dayMs)` (sabit UTC ofseti; cihaz saat dilimine bağlı değil).
 * Saat geri alma koruması: giriş ödülü yalnızca son alınan günden **sonraki** bir günde alınır; görevler yalnızca
 * ileri gün dönümünde sıfırlanır. Saat ileri alınıp geri getirilirse gerçek zaman o güne yetişene kadar yeni ödül yok.
 */
import { ECONOMY_RULES, LOGIN_REWARDS, QUEST_IDS, QUESTS, type QuestId, type QuestKind, type RewardDef } from '../data/economy';
import type { SimEmit, SimEvents } from './events';

export interface EconomyState {
  diamonds: number;
  /** day = mevcut döngüde alınmış gün sayısı (0..cycle); lastClaim = son alımın gün indeksi (−1 = hiç). */
  login: { day: number; lastClaim: number };
  /** date = görevlerin ait olduğu gün indeksi (−1 = hiç); progress = sayaçlar (hedefle sınırlı); claimed = alınanlar. */
  quests: { date: number; progress: Record<QuestId, number>; claimed: QuestId[] };
}

export const emptyProgress = (): Record<QuestId, number> => {
  const p = {} as Record<QuestId, number>;
  for (const id of QUEST_IDS) p[id] = 0;
  return p;
};

export const defaultEconomy = (): EconomyState => ({
  diamonds: 0,
  login: { day: 0, lastClaim: -1 },
  quests: { date: -1, progress: emptyProgress(), claimed: [] },
});

/** Gün indeksi (sabit UTC ofsetiyle). */
export function dayOf(now: number): number {
  return Math.floor((now + ECONOMY_RULES.dayOffsetMs) / ECONOMY_RULES.dayMs);
}

/** Sonraki gün sınırına kalan ms. */
export function msToNextDay(now: number): number {
  const d = ECONOMY_RULES.dayMs;
  return (dayOf(now) + 1) * d - ECONOMY_RULES.dayOffsetMs - now;
}

/** Ödülün uygulanacağı cüzdan (Inventory yapısal olarak uyar). */
export interface Wallet {
  addGold(n: number): void;
  addStones(n: number): void;
}

export interface Granted {
  gold: number;
  stones: number;
  diamonds: number;
}

/** Ödül tanımı → somut miktarlar. `goldUnit` = mevcut aşamanın öldürme altını. */
export function resolveReward(r: RewardDef, goldUnit: number): Granted {
  const unit = Number.isFinite(goldUnit) && goldUnit > 0 ? goldUnit : 0;
  return { gold: Math.round((r.goldKills ?? 0) * unit), stones: r.stones ?? 0, diamonds: r.diamonds ?? 0 };
}

export interface LoginStatus {
  today: number;
  /** Bugün alınabilir mi. */
  claimable: boolean;
  claimedToday: boolean;
  /** Saat son alımdan geriye alınmış (koruma devrede). */
  rollback: boolean;
  /** Takvimde dolu kutu sayısı (0..cycle). */
  filled: number;
  /** Bugünün kutusu (0 tabanlı): alınabilirse alınacak, alındıysa alınan. */
  current: number;
}

export type LoginClaim = { ok: true; day: number; granted: Granted } | { ok: false; reason: 'claimed' | 'rollback' };
export type QuestClaim = { ok: true; granted: Granted } | { ok: false; reason: 'incomplete' | 'claimed' };

export class Economy {
  diamonds = 0;
  login = { day: 0, lastClaim: -1 };
  quests = { date: -1, progress: emptyProgress(), claimed: [] as QuestId[] };
  emit: SimEmit;

  constructor(state: EconomyState = defaultEconomy(), emit: SimEmit = () => {}) {
    this.emit = emit;
    this.load(state);
  }

  load(s: EconomyState): void {
    this.diamonds = s.diamonds;
    this.login = { ...s.login };
    this.quests = { date: s.quests.date, progress: { ...emptyProgress(), ...s.quests.progress }, claimed: [...s.quests.claimed] };
  }

  toJSON(): EconomyState {
    return {
      diamonds: this.diamonds,
      login: { ...this.login },
      quests: { date: this.quests.date, progress: { ...this.quests.progress }, claimed: [...this.quests.claimed] },
    };
  }

  // ---- Elmas (kazanma/harcama tek yerde; negatif olamaz) ----

  /** Elmas ekle (pozitif tam sayı; üst sınırla). Döner: eklenen. */
  addDiamonds(n: number): number {
    if (!Number.isFinite(n) || n <= 0) return 0;
    const add = Math.min(Math.floor(n), ECONOMY_RULES.maxDiamonds - this.diamonds);
    if (add <= 0) return 0;
    this.diamonds += add;
    this.emit('economy:changed', { diamonds: this.diamonds });
    return add;
  }

  /** Elmas harca (yetersiz / geçersizse false, bakiye değişmez). */
  spendDiamonds(n: number): boolean {
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n) || this.diamonds < n) return false;
    if (n === 0) return true;
    this.diamonds -= n;
    this.emit('economy:changed', { diamonds: this.diamonds });
    return true;
  }

  private grant(r: RewardDef, goldUnit: number, wallet: Wallet): Granted {
    const g = resolveReward(r, goldUnit);
    if (g.gold > 0) wallet.addGold(g.gold);
    if (g.stones > 0) wallet.addStones(g.stones);
    g.diamonds = this.addDiamonds(g.diamonds);
    return g;
  }

  // ---- Günlük giriş ----

  loginStatus(now: number): LoginStatus {
    const today = dayOf(now);
    const last = this.login.lastClaim;
    const cycle = ECONOMY_RULES.loginCycle;
    if (last >= 0 && today < last) {
      const filled = Math.min(this.login.day, cycle);
      return { today, claimable: false, claimedToday: false, rollback: true, filled, current: Math.max(0, filled - 1) };
    }
    if (today === last) {
      const filled = Math.min(this.login.day, cycle);
      return { today, claimable: false, claimedToday: true, rollback: false, filled, current: Math.max(0, filled - 1) };
    }
    let base = this.login.day >= cycle ? 0 : this.login.day;
    if (ECONOMY_RULES.loginResetOnMiss && last >= 0 && today - last > 1) base = 0;
    return { today, claimable: true, claimedToday: false, rollback: false, filled: base, current: base };
  }

  claimLogin(now: number, goldUnit: number, wallet: Wallet): LoginClaim {
    const st = this.loginStatus(now);
    if (!st.claimable) return { ok: false, reason: st.rollback ? 'rollback' : 'claimed' };
    const granted = this.grant(LOGIN_REWARDS[st.current]!, goldUnit, wallet);
    this.login = { day: st.current + 1, lastClaim: st.today };
    this.emit('reward:claim', { source: 'login', id: `day${st.current + 1}`, ...granted });
    return { ok: true, day: st.current + 1, granted };
  }

  // ---- Günlük görevler ----

  /** İleri gün dönümünde görevleri sıfırla (geri saatte dokunma). Döner: sıfırlandı mı. */
  rollover(now: number): boolean {
    const today = dayOf(now);
    if (today <= this.quests.date) return false;
    this.quests = { date: today, progress: emptyProgress(), claimed: [] };
    this.emit('quests:changed', { day: today });
    return true;
  }

  /** `kind` türündeki görev sayaçlarını `n` ilerlet (hedefle sınırlı). */
  record(kind: QuestKind, n: number, now: number): void {
    this.rollover(now);
    if (!Number.isFinite(n) || n <= 0) return;
    let changed = false;
    for (const id of QUEST_IDS) {
      const q = QUESTS[id];
      if (q.kind !== kind) continue;
      const cur = this.quests.progress[id];
      const next = Math.min(q.target, cur + Math.floor(n));
      if (next !== cur) {
        this.quests.progress[id] = next;
        changed = true;
      }
    }
    if (changed) this.emit('quests:changed', { day: this.quests.date });
  }

  questDone(id: QuestId): boolean {
    return this.quests.progress[id] >= QUESTS[id].target;
  }

  questClaimed(id: QuestId): boolean {
    return this.quests.claimed.includes(id);
  }

  /** Alınabilir ödül sayısı (giriş + tamamlanmış görevler) — rozet için. */
  pendingCount(now: number): number {
    let n = this.loginStatus(now).claimable ? 1 : 0;
    if (dayOf(now) > this.quests.date) return n;
    for (const id of QUEST_IDS) if (this.questDone(id) && !this.questClaimed(id)) n++;
    return n;
  }

  claimQuest(id: QuestId, now: number, goldUnit: number, wallet: Wallet): QuestClaim {
    this.rollover(now);
    if (this.questClaimed(id)) return { ok: false, reason: 'claimed' };
    if (!this.questDone(id)) return { ok: false, reason: 'incomplete' };
    this.quests.claimed.push(id);
    const granted = this.grant(QUESTS[id].reward, goldUnit, wallet);
    this.emit('quests:changed', { day: this.quests.date });
    this.emit('reward:claim', { source: 'quest', id, ...granted });
    return { ok: true, granted };
  }

  /** Çevrimdışı ödül toplandı: öldürmeler + "çevrimdışı ödül topla" görevi. */
  recordOffline(kills: number, now: number): void {
    this.record('kill', kills, now);
    this.record('offline', 1, now);
  }
}

type On = <K extends keyof SimEvents>(type: K, fn: (p: SimEvents[K]) => void) => () => void;

/** Sim olaylarından görev sayaçları. Döner: bağlantıyı kesen fonksiyon. */
export function trackEconomy(on: On, econ: Economy, now: () => number): () => void {
  const offs = [
    on('combat:death', (p) => {
      if (p.side === 'enemy') econ.record('kill', 1, now());
    }),
    on('stage:clear', (p) => {
      if (p.boss) econ.record('boss', 1, now());
    }),
    on('item:upgrade', () => econ.record('upgrade', 1, now())),
    on('skill:cast', () => econ.record('skill', 1, now())),
  ];
  return () => {
    for (const off of offs) off();
  };
}
