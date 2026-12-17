/**
 * Görev 20: yerel mağaza sağlayıcıları (Play Billing + AdMob) — sahte eklentilerle.
 * Sağlayıcı seçimi, satın alma eşlemesi, tekrar teslim koruması, restore akışı, reklam sonuçları, hata/iptal yolları.
 */
import { describe, expect, it } from 'vitest';
import { createProviders } from '../../src/platform/providers';
import { NativeAdProvider, NativePurchaseProvider, toStorePurchase, type AdEventName, type AdsPlugin, type BillingPlugin, type BillingTx } from '../../src/platform/nativeStore';
import { MockAdProvider, MockPurchaseProvider, type StorePurchase, type Wait } from '../../src/platform/purchases';
import { createRealCommands, deliverPurchase, restorePurchases, type FlowCtx } from '../../src/platform/purchaseFlow';
import { STORE_PRODUCTS, STORE_RULES, SHOP_RULES } from '../../src/data/shop';
import { Shop, defaultShop } from '../../src/sim/shop';
import { Economy } from '../../src/sim/economy';
import { Combat } from '../../src/sim/Combat';
import { parseSave, SaveError } from '../../src/save/schema';
import { snapshot } from '../../src/save/serialize';

const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2026, 11, 17, 9, 0, 0);
const SUB = STORE_PRODUCTS.membership.storeId;
const PACK = STORE_PRODUCTS.starter.storeId;

/** Zaman aşımı beklemeleri hiç bitmez (yalnız `fastWait` ile hemen biter). */
const never: Wait = () => new Promise(() => {});
const fastWait: Wait = async () => {};

const tx = (o: Partial<BillingTx> & { productIdentifier: string }): BillingTx => ({
  transactionId: `t-${o.orderId ?? 'x'}`,
  purchaseToken: `tok-${o.orderId ?? 'x'}`,
  purchaseState: '1',
  isAcknowledged: false,
  ...o,
});

/** Sahte Play Billing eklentisi: çağrı günlüğü + ayarlanabilir davranış. */
function fakeBilling(o: { supported?: boolean; owned?: BillingTx[]; buy?: (id: string) => Promise<BillingTx>; failGet?: boolean } = {}) {
  const log: string[] = [];
  const owned = o.owned ?? [];
  const plugin: BillingPlugin = {
    isBillingSupported: async () => ({ isBillingSupported: o.supported ?? true }),
    purchaseProduct: async (q) => {
      log.push(`buy:${q.productIdentifier}:${q.productType}:ack=${q.autoAcknowledgePurchases}`);
      return o.buy ? o.buy(q.productIdentifier) : tx({ productIdentifier: q.productIdentifier, orderId: `GPA.${log.length}` });
    },
    getPurchases: async (q) => {
      if (o.failGet) throw new Error('offline');
      log.push(`get:${q?.productType}`);
      const type = q?.productType ?? 'inapp';
      return { purchases: owned.filter((t) => (t.productIdentifier === SUB ? 'subs' : 'inapp') === type) };
    },
    acknowledgePurchase: async (q) => {
      log.push(`ack:${q.purchaseToken}`);
      for (const t of owned) if (t.purchaseToken === q.purchaseToken) (t as { isAcknowledged?: boolean }).isAcknowledged = true;
    },
  };
  return { plugin, log, owned };
}

function ctxOf(shop = new Shop(), log: string[] = []) {
  const c = new Combat({ seed: 3, loot: false });
  const econ = new Economy();
  let saves = 0;
  const ctx: FlowCtx = {
    shop,
    now: () => T0,
    deps: () => ({ econ, inventory: c.inventory, loot: c.loot, stage: 1, goldUnit: 1 }),
    save: async () => {
      saves++;
      log.push('save');
    },
  };
  return { ctx, econ, shop, saves: () => saves };
}

