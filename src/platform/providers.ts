/**
 * Mağaza sağlayıcı seçim noktası (Görev 19 → Görev 20).
 * - Tarayıcı (Pages / dev): mock (UI "TEST MODU").
 * - Yerel (Android): Play Billing + AdMob (test kimlikleri) eklentileri. Yüklenemez/başlatılamazsa
 *   **kullanılamaz** (mock'a düşülmez; UI düğmeleri devre dışı, test etiketi yok).
 */
import { MockAdProvider, MockPurchaseProvider, type AdProvider, type ProviderStatus, type PurchaseProvider } from './purchases';
import { NativeAdProvider, NativePurchaseProvider, loadAdsPlugin, loadBillingPlugin, type AdsPlugin, type BillingPlugin } from './nativeStore';
import type { PlatformId } from './native';

export interface StoreProviders {
  purchases: PurchaseProvider;
  ads: AdProvider;
  /** Her iki sağlayıcıyı başlat (yerelde eklenti yükleme + UMP onayı). Hata fırlatmaz. */
  init(): Promise<{ purchases: ProviderStatus; ads: ProviderStatus }>;
}

export interface ProviderLoaders {
  billing: () => Promise<BillingPlugin>;
  ads: () => Promise<AdsPlugin>;
}

const REAL_LOADERS: ProviderLoaders = { billing: loadBillingPlugin, ads: loadAdsPlugin };

export function createProviders(platform: PlatformId, loaders: ProviderLoaders = REAL_LOADERS): StoreProviders {
  const native = platform === 'android';
  const purchases: PurchaseProvider = native ? new NativePurchaseProvider(loaders.billing) : new MockPurchaseProvider();
  const ads: AdProvider = native ? new NativeAdProvider(loaders.ads) : new MockAdProvider();
  return {
    purchases,
    ads,
    init: async () => {
      const [p, a] = await Promise.all([purchases.init(), ads.init()]);
      return { purchases: p, ads: a };
    },
  };
}
