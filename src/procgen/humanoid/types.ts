import type { Proportions } from './skeleton';

export type HelmetKind = 'great' | 'horned' | 'hood';
export type WeaponKind = 'greatsword' | 'axe';
export type HeadKind = 'human' | 'skull';

/** Humanoid karakter tanımı (veri: src/data/characters.ts). */
export interface HumanoidDef {
  id: string;
  head: HeadKind;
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
  };
}
