import { describe, expect, it } from 'vitest';
import {
  AUDIO_DEFAULTS, AUDIO_RULES, LOOT_SFX, MUSIC, MUSIC_IDS, SFX, SFX_IDS, ZONE_MUSIC, type MusicId, type SfxId,
} from '../../src/data/audio';
import { ZONES } from '../../src/data/zones';
import { bytesOf, peakOf, renderMusic, renderSfx, rmsOf } from '../../src/audio/synth';
import { SfxLimiter } from '../../src/audio/limiter';
import { AudioDirector, type AudioBackend } from '../../src/audio/AudioDirector';
import { channelGains, sanitizeAudio } from '../../src/audio/settings';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { HERO_UID } from '../../src/sim/events';
import type { Item } from '../../src/sim/items';
import type { RarityId } from '../../src/data/items';
import { MIGRATIONS, parseSave, SAVE_VERSION, SaveError } from '../../src/save/schema';
import { snapshot } from '../../src/save/serialize';
import { SaveManager } from '../../src/save/SaveManager';
import { memoryStore } from '../../src/save/storage';
import { Combat } from '../../src/sim/Combat';

const SR = AUDIO_RULES.sampleRate;

describe('sfx sentezi', () => {
  it.each(SFX_IDS)('%s: süre, tepe seviyesi, sessiz değil, tıksız başlangıç/bitiş', (id) => {
    const def = SFX[id];
    const b = renderSfx(def);
    expect(b.length).toBe(Math.round((def.durationMs * SR) / 1000));
    expect(b.every(Number.isFinite)).toBe(true);
    expect(peakOf(b)).toBeCloseTo(def.peak, 5);
    expect(peakOf(b)).toBeLessThan(1);
    expect(rmsOf(b)).toBeGreaterThan(0.02);
    expect(Math.abs(b[0]!)).toBeLessThan(0.05);
    expect(Math.abs(b[b.length - 1]!)).toBeLessThan(1e-3);
  });

  it('deterministik (aynı seed → aynı örnekler)', () => {
    expect(renderSfx(SFX.death, SR, 7)).toEqual(renderSfx(SFX.death, SR, 7));
    expect(renderSfx(SFX.hit, SR, 1)).not.toEqual(renderSfx(SFX.hit, SR, 2));
  });

  it('kritik normal vuruştan uzun ve daha yüksek çalınır; ganimet çanı nadirlikle uzar', () => {
    expect(SFX.crit.durationMs).toBeGreaterThan(SFX.hit.durationMs);
    expect(SFX.crit.volume).toBeGreaterThan(SFX.hit.volume);
    expect(SFX.lootLegendary.durationMs).toBeGreaterThan(SFX.lootRare.durationMs);
    expect(SFX.lootMythic.durationMs).toBeGreaterThan(SFX.lootLegendary.durationMs);
  });
});

describe('müzik sentezi', () => {
  const cache = new Map<MusicId, Float32Array>();
  const music = (id: MusicId) => {
    if (!cache.has(id)) cache.set(id, renderMusic(MUSIC[id]));
    return cache.get(id)!;
  };

  it.each(MUSIC_IDS)('%s: döngü süresi, tepe seviyesi, dikişsiz döngü', (id) => {
    const def = MUSIC[id];
    const t0 = performance.now();
    const b = music(id);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
    expect(b.length).toBe(Math.round(def.seconds * SR));
    expect(b.every(Number.isFinite)).toBe(true);
    expect(peakOf(b)).toBeCloseTo(def.peak, 5);
    expect(rmsOf(b)).toBeGreaterThan(0.05);
    // Dikiş: son → ilk örnek geçişi, döngü içindeki tipik ardışık farktan büyük değil.
    let maxStep = 0;
    for (let i = 1; i < b.length; i++) maxStep = Math.max(maxStep, Math.abs(b[i]! - b[i - 1]!));
    expect(Math.abs(b[0]! - b[b.length - 1]!)).toBeLessThanOrEqual(maxStep);
  });

  it('bölge başına ses belleği < 5 MB (bölge + boss müziği + tüm sfx)', () => {
    const sfxBytes = SFX_IDS.reduce((a, id) => a + bytesOf(Math.round((SFX[id].durationMs * SR) / 1000)), 0);
    for (const z of ZONES) {
      const m = ZONE_MUSIC[z.id];
      const ids = new Set<MusicId>([m.normal, m.boss]);
      let bytes = sfxBytes;
      for (const id of ids) bytes += bytesOf(Math.round(MUSIC[id].seconds * SR));
      expect(bytes).toBeLessThan(AUDIO_RULES.zoneBudgetBytes);
    }
  });

  it('her bölgenin müziği var ve bölgeler farklı', () => {
    for (const z of ZONES) expect(MUSIC[ZONE_MUSIC[z.id].normal]).toBeDefined();
    const normals = ZONES.map((z) => ZONE_MUSIC[z.id].normal);
    expect(new Set(normals).size).toBe(normals.length);
  });
});

