import type { QuadProportions } from './skeleton';

/** Dört ayaklı canavar tanımı (veri: src/data/creatures.ts). */
export interface QuadrupedDef {
  id: string;
  proportions: QuadProportions;
  /** Geometri detay çarpanı (segment sayısı). 1 = varsayılan. */
  detail: number;
  /** Seed başına oran sapması (0..0.1). */
  variance: number;
  palette: {
    fur: number;
    furDark: number;
    bone: number;
    mouth: number;
    rune: number;
  };
  /** Seed'e göre seçilen alternatif kürk renkleri [fur, furDark]. Boşsa palette kullanılır. */
  furVariants?: readonly (readonly [number, number])[];
  /** Sırttaki kemik diken sayısı aralığı [min, max] (seed ile). */
  spineSpikes: readonly [number, number];
  /** Boyun yelesi tutam sayısı. */
  maneTufts: number;
}
