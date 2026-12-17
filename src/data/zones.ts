/**
 * Bölge verisi (Görev 11, GAME_DESIGN §7). Saf veri — Three.js import yok (sim + render okur).
 * Bölge = aşama aralığı + düşman listesi (roster) + aşama boss'u + arena kimliği + bölge stat çarpanı.
 * Değerler denge fazında (ROADMAP #21) ayarlanır.
 */
import type { EnemyId } from './enemies';

export type ZoneId = 'ash_village' | 'dark_forest' | 'forgotten_dungeon';
/** `data/arenas.ts` `ARENAS` anahtarı (render eşler; sim yalnızca kimliği taşır). */
export type ArenaId = 'graveyard' | 'dark_forest' | 'dungeon';

export interface ZoneBossDef {
  /** Boss için kullanılan düşman türü (gerçek boss modelleri Görev 13 — şimdilik ölçekli/renk varyantı). */
  enemy: EnemyId;
  /** Görünen ad (UI). */
  name: string;
  /** Stat çarpanları (aşama ölçeklemesi × bölge çarpanı × bunlar). */
  hpMult: number;
  atkMult: number;
  defMult: number;
  /** Görünüm: ölçek ve malzeme rengi çarpanı (sRGB hex; 0xffffff = değişmez). Yalnızca render okur. */
  view: { scale: number; tint: number };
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
      hpMult: 10,
      atkMult: 1.8,
      defMult: 1.4,
      view: { scale: 1.6, tint: 0xf0d8b8 },
    },
    arena: 'dungeon',
    scale: { hp: 1.2, atk: 1.1, def: 1.05 },
  },
];

/**
 * Son bölgeden sonrası (aşama > son bölgenin `lastStage`): son bölge tekrarlanır, aşama ölçeklemesi
 * sürer (sonsuz ilerleme; her `BOSS_RULES.every` aşamada son bölgenin boss'u). Yeni bölge eklenince
 * aralık otomatik kayar.
 */
export const ZONE_RULES = {
  afterLast: 'repeat-last' as const,
};

/** Bölge geçişi sunumu (render/UI): kararma, bekleme, açılma süreleri (ms) ve başlık kartı süresi. */
export const ZONE_TRANSITION = {
  fadeOutMs: 350,
  holdMs: 120,
  fadeInMs: 500,
  cardMs: 2600,
} as const;
