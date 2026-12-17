/** Sim'in yaydığı olaylar (Görev 4). `core/events.ts` GameEvents bunları içerir; render Görev 5'te dinler. */
import type { EnemyId } from '../data/enemies';
import type { SlotId } from '../data/items';
import type { ActiveSkillId } from '../data/skills';
import type { Item } from './items';
import type { ZoneId } from '../data/zones';

export type Side = 'hero' | 'enemy';
export type FailReason = 'hero-death' | 'boss-timeout';

/** Birim kimliği: kahraman = 0, düşmanlar spawn sırasıyla artan uid (1, 2, …). */
export const HERO_UID = 0;

export interface CombatEvents {
  /**
   * Yeni bölgeye girildi (Görev 11): bölge değişince `stage:start`'tan hemen önce bir kez. İlk aşamada
   * (yeni oyun / kayıt yükleme) prev = null.
   */
  'zone:enter': { zone: ZoneId; stage: number; prev: ZoneId | null };
  /** Aşama başladı (kahraman tam iyileşmiş). */
  'stage:start': { stage: number; boss: boolean; farming: boolean };
  'wave:start': { stage: number; wave: number; count: number; boss: boolean };
  /** Düşman sahneye girdi. slot = dalga içindeki sıra (0..). */
  'combat:spawn': { uid: number; enemyId: EnemyId; slot: number; maxHp: number; boss: boolean };
  /** Saldırı başladı; vuruş windupMs sonra (animasyon senkronu). heavy = boss fazının ağır vuruşu (Görev 13). */
  'combat:attack': { attacker: number; target: number; windupMs: number; heavy?: boolean };
  /** Vuruş isabet etti. hp = hedefin kalan HP'si. skill = yetenek vuruşuysa yetenek kimliği (Görev 10). */
  'combat:hit': { attacker: number; target: number; amount: number; crit: boolean; hp: number; skill?: ActiveSkillId };
  'combat:death': { uid: number; side: Side };
  /** Başarısızlık sonrası canlı düşman sahneden kaldırıldı (ölüm animasyonu yok). */
  'combat:despawn': { uid: number };
  /** Kahraman dalga arasında iyileşti / yeniden doğdu. */
  'hero:heal': { hp: number; maxHp: number };
  'wave:clear': { stage: number; wave: number };
  'stage:clear': { stage: number; boss: boolean };
  /**
   * Boss yeni faza geçti (Görev 13): HP eşiği aşıldı. phase 1 tabanlı faz sırası (0 = başlangıç fazı),
   * prev önceki faz (tek vuruşta birden çok eşik aşılabilir). roarMs boyunca boss saldırmaz.
   */
  'boss:phase': { uid: number; phase: number; prev: number; phases: number; hp: number; maxHp: number; roarMs: number };
  /** Aşama başarısız: kahraman öldü veya boss süresi doldu. nextStage = yeniden denenecek aşama. */
  'stage:fail': { stage: number; reason: FailReason; nextStage: number; /** Art arda ölümle bir alt aşamaya çekildi (Görev 22). */ retreat: boolean };
}

/** Düşen eşyanın akıbeti: kuşanıldı (otomatik kuşanma), çantaya kondu, çanta dolu → otomatik satıldı. */
export type DropOutcome = 'equipped' | 'stored' | 'sold';

/** Ganimet/envanter olayları (Görev 6). */
export interface LootEvents {
  /** Eşya düştü. source = düşmanın uid'i; aşama temizliği ödülünde 0 (HERO_UID). */
  'loot:drop': { source: number; item: Item; outcome: DropOutcome };
  /** Çanta/altın/taş değişti. */
  'inventory:changed': { count: number; capacity: number; gold: number; stones: number };
  /** Ekipman değişti (item null = çıkarıldı). cp = yeni kahraman CP'si. */
  'hero:equip': { slot: SlotId; item: Item | null; cp: number; maxHp: number };
  /** Eşya +1 geliştirildi (Görev 17: günlük görev sayacı). */
  'item:upgrade': { uid: number; plus: number };
}

/** İlerleme olayları (Görev 9). */
export interface ProgressEvents {
  /** XP kazanıldı (öldürme / çevrimdışı). xp = mevcut seviyedeki birikim, need = sonraki seviyeye gereken. */
  'hero:xp': { gained: number; xp: number; need: number; level: number };
  /** Seviye atlandı (tek seferde birden çok olabilir: level − prev). HP oranı korunur. */
  'hero:levelup': { level: number; prev: number; maxHp: number; hp: number; cp: number };
}

/** Yetenek olayları (Görev 10). */
export interface SkillEvents {
  /** Kahraman aktif yetenek kullandı; ilk vuruş windupMs sonra. targets = o andaki hedef uid'leri. */
  'skill:cast': { skill: ActiveSkillId; attacker: number; targets: number[]; windupMs: number };
  /** Yetenek ağacı değişti (öğren/sıfırla/yükle). points = harcanmamış puan. */
  'skills:changed': { points: number; cp: number; maxHp: number };
}

/** Ekonomi olayları (Görev 17). */
export interface EconomyEvents {
  /** Elmas bakiyesi değişti. */
  'economy:changed': { diamonds: number };
  /** Günlük görev ilerlemesi / gün dönümü / alma (UI yeniden okur). */
  'quests:changed': { day: number };
  /** Ödül alındı (giriş veya görev). */
  'reward:claim': { source: RewardSource; id: string; gold: number; stones: number; diamonds: number };
}

/** Ödül kaynağı: giriş, görev (Görev 17), mağaza (üyelik günlüğü / başlangıç paketi), reklam (Görev 18). */
export type RewardSource = 'login' | 'quest' | 'shop' | 'ad';

/** Mağaza olayları (Görev 18). */
export interface ShopEvents {
  /** Mağaza durumu değişti (üyelik, hız, reklam hakkı, yuva). */
  'shop:changed': Record<string, never>;
  /** Elmasla ürün alındı. items = sandıktan çıkan eşya sayısı. */
  'shop:buy': { id: 'chest' | 'bagExpand' | 'speed'; price: number; items: number };
}

export interface SimEvents extends CombatEvents, LootEvents, ProgressEvents, SkillEvents, EconomyEvents, ShopEvents {}

export type SimEmit = <K extends keyof SimEvents>(type: K, payload: SimEvents[K]) => void;
