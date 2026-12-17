/**
 * Sayı işlemleri tek modülde (TD-15). İlk sürümde `number`; büyüme 2^53'ü aşarsa
 * yalnızca bu modül break_infinity.js'e taşınır.
 */

/** base × growth^(n) — bileşik büyüme. */
export function compound(base: number, growth: number, n: number): number {
  return base * Math.pow(growth, n);
}

/** Hasar/HP yuvarlama: tamsayı, en az `min`. */
export function roundAmount(x: number, min = 1): number {
  return Math.max(min, Math.round(x));
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Yüzde statlar için sabit ondalık yuvarlama (kayan nokta gürültüsünü kırpar). */
export function roundTo(x: number, decimals: number): number {
  const m = Math.pow(10, decimals);
  return Math.round(x * m) / m;
}
