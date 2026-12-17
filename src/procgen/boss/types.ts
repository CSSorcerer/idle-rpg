import type { HumanoidDef } from '../humanoid/types';

/**
 * Büyük boss tanımı (Görev 13, ART_ASSETS §3 "dev" iskelet şablonu). Humanoid 19 kemikli iskeleti iri
 * oranlarla kullanır (kliplerle uyum + paylaşılan birleştirme); üstüne boss'a özgü parçalar eklenir.
 */
export interface BossDef extends HumanoidDef {
  /** Başı saran sivri taç: diken sayısı, en uzun diken boyu (m), bant yarıçapı (baş yarıçapı oranı). */
  crown: { spikes: number; height: number; band: number };
  /** Omuzlardan sarkan yırtık pelerin: boy (m), alt genişlik (omuz oranı), saçak sayısı, renk. */
  cloak: { length: number; flare: number; tatters: number; color: number };
  /** Kollarda / gövdede kor çatlakları (rune malzemesi) ve göğüste kor çekirdek. */
  embers: { cracks: number; core: number };
  /** İki elle de tutulabilecek dev satır (sağ el): bıçak boyu / genişliği (m), sırt dişi sayısı. */
  cleaver: { length: number; width: number; teeth: number };
}
