/** Arena (ortam) tanımları. Renkler sRGB hex, mesafeler metre, açılar derece. */
import type { ArenaId } from './zones';
import type { HumanoidDef } from '../procgen/humanoid/types';
import { FALLEN_KNIGHT } from './characters';

/**
 * Görsel kalite aşama 5 dekor yerleşimi: dünya x/z, y ekseni dönüşü `yaw` (derece), ölçek (sayı ya da [x, y, z]),
 * öne/yana eğim `tilt` (derece, yerel X ekseni), `y` taban yüksekliği (istif / gömülme).
 */
export interface DecorSpot {
  x: number;
  z: number;
  yaw: number;
  y?: number;
  scale?: number | readonly [number, number, number];
  tilt?: number;
}

/** Taş dekor katmanı (aşama 1): liken/yosun rengi (sRGB hex) ve kapsamı (0..1, yukarı bakan yüzler), tabanda koyulaşma (0..1). */
export interface StoneLayerDef {
  lichen: number;
  amount: number;
  ao: number;
}

export interface GroundTextureDef {
  /** Doku kenarı (px), ≤512 (ART_ASSETS §5). */
  size: number;
  /** Tekrarlayan döşemede taş sayısı (kenar başına yaklaşık). */
  stones: number;
  /** Taşlar arası derz genişliği (hücre mesafesi oranı). */
  groutWidth: number;
  stone: number;
  stoneAlt: number;
  grout: number;
  moss: number;
  /** 0..1 yosun yoğunluğu. */
  mossAmount: number;
  /** Normal haritası eğim çarpanı. */
  bumpStrength: number;
  /**
   * Görsel kalite aşama 1 (hepsi isteğe bağlı; yoksa eski görünüm):
   * `pattern` 'cobble' = Voronoi parke taşı (varsayılan), 'tiles' = yarım kaydırmalı kare karo (boss/zindan).
   * `cracks` taş içi kılcal çatlak yoğunluğu (0..1), `grit` yüksek frekans pürüz genliği (0..1),
   * `ao` derz/çukur ortam kapanması gücü (0..1), `roughness` kuru taş pürüzlülüğü,
   * `wetness` ıslak leke/su birikintisi kapsamı (0..1; çukurlar suyla dolar → düz, parlak, koyu).
   */
  pattern?: 'cobble' | 'tiles';
  cracks?: number;
  grit?: number;
  ao?: number;
  roughness?: number;
  wetness?: number;
}

