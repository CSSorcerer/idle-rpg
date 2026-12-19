/**
 * Hasar sayısı havuzu — saf mantık (Görev 5, TD-09). Sabit kapasite; dolunca en eski sayı geri
 * dönüştürülür. Tahsis yalnızca kurulumda; spawn/update tahsissiz. Görsel çizim `DamageNumbers.ts`.
 */
import { mulberry32, type Rng } from '../core/rng';
import { DAMAGE_NUMBERS } from '../data/presentation';
import { GLYPH_ORDER } from '../procgen/textures/glyphAtlas';

/** skill/skillCrit: yetenek vuruşu — renk sayıya özel (`color`), boyut normal/kritik gibi (Görev 10). */
export type NumberKind = 'normal' | 'crit' | 'hero' | 'skill' | 'skillCrit';

export function isCritKind(k: NumberKind): boolean {
  return k === 'crit' || k === 'skillCrit';
}

export interface DamageNumber {
  active: boolean;
  kind: NumberKind;
  /** Yetenek sayısının rengi (sRGB hex); diğer türlerde kullanılmaz. */
  color: number;
  age: number;
  life: number;
  /** Hedef çapası (kaymasız doğuş noktası; yığılma için, Görev 22). */
  ax: number;
  az: number;
  /** Doğuş konumu (dünya). */
  x: number;
  y: number;
  z: number;
  /** Karakter kodları (GLYPH_ORDER indeksleri) ve uzunluk. */
  readonly glyphs: Uint8Array;
  len: number;
  /** Spawn sırası (en eskiyi bulmak için). */
  serial: number;
}

const DOT = GLYPH_ORDER.indexOf('.');
const SUFFIX = ['', 'K', 'M', 'B', 'T'].map((s) => (s ? GLYPH_ORDER.indexOf(s) : -1));

/**
 * Tutarı karakter kodlarına yazar: <10 000 tam sayı, üstü kısaltma (12.3K, 456K, 7.8M …). Döner: uzunluk.
 * `out` kapasitesini aşan karakterler kırpılır.
 */
export function formatAmount(amount: number, out: Uint8Array): number {
  let v = Math.max(0, Math.round(amount));
  let tier = 0;
  let decimal = -1;
  if (v >= 10000) {
    let f = v;
    while (f >= 1000 && tier < SUFFIX.length - 1) {
      f /= 1000;
      tier++;
    }
    if (f < 100) {
      const t = Math.floor(f * 10);
      v = Math.floor(t / 10);
      decimal = t % 10;
    } else v = Math.floor(f);
  }
  // Tam kısım basamakları (ters yaz, sonra çevir).
  let n = 0;
  const cap = out.length;
  const start = 0;
  do {
    if (n < cap) out[n++] = v % 10;
    v = Math.floor(v / 10);
  } while (v > 0);
  for (let a = start, b = n - 1; a < b; a++, b--) {
    const t = out[a]!;
    out[a] = out[b]!;
    out[b] = t;
  }
  if (decimal >= 0 && n + 2 <= cap) {
    out[n++] = DOT;
    out[n++] = decimal;
  }
  if (tier > 0 && n < cap) out[n++] = SUFFIX[tier]!;
  return n;
}

export class DamageNumberPool {
  readonly items: DamageNumber[] = [];
  private serial = 0;
  private readonly rng: Rng;

  constructor(
    readonly capacity: number = DAMAGE_NUMBERS.capacity,
    readonly maxGlyphs: number = DAMAGE_NUMBERS.maxGlyphs,
    seed = 7,
  ) {
    this.rng = mulberry32(seed);
    for (let i = 0; i < capacity; i++) {
      this.items.push({ active: false, kind: 'normal', color: 0xffffff, age: 0, life: 1, ax: 0, az: 0, x: 0, y: 0, z: 0, glyphs: new Uint8Array(maxGlyphs), len: 0, serial: 0 });
    }
  }

  get active(): number {
    let n = 0;
    for (const it of this.items) if (it.active) n++;
    return n;
  }

  spawn(x: number, y: number, z: number, amount: number, kind: NumberKind, color = 0xffffff): DamageNumber {
    let slot: DamageNumber | null = null;
    let oldest: DamageNumber = this.items[0]!;
    for (const it of this.items) {
      if (!it.active) {
        slot = it;
        break;
      }
      if (it.serial < oldest.serial) oldest = it;
    }
    const it = slot ?? oldest;
    // Yığılma (Görev 22): aynı hedefte kısa süre önce doğan sayılar varsa yeni sayı bir kat yukarıda başlar.
    let stack = 0;
    for (const o of this.items) {
      if (o === it || !o.active || o.age >= DAMAGE_NUMBERS.stackWindow) continue;
      if (Math.abs(o.ax - x) < 1e-3 && Math.abs(o.az - z) < 1e-3) stack++;
    }
    it.active = true;
    it.ax = x;
    it.az = z;
    it.kind = kind;
    it.color = color;
    it.age = 0;
    it.life = isCritKind(kind) ? DAMAGE_NUMBERS.critLife : DAMAGE_NUMBERS.life;
    it.x = x + (this.rng.next() * 2 - 1) * DAMAGE_NUMBERS.jitter;
    it.y = y + (stack % DAMAGE_NUMBERS.stackMax) * DAMAGE_NUMBERS.stackStep;
    it.z = z;
    it.len = formatAmount(amount, it.glyphs);
    it.serial = ++this.serial;
    return it;
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      if (it.age >= it.life) it.active = false;
    }
  }

  clear(): void {
    for (const it of this.items) it.active = false;
  }
}

/**
 * Ekran üst sınırı (NDC y): `start` altı aynen kalır; üstü monoton ve yumuşak (tanh) sıkıştırılır, sonuç `max`a
 * ulaşmaz (sıra korunur → yığın okunur kalır). `DamageNumbers` vertex shader'ı aynı formülü uygular.
 */
export function softClampNdcY(y: number, start: number, max: number): number {
  const span = max - start;
  if (!(span > 0) || !(y > start)) return y;
  return start + span * Math.tanh((y - start) / span);
}

/** Ömür içindeki görünüm: yükselme (m), ölçek çarpanı ve opaklık. */
export function numberAnim(it: DamageNumber, out: { rise: number; scale: number; alpha: number }): void {
  const u = Math.min(1, it.age / it.life);
  out.rise = DAMAGE_NUMBERS.rise * (1 - (1 - u) * (1 - u));
  const p = it.age < DAMAGE_NUMBERS.popTime ? 1 - it.age / DAMAGE_NUMBERS.popTime : 0;
  out.scale = 1 + DAMAGE_NUMBERS.pop * p * p;
  const f = DAMAGE_NUMBERS.fadeFrom;
  out.alpha = u <= f ? 1 : Math.max(0, 1 - (u - f) / (1 - f));
}
