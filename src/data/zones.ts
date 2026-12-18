/**
 * Bölge verisi (Görev 11, GAME_DESIGN §7). Saf veri — Three.js import yok (sim + render okur).
 * Bölge = aşama aralığı + düşman listesi (roster) + aşama boss'u + arena kimliği + bölge stat çarpanı.
 * Değerler denge fazında (ROADMAP #21) ayarlanır.
 */
import type { EnemyId } from './enemies';

export type ZoneId = 'ash_village' | 'dark_forest' | 'forgotten_dungeon' | 'boss_arena';
/** `data/arenas.ts` `ARENAS` anahtarı (render eşler; sim yalnızca kimliği taşır). */
export type ArenaId = 'graveyard' | 'dark_forest' | 'dungeon' | 'boss_arena';

/**
 * Boss fazı (Görev 13): boss HP'si `at` oranına (≤) inince bu faza geçilir. Statlar boss'un taban
 * statlarına göre çarpılır (önceki fazlarla birikmez). Geçişte bekleyen saldırı iptal olur ve boss
 * `roarMs` boyunca saldırmaz (kükreme / PhaseChange klibi). `heavy`: fazdaki her `every`. saldırı ağır
 * vuruştur (hasar × `mult`, daha uzun `windupMs` — saldırı aralığından kısa olmalı).
 */
export interface BossPhaseDef {
  at: number;
  atk: number;
  speed: number;
  def: number;
  roarMs: number;
  heavy?: { every: number; mult: number; windupMs: number };
}

export interface ZoneBossDef {
  /** Boss için kullanılan düşman türü (bölge boss'ları mevcut türün ölçek/renk varyantı; Kül Tacı gerçek boss modeli, Görev 13). */
  enemy: EnemyId;
  /** Görünen ad (UI). */
  name: string;
  /** Stat çarpanları (aşama ölçeklemesi × bölge çarpanı × bunlar). */
  hpMult: number;
  atkMult: number;
  defMult: number;
  /**
   * Görünüm: ölçek ve malzeme rengi çarpanı (sRGB hex; 0xffffff = değişmez), isteğe bağlı `back` = yuvadan geride
   * durma mesafesi (m; yoksa `COMBAT_VIEW.boss.backOffset`). Yalnızca render okur.
   */
  view: { scale: number; tint: number; back?: number };
  /** Fazlar (HP eşiği azalan sırada). Boşsa tek fazlı. */
  phases: readonly BossPhaseDef[];
}

export interface ZoneDef {
  id: ZoneId;
  name: string;
  /** Kapsanan aşamalar (dahil). Bölgeler ardışık ve boşluksuz olmalı. */
  firstStage: number;
  lastStage: number;
  /** Dalga düşmanları (`rng.pick` — tekrar eden kimlik ağırlık verir). */
  roster: readonly EnemyId[];
  boss: ZoneBossDef;
  arena: ArenaId;
  /** Bölge stat çarpanı (aşama bileşik büyümesinin üstüne). */
  scale: { hp: number; atk: number; def: number };
}

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'ash_village',
    name: 'Kül Köyü',
    firstStage: 1,
    lastStage: 10,
    roster: ['skeleton_warrior', 'grave_soldier', 'dire_wolf'],
    boss: {
      enemy: 'grave_soldier',
      name: 'Çürük Muhafız',
      hpMult: 8,
      atkMult: 1.6,
      defMult: 1.3,
      view: { scale: 1.35, tint: 0xd8c8a8 },
      phases: [{ at: 0.5, atk: 1.15, speed: 1.1, def: 1, roarMs: 900 }],
    },
    arena: 'graveyard',
    scale: { hp: 1, atk: 1, def: 1 },
  },
  {
    id: 'dark_forest',
    name: 'Karanlık Orman',
    firstStage: 11,
    lastStage: 20,
    roster: ['dire_wolf', 'dire_wolf', 'skeleton_warrior', 'grave_soldier'],
    boss: {
      enemy: 'skeleton_warrior',
      name: 'Dal Cadısı',
      hpMult: 9,
      atkMult: 1.7,
      defMult: 1.3,
      view: { scale: 1.45, tint: 0x9fd0a0 },
      phases: [{ at: 0.5, atk: 1.2, speed: 1.15, def: 1, roarMs: 900 }],
    },
    arena: 'dark_forest',
    scale: { hp: 1.1, atk: 1.05, def: 1 },
  },
  {
    id: 'forgotten_dungeon',
    name: 'Unutulmuş Zindan',
    firstStage: 21,
    lastStage: 30,
    roster: ['skeleton_warrior', 'skeleton_warrior', 'grave_soldier', 'dire_wolf'],
    boss: {
      enemy: 'skeleton_warrior',
      name: 'Kemik Lordu',
      hpMult: 7,
      atkMult: 1.8,
      defMult: 1.4,
      view: { scale: 1.6, tint: 0xf0d8b8 },
      phases: [
        { at: 0.6, atk: 1.15, speed: 1.1, def: 1, roarMs: 900 },
        { at: 0.3, atk: 1.3, speed: 1.2, def: 0.9, roarMs: 900, heavy: { every: 3, mult: 1.6, windupMs: 800 } },
      ],
    },
    arena: 'dungeon',
    scale: { hp: 1.2, atk: 1.1, def: 1.05 },
  },
];

