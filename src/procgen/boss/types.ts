import type { Proportions } from '../humanoid/skeleton';

/**
 * Büyük boss tanımı (Görev 13 → Görsel kalite aşama 2 yeniden yapım). Humanoid 19 kemikli iskeleti iri
 * oranlarla kullanır (boss klipleriyle uyum); gövde artık humanoid parçalarından değil, boss'a özgü heykel
 * kütlelerinden (`procgen/boss/parts.ts`) kurulur. Ölçüler metre (ölçek 1), renkler sRGB hex.
 */
export interface BossDef {
  id: string;
  /** Segment çarpanı (üçgen bütçesi 15–30k). */
  detail: number;
  proportions: Proportions;
  palette: {
    /** Kömürleşmiş deri (oyuklar). */
    skin: number;
    /** Kabarık yüzeylerdeki kül/ağarmış deri. */
    ash: number;
    /** Kemik çıkıntıları, dişler, pençeler. */
    bone: number;
    /** Boynuz kökü (koyu keratin); uçlara doğru `bone`a döner. */
    horn: number;
    /** Demir (kemer, satır, halka). */
    iron: number;
    /** Yırtık peştamal / deri. */
    cloth: number;
    /** Kor (emissive). */
    rune: number;
  };
  /** Gövde heykeli: kambur tümsek (m), göğüs kütlesi çarpanı, deri kıvrım genliği (m) + frekansı (1/m). */
  body: { hunch: number; mass: number; fold: number; foldScale: number };
  /** Ana boynuzlar (şakaktan dışa → yukarı kıvrılır) + taç dikenleri (başı saran halka). */
  horns: { length: number; radius: number; spread: number; crownSpikes: number; crownHeight: number };
  /** Sırt boyunca kemik diken sırası (boyundan bele) + omuz dikenleri. */
  ridges: { count: number; height: number; shoulderSpikes: number };
  /** Göğüste kor yarığı: boy (m), genişlik (m), üstünden geçen kaburga kemiği sayısı. */
  fissure: { length: number; width: number; ribs: number };
  /** Pençe boyu (el), ayak pençesi boyu. */
  claws: { hand: number; foot: number };
  /** Sağ elde dev satır: bıçak boyu / genişliği (m), sırt dişi sayısı. */
  cleaver: { length: number; width: number; teeth: number };
  /**
   * Shader yüzey detayı (`bossMaterials.ts`): çatlak frekansı (1/m, bağlama pozu uzayı), çatlak kalınlığı,
   * kabartı gücü (medium/high), kor yoğunluğu (emissiveIntensity tabanı; faz parlaması bunu çarpar).
   */
  surface: { crackScale: number; crackWidth: number; bump: number; bumpScale: number; ember: number };
}
