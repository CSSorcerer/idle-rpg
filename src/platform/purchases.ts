/**
 * Satın alma + reklam sağlayıcı arayüzleri (Görev 18, Görev 20'de genişletildi). Oyun kodu yalnızca bu arayüzleri
 * görür. Uygulamalar:
 * - `MockPurchaseProvider` / `MockAdProvider` (tarayıcı / Pages): ağ yok, tahsil yok, her zaman başarılı,
 *   gecikmeli; `testMode = true` → UI "TEST MODU".
 * - `platform/nativeStore.ts` (Android APK): Google Play Billing + AdMob (test kimlikleri) eklentileri.
 * - `Unavailable*` : yerelde eklenti yüklenemez/başlatılamazsa — mock'a DÜŞÜLMEZ; UI düğmeyi devre dışı bırakır.
 */
import { SHOP_RULES, type AdRewardId, type RealProductId } from '../data/shop';

/** Sağlayıcı durumu: `loading` (başlatılıyor), `ready`, `unavailable` (eklenti yok / mağaza yok / onay yok). */
export type ProviderStatus = 'loading' | 'ready' | 'unavailable';

/** Mağazadaki bir satın alma (yeni, bekleyen veya restore ile gelen). */
export interface StorePurchase {
  productId: RealProductId;
  /** Tekrar teslim koruması anahtarı (Play: orderId → purchaseToken → transactionId). */
  orderKey: string;
  /** `pending`: ödeme bekliyor (ör. nakit) — hak teslim edilmez; tamamlanınca restore ile gelir. */
  state: 'purchased' | 'pending';
  /** Mağazaya onaylandı mı (Play: 3 gün içinde onaylanmazsa iade edilir). */
  acknowledged: boolean;
  /** Onay için mağaza belirteci (Play purchaseToken). */
  token?: string;
}

export type PurchaseFail = 'cancelled' | 'failed' | 'pending' | 'unavailable';
export type PurchaseResult =
  | { ok: true; productId: RealProductId; receipt: string; purchase: StorePurchase }
  | { ok: false; reason: PurchaseFail };

export type AdFail = 'unavailable' | 'skipped' | 'timeout' | 'failed';
export type AdResult = { ok: true; placement: AdRewardId } | { ok: false; reason: AdFail };

/** Mağazanın bildirdiği abonelik durumu (`expiresAt` yalnız mağaza veriyorsa). */
export interface StoreMembership {
  active: boolean;
  expiresAt?: number;
}

export interface PurchaseProvider {
  /** Test/mock modu (gerçek ödeme yok) — UI'da görünür etiket. Yalnız mock'ta true. */
  readonly testMode: boolean;
  readonly status: ProviderStatus;
  /** Eklentiyi yükle/başlat (idempotent). Hata fırlatmaz → `unavailable`. */
  init(): Promise<ProviderStatus>;
  /** Ürünü satın al (ödeme akışı). Başarılıysa hak teslimini çağıran yapar, ARDINDAN `finish`. */
  purchase(productId: RealProductId): Promise<PurchaseResult>;
  /** Mağazadaki sahip olunan + bekleyen satın almalar (açılışta / dönüşte). Okunamazsa `null`. */
  restore(): Promise<StorePurchase[] | null>;
  /** Hak tesliminden sonra onay (acknowledge; tüketilmez). Başarısızsa false → sonraki restore'da yeniden. */
  finish(p: StorePurchase): Promise<boolean>;
  /** Abonelik durumu mağazadan okunabiliyorsa; değilse `null` (yerel süre geçerli). */
  membership(): Promise<StoreMembership | null>;
}

export interface AdProvider {
  readonly testMode: boolean;
  readonly status: ProviderStatus;
  init(): Promise<ProviderStatus>;
  /** Ödüllü reklam göster; sonuna kadar izlenip ödül olayı gelirse ok. */
  show(placement: AdRewardId): Promise<AdResult>;
  /** Reklam gizlilik seçenekleri (UMP) formu gerekli mi / göster (yalnız yerel). */
  readonly privacyOptionsRequired?: boolean;
  showPrivacyOptions?(): Promise<void>;
}

/** Bekleme (test için enjekte edilebilir). */
export type Wait = (ms: number) => Promise<void>;
export const realWait: Wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** `p` `ms` içinde bitmezse `onTimeout` değeri (p'nin sonucu yok sayılır, reddi yutulur). */
export function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: T, wait: Wait = realWait): Promise<T> {
  p.catch(() => {});
  return Promise.race([p, wait(ms).then(() => onTimeout)]);
}

/** Mock satın alma: her zaman başarılı, `delayMs` sonra. Makbuz sahte (`mock-<ürün>-<sıra>`). */
export class MockPurchaseProvider implements PurchaseProvider {
  readonly testMode = true;
  readonly status: ProviderStatus = 'ready';
  private n = 0;
  private readonly wait: Wait;
  private readonly delayMs: number;
  constructor(wait: Wait = realWait, delayMs: number = SHOP_RULES.mockDelayMs.purchase) {
    this.wait = wait;
    this.delayMs = delayMs;
  }

  async init(): Promise<ProviderStatus> {
    return 'ready';
  }

  async purchase(productId: RealProductId): Promise<PurchaseResult> {
    await this.wait(this.delayMs);
    const receipt = `mock-${productId}-${++this.n}`;
    return { ok: true, productId, receipt, purchase: { productId, orderKey: receipt, state: 'purchased', acknowledged: true } };
  }

  /** Mock mağazası kalıcı değil: restore boş liste (yerel kayıt esas). */
  async restore(): Promise<StorePurchase[]> {
    return [];
  }

  async finish(): Promise<boolean> {
    return true;
  }

  /** Mock: mağaza durumu yok → yerel süre. */
  async membership(): Promise<null> {
    return null;
  }
}

/** Mock reklam: her zaman "izlendi", `delayMs` sonra. */
export class MockAdProvider implements AdProvider {
  readonly testMode = true;
  readonly status: ProviderStatus = 'ready';
  private readonly wait: Wait;
  private readonly delayMs: number;
  constructor(wait: Wait = realWait, delayMs: number = SHOP_RULES.mockDelayMs.ad) {
    this.wait = wait;
    this.delayMs = delayMs;
  }

  async init(): Promise<ProviderStatus> {
    return 'ready';
  }

  async show(placement: AdRewardId): Promise<AdResult> {
    await this.wait(this.delayMs);
    return { ok: true, placement };
  }
}

/** Yerelde eklenti yok/başlatılamadı: her istek `unavailable`, test etiketi yok. */
export class UnavailablePurchaseProvider implements PurchaseProvider {
  readonly testMode = false;
  readonly status: ProviderStatus = 'unavailable';
  async init(): Promise<ProviderStatus> {
    return 'unavailable';
  }
  async purchase(): Promise<PurchaseResult> {
    return { ok: false, reason: 'unavailable' };
  }
  async restore(): Promise<null> {
    return null;
  }
  async finish(): Promise<boolean> {
    return false;
  }
  async membership(): Promise<null> {
    return null;
  }
}

export class UnavailableAdProvider implements AdProvider {
  readonly testMode = false;
  readonly status: ProviderStatus = 'unavailable';
  async init(): Promise<ProviderStatus> {
    return 'unavailable';
  }
  async show(): Promise<AdResult> {
    return { ok: false, reason: 'unavailable' };
  }
}
