/**
 * Savaş sunumu ayarları (Görev 5): render katmanının zamanlamaları, sarsıntı şiddetleri ve hasar sayıları.
 * Sim değerleri değil — yalnızca görünüm. Süreler saniye, mesafeler metre, renkler sRGB hex.
 */

export const COMBAT_VIEW = {
  /** Düşman türü başına en çok farklı seed (görünüm önbelleği sınırlı kalsın, PROJECT_STATE bilinen sorun). */
  seedsPerType: 3,
  /** Spawn: yerden yükselme. */
  spawnDuration: 0.45,
  spawnDepth: 1.1,
  /** Ölümden sonra cesedin solmaya başlaması (Death klibi ~1.6–1.7 sn; sonraki dalga 1.5 sn sonra gelir). */
  corpseFadeStart: 1.15,
  /** Solup kaybolma (ölüm sonrası ve despawn) süresi ve bu sürede zemine batma. */
  fadeDuration: 0.5,
  fadeSink: 0.35,
  /** Boss görünüm ölçeği. */
  bossScale: 1.35,
  /** Kahramanın hedefe dönme hızı (1/sn, üstel). */
  heroTurnRate: 10,
  /** Hasar sayısının çıktığı yükseklik (ölçek 1'de). */
  numberHeight: { humanoid: 2.0, quadruped: 1.25 },
  /** Kamera sarsıntısı (trauma). 0 = yok. */
  shake: { hit: 0.1, crit: 0.38, kill: 0.22, heroHit: 0, heroCrit: 0.16, heroDeath: 0.7 },
  /** Kahraman yeniden doğuşunda crossfade. */
  reviveFade: 0.35,
} as const;

export const DAMAGE_NUMBERS = {
  /** Aynı anda en çok sayı (dolunca en eskisi geri dönüştürülür). */
  capacity: 24,
  /** Sayı başına en çok karakter ("999.9K" = 6). */
  maxGlyphs: 7,
  life: 0.9,
  critLife: 1.15,
  /** Ömür boyunca yükselme (m, ease-out). */
  rise: 0.75,
  /** Karakter yüksekliği (m). */
  size: 0.3,
  critSize: 0.48,
  /** Başlangıç "pop" büyümesi: popTime boyunca (1+pop)'tan 1'e. */
  popTime: 0.14,
  pop: 0.7,
  /** Ömrün bu oranından sonra solar. */
  fadeFrom: 0.6,
  /** Yatay rastgele kayma (±m). */
  jitter: 0.28,
  colors: { normal: 0xffffff, crit: 0xffcc33, hero: 0xff5a48, outline: 0x160b06 },
  atlas: {
    /** Hücre boyutu (px) ve sütun sayısı; karakter yüksekliği hücrede `glyphPx`. */
    cellW: 32,
    cellH: 48,
    cols: 4,
    glyphPx: 30,
    /** Çizgi ve dış hat yarıçapı (karakter yüksekliği oranı). */
    stroke: 0.085,
    outline: 0.16,
  },
} as const;
