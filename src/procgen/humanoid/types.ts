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
    /** Omuzluk boyutu (1 = normal) ve diken sayısı; `rim` = kubbe kenarında süs şeridi + deri kayış (aşama 4). */
    pauldrons?: { size: number; spikes: number; rim?: boolean };
    /**
     * Sırt pelerini (aşama 4): omuzdan boy (m), genişlik çarpanı, yırtık uç (0 = düz kenar, 1 = derin yırtık).
     * Kumaş; üst kısım göğüs, alt kısım omurga/kalça kemiğine yumuşak bağlı.
     */
    cape?: { length: number; width: number; tatter: number };
    /** Kemer altı katmanlı etek (aşama 4): boy (m), deri şerit sayısı, altında zincir etek. */
    skirt?: { length: number; strips: number; mail: boolean };
    /** Göğüs çapraz kayışı (aşama 4). */
    baldric?: boolean;
    /** Kemerde kese sayısı (aşama 4). */
    pouches?: number;
    /** Boyun koruması (aşama 4). */
    gorget?: boolean;
    /** Göğüslük ile kemer arası karın lamı sayısı (aşama 4). */
    lames?: number;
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
