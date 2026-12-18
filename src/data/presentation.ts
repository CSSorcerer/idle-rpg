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
  /** Aşama 3: kritik normal vuruşta küçük kıvılcım rengi. */
  critSparkColor: 0xffd27a,
  /** Seviye atlama (Görev 22): kahraman çevresinde altın renkli toplanma + patlama (yükseklik × sayı yüksekliği). */
  levelUp: { color: 0xffc94a, height: 0.5 },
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
  /**
   * Yığılma (Görev 22): aynı hedefe `stackWindow` sn içinde düşen sayılar `stackStep` m arayla üst üste dizilir
   * (en çok `stackMax` kat, sonra baştan) — üst üste binme yerine okunur sütun.
   */
  stackWindow: 0.45,
  stackStep: 0.36,
  stackMax: 4,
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
  cleave: { count: 40, radius: 1.7, arcDeg: 150, height: 1.05, sweep: 0.12, life: 0.5, size: 0.46, speed: 2.4, glow: 1.5 },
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

/**
 * Görsel kalite aşama 3 — yetenek şerit efektleri (`vfx/skillRibbons`, tek dinamik mesh = tek draw call, ortak
 * enerji shader'ı `procgen/fx/energy`). Renkler doğrusal HDR: `intensity` > 1 → high'da bloom eşiğini (1.05) aşar.
 * Süreler sn, mesafeler m. `segments` = şerit dilim sayısı (low'da `lowSegments`).
 */
export const SKILL_FX = {
  /** Aynı anda en çok efekt ve dörtgen (dolunca en eski efekt geri dönüştürülür / fazla dörtgen çizilmez). */
  capacity: 24,
  quadCapacity: 384,
  /** Ortak büyü shader'ı: beyaz-mavi sıcak çekirdek rengi, çekirdek keskinliği/gücü, iz gürültüsü kayma hızı. */
  energy: { core: 0xdcecff, coreSharp: 6, coreBoost: 1.2, scroll: 3.2, streak: 7 },
  /** Varsayılan büyü rengi (beyaz-mavi). */
  magicColor: 0x6fb8ff,
  /** Yarma: kahramanın önünde eğik altın yay — baş açıyı tarar, kuyruk izler. */
  arc: {
    color: 0xffb830, intensity: 1.7, radius: 1.75, width: 0.6, height: 1.15, tilt: 0.55,
    arcDeg: 170, sweep: 0.14, life: 0.42, trail: 0.85, segments: 22, lowSegments: 14,
    /** İç katman (daha dar, daha parlak) — high/medium. */
    inner: { radiusK: 0.93, widthK: 0.3, intensityK: 0.9 },
  },
  /** Gölge Darbesi: kahramandan hedefe mor iz (kamera yüzlü şerit) + hedefte darbe halkaları. */
  trail: { intensity: 1.9, width: 0.55, height: 1.1, travel: 0.12, life: 0.4, segments: 14, lowSegments: 8, wobble: 0.12 },
  rings: {
    intensity: 1.8, count: 2, lowCount: 1, stagger: 0.09, life: 0.42, r0: 0.25, r1: 1.9, width: 0.32,
    segments: 28, lowSegments: 18, groundY: 0.06,
  },
  /** Kan Emme: hedeften kahramanın eline kavisli kırmızı akış şeritleri. */
  flow: { intensity: 1.8, strands: 3, lowStrands: 2, width: 0.16, lift: 1.1, side: 0.7, travel: 0.32, life: 0.62, length: 0.55, segments: 16, lowSegments: 10, wobble: 0.14 },
  /** Vuruş: ışık çakması (kamera yüzlü) + zemin parıltısı + kıvılcım çizgileri (sayı × `particleBudget`). */
  hit: {
    flash: { size: 1.1, life: 0.16, intensity: 2.2 },
    glow: { size: 2.6, life: 0.3, intensity: 0.6 },
    sparks: { count: 14, life: 0.32, speed: 6.5, gravity: 9, streak: 0.045, width: 0.045, intensity: 3.2 },
    sparkCapacity: 64,
    /** Kritik olmayan normal vuruşta da küçük kıvılcım (sayı oranı); 0 = yok. */
    basicCritScale: 0.5,
  },
  /**
   * Kısa ışık patlaması: aşama 1 ateş ışığı havuzunun son görünür yuvası ödünç alınır (ışık sayısı değişmez →
   * shader yeniden derlenmez). low'da `pointLights` 0 → yalnız zemin parıltısı.
   */
  light: { intensity: 14, distance: 6, life: 0.18, height: 1.2, minInterval: 0.08 },
} as const;