/**
 * Boss Arenası (Görev 13, GAME_DESIGN §7 "özel"): ritüel arena, kırmızı ay; boss **Kül Tacı** (gerçek
 * prosedürel boss modeli, 3 faz). **Karar:** bölge zincirinin dışında — son bölgeden sonraki her boss
 * aşamasında (40, 50, …; `ZONE_RULES.bossArenaAfterLast`) savaşılır; aradaki aşamalar son bölgenin
 * tekrarıdır. Bölge boss'ları (10/20/30) kendi arenalarında kalır. `firstStage` = ilk Boss Arenası aşaması;
 * `lastStage` anlamsız (tekrarlı), roster kullanılmaz. `ZONES` dizisinde değildir (ardışık aralık kuralı).
 */
export const BOSS_ARENA_ZONE: ZoneDef = {
  id: 'boss_arena',
  name: 'Boss Arenası',
  firstStage: 40,
  lastStage: 40,
  roster: ['skeleton_warrior'],
  boss: {
    enemy: 'ash_crown',
    name: 'Kül Tacı',
    hpMult: 9,
    atkMult: 1.5,
    defMult: 1.3,
    view: { scale: 2.6, tint: 0xffffff, back: 2.6 },
    phases: [
      { at: 0.7, atk: 1.2, speed: 1.1, def: 1, roarMs: 1400, heavy: { every: 3, mult: 1.8, windupMs: 950 } },
      { at: 0.35, atk: 1.4, speed: 1.3, def: 0.85, roarMs: 1400, heavy: { every: 2, mult: 2, windupMs: 950 } },
    ],
  },
  arena: 'boss_arena',
  scale: { hp: 1.2, atk: 1.1, def: 1.05 },
};

/**
 * Son bölgeden sonrası (aşama > son bölgenin `lastStage`): son bölge tekrarlanır, aşama ölçeklemesi
 * sürer (sonsuz ilerleme; her `BOSS_RULES.every` aşamada son bölgenin boss'u). Yeni bölge eklenince
 * aralık otomatik kayar.
 */
export const ZONE_RULES = {
  afterLast: 'repeat-last' as const,
  /** true → son bölgeden sonraki boss aşamaları Boss Arenası'nda (Kül Tacı). */
  bossArenaAfterLast: true,
};

/** Bölge geçişi sunumu (render/UI): kararma, bekleme, açılma süreleri (ms) ve başlık kartı süresi. */
export const ZONE_TRANSITION = {
  fadeOutMs: 350,
  holdMs: 120,
  fadeInMs: 500,
  cardMs: 2600,
} as const;
