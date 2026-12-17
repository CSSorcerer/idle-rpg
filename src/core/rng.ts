/** Seed'li PRNG (mulberry32, TD-14). Saf TS; sim ve procgen ortak kullanır. */
export interface Rng {
  /** [0, 1) */
  next(): number;
  /** [min, max) */
  range(min: number, max: number): number;
  /** [min, max] tamsayı */
  int(min: number, max: number): number;
  /** Diziden eleman seçer. */
  pick<T>(arr: readonly T[]): T;
  chance(p: number): boolean;
  /** İç durum (32-bit) — kayıt dosyası için (Görev 8). */
  getState(): number;
  /** Durumu geri yükle: sonraki çağrılar `getState()` anındaki akışla birebir devam eder. */
  setState(s: number): void;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick<T>(arr: readonly T[]): T {
      if (arr.length === 0) throw new Error('pick: boş dizi');
      return arr[Math.floor(next() * arr.length)] as T;
    },
    chance: (p) => next() < p,
    getState: () => a,
    setState: (s) => {
      a = s >>> 0;
    },
  };
}

/** Metinden 32-bit seed (FNV-1a). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
