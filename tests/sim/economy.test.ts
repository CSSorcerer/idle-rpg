import { describe, expect, it } from 'vitest';
import { ECONOMY_RULES, LOGIN_REWARDS, QUEST_IDS, QUESTS } from '../../src/data/economy';
import { ECONOMY_TEXT } from '../../src/data/ui';
import { dayOf, defaultEconomy, Economy, msToNextDay, resolveReward, trackEconomy } from '../../src/sim/economy';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import type { SimEvents } from '../../src/sim/events';
import { Combat } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import { Loot, rollItem } from '../../src/sim/loot';
import { mulberry32 } from '../../src/core/rng';
import { MIGRATIONS, parseSave, SAVE_VERSION, SaveError } from '../../src/save/schema';
import { snapshot } from '../../src/save/serialize';
import { SaveManager } from '../../src/save/SaveManager';
import { memoryStore } from '../../src/save/storage';
import { applyOffline, estimateOffline } from '../../src/sim/offline';

const DAY = ECONOMY_RULES.dayMs;
/** n. günün öğlesi (gün indeksi n). */
const noon = (n: number) => n * DAY - ECONOMY_RULES.dayOffsetMs + DAY / 2;
const D0 = 20_000; // ~2024 civarı gün indeksi

function wallet() {
  return {
    gold: 0,
    stones: 0,
    addGold(n: number) {
      this.gold += n;
    },
    addStones(n: number) {
      this.stones += n;
    },
  };
}

function recorder() {
  const events: { type: keyof SimEvents; payload: unknown }[] = [];
  const emit = ((type: keyof SimEvents, payload: unknown) => events.push({ type, payload })) as never;
  return { events, emit };
}

describe('ekonomi verisi', () => {
  it('7 günlük ödül, 5 görev, her görevin metni ve olumlu ödülü var', () => {
    expect(LOGIN_REWARDS.length).toBe(ECONOMY_RULES.loginCycle);
    expect(QUEST_IDS.length).toBe(5);
    for (const id of QUEST_IDS) {
      expect(QUESTS[id].target).toBeGreaterThan(0);
      expect(QUESTS[id].reward.diamonds).toBeGreaterThan(0);
      expect(ECONOMY_TEXT.quests[id].name).toBeTruthy();
    }
    for (const r of LOGIN_REWARDS) expect((r.goldKills ?? 0) + (r.stones ?? 0) + (r.diamonds ?? 0)).toBeGreaterThan(0);
  });

  it('gün sınırı sabit UTC ofsetiyle; sonraki güne kalan süre', () => {
    const start = D0 * DAY - ECONOMY_RULES.dayOffsetMs;
    expect(dayOf(start)).toBe(D0);
    expect(dayOf(start - 1)).toBe(D0 - 1);
    expect(msToNextDay(start)).toBe(DAY);
    expect(msToNextDay(noon(D0))).toBe(DAY / 2);
  });

  it('resolveReward: altın birimle çarpılır, geçersiz birim → 0 altın', () => {
    expect(resolveReward({ goldKills: 10, stones: 2, diamonds: 3 }, 7)).toEqual({ gold: 70, stones: 2, diamonds: 3 });
    expect(resolveReward({ goldKills: 10 }, NaN).gold).toBe(0);
  });
});

describe('elmas', () => {
  it('negatif olamaz; harcama yetersizse reddedilir; geçersiz miktar yok sayılır', () => {
    const r = recorder();
    const e = new Economy(defaultEconomy(), r.emit);
    expect(e.addDiamonds(-5)).toBe(0);
    expect(e.addDiamonds(NaN)).toBe(0);
    expect(e.addDiamonds(10)).toBe(10);
    expect(e.spendDiamonds(11)).toBe(false);
    expect(e.spendDiamonds(-1)).toBe(false);
    expect(e.spendDiamonds(1.5)).toBe(false);
    expect(e.diamonds).toBe(10);
    expect(e.spendDiamonds(10)).toBe(true);
    expect(e.diamonds).toBe(0);
    expect(e.spendDiamonds(1)).toBe(false);
    expect(e.diamonds).toBe(0);
    expect(r.events.filter((x) => x.type === 'economy:changed').length).toBe(2);
  });

  it('üst sınırı aşmaz', () => {
    const e = new Economy({ ...defaultEconomy(), diamonds: ECONOMY_RULES.maxDiamonds - 3 });
    expect(e.addDiamonds(10)).toBe(3);
    expect(e.diamonds).toBe(ECONOMY_RULES.maxDiamonds);
  });
});