export interface ArenaDef {
  id: string;
  seed: number;
  background: number;
  fog: { near: number; far: number };
  ground: {
    /** Zemin düzlemi kenarı (m). */
    size: number;
    /** Doku bir kez tekrarlanırken kapsanan mesafe (m). */
    tileMeters: number;
    /** Arena merkezinden bu yarıçap dışında zemin kararır (m). */
    darkenRadius: number;
    texture: GroundTextureDef;
  };
  hemi: { sky: number; ground: number; intensity: number };
  sun: {
    color: number;
    intensity: number;
    /** Güneş yönü: yükseklik ve azimut (derece, azimut +Z'den saat yönü tersine). */
    elevation: number;
    azimuth: number;
    /** Gölge kamerası yarı genişliği (m) — odağa sıkı oturur. */
    shadowExtent: number;
    shadowBias: number;
    shadowNormalBias: number;
  };
  env: {
    /** PMREM ortam haritası şiddeti (scene.environmentIntensity). */
    intensity: number;
    skyTop: number;
    skyHorizon: number;
    groundColor: number;
    /** Ortam sahnesindeki parlak paneller (yansımada vurgu). */
    panels: readonly { color: number; intensity: number; azimuth: number; elevation: number; size: number }[];
  };
  /** Dekor türleri (her biri isteğe bağlı; tür başına tek InstancedMesh). */
  props: {
    rocks?: { count: number; ringMin: number; ringMax: number; scaleMin: number; scaleMax: number; color: number };
    pillars?: { count: number; ring: number; height: number; radius: number; color: number };
    /** Kıvrık ağaç gövdeleri (Görev 11). Boy ölçeği [scaleMin, scaleMax]; `backBias` 0..1 arkaya (−Z) yoğunlaşma. */
    trees?: { count: number; ringMin: number; ringMax: number; height: number; radius: number; scaleMin: number; scaleMax: number; backBias: number; color: number };
    /** Yerden çıkan kök kavisleri (Görev 11). */
    roots?: { count: number; ringMin: number; ringMax: number; scaleMin: number; scaleMax: number; color: number };
    /**
     * Zindan duvarları (Görev 12), tek InstancedMesh: arka duvar (`back.z`, |x| ≤ `back.halfWidth`, ortada
     * `back.door` genişliğinde kapı açıklığı) + yan sıralar (`rows`, ±x'te Z boyunca, iç yüz merkeze).
     * Portre ekranda yatay görüş dar (~±3.5 m @ 17 m) → koridor hissi arka duvar + kapının ardındaki
     * dar koridordan gelir. Doku taş örgüsü (`texture`, ≤512²) `tileMeters`'ta tekrar.
     */
    walls?: {
      segment: number;
      height: number;
      thickness: number;
      tileMeters: number;
      color: number;
      texture: GroundTextureDef;
      back: { z: number; halfWidth: number; door: number };
      rows: readonly { x: number; zMin: number; zMax: number }[];
    };
    /** Kemerler (Görev 12): kapı kemeri (açıklığa ölçeklenir) + arka duvar parçalarında kör kemerler. */
    arches?: { width: number; height: number; color: number };
    /** Tavandan (görünmez) asılı zincirler: |x| ∈ [xMin, xMax], z ∈ [zMin, zMax], üst uç `top` (m). */
    chains?: { count: number; xMin: number; xMax: number; zMin: number; zMax: number; top: number; links: number; scaleMin: number; scaleMax: number; color: number };
    /**
     * Mum kümeleri (Görev 12): duvar dibinde |x| ∈ [xMin, xMax]. Alevler ayrı InstancedMesh (emissive,
     * nokta ışığı yok — ışık bütçesi; sıcak vurgu ortam panelinden).
     */
    candles?: {
      count: number;
      xMin: number;
      xMax: number;
      zMin: number;
      zMax: number;
      color: number;
      flame: number;
      flameIntensity: number;
      /** Aşama 1: küme altında toplamsal zemin ışık havuzu (yarıçap m, şiddet; renk = alev). */
      pool?: { radius: number; intensity: number };
    };
    /** Ateş kaynakları (Görsel kalite aşama 1): mangal / direk meşalesi / görünmez kor parıltısı. */
    fires?: FireDef;
    /** Taş dekor katmanları (aşama 1; kaya/sütun/monolit/kemer): taban AO, ton sapması, üst yüzde liken/yosun. */
    stoneLayers?: StoneLayerDef;
    /**
     * Dikili taşlar (Görev 13): kameranın baktığı yönde (−Z) yarım halka, merkeze dönük; ön yüzde kor
     * rünler (ayrı emissive InstancedMesh).
     */
    monoliths?: { count: number; ring: number; arcDeg: number; height: number; width: number; color: number; rune: number; runeIntensity: number };
    /** Zemindeki ritüel çember (emissive çıkartma, savaş alanının altında): merkez z, yarıçap. */
    ritual?: { z: number; radius: number; color: number; intensity: number };
    /**
     * Görsel kalite aşama 5 — anlatı dekoru (kadraj kenarlarında; tür başına tek InstancedMesh):
     * mezar taşları (kemerli levha + kabartma haç + kaide), iri yontulmuş kaya blokları (pahlı, kırık kenarlı; yüzde
     * koyu sarı liken + yeşil yosun, yanlardan aşağı sızan yosun izleri), ahşap iskele (direkler, kalas döşeme,
     * çapraz destek, korkuluk, dayalı merdiven, demir bağlantılar), yerde kalas yığınları, düşmüş zırhlı savaşçı
     * cesedi (humanoid ölüm pozunda statik geometriye pişirilir; `characterSurface` malzemesi).
     */
    gravestones?: { color: number; moss?: number; spots: readonly DecorSpot[] };
    blocks?: { color: number; moss: number; lichen: number; amount: number; spots: readonly DecorSpot[] };
    scaffolds?: { color: number; iron: number; spots: readonly DecorSpot[] };
    planks?: { color: number; spots: readonly DecorSpot[] };
    corpses?: { def: HumanoidDef; rim: { tint: number; scale: number }; spots: readonly DecorSpot[] };
    /** Gökteki ay diski + hale (sisten etkilenmez): konum, yarıçap. */
    moon?: { x: number; y: number; z: number; radius: number; color: number; intensity: number };
  };
  /**
   * Savaş düzeni: kahraman konumu ve düşman yuvaları (x, z). Yuva i = sim `combat:spawn.slot` (0 = öndeki,
   * kahramanın ilk hedefi). En az `WAVE_RULES.maxEnemies` yuva. Kahraman hedefine döner.
   */
  layout: { hero: readonly [number, number]; enemies: readonly (readonly [number, number])[] };
  /** Arenaya özgü kamera ayarı (bölge geçişinde uygulanır). */
  camera: CameraRigDef;
  /** Işık/renk ince ayarı (Görev 15): pozlama tüm kalitelerde, gerisi medium/high post-fx'te (aşama 1). */
  grade: GradeDef;
  /** Karakter kenar ışığı rengi/şiddeti (aşama 1; yoksa `CHARACTER_RIM`). */
  rim?: { color: number; intensity: number };
  /** Atmosfer: parçacıklar + yer pusu (aşama 1). */
  atmosphere?: AtmosphereDef;
}

/**
 * Ateş kaynağı. `kind`: 'brazier' (demir mangal, alev ~1 m'de), 'torch' (direk meşalesi, alev ~1.8 m'de),
 * 'glow' (geometrisiz kor parıltısı — ör. boss'u önden aydınlatan ritüel ışığı; yükseklik `y`; zemin havuzu yok).
 * `power` ışık + havuz şiddeti çarpanı. Konumlar kadraj kenarlarında, savaş alanı dışında (test: `fires`).
 */
export interface FireSpot {
  kind: 'brazier' | 'torch' | 'glow';
  x: number;
  z: number;
  y?: number;
  scale?: number;
  power?: number;
}

/**
 * Yerel sıcak ışık (aşama 1). Soğuk ortam (hemi + ay) karşısında tamamlayıcı sıcak havuzlar:
 * alev = ışıksız HDR geometri (bloom), zemin havuzu = toplamsal çıkartma (tüm kalitelerde), nokta ışıkları =
 * kalite bütçesi kadar (`QualityPreset.pointLights`; low 0) `spots` sırasıyla (önemlisi önce).
 */
