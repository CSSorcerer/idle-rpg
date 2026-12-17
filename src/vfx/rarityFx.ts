/**
 * Nadirlik efektleri — saf mantık (Görev 14): nadirlik → efekt eşlemesi, kalite bütçesi, ışık sütunu
 * havuzu (sabit kapasite, SoA, doluysa en eski geri dönüştürülür), kıvılcım/aura parçacık yayıcıları.
 * Three.js yok; çizim `RarityVfx.ts`.
 */
import type { Rng } from '../core/rng';
import { RARITIES, type RarityId } from '../data/items';
import { RARITY_VFX, type AuraDef, type BeamDef } from '../data/presentation';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualitySettings';
import type { ParticlePool, Rgb } from './particlePool';

export function rarityRank(r: RarityId): number {
  return RARITIES.indexOf(r);
}

/** Düşme sütunu (yoksa null: common/uncommon). */
export function beamFor(r: RarityId): BeamDef | null {
  return RARITY_VFX.beam.byRarity[r];
}

/** Kahraman aurası (yoksa null: legendary altı). */
export function auraFor(r: RarityId | null): AuraDef | null {
  return r ? RARITY_VFX.aura.byRarity[r] : null;
}

/** Kuşanılmış eşyalar içinde en yüksek nadirlik (hiç yoksa null). */
export function highestRarity(items: Iterable<{ rarity: RarityId } | null | undefined>): RarityId | null {
  let best = -1;
  for (const it of items) if (it) best = Math.max(best, rarityRank(it.rarity));
  return best < 0 ? null : RARITIES[best]!;
}

/** Kalite bütçesi (TD-10: %40/%70/%100) uygulanmış parçacık sayısı. count > 0 ise en az 1. */
export function budgeted(count: number, level: QualityLevel): number {
  if (count <= 0) return 0;
  return Math.max(1, Math.round(count * QUALITY_PRESETS[level].particleBudget));
}

/** Sütunun ömür içi şekli: yükseklik oranı (yükselme, ease-out) ve görünürlük (sonda söner). */
export function beamShape(age: number, life: number, out: { height: number; alpha: number }): { height: number; alpha: number } {
  const B = RARITY_VFX.beam;
  const r = Math.min(1, age / B.rise);
  out.height = 1 - (1 - r) * (1 - r);
  const u = age / life;
  out.alpha = u >= 1 ? 0 : u <= B.fadeFrom ? Math.min(1, age / 0.08) : 1 - (u - B.fadeFrom) / (1 - B.fadeFrom);
  return out;
}

/** Işık sütunu havuzu: sabit kapasite, tahsissiz. Boş yuva yoksa en yaşlı sütun geri dönüştürülür. */
export class BeamPool {
  readonly capacity: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly age: Float32Array;
  /** 0 = boş yuva. */
  readonly life: Float32Array;
  /** Nadirlik sırası (RARITIES indeksi). */
  readonly rarity: Uint8Array;

  constructor(capacity: number = RARITY_VFX.beam.capacity) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.rarity = new Uint8Array(capacity);
  }

  get active(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if (this.life[i]! > 0) n++;
    return n;
  }

  /** Sütun ekle; nadirliğin sütunu yoksa -1. Döner: yuva indeksi. */
  spawn(x: number, z: number, r: RarityId): number {
    const def = beamFor(r);
    if (!def) return -1;
    let i = -1;
    let oldest = -1;
    for (let k = 0; k < this.capacity; k++) {
      if (this.life[k]! <= 0) {
        i = k;
        break;
      }
      if (oldest < 0 || this.age[k]! / this.life[k]! > this.age[oldest]! / this.life[oldest]!) oldest = k;
    }
    if (i < 0) i = oldest;
    this.x[i] = x;
    this.z[i] = z;
    this.age[i] = 0;
    this.life[i] = def.life;
    this.rarity[i] = rarityRank(r);
    return i;
  }

  update(dt: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      const a = this.age[i]! + dt;
      if (a >= this.life[i]!) {
        this.life[i] = 0;
        this.age[i] = 0;
      } else this.age[i] = a;
    }
  }

  clear(): void {
    this.life.fill(0);
  }
}

/** Saniyelik hızı kare başına tam sayıya çevirir (kesir birikir). */
export class RateAccumulator {
  private carry = 0;
  take(rate: number, dt: number): number {
    if (rate <= 0) {
      this.carry = 0;
      return 0;
    }
    this.carry += rate * dt;
    const n = Math.floor(this.carry);
    this.carry -= n;
    return n;
  }
}

/** Sütun boyunca yükselen kıvılcımlar (gecikmeli, sütun yükselirken çıkar). */
export function emitBeamSparks(p: ParticlePool, rng: Rng, x: number, z: number, def: BeamDef, count: number, c: Rgb): void {
  const S = RARITY_VFX.beam.spark;
  for (let k = 0; k < count; k++) {
    const a = rng.next() * Math.PI * 2;
    const r = def.radius * (0.4 + 1.6 * rng.next());
    const sp = S.speed * (0.5 + rng.next()) * (def.height / 6);
    const glow = 0.8 + 0.6 * rng.next();
    p.spawn(
      x + Math.cos(a) * r, 0.1 + rng.next() * def.height * 0.3, z + Math.sin(a) * r,
      Math.cos(a) * 0.15, sp, Math.sin(a) * 0.15,
      S.life * (0.6 + 0.8 * rng.next()), S.size * (0.6 + 0.8 * rng.next()),
      c.r * glow, c.g * glow, c.b * glow,
      rng.next() * def.life * 0.5, 0.6, 0,
    );
  }
}

/** Aura parçacıkları: halka çevresinden yükselen, hafif içe kıvrılan zerreler. */
export function emitAuraMotes(p: ParticlePool, rng: Rng, x: number, z: number, def: AuraDef, count: number, c: Rgb): void {
  const M = RARITY_VFX.aura.mote;
  for (let k = 0; k < count; k++) {
    const a = rng.next() * Math.PI * 2;
    const r = def.radius * (0.75 + 0.3 * rng.next());
    const sx = Math.cos(a), sz = Math.sin(a);
    const glow = 0.7 + 0.5 * rng.next();
    p.spawn(
      x + sx * r, 0.05, z + sz * r,
      -sz * 0.35 - sx * 0.12, M.rise * (0.6 + 0.8 * rng.next()), sx * 0.35 - sz * 0.12,
      M.life * (0.6 + 0.6 * rng.next()), M.size * (0.7 + 0.7 * rng.next()),
      c.r * glow, c.g * glow, c.b * glow,
      0, 0.4, 0,
    );
  }
}
