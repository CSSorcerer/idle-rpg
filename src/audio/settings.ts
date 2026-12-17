/** Ses ayarları (Görev 16): doğrulama + kanal kazançları. Saf TS. */
import { AUDIO_DEFAULTS, type AudioSettings } from '../data/audio';

export type { AudioSettings };

const clamp01 = (x: unknown, d: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d);

/** Eksik/bozuk alanları varsayılanla doldur, sayıları 0..1'e sıkıştır. */
export function sanitizeAudio(x: unknown): AudioSettings {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Partial<Record<keyof AudioSettings, unknown>>;
  return {
    master: clamp01(o.master, AUDIO_DEFAULTS.master),
    music: clamp01(o.music, AUDIO_DEFAULTS.music),
    sfx: clamp01(o.sfx, AUDIO_DEFAULTS.sfx),
    muted: typeof o.muted === 'boolean' ? o.muted : AUDIO_DEFAULTS.muted,
  };
}

/** Kanal kazançları: sessizse 0, değilse ana × kanal. */
export function channelGains(s: AudioSettings): { music: number; sfx: number } {
  if (s.muted) return { music: 0, sfx: 0 };
  return { music: s.master * s.music, sfx: s.master * s.sfx };
}