export interface FireDef {
  flame: number;
  flameIntensity: number;
  light: number;
  /** Nokta ışığı şiddeti (cd, fiziksel düşüş decay 2) ve kesim menzili (m). */
  intensity: number;
  distance: number;
  /** Titreşim genliği (0..1). */
  flicker: number;
  pool: { color: number; radius: number; intensity: number };
  spots: readonly FireSpot[];
}

/**
 * Atmosfer parçacık alanı (aşama 1). `kind`: 'rain' (hız yönünde ekran çizgisi; `streak` boy m, `size` yarı
 * genişlik m), 'dust' (yavaş süzülen yumuşak zerre), 'ember' (yükselip kıvrılan, titreyen kor — HDR, bloom).
 * Kutu (`box` m, odak + `offset` merkezli) içinde dünyaya sabit sarmalanır. `count` = high kapasitesi
 * (medium/low `particleBudget` ile azalır). `intensity` doğrusal renk çarpanı (toplamsal).
 */
export interface AtmoParticleDef {
  kind: 'rain' | 'dust' | 'ember' | 'splash' | 'ripple';
  count: number;
  color: number;
  intensity: number;
  size: number;
  streak?: number;
  /**
   * Aşama 5 zemin olayları (`splash` yağmur sıçraması, `ripple` ıslak zemin dalgacığı): örnek başına saniyede olay
   * sayısı (her döngüde yeni rastgele nokta). Konum kutusu yalnız x/z; y = `offset[1]` (zemin üstü).
   */
  rate?: number;
  velocity: readonly [number, number, number];
  box: readonly [number, number, number];
  offset: readonly [number, number, number];
}

/** Yer pusu (aşama 1): `layers` yatay katman (`height` + i×`step` m), kenar `size` m, gürültü `scale` (1/m), akış `speed`. */
export interface MistDef {
  color: number;
  opacity: number;
  layers: number;
  height: number;
  step: number;
  size: number;
  scale: number;
  speed: number;
}

export interface AtmosphereDef {
  particles: readonly AtmoParticleDef[];
  mist?: MistDef;
}

/**
 * Arena renk derecelendirmesi (Görev 15). `exposure` = ton eşleme pozlaması (tüm kaliteler). Yalnız high
 * (post-fx): `bloom` = `POST_FX.bloom.strength` çarpanı, `saturation`/`contrast` (1 = nötr), `tint` = çarpımsal
 * renk (sRGB hex; 0xffffff nötr), `vignette` = kenar koyulaşması (0..1), `vignetteColor` kenar tonu.
 */
export interface GradeDef {
  exposure: number;
  bloom: number;
  saturation: number;
  contrast: number;
  tint: number;
  vignette: number;
  vignetteColor: number;
  /**
   * Aşama 1 (medium + high derecelendirme geçişi, ton eşlemeden sonra görüntü uzayında): lift = gölgelere eklenen
   * renk (0 nötr; soğuk gölge için mavi), gamma = orta ton üssü (1 nötr), gain = parlak çarpanı (1 nötr; sıcak
   * parlak için kırmızı > mavi). [r, g, b].
   */
  lift: readonly [number, number, number];
  gamma: readonly [number, number, number];
  gain: readonly [number, number, number];
  /** Film grain genliği (0 = yok; ~0.03–0.05 hafif). Zamanla değişir; mobilde ucuz (tek hash). */
  grain: number;
}

export interface CameraRigDef {
  fov: number;
  /** Takip hedefine göre kamera ofseti (m). */
  offset: readonly [number, number, number];
  /** Bakış noktası ofseti (m). */
  lookOffset: readonly [number, number, number];
  /** Takip yumuşatma (1/sn); büyük = sıkı. */
  followRate: number;
  /** Sarsıntı: en büyük öteleme (m) ve dönme (derece) trauma=1'de. */
  shakeMaxOffset: number;
  shakeMaxRoll: number;
  /** Trauma azalma hızı (1/sn). */
  shakeDecay: number;
  /** Sarsıntı gürültü frekansı (Hz). */
  shakeFrequency: number;
}

/**
 * Varsayılan kamera (Görsel kalite aşama 1): yüksek/eğik ARPG bakışı (~50° eğim, odağa ~14 m). Portre (412×915)
 * ekranda kahraman alt-ortada (~%14 ekran boyu), 6 düşman yuvası yatayda NDC ±0.92 içinde (test: `cameraFrame`).
 * Dar yatay görüş nedeniyle uzak + dar FOV (perspektif bozulması az, "diorama" hissi).
 */
export const CAMERA_RIG_DEFAULT: CameraRigDef = {
  fov: 40,
  offset: [0, 11.4, 7.6],
  lookOffset: [0, 0.5, -1.6],
  followRate: 4,
  shakeMaxOffset: 0.18,
  shakeMaxRoll: 2.2,
  shakeDecay: 1.6,
  shakeFrequency: 22,
};

