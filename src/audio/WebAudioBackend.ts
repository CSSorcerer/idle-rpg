/**
 * WebAudio arka ucu (Görev 16, TD-17): Howler yerine doğrudan Web Audio API.
 * - Mobil otomatik oynatma kilidi: AudioContext ilk dokunuş/tuşta kurulur + `resume()`.
 * - Sekme gizlenince bağlam askıya alınır (müzik + sfx susar), görünür olunca sürer.
 * - Sesler `synth.ts` ile ilk kullanımda sentezlenip AudioBuffer olarak önbelleklenir.
 * Grafik: kaynak → (parça/ses kazancı) → müzik|sfx kanalı → ana → hedef.
 */
import { AUDIO_RULES, MUSIC, SFX, type MusicId, type SfxId } from '../data/audio';
import type { AudioBackend } from './AudioDirector';
import { renderMusic, renderSfx } from './synth';

type Ctx = AudioContext;
interface Track {
  id: MusicId;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export type AudioState = 'locked' | AudioContextState;

const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'keydown', 'click'] as const;

export class WebAudioBackend implements AudioBackend {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  /** Bağlamdan önce (boşta) sentezlenmiş örnekler: ilk dokunuşta/bölge geçişinde takılmayı azaltır. */
  private readonly pcm = new Map<string, Float32Array<ArrayBuffer>>();
  private track: Track | null = null;
  private wanted: { id: MusicId | null; fadeMs: number } = { id: null, fadeMs: 0 };
  private gains = { music: 1, sfx: 1 };
  private readonly win: Window;
  private offs: (() => void)[] = [];
  /** Sentezlenen örnek sayısı toplamı (bellek ölçümü, debug). */
  samples = 0;
  /** Son müzik sentezi süresi (ms, debug). */
  lastSynthMs = 0;

  constructor(win: Window = window) {
    this.win = win;
    const unlock = (): void => this.unlock();
    for (const e of UNLOCK_EVENTS) win.addEventListener(e, unlock, { capture: true, passive: true });
    this.offs.push(() => {
      for (const e of UNLOCK_EVENTS) win.removeEventListener(e, unlock, { capture: true });
    });
    const onVis = (): void => this.onVisibility();
    win.document.addEventListener('visibilitychange', onVis);
    win.addEventListener('pagehide', onVis);
    win.addEventListener('pageshow', onVis);
    this.offs.push(
      () => win.document.removeEventListener('visibilitychange', onVis),
      () => win.removeEventListener('pagehide', onVis),
      () => win.removeEventListener('pageshow', onVis),
    );
  }

  get state(): AudioState {
    return this.ctx ? this.ctx.state : 'locked';
  }

  get currentMusic(): MusicId | null {
    return this.track?.id ?? null;
  }

  get bytes(): number {
    return this.samples * 4;
  }

  /** İlk kullanıcı etkileşiminde bağlamı kur / sürdür. */
  unlock(): void {
    if (!this.ctx) {
      const C = (this.win as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
        ?? (this.win as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      const ctx = new C();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.musicBus.gain.value = this.gains.music;
      this.sfxBus.gain.value = this.gains.sfx;
      if (this.wanted.id) this.startMusic(this.wanted.id, 0);
    }
    if (this.ctx.state === 'suspended' && !this.win.document.hidden) void this.ctx.resume().catch(() => {});
  }

  private onVisibility(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.win.document.hidden) {
      if (ctx.state === 'running') void ctx.suspend().catch(() => {});
    } else if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  }

  private buffer(key: string, make: () => Float32Array<ArrayBuffer>): AudioBuffer {
    let b = this.buffers.get(key);
    if (!b) {
      const data = this.pcm.get(key) ?? make();
      this.pcm.delete(key);
      b = this.ctx!.createBuffer(1, data.length, AUDIO_RULES.sampleRate);
      b.copyToChannel(data, 0);
      this.samples += data.length;
      this.buffers.set(key, b);
    }
    return b;
  }

  playSfx(id: SfxId, gain: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.gains.sfx <= 0) return;
    const def = SFX[id];
    const src = ctx.createBufferSource();
    src.buffer = this.buffer(`sfx:${id}`, () => renderSfx(def));
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * def.pitchJitter;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.sfxBus!);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
    src.start();
  }

  playMusic(id: MusicId | null, fadeMs: number): void {
    this.wanted = { id, fadeMs };
    if (!this.ctx) {
      if (id) this.prerender(id);
      return;
    }
    this.startMusic(id, fadeMs);
  }

  /** Müzik parçasını boşta sentezle (henüz bağlam yokken veya sonraki parça için). */
  prepare(id: MusicId): void {
    this.prerender(id);
  }

  prerender(id: MusicId): void {
    const key = `music:${id}`;
    if (this.pcm.has(key) || this.buffers.has(key)) return;
    const w = this.win as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const run = (): void => {
      if (this.pcm.has(key) || this.buffers.has(key)) return;
      const t0 = performance.now();
      const data = renderMusic(MUSIC[id]);
      this.lastSynthMs = performance.now() - t0;
      if (this.ctx) this.buffer(key, () => data);
      else this.pcm.set(key, data);
    };
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 3000 });
    else this.win.setTimeout(run, 50);
  }

  private startMusic(id: MusicId | null, fadeMs: number): void {
    const ctx = this.ctx!;
    if (this.track?.id === id) return;
    const t = ctx.currentTime;
    const fade = Math.max(0.01, fadeMs / 1000);
    const old = this.track;
    if (old) {
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + fade);
      old.src.stop(t + fade + 0.05);
      old.src.onended = () => {
        old.src.disconnect();
        old.gain.disconnect();
      };
    }
    this.track = null;
    if (!id) return;
    const def = MUSIC[id];
    const t0 = performance.now();
    const buf = this.buffer(`music:${id}`, () => renderMusic(def));
    this.lastSynthMs = performance.now() - t0;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(def.volume, t + fade);
    src.connect(g).connect(this.musicBus!);
    src.start(t);
    this.track = { id, src, gain: g };
  }

  setGains(music: number, sfx: number): void {
    this.gains = { music, sfx };
    const ctx = this.ctx;
    if (!ctx) return;
    // Kısa yumuşatma (sürgü tıkırtısı olmasın).
    this.musicBus!.gain.setTargetAtTime(music, ctx.currentTime, 0.03);
    this.sfxBus!.gain.setTargetAtTime(sfx, ctx.currentTime, 0.03);
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs = [];
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.track = null;
    this.buffers.clear();
  }
}