/** Ganimet ışık sütunu ayarı (nadirlik başına). */
export interface BeamDef {
  /** Sütun yüksekliği (m) ve yarıçapı (m). Zemin parıltısı yarıçapı = radius × `RARITY_VFX.beam.groundScale`. */
  height: number;
  radius: number;
  /** Ömür (sn). */
  life: number;
  /** Parlaklık çarpanı. */
  intensity: number;
  /** Sütun boyunca yükselen kıvılcım sayısı (kalite bütçesiyle çarpılır; 0 = yok). */
  sparks: number;
}

/** Kahraman aurası ayarı (nadirlik başına). */
export interface AuraDef {
  /** Ayak altı halka yarıçapı (m). */
  radius: number;
  /** Halka parlaklığı. */
  intensity: number;
  /** Saniyedeki yükselen parçacık sayısı (kalite bütçesiyle çarpılır). */
  rate: number;
}

/**
 * Nadirlik efektleri (Görev 14, GAME_DESIGN §3): ganimet ışık sütunu, kahraman aurası, Mythic rün shader'ı.
 * Renk `RARITY_DEFS[r].color`. null = o nadirlikte efekt yok. Süreler sn, mesafeler m.
 */
export const RARITY_VFX = {
  beam: {
    /** Aynı anda en çok sütun (dolunca en eskisi geri dönüştürülür). Tek InstancedMesh = tek draw call. */
    capacity: 8,
    /** Yükselme süresi (yükseklik 0 → tam) ve ömrün bu oranından sonra sönme. */
    rise: 0.3,
    fadeFrom: 0.6,
    groundScale: 3.2,
    /** Aşama temizliği ödülü (kaynak düşman yok): kahramanın önünde bu uzaklıkta, sütunlar arası yana kayma. */
    heroOffset: 1.6,
    spread: 0.7,
    byRarity: {
      common: null,
      uncommon: null,
      rare: { height: 2.2, radius: 0.16, life: 2.0, intensity: 0.7, sparks: 0 },
      epic: { height: 3.6, radius: 0.22, life: 2.6, intensity: 1.1, sparks: 16 },
      legendary: { height: 6.5, radius: 0.3, life: 3.2, intensity: 1.5, sparks: 30 },
      mythic: { height: 9, radius: 0.36, life: 3.8, intensity: 1.9, sparks: 44 },
    } satisfies Record<string, BeamDef | null>,
    /** Kıvılcımlar: ömür, boyut, yükselme hızı. */
    spark: { life: 1.3, size: 0.16, speed: 2.6 },
    /** Mythic düşüşünde kamera vurgusu (sarsıntı). */
    mythicShake: 0.35,
  },
  aura: {
    byRarity: {
      common: null,
      uncommon: null,
      rare: null,
      epic: null,
      legendary: { radius: 0.95, intensity: 1.0, rate: 14 },
      mythic: { radius: 1.15, intensity: 1.4, rate: 24 },
    } satisfies Record<string, AuraDef | null>,
    /** Halka dönüş hızı (rad/sn) ve nabız frekansı (Hz). */
    spin: 0.55,
    pulse: 0.8,
    /** Parçacıklar: ömür, boyut, yükselme hızı. */
    mote: { life: 1.6, size: 0.12, rise: 0.9 },
  },
  /** Kıvılcım/aura parçacık havuzu (tek Points). */
  particleCapacity: 192,
  /** Mythic rün shader'ı: kırmızı ↔ altın akış (gövde boyunca yukarı), parıltı. */
  mythic: { colorA: 0xe0342b, colorB: 0xffc24a, intensity: 3.2, flowScale: 3.5, flowSpeed: 2.2, sparkle: 2.5 },
} as const;

/** Kamera sinematik ipuçları (Görev 15). `camera:cue` olayıyla tetiklenir; `CameraRig` ofset eğrisini oynatır. */
export type CameraCueId = 'bossIntro' | 'phasePunch' | 'mythicFocus';

/**
 * Kısa kamera ofset eğrisi: zarf = yumuşak giriş (`attack`) → tutma → yumuşak çıkış (`release`), toplam `duration` sn.
 * Zarf ağırlığıyla: kamera bakış noktasına `zoom` oranında yaklaşır, odak hedef noktaya `lean` oranında kayar
 * (yalnız x/z), kamera `lift` m yükselir (negatif = alçalır), FOV `fov` derece değişir. Eşzamanlı ipuçları toplanır.
 * Zaman kareden bağımsızdır (birikmiş süre); sim'e yazılmaz.
 */
export interface CameraCueDef {
  duration: number;
  attack: number;
  release: number;
  zoom: number;
  lean: number;
  lift: number;
  fov: number;
}

export const CAMERA_CUES: Readonly<Record<CameraCueId, CameraCueDef>> = {
  /** Boss girişi: boss'a doğru eğilip yaklaşma, hafif alçalma (boss'u iri gösterir). */
  bossIntro: { duration: 2.2, attack: 0.55, release: 0.8, zoom: 0.12, lean: 0.18, lift: -0.35, fov: -2.5 },
  /** Faz geçişi: kısa zoom-punch. */
  phasePunch: { duration: 0.5, attack: 0.07, release: 0.38, zoom: 0.16, lean: 0.12, lift: 0, fov: -3 },
  /** Mythic düşüşü: sütuna kısa odak. */
  mythicFocus: { duration: 1.6, attack: 0.35, release: 0.7, zoom: 0.12, lean: 0.3, lift: 0.25, fov: -2 },
};

