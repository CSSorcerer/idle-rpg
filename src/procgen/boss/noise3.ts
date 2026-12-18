/**
 * 3B değer gürültüsü (Görsel kalite aşama 2, boss heykel yüzeyi). Saf TS, deterministik (tohumlu tablo).
 * Geometri kabartısı (deri kıvrımı, kemik sırtı) ve köşe boyaması için; ince kor çatlakları shader'da
 * (`bossMaterials.ts`) aynı fikirle hesaplanır.
 */
import { mulberry32 } from '../../core/rng';

const N = 256;

export class Noise3 {
  private readonly perm = new Uint8Array(N * 2);
  private readonly val = new Float32Array(N);

  constructor(seed: number) {
    const rng = mulberry32(seed);
    const p = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      p[i] = i;
      this.val[i] = rng.next();
    }
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const t = p[i]!;
      p[i] = p[j]!;
      p[j] = t;
    }
    for (let i = 0; i < N * 2; i++) this.perm[i] = p[i & (N - 1)]!;
  }

  private h(x: number, y: number, z: number): number {
    const P = this.perm;
    return this.val[P[P[P[x & 255]! + (y & 255)]! + (z & 255)]!]!;
  }

  /** [0,1] */
  sample(x: number, y: number, z: number): number {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const z0 = Math.floor(z);
    let fx = x - x0;
    let fy = y - y0;
    let fz = z - z0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    fz = fz * fz * (3 - 2 * fz);
    const l = (a: number, b: number, t: number): number => a + (b - a) * t;
    const c00 = l(this.h(x0, y0, z0), this.h(x0 + 1, y0, z0), fx);
    const c10 = l(this.h(x0, y0 + 1, z0), this.h(x0 + 1, y0 + 1, z0), fx);
    const c01 = l(this.h(x0, y0, z0 + 1), this.h(x0 + 1, y0, z0 + 1), fx);
    const c11 = l(this.h(x0, y0 + 1, z0 + 1), this.h(x0 + 1, y0 + 1, z0 + 1), fx);
    return l(l(c00, c10, fy), l(c01, c11, fy), fz);
  }

  /** Fraktal (oktav başına frekans ×2, genlik ×0.5) → yaklaşık [-1,1]. */
  fbm(x: number, y: number, z: number, octaves = 3): number {
    let a = 1;
    let f = 1;
    let s = 0;
    let n = 0;
    for (let o = 0; o < octaves; o++) {
      s += (this.sample(x * f + o * 17.3, y * f, z * f) * 2 - 1) * a;
      n += a;
      a *= 0.5;
      f *= 2.03;
    }
    return s / n;
  }

  /** Sırt gürültüsü: 1 − |2n − 1| → ince çizgiler 1'e yakın. */
  ridge(x: number, y: number, z: number): number {
    return 1 - Math.abs(this.sample(x, y, z) * 2 - 1);
  }
}
