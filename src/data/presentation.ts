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
  /** Kahramanın hedefe dönme hızı (1/sn, üstel). */
  heroTurnRate: 10,
  /** Hasar sayısının çıktığı yükseklik (ölçek 1'de). */
  numberHeight: { humanoid: 2.0, quadruped: 1.25, boss: 2.5 },
  /** Kamera sarsıntısı (trauma). 0 = yok. */
  shake: { hit: 0.1, crit: 0.38, kill: 0.22, heroHit: 0, heroCrit: 0.16, heroDeath: 0.7, skill: 0.3 },
  /** Yetenek efekti konumları (Görev 10): kahramanın el yüksekliği, hedefte kıvılcım yüksekliği (sayı yüksekliği oranı). */
  skillFx: { handHeight: 1.2, hitHeight: 0.55 },
  /** Kahraman yeniden doğuşunda crossfade. */
  reviveFade: 0.35,
  /**
   * Boss sunumu (Görev 13): iri boss'lar yuvasından `backOffset` m geride durur (kahramanla iç içe geçmesin), ceset solma gecikmesi (Death klibi daha uzun), faz geçişi sarsıntısı + kor
   * patlaması, faz başına rün parlaklığı artışı (emissiveIntensity × (1 + runeBoost × faz)), ağır vuruş sarsıntısı.
   */
  boss: { backOffset: 0.55, corpseFadeStart: 2.0, phaseShake: 0.75, phaseFxColor: 0xff5a1e, runeBoost: 0.7, heavyShake: 0.55 },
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
  /** Yetenek sayıları bu çarpanla biraz daha büyük (renk yeteneğin rengi, Görev 10). */
  skillScale: 1.12,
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

/** Yetenek efektleri (Görev 10): tek parçacık havuzu (Points, tek draw call). Süreler sn, mesafeler m. */
export const SKILL_VFX = {
  /** Havuz kapasitesi (doluysa en eski parçacık geri dönüştürülür). */
  capacity: 512,
  /** Ekrandaki nokta boyutu ölçeği (parçacık boyutu m × bu × ekran yüksekliği / derinlik). */
  pointScale: 1,
  /** Genel parlaklık çarpanı (toplamsal karışım, ton eşleme yok). */
  intensity: 1.6,
  /** Yarma yayı: kahramanın önünde yatay yay. */
  cleave: { count: 96, radius: 1.7, arcDeg: 150, height: 1.05, sweep: 0.12, life: 0.5, size: 0.46, speed: 2.4, glow: 1.5 },
  /** Gölge izi: kahramandan hedefe çizgi + hedefte kıvılcım. */
  shadowTrail: { count: 48, life: 0.55, size: 0.34, height: 1.1, rise: 0.6 },
  shadowBurst: { count: 14, life: 0.35, size: 0.22, speed: 3.2 },
  /** Kan: hedefte sıçrama + kahramana akan damlalar; kahramanın elinde toplanma. */
  bloodBurst: { count: 18, life: 0.5, size: 0.22, speed: 3, gravity: 7 },
  bloodFlow: { count: 26, life: 0.7, size: 0.2, spread: 0.6 },
  bloodGather: { count: 18, life: 0.45, size: 0.18, radius: 0.9 },
  /** Yetenek vuruşunda hedefte genel kıvılcım (yarma). */
  hitBurst: { count: 12, life: 0.3, size: 0.2, speed: 3.6 },
} as const;
