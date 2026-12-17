/**
 * Yerel mağaza sağlayıcıları (Görev 20, TD-11): Google Play Billing (`@capgo/native-purchases`) ve ödüllü reklam
 * (`@capacitor-community/admob`, yalnız TEST kimlikleri). Eklentiler `load*` ile dinamik yüklenir (tarayıcı
 * paketinde hiç çalışmaz) ve küçük arayüzlerle görülür → testlerde sahte eklenti takılır.
 *
 * Kurallar: eklenti yüklenemez/başlatılamazsa durum `unavailable` (mock'a düşülmez). Satın alma kendiliğinden
 * onaylanmaz (`autoAcknowledgePurchases: false`): hak teslimi + kayıt SONRA `finish` → `acknowledgePurchase`.
 */
import { ADMOB_CONFIG, STORE_PRODUCTS, STORE_RULES, REAL_PRODUCT_IDS, type AdRewardId, type RealProductId } from '../data/shop';
import {
  realWait,
  withTimeout,
  type AdProvider,
  type AdResult,
  type ProviderStatus,
  type PurchaseProvider,
  type PurchaseResult,
  type StoreMembership,
  type StorePurchase,
  type Wait,
} from './purchases';

// ---- Play Billing ----

/** Eklentinin kullandığımız alt kümesi (`@capgo/native-purchases` `NativePurchasesPlugin`). */
export interface BillingTx {
  transactionId: string;
  productIdentifier: string;
  orderId?: string;
  purchaseToken?: string;
  purchaseState?: string;
  isAcknowledged?: boolean;
  isActive?: boolean;
  expirationDate?: string;
}
export interface BillingPlugin {
  isBillingSupported(): Promise<{ isBillingSupported: boolean }>;
  purchaseProduct(o: { productIdentifier: string; productType?: 'inapp' | 'subs'; isConsumable?: boolean; autoAcknowledgePurchases?: boolean }): Promise<BillingTx>;
  getPurchases(o?: { productType?: 'inapp' | 'subs' }): Promise<{ purchases: BillingTx[] }>;
  acknowledgePurchase(o: { purchaseToken: string }): Promise<void>;
}

const productOf = (storeId: string): RealProductId | null => REAL_PRODUCT_IDS.find((id) => STORE_PRODUCTS[id].storeId === storeId) ?? null;

/** Play işlemi → `StorePurchase` (bilinmeyen ürün → null). Android: `purchaseState` "1" = ödendi, "0" = bekliyor. */
export function toStorePurchase(tx: BillingTx): StorePurchase | null {
  const productId = productOf(tx.productIdentifier);
  if (!productId) return null;
  const orderKey = tx.orderId || tx.purchaseToken || tx.transactionId;
  if (!orderKey) return null;
  const state = tx.purchaseState === undefined || tx.purchaseState === '1' ? 'purchased' : 'pending';
  return { productId, orderKey, state, acknowledged: tx.isAcknowledged === true, token: tx.purchaseToken ?? tx.transactionId };
}

/** Eklenti hata kodu → sonuç. */
function failOf(e: unknown): 'cancelled' | 'pending' | 'failed' {
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '';
  if (code === 'USER_CANCELED' || /cancel/i.test(String((e as { message?: unknown })?.message ?? ''))) return 'cancelled';
  if (code === 'PURCHASE_PENDING') return 'pending';
  return 'failed';
}

export class NativePurchaseProvider implements PurchaseProvider {
  readonly testMode = false;
  status: ProviderStatus = 'loading';
  private plugin: BillingPlugin | null = null;
  private initP: Promise<ProviderStatus> | null = null;
  private readonly load: () => Promise<BillingPlugin>;
  private readonly wait: Wait;

  constructor(load: () => Promise<BillingPlugin>, wait: Wait = realWait) {
    this.load = load;
    this.wait = wait;
  }

  init(): Promise<ProviderStatus> {
    this.initP ??= withTimeout(this.doInit(), STORE_RULES.initTimeoutMs, 'unavailable' as ProviderStatus, this.wait).then((s) => {
      this.status = s;
      if (s !== 'ready') this.plugin = null;
      return s;
    });
    return this.initP;
  }

  private async doInit(): Promise<ProviderStatus> {
    try {
      const p = await this.load();
      const r = await p.isBillingSupported();
      if (!r.isBillingSupported) return 'unavailable';
      this.plugin = p;
      return 'ready';
    } catch {
      return 'unavailable';
    }
  }

