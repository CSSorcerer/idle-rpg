/**
 * Prosedürel ses sentezi (Görev 16, TD-17). Saf TS (DOM/WebAudio yok): tanım → Float32Array (mono).
 * Node'da test edilir; tarayıcıda `WebAudioBackend` sonucu AudioBuffer'a kopyalar ve önbellekler.
 * Deterministik: gürültü seed'li (mulberry32).
 */
import { mulberry32, hashSeed, type Rng } from '../core/rng';
import { AUDIO_RULES, type MusicDef, type SfxDef, type ToneLayer, type Wave } from '../data/audio';

const TABLE_BITS = 12;
const TABLE_SIZE = 1 << TABLE_BITS;
const TABLE_MASK = TABLE_SIZE - 1;
/** Sinüs tablosu (Math.sin'den birkaç kat hızlı; müzik sentezi yükleme anında çalışır). */
const SIN = new Float32Array(TABLE_SIZE);
for (let i = 0; i < TABLE_SIZE; i++) SIN[i] = Math.sin((i / TABLE_SIZE) * Math.PI * 2);

/** phase: döngü cinsinden (1 = tam tur). */
const sinT = (phase: number): number => SIN[((phase * TABLE_SIZE) | 0) & TABLE_MASK]!;

function osc(wave: Wave, phase: number): number {
  switch (wave) {
    case 'sine':
      return sinT(phase);
    case 'tri': {
      const p = phase - Math.floor(phase);
      return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
    }
    case 'square':
      // Yumuşatılmış kare (düşük örnekleme hızında örtüşmeyi azaltır).
      return Math.tanh(3 * sinT(phase));
    case 'saw': {
      const p = phase - Math.floor(phase);
      return 2 * p - 1;
    }
    default:
      return 0;
  }
}

/** Tek kutuplu filtre katsayısı. */
const onePole = (fc: number, sr: number): number => 1 - Math.exp((-2 * Math.PI * fc) / sr);

function renderLayer(out: Float32Array, l: ToneLayer, sr: number, rng: Rng): void {
  const start = Math.round(((l.delayMs ?? 0) * sr) / 1000);
  const n = out.length;
  if (start >= n) return;
  const att = Math.max(1, (l.attackMs * sr) / 1000);
  const hold = ((l.holdMs ?? 0) * sr) / 1000;
  const decay = Math.max(1, (l.decayMs * sr) / 1000);
  const f0 = l.freq ?? 0;
  const f1 = l.freqEnd ?? f0;
  const sweep = Math.max(1, (((l.sweepMs ?? ((n - start) * 1000) / sr)) * sr) / 1000);
  const ratio = f0 > 0 ? f1 / f0 : 1;
  const lpA = l.lowpass ? onePole(l.lowpass, sr) : 0;
  const hpA = l.highpass ? onePole(l.highpass, sr) : 0;
  let phase = 0, lp = 0, hpLp = 0;
  for (let i = start; i < n; i++) {
    const t = i - start;
    const env = t < att ? t / att : t < att + hold ? 1 : Math.exp(-(t - att - hold) / decay);
    if (env < 1e-4 && t > att + hold) break;
    let x: number;
    if (l.wave === 'noise') x = rng.next() * 2 - 1;
    else {
      const f = ratio === 1 ? f0 : f0 * Math.pow(ratio, Math.min(1, t / sweep));
      phase += f / sr;
      x = osc(l.wave, phase);
    }
    if (lpA) x = lp += lpA * (x - lp);
    if (hpA) {
      hpLp += hpA * (x - hpLp);
      x -= hpLp;
    }
    out[i]! += x * env * l.gain;
  }
}

/** Tepe değerini `peak`e ölçekle (sessizse dokunma). */
export function normalize(buf: Float32Array, peak: number): void {
  const p = peakOf(buf);
  if (p < 1e-9) return;
  const k = peak / p;
  for (let i = 0; i < buf.length; i++) buf[i]! *= k;
}

export function peakOf(buf: Float32Array): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > p) p = a;
  }
  return p;
}

export function rmsOf(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
  return Math.sqrt(s / Math.max(1, buf.length));
}

/** Son `ms` boyunca doğrusal kısma (tık sesi önlenir). */
function fadeOut(buf: Float32Array, sr: number, ms: number): void {
  const n = Math.min(buf.length, Math.round((ms * sr) / 1000));
  for (let i = 0; i < n; i++) buf[buf.length - 1 - i]! *= i / n;
}

/** Sfx tanımı → mono örnekler. */
export function renderSfx(def: SfxDef, sr: number = AUDIO_RULES.sampleRate, seed = 1): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round((def.durationMs * sr) / 1000));
  const rng = mulberry32(seed);
  for (const l of def.layers) renderLayer(out, l, sr, rng);
  fadeOut(out, sr, 8);
  normalize(out, def.peak);
  return out;
}

const semi = (root: number, s: number): number => root * Math.pow(2, s / 12);

/**
 * Müzik tanımı → dikişsiz mono döngü. Döngü `seconds + loopTailSec` uzunlukta sentezlenir; kuyruk başa
 * eşit güçlü çapraz geçişle karıştırılır → son örnek ile ilk örnek arasında süreklilik.
 */