describe('günlük giriş', () => {
  it('ardışık 7 gün → ödüller sırayla; 8. gün döngü başa döner', () => {
    const e = new Economy();
    const w = wallet();
    let diamonds = 0;
    for (let i = 0; i < 7; i++) {
      const r = e.claimLogin(noon(D0 + i), 10, w);
      expect(r).toMatchObject({ ok: true, day: i + 1 });
      diamonds += LOGIN_REWARDS[i]!.diamonds ?? 0;
    }
    expect(e.diamonds).toBe(diamonds);
    expect(w.gold).toBe(LOGIN_REWARDS.reduce((a, r) => a + (r.goldKills ?? 0) * 10, 0));
    expect(w.stones).toBe(LOGIN_REWARDS.reduce((a, r) => a + (r.stones ?? 0), 0));
    expect(e.loginStatus(noon(D0 + 7))).toMatchObject({ claimable: true, current: 0, filled: 0 });
    expect(e.claimLogin(noon(D0 + 7), 10, w)).toMatchObject({ ok: true, day: 1 });
  });

  it('aynı gün ikinci alma reddedilir (gün sınırına kadar)', () => {
    const e = new Economy();
    const w = wallet();
    expect(e.claimLogin(noon(D0), 1, w).ok).toBe(true);
    expect(e.claimLogin(noon(D0) + 3600_000, 1, w)).toEqual({ ok: false, reason: 'claimed' });
    expect(e.loginStatus(noon(D0))).toMatchObject({ claimedToday: true, filled: 1, current: 0 });
    // Gün sınırından 1 ms önce hâlâ aynı gün, sınırda yeni gün.
    const boundary = (D0 + 1) * DAY - ECONOMY_RULES.dayOffsetMs;
    expect(e.claimLogin(boundary - 1, 1, w).ok).toBe(false);
    expect(e.claimLogin(boundary, 1, w)).toMatchObject({ ok: true, day: 2 });
  });

  it('gün atlama: veri bayrağına göre devam (varsayılan) — kaldığı yerden', () => {
    const e = new Economy();
    const w = wallet();
    e.claimLogin(noon(D0), 1, w);
    e.claimLogin(noon(D0 + 1), 1, w);
    const st = e.loginStatus(noon(D0 + 5));
    expect(st.claimable).toBe(true);
    expect(st.current).toBe(ECONOMY_RULES.loginResetOnMiss ? 0 : 2);
  });

  it('gün atlama: resetOnMiss açıkken döngü sıfırlanır', () => {
    const rules = ECONOMY_RULES as { loginResetOnMiss: boolean };
    const prev = rules.loginResetOnMiss;
    rules.loginResetOnMiss = true;
    try {
      const e = new Economy();
      const w = wallet();
      e.claimLogin(noon(D0), 1, w);
      e.claimLogin(noon(D0 + 1), 1, w);
      expect(e.loginStatus(noon(D0 + 2)).current).toBe(2); // ardışık → devam
      expect(e.loginStatus(noon(D0 + 3)).current).toBe(0); // bir gün kaçtı → baştan
      expect(e.claimLogin(noon(D0 + 3), 1, w)).toMatchObject({ ok: true, day: 1 });
    } finally {
      rules.loginResetOnMiss = prev;
    }
  });

  it('saat geri alma: ileri alıp alınan ödülden sonra geri dönünce yeni ödül yok', () => {
    const e = new Economy();
    const w = wallet();
    e.claimLogin(noon(D0), 1, w);
    expect(e.claimLogin(noon(D0 + 3), 1, w).ok).toBe(true); // saat ileri alındı
    const back = e.loginStatus(noon(D0 + 1)); // gerçek saate dönüldü
    expect(back).toMatchObject({ claimable: false, rollback: true });
    expect(e.claimLogin(noon(D0 + 1), 1, w)).toEqual({ ok: false, reason: 'rollback' });
    expect(e.claimLogin(noon(D0 + 2), 1, w).ok).toBe(false);
    expect(e.claimLogin(noon(D0 + 4), 1, w)).toMatchObject({ ok: true, day: 3 });
  });

  it('olay: reward:claim kaynak + miktarlar', () => {
    const r = recorder();
    const e = new Economy(defaultEconomy(), r.emit);
    e.claimLogin(noon(D0 + 0), 10, wallet());
    const ev = r.events.find((x) => x.type === 'reward:claim')!.payload;
    expect(ev).toEqual({ source: 'login', id: 'day1', gold: (LOGIN_REWARDS[0]!.goldKills ?? 0) * 10, stones: 0, diamonds: LOGIN_REWARDS[0]!.diamonds ?? 0 });
  });
});

