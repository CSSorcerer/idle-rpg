/** Sim'in yaydığı olaylar (Görev 4). `core/events.ts` GameEvents bunları içerir; render Görev 5'te dinler. */
import type { EnemyId } from '../data/enemies';

export type Side = 'hero' | 'enemy';
export type FailReason = 'hero-death' | 'boss-timeout';

/** Birim kimliği: kahraman = 0, düşmanlar spawn sırasıyla artan uid (1, 2, …). */
export const HERO_UID = 0;

export interface CombatEvents {
  /** Aşama başladı (kahraman tam iyileşmiş). */
  'stage:start': { stage: number; boss: boolean; farming: boolean };
  'wave:start': { stage: number; wave: number; count: number; boss: boolean };
  /** Düşman sahneye girdi. slot = dalga içindeki sıra (0..). */
  'combat:spawn': { uid: number; enemyId: EnemyId; slot: number; maxHp: number; boss: boolean };
  /** Saldırı başladı; vuruş windupMs sonra (animasyon senkronu). */
  'combat:attack': { attacker: number; target: number; windupMs: number };
  /** Vuruş isabet etti. hp = hedefin kalan HP'si. */
  'combat:hit': { attacker: number; target: number; amount: number; crit: boolean; hp: number };
  'combat:death': { uid: number; side: Side };
  /** Başarısızlık sonrası canlı düşman sahneden kaldırıldı (ölüm animasyonu yok). */
  'combat:despawn': { uid: number };
  /** Kahraman dalga arasında iyileşti / yeniden doğdu. */
  'hero:heal': { hp: number; maxHp: number };
  'wave:clear': { stage: number; wave: number };
  'stage:clear': { stage: number; boss: boolean };
  /** Aşama başarısız: kahraman öldü veya boss süresi doldu. nextStage = yeniden denenecek aşama. */
  'stage:fail': { stage: number; reason: FailReason; nextStage: number };
}

export type SimEmit = <K extends keyof CombatEvents>(type: K, payload: CombatEvents[K]) => void;
