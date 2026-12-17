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
    candles?: { count: number; xMin: number; xMax: number; zMin: number; zMax: number; color: number; flame: number; flameIntensity: number };
    /**
     * Dikili taşlar (Görev 13): kameranın baktığı yönde (−Z) yarım halka, merkeze dönük; ön yüzde kor
     * rünler (ayrı emissive InstancedMesh).
     */
    monoliths?: { count: number; ring: number; arcDeg: number; height: number; width: number; color: number; rune: number; runeIntensity: number };
    /** Zemindeki ritüel çember (emissive çıkartma, savaş alanının altında): merkez z, yarıçap. */
    ritual?: { z: number; radius: number; color: number; intensity: number };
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
  /** Işık/renk ince ayarı (Görev 15): pozlama tüm kalitelerde, gerisi yalnız high post-fx'te. */
  grade: GradeDef;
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
  grade: { exposure: 1.05, bloom: 1, saturation: 1.06, contrast: 1.05, tint: 0xf4f0ff, vignette: 0.42, vignetteColor: 0x0a0812 },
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
  grade: { exposure: 1.08, bloom: 1.1, saturation: 1.04, contrast: 1.06, tint: 0xe8f0ff, vignette: 0.48, vignetteColor: 0x060a14 },
};

/**
 * Unutulmuş Zindan (Görev 12, GAME_DESIGN §7): iki yanda taş duvarlı koridor, duvara yaslanan kemerler,
 * asılı zincirler, mum kümeleri; sıcak turuncu sis, alçak tavan hissi için kısa sis mesafesi.
 * Tek directional (meşale ışığı taklidi, sıcak) — ek nokta ışığı yok (TD-10 ışık bütçesi).
 */
export const ARENA_DUNGEON: ArenaDef = {
  id: 'dungeon',
  seed: 21,
  background: 0x2e1a10,
  fog: { near: 7, far: 25 },
  ground: {
    size: 64,
    tileMeters: 2.6,
    darkenRadius: 6,
    texture: {
      size: 512,
      stones: 6,
      groutWidth: 0.07,
      stone: 0x5a5048,
      stoneAlt: 0x4a423e,
      grout: 0x16100c,
      moss: 0x3c2c20,
      mossAmount: 0.25,
      bumpStrength: 2.4,
    },
  },
  hemi: { sky: 0x9a7458, ground: 0x2a1810, intensity: 0.8 },
  sun: {
    color: 0xffbc80,
    intensity: 2.3,
    elevation: 58,
    azimuth: 20,
    shadowExtent: 5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.5,
    skyTop: 0x1a100c,
    skyHorizon: 0x5a3420,
    groundColor: 0x1a120c,
    panels: [
      { color: 0xffb070, intensity: 5, azimuth: 20, elevation: 58, size: 2.2 },
      { color: 0xff8a3a, intensity: 4, azimuth: 95, elevation: 10, size: 1.6 },
      { color: 0xff8a3a, intensity: 4, azimuth: 265, elevation: 10, size: 1.6 },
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
        stone: 0x6a6058,
        stoneAlt: 0x585048,
        grout: 0x1c1410,
        moss: 0x3a3020,
        mossAmount: 0.2,
        bumpStrength: 2.8,
      },
      back: { z: -8.6, halfWidth: 7.5, door: 2.4 },
      rows: [
        { x: 1.5, zMin: -26, zMax: -9 },
        { x: 7.5, zMin: -8.6, zMax: 6.4 },
      ],
    },
    arches: { width: 2.2, height: 3, color: 0x5e5650 },
    chains: { count: 8, xMin: 1.6, xMax: 4.2, zMin: -8, zMax: -6.6, top: 5.6, links: 18, scaleMin: 0.8, scaleMax: 1.25, color: 0x3a3634 },
    candles: { count: 14, xMin: 0.4, xMax: 3.8, zMin: -8.1, zMax: -7.3, color: 0xe8dcc0, flame: 0xff9a30, flameIntensity: 2.4 },
    rocks: { count: 10, ringMin: 6.5, ringMax: 12, scaleMin: 0.2, scaleMax: 0.55, color: 0x4e4640 },
  },
  layout: BATTLE_LAYOUT,
  camera: CAMERA_RIG_DEFAULT,
  grade: { exposure: 1.0, bloom: 1.15, saturation: 1.08, contrast: 1.08, tint: 0xfff0e0, vignette: 0.5, vignetteColor: 0x120804 },
};

