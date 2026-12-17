import { describe, expect, it } from 'vitest';
import { ECONOMY_RULES } from '../../src/data/economy';
import { INVENTORY_RULES, RARITIES } from '../../src/data/items';
import { OFFLINE_RULES } from '../../src/data/save';
import { SHOP_RULES } from '../../src/data/shop';
import { Economy } from '../../src/sim/economy';
import { Inventory } from '../../src/sim/inventory';
import { Loot } from '../../src/sim/loot';
import { Combat } from '../../src/sim/Combat';
import { defaultShop, Shop, type ShopDeps } from '../../src/sim/shop';
import { estimateOffline, offlineElapsedMs } from '../../src/sim/offline';
import { MIGRATIONS, parseSave, SAVE_VERSION, SaveError } from '../../src/save/schema';
import { applySave, restoreCombat, snapshot } from '../../src/save/serialize';
import { SaveManager } from '../../src/save/SaveManager';
import { memoryStore } from '../../src/save/storage';
import { MockAdProvider, MockPurchaseProvider } from '../../src/platform/purchases';
import type { SimEvents } from '../../src/sim/events';

const DAY = ECONOMY_RULES.dayMs;
const noon = (n: number) => n * DAY - ECONOMY_RULES.dayOffsetMs + DAY / 2;
const D0 = 20_000;

function deps(diamonds = 0, seed = 7): ShopDeps & { econ: Economy; inventory: Inventory; loot: Loot } {
  const econ = new Economy();
  econ.addDiamonds(diamonds);
  return { econ, inventory: new Inventory({ autoEquip: false }), loot: new Loot(seed), stage: 5, goldUnit: 10 };
}

function recorder() {
  const events: { type: keyof SimEvents; payload: unknown }[] = [];
  const emit = ((type: keyof SimEvents, payload: unknown) => events.push({ type, payload })) as never;
  return { events, emit };
}