  async purchase(productId: RealProductId): Promise<PurchaseResult> {
    const p = this.plugin;
    if (this.status !== 'ready' || !p) return { ok: false, reason: 'unavailable' };
    const def = STORE_PRODUCTS[productId];
    try {
      const tx = await p.purchaseProduct({ productIdentifier: def.storeId, productType: def.type, isConsumable: false, autoAcknowledgePurchases: false });
      const sp = toStorePurchase(tx);
      if (!sp || sp.productId !== productId) return { ok: false, reason: 'failed' };
      if (sp.state === 'pending') return { ok: false, reason: 'pending' };
      return { ok: true, productId, receipt: sp.orderKey, purchase: sp };
    } catch (e) {
      return { ok: false, reason: failOf(e) };
    }
  }

  async restore(): Promise<StorePurchase[] | null> {
    const p = this.plugin;
    if (this.status !== 'ready' || !p) return null;
    try {
      const out: StorePurchase[] = [];
      for (const type of ['inapp', 'subs'] as const) {
        const r = await p.getPurchases({ productType: type });
        for (const tx of r.purchases) {
          const sp = toStorePurchase(tx);
          if (sp && STORE_PRODUCTS[sp.productId].type === type) out.push(sp);
        }
      }
      return out;
    } catch {
      return null;
    }
  }

  async finish(sp: StorePurchase): Promise<boolean> {
    const p = this.plugin;
    if (!p || !sp.token) return false;
    if (sp.acknowledged) return true;
    try {
      await p.acknowledgePurchase({ purchaseToken: sp.token });
      return true;
    } catch {
      return false;
    }
  }

  /** Play istemcisi bitiş vermez: etkin abonelik listede (ödendi) varsa etkin; okunamazsa null. */
  async membership(): Promise<StoreMembership | null> {
    const p = this.plugin;
    if (this.status !== 'ready' || !p) return null;
    try {
      const r = await p.getPurchases({ productType: 'subs' });
      const storeId = STORE_PRODUCTS.membership.storeId;
      const tx = r.purchases.find((t) => t.productIdentifier === storeId && (t.purchaseState === undefined || t.purchaseState === '1') && t.isActive !== false);
      if (!tx) return { active: false };
      const exp = tx.expirationDate ? Date.parse(tx.expirationDate) : NaN;
      return Number.isFinite(exp) ? { active: true, expiresAt: exp } : { active: true };
    } catch {
      return null;
    }
  }
}

// ---- AdMob (ödüllü) ----

export type AdEventName = 'loaded' | 'failedToLoad' | 'rewarded' | 'dismissed' | 'failedToShow';
/** AdMob eklentisinin kullandığımız alt kümesi (olay adları `RewardAdPluginEvents` değerleriyle eşlenir). */
export interface AdsPlugin {
  initialize(o: { initializeForTesting?: boolean }): Promise<void>;
  requestConsentInfo(): Promise<{ status: string; isConsentFormAvailable?: boolean; canRequestAds: boolean; privacyOptionsRequirementStatus: string }>;
  showConsentForm(): Promise<{ status: string; canRequestAds: boolean }>;
  showPrivacyOptionsForm(): Promise<void>;
  prepareRewardVideoAd(o: { adId: string; isTesting?: boolean }): Promise<unknown>;
  showRewardVideoAd(): Promise<unknown>;
  on(ev: AdEventName, fn: () => void): Promise<{ remove(): Promise<void> }>;
}

export class NativeAdProvider implements AdProvider {
  readonly testMode = false;
  status: ProviderStatus = 'loading';
  privacyOptionsRequired = false;
  private plugin: AdsPlugin | null = null;
  private initP: Promise<ProviderStatus> | null = null;
  private readonly load: () => Promise<AdsPlugin>;
  private readonly wait: Wait;

  constructor(load: () => Promise<AdsPlugin>, wait: Wait = realWait) {
    this.load = load;
    this.wait = wait;
  }

  init(): Promise<ProviderStatus> {
    this.initP ??= withTimeout(this.doInit(), STORE_RULES.initTimeoutMs, 'unavailable' as ProviderStatus, this.wait).then((s) => {
      this.status = s;
      if (s !== 'ready') this.plugin = null;
      return s;
    });
    return this.initP;
  }

