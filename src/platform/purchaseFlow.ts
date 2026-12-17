/**
 * Satın alma akışı (Görev 20): sağlayıcı (mock / Play Billing) ↔ `Shop` hak teslimi. Three yok, saat dışarıdan.
 *
 * Sıra her zaman: **teslim → kayıt (sipariş anahtarı) → onay (acknowledge)**. Böylece:
 * - teslimden önce çökme → onaylanmamış satın alma açılışta `restore` ile gelir ve teslim edilir;
 * - teslim + kayıttan sonra, onaydan önce çökme → anahtar kayıtta → yeniden verilmez, yalnız onaylanır;
 * - onay başarısız → sonraki restore'da yeniden denenir (Play 3 gün içinde onaylanmayanı iade eder).
 */
import type { GrantResult, Shop, ShopDeps } from '../sim/shop';
import type { Economy } from '../sim/economy';
import type { AdRewardId, RealProductId } from '../data/shop';
import { SHOP_TEXT } from '../data/ui';
import type { AdFail, AdProvider, AdResult, PurchaseFail, PurchaseProvider, PurchaseResult, StorePurchase } from './purchases';

export interface FlowCtx {
  shop: Shop;
  now(): number;
  deps(): ShopDeps;
  /** Kalıcı kayıt (onaydan önce beklenir). */
  save(): Promise<unknown>;
}

export type DeliverResult = GrantResult | { ok: false; reason: 'pending' };

/** Tek satın almanın hakkını (en fazla bir kez) teslim et, kaydet, sonra onayla. */
export async function deliverPurchase(provider: PurchaseProvider, p: StorePurchase, ctx: FlowCtx): Promise<DeliverResult> {
  if (p.state !== 'purchased') return { ok: false, reason: 'pending' };
  const { shop } = ctx;
  let r: GrantResult;
  if (shop.hasOrder(p.orderKey)) r = { ok: false, reason: 'duplicate' };
  else if (p.productId === 'starter' && shop.starterBought) {
    // Paket zaten başka bir siparişle verilmiş: yeniden verme, ama anahtarı kaydet (bir daha sorulmasın).
    shop.recordOrder(p.orderKey);
    r = { ok: false, reason: 'owned' };
  } else r = shop.deliver(p.productId, p.orderKey, ctx.now(), ctx.deps());
  if (r.ok || r.reason === 'owned') {
    try {
      await ctx.save();
    } catch {
      /* kayıt başarısızsa yine de onaylama: hak bellekte verildi, sonraki otomatik kayıtta yazılır */
    }
  }
  if (!p.acknowledged) await provider.finish(p).catch(() => false);
  return r;
}

export interface RestoreReport {
  /** Mağaza okunabildi mi. */
  read: boolean;
  delivered: GrantResult[];
  pending: number;
  acknowledged: number;
  /** Üyelik mağaza durumuna göre değişti mi. */
  membershipSynced: boolean;
}

/**
 * Açılışta / uygulamaya dönüşte: mağazadaki satın almaları tara (yarım kalan teslim / onay), ardından üyelik
 * durumunu mağazadan oku (okunabiliyorsa cihaz saatinin yerine geçer).
 */
export async function restorePurchases(provider: PurchaseProvider, ctx: FlowCtx): Promise<RestoreReport> {
  const rep: RestoreReport = { read: false, delivered: [], pending: 0, acknowledged: 0, membershipSynced: false };
  const list = await provider.restore().catch(() => null);
  if (list) {
    rep.read = true;
    for (const p of list) {
      if (p.state !== 'purchased') {
        rep.pending++;
        continue;
      }
      const wasAcked = p.acknowledged;
      const r = await deliverPurchase(provider, p, ctx);
      if (r.ok) rep.delivered.push(r);
      if (!wasAcked) rep.acknowledged++;
    }
  }
  const m = await provider.membership().catch(() => null);
  rep.membershipSynced = ctx.shop.syncMembership(ctx.now(), m);
  if (rep.membershipSynced) await ctx.save().catch(() => {});
  return rep;
}

// ---- UI komutları (gerçek para + reklam) ----

export interface RealCommandDeps extends FlowCtx {
  purchases: PurchaseProvider;
  ads: AdProvider;
  /** Meşgul ürün (UI sinyali): işlem sürerken dolu; her yolda (hata/iptal/istisna) sıfırlanır. */
  busy: { value: string | null };
  econ: Economy;
  /** Kullanıcıya kısa bildirim (başarısız / bekleyen / reklam yok). İptal sessizdir. */
  notice(text: string): void;
  /** `offlineDouble` uygun mu (son dönüş ekranı açık ve 2× alınmamış). */
  offlineDoubleReady(): boolean;
  /** Reklam ödülü verildikten sonra (`offlineDouble` → çevrimdışı ödül 2×). */
  afterAd(kind: AdRewardId): void;
  saveSoon(): void;
}

export type RealBuyResult = DeliverResult | { ok: false; reason: PurchaseFail };
export type AdWatchResult = GrantResult | { ok: false; reason: AdFail };

export function createRealCommands(d: RealCommandDeps): {
  buyReal(id: RealProductId): Promise<RealBuyResult>;
  watchAd(kind: AdRewardId): Promise<AdWatchResult>;
} {
  return {
    async buyReal(id) {
      if (d.busy.value) return { ok: false, reason: 'limit' };
      if (id === 'starter' && d.shop.starterBought) return { ok: false, reason: 'owned' };
      if (d.purchases.status !== 'ready') return { ok: false, reason: 'unavailable' };
      d.busy.value = id;
      try {
        const p = await d.purchases.purchase(id).catch((): PurchaseResult => ({ ok: false, reason: 'failed' }));
        if (!p.ok) {
          if (p.reason !== 'cancelled') d.notice(SHOP_TEXT.fail[p.reason]);
          return p;
        }
        return await deliverPurchase(d.purchases, p.purchase, d);
      } finally {
        d.busy.value = null;
      }
    },
    async watchAd(kind) {
      if (d.busy.value) return { ok: false, reason: 'limit' };
      if (d.ads.status !== 'ready') return { ok: false, reason: 'unavailable' };
      if (d.shop.adStatus(d.now()).left <= 0) return { ok: false, reason: 'limit' };
      if (kind === 'offlineDouble' && !d.offlineDoubleReady()) return { ok: false, reason: 'inactive' };
      d.busy.value = `ad:${kind}`;
      try {
        const a = await d.ads.show(kind).catch((): AdResult => ({ ok: false, reason: 'failed' }));
        if (!a.ok) {
          d.notice(SHOP_TEXT.adFail[a.reason]);
          return a;
        }
        const r = d.shop.useAd(kind, d.now(), d.econ);
        if (r.ok) {
          d.afterAd(kind);
          d.saveSoon();
        }
        return r;
      } finally {
        d.busy.value = null;
      }
    },
  };
}
