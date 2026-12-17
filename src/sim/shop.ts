/**
 * Mağaza (Görev 18, GAME_DESIGN §6): elmas ürünleri (sandık, envanter genişletme, 2× savaş hızı), mock gerçek para
 * ürünlerinin hak teslimi (aylık üyelik, başlangıç paketi) ve günlük sınırlı reklam ödülü. Saf TS (Three yok).
 *
 * Saat her zaman dışarıdan (`now`, ms). Elmas harcaması yalnız `Economy.spendDiamonds` üzerinden.
 * Ödeme/reklam gösterimi burada değil: `platform/purchases.ts` sağlayıcısı başarılı dönünce `grant*` çağrılır.
 * Gün sınırı ve saat geri alma koruması Görev 17 `dayOf` mantığıyla aynı: yalnızca ileri gün dönümünde yenilenir.
 */
import { SHOP_RULES, STORE_RULES, type AdRewardId, type DiamondProductId, type RealProductId } from '../data/shop';
import { OFFLINE_RULES } from '../data/save';
import { dayOf, type Economy, type Granted } from './economy';
import type { Inventory } from './inventory';
import type { Item } from './items';
import type { Loot } from './loot';
import { rarityWeightsFrom } from './loot';
import type { DropOutcome, SimEmit } from './events';

export interface ShopState {
  /** Üyelik bitiş zamanı (ms; 0 = hiç). */
  membershipUntil: number;
  starterBought: boolean;
  /** Mağazadan alınmış ek çanta yuvası. */
  inventoryBonus: number;
  /** 2× hız bitiş zamanı (ms; 0 = yok). */
  speedUntil: number;
  /** Reklam sayacının ait olduğu gün (−1 = hiç) ve o gün izlenen reklam. */
  adsDate: number;
  adsUsed: number;
  /** Üyelik günlük elmasının son alındığı gün (−1 = hiç). */
  memberClaimDay: number;
  /** Hakkı teslim edilmiş mağaza sipariş anahtarları (Görev 20, v7; tekrar teslim koruması, en yeniler sonda). */
  orders: string[];
}

export const defaultShop = (): ShopState => ({
  membershipUntil: 0,
  starterBought: false,
  inventoryBonus: 0,
  speedUntil: 0,
  adsDate: -1,
  adsUsed: 0,
  memberClaimDay: -1,
  orders: [],
});

const CHEST_WEIGHTS = rarityWeightsFrom(SHOP_RULES.chest.minRarity, SHOP_RULES.chest.weightMult);

/** Ürün alımının bağlamı: cüzdan/envanter/ganimet + aşama (eşya seviyesi) + öldürme altını. */
export interface ShopDeps {
  econ: Economy;
  inventory: Inventory;
  loot: Loot;
  stage: number;
  goldUnit: number;
}

export type ShopFail = 'diamonds' | 'max' | 'owned' | 'inactive' | 'claimed' | 'rollback' | 'limit' | 'duplicate';
export type BuyResult =
  | { ok: true; id: DiamondProductId; items: Item[]; outcomes: DropOutcome[] }
  | { ok: false; reason: ShopFail };
export type GrantResult = { ok: true; granted: Granted; items: Item[] } | { ok: false; reason: ShopFail };

export interface AdStatus {
  today: number;
  left: number;
  used: number;
  rollback: boolean;
}

export interface MemberStatus {
  active: boolean;
  /** Kalan tam gün (yukarı yuvarlanır; aktif değilse 0). */
  daysLeft: number;
  /** Bugünkü elmas alınabilir mi. */
  claimable: boolean;
  claimedToday: boolean;
  rollback: boolean;
}

export class Shop {
  membershipUntil = 0;
  starterBought = false;
  inventoryBonus = 0;
  speedUntil = 0;
  adsDate = -1;
  adsUsed = 0;
  memberClaimDay = -1;
  orders: string[] = [];
  emit: SimEmit;

  constructor(state: ShopState = defaultShop(), emit: SimEmit = () => {}) {
    this.emit = emit;
    this.load(state);
  }

  load(s: ShopState): void {
    this.membershipUntil = s.membershipUntil;
    this.starterBought = s.starterBought;
    this.inventoryBonus = s.inventoryBonus;
    this.speedUntil = s.speedUntil;
    this.adsDate = s.adsDate;
    this.adsUsed = s.adsUsed;
    this.memberClaimDay = s.memberClaimDay;
    this.orders = [...s.orders];
  }

  toJSON(): ShopState {
    return {
      membershipUntil: this.membershipUntil,
      starterBought: this.starterBought,
      inventoryBonus: this.inventoryBonus,
      speedUntil: this.speedUntil,
      adsDate: this.adsDate,
      adsUsed: this.adsUsed,
      memberClaimDay: this.memberClaimDay,
      orders: [...this.orders],
    };
  }

  /** Kayıttaki ek yuvayı envantere uygula (yükleme). */
  applyTo(inv: Inventory): void {
    inv.setBonusCapacity(this.inventoryBonus);
  }

  private changed(): void {
    this.emit('shop:changed', {});
  }

  // ---- Elmas ürünleri ----

