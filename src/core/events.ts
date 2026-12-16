import { EventBus } from './EventBus';
import type { QualityLevel } from '../render/QualitySettings';
import type { SimEvents } from '../sim/events';

/** Uygulama genelindeki olaylar. Render ↔ sim iletişimi buradan geçer. */
/** Savaş + ganimet olayları (combat:*, wave:*, stage:*, hero:*, loot:*, inventory:*) sim'den gelir: `sim/events.ts`. */
export interface GameEvents extends SimEvents {
  /** Sabit adım sim tick'i tamamlandı. */
  'sim:tick': { tick: number };
  /** Birikim üst sınırını aşan süre (ms) — çevrimdışı hesaba aktarılacak (TD-03). */
  'loop:overflow': { droppedMs: number };
  'quality:changed': { level: QualityLevel };
  /** Kamera sarsıntısı: strength trauma olarak eklenir (0..1; 0.3 hafif darbe, 0.6+ ağır). */
  'camera:shake': { strength: number };
}

export const bus = new EventBus<GameEvents>();
