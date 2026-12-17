/** Arena (ortam) tanımları. Renkler sRGB hex, mesafeler metre, açılar derece. */
import type { ArenaId } from './zones';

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
  };
  /**
   * Savaş düzeni: kahraman konumu ve düşman yuvaları (x, z). Yuva i = sim `combat:spawn.slot` (0 = öndeki,
   * kahramanın ilk hedefi). En az `WAVE_RULES.maxEnemies` yuva. Kahraman hedefine döner.
   */
  layout: { hero: readonly [number, number]; enemies: readonly (readonly [number, number])[] };
  /** Arenaya özgü kamera ayarı (bölge geçişinde uygulanır). */
  camera: CameraRigDef;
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

export const CAMERA_RIG_DEFAULT: CameraRigDef = {
  fov: 48,
  offset: [0, 5.4, 7.2],
  lookOffset: [0, 0.7, -2.0],
  followRate: 4,
  shakeMaxOffset: 0.18,
  shakeMaxRoll: 2.2,
  shakeDecay: 1.6,
  shakeFrequency: 22,
};

/** Ortak savaş düzeni (CombatView yuvaları; arenalar arasında aynı kalır → geçişte görünümler yer değiştirmez). */
export const BATTLE_LAYOUT: ArenaDef['layout'] = {
  hero: [0, 1.4],
  enemies: [
    [0, -1.15],
    [-1.45, -0.75],
    [1.45, -0.75],
    [-0.8, -2.45],
    [0.85, -2.5],
    [2.35, -2.0],
  ],
};

export const ARENA_GRAVEYARD: ArenaDef = {
  id: 'graveyard',
  seed: 3,
  background: 0x14121a,
  fog: { near: 8, far: 28 },
  ground: {
    size: 64,
    tileMeters: 3.5,
    darkenRadius: 7,
    texture: {
      size: 512,
      stones: 7,
      groutWidth: 0.05,
      stone: 0x5a544e,
      stoneAlt: 0x4a4650,
      grout: 0x1e1a17,
      moss: 0x3a4628,
      mossAmount: 0.35,
      bumpStrength: 2.2,
    },
  },
  hemi: { sky: 0x7a76a8, ground: 0x2a2018, intensity: 0.7 },
  sun: {
    color: 0xffd8b0,
    intensity: 2.4,
    elevation: 52,
    azimuth: 35,
    shadowExtent: 5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.55,
    skyTop: 0x1c1a2c,
    skyHorizon: 0x5a4a5a,
    groundColor: 0x1a1612,
    panels: [
      { color: 0xffc890, intensity: 6, azimuth: 35, elevation: 52, size: 2.2 },
      { color: 0x8090ff, intensity: 2.5, azimuth: 200, elevation: 25, size: 3 },
      { color: 0xff7a3a, intensity: 3, azimuth: 290, elevation: 8, size: 1.5 },
    ],
  },
  props: {
    rocks: { count: 22, ringMin: 7.5, ringMax: 13, scaleMin: 0.35, scaleMax: 1.3, color: 0x4a4540 },
    pillars: { count: 7, ring: 9, height: 3.2, radius: 0.38, color: 0x56504a },
  },
  layout: BATTLE_LAYOUT,
  camera: CAMERA_RIG_DEFAULT,
};

/**
 * Karanlık Orman (Görev 11, GAME_DESIGN §7): kıvrık ağaçlar, mavimsi-mor sis, yosunlu toprak zemin,
 * yerden çıkan kökler. Daha kısa sis mesafesi + soğuk, alçak ay ışığı.
 */
export const ARENA_DARK_FOREST: ArenaDef = {
  id: 'dark_forest',
  seed: 11,
  background: 0x1a2632,
  fog: { near: 9, far: 30 },
  ground: {
    size: 64,
    tileMeters: 3,
    darkenRadius: 6.5,
    texture: {
      size: 512,
      stones: 5,
      groutWidth: 0.11,
      stone: 0x4e4c3a,
      stoneAlt: 0x3e4432,
      grout: 0x1c1813,
      moss: 0x3a5c34,
      mossAmount: 0.7,
      bumpStrength: 1.6,
    },
  },
  hemi: { sky: 0x7a9ac8, ground: 0x283020, intensity: 0.9 },
  sun: {
    color: 0xc4d2ff,
    intensity: 2.5,
    elevation: 48,
    azimuth: -30,
    shadowExtent: 5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.55,
    skyTop: 0x16202e,
    skyHorizon: 0x4a5a72,
    groundColor: 0x161c12,
    panels: [
      { color: 0xb0c4ff, intensity: 5, azimuth: -30, elevation: 48, size: 2.2 },
      { color: 0x9a70ff, intensity: 2.5, azimuth: 160, elevation: 20, size: 3 },
      { color: 0x60ff9a, intensity: 1.5, azimuth: 80, elevation: 6, size: 1.2 },
    ],
  },
  props: {
    trees: { count: 18, ringMin: 6.8, ringMax: 12, height: 6, radius: 0.34, scaleMin: 0.8, scaleMax: 1.35, backBias: 0.7, color: 0x4a3e34 },
    roots: { count: 18, ringMin: 6.8, ringMax: 10, scaleMin: 0.8, scaleMax: 1.6, color: 0x4a3c30 },
    rocks: { count: 10, ringMin: 8, ringMax: 13, scaleMin: 0.3, scaleMax: 0.9, color: 0x4e5450 },
  },
  layout: BATTLE_LAYOUT,
  camera: { ...CAMERA_RIG_DEFAULT, fov: 50 },
};

/** Arena kaydı: bölge `arena` kimliği → tanım. */
export const ARENAS: Record<ArenaId, ArenaDef> = {
  graveyard: ARENA_GRAVEYARD,
  dark_forest: ARENA_DARK_FOREST,
};
