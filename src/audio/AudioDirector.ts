/**
 * Ses yönetmeni (Görev 16): bus olaylarını dinler → sfx/müzik kararları → `AudioBackend`.
 * Sim'i okumaz, sim'e yazmaz. Arka uç soyut (test: sahte arka uç; tarayıcı: `WebAudioBackend`).
 */
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { HERO_UID } from '../sim/events';
import { AUDIO_RULES, LOOT_SFX, REWARD_SFX, SFX, SFX_IDS, SKILL_SFX, ZONE_MUSIC, type MusicId, type SfxId } from '../data/audio';
import type { ZoneId } from '../data/zones';
import { SfxLimiter, type LimitRule } from './limiter';
import { channelGains, type AudioSettings } from './settings';

export interface AudioBackend {
  /** Tek seferlik efekt; gain = tanımın çalma kazancı (kanal kazancı arka uçta uygulanır). */
  playSfx(id: SfxId, gain: number): void;
  /** Müzik parçasına `fadeMs` çapraz geçişle geç (null = sustur). */
  playMusic(id: MusicId | null, fadeMs: number): void;
  setGains(music: number, sfx: number): void;
  /** İsteğe bağlı: parçayı önceden (boşta) hazırla — bölgeye girince boss müziği. */
  prepare?(id: MusicId): void;
}

const limitRules = (): Record<SfxId, LimitRule> => {
  const r = {} as Record<SfxId, LimitRule>;
  for (const id of SFX_IDS) r[id] = { maxVoices: SFX[id].maxVoices, minIntervalMs: SFX[id].minIntervalMs, durationMs: SFX[id].durationMs };
  return r;
};

export class AudioDirector {
  readonly limiter = new SfxLimiter<SfxId>(limitRules());
  private readonly backend: AudioBackend;
  private readonly now: () => number;
  private offs: (() => void)[] = [];
  zone: ZoneId | null = null;
  boss = false;
  music: MusicId | null = null;
  private musicZone: ZoneId | null = null;
  /** Çalınan sfx sayısı (debug/smoke). */
  played = 0;

  constructor(backend: AudioBackend, now: () => number = () => performance.now()) {
    this.backend = backend;
    this.now = now;
  }

  connect(bus: EventBus<GameEvents>): void {
    this.disconnect();
    const on = <K extends keyof GameEvents>(k: K, fn: (p: GameEvents[K]) => void) => this.offs.push(bus.on(k, fn));
    on('combat:hit', (p) => {
      if (p.attacker === HERO_UID) this.sfx(p.crit ? 'crit' : 'hit');
      else if (p.target === HERO_UID) this.sfx('hurt');
    });
    on('combat:death', (p) => this.sfx(p.side === 'hero' ? 'heroDeath' : 'death'));
    on('combat:attack', (p) => {
      if (p.heavy) this.sfx('heavy');
    });
    on('boss:phase', () => this.sfx('roar'));
    on('skill:cast', (p) => this.sfx(SKILL_SFX[p.skill]));
    on('loot:drop', (p) => {
      const id = LOOT_SFX[p.item.rarity];
      if (id) this.sfx(id);
    });
    on('hero:levelup', () => this.sfx('levelup'));
    on('reward:claim', (p) => this.sfx(REWARD_SFX[p.source]));
    on('shop:buy', () => this.sfx('reward'));
    on('zone:enter', (p) => {
      this.zone = p.zone;
      this.boss = false;
      this.updateMusic();
      this.backend.prepare?.(ZONE_MUSIC[p.zone].boss);
    });
    on('stage:start', (p) => {
      this.boss = p.boss;
      this.updateMusic();
    });
  }

  disconnect(): void {
    for (const off of this.offs) off();
    this.offs = [];
  }

  /** Sınırlayıcıdan geçerse efekti çal. */
  sfx(id: SfxId): boolean {
    if (!this.limiter.tryPlay(id, this.now())) return false;
    this.played++;
    this.backend.playSfx(id, SFX[id].volume);
    return true;
  }

  /** Bölge + boss durumuna göre müzik seçimi. */
  static musicFor(zone: ZoneId | null, boss: boolean): MusicId | null {
    if (!zone) return null;
    const m = ZONE_MUSIC[zone];
    return boss ? m.boss : m.normal;
  }

  private updateMusic(): void {
    const next = AudioDirector.musicFor(this.zone, this.boss);
    if (next === this.music) return;
    // Bölge değişimi uzun, aynı bölgede boss'a giriş/çıkış kısa çapraz geçiş.
    const fade = this.zone !== this.musicZone ? AUDIO_RULES.crossfadeMs : AUDIO_RULES.bossCrossfadeMs;
    this.musicZone = this.zone;
    this.music = next;
    this.backend.playMusic(next, fade);
  }

  applySettings(s: AudioSettings): void {
    const g = channelGains(s);
    this.backend.setGains(g.music, g.sfx);
  }
}
