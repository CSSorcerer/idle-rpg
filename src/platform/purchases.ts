/**
 * Satın alma + reklam sağlayıcı arayüzleri (Görev 18). Oyun kodu yalnızca bu arayüzleri görür; Görev 20'de gerçek
 * IAP / reklam eklentisi (Capacitor) aynı arayüzle takılır. Mock'lar: ağ yok, tahsil yok, her zaman başarılı,
 * gecikmeli; `testMode = true` UI'da açıkça "TEST MODU" olarak gösterilir.
 */
import { SHOP_RULES, type AdRewardId, type RealProductId } from '../data/shop';

export type PurchaseResult = { ok: true; productId: RealProductId; receipt: string } | { ok: false; reason: 'cancelled' | 'failed' };
export type AdResult = { ok: true; placement: AdRewardId } | { ok: false; reason: 'unavailable' | 'skipped' };

export interface PurchaseProvider {
  /** Test/mock modu (gerçek ödeme yok) — UI'da görünür etiket. */
  readonly testMode: boolean;
  /** Ürünü satın al (ödeme akışı). Başarılıysa hak teslimini çağıran yapar. */
  purchase(productId: RealProductId): Promise<PurchaseResult>;
}

export interface AdProvider {
  readonly testMode: boolean;
  /** Ödüllü reklam göster; sonuna kadar izlenirse ok. */
  show(placement: AdRewardId): Promise<AdResult>;
}

/** Bekleme (test için enjekte edilebilir). */
export type Wait = (ms: number) => Promise<void>;
const realWait: Wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Mock satın alma: her zaman başarılı, `delayMs` sonra. Makbuz sahte (`mock-<ürün>-<sıra>`). */
export class MockPurchaseProvider implements PurchaseProvider {
  readonly testMode = true;
  private n = 0;
  private readonly wait: Wait;
  private readonly delayMs: number;
  constructor(wait: Wait = realWait, delayMs: number = SHOP_RULES.mockDelayMs.purchase) {
    this.wait = wait;
    this.delayMs = delayMs;
  }

  async purchase(productId: RealProductId): Promise<PurchaseResult> {
    await this.wait(this.delayMs);
    return { ok: true, productId, receipt: `mock-${productId}-${++this.n}` };
  }
}

/** Mock reklam: her zaman "izlendi", `delayMs` sonra. */
export class MockAdProvider implements AdProvider {
  readonly testMode = true;
  private readonly wait: Wait;
  private readonly delayMs: number;
  constructor(wait: Wait = realWait, delayMs: number = SHOP_RULES.mockDelayMs.ad) {
    this.wait = wait;
    this.delayMs = delayMs;
  }

  async show(placement: AdRewardId): Promise<AdResult> {
    await this.wait(this.delayMs);
    return { ok: true, placement };
  }
}
