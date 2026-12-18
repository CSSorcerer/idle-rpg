/** Kalite seviyeleri (TD-10). Otomatik seçim: `render/autoQuality`. */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  /** dpr'ye uygulanacak üst sınır; high için min(dpr, 2). */
  pixelRatio: (devicePixelRatio: number) => number;
  /** 0 = gerçek gölge kapalı (low: blob gölge). */
  shadowMapSize: 0 | 1024 | 2048;
  bloom: boolean;
  /** Parçacık bütçesi çarpanı (0..1). Atmosfer parçacıkları da bununla ölçeklenir. */
  particleBudget: number;
  /**
   * Görsel kalite aşama 1: post-fx derecelendirme geçişi (ACES + lift/gamma/gain + doygunluk + vinyet + grain).
   * low'da yok (ek render hedefi yok; vinyet CSS katmanı, pozlama/ışık renkleri yine bölgeye göre).
   */
  grade: boolean;
  /** Ateş kaynaklarına verilen gölgesiz nokta ışığı sayısı (low 0 → yalnız zemin ışık havuzu çıkartmaları). */
  pointLights: number;
  /** Pus katmanı (yatay şeffaf düzlem) sayısı — dolum maliyeti; low 0. */
  mistLayers: number;
  /**
   * Zemin/duvar ORM haritaları (aoMap + roughnessMap: çatlak AO'su, ıslak parlak lekeler). low'da kapalı — iki ek
   * doku örneği tam ekran zeminde en büyük low maliyetiydi (SwiftShader ölçümü); AO renk dokusuna kısmen işli kalır.
   */
  surfaceMaps: boolean;
  /**
   * Görsel kalite aşama 2: boss kor derisinde ikinci çatlak oktavı + türev tabanlı kabartı normali (dokusuz ince
   * yüzey detayı). low'da kapalı (tek oktav kor çatlağı kalır).
   */
  characterDetail: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: { pixelRatio: () => 1, shadowMapSize: 0, bloom: false, particleBudget: 0.4, grade: false, pointLights: 0, mistLayers: 0, surfaceMaps: false, characterDetail: false },
  medium: { pixelRatio: (dpr) => Math.min(dpr, 1.25), shadowMapSize: 1024, bloom: false, particleBudget: 0.7, grade: true, pointLights: 2, mistLayers: 1, surfaceMaps: true, characterDetail: true },
  high: { pixelRatio: (dpr) => Math.min(dpr, 2), shadowMapSize: 2048, bloom: true, particleBudget: 1, grade: true, pointLights: 4, mistLayers: 2, surfaceMaps: true, characterDetail: true },
};

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

/** Sahnede tutulan en çok ateş ışığı (sayı sabit kalsın diye ölü ışıklar şiddet 0 ile bekler → shader yeniden derlenmez). */
export const MAX_POINT_LIGHTS = Math.max(...QUALITY_LEVELS.map((q) => QUALITY_PRESETS[q].pointLights));

export function isQualityLevel(v: unknown): v is QualityLevel {
  return v === 'low' || v === 'medium' || v === 'high';
}