/** Ortak savaş düzeni (CombatView yuvaları; arenalar arasında aynı kalır → geçişte görünümler yer değiştirmez). */
export const BATTLE_LAYOUT: ArenaDef['layout'] = {
  hero: [0, 1.4],
  // Portre ARPG kadrajı (aşama 1): yatayda daraltıldı (eski en dış yuva x 2.35 ekran dışına taşıyordu).
  enemies: [
    [0, -0.95],
    [-1.2, -0.5],
    [1.2, -0.5],
    [-0.7, -2.2],
    [0.75, -2.25],
    [1.65, -1.55],
  ],
};

export const ARENA_GRAVEYARD: ArenaDef = {
  id: 'graveyard',
  seed: 3,
  background: 0x0f1218,
  fog: { near: 14, far: 32 },
  ground: {
    size: 64,
    tileMeters: 3.5,
    darkenRadius: 7,
    texture: {
      size: 512,
      stones: 9,
      groutWidth: 0.05,
      stone: 0x56585c,
      stoneAlt: 0x4a4c52,
      grout: 0x141518,
      moss: 0x4e4a26,
      mossAmount: 0.3,
      bumpStrength: 2.5,
      cracks: 0.5,
      grit: 0.8,
      ao: 0.85,
      roughness: 0.85,
      wetness: 0.45,
    },
  },
  // Aşama 1: soğuk mavi-gri ay ışığı + ortam; sıcaklık yalnız mangallardan (tamamlayıcı kontrast).
  hemi: { sky: 0x6c7a94, ground: 0x1c1a18, intensity: 0.7 },
  // Ay = önden-üstten anahtar ışık (karakter yüzleri okunur, gölgeler kadrajda yukarı düşer).
  sun: {
    color: 0xb8c8e6,
    intensity: 2.1,
    elevation: 58,
    azimuth: 25,
    shadowExtent: 5.5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.6,
    skyTop: 0x141a26,
    skyHorizon: 0x4a5464,
    groundColor: 0x14130f,
    // Kameranın karşısındaki (−Z) yüksek soğuk panel: ıslak zeminde parlak yansıma lekeleri.
    panels: [
      { color: 0xb0c4ff, intensity: 2.2, azimuth: 180, elevation: 42, size: 4 },
      { color: 0xc8d4f0, intensity: 4, azimuth: 200, elevation: 60, size: 2.2 },
      { color: 0xff8a40, intensity: 3, azimuth: 300, elevation: 10, size: 1.5 },
    ],
  },
  props: {
    rocks: { count: 22, ringMin: 7.5, ringMax: 13, scaleMin: 0.35, scaleMax: 1.3, color: 0x4a4a48 },
    pillars: { count: 7, ring: 9, height: 3.2, radius: 0.38, color: 0x54545a },
    stoneLayers: { lichen: 0x8a7a34, amount: 0.5, ao: 0.55 },
    // Kadraj köşelerinde mangallar (portre görünür zemin yarı genişliği ±2–3 m): ilk ikisi kahraman/düşman ışığı.
    fires: {
      flame: 0xffa040,
      flameIntensity: 2.3,
      light: 0xff8a3c,
      intensity: 5,
      distance: 5.5,
      flicker: 0.16,
      pool: { color: 0xff7a30, radius: 2, intensity: 0.26 },
      spots: [
        { kind: 'brazier', x: -1.75, z: 2.9 },
        { kind: 'brazier', x: 2.4, z: -4.4 },
        { kind: 'brazier', x: -2.55, z: -5.8 },
        { kind: 'brazier', x: 1.8, z: 3.9 },
      ],
    },
    // Aşama 5 anlatı dekoru: kadraj kenarları (alt köşeler, yanlar, üst kenar); savaş ayak izi dışında.
    gravestones: {
      color: 0x75767a,
      spots: [
        { x: -2.45, z: -2.7, yaw: 18, tilt: -6 },
        { x: 2.75, z: -2.75, yaw: -22, tilt: 9, scale: 1.1 },
        { x: 0.3, z: -5.45, yaw: 6, tilt: 4, scale: 1.1 },
        { x: 1.3, z: -5.95, yaw: -12, tilt: -11, scale: 0.9 },
        { x: -2.65, z: 0.35, yaw: 40, tilt: 7, scale: 0.95 },
        { x: 2.55, z: 1.05, yaw: -48, tilt: -5 },
      ],
    },
    blocks: {
      color: 0x5c5a56,
      moss: 0x3c4422,
      lichen: 0x8c7a32,
      amount: 0.6,
      spots: [
        { x: 2.6, z: -6.55, yaw: 12, scale: [1.6, 1.0, 1.1] },
        { x: 2.4, z: -6.65, y: 1.0, yaw: 31, scale: [0.95, 0.62, 0.85] },
        { x: -2.9, z: -4.1, yaw: -20, scale: [1.2, 0.85, 1.0] },
        { x: -2.4, z: 1.6, yaw: 35, tilt: 8, scale: [1.0, 0.55, 0.8] },
      ],
    },
    scaffolds: {
      color: 0x4a3a2a,
      iron: 0x2a2826,
      spots: [{ x: -1.15, z: -6.35, yaw: 10 }],
    },
    planks: {
      color: 0x5c4834,
      spots: [
        { x: 1.15, z: -4.35, yaw: 25 },
        { x: -2.3, z: 3.95, yaw: -60, scale: 0.9 },
      ],
    },
    corpses: { def: FALLEN_KNIGHT, rim: { tint: 0x8ea0c0, scale: 0.8 }, spots: [{ x: 1.95, z: 2.7, yaw: 90 }] },
  },
  // Yağmur + soğuk yer pusu (maden/mezarlık hissi); aşama 5: zeminde sıçrama + ıslak zemin dalgacıkları.
  atmosphere: {
    particles: [
      { kind: 'rain', count: 700, color: 0xaebcd4, intensity: 0.32, size: 0.012, streak: 0.55, velocity: [1.4, -13, 0.8], box: [9, 9, 18], offset: [0, 4.5, -3] },
      { kind: 'ripple', count: 160, color: 0xb4c4e0, intensity: 0.32, size: 0.16, rate: 0.9, velocity: [0, 0, 0], box: [8, 0, 15], offset: [0, 0.015, -2] },
      { kind: 'splash', count: 140, color: 0xc4d0e6, intensity: 0.45, size: 0.06, rate: 1.4, velocity: [0, 0, 0], box: [8, 0, 15], offset: [0, 0.01, -2] },
      { kind: 'dust', count: 60, color: 0xb0bcd0, intensity: 0.25, size: 0.05, velocity: [0.25, -0.1, 0.1], box: [8, 3, 14], offset: [0, 1.5, -2.5] },
    ],
    mist: { color: 0x5a6478, opacity: 0.22, layers: 2, height: 0.25, step: 0.55, size: 34, scale: 0.22, speed: 0.35 },
  },
  layout: BATTLE_LAYOUT,
  camera: CAMERA_RIG_DEFAULT,
  grade: {
    exposure: 1.05,
    bloom: 1,
    saturation: 0.84,
    contrast: 1.16,
    tint: 0xeef2ff,
    vignette: 0.6,
    vignetteColor: 0x030508,
    lift: [0.0, 0.002, 0.009],
    gamma: [1.0, 1.0, 1.02],
    gain: [1.04, 1.0, 0.95],
    grain: 0.035,
  },
};