/**
 * Boss Arenası (Görev 13, GAME_DESIGN §7): ritüel arena, kırmızı ay. Koyu bazalt zemin (kırmızımsı derz),
 * savaş alanının altında kor rengi ritüel çember, arkada yarım halka dikili taşlar (kor rünlü), dipte
 * kırmızı alevli mumlar; ufukta yükselen dev kırmızı ay. Kırmızı-mor sis, soğuk-kırmızı tek directional.
 * Kamera biraz yukarı bakar (dev boss + ay kadrajda).
 */
export const ARENA_BOSS: ArenaDef = {
  id: 'boss_arena',
  seed: 40,
  background: 0x2a1016,
  fog: { near: 9, far: 30 },
  ground: {
    size: 64,
    tileMeters: 3,
    darkenRadius: 6.5,
    texture: {
      size: 512,
      stones: 6,
      groutWidth: 0.06,
      stone: 0x3e3436,
      stoneAlt: 0x302a2e,
      grout: 0x3a0e0a,
      moss: 0x2a1418,
      mossAmount: 0.3,
      bumpStrength: 2.4,
    },
  },
  hemi: { sky: 0xc08088, ground: 0x2a1410, intensity: 1.0 },
  sun: {
    color: 0xffb4a0,
    intensity: 2.6,
    elevation: 48,
    azimuth: 25,
    shadowExtent: 5,
    shadowBias: -0.0004,
    shadowNormalBias: 0.02,
  },
  env: {
    intensity: 0.5,
    skyTop: 0x180a10,
    skyHorizon: 0x6a2028,
    groundColor: 0x160a0a,
    panels: [
      { color: 0xff9070, intensity: 6, azimuth: 25, elevation: 48, size: 2.4 },
      { color: 0xff3020, intensity: 3, azimuth: 180, elevation: 8, size: 3 },
      { color: 0x8a60ff, intensity: 1.5, azimuth: 20, elevation: 30, size: 2 },
    ],
  },
  props: {
    monoliths: { count: 9, ring: 8.4, arcDeg: 200, height: 4.2, width: 1.1, color: 0x4a4246, rune: 0xff4020, runeIntensity: 2.2 },
    ritual: { z: -0.5, radius: 3.7, color: 0xff3a1a, intensity: 0.9 },
    moon: { x: 3, y: 3.6, z: -40, radius: 5.2, color: 0xff3a28, intensity: 1.2 },
    candles: { count: 10, xMin: 2, xMax: 5.5, zMin: -7.6, zMax: -5.2, color: 0x6a5a50, flame: 0xff3a1a, flameIntensity: 2.6 },
    rocks: { count: 12, ringMin: 7, ringMax: 13, scaleMin: 0.25, scaleMax: 0.8, color: 0x3e3638 },
  },
  layout: BATTLE_LAYOUT,
  camera: { ...CAMERA_RIG_DEFAULT, fov: 50, lookOffset: [0, 1.5, -2.0] },
  grade: { exposure: 1.0, bloom: 1.25, saturation: 1.1, contrast: 1.1, tint: 0xfff0ee, vignette: 0.55, vignetteColor: 0x140404 },
};

/** Arena kaydı: bölge `arena` kimliği → tanım. */
export const ARENAS: Record<ArenaId, ArenaDef> = {
  graveyard: ARENA_GRAVEYARD,
  dark_forest: ARENA_DARK_FOREST,
  dungeon: ARENA_DUNGEON,
  boss_arena: ARENA_BOSS,
};