export function renderMusic(def: MusicDef, sr: number = AUDIO_RULES.sampleRate, seed = 1): Float32Array<ArrayBuffer> {
  const L = Math.round(def.seconds * sr);
  const X = Math.round(AUDIO_RULES.loopTailSec * sr);
  const total = L + X;
  const buf = new Float32Array(total);
  const rng = mulberry32(hashSeed(`music|${seed}|${def.root}`));

  // Pad: akor başına notalar; her akor kendi parçasında yükselir, sonraki parçaya taşarak söner.
  const seg = L / def.chords.length;
  const fade = Math.max(1, def.pad.fadeSec * sr);
  const det = Math.pow(2, def.pad.detuneCents / 1200);
  const trem = def.pad.tremoloHz / sr;
  const padLpA = onePole(def.pad.lowpass, sr);
  const pad = new Float32Array(total);
  for (let c = 0; c < def.chords.length; c++) {
    const s0 = Math.round(c * seg);
    const s1 = Math.min(total, Math.round((c + 1) * seg + fade));
    const notes = def.chords[c]!;
    const np = def.pad.partials.length;
    const pa = new Float64Array(np), pb = new Float64Array(np), fa = new Float64Array(np), fb = new Float64Array(np), gp = new Float64Array(np);
    for (let ni = 0; ni < notes.length; ni++) {
      const f = semi(def.root * 2, notes[ni]!);
      const gainN = def.pad.gain / notes.length;
      for (let pi = 0; pi < np; pi++) {
        gp[pi] = def.pad.partials[pi]! * gainN * 0.5;
        fa[pi] = (f * (pi + 1) * det) / sr;
        fb[pi] = (f * (pi + 1)) / det / sr;
        pa[pi] = rng.next();
        pb[pi] = rng.next();
      }
      // Zarf: yükseliş/sönüş yükseltilmiş kosinüs (tablodan: cos(x) = sin(x + ¼ tur)).
      const relStart = s1 - fade;
      for (let i = s0; i < s1; i++) {
        const t = i - s0;
        let env = t < fade ? 0.5 - 0.5 * sinT(t / fade / 2 + 0.25) : 1;
        if (i > relStart) env *= 0.5 + 0.5 * sinT((i - relStart) / fade / 2 + 0.25);
        let x = 0;
        for (let pi = 0; pi < np; pi++) {
          pa[pi]! += fa[pi]!;
          pb[pi]! += fb[pi]!;
          x += (sinT(pa[pi]!) + sinT(pb[pi]!)) * gp[pi]!;
        }
        pad[i]! += x * env;
      }
    }
  }
  let lp = 0;
  for (let i = 0; i < total; i++) {
    lp += padLpA * (pad[i]! - lp);
    buf[i] = lp * (0.8 + 0.2 * sinT(i * trem));
  }

  // Bordun: kök × oran, hafif genlik dalgası.
  const df = (def.root * def.drone.ratio) / sr;
  for (let i = 0, p = 0; i < total; i++) {
    p += df;
    buf[i]! += (sinT(p) + 0.3 * sinT(p * 2)) * def.drone.gain * (0.85 + 0.15 * sinT(i * (0.1 / sr)));
  }

  // Rüzgâr: iki kez alçak geçirilmiş gürültü, yavaş kabarma.
  const wA = onePole(def.wind.lowpass, sr);
  const sw = def.wind.swellHz / sr;
  let w1 = 0, w2 = 0;
  for (let i = 0; i < total; i++) {
    w1 += wA * (rng.next() * 2 - 1 - w1);
    w2 += wA * (w1 - w2);
    buf[i]! += w2 * def.wind.gain * 3 * (0.4 + 0.6 * (0.5 + 0.5 * sinT(i * sw)));
  }

  // Nabız: vuruş başına perdesi düşen alçak darbe (her `accentEvery` vuruşta vurgulu).
  if (def.pulse) {
    const beat = (60 / def.pulse.bpm) * sr;
    const dec = (def.pulse.decayMs * sr) / 1000;
    const len = Math.round(dec * 6);
    for (let b = 0; b * beat < total; b++) {
      const s0 = Math.round(b * beat);
      const acc = b % def.pulse.accentEvery === 0 ? 1 : 0.6;
      let p = 0;
      for (let t = 0; t < len && s0 + t < total; t++) {
        const f = def.pulse.freq * (1 + 1.5 * Math.exp(-t / (dec * 0.25)));
        p += f / sr;
        const env = Math.min(1, t / (0.002 * sr)) * Math.exp(-t / dec);
        buf[s0 + t]! += sinT(p) * env * def.pulse.gain * acc;
      }
    }
  }

  // Dikişsiz döngü: kuyruğu başa eşit güçlü çapraz geçişle karıştır.
  const out = buf.slice(0, L);
  for (let i = 0; i < X && i < L; i++) {
    const a = (i / X) * (Math.PI / 2);
    out[i] = buf[i]! * Math.sin(a) + buf[L + i]! * Math.cos(a);
  }
  normalize(out, def.peak);
  return out;
}

/** Float32 mono örneklerin bellek maliyeti (bayt). */
export const bytesOf = (samples: number): number => samples * 4;
