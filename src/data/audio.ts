/**
 * Ses verisi (Görev 16, TD-17): prosedürel sfx/müzik tanımları, olay → ses eşlemesi, sınırlama ve ayar
 * varsayılanları. Sesler `audio/synth.ts` ile çalışma anında sentezlenir (dış ses dosyası yok).
 */
import type { RarityId } from './items';
import type { ActiveSkillId } from './skills';
import type { ZoneId } from './zones';

export const SFX_IDS = [
  'hit', 'crit', 'hurt', 'death', 'heroDeath', 'heavy', 'roar',
  'cleave', 'shadowStrike', 'bloodDrain',
  'lootRare', 'lootLegendary', 'lootMythic', 'levelup',
  'reward',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

export const MUSIC_IDS = ['ash_village', 'dark_forest', 'forgotten_dungeon', 'boss_arena', 'boss'] as const;
export type MusicId = (typeof MUSIC_IDS)[number];

export type Wave = 'sine' | 'tri' | 'square' | 'saw' | 'noise';

/** Tek ses katmanı: dalga + zarf (doğrusal atak, tutma, üstel sönüm) + isteğe bağlı frekans süpürmesi/filtre. */
export interface ToneLayer {
  wave: Wave;
  /** Başlangıç frekansı (Hz); noise için yok sayılır. */
  freq?: number;
  /** Üstel süpürme hedefi (Hz). */
  freqEnd?: number;
  /** Süpürme süresi (ms); yoksa katmanın kalan süresi. */
  sweepMs?: number;
  delayMs?: number;
  attackMs: number;
  holdMs?: number;
  /** Üstel sönüm zaman sabiti (ms). */
  decayMs: number;
  gain: number;
  /** Tek kutuplu alçak/yüksek geçiren kesim frekansı (Hz). */
  lowpass?: number;
  highpass?: number;
}

export interface SfxDef {
  durationMs: number;
  layers: readonly ToneLayer[];
  /** Normalizasyon tepe seviyesi (0..1). */
  peak: number;
  /** Çalma kazancı (kanal kazancıyla çarpılır). */
  volume: number;
  /** Sınırlama: aynı anda en çok ses, ardışık iki çalma arası en az süre. */
  maxVoices: number;
  minIntervalMs: number;
  /** Çalma hızı rastgele sapması (± oran; tekrar yorgunluğu). */
  pitchJitter: number;
}

const bell = (f: number, delayMs: number, gain: number, decayMs: number): ToneLayer[] => [
  { wave: 'sine', freq: f, delayMs, attackMs: 2, decayMs, gain },
  { wave: 'sine', freq: f * 2.76, delayMs, attackMs: 2, decayMs: decayMs * 0.45, gain: gain * 0.45 },
  { wave: 'sine', freq: f * 5.4, delayMs, attackMs: 1, decayMs: decayMs * 0.22, gain: gain * 0.25 },
];

export const SFX: Record<SfxId, SfxDef> = {
  // Kahraman vuruşu: kısa filtreli gürültü patlaması + alçak darbe.
  hit: {
    durationMs: 180, peak: 0.85, volume: 0.55, maxVoices: 4, minIntervalMs: 45, pitchJitter: 0.08,
    layers: [
      { wave: 'noise', attackMs: 1, decayMs: 28, gain: 0.8, lowpass: 3200, highpass: 300 },
      { wave: 'sine', freq: 160, freqEnd: 70, sweepMs: 90, attackMs: 1, decayMs: 45, gain: 0.9 },
    ],
  },
  // Kritik: daha parlak patlama + metalik çınlama.
  crit: {
    durationMs: 420, peak: 0.9, volume: 0.7, maxVoices: 3, minIntervalMs: 70, pitchJitter: 0.05,
    layers: [
      { wave: 'noise', attackMs: 1, decayMs: 40, gain: 0.9, lowpass: 6000, highpass: 600 },
      { wave: 'sine', freq: 190, freqEnd: 60, sweepMs: 120, attackMs: 1, decayMs: 70, gain: 1 },
      ...bell(1320, 8, 0.35, 140),
    ],
  },
  // Kahraman hasar aldı: boğuk darbe.
  hurt: {
    durationMs: 220, peak: 0.8, volume: 0.45, maxVoices: 3, minIntervalMs: 60, pitchJitter: 0.08,
    layers: [
      { wave: 'noise', attackMs: 1, decayMs: 35, gain: 0.6, lowpass: 1200 },
      { wave: 'tri', freq: 110, freqEnd: 55, sweepMs: 150, attackMs: 2, decayMs: 70, gain: 1 },
    ],
  },
  // Düşman ölümü: alçalan hırıltı + kemik takırtısı.
  death: {
    durationMs: 600, peak: 0.8, volume: 0.5, maxVoices: 3, minIntervalMs: 80, pitchJitter: 0.1,
    layers: [
      { wave: 'saw', freq: 180, freqEnd: 45, sweepMs: 500, attackMs: 10, decayMs: 160, gain: 0.5, lowpass: 900 },
      { wave: 'noise', attackMs: 5, decayMs: 120, gain: 0.5, lowpass: 1800, highpass: 200 },
      { wave: 'noise', delayMs: 140, attackMs: 1, decayMs: 15, gain: 0.5, highpass: 1500 },
      { wave: 'noise', delayMs: 210, attackMs: 1, decayMs: 12, gain: 0.4, highpass: 1500 },
    ],
  },
  heroDeath: {
    durationMs: 1400, peak: 0.85, volume: 0.6, maxVoices: 1, minIntervalMs: 500, pitchJitter: 0,
    layers: [
      { wave: 'saw', freq: 220, freqEnd: 55, sweepMs: 1200, attackMs: 20, decayMs: 450, gain: 0.5, lowpass: 700 },
      { wave: 'sine', freq: 82, attackMs: 10, holdMs: 200, decayMs: 400, gain: 0.7 },
      { wave: 'noise', attackMs: 30, decayMs: 300, gain: 0.3, lowpass: 600 },
    ],
  },
  // Boss ağır vuruşu (Görev 13): derin gümbürtü.
  heavy: {
    durationMs: 700, peak: 0.95, volume: 0.75, maxVoices: 2, minIntervalMs: 200, pitchJitter: 0.04,
    layers: [
      { wave: 'sine', freq: 90, freqEnd: 32, sweepMs: 400, attackMs: 2, decayMs: 180, gain: 1 },
      { wave: 'noise', attackMs: 2, decayMs: 90, gain: 0.7, lowpass: 900 },
      { wave: 'noise', delayMs: 40, attackMs: 10, decayMs: 200, gain: 0.25, lowpass: 400 },
    ],
  },
  // Boss faz geçişi: kükreme (gürültü + iki testere, vibratolu süpürme yerine yavaş alçalma).
  roar: {
    durationMs: 1300, peak: 0.9, volume: 0.7, maxVoices: 1, minIntervalMs: 600, pitchJitter: 0.03,
    layers: [
      { wave: 'saw', freq: 140, freqEnd: 70, sweepMs: 1200, attackMs: 120, holdMs: 300, decayMs: 300, gain: 0.55, lowpass: 1100 },
      { wave: 'saw', freq: 147, freqEnd: 66, sweepMs: 1200, attackMs: 140, holdMs: 300, decayMs: 300, gain: 0.45, lowpass: 900 },
      { wave: 'noise', attackMs: 150, holdMs: 250, decayMs: 300, gain: 0.6, lowpass: 1400, highpass: 150 },
    ],
  },
  // Yetenekler (Görev 10): savuruş (gürültü süpürmesi), gölge (alçak vınlama), kan (nabız + damla).
  cleave: {
    durationMs: 450, peak: 0.85, volume: 0.6, maxVoices: 2, minIntervalMs: 120, pitchJitter: 0.05,
    layers: [
      { wave: 'noise', attackMs: 90, decayMs: 90, gain: 0.8, lowpass: 2600, highpass: 500 },
      { wave: 'sine', freq: 300, freqEnd: 120, sweepMs: 300, attackMs: 60, decayMs: 100, gain: 0.35 },
    ],
  },
  shadowStrike: {
    durationMs: 600, peak: 0.8, volume: 0.55, maxVoices: 2, minIntervalMs: 120, pitchJitter: 0.05,
    layers: [
      { wave: 'square', freq: 70, freqEnd: 140, sweepMs: 400, attackMs: 40, decayMs: 160, gain: 0.35, lowpass: 600 },
      { wave: 'noise', attackMs: 30, decayMs: 120, gain: 0.45, lowpass: 1500, highpass: 400 },
      { wave: 'sine', freq: 880, freqEnd: 440, sweepMs: 300, delayMs: 60, attackMs: 5, decayMs: 80, gain: 0.15 },
    ],
  },
  bloodDrain: {
    durationMs: 800, peak: 0.8, volume: 0.55, maxVoices: 2, minIntervalMs: 120, pitchJitter: 0.04,
    layers: [
      { wave: 'sine', freq: 65, attackMs: 5, decayMs: 70, gain: 0.9 },
      { wave: 'sine', freq: 65, delayMs: 220, attackMs: 5, decayMs: 70, gain: 0.7 },
      { wave: 'tri', freq: 520, freqEnd: 260, sweepMs: 500, delayMs: 80, attackMs: 80, decayMs: 200, gain: 0.25, lowpass: 1800 },
    ],
  },
  // Ganimet çanları (nadirlik arttıkça daha çok/parlak çan; GAME_DESIGN §3 rare+ sunumu).
  lootRare: {
    durationMs: 700, peak: 0.75, volume: 0.45, maxVoices: 2, minIntervalMs: 120, pitchJitter: 0,
    layers: [...bell(988, 0, 0.6, 220), ...bell(1319, 90, 0.5, 260)],
  },
  lootLegendary: {
    durationMs: 1200, peak: 0.8, volume: 0.55, maxVoices: 1, minIntervalMs: 250, pitchJitter: 0,
    layers: [...bell(784, 0, 0.55, 300), ...bell(988, 110, 0.5, 300), ...bell(1175, 220, 0.5, 380), ...bell(1568, 330, 0.4, 420)],
  },
  lootMythic: {
    durationMs: 1800, peak: 0.85, volume: 0.6, maxVoices: 1, minIntervalMs: 400, pitchJitter: 0,
    layers: [
      { wave: 'sine', freq: 98, attackMs: 200, holdMs: 400, decayMs: 400, gain: 0.5 },
      ...bell(659, 0, 0.5, 400), ...bell(831, 120, 0.5, 400), ...bell(988, 240, 0.5, 450), ...bell(1319, 360, 0.45, 520), ...bell(1661, 480, 0.35, 600),
    ],
  },
  // Seviye atlama: yükselen arpej (minör → majör çözülme).
  levelup: {
    durationMs: 1100, peak: 0.75, volume: 0.5, maxVoices: 1, minIntervalMs: 400, pitchJitter: 0,
    layers: [
      { wave: 'tri', freq: 392, delayMs: 0, attackMs: 4, decayMs: 160, gain: 0.5 },
      { wave: 'tri', freq: 494, delayMs: 110, attackMs: 4, decayMs: 160, gain: 0.5 },
      { wave: 'tri', freq: 587, delayMs: 220, attackMs: 4, decayMs: 180, gain: 0.5 },
      ...bell(784, 330, 0.55, 320),
    ],
  },
  // Ödül alma (Görev 17): iki kısa metalik "sikke" tıkı + parlak çan (giriş / günlük görev).
  reward: {
    durationMs: 900, peak: 0.75, volume: 0.5, maxVoices: 2, minIntervalMs: 150, pitchJitter: 0,
    layers: [
      { wave: 'square', freq: 2093, attackMs: 1, decayMs: 40, gain: 0.18, lowpass: 5000 },
      { wave: 'square', freq: 2637, delayMs: 70, attackMs: 1, decayMs: 45, gain: 0.16, lowpass: 5000 },
      ...bell(1047, 140, 0.55, 300),
      ...bell(1568, 230, 0.4, 340),
    ],
  },
};

/** Prosedürel ambiyans döngüsü: akor dizisi (pad) + bordun + rüzgâr + isteğe bağlı davul nabzı. */
export interface MusicDef {
  /** Döngü uzunluğu (sn). */
  seconds: number;
  /** Kök frekansı (Hz). */
  root: number;
  /** Akorlar (kökten yarım ton); döngü eşit parçalara bölünür. */
  chords: readonly (readonly number[])[];
  pad: { gain: number; partials: readonly number[]; detuneCents: number; lowpass: number; fadeSec: number; tremoloHz: number };
  drone: { gain: number; ratio: number };
  wind: { gain: number; lowpass: number; swellHz: number };
  pulse?: { bpm: number; gain: number; freq: number; decayMs: number; accentEvery: number };
  peak: number;
  volume: number;
}

export const MUSIC: Record<MusicId, MusicDef> = {
  // Kül Köyü: kasvetli re minör, yavaş.
  ash_village: {
    seconds: 16, root: 73.42, chords: [[0, 12, 15, 19], [0, 10, 13, 17], [0, 8, 12, 15], [0, 7, 10, 14]],
    pad: { gain: 0.32, partials: [1, 0.35, 0.12], detuneCents: 7, lowpass: 1400, fadeSec: 1.6, tremoloHz: 0.25 },
    drone: { gain: 0.3, ratio: 0.5 },
    wind: { gain: 0.12, lowpass: 700, swellHz: 0.125 },
    peak: 0.7, volume: 0.45,
  },
  // Karanlık Orman: la minör, daha çok rüzgâr, askıda akorlar.
  dark_forest: {
    seconds: 16, root: 55, chords: [[0, 12, 19, 22], [0, 10, 17, 20], [0, 12, 15, 19], [0, 8, 15, 19]],
    pad: { gain: 0.28, partials: [1, 0.3, 0.1], detuneCents: 10, lowpass: 1100, fadeSec: 2, tremoloHz: 0.2 },
    drone: { gain: 0.3, ratio: 1 },
    wind: { gain: 0.22, lowpass: 900, swellHz: 0.0625 },
    peak: 0.7, volume: 0.45,
  },
  // Unutulmuş Zindan: mi frig, yankılı alçak, yavaş nabız.
  forgotten_dungeon: {
    seconds: 16, root: 41.2, chords: [[0, 12, 13, 19], [0, 12, 15, 20], [0, 13, 17, 20], [0, 12, 15, 19]],
    pad: { gain: 0.3, partials: [1, 0.4, 0.15], detuneCents: 6, lowpass: 900, fadeSec: 1.8, tremoloHz: 0.15 },
    drone: { gain: 0.35, ratio: 1 },
    wind: { gain: 0.1, lowpass: 450, swellHz: 0.125 },
    pulse: { bpm: 60, gain: 0.25, freq: 55, decayMs: 160, accentEvery: 4 },
    peak: 0.7, volume: 0.45,
  },
  // Boss Arenası (Kül Tacı): ritüel; tritonlu akorlar + ağır davul.
  boss_arena: {
    seconds: 16, root: 49, chords: [[0, 6, 12, 15], [0, 7, 13, 18], [0, 6, 12, 15], [0, 8, 13, 17]],
    pad: { gain: 0.3, partials: [1, 0.5, 0.25], detuneCents: 12, lowpass: 1500, fadeSec: 1.2, tremoloHz: 0.5 },
    drone: { gain: 0.35, ratio: 0.5 },
    wind: { gain: 0.08, lowpass: 500, swellHz: 0.25 },
    pulse: { bpm: 90, gain: 0.45, freq: 50, decayMs: 140, accentEvery: 4 },
    peak: 0.75, volume: 0.5,
  },
  // Bölge boss aşamaları: gergin, hızlı nabız (8 sn döngü).
  boss: {
    seconds: 8, root: 55, chords: [[0, 6, 12, 15], [0, 7, 12, 13]],
    pad: { gain: 0.28, partials: [1, 0.5, 0.2], detuneCents: 10, lowpass: 1600, fadeSec: 0.8, tremoloHz: 1 },
    drone: { gain: 0.3, ratio: 0.5 },
    wind: { gain: 0.06, lowpass: 600, swellHz: 0.25 },
    pulse: { bpm: 120, gain: 0.5, freq: 55, decayMs: 110, accentEvery: 4 },
    peak: 0.75, volume: 0.5,
  },
};

/** Bölge → müzik (normal aşama / boss aşaması). */
export const ZONE_MUSIC: Record<ZoneId, { normal: MusicId; boss: MusicId }> = {
  ash_village: { normal: 'ash_village', boss: 'boss' },
  dark_forest: { normal: 'dark_forest', boss: 'boss' },
  forgotten_dungeon: { normal: 'forgotten_dungeon', boss: 'boss' },
  boss_arena: { normal: 'boss_arena', boss: 'boss_arena' },
};

export const SKILL_SFX: Record<ActiveSkillId, SfxId> = {
  cleave: 'cleave',
  shadowStrike: 'shadowStrike',
  bloodDrain: 'bloodDrain',
};

/** Ganimet nadirliği → çan (rare altı sessiz). */
export const LOOT_SFX: Partial<Record<RarityId, SfxId>> = {
  rare: 'lootRare',
  epic: 'lootRare',
  legendary: 'lootLegendary',
  mythic: 'lootMythic',
};

/** Ödül kaynağı → sfx (Görev 17). */
export const REWARD_SFX: Record<'login' | 'quest' | 'shop' | 'ad', SfxId> = {
  login: 'reward',
  quest: 'reward',
  shop: 'reward',
  ad: 'reward',
};

export const AUDIO_RULES = {
  /** Sentez örnekleme hızı (Hz). WebAudio bağlam hızına kendisi yeniden örnekler. */
  sampleRate: 24000,
  /** Müzik döngü kuyruğu: döngü sonu bu kadar uzatılıp başa çapraz geçişle karıştırılır (dikişsiz döngü). */
  loopTailSec: 2,
  /** Bölge müziği geçişi / boss müziğine geçiş (ms). */
  crossfadeMs: 2500,
  bossCrossfadeMs: 900,
  /** Bölge başına ses bütçesi (bayt, Float32; TECHNICAL_DECISIONS §4 < 5 MB). */
  zoneBudgetBytes: 5 * 1024 * 1024,
  /** Ayar değişikliğinden sonra kayıt gecikmesi (ms). */
  saveDebounceMs: 600,
} as const;

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
  muted: boolean;
}

export const AUDIO_DEFAULTS: AudioSettings = { master: 0.8, music: 0.6, sfx: 0.8, muted: false };