describe('sağlayıcı seçimi (Görev 20)', () => {
  it('web → mock (test modu), eklenti yükleyicisi hiç çağrılmaz', async () => {
    let called = 0;
    const r = createProviders('web', { billing: async () => (called++, fakeBilling().plugin), ads: async () => (called++, fakeAds().plugin) });
    expect(r.purchases).toBeInstanceOf(MockPurchaseProvider);
    expect(r.ads).toBeInstanceOf(MockAdProvider);
    expect(await r.init()).toEqual({ purchases: 'ready', ads: 'ready' });
    expect(called).toBe(0);
  });

  it('yerel + eklenti yüklenemez → kullanılamaz (mock DEĞİL, test etiketi yok)', async () => {
    const boom = async (): Promise<never> => {
      throw new Error('plugin not implemented');
    };
    const r = createProviders('android', { billing: boom, ads: boom });
    expect(r.purchases.status).toBe('loading');
    expect(await r.init()).toEqual({ purchases: 'unavailable', ads: 'unavailable' });
    expect(r.purchases.testMode || r.ads.testMode).toBe(false);
    expect(await r.purchases.purchase('starter')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await r.purchases.restore()).toBeNull();
    expect(await r.purchases.membership()).toBeNull();
    expect(await r.ads.show('diamonds')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('yerel + faturalama desteklenmiyor / başlatma zaman aşımı → kullanılamaz', async () => {
    const p = new NativePurchaseProvider(async () => fakeBilling({ supported: false }).plugin);
    expect(await p.init()).toBe('unavailable');
    const hang = new NativePurchaseProvider(() => new Promise(() => {}), fastWait);
    expect(await hang.init()).toBe('unavailable');
    const ads = new NativeAdProvider(() => new Promise(() => {}), fastWait);
    expect(await ads.init()).toBe('unavailable');
  });

  it('yerel + eklentiler var → hazır, test modu kapalı; init idempotent', async () => {
    let loads = 0;
    const r = createProviders('android', { billing: async () => (loads++, fakeBilling().plugin), ads: async () => fakeAds().plugin });
    expect(await r.init()).toEqual({ purchases: 'ready', ads: 'ready' });
    await r.purchases.init();
    expect(loads).toBe(1);
    expect(r.purchases.testMode || r.ads.testMode).toBe(false);
  });
});

describe('Play Billing eşlemesi', () => {
  it('işlem → StorePurchase: orderId anahtar, durum 1/0, bilinmeyen ürün yok sayılır', () => {
    expect(toStorePurchase(tx({ productIdentifier: PACK, orderId: 'GPA.1' }))).toEqual({
      productId: 'starter',
      orderKey: 'GPA.1',
      state: 'purchased',
      acknowledged: false,
      token: 'tok-GPA.1',
    });
    expect(toStorePurchase(tx({ productIdentifier: SUB, orderId: 'GPA.2', purchaseState: '0' }))!.state).toBe('pending');
    expect(toStorePurchase(tx({ productIdentifier: PACK, orderId: undefined, purchaseToken: 'tk' }))!.orderKey).toBe('tk');
    expect(toStorePurchase(tx({ productIdentifier: 'other_app_item', orderId: 'GPA.3' }))).toBeNull();
  });

  it('satın alma: abonelik/inapp türü, otomatik onay KAPALI; iptal/bekleyen/hata yolları', async () => {
    const f = fakeBilling();
    const p = new NativePurchaseProvider(async () => f.plugin);
    await p.init();
    const ok = await p.purchase('membership');
    expect(ok.ok && ok.purchase.productId).toBe('membership');
    expect(f.log[0]).toBe(`buy:${SUB}:subs:ack=false`);
    await p.purchase('starter');
    expect(f.log[1]).toBe(`buy:${PACK}:inapp:ack=false`);

    const err = (code: string) => async () => {
      throw Object.assign(new Error(code), { code });
    };
    const mk = async (buy: (id: string) => Promise<BillingTx>) => {
      const q = new NativePurchaseProvider(async () => fakeBilling({ buy }).plugin);
      await q.init();
      return q.purchase('starter');
    };
    expect(await mk(err('USER_CANCELED'))).toEqual({ ok: false, reason: 'cancelled' });
    expect(await mk(err('PURCHASE_PENDING'))).toEqual({ ok: false, reason: 'pending' });
    expect(await mk(err('SERVICE_UNAVAILABLE'))).toEqual({ ok: false, reason: 'failed' });
    expect(await mk(async (id) => tx({ productIdentifier: id, orderId: 'GPA.9', purchaseState: '0' }))).toEqual({ ok: false, reason: 'pending' });
  });

  it('üyelik durumu: etkin abonelik → etkin; yok → etkin değil; okunamaz → null', async () => {
    const on = new NativePurchaseProvider(async () => fakeBilling({ owned: [tx({ productIdentifier: SUB, orderId: 'GPA.s' })] }).plugin);
    await on.init();
    expect(await on.membership()).toEqual({ active: true });
    const off = new NativePurchaseProvider(async () => fakeBilling().plugin);
    await off.init();
    expect(await off.membership()).toEqual({ active: false });
    const fail = new NativePurchaseProvider(async () => fakeBilling({ failGet: true }).plugin);
    await fail.init();
    expect(await fail.membership()).toBeNull();
    expect(await fail.restore()).toBeNull();
  });
});

describe('teslim + tekrar teslim koruması', () => {
  const sp = (o: Partial<StorePurchase> = {}): StorePurchase => ({ productId: 'starter', orderKey: 'GPA.1', state: 'purchased', acknowledged: false, token: 'tok-GPA.1', ...o });

  it('sıra: teslim → kayıt → onay; aynı sipariş ikinci kez verilmez (yalnız onay)', async () => {
    const f = fakeBilling();
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const { ctx, econ, shop } = ctxOf(new Shop(), f.log);
    const r = await deliverPurchase(prov, sp(), ctx);
    expect(r.ok).toBe(true);
    expect(f.log).toEqual(['save', 'ack:tok-GPA.1']);
    expect(econ.diamonds).toBe(SHOP_RULES.starter.reward.diamonds);
    expect(shop.hasOrder('GPA.1')).toBe(true);
    // Onay öncesi çökme benzetimi: aynı (onaysız) satın alma tekrar gelir → hak yok, sadece onay.
    f.log.length = 0;
    const again = await deliverPurchase(prov, sp(), ctx);
    expect(again).toEqual({ ok: false, reason: 'duplicate' });
    expect(econ.diamonds).toBe(SHOP_RULES.starter.reward.diamonds);
    expect(f.log).toEqual(['ack:tok-GPA.1']);
  });

  it('üyelik siparişi bir kez 30 gün; farklı sipariş (yenileme) uzatır', async () => {
    const prov = new MockPurchaseProvider(fastWait);
    const { ctx, shop } = ctxOf();
    await deliverPurchase(prov, sp({ productId: 'membership', orderKey: 'GPA.m..0', acknowledged: true }), ctx);
    expect(shop.membershipUntil).toBe(T0 + 30 * DAY);
    await deliverPurchase(prov, sp({ productId: 'membership', orderKey: 'GPA.m..0', acknowledged: true }), ctx);
    expect(shop.membershipUntil).toBe(T0 + 30 * DAY);
    await deliverPurchase(prov, sp({ productId: 'membership', orderKey: 'GPA.m..1', acknowledged: true }), ctx);
    expect(shop.membershipUntil).toBe(T0 + 60 * DAY);
  });

  it('başlangıç paketi başka siparişle zaten alınmış → owned, anahtar kaydedilir, yine onaylanır', async () => {
    const f = fakeBilling();
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const { ctx, shop, econ } = ctxOf();
    await deliverPurchase(prov, sp(), ctx);
    const d0 = econ.diamonds;
    const r = await deliverPurchase(prov, sp({ orderKey: 'GPA.2', token: 'tok-2' }), ctx);
    expect(r).toEqual({ ok: false, reason: 'owned' });
    expect(econ.diamonds).toBe(d0);
    expect(shop.hasOrder('GPA.2')).toBe(true);
    expect(f.log).toContain('ack:tok-2');
  });

  it('bekleyen ödeme teslim edilmez, onaylanmaz', async () => {
    const f = fakeBilling();
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const { ctx, econ } = ctxOf();
    expect(await deliverPurchase(prov, sp({ state: 'pending' }), ctx)).toEqual({ ok: false, reason: 'pending' });
    expect(econ.diamonds).toBe(0);
    expect(f.log).toEqual([]);
  });

  it('sipariş listesi en yeni maxOrders ile sınırlı', () => {
    const shop = new Shop();
    for (let i = 0; i < STORE_RULES.maxOrders + 5; i++) shop.recordOrder(`o${i}`);
    expect(shop.orders.length).toBe(STORE_RULES.maxOrders);
    expect(shop.hasOrder('o0')).toBe(false);
    expect(shop.hasOrder(`o${STORE_RULES.maxOrders + 4}`)).toBe(true);
  });
});

describe('restore akışı (sahte eklenti)', () => {
  it('yarım kalan (onaysız) satın almalar teslim + onay; bekleyen sayılır; ikinci restore boş', async () => {
    const f = fakeBilling({
      owned: [
        tx({ productIdentifier: PACK, orderId: 'GPA.p' }),
        tx({ productIdentifier: SUB, orderId: 'GPA.s' }),
        tx({ productIdentifier: PACK, orderId: 'GPA.q', purchaseState: '0' }),
      ],
    });
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const { ctx, shop, econ } = ctxOf();
    const rep = await restorePurchases(prov, ctx);
    expect(rep.read).toBe(true);
    expect(rep.delivered.length).toBe(2);
    expect(rep.pending).toBe(1);
    expect(shop.starterBought).toBe(true);
    expect(shop.memberActive(T0)).toBe(true);
    expect(f.log.filter((l) => l.startsWith('ack:')).sort()).toEqual(['ack:tok-GPA.p', 'ack:tok-GPA.s']);
    const d = econ.diamonds;
    const rep2 = await restorePurchases(prov, ctx);
    expect(rep2.delivered.length).toBe(0);
    expect(rep2.acknowledged).toBe(0);
    expect(econ.diamonds).toBe(d);
  });

  it('kayıttan yüklenen sipariş anahtarı yeniden başlatmadan sonra da korur (v7)', async () => {
    const f = fakeBilling({ owned: [tx({ productIdentifier: PACK, orderId: 'GPA.p', isAcknowledged: false })] });
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const a = ctxOf();
    await restorePurchases(prov, a.ctx);
    // "Çökme": onay yapılmamış gibi tekrar onaysız; kayıt v7 üzerinden yeni oturum.
    (f.owned[0] as { isAcknowledged?: boolean }).isAcknowledged = false;
    const saved = parseSave(JSON.stringify(snapshot(new Combat({ seed: 1, loot: false }), 1, undefined, a.econ.toJSON(), a.shop.toJSON())));
    const b = ctxOf(new Shop(saved.shop));
    const rep = await restorePurchases(prov, b.ctx);
    expect(rep.delivered.length).toBe(0);
    expect(b.econ.diamonds).toBe(0);
    expect(f.log.filter((l) => l === 'ack:tok-GPA.p').length).toBe(2);
  });

  it('üyelik: mağaza etkin → cihaz saatinden bağımsız uzatılır; etkin değil → kesilir; okunamaz → yerel', async () => {
    const shop = new Shop();
    shop.membershipUntil = T0 - DAY; // yerelde bitmiş (ör. saat ileri alındı)
    expect(shop.syncMembership(T0, { active: true })).toBe(true);
    expect(shop.membershipUntil).toBe(T0 + STORE_RULES.storeActiveGraceMs);
    shop.membershipUntil = T0 + 20 * DAY;
    shop.syncMembership(T0, { active: true });
    expect(shop.membershipUntil).toBe(T0 + 20 * DAY);
    shop.syncMembership(T0, { active: true, expiresAt: T0 + 3 * DAY });
    expect(shop.membershipUntil).toBe(T0 + 3 * DAY);
    expect(shop.syncMembership(T0, null)).toBe(false);
    expect(shop.membershipUntil).toBe(T0 + 3 * DAY);
    shop.syncMembership(T0, { active: false }); // iptal / iade
    expect(shop.memberActive(T0)).toBe(false);

    const prov = new NativePurchaseProvider(async () => fakeBilling({ failGet: true }).plugin);
    await prov.init();
    const c = ctxOf();
    c.shop.membershipUntil = T0 + 5 * DAY;
    const rep = await restorePurchases(prov, c.ctx);
    expect(rep.read).toBe(false);
    expect(c.shop.membershipUntil).toBe(T0 + 5 * DAY);
  });

  it('mock sağlayıcıda restore hiçbir şey değiştirmez', async () => {
    const { ctx, shop } = ctxOf();
    shop.membershipUntil = T0 + DAY;
    const rep = await restorePurchases(new MockPurchaseProvider(fastWait), ctx);
    expect(rep).toEqual({ read: true, delivered: [], pending: 0, acknowledged: 0, membershipSynced: false });
    expect(shop.membershipUntil).toBe(T0 + DAY);
  });
});

/** Sahte AdMob eklentisi: `script` gösterimde hangi olayların yayılacağını belirler. */
function fakeAds(o: { consent?: { status: string; canRequestAds: boolean; form?: { status: string; canRequestAds: boolean } }; load?: 'ok' | 'fail' | 'hang'; script?: AdEventName[]; showReject?: boolean } = {}) {
  const log: string[] = [];
  const subs = new Map<AdEventName, Set<() => void>>();
  const plugin: AdsPlugin = {
    initialize: async (q) => void log.push(`init:testing=${q.initializeForTesting}`),
    requestConsentInfo: async () => ({
      status: o.consent?.status ?? 'NOT_REQUIRED',
      canRequestAds: o.consent?.canRequestAds ?? true,
      isConsentFormAvailable: !!o.consent?.form,
      privacyOptionsRequirementStatus: o.consent ? 'REQUIRED' : 'NOT_REQUIRED',
    }),
    showConsentForm: async () => (log.push('consentForm'), o.consent!.form!),
    showPrivacyOptionsForm: async () => void log.push('privacyForm'),
    prepareRewardVideoAd: (q) => {
      log.push(`load:${q.adId}:${q.isTesting}`);
      if (o.load === 'hang') return new Promise(() => {});
      return o.load === 'fail' ? Promise.reject(new Error('no fill')) : Promise.resolve({ adUnitId: q.adId });
    },
    showRewardVideoAd: async () => {
      log.push('show');
      if (o.showReject) throw new Error('show failed');
      queueMicrotask(() => {
        for (const ev of o.script ?? []) for (const fn of subs.get(ev) ?? []) fn();
      });
      return {};
    },
    on: async (ev, fn) => {
      if (!subs.has(ev)) subs.set(ev, new Set());
      subs.get(ev)!.add(fn);
      return { remove: async () => void subs.get(ev)!.delete(fn) };
    },
  };
  return { plugin, log, subs };
}

describe('AdMob ödüllü reklam (sahte eklenti)', () => {
  const ready = async (f: ReturnType<typeof fakeAds>, wait: Wait = never) => {
    const a = new NativeAdProvider(async () => f.plugin, wait);
    expect(await a.init()).toBe('ready');
    return a;
  };

  it('yükle → göster → ödül + kapat → ok; test kimliği + test modu; dinleyiciler temizlenir', async () => {
    const f = fakeAds({ script: ['rewarded', 'dismissed'] });
    const a = await ready(f);
    expect(await a.show('diamonds')).toEqual({ ok: true, placement: 'diamonds' });
    expect(f.log[0]).toBe('init:testing=true');
    expect(f.log[1]).toBe('load:ca-app-pub-3940256099942544/5224354917:true');
    await Promise.resolve();
    expect([...f.subs.values()].every((s) => s.size === 0)).toBe(true);
  });

  it('ödülsüz kapatma → skipped; gösterim hatası → failed; yükleme hatası → unavailable', async () => {
    expect(await (await ready(fakeAds({ script: ['dismissed'] }))).show('diamonds')).toEqual({ ok: false, reason: 'skipped' });
    expect(await (await ready(fakeAds({ script: ['failedToShow'] }))).show('diamonds')).toEqual({ ok: false, reason: 'failed' });
    expect(await (await ready(fakeAds({ showReject: true }))).show('diamonds')).toEqual({ ok: false, reason: 'failed' });
    expect(await (await ready(fakeAds({ load: 'fail' }))).show('diamonds')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('zaman aşımı: yükleme asılı → timeout; gösterim asılı (olay yok) → timeout', async () => {
    const only = (t: number): Wait => (ms) => (ms === t ? Promise.resolve() : new Promise(() => {}));
    expect(await (await ready(fakeAds({ load: 'hang' }), only(STORE_RULES.adLoadTimeoutMs))).show('diamonds')).toEqual({ ok: false, reason: 'timeout' });
    // Gösterim olayı hiç gelmez: yükleme anında, gösterim beklemesi hızlı → timeout.
    const f = fakeAds({ script: [] });
    let n = 0;
    const wait: Wait = (ms) => (ms === STORE_RULES.adShowTimeoutMs ? (n++, Promise.resolve()) : new Promise(() => {}));
    expect(await (await ready(f, wait)).show('offlineDouble')).toEqual({ ok: false, reason: 'timeout' });
    expect(n).toBe(1);
  });

  it('UMP: onay gerekli + form → form gösterilir; reddedilirse kullanılamaz; gizlilik seçenekleri işaretlenir', async () => {
    const f = fakeAds({ consent: { status: 'REQUIRED', canRequestAds: false, form: { status: 'OBTAINED', canRequestAds: true } } });
    const a = new NativeAdProvider(async () => f.plugin, never);
    expect(await a.init()).toBe('ready');
    expect(f.log).toContain('consentForm');
    expect(a.privacyOptionsRequired).toBe(true);
    await a.showPrivacyOptions();
    expect(f.log).toContain('privacyForm');
    const no = new NativeAdProvider(async () => fakeAds({ consent: { status: 'REQUIRED', canRequestAds: false, form: { status: 'REQUIRED', canRequestAds: false } } }).plugin, never);
    expect(await no.init()).toBe('unavailable');
    expect(await no.show('diamonds')).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('UI komutları: hata/iptal yolları durumu bozmaz', () => {
  function cmds(purchases: ConstructorParameters<typeof Object>[0], ads: ConstructorParameters<typeof Object>[0]) {
    const notices: string[] = [];
    const busy = { value: null as string | null };
    const c = ctxOf();
    const after: string[] = [];
    let soon = 0;
    const cmd = createRealCommands({
      ...c.ctx,
      purchases,
      ads,
      busy,
      econ: c.econ,
      notice: (t) => notices.push(t),
      offlineDoubleReady: () => true,
      afterAd: (k) => after.push(k),
      saveSoon: () => soon++,
    } as Parameters<typeof createRealCommands>[0]);
    return { cmd, notices, busy, c, after, soon: () => soon };
  }

  it('iptal: sessiz, meşgul sıfırlanır, hak yok; hata/bekleyen: bildirim', async () => {
    for (const [code, notice] of [
      ['USER_CANCELED', false],
      ['SERVICE_UNAVAILABLE', true],
      ['PURCHASE_PENDING', true],
    ] as const) {
      const prov = new NativePurchaseProvider(async () =>
        fakeBilling({
          buy: async () => {
            throw Object.assign(new Error(code), { code });
          },
        }).plugin,
      );
      await prov.init();
      const t = cmds(prov, new MockAdProvider(fastWait));
      const r = await t.cmd.buyReal('starter');
      expect(r.ok).toBe(false);
      expect(t.busy.value).toBeNull();
      expect(t.c.shop.starterBought).toBe(false);
      expect(t.c.econ.diamonds).toBe(0);
      expect(t.notices.length > 0).toBe(notice);
    }
  });

  it('sağlayıcı istisna fırlatırsa: failed, meşgul sıfırlanır; kullanılamazken sağlayıcı çağrılmaz', async () => {
    const throwing = { testMode: false, status: 'ready', init: async () => 'ready', purchase: async () => Promise.reject(new Error('x')), restore: async () => null, finish: async () => false, membership: async () => null };
    const t = cmds(throwing, { testMode: false, status: 'ready', init: async () => 'ready', show: async () => Promise.reject(new Error('y')) });
    expect(await t.cmd.buyReal('membership')).toEqual({ ok: false, reason: 'failed' });
    expect(await t.cmd.watchAd('diamonds')).toEqual({ ok: false, reason: 'failed' });
    expect(t.busy.value).toBeNull();
    expect(t.c.shop.adStatus(T0).used).toBe(0);

    const boom = createProviders('android', { billing: async () => Promise.reject(new Error('none')), ads: async () => Promise.reject(new Error('none')) });
    await boom.init();
    const u = cmds(boom.purchases, boom.ads);
    expect(await u.cmd.buyReal('starter')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await u.cmd.watchAd('diamonds')).toEqual({ ok: false, reason: 'unavailable' });
    expect(u.busy.value).toBeNull();
  });

  it('reklam atlandı: hak tüketilmez, ödül yok; izlendi: hak −1, ödül + afterAd', async () => {
    const skip = new NativeAdProvider(async () => fakeAds({ script: ['dismissed'] }).plugin, never);
    await skip.init();
    const t = cmds(new MockPurchaseProvider(fastWait), skip);
    expect(await t.cmd.watchAd('diamonds')).toEqual({ ok: false, reason: 'skipped' });
    expect(t.c.shop.adStatus(T0).used).toBe(0);
    expect(t.c.econ.diamonds).toBe(0);
    expect(t.notices.length).toBe(1);

    const ok = new NativeAdProvider(async () => fakeAds({ script: ['rewarded', 'dismissed'] }).plugin, never);
    await ok.init();
    const v = cmds(new MockPurchaseProvider(fastWait), ok);
    expect((await v.cmd.watchAd('offlineDouble')).ok).toBe(true);
    expect(v.c.shop.adStatus(T0).used).toBe(1);
    expect(v.after).toEqual(['offlineDouble']);
    expect(v.soon()).toBe(1);
  });

  it('başarılı gerçek satın alma: teslim, kayıt, onay; ikinci başlangıç paketi denemesi sağlayıcıya gitmez', async () => {
    const f = fakeBilling();
    const prov = new NativePurchaseProvider(async () => f.plugin);
    await prov.init();
    const t = cmds(prov, new MockAdProvider(fastWait));
    expect((await t.cmd.buyReal('starter')).ok).toBe(true);
    expect(t.c.saves()).toBe(1);
    expect(f.log.some((l) => l.startsWith('ack:'))).toBe(true);
    const n = f.log.length;
    expect(await t.cmd.buyReal('starter')).toEqual({ ok: false, reason: 'owned' });
    expect(f.log.length).toBe(n);
  });
});

describe('kayıt v7: siparişler', () => {
  it('v6 → v7 migration: siparişler boş; bozuk sipariş listesi reddedilir', () => {
    const s = snapshot(new Combat({ seed: 2, loot: false }), 5) as unknown as Record<string, unknown>;
    const shop6 = { ...defaultShop() } as Record<string, unknown>;
    delete shop6.orders;
    const m = parseSave(JSON.stringify({ ...s, version: 6, shop: shop6 }));
    expect(m.version).toBe(7);
    expect(m.shop.orders).toEqual([]);
    const bad = (orders: unknown) => () => parseSave(JSON.stringify({ ...s, shop: { ...defaultShop(), orders } }));
    expect(bad(undefined)).toThrow(SaveError);
    expect(bad('GPA.1')).toThrow(SaveError);
    expect(bad([1])).toThrow(SaveError);
    expect(bad([''])).toThrow(SaveError);
    const long = Array.from({ length: STORE_RULES.maxOrders + 3 }, (_, i) => `o${i}`);
    expect(parseSave(JSON.stringify({ ...s, shop: { ...defaultShop(), orders: long } })).shop.orders.length).toBe(STORE_RULES.maxOrders);
  });
});