/**
 * Karanlık Orman (Görev 11, GAME_DESIGN §7): kıvrık ağaçlar, mavimsi-mor sis, yosunlu toprak zemin,
 * yerden çıkan kökler. Daha kısa sis mesafesi + soğuk, alçak ay ışığı.
 */
export const ARENA_DARK_FOREST: ArenaDef = {
  id: 'dark_forest',
  seed: 11,
  background: 0x0f181c,
  fog: { near: 13.5, far: 30 },
  ground: {
    size: 64,
    tileMeters: 3,
    darkenRadius: 6.5,
    texture: {
      size: 512,
      stones: 6,
      groutWidth: 0.1,
      stone: 0x4a4a3c,
      stoneAlt: 0x3c4234,
      grout: 0x18150f,
      moss: 0x3c5430,
      mossAmount: 0.65,
      bumpStrength: 2,
      cracks: 0.25,
      grit: 0.75,
      ao: 0.75,
      roughness: 0.92,
      wetness: 0.25,
    },
  },
  hemi: { sky: 0x5e7c8c, ground: 0x1a2016, intensity: 0.7 },
  sun: {
    color: 0xaac4e4,
    intensity: 2.1,
    elevation: 54,
    azimuth: -30,
    shadowExtent: 5.5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.55,
    skyTop: 0x101a22,
    skyHorizon: 0x3e5262,
    groundColor: 0x12160e,
    panels: [
      { color: 0xa8c8f0, intensity: 2, azimuth: 180, elevation: 42, size: 4 },
      { color: 0x9a80ff, intensity: 2, azimuth: 150, elevation: 20, size: 3 },
      { color: 0x60ff9a, intensity: 1.5, azimuth: 80, elevation: 6, size: 1.2 },
    ],
  },
  props: {
    trees: { count: 18, ringMin: 6.8, ringMax: 12, height: 6, radius: 0.34, scaleMin: 0.8, scaleMax: 1.35, backBias: 0.7, color: 0x4a3e34 },
    roots: { count: 18, ringMin: 6.8, ringMax: 10, scaleMin: 0.8, scaleMax: 1.6, color: 0x4a3c30 },
    rocks: { count: 10, ringMin: 8, ringMax: 13, scaleMin: 0.3, scaleMax: 0.9, color: 0x4e5450 },
    stoneLayers: { lichen: 0x4a6a30, amount: 0.65, ao: 0.5 },
    // Tarikat yolu: direk meşaleleri (soğuk yeşil-mavi orman ile sıcak alev).
    fires: {
      flame: 0xffa24a,
      flameIntensity: 2.4,
      light: 0xff9448,
      intensity: 4.5,
      distance: 5.5,
      flicker: 0.18,
      pool: { color: 0xff8438, radius: 1.7, intensity: 0.24 },
      spots: [
        { kind: 'torch', x: -1.7, z: 2.7 },
        { kind: 'torch', x: 2.3, z: -4.3 },
        { kind: 'torch', x: -2.45, z: -5.6 },
        { kind: 'torch', x: 1.75, z: 3.8 },
      ],
    },
    // Aşama 5: orman kenarında eski mezarlar, yosunlu yontma bloklar, düşmüş savaşçı.
    gravestones: {
      color: 0x6a6c66,
      moss: 0x34401e,
      spots: [
        { x: 1.15, z: -5.6, yaw: -10, tilt: -14 },
        { x: 2.65, z: -2.7, yaw: -30, tilt: 10, scale: 0.9 },
        { x: -2.6, z: -2.9, yaw: 25, tilt: -8 },
      ],
    },
    blocks: {
      color: 0x585a50,
      moss: 0x34441c,
      lichen: 0x7c7430,
      amount: 0.8,
      spots: [
        { x: 2.55, z: 0.3, yaw: 22, tilt: 6, scale: [1.1, 0.7, 0.9] },
        { x: -0.6, z: -6.1, yaw: -8, scale: [1.4, 0.9, 1.0] },
      ],
    },
    corpses: { def: FALLEN_KNIGHT, rim: { tint: 0x8ea0c0, scale: 0.7 }, spots: [{ x: -2.15, z: 1.0, yaw: 20 }] },
  },
  // Süzülen yeşilimsi sporlar + koyu yeşil-mavi yer pusu.
  atmosphere: {
    particles: [
      { kind: 'dust', count: 150, color: 0xb8f0c8, intensity: 0.55, size: 0.045, velocity: [0.15, 0.08, 0.05], box: [8, 4, 14], offset: [0, 2, -2.5] },
      { kind: 'ember', count: 30, color: 0xffa050, intensity: 1.6, size: 0.04, velocity: [0, 0.6, 0], box: [7, 4, 12], offset: [0, 2, -2] },
    ],
    mist: { color: 0x3a5050, opacity: 0.3, layers: 2, height: 0.2, step: 0.5, size: 34, scale: 0.18, speed: 0.25 },
  },
  layout: BATTLE_LAYOUT,
  camera: { ...CAMERA_RIG_DEFAULT, fov: 41 },
  grade: {
    exposure: 1.08,
    bloom: 1.1,
    saturation: 0.86,
    contrast: 1.15,
    tint: 0xe8f4f4,
    vignette: 0.62,
    vignetteColor: 0x02060a,
    lift: [0.0, 0.004, 0.008],
    gamma: [1.0, 1.02, 1.0],
    gain: [1.04, 1.0, 0.94],
    grain: 0.035,
  },
};

