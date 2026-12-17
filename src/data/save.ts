/**
 * Kayıt + çevrimdışı ödül kuralları (Görev 8, TD-05/TD-06). Saf veri.
 */
export const SAVE_RULES = {
  /** IndexedDB veritabanı / nesne deposu / anahtar adı. */
  dbName: 'dark-idle',
  storeName: 'kv',
  key: 'save',
  /** Otomatik kayıt aralığı (ms). */
  autosaveMs: 30_000,
} as const;

export const OFFLINE_RULES = {
  /** Çevrimdışı ödülün üst sınırı (ms) — 12 saat (üyelik 24 sa, ileride). */
  capMs: 12 * 3600 * 1000,
  /** Bu süreden kısa yokluklarda ödül/dönüş ekranı yok (ms). */
  minMs: 60_000,
  /** Farm aşaması seçimi: beklenen en düşük HP bu oranın altına inmeyen aşama (varyans/kritik payı). */
  survivalMargin: 0.3,
  /** Çok hedefli yeteneğin (yarma) fazladan hedeflerinin beklenen verimi (hedef her zaman yok / fazla hasar). */
  skillSplashEff: 0.5,
} as const;