describe('günlük görevler', () => {
  it('sayaçlar sim olaylarından (öldürme / boss / geliştirme / yetenek); hedefle sınırlı', () => {
    const bus = new EventBus<GameEvents>();
    let now = noon(D0);
    const e = new Economy(defaultEconomy(), (t, p) => bus.emit(t, p as never));
    const off = trackEconomy((k, fn) => bus.on(k, fn), e, () => now);
    for (let i = 0; i < 5; i++) bus.emit('combat:death', { uid: i + 1, side: 'enemy' });
    bus.emit('combat:death', { uid: 0, side: 'hero' });
    bus.emit('stage:clear', { stage: 9, boss: false });
    bus.emit('stage:clear', { stage: 10, boss: true });
    bus.emit('stage:clear', { stage: 20, boss: true });
    bus.emit('item:upgrade', { uid: 1, plus: 1 });
    bus.emit('skill:cast', { skill: 'cleave', attacker: 0, targets: [1], windupMs: 100 });
    expect(e.quests.progress).toEqual({ slayer: 5, bossHunter: 1, forge: 1, skillful: 1, returner: 0 });
    expect(e.quests.date).toBe(D0);
    off();
    bus.emit('combat:death', { uid: 9, side: 'enemy' });
    expect(e.quests.progress.slayer).toBe(5);
    now += 1;
  });

  it('gerçek Combat: geliştirme ve öldürme sayılır', () => {
    const bus = new EventBus<GameEvents>();
    const combat = new Combat({ seed: 4, emit: (t, p) => bus.emit(t, p as never) });
    const e = new Economy();
    trackEconomy((k, fn) => bus.on(k, fn), e, () => noon(D0));
    for (let i = 0; i < 600 && e.quests.progress.slayer < 3; i++) combat.step();
    expect(e.quests.progress.slayer).toBeGreaterThanOrEqual(3);
    const inv = combat.inventory;
    const it = rollItem(mulberry32(5), 777, 1, 'common');
    inv.add(it);
    inv.addGold(1e6);
    expect(inv.upgrade(777)).toBe('ok');
    expect(e.quests.progress.forge).toBe(1);
  });

  it('gün dönümünde sıfırlanır; ödül tek sefer; tamamlanmadan alınamaz', () => {
    const e = new Economy();
    const w = wallet();
    const t = noon(D0);
    e.record('boss', 1, t);
    expect(e.claimQuest('slayer', t, 10, w)).toEqual({ ok: false, reason: 'incomplete' });
    const r = e.claimQuest('bossHunter', t, 10, w);
    expect(r).toMatchObject({ ok: true, granted: { diamonds: QUESTS.bossHunter.reward.diamonds, gold: (QUESTS.bossHunter.reward.goldKills ?? 0) * 10 } });
    expect(e.claimQuest('bossHunter', t, 10, w)).toEqual({ ok: false, reason: 'claimed' });
    expect(e.diamonds).toBe(QUESTS.bossHunter.reward.diamonds);
    // Ertesi gün: sıfır, yeniden yapılabilir.
    expect(e.pendingCount(t)).toBe(1); // yalnız giriş ödülü
    expect(e.rollover(noon(D0 + 1))).toBe(true);
    expect(e.quests.progress.bossHunter).toBe(0);
    expect(e.quests.claimed).toEqual([]);
    e.record('boss', 1, noon(D0 + 1));
    expect(e.claimQuest('bossHunter', noon(D0 + 1), 10, w).ok).toBe(true);
  });

  it('saat geri alınınca görevler sıfırlanmaz (ilerleme korunur, tekrar ödül yok)', () => {
    const e = new Economy();
    const w = wallet();
    e.record('boss', 1, noon(D0 + 1));
    e.claimQuest('bossHunter', noon(D0 + 1), 1, w);
    expect(e.rollover(noon(D0))).toBe(false);
    e.record('boss', 1, noon(D0));
    expect(e.claimQuest('bossHunter', noon(D0), 1, w)).toEqual({ ok: false, reason: 'claimed' });
    expect(e.quests.date).toBe(D0 + 1);
  });

  it('pendingCount: giriş + tamamlanmış alınmamış görevler; gün dönünce eski görevler sayılmaz', () => {
    const e = new Economy();
    const t = noon(D0);
    e.record('kill', 1000, t);
    e.record('offline', 1, t);
    expect(e.pendingCount(t)).toBe(3);
    e.claimLogin(t, 1, wallet());
    expect(e.pendingCount(t)).toBe(2);
    expect(e.pendingCount(noon(D0 + 1))).toBe(1);
  });

  it('çevrimdışı öldürmeler görev ilerletir + "çevrimdışı ödül topla"', () => {
    const inv = new Inventory();
    const loot = new Loot(3);
    const est = estimateOffline({ hero: new Combat({ seed: 3 }).hero.stats, heroLevel: 1, stage: 1, seed: 3 }, 3600_000);
    expect(est.kills).toBeGreaterThan(0);
    applyOffline(est, inv, loot);
    const e = new Economy();
    e.recordOffline(est.kills, noon(D0));
    expect(e.quests.progress.slayer).toBe(Math.min(QUESTS.slayer.target, est.kills));
    expect(e.quests.progress.returner).toBe(1);
    expect(e.questDone('returner')).toBe(true);
  });
});