describe('sfx sınırlayıcı', () => {
  const rules = { a: { maxVoices: 2, minIntervalMs: 50, durationMs: 300 } };

  it('aynı karede çok olay → en az aralık', () => {
    const l = new SfxLimiter(rules);
    expect([0, 0, 0, 0].map((t) => l.tryPlay('a', t))).toEqual([true, false, false, false]);
    expect(l.dropped).toBe(3);
  });

  it('eşzamanlı ses sınırı + biten sesler yer açar', () => {
    const l = new SfxLimiter(rules);
    expect(l.tryPlay('a', 0)).toBe(true);
    expect(l.tryPlay('a', 60)).toBe(true);
    expect(l.active('a', 100)).toBe(2);
    expect(l.tryPlay('a', 120)).toBe(false); // 2 ses çalıyor
    expect(l.tryPlay('a', 301)).toBe(true); // ilki bitti
    expect(l.active('a', 301)).toBe(2);
  });
});

class FakeBackend implements AudioBackend {
  sfx: SfxId[] = [];
  music: { id: MusicId | null; fadeMs: number }[] = [];
  gains = { music: -1, sfx: -1 };
  playSfx(id: SfxId, gain: number): void {
    expect(gain).toBe(SFX[id].volume);
    this.sfx.push(id);
  }
  playMusic(id: MusicId | null, fadeMs: number): void {
    this.music.push({ id, fadeMs });
  }
  setGains(music: number, sfx: number): void {
    this.gains = { music, sfx };
  }
}

function setup() {
  const bus = new EventBus<GameEvents>();
  const be = new FakeBackend();
  let now = 0;
  const d = new AudioDirector(be, () => now);
  d.connect(bus);
  return { bus, be, d, tick: (ms = 1000) => (now += ms) };
}

const item = (rarity: RarityId) => ({ rarity }) as Item;

describe('olay → sfx eşlemesi', () => {
  it('vuruş/kritik/hasar/ölüm/ağır/faz/yetenek/ganimet/seviye', () => {
    const { bus, be, tick } = setup();
    const t = () => tick();
    bus.emit('combat:hit', { attacker: HERO_UID, target: 3, amount: 5, crit: false, hp: 1 }); t();
    bus.emit('combat:hit', { attacker: HERO_UID, target: 3, amount: 9, crit: true, hp: 1 }); t();
    bus.emit('combat:hit', { attacker: 3, target: HERO_UID, amount: 2, crit: false, hp: 50 }); t();
    bus.emit('combat:death', { uid: 3, side: 'enemy' }); t();
    bus.emit('combat:death', { uid: 0, side: 'hero' }); t();
    bus.emit('combat:attack', { attacker: 4, target: 0, windupMs: 300 }); t(); // ağır değil → ses yok
    bus.emit('combat:attack', { attacker: 4, target: 0, windupMs: 900, heavy: true }); t();
    bus.emit('boss:phase', { uid: 4, phase: 1, prev: 0, phases: 3, hp: 50, maxHp: 100, roarMs: 800 }); t();
    for (const skill of ['cleave', 'shadowStrike', 'bloodDrain'] as const) {
      bus.emit('skill:cast', { skill, attacker: 0, targets: [1], windupMs: 200 }); t();
    }
    for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const) {
      bus.emit('loot:drop', { source: 1, item: item(r), outcome: 'stored' }); t();
    }
    bus.emit('hero:levelup', { level: 2, prev: 1, maxHp: 10, hp: 10, cp: 1 }); t();
    bus.emit('reward:claim', { source: 'login', id: 'day1', gold: 1, stones: 0, diamonds: 0 }); t();
    bus.emit('reward:claim', { source: 'quest', id: 'slayer', gold: 1, stones: 0, diamonds: 5 });
    expect(be.sfx).toEqual([
      'hit', 'crit', 'hurt', 'death', 'heroDeath', 'heavy', 'roar', 'cleave', 'shadowStrike', 'bloodDrain',
      'lootRare', 'lootRare', 'lootLegendary', 'lootMythic', 'levelup', 'reward', 'reward',
    ]);
    expect(LOOT_SFX.common).toBeUndefined();
  });

  it('aynı karede 20 vuruş → sınırlanır; zaman ilerleyince yine çalar', () => {
    const { bus, be, d, tick } = setup();
    for (let i = 0; i < 20; i++) bus.emit('combat:hit', { attacker: HERO_UID, target: 1 + i, amount: 1, crit: false, hp: 0 });
    expect(be.sfx.length).toBe(1);
    expect(d.limiter.dropped).toBe(19);
    tick(SFX.hit.minIntervalMs);
    bus.emit('combat:hit', { attacker: HERO_UID, target: 1, amount: 1, crit: false, hp: 0 });
    expect(be.sfx.length).toBe(2);
  });

  it('disconnect sonrası olay dinlenmez', () => {
    const { bus, be, d } = setup();
    d.disconnect();
    bus.emit('hero:levelup', { level: 2, prev: 1, maxHp: 10, hp: 10, cp: 1 });
    expect(be.sfx).toEqual([]);
  });
});

