/**
 * Otomatik kalite seçimi (TD-10, Görev 19). Saf, DOM'suz: kare süresi örnekleri → FPS → seviye kararı.
 * Akış: `start` seviyesinde ölç → FPS ≥ upFps ise bir üst seviyeyi dene; < downFps ise bir alta in ve tekrar ölç.
 * Histerezis: reddedilen (downFps altında kalan) seviyeye bir daha çıkılmaz → en çok 3 ölçüm, salınım yok.
 */
import { AUTO_QUALITY } from '../data/platform';
import { QUALITY_LEVELS, type QualityLevel } from './QualitySettings';

export type AutoQualityRules = typeof AUTO_QUALITY;

/** Medyan kare süresinden FPS. Uzun kareler (> maxFrameMs) atılır; örnek azsa null. */
export function fpsFromSamples(frameMs: readonly number[], rules: Pick<AutoQualityRules, 'maxFrameMs' | 'minSamples'> = AUTO_QUALITY): number | null {
  const ok = frameMs.filter((m) => m > 0 && m <= rules.maxFrameMs).sort((a, b) => a - b);
  if (ok.length < rules.minSamples) return null;
  const mid = ok.length >> 1;
  const med = ok.length % 2 ? ok[mid]! : (ok[mid - 1]! + ok[mid]!) / 2;
  return 1000 / med;
}

export interface AutoQualityDecision {
  /** Uygulanacak seviye. */
  level: QualityLevel;
  /** true: karar verildi; false: `level`'da yeniden ölç. */
  done: boolean;
  /** Ölçülüp geçen (≥ downFps) ve reddedilen (< downFps) seviyeler; sonraki adıma ver. */
  passed: readonly QualityLevel[];
  rejected: readonly QualityLevel[];
}

/** Bir ölçüm sonucuna göre sonraki adım. */
export function decideQuality(
  level: QualityLevel,
  fps: number,
  history: { passed?: readonly QualityLevel[]; rejected?: readonly QualityLevel[] } = {},
  rules: Pick<AutoQualityRules, 'upFps' | 'downFps'> = AUTO_QUALITY,
): AutoQualityDecision {
  const passed = history.passed ?? [];
  const rejected = history.rejected ?? [];
  const i = QUALITY_LEVELS.indexOf(level);
  if (fps < rules.downFps) {
    const rej = rejected.includes(level) ? rejected : [...rejected, level];
    if (i <= 0) return { level, done: true, passed, rejected: rej };
    // Bir alt: daha önce geçtiyse (ör. medium iyi → high kötü) ya da en alt seviyeyse yeniden ölçmeye gerek yok.
    const lower = QUALITY_LEVELS[i - 1]!;
    return { level: lower, done: passed.includes(lower) || i - 1 === 0, passed, rejected: rej };
  }
  const ok = passed.includes(level) ? passed : [...passed, level];
  const up = QUALITY_LEVELS[i + 1];
  if (fps >= rules.upFps && up && !rejected.includes(up)) return { level: up, done: false, passed: ok, rejected };
  return { level, done: true, passed: ok, rejected };
}

/**
 * Ölçüm durum makinesi: her render karesinin süresini alır; ısınma + pencere dolunca karar döner.
 * Karar değişince çağıran seviyeyi uygular (yeni seviyede yeni ısınma). `done` olunca bir şey yapmaz.
 */
export class AutoQualityProbe {
  level: QualityLevel;
  done = false;
  /** Son ölçülen FPS (debug/rapor). */
  lastFps: number | null = null;
  readonly measured: { level: QualityLevel; fps: number }[] = [];
  private t = 0;
  private samples: number[] = [];
  private passed: readonly QualityLevel[] = [];
  private rejected: readonly QualityLevel[] = [];
  private readonly rules: AutoQualityRules;

  constructor(start: QualityLevel = AUTO_QUALITY.start, rules: AutoQualityRules = AUTO_QUALITY) {
    this.level = start;
    this.rules = rules;
  }

  /** Bir render karesi. Döner: bu karede karar verildiyse karar (seviye değişmiş olabilir), değilse null. */
  frame(frameMs: number): AutoQualityDecision | null {
    if (this.done || !(frameMs > 0)) return null;
    this.t += Math.min(frameMs, this.rules.maxFrameMs);
    if (this.t <= this.rules.warmupMs) return null;
    this.samples.push(frameMs);
    if (this.t < this.rules.warmupMs + this.rules.sampleMs) return null;
    // Çok az geçerli kare = çok yavaş cihaz → 0 FPS say (aşağı in).
    const fps = fpsFromSamples(this.samples, this.rules) ?? 0;
    this.lastFps = fps;
    this.measured.push({ level: this.level, fps });
    const d = decideQuality(this.level, fps, { passed: this.passed, rejected: this.rejected }, this.rules);
    this.level = d.level;
    this.done = d.done;
    this.passed = d.passed;
    this.rejected = d.rejected;
    this.t = 0;
    this.samples = [];
    return d;
  }

  /** Kullanıcı seviye seçti → ölçüm iptal. */
  cancel(): void {
    this.done = true;
  }
}