  price(id: DiamondProductId): number {
    return SHOP_RULES[id].price;
  }

  /** Ürün şu an alınabilir mi (elmas dahil). */
  canBuy(id: DiamondProductId, econ: Pick<Economy, 'diamonds'>, now: number): ShopFail | 'ok' {
    if (id === 'bagExpand' && this.inventoryBonus + SHOP_RULES.bagExpand.slots > SHOP_RULES.bagExpand.maxBonus) return 'max';
    if (id === 'speed' && this.speedLeftMs(now) + SHOP_RULES.speed.durationMs > SHOP_RULES.speed.maxMs) return 'max';
    if (econ.diamonds < this.price(id)) return 'diamonds';
    return 'ok';
  }

  /** Elmasla satın al. Yetersiz elmas / üst sınırda → red, bakiye ve durum değişmez. */
  buy(id: DiamondProductId, now: number, d: ShopDeps): BuyResult {
    const can = this.canBuy(id, d.econ, now);
    if (can !== 'ok') return { ok: false, reason: can };
    if (!d.econ.spendDiamonds(this.price(id))) return { ok: false, reason: 'diamonds' };
    const items: Item[] = [];
    const outcomes: DropOutcome[] = [];
    if (id === 'chest') {
      for (let i = 0; i < SHOP_RULES.chest.items; i++) {
        const it = d.loot.rollWeighted(Math.max(1, d.stage), CHEST_WEIGHTS);
        items.push(it);
        outcomes.push(d.inventory.receive(it));
      }
    } else if (id === 'bagExpand') {
      this.inventoryBonus += SHOP_RULES.bagExpand.slots;
      d.inventory.setBonusCapacity(this.inventoryBonus);
    } else {
      this.speedUntil = Math.max(now, this.speedUntil) + SHOP_RULES.speed.durationMs;
      if (this.speedUntil - now > SHOP_RULES.speed.maxMs) this.speedUntil = now + SHOP_RULES.speed.maxMs;
    }
    this.changed();
    this.emit('shop:buy', { id, price: this.price(id), items: items.length });
    return { ok: true, id, items, outcomes };
  }

  // ---- 2× savaş hızı ----

  /** Kalan hız süresi (saat geri alınsa bile `maxMs` üstüne çıkmaz). */
  speedLeftMs(now: number): number {
    return Math.max(0, Math.min(this.speedUntil - now, SHOP_RULES.speed.maxMs));
  }

  /** Bu render tikinde kaç sim adımı atılacak (2× hız etkinse `mult`, değilse 1). */
  stepsPerTick(now: number): number {
    return this.speedLeftMs(now) > 0 ? SHOP_RULES.speed.mult : 1;
  }

  // ---- Aylık üyelik (mock gerçek para) ----

  memberActive(now: number): boolean {
    return now < this.membershipUntil;
  }

  memberStatus(now: number): MemberStatus {
    const M = SHOP_RULES.membership;
    const active = this.memberActive(now);
    const today = dayOf(now);
    const rollback = this.memberClaimDay >= 0 && today < this.memberClaimDay;
    const claimedToday = today === this.memberClaimDay;
    return {
      active,
      daysLeft: active ? Math.ceil((this.membershipUntil - now) / M.dayMs) : 0,
      claimable: active && !rollback && !claimedToday,
      claimedToday,
      rollback,
    };
  }

  /** Ödeme başarılı → 30 gün ekle (aktifse bitişe eklenir). İlk gün elmasını hemen verir. */
  grantMembership(now: number, econ: Economy): GrantResult {
    const M = SHOP_RULES.membership;
    this.membershipUntil = Math.max(now, this.membershipUntil) + M.days * M.dayMs;
    this.changed();
    const r = this.claimMemberDaily(now, econ, 'membership');
    const granted = r.ok ? r.granted : { gold: 0, stones: 0, diamonds: 0 };
    return { ok: true, granted, items: [] };
  }

  // ---- Mağaza siparişi teslimi (Görev 20) ----

  /** Bu sipariş anahtarının hakkı daha önce teslim edildi mi. */
  hasOrder(key: string): boolean {
    return this.orders.includes(key);
  }

  /**
   * Ödeme sonrası hak teslimi, sipariş anahtarıyla **tek sefer**: aynı anahtar ikinci kez gelirse (restore,
   * yarım kalan onay, yeniden başlatma) hiçbir şey verilmez → `duplicate`. Anahtar yalnız başarılı teslimde
   * kaydedilir; liste `STORE_RULES.maxOrders` en yeniyle sınırlı.
   */
  deliver(productId: RealProductId, orderKey: string, now: number, d: ShopDeps): GrantResult {
    if (orderKey && this.hasOrder(orderKey)) return { ok: false, reason: 'duplicate' };
    const r = productId === 'membership' ? this.grantMembership(now, d.econ) : this.grantStarter(d);
    if (r.ok && orderKey) this.recordOrder(orderKey);
    return r;
  }