describe('bölge → müzik + çapraz geçiş', () => {
  it('bölge girişi, boss aşaması, bölge değişimi, Boss Arenası', () => {
    const { bus, be } = setup();
    bus.emit('zone:enter', { zone: 'ash_village', stage: 1, prev: null });
    bus.emit('stage:start', { stage: 1, boss: false, farming: false });
    bus.emit('stage:start', { stage: 2, boss: false, farming: false }); // aynı parça → çağrı yok
    bus.emit('stage:start', { stage: 10, boss: true, farming: false });
    bus.emit('stage:start', { stage: 9, boss: false, farming: true }); // boss başarısız → geri
    bus.emit('stage:start', { stage: 10, boss: true, farming: false });
    bus.emit('zone:enter', { zone: 'dark_forest', stage: 11, prev: 'ash_village' });
    bus.emit('stage:start', { stage: 11, boss: false, farming: false });
    bus.emit('zone:enter', { zone: 'boss_arena', stage: 40, prev: 'forgotten_dungeon' });
    bus.emit('stage:start', { stage: 40, boss: true, farming: false });
    const L = AUDIO_RULES.crossfadeMs, S = AUDIO_RULES.bossCrossfadeMs;
    expect(be.music).toEqual([
      { id: 'ash_village', fadeMs: L },
      { id: 'boss', fadeMs: S },
      { id: 'ash_village', fadeMs: S },
      { id: 'boss', fadeMs: S },
      { id: 'dark_forest', fadeMs: L },
      { id: 'boss_arena', fadeMs: L },
    ]);
    expect(S).toBeLessThan(L);
  });

  it('musicFor: bölgesiz → null; boss → bölgenin boss parçası', () => {
    expect(AudioDirector.musicFor(null, false)).toBeNull();
    expect(AudioDirector.musicFor('dark_forest', true)).toBe('boss');
    expect(AudioDirector.musicFor('forgotten_dungeon', false)).toBe('forgotten_dungeon');
  });

  it('gerçek savaş akışı: ilk tick bölge müziği + sfx çalar', () => {
    const { bus, be, d, tick } = setup();
    const c = new Combat({ seed: 3, emit: (k, p) => bus.emit(k, p as never) });
    for (let i = 0; i < 600; i++) {
      c.step();
      tick(c.stepMs);
    }
    expect(be.music[0]).toEqual({ id: 'ash_village', fadeMs: AUDIO_RULES.crossfadeMs });
    expect(d.played).toBeGreaterThan(10);
    expect(be.sfx).toContain('hit');
    expect(be.sfx).toContain('death');
  });
});

describe('ses ayarları + kayıt', () => {
  it('kanal kazançları + sessiz', () => {
    const { be, d } = setup();
    d.applySettings({ master: 0.5, music: 0.4, sfx: 1, muted: false });
    expect(be.gains.music).toBeCloseTo(0.2);
    expect(be.gains.sfx).toBeCloseTo(0.5);
    d.applySettings({ master: 1, music: 1, sfx: 1, muted: true });
    expect(be.gains).toEqual({ music: 0, sfx: 0 });
    expect(channelGains(AUDIO_DEFAULTS).music).toBeGreaterThan(0);
  });

  it('sanitizeAudio: eksik/bozuk → varsayılan, aralık dışı → 0..1', () => {
    expect(sanitizeAudio(undefined)).toEqual(AUDIO_DEFAULTS);
    expect(sanitizeAudio({ master: 2, music: -1, sfx: 'x', muted: 1 })).toEqual({ master: 1, music: 0, sfx: AUDIO_DEFAULTS.sfx, muted: false });
  });

  it('kayıt v4: ayarlar gidip gelir; v3 → v4 varsayılan ayar; bozuk ayar reddedilir', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(4);
    expect(MIGRATIONS.length).toBe(SAVE_VERSION);
    const c = new Combat({ seed: 5, loot: false });
    const audio = { master: 0.3, music: 0, sfx: 0.75, muted: true };
    const s = snapshot(c, 10, { audio });
    expect(parseSave(JSON.stringify(s)).settings.audio).toEqual(audio);

    const v3 = { ...s, version: 3 } as Record<string, unknown>;
    delete v3.settings;
    const m = parseSave(JSON.stringify(v3));
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.settings.audio).toEqual(AUDIO_DEFAULTS);

    const bad = (settings: unknown) => () => parseSave(JSON.stringify({ ...s, settings }));
    expect(bad(undefined)).toThrow(SaveError);
    expect(bad({ audio: { ...audio, music: 1.5 } })).toThrow(SaveError);
    expect(bad({ audio: { ...audio, muted: 'no' } })).toThrow(SaveError);
  });

  it('SaveManager ayar kaynağını yazar', async () => {
    const sm = new SaveManager(memoryStore(), () => 99);
    const audio = { master: 0.5, music: 0.5, sfx: 0.5, muted: false };
    sm.settings = () => ({ audio });
    const c = new Combat({ seed: 5, loot: false });
    const d = await sm.saveNow(c);
    expect(d!.settings.audio).toEqual(audio);
    expect((await sm.load()).save!.settings.audio).toEqual(audio);
  });
});
