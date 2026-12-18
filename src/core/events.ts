import { EventBus } from './EventBus';
import type { QualityLevel } from '../render/QualitySettings';
import type { SimEvents } from '../sim/events';
import type { CameraCueId } from '../data/presentation';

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
  /** Kamera sinematik ipucu (Görev 15): (x, z) = odaklanılacak dünya noktası (isteğe bağlı). */
  'camera:cue': { cue: CameraCueId; x?: number; z?: number };
  /** Görsel kalite aşama 3: kısa ışık patlaması (yetenek vuruşu) — `Arena.flash`, nokta ışığı havuzundan ödünç. */
  'vfx:flash': { x: number; y: number; z: number; color: number };
}

export const bus = new EventBus<GameEvents>();