describe('kayıt v5', () => {
  it('ekonomi gidip gelir (JSON)', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(5);
    expect(MIGRATIONS.length).toBe(SAVE_VERSION);
    const e = new Economy();
    e.addDiamonds(42);
    e.claimLogin(noon(D0), 1, wallet());
    e.record('kill', 17, noon(D0));
    e.record('boss', 1, noon(D0));
    e.claimQuest('bossHunter', noon(D0), 1, wallet());
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5, undefined, e.toJSON());
    const back = parseSave(JSON.stringify(s));
    expect(back.economy).toEqual(e.toJSON());
    const e2 = new Economy(back.economy);
    expect(e2.claimLogin(noon(D0), 1, wallet()).ok).toBe(false);
    expect(e2.claimQuest('bossHunter', noon(D0), 1, wallet()).ok).toBe(false);
  });

  it('v4 → v5 migration: boş ekonomi', () => {
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5) as unknown as Record<string, unknown>;
    const v4 = { ...s, version: 4 } as Record<string, unknown>;
    delete v4.economy;
    const m = parseSave(JSON.stringify(v4));
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.economy).toEqual(defaultEconomy());
    // Sürümsüz (v0) kayıt da zincirden geçer.
    expect(parseSave({ seed: 3, stage: 2, gold: 10 }).economy).toEqual(defaultEconomy());
  });

  it('bozuk ekonomi reddedilir; ilerleme hedefle sınırlanır', () => {
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5);
    const bad = (economy: unknown) => () => parseSave(JSON.stringify({ ...s, economy }));
    const ok = defaultEconomy();
    expect(bad(undefined)).toThrow(SaveError);
    expect(bad({ ...ok, diamonds: -1 })).toThrow(SaveError);
    expect(bad({ ...ok, diamonds: 1.5 })).toThrow(SaveError);
    expect(bad({ ...ok, login: { day: 9, lastClaim: 0 } })).toThrow(SaveError);
    expect(bad({ ...ok, quests: { ...ok.quests, progress: { nope: 1 } } })).toThrow(SaveError);
    expect(bad({ ...ok, quests: { ...ok.quests, claimed: ['slayer', 'slayer'] } })).toThrow(SaveError);
    const big = parseSave(JSON.stringify({ ...s, economy: { ...ok, quests: { ...ok.quests, progress: { slayer: 99999 } } } }));
    expect(big.economy.quests.progress.slayer).toBe(QUESTS.slayer.target);
  });

  it('SaveManager ekonomi kaynağını yazar', async () => {
    const m = new SaveManager(memoryStore(), () => 100);
    const e = new Economy();
    e.addDiamonds(7);
    m.economy = () => e.toJSON();
    const d = await m.saveNow(new Combat({ seed: 1, loot: false }));
    expect(d!.economy.diamonds).toBe(7);
    expect((await m.load()).save!.economy.diamonds).toBe(7);
  });
});