describe('mağaza: elmas ürünleri', () => {
  it('yetersiz elmasta red, bakiye ve durum değişmez', () => {
    const shop = new Shop();
    const d = deps(SHOP_RULES.chest.price - 1);
    const before = { ...shop.toJSON() };
    for (const id of ['chest', 'bagExpand', 'speed'] as const) {
      if (d.econ.diamonds >= SHOP_RULES[id].price) continue;
      const r = shop.buy(id, noon(D0), d);
      expect(r).toEqual({ ok: false, reason: 'diamonds' });
    }
    expect(d.econ.diamonds).toBe(SHOP_RULES.chest.price - 1);
    expect(d.inventory.count).toBe(0);
    expect(d.loot.nextItemUid).toBe(1);
    expect(shop.toJSON()).toEqual(before);
  });

  it('sandık: N eşya, nadirlik tabanı, deterministik (seed)', () => {
    const run = (seed: number) => {
      const shop = new Shop();
      const d = deps(SHOP_RULES.chest.price * 3, seed);
      const out = [];
      for (let i = 0; i < 3; i++) {
        const r = shop.buy('chest', noon(D0), d);
        expect(r.ok).toBe(true);
        if (r.ok) out.push(...r.items);
      }
      return { out, diamonds: d.econ.diamonds, bag: d.inventory.count };
    };
    const a = run(11);
    const b = run(11);
    expect(a.out).toEqual(b.out);
    expect(a.out.length).toBe(3 * SHOP_RULES.chest.items);
    expect(a.diamonds).toBe(0);
    expect(a.bag).toBe(a.out.length);
    const floor = RARITIES.indexOf(SHOP_RULES.chest.minRarity);
    for (const it of a.out) expect(RARITIES.indexOf(it.rarity)).toBeGreaterThanOrEqual(floor);
    expect(run(12).out).not.toEqual(a.out);
  });

  it('envanter genişletme: +10 yuva, üst sınır', () => {
    const shop = new Shop();
    const d = deps(SHOP_RULES.bagExpand.price * 10);
    const steps = SHOP_RULES.bagExpand.maxBonus / SHOP_RULES.bagExpand.slots;
    for (let i = 0; i < steps; i++) expect(shop.buy('bagExpand', noon(D0), d).ok).toBe(true);
    expect(d.inventory.capacity).toBe(INVENTORY_RULES.capacity + SHOP_RULES.bagExpand.maxBonus);
    expect(shop.inventoryBonus).toBe(SHOP_RULES.bagExpand.maxBonus);
    const left = d.econ.diamonds;
    expect(shop.canBuy('bagExpand', d.econ, noon(D0))).toBe('max');
    expect(shop.buy('bagExpand', noon(D0), d)).toEqual({ ok: false, reason: 'max' });
    expect(d.econ.diamonds).toBe(left);
  });

  it('2× hız: süre eklenir, üst sınır, bitince 1×', () => {
    const shop = new Shop();
    const d = deps(10_000);
    const t = noon(D0);
    expect(shop.stepsPerTick(t)).toBe(1);
    expect(shop.buy('speed', t, d).ok).toBe(true);
    expect(shop.speedLeftMs(t)).toBe(SHOP_RULES.speed.durationMs);
    expect(shop.stepsPerTick(t)).toBe(SHOP_RULES.speed.mult);
    expect(shop.buy('speed', t, d).ok).toBe(true);
    expect(shop.speedLeftMs(t)).toBe(2 * SHOP_RULES.speed.durationMs);
    let n = 2;
    while (shop.canBuy('speed', d.econ, t) === 'ok') {
      shop.buy('speed', t, d);
      n++;
    }
    expect(shop.speedLeftMs(t)).toBeLessThanOrEqual(SHOP_RULES.speed.maxMs);
    expect(shop.canBuy('speed', d.econ, t)).toBe('max');
    expect(d.econ.diamonds).toBe(10_000 - n * SHOP_RULES.speed.price);
    const end = t + shop.speedLeftMs(t);
    expect(shop.stepsPerTick(end - 1)).toBe(2);
    expect(shop.stepsPerTick(end)).toBe(1);
    // Saat geri alınsa bile kalan süre üst sınırı aşmaz.
    expect(shop.speedLeftMs(t - 100 * DAY)).toBe(SHOP_RULES.speed.maxMs);
  });

  it('2× hız sim sonucu: tik başına 2 adım = runTicks(2n) = fastForward(2n)', () => {
    const shop = new Shop();
    const d = deps(1000);
    const t = noon(D0);
    shop.buy('speed', t, d);
    const a = new Combat({ seed: 9 });
    const b = new Combat({ seed: 9 });
    const c = new Combat({ seed: 9 });
    const ticks = 600;
    for (let i = 0; i < ticks; i++) {
      const k = shop.stepsPerTick(t + i * 100);
      for (let j = 0; j < k; j++) a.step();
    }
    b.runTicks(ticks * 2);
    c.fastForward(ticks * 2);
    const key = (x: Combat) => [x.stage, x.wave, x.inventory.gold, x.heroXp, x.rngState, x.counters.kills];
    expect(key(a)).toEqual(key(b));
    expect(key(a)).toEqual(key(c));
    expect(a.counters.kills).toBeGreaterThan(0);
  });

  it('olay: shop:buy + shop:changed', () => {
    const { events, emit } = recorder();
    const shop = new Shop(defaultShop(), emit);
    shop.buy('chest', noon(D0), deps(1000));
    expect(events.map((e) => e.type)).toEqual(['shop:changed', 'shop:buy']);
    expect(events[1]!.payload).toEqual({ id: 'chest', price: SHOP_RULES.chest.price, items: SHOP_RULES.chest.items });
  });
});

