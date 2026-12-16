/** Periyodik (dikişsiz döşenen) değer gürültüsü ve Voronoi. Saf TS, deterministik. */
import { mulberry32 } from '../../core/rng';

/** Periyodu `period` hücre olan 2B değer gürültüsü; girdi [0,1) doku koordinatı. */
export class PeriodicValueNoise {
  private readonly table: Float32Array;

  constructor(
    readonly period: number,
    seed: number,
  ) {
    const rng = mulberry32(seed);
    this.table = new Float32Array(period * period);
    for (let i = 0; i < this.table.length; i++) this.table[i] = rng.next();
  }

  /** u, v ∈ [0,1) → [0,1]. Kenarlarda sarmalanır. */
  sample(u: number, v: number): number {
    const p = this.period;
    const x = u * p;
    const y = v * p;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const ix0 = ((x0 % p) + p) % p;
    const iy0 = ((y0 % p) + p) % p;
    const ix1 = (ix0 + 1) % p;
    const iy1 = (iy0 + 1) % p;
    const t = this.table;
    const a = t[iy0 * p + ix0]!;
    const b = t[iy0 * p + ix1]!;
    const c = t[iy1 * p + ix0]!;
    const d = t[iy1 * p + ix1]!;
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

/** Periyodik fBm: periyotları 2 katına çıkan oktavlar, [0,1] normalize. */
export class PeriodicFbm {
  private readonly octaves: PeriodicValueNoise[] = [];
  private readonly norm: number;

  constructor(basePeriod: number, octaves: number, seed: number) {
    let amp = 1;
    let sum = 0;
    for (let i = 0; i < octaves; i++) {
      this.octaves.push(new PeriodicValueNoise(basePeriod << i, seed + i * 101));
      sum += amp;
      amp *= 0.5;
    }
    this.norm = 1 / sum;
  }

  sample(u: number, v: number): number {
    let amp = 1;
    let s = 0;
    for (const o of this.octaves) {
      s += o.sample(u, v) * amp;
      amp *= 0.5;
    }
    return s * this.norm;
  }
}

export interface VoronoiResult {
  /** En yakın ve ikinci en yakın nokta mesafeleri (hücre birimi). */
  f1: number;
  f2: number;
  /** En yakın hücrenin kimliği (0..n²-1). */
  id: number;
}

/** n×n hücreli periyodik Voronoi (titreştirilmiş ızgara). */
export class PeriodicVoronoi {
  private readonly px: Float32Array;
  private readonly py: Float32Array;

  constructor(
    readonly n: number,
    seed: number,
    jitter = 0.8,
  ) {
    const rng = mulberry32(seed);
    this.px = new Float32Array(n * n);
    this.py = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      this.px[i] = 0.5 + (rng.next() - 0.5) * jitter;
      this.py[i] = 0.5 + (rng.next() - 0.5) * jitter;
    }
  }

  /** Tahsissiz: sonucu `out`a yazar. */
  sample(u: number, v: number, out: VoronoiResult): VoronoiResult {
    const n = this.n;
    const x = u * n;
    const y = v * n;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let f1 = 1e9;
    let f2 = 1e9;
    let id = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const gx = cx + i;
        const gy = cy + j;
        const wx = ((gx % n) + n) % n;
        const wy = ((gy % n) + n) % n;
        const k = wy * n + wx;
        const dx = gx + this.px[k]! - x;
        const dy = gy + this.py[k]! - y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = k;
        } else if (d < f2) f2 = d;
      }
    }
    out.f1 = f1;
    out.f2 = f2;
    out.id = id;
    return out;
  }
}
