/**
 * Platform + performans kuralları (Görev 19, TD-10/TD-11). Saf veri.
 */
import type { QualityLevel } from '../render/QualitySettings';

/** Otomatik kalite seçimi (TD-10): ilk açılışta kısa FPS ölçümü. */
export const AUTO_QUALITY = {
  /** İlk ölçüm seviyesi (orta segment hedefi). */
  start: 'medium' as QualityLevel,
  /** Her ölçümün başında atılan ısınma süresi (ms; shader derleme / ilk kareler). */
  warmupMs: 1200,
  /** Ölçüm penceresi (ms). */
  sampleMs: 3000,
  /** Bu süreden uzun kareler (sekme gizli, senkron ortam üretimi) örnekten atılır (ms). */
  maxFrameMs: 250,
  /** Geçerli ölçüm için en az kare. */
  minSamples: 20,
  /** Yukarı çıkma eşiği (FPS, medyan). */
  upFps: 55,
  /** Aşağı inme eşiği (FPS, medyan). up/down arası boşluk = histerezis (salınım yok). */
  downFps: 40,
} as const;

/** Kare hızı sınırı seçenekleri (Ayarlar). 60 = sınırsız (ekran yenileme hızı). */
export const FPS_CAPS = [30, 60] as const;
export type FpsCap = (typeof FPS_CAPS)[number];

export const PLATFORM_RULES = {
  /** Kare sınırı toleransı (ms): rAF titreşimi yüzünden 30 FPS'te kare atlamamak için. */
  frameCapSlackMs: 4,
} as const;

export const PLATFORM_TEXT = {
  qualityAuto: 'Otomatik',
  qualityAutoNote: (level: string) => `Otomatik: ${level}`,
  measuring: 'ölçülüyor…',
  fpsCap: 'Kare hızı sınırı',
  fpsCapOpt: (n: number) => (n === 30 ? '30 FPS' : 'Sınırsız'),
  exitTitle: 'Oyundan çık?',
  exitSub: 'İlerlemen kaydedilir; kahramanın sen yokken de savaşır.',
  exit: 'Çık',
  stay: 'Kal',
} as const;