describe('mağaza: mock gerçek para', () => {
  it('başlangıç paketi tek sefer: elmas + altın + epic eşya', () => {
    const shop = new Shop();
    const d = deps();
    const r = shop.grantStarter(d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.granted.diamonds).toBe(SHOP_RULES.starter.reward.diamonds);
    expect(r.granted.gold).toBe((SHOP_RULES.starter.reward.goldKills ?? 0) * d.goldUnit);
    expect(r.items.length).toBe(SHOP_RULES.starter.items);
    expect(r.items[0]!.rarity).toBe(SHOP_RULES.starter.itemRarity);
    expect(d.inventory.gold).toBe(r.granted.gold);
    const snap = { diamonds: d.econ.diamonds, gold: d.inventory.gold, uid: d.loot.nextItemUid };
    expect(shop.grantStarter(d)).toEqual({ ok: false, reason: 'owned' });
    expect({ diamonds: d.econ.diamonds, gold: d.inventory.gold, uid: d.loot.nextItemUid }).toEqual(snap);
  });

  it('üyelik: günlük elmas günde bir kez, süre dolumu, uzatma', () => {
    const shop = new Shop();
    const econ = new Economy();
    const t0 = noon(D0);
    const g = shop.grantMembership(t0, econ);
    expect(g.ok && g.granted.diamonds).toBe(SHOP_RULES.membership.dailyDiamonds);
    expect(shop.memberStatus(t0)).toMatchObject({ active: true, daysLeft: 30, claimable: false, claimedToday: true });
    expect(shop.claimMemberDaily(t0, econ)).toEqual({ ok: false, reason: 'claimed' });
    expect(shop.claimMemberDaily(t0 + DAY, econ).ok).toBe(true);
    expect(shop.claimMemberDaily(t0 + DAY + 3600_000, econ).ok).toBe(false);
    expect(econ.diamonds).toBe(2 * SHOP_RULES.membership.dailyDiamonds);
    expect(shop.pendingCount(t0 + 2 * DAY)).toBe(1);
    // Süre dolumu: 30 gün sonra pasif, günlük elmas yok.
    const end = t0 + 30 * DAY;
    expect(shop.memberActive(end - 1)).toBe(true);
    expect(shop.memberActive(end)).toBe(false);
    expect(shop.claimMemberDaily(end + 1, econ)).toEqual({ ok: false, reason: 'inactive' });
    expect(shop.pendingCount(end + 1)).toBe(0);
    // Aktifken uzatma bitişe eklenir.
    const s2 = new Shop();
    s2.grantMembership(t0, new Economy());
    s2.grantMembership(t0 + 5 * DAY, new Economy());
    expect(s2.membershipUntil).toBe(t0 + 60 * DAY);
  });

  it('üyelik: saat geri alınınca günlük elmas yok', () => {
    const shop = new Shop();
    const econ = new Economy();
    const t0 = noon(D0);
    shop.grantMembership(t0, econ);
    shop.claimMemberDaily(t0 + 3 * DAY, econ);
    const st = shop.memberStatus(t0 + DAY);
    expect(st.rollback).toBe(true);
    expect(shop.claimMemberDaily(t0 + DAY, econ)).toEqual({ ok: false, reason: 'rollback' });
  });

  it('çevrimdışı sınırı: üyelikle 24 sa, değilse 12 sa', () => {
    const shop = new Shop();
    const t0 = noon(D0);
    expect(shop.offlineCapMs(t0)).toBe(OFFLINE_RULES.capMs);
    shop.grantMembership(t0, new Economy());
    const cap = shop.offlineCapMs(t0);
    expect(cap).toBe(24 * 3600_000);
    expect(offlineElapsedMs(t0, t0 + 30 * 3600_000, cap)).toBe(cap);
    const c = new Combat({ seed: 3 });
    const input = { hero: c.hero.stats, heroLevel: c.hero.level, stage: 3, seed: 3 };
    const e12 = estimateOffline(input, 30 * 3600_000);
    const e24 = estimateOffline(input, 30 * 3600_000, cap);
    expect(e12.elapsedMs).toBe(OFFLINE_RULES.capMs);
    expect(e24.elapsedMs).toBe(cap);
    expect(e24.kills).toBeGreaterThan(e12.kills);
    expect(shop.offlineCapMs(t0 + 31 * DAY)).toBe(OFFLINE_RULES.capMs);
  });

  it('mock sağlayıcılar: test modu, gecikmeli, başarılı', async () => {
    const waits: number[] = [];
    const wait = async (ms: number) => void waits.push(ms);
    const p = new MockPurchaseProvider(wait, 700);
    const a = new MockAdProvider(wait, 1200);
    expect(p.testMode && a.testMode).toBe(true);
    expect(await p.purchase('starter')).toEqual({
      ok: true,
      productId: 'starter',
      receipt: 'mock-starter-1',
      purchase: { productId: 'starter', orderKey: 'mock-starter-1', state: 'purchased', acknowledged: true },
    });
    expect(p.status).toBe('ready');
    expect(await p.restore()).toEqual([]);
    expect(await p.membership()).toBeNull();
    expect(await a.show('diamonds')).toEqual({ ok: true, placement: 'diamonds' });
    expect(waits).toEqual([700, 1200]);
  });
});

