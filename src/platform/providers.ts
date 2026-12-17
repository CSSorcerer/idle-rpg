/**
 * Mağaza sağlayıcı seçim noktası (Görev 19). Görev 20'de yerelde gerçek IAP / reklam eklentisi burada seçilir;
 * şimdilik her platformda mock (UI "TEST MODU" gösterir).
 */
import { MockAdProvider, MockPurchaseProvider, type AdProvider, type PurchaseProvider } from './purchases';
import type { PlatformId } from './native';

export interface StoreProviders {
  purchases: PurchaseProvider;
  ads: AdProvider;
}

export function createProviders(_platform: PlatformId): StoreProviders {
  // Görev 20: platform === 'android' → Capacitor IAP / AdMob sağlayıcıları.
  return { purchases: new MockPurchaseProvider(), ads: new MockAdProvider() };
}
