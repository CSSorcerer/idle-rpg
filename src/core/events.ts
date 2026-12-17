import { EventBus } from './EventBus';
import type { QualityLevel } from '../render/QualitySettings';

/** Uygulama genelindeki olaylar. Render ↔ sim iletişimi buradan geçer. */
export interface GameEvents {
  /** Sabit adım sim tick'i tamamlandı. */
  'sim:tick': { tick: number };
  /** Birikim üst sınırını aşan süre (ms) — çevrimdışı hesaba aktarılacak (TD-03). */
  'loop:overflow': { droppedMs: number };
  'quality:changed': { level: QualityLevel };
}

export const bus = new EventBus<GameEvents>();