describe('mağaza: reklam ödülü', () => {
  it('günlük sınır, gün dönümünde yenilenir', () => {
    const shop = new Shop();
    const econ = new Economy();
    const t = noon(D0);
    for (let i = 0; i < SHOP_RULES.ads.dailyLimit; i++) expect(shop.useAd(i === 0 ? 'offlineDouble' : 'diamonds', t, econ).ok).toBe(true);
    expect(econ.diamonds).toBe((SHOP_RULES.ads.dailyLimit - 1) * SHOP_RULES.ads.diamonds);
    expect(shop.adStatus(t).left).toBe(0);
    expect(shop.useAd('diamonds', t, econ)).toEqual({ ok: false, reason: 'limit' });
    expect(shop.adStatus(t + DAY).left).toBe(SHOP_RULES.ads.dailyLimit);
    expect(shop.useAd('diamonds', t + DAY, econ).ok).toBe(true);
    expect(shop.adStatus(t + DAY).left).toBe(SHOP_RULES.ads.dailyLimit - 1);
  });

  it('saat geri alma: hak yok', () => {
    const shop = new Shop();
    const econ = new Economy();
    const t = noon(D0);
    shop.useAd('diamonds', t + 2 * DAY, econ);
    const st = shop.adStatus(t);
    expect(st).toMatchObject({ rollback: true, left: 0 });
    expect(shop.useAd('diamonds', t, econ)).toEqual({ ok: false, reason: 'rollback' });
    expect(econ.diamonds).toBe(SHOP_RULES.ads.diamonds);
  });
});

describe('kayıt v6/v7', () => {
  it('mağaza gidip gelir; ek yuva envantere uygulanır', async () => {
    expect(SAVE_VERSION).toBe(7);
    expect(MIGRATIONS.length).toBe(SAVE_VERSION);
    const c = new Combat({ seed: 4, loot: false });
    const shop = new Shop();
    const d = { econ: new Economy(), inventory: c.inventory, loot: c.loot, stage: 1, goldUnit: 1 };
    d.econ.addDiamonds(1000);
    shop.buy('bagExpand', noon(D0), d);
    shop.buy('speed', noon(D0), d);
    shop.grantMembership(noon(D0), d.econ);
    shop.grantStarter(d);
    shop.useAd('diamonds', noon(D0), d.econ);
    shop.recordOrder('GPA.1234');
    const s = snapshot(c, 5, undefined, d.econ.toJSON(), shop.toJSON());
    const back = parseSave(JSON.stringify(s));
    expect(back.shop).toEqual(shop.toJSON());
    const c2 = restoreCombat(back);
    expect(c2.inventory.capacity).toBe(INVENTORY_RULES.capacity + SHOP_RULES.bagExpand.slots);
    // SaveManager kaynağı
    const m = new SaveManager(memoryStore(), () => 9);
    m.shop = () => shop.toJSON();
    expect((await m.saveNow(c))!.shop.starterBought).toBe(true);
    const c3 = new Combat({ seed: 4, loot: false });
    applySave(c3, back);
    expect(c3.inventory.capacity).toBe(c2.inventory.capacity);
  });

  it('v5 → v7 migration: boş mağaza (siparişler boş)', () => {
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5) as unknown as Record<string, unknown>;
    const v5 = { ...s, version: 5 } as Record<string, unknown>;
    delete v5.shop;
    const m = parseSave(JSON.stringify(v5));
    expect(m.version).toBe(7);
    expect(m.shop).toEqual(defaultShop());
    expect(parseSave({ seed: 3, stage: 2, gold: 10 }).shop).toEqual(defaultShop());
  });

  it('bozuk mağaza reddedilir', () => {
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5);
    const bad = (shop: unknown) => () => parseSave(JSON.stringify({ ...s, shop }));
    const ok = defaultShop();
    expect(bad(undefined)).toThrow(SaveError);
    expect(bad({ ...ok, inventoryBonus: SHOP_RULES.bagExpand.maxBonus + 10 })).toThrow(SaveError);
    expect(bad({ ...ok, inventoryBonus: 2.5 })).toThrow(SaveError);
    expect(bad({ ...ok, adsUsed: SHOP_RULES.ads.dailyLimit + 1 })).toThrow(SaveError);
    expect(bad({ ...ok, starterBought: 'yes' })).toThrow(SaveError);
    expect(bad({ ...ok, membershipUntil: -5 })).toThrow(SaveError);
  });
});
