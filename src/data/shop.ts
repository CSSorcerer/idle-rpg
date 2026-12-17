/**
 * Mağaza verisi (Görev 18, GAME_DESIGN §6). Saf veri.
 * Elmas ürünleri gerçek; "gerçek para" ürünleri **mock** (ödeme yok, `PurchaseProvider` test modu — Görev 20'de
 * gerçek IAP eklentisi takılır). Reklam ödülü de mock (`AdProvider`).
 */
import type { RarityId } from './items';
import type { RewardDef } from './economy';

/** Elmasla alınan ürünler. */
export const DIAMOND_PRODUCT_IDS = ['chest', 'bagExpand', 'speed'] as const;
export type DiamondProductId = (typeof DIAMOND_PRODUCT_IDS)[number];

/** Gerçek para (mock) ürünleri. */
export const REAL_PRODUCT_IDS = ['membership', 'starter'] as const;
export type RealProductId = (typeof REAL_PRODUCT_IDS)[number];

/** Reklam ödülü türleri. */
export const AD_REWARD_IDS = ['diamonds', 'offlineDouble'] as const;
export type AdRewardId = (typeof AD_REWARD_IDS)[number];

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

export const SHOP_RULES = {
  /** Sandık: N eşya, nadirlik tabanı + üst nadirliklere kaydırma (boss düşmesi gibi). */
  chest: { price: 80, items: 3, minRarity: 'rare' as RarityId, weightMult: 2.2 },
  /** Envanter genişletme: +slots yuva, toplam ek en fazla maxBonus. */
  bagExpand: { price: 120, slots: 10, maxBonus: 40 },
  /** 2× savaş hızı: süre üst üste eklenir, kalan süre en fazla maxMs. */
  speed: { price: 40, mult: 2, durationMs: 30 * 60 * 1000, maxMs: 4 * HOUR },
  /** Aylık üyelik (mock): 30 gün, her gün alınabilen elmas, çevrimdışı sınırı 24 sa. */
  membership: { days: 30, dayMs: DAY, dailyDiamonds: 30, offlineCapMs: 24 * HOUR },
  /** Başlangıç paketi (mock, tek seferlik): elmas + altın (öldürme altını katı) + nadirlikte eşya. */
  starter: { reward: { diamonds: 300, goldKills: 400 } as RewardDef, itemRarity: 'epic' as RarityId, items: 1 },
  /** Reklam ödülü (mock, opsiyonel): günlük ortak sınır; elmas veya çevrimdışı ödülü 2×. */
  ads: { dailyLimit: 3, diamonds: 20, offlineMult: 2 },
  /** Mock sağlayıcı gecikmesi (ms) — gerçek akışı taklit eder. */
  mockDelayMs: { purchase: 700, ad: 1200 },
} as const;

/** Mock fiyat etiketleri (gösterim; tahsil yok). */
export const REAL_PRICE_LABEL: Record<RealProductId, string> = {
  membership: '₺49,99',
  starter: '₺29,99',
};
