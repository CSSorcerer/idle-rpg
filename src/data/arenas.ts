/** Arena (ortam) tanımları. Renkler sRGB hex, mesafeler metre, açılar derece. */
import type { EnemyId } from './enemies';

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
  props: {
    rocks: { count: number; ringMin: number; ringMax: number; scaleMin: number; scaleMax: number; color: number };
    pillars: { count: number; ring: number; height: number; radius: number; color: number };
  };
  /** Savaş düzeni: kahraman konumu ve düşman konumları (x, z). Kahraman +Z'ye değil, düşmanlara bakar. */
  layout: { hero: readonly [number, number]; enemies: readonly (readonly [number, number])[] };
  /** GEÇİCİ demo kadrosu: layout.enemies ile aynı sırada düşman id'leri (Görev 4'te dalga verisine taşınacak). */
  demoRoster: readonly EnemyId[];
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
  layout: {
    hero: [0, 1.4],
    enemies: [
      [-1.75, -0.7],
      [-0.6, -1.75],
      [0.75, -1.7],
      [1.85, -0.6],
    ],
  },
  demoRoster: ['skeleton_warrior', 'dire_wolf', 'grave_soldier', 'skeleton_warrior'],
};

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