  /** UMP: onay bilgisi iste → gerekiyorsa formu göster → `canRequestAds` false ise reklam yok (kullanılamaz). */
  private async doInit(): Promise<ProviderStatus> {
    try {
      const p = await this.load();
      let info = await p.requestConsentInfo();
      if (!info.canRequestAds && info.status === 'REQUIRED' && info.isConsentFormAvailable) {
        const f = await p.showConsentForm();
        info = { ...info, status: f.status, canRequestAds: f.canRequestAds };
      }
      this.privacyOptionsRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
      if (!info.canRequestAds) return 'unavailable';
      await p.initialize({ initializeForTesting: ADMOB_CONFIG.isTesting });
      this.plugin = p;
      return 'ready';
    } catch {
      return 'unavailable';
    }
  }

  async showPrivacyOptions(): Promise<void> {
    try {
      await (this.plugin ?? (await this.load())).showPrivacyOptionsForm();
    } catch {
      /* form yok / gerekli değil */
    }
  }

  /**
   * Yükle (zaman aşımı → `timeout`, hata → `unavailable`) → göster → `dismissed` gelince: ödül olayı geldiyse ok,
   * gelmediyse `skipped`. Gösterim hatası → `failed`; gösterim zaman aşımı (ödülsüz) → `timeout`.
   */
  async show(placement: AdRewardId): Promise<AdResult> {
    const p = this.plugin;
    if (this.status !== 'ready' || !p) return { ok: false, reason: 'unavailable' };
    const loaded = await withTimeout(
      p.prepareRewardVideoAd({ adId: ADMOB_CONFIG.rewardedUnitId, isTesting: ADMOB_CONFIG.isTesting }).then(
        () => 'ok' as const,
        () => 'error' as const,
      ),
      STORE_RULES.adLoadTimeoutMs,
      'timeout' as const,
      this.wait,
    );
    if (loaded === 'timeout') return { ok: false, reason: 'timeout' };
    if (loaded === 'error') return { ok: false, reason: 'unavailable' };

    let rewarded = false;
    let finish: (r: 'dismissed' | 'failed') => void = () => {};
    const done = new Promise<'dismissed' | 'failed'>((res) => (finish = res));
    const subs = await Promise.all([
      p.on('rewarded', () => (rewarded = true)),
      p.on('dismissed', () => finish('dismissed')),
      p.on('failedToShow', () => finish('failed')),
    ]);
    try {
      p.showRewardVideoAd().catch(() => finish('failed'));
      const end = await withTimeout(done, STORE_RULES.adShowTimeoutMs, 'timeout' as const, this.wait);
      if (rewarded) return { ok: true, placement };
      return { ok: false, reason: end === 'dismissed' ? 'skipped' : end };
    } finally {
      for (const s of subs) void s.remove().catch(() => {});
    }
  }
}

// ---- Gerçek eklenti yükleyicileri (yalnız yerelde çağrılır) ----

export async function loadBillingPlugin(): Promise<BillingPlugin> {
  const m = await import('@capgo/native-purchases');
  const P = m.NativePurchases;
  return {
    isBillingSupported: () => P.isBillingSupported(),
    purchaseProduct: (o) => P.purchaseProduct({ ...o, productType: o.productType === 'subs' ? m.PURCHASE_TYPE.SUBS : m.PURCHASE_TYPE.INAPP }),
    getPurchases: (o) => P.getPurchases({ productType: o?.productType === 'subs' ? m.PURCHASE_TYPE.SUBS : m.PURCHASE_TYPE.INAPP }),
    acknowledgePurchase: (o) => P.acknowledgePurchase(o),
  };
}

export async function loadAdsPlugin(): Promise<AdsPlugin> {
  const m = await import('@capacitor-community/admob');
  const A = m.AdMob;
  const E = m.RewardAdPluginEvents;
  const names: Record<AdEventName, string> = {
    loaded: E.Loaded,
    failedToLoad: E.FailedToLoad,
    rewarded: E.Rewarded,
    dismissed: E.Dismissed,
    failedToShow: E.FailedToShow,
  };
  return {
    initialize: (o) => A.initialize(o),
    requestConsentInfo: () => A.requestConsentInfo() as unknown as ReturnType<AdsPlugin['requestConsentInfo']>,
    showConsentForm: () => A.showConsentForm() as unknown as ReturnType<AdsPlugin['showConsentForm']>,
    showPrivacyOptionsForm: () => A.showPrivacyOptionsForm(),
    prepareRewardVideoAd: (o) => A.prepareRewardVideoAd(o),
    showRewardVideoAd: () => A.showRewardVideoAd(),
    on: (ev, fn) => (A.addListener as (e: string, f: () => void) => Promise<{ remove(): Promise<void> }>)(names[ev], fn),
  };
}