/**
 * Unutulmuş Zindan (Görev 12, GAME_DESIGN §7): iki yanda taş duvarlı koridor, duvara yaslanan kemerler,
 * asılı zincirler, mum kümeleri. Aşama 1: soğuk taş ortamı (yukarıdan soğuk ışık huzmesi) + sıcak mangal,
 * meşale ve mum havuzları; ıslak karo zemin. Portre kadrajda yan duvarlar kadraja girsin diye koridor daraltıldı.
 */
export const ARENA_DUNGEON: ArenaDef = {
  id: 'dungeon',
  seed: 21,
  background: 0x0d0e12,
  fog: { near: 13, far: 29 },
  ground: {
    size: 64,
    tileMeters: 2.6,
    darkenRadius: 6,
    texture: {
      size: 512,
      stones: 6,
      groutWidth: 0.06,
      stone: 0x504c4a,
      stoneAlt: 0x464448,
      grout: 0x120f0d,
      moss: 0x3a3624,
      mossAmount: 0.22,
      bumpStrength: 2.6,
      pattern: 'tiles',
      cracks: 0.6,
      grit: 0.6,
      ao: 0.9,
      roughness: 0.8,
      wetness: 0.38,
    },
  },
  hemi: { sky: 0x5a6478, ground: 0x1a1512, intensity: 0.65 },
  sun: {
    color: 0xa4b4d4,
    intensity: 1.9,
    elevation: 64,
    azimuth: 15,
    shadowExtent: 5.5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.55,
    skyTop: 0x0e1016,
    skyHorizon: 0x3a4250,
    groundColor: 0x14110e,
    panels: [
      { color: 0xa8b8e0, intensity: 2, azimuth: 180, elevation: 42, size: 4 },
      { color: 0xff8a3a, intensity: 1.4, azimuth: 95, elevation: 10, size: 1.6 },
      { color: 0xff8a3a, intensity: 1.4, azimuth: 265, elevation: 10, size: 1.6 },
    ],
  },
  props: {
    walls: {
      segment: 3,
      height: 5.2,
      thickness: 0.8,
      tileMeters: 2.2,
      color: 0x8a7c70,
      texture: {
        size: 256,
        stones: 4,
        groutWidth: 0.06,
        stone: 0x5e5a56,
        stoneAlt: 0x4e4a48,
        grout: 0x16120e,
        moss: 0x3a3a22,
        mossAmount: 0.25,
        bumpStrength: 2.8,
        cracks: 0.4,
        grit: 0.6,
        ao: 0.85,
        roughness: 0.88,
      },
      back: { z: -8.6, halfWidth: 5.4, door: 2.4 },
      // Portre kadraj: yan duvarlar savaş alanının arkasında (z < −3.4) ±2.7'ye yaklaşır → üst köşelerde koridor.
      rows: [
        { x: 1.5, zMin: -26, zMax: -9 },
        { x: 2.7, zMin: -8.6, zMax: -3.4 },
        { x: 6.5, zMin: -3.4, zMax: 6.4 },
      ],
    },
    arches: { width: 2.2, height: 3, color: 0x5e5650 },
    chains: { count: 8, xMin: 1.4, xMax: 2.3, zMin: -8, zMax: -5.2, top: 5.6, links: 18, scaleMin: 0.8, scaleMax: 1.25, color: 0x3a3634 },
    candles: {
      count: 12,
      xMin: 0.5,
      xMax: 2.3,
      zMin: -8.1,
      zMax: -4.2,
      color: 0xe8dcc0,
      flame: 0xff9a30,
      flameIntensity: 2.6,
      pool: { radius: 0.9, intensity: 0.2 },
    },
    rocks: { count: 10, ringMin: 6.5, ringMax: 12, scaleMin: 0.2, scaleMax: 0.55, color: 0x4e4640 },
    stoneLayers: { lichen: 0x6a6440, amount: 0.3, ao: 0.6 },
    fires: {
      flame: 0xffa040,
      flameIntensity: 2.3,
      light: 0xff8838,
      intensity: 5,
      distance: 5.5,
      flicker: 0.16,
      pool: { color: 0xff7a30, radius: 1.9, intensity: 0.26 },
      spots: [
        { kind: 'brazier', x: -1.75, z: 2.9 },
        { kind: 'torch', x: 2.3, z: -4.1 },
        { kind: 'torch', x: -2.3, z: -5.4 },
        { kind: 'brazier', x: 1.8, z: 3.9 },
      ],
    },
    // Aşama 5 (maden/kazı hissi): sol duvara dayalı ahşap iskele, iri yontma bloklar, kalas yığını, düşmüş savaşçı.
    scaffolds: { color: 0x54402c, iron: 0x2a2826, spots: [{ x: -1.95, z: -7.0, yaw: 90 }] },
    blocks: {
      color: 0x5e5852,
      moss: 0x3a3e22,
      lichen: 0x8a7a34,
      amount: 0.45,
      spots: [
        { x: -2.5, z: 0.9, yaw: 15, scale: [1.2, 0.8, 1.0] },
        { x: -2.45, z: -1.9, yaw: -12, scale: [0.9, 0.6, 0.8] },
        { x: -2.5, z: -1.85, y: 0.6, yaw: 20, tilt: 6, scale: [0.6, 0.4, 0.55] },
      ],
    },
    planks: { color: 0x5c4834, spots: [{ x: 2.2, z: -2.95, yaw: 70 }] },
    corpses: { def: FALLEN_KNIGHT, rim: { tint: 0x8ea0c0, scale: 0.8 }, spots: [{ x: 2.0, z: 1.45, yaw: 170 }] },
  },
  // Işık huzmesinde toz + mangallardan kıvılcım + alçak pus.
  atmosphere: {
    particles: [
      { kind: 'dust', count: 140, color: 0xd8d0c0, intensity: 0.35, size: 0.035, velocity: [0.06, -0.04, 0.03], box: [7, 5, 14], offset: [0, 2.5, -2.5] },
      { kind: 'ember', count: 70, color: 0xff8a30, intensity: 2, size: 0.035, velocity: [0, 0.9, 0], box: [7, 5, 14], offset: [0, 2.5, -2] },
    ],
    mist: { color: 0x3a3e4a, opacity: 0.2, layers: 2, height: 0.2, step: 0.5, size: 30, scale: 0.25, speed: 0.2 },
  },
  layout: BATTLE_LAYOUT,
  camera: CAMERA_RIG_DEFAULT,
  grade: {
    exposure: 1.06,
    bloom: 1.15,
    saturation: 0.86,
    contrast: 1.16,
    tint: 0xf2f2ff,
    vignette: 0.65,
    vignetteColor: 0x030305,
    lift: [0.0, 0.002, 0.008],
    gamma: [1.0, 1.0, 1.02],
    gain: [1.06, 1.0, 0.93],
    grain: 0.04,
  },
};