  /** Teslim edilmiş sayılır (ör. başlangıç paketi zaten alınmış — tekrar sorulmasın). */
  recordOrder(key: string): void {
    if (this.hasOrder(key)) return;
    this.orders.push(key);
    if (this.orders.length > STORE_RULES.maxOrders) this.orders.splice(0, this.orders.length - STORE_RULES.maxOrders);
    this.changed();
  }

  /**
   * Mağazanın bildirdiği abonelik durumu (okunabiliyorsa cihaz saatinin yerine geçer):
   * - etkin: bitiş = mağaza bitişi, yoksa en az `now + storeActiveGraceMs` (yerel süre daha uzunsa korunur);
   * - etkin değil (iptal/iade/süresi doldu): yerel bitiş `now`'a çekilir (cihaz saati ileri/geri etkisizleşir).
   * `null` (okunamadı: çevrimdışı, eklenti yok) → yerel süre aynen kalır.
   */
  syncMembership(now: number, store: { active: boolean; expiresAt?: number } | null): boolean {
    if (!store) return false;
    const prev = this.membershipUntil;
    if (store.active) {
      this.membershipUntil = store.expiresAt !== undefined && store.expiresAt > now ? store.expiresAt : Math.max(this.membershipUntil, now + STORE_RULES.storeActiveGraceMs);
    } else if (this.membershipUntil > now) this.membershipUntil = now;
    if (this.membershipUntil !== prev) this.changed();
    return this.membershipUntil !== prev;
  }

  /** Üyelik günlük elmasını al (gün başına bir kez; geri saatte koruma). */
  claimMemberDaily(now: number, econ: Economy, id: 'memberDaily' | 'membership' = 'memberDaily'): GrantResult {
    const st = this.memberStatus(now);
    if (!st.active) return { ok: false, reason: 'inactive' };
    if (st.rollback) return { ok: false, reason: 'rollback' };
    if (st.claimedToday) return { ok: false, reason: 'claimed' };
    this.memberClaimDay = dayOf(now);
    const diamonds = econ.addDiamonds(SHOP_RULES.membership.dailyDiamonds);
    const granted = { gold: 0, stones: 0, diamonds };
    this.changed();
    this.emit('reward:claim', { source: 'shop', id, ...granted });
    return { ok: true, granted, items: [] };
  }

  /** Çevrimdışı ödül sınırı: `at` anında üye ise 24 sa, değilse `OFFLINE_RULES.capMs`. */
  offlineCapMs(at: number): number {
    return this.memberActive(at) ? SHOP_RULES.membership.offlineCapMs : OFFLINE_RULES.capMs;
  }

  // ---- Başlangıç paketi (mock gerçek para, tek seferlik) ----

  /** Ödeme başarılı → elmas + altın + epic eşya. İkinci kez → 'owned' (hiçbir şey verilmez). */
  grantStarter(d: ShopDeps): GrantResult {
    if (this.starterBought) return { ok: false, reason: 'owned' };
    this.starterBought = true;
    const S = SHOP_RULES.starter;
    const gold = Math.round((S.reward.goldKills ?? 0) * Math.max(0, d.goldUnit));
    if (gold > 0) d.inventory.addGold(gold);
    const diamonds = d.econ.addDiamonds(S.reward.diamonds ?? 0);
    const items: Item[] = [];
    for (let i = 0; i < S.items; i++) {
      const it = d.loot.rollRarity(Math.max(1, d.stage), S.itemRarity);
      items.push(it);
      d.inventory.receive(it);
    }
    const granted = { gold, stones: 0, diamonds };
    this.changed();
    this.emit('reward:claim', { source: 'shop', id: 'starter', ...granted });
    return { ok: true, granted, items };
  }

  // ---- Reklam ödülü (mock) ----

  adStatus(now: number): AdStatus {
    const today = dayOf(now);
    const limit = SHOP_RULES.ads.dailyLimit;
    if (this.adsDate >= 0 && today < this.adsDate) return { today, left: 0, used: this.adsUsed, rollback: true };
    const used = today === this.adsDate ? this.adsUsed : 0;
    return { today, left: Math.max(0, limit - used), used, rollback: false };
  }

  /**
   * Reklam izlendi (sağlayıcı başarılı döndü) → hakkı tüket. `diamonds` türünde elmas verilir; `offlineDouble`
   * türünde çağıran çevrimdışı ödülü bir kez daha uygular. Sınır doluysa / geri saatte red.
   */
  useAd(kind: AdRewardId, now: number, econ: Economy): GrantResult {
    const st = this.adStatus(now);
    if (st.rollback) return { ok: false, reason: 'rollback' };
    if (st.left <= 0) return { ok: false, reason: 'limit' };
    this.adsDate = st.today;
    this.adsUsed = st.used + 1;
    const diamonds = kind === 'diamonds' ? econ.addDiamonds(SHOP_RULES.ads.diamonds) : 0;
    const granted = { gold: 0, stones: 0, diamonds };
    this.changed();
    if (kind === 'diamonds') this.emit('reward:claim', { source: 'ad', id: kind, ...granted });
    return { ok: true, granted, items: [] };
  }

  /** Rozet: üyelik günlük elması alınabilir mi. */
  pendingCount(now: number): number {
    return this.memberStatus(now).claimable ? 1 : 0;
  }
}
