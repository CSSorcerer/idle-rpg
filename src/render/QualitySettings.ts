/** Kalite seviyeleri (TD-10). Otomatik seçim sonraki görevlerde. */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  /** dpr'ye uygulanacak üst sınır; high için min(dpr, 2). */
  pixelRatio: (devicePixelRatio: number) => number;
  /** 0 = gerçek gölge kapalı (low: blob gölge, ileride). */
  shadowMapSize: 0 | 1024 | 2048;
  bloom: boolean;
  /** Parçacık bütçesi çarpanı (0..1). */
  particleBudget: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: { pixelRatio: () => 1, shadowMapSize: 0, bloom: false, particleBudget: 0.4 },
  medium: { pixelRatio: (dpr) => Math.min(dpr, 1.25), shadowMapSize: 1024, bloom: false, particleBudget: 0.7 },
  high: { pixelRatio: (dpr) => Math.min(dpr, 2), shadowMapSize: 2048, bloom: true, particleBudget: 1 },
};

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

export function isQualityLevel(v: unknown): v is QualityLevel {
  return v === 'low' || v === 'medium' || v === 'high';
}