/**
 * Boss Arenası (Görev 13, GAME_DESIGN §7): ritüel arena, kırmızı ay. Koyu taş karo zemin (kırmızımsı derz),
 * savaş alanının altında kor rengi ritüel çember, arkada yarım halka dikili taşlar (kor rünlü), dipte
 * kırmızı alevli mumlar; ufukta yükselen dev kırmızı ay. Aşama 1: soğuk mavi gece ortamı + arkadan soğuk
 * ay kenar ışığı; boss'u önden/alttan kor parıltısı, iki yanda büyük mangallar (güçlü tamamlayıcı kontrast).
 * Kamera biraz yukarı bakar (dev boss + ay kadrajda).
 */
export const ARENA_BOSS: ArenaDef = {
  id: 'boss_arena',
  seed: 40,
  background: 0x0c1220,
  fog: { near: 14, far: 36 },
  ground: {
    size: 64,
    tileMeters: 3,
    darkenRadius: 6.5,
    texture: {
      size: 512,
      stones: 5,
      groutWidth: 0.05,
      stone: 0x36343c,
      stoneAlt: 0x2c2b32,
      grout: 0x1c0a08,
      moss: 0x3a1a14,
      mossAmount: 0.18,
      bumpStrength: 2.6,
      pattern: 'tiles',
      cracks: 0.7,
      grit: 0.55,
      ao: 0.9,
      roughness: 0.72,
      wetness: 0.22,
    },
  },
  // Soğuk gökyüzü / sıcak kor zemini (aşama 2): boss'un alt yüzleri low'da da kızıl alt ışık alır.
  hemi: { sky: 0x58689a, ground: 0x4a2014, intensity: 0.8 },
  sun: {
    color: 0x9ab2ff,
    intensity: 1.9,
    elevation: 46,
    azimuth: 200,
    shadowExtent: 6.5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.55,
    skyTop: 0x0a0e1a,
    skyHorizon: 0x2a3654,
    groundColor: 0x120a0a,
    panels: [
      { color: 0x9ab4ff, intensity: 2.2, azimuth: 180, elevation: 36, size: 4 },
      { color: 0xff3a20, intensity: 0.8, azimuth: 175, elevation: 8, size: 3 },
      { color: 0xff8040, intensity: 1.5, azimuth: 0, elevation: 15, size: 2 },
    ],
  },
  props: {
    monoliths: { count: 9, ring: 8.4, arcDeg: 200, height: 4.2, width: 1.1, color: 0x4a4246, rune: 0xff4020, runeIntensity: 2.2 },
    ritual: { z: -0.5, radius: 3.7, color: 0xff4a1a, intensity: 0.38 },
    moon: { x: 3, y: 3.6, z: -40, radius: 5.2, color: 0xff3a28, intensity: 1.2 },
    candles: {
      count: 10,
      xMin: 2.2,
      xMax: 4.5,
      zMin: -7.6,
      zMax: -5.2,
      color: 0x6a5a50,
      flame: 0xff5a1a,
      flameIntensity: 2.8,
      pool: { radius: 1.1, intensity: 0.22 },
    },
    rocks: { count: 12, ringMin: 7, ringMax: 13, scaleMin: 0.25, scaleMax: 0.8, color: 0x3e3638 },
    stoneLayers: { lichen: 0x4a2a22, amount: 0.25, ao: 0.6 },
    // İlk ışık: boss'u önden/alttan aydınlatan kor parıltısı (geometrisiz); sonra boss'u çevreleyen büyük mangallar.
    fires: {
      flame: 0xff8a30,
      flameIntensity: 2.5,
      light: 0xff7430,
      intensity: 6,
      distance: 6.5,
      flicker: 0.2,
      pool: { color: 0xff6a28, radius: 2, intensity: 0.2 },
      spots: [
        { kind: 'glow', x: 0, z: -2.2, y: 3.6, power: 1.6 },
        { kind: 'brazier', x: -2.7, z: -3.6, scale: 1.3 },
        { kind: 'brazier', x: 2.7, z: -3.9, scale: 1.3 },
        { kind: 'brazier', x: -1.95, z: 2.4, power: 0.7 },
        { kind: 'brazier', x: 1.95, z: 2.6, power: 0.7 },
      ],
    },
    // Aşama 5: ritüel alanının kenarında devrik yontma bloklar + Kül Tacı'na yenilmiş bir savaşçı.
    blocks: {
      color: 0x4e4648,
      moss: 0x2e2a22,
      lichen: 0x5a3a26,
      amount: 0.35,
      spots: [
        { x: -1.9, z: -5.5, yaw: 28, tilt: 9, scale: [1.2, 0.75, 0.95] },
        { x: 2.8, z: -0.75, yaw: -16, scale: [1.0, 0.65, 0.85] },
      ],
    },
    corpses: { def: FALLEN_KNIGHT, rim: { tint: 0x9aa8d0, scale: 0.9 }, spots: [{ x: -2.3, z: 0.65, yaw: 15 }] },
  },
  // Yükselen kor ve kıvılcımlar + kül tozu + soğuk mavi yer pusu.
  atmosphere: {
    particles: [
      { kind: 'ember', count: 240, color: 0xff7028, intensity: 2.6, size: 0.05, velocity: [0.2, 1.3, 0], box: [9, 8, 14], offset: [0, 3.5, -3] },
      { kind: 'dust', count: 90, color: 0x9098b0, intensity: 0.3, size: 0.05, velocity: [0.3, 0.05, 0.1], box: [9, 6, 14], offset: [0, 2.5, -3] },
    ],
    mist: { color: 0x283250, opacity: 0.28, layers: 2, height: 0.2, step: 0.55, size: 36, scale: 0.2, speed: 0.3 },
  },
  layout: BATTLE_LAYOUT,
  // Dev boss (×2.6, boynuz ucu ~6.8 m) arka planı doldursun: daha alçak (~34°) ve geriye/yukarı bakan kadraj; aşama 2: bakış
  // hedefi 2.9 → 3.15 (Idle pozunda boynuz tacı HUD'un altında, kadraj testi CPU skinning ile ölçer).
  camera: { ...CAMERA_RIG_DEFAULT, fov: 46, offset: [0, 10, 8.6], lookOffset: [0, 3.15, -2.6] },
  rim: { color: 0x8aa8ff, intensity: 0.45 },
  grade: {
    exposure: 1.05,
    bloom: 1.3,
    saturation: 0.95,
    contrast: 1.18,
    tint: 0xf4f4ff,
    vignette: 0.68,
    vignetteColor: 0x020308,
    lift: [0.0, 0.003, 0.012],
    gamma: [1.0, 1.0, 1.02],
    gain: [1.06, 0.99, 0.92],
    grain: 0.04,
  },
};

/** Arena kaydı: bölge `arena` kimliği → tanım. */
export const ARENAS: Record<ArenaId, ArenaDef> = {
  graveyard: ARENA_GRAVEYARD,
  dark_forest: ARENA_DARK_FOREST,
  dungeon: ARENA_DUNGEON,
  boss_arena: ARENA_BOSS,
};