export const CAMERA_CUE_IDS: readonly CameraCueId[] = ['bossIntro', 'phasePunch', 'mythicFocus'];

/**
 * Blob gölge (Görev 15, TD-10): yalnız `low` kalitede (gerçek gölge kapalıyken) karakterlerin altında yumuşak
 * koyu disk. Tek InstancedMesh (tek draw call). Yarıçap m (ölçekle çarpılır).
 */
export const BLOB_SHADOW = {
  /** 1 kahraman + 6 canlı + solan cesetler. */
  capacity: 12,
  radius: { hero: 0.75, humanoid: 0.65, quadruped: 0.75 },
  /** Merkez koyuluğu (0..1) ve zeminden yükseklik (z-fighting önleme). */
  opacity: 0.8,
  y: 0.02,
} as const;

/**
 * Post-fx (Görev 15, TD-10): yalnız `high`. Bloom (UnrealBloomPass; dahili yarım çözünürlük mip zinciri) +
 * vinyet/renk derecelendirme (tek tam ekran geçiş, ton eşlemeden önce doğrusal HDR'de). Arena başına
 * ince ayar `ArenaDef.grade`. `msaa` = composer hedefinin örnek sayısı (WebGL2).
 */
export const POST_FX = {
  msaa: 4,
  bloom: { strength: 0.55, radius: 0.45, threshold: 1.05 },
} as const;

/**
 * Karakter kenar ışığı (Görsel kalite aşama 1): siluet kenarına soğuk emissive (okunabilirlik). Renk sRGB hex,
 * `intensity` doğrusal çarpan, `power` kenar keskinliği (büyük = ince). Arena `rim` ile renk/şiddet değiştirebilir.
 */
export const CHARACTER_RIM = { color: 0x9ab4e8, intensity: 0.32, power: 3 } as const;

/**
 * Karakter başına kenar ışığı ayarı (Görsel kalite aşama 4): `CHARACTER_RIM` rengi × `tint` × `scale`. Koyu
 * kumaşlı/kürklü düşmanlar daha güçlü, zaten parlak kemik iskelet daha zayıf (beyaz patlamasın). Anahtar:
 * `hero` + `EnemyId`. Görünüm başına malzeme klonunda uniform (shader yeniden derlenmez).
 */
export const CHARACTER_RIM_UNITS: Readonly<Record<string, { tint: number; scale: number }>> = {
  hero: { tint: 0xfff2e0, scale: 1.2 },
  grave_soldier: { tint: 0xd8e4ff, scale: 1.55 },
  skeleton_warrior: { tint: 0xe8f0ff, scale: 0.75 },
  dire_wolf: { tint: 0xd0dcff, scale: 1.2 },
  ash_crown: { tint: 0xffffff, scale: 1 },
};

/**
 * Karakter katmanlı yüzeyi (Görsel kalite aşama 4, `procgen/characterSurface`). Tür başına pürüzlülük/metaliklik
 * (sıra = `SURF` kodları: deri, kumaş, işlenmiş deri, kemik, kürk, metal, süs metali, düz, zincir). Kenar aşınması
 * köşe `surf.y` (keskin kenar / açık kenar) + gürültü eşiği; low yalnız tür pürüzlülüğü + gürültüsüz kenar aşınması
 * + ayak kiri. Ölçekler 1/m (bağlama pozu konumu).
 */
export const CHARACTER_SURFACE = {
  roughness: [0.62, 0.95, 0.6, 0.55, 0.88, 0.46, 0.36, 0.85, 0.55],
  metalness: [0, 0, 0, 0, 0, 0.8, 0.9, 0, 0.85],
  wear: { threshold: 0.45, soft: 0.25, noise: 0.35, color: 0xa8a6a0, strength: 0.65, roughness: 0.22, leatherPolish: 0.3 },
  grime: { scale: 8, strength: 0.4, roughness: 0.28 },
  scratch: { scale: 42, threshold: 0.975 },
  cloth: { scale: 18, fiber: 55, mottle: 0.3, hemDarken: 0.4 },
  leather: { scale: 26, mottle: 0.26 },
  bone: { scale: 14, crack: 0.35 },
  fur: { scale: 60, stretch: 0.22, contrast: 0.55 },
  mail: { scale: 150, contrast: 0.5 },
  dirt: { height: 0.45, strength: 0.38 },
  /** Türev tabanlı kabartı normali şiddeti (yalnız `characterDetail`). */
  bump: 0.55,
} as const;
