import type { Proportions } from './skeleton';

export type HelmetKind = 'great' | 'horned' | 'hood';
export type WeaponKind = 'greatsword' | 'axe' | 'sword';
export type HeadKind = 'human' | 'skull';

/** Humanoid karakter tanımı (veri: src/data/characters.ts). */
/** Gövde yapısı: 'flesh' = kaslı/giyimli, 'bone' = iskelet (kemik uzuvlar, kaburga kafesi). */
export type BodyKind = 'flesh' | 'bone';

/** Seed başına ekipman/renk seçimi (ART_ASSETS §3.4). */
export interface Loadout {
  weapons?: readonly WeaponKind[];
  helmets?: readonly (HelmetKind | 'none')[];
  /** Sol kolda kalkan olasılığı (0..1). */
  shieldChance?: number;
  /** Omuzluk bulunma olasılığı (0..1); yoksa armor.pauldrons olduğu gibi. */
  pauldronChance?: number;
  clothColors?: readonly number[];
}

export interface HumanoidDef {
  id: string;
  head: HeadKind;
  /** Varsayılan 'flesh'. */
  body?: BodyKind;
  loadout?: Loadout;
  proportions: Proportions;
  /** Geometri detay çarpanı (segment sayısı). 1 = varsayılan. */
  detail: number;
  /** Seed başına oran sapması (0..0.1). */
  variance: number;
  palette: {
    skin: number;
    cloth: number;
    leather: number;
    metal: number;
    trim: number;
    rune: number;
  };
  armor: {
    helmet?: HelmetKind;
    /** Omuzluk boyutu (1 = normal) ve diken sayısı. */
    pauldrons?: { size: number; spikes: number };
    chest?: boolean;
    belt?: boolean;
    tassets?: boolean;
    gauntlets?: boolean;
    boots?: boolean;
    weapon?: WeaponKind;
    /** Sol önkolda yuvarlak kalkan. */
    shield?: boolean;
  };
}
