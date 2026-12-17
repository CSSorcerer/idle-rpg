/**
 * Parçacık havuzu + yetenek efekti yayıcıları — saf mantık (Görev 10, TD-09 ile aynı ilke).
 * Sabit kapasite (SoA tipli diziler), doluysa en eski geri dönüştürülür; spawn/update tahsissiz.
 * Çizim `SkillVfx.ts` (tek Points, tek draw call). Renkler doğrusal rgb (0..1).
 */
import type { Rng } from '../core/rng';
import { SKILL_VFX } from '../data/presentation';

export class ParticlePool {
  readonly capacity: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly col: Float32Array;
  /** Yaş (sn; negatif = gecikmeli, henüz görünmez), ömür, boyut (m), sürükleme, yerçekimi. */
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly size: Float32Array;
  readonly drag: Float32Array;
  readonly grav: Float32Array;
  /** Hedefe çekim: 0 = yok; >0 ise (hx,hy,hz) noktasına bu hızla yönelir. */
  readonly home: Float32Array;
  readonly homeK: Float32Array;
  private cursor = 0;

  constructor(capacity: number = SKILL_VFX.capacity) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.home = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity).fill(0);
    this.size = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.homeK = new Float32Array(capacity);
  }

  /** Canlı (ömrü bitmemiş, gecikmeli dahil) parçacık sayısı. */
  get active(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if (this.life[i]! > 0) n++;
    return n;
  }

  isAlive(i: number): boolean {
    return this.life[i]! > 0;
  }

  /** Görünür mü (canlı ve gecikmesi bitmiş). */
  isVisible(i: number): boolean {
    return this.life[i]! > 0 && this.age[i]! >= 0;
  }

  /** Halka tampon: sıradaki yuva (boşsa onu, değilse en eskiyi — yazım sırası en eski). Döner: indeks. */
  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number,
    r: number, g: number, b: number,
    delay = 0, drag = 0, gravity = 0,
  ): number {
    let i = -1;
    for (let k = 0; k < this.capacity; k++) {
      const j = (this.cursor + k) % this.capacity;
      if (this.life[j]! <= 0) {
        i = j;
        break;
      }
    }
    if (i < 0) i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.age[i] = -Math.max(0, delay);
    this.life[i] = Math.max(1e-3, life);
    this.size[i] = size;
    this.drag[i] = drag;
    this.grav[i] = gravity;
    this.homeK[i] = 0;
    return i;
  }

  /** Son spawn edilen parçacığı bir noktaya yönlendir (kan akışı). */
  setHome(i: number, x: number, y: number, z: number, k: number): void {
    const i3 = i * 3;
    this.home[i3] = x; this.home[i3 + 1] = y; this.home[i3 + 2] = z;
    this.homeK[i] = k;
  }

  update(dt: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      const a = this.age[i]! + dt;
      this.age[i] = a;
      if (a < 0) continue;
      if (a >= this.life[i]!) {
        this.life[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const k = this.homeK[i]!;
      if (k > 0) {
        // Hedefe doğru hız (yaşla artan çekim).
        const u = Math.min(1, (a / this.life[i]!) * 1.6);
        for (let c = 0; c < 3; c++) {
          const want = (this.home[i3 + c]! - this.pos[i3 + c]!) * k;
          this.vel[i3 + c] = this.vel[i3 + c]! + (want - this.vel[i3 + c]!) * Math.min(1, u * dt * 10);
        }
      }
      const d = this.drag[i]! > 0 ? Math.max(0, 1 - this.drag[i]! * dt) : 1;
      this.vel[i3] = this.vel[i3]! * d;
      this.vel[i3 + 1] = this.vel[i3 + 1]! * d - this.grav[i]! * dt;
      this.vel[i3 + 2] = this.vel[i3 + 2]! * d;
      this.pos[i3] = this.pos[i3]! + this.vel[i3]! * dt;
      this.pos[i3 + 1] = this.pos[i3 + 1]! + this.vel[i3 + 1]! * dt;
      this.pos[i3 + 2] = this.pos[i3 + 2]! + this.vel[i3 + 2]! * dt;
    }
  }

  clear(): void {
    this.life.fill(0);
  }
}

/** Ömür içi görünüm: hızlı belirme, sonda sönme; boyut hafif büyür. */
export function particleFade(age: number, life: number): number {
  const u = age / life;
  if (u < 0.12) return u / 0.12;
  return Math.max(0, 1 - (u - 0.12) / 0.88);
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/**
 * Yarma yayı: (x,z) merkezli, `yaw` yönüne bakan yatay yay. Parçacıklar soldan sağa `sweep` sn içinde
 * sırayla belirir (savuruş izi) ve dışa doğru savrulur. `delay` = vuruş anına kadar.
 */
export function emitCleave(p: ParticlePool, rng: Rng, x: number, z: number, yaw: number, c: Rgb, delay: number): void {
  const C = SKILL_VFX.cleave;
  const half = (C.arcDeg * Math.PI) / 360;
  for (let k = 0; k < C.count; k++) {
    const u = k / (C.count - 1);
    // Sağdan sola savuruş (kahramanın sağ eli): açı +half → −half.
    const a = yaw + half - 2 * half * u;
    const r = C.radius * (0.82 + 0.3 * rng.next());
    const sx = Math.sin(a), sz = Math.cos(a);
    const tx = -sz, tz = sx; // teğet (savuruş yönü)
    const sp = C.speed * (0.6 + 0.6 * rng.next());
    const y = C.height + (rng.next() - 0.5) * 0.25 - 0.25 * u;
    const glow = C.glow * (0.75 + 0.25 * rng.next());
    p.spawn(
      x + sx * r, y, z + sz * r,
      sx * sp * 0.6 + tx * sp * 0.5, (rng.next() - 0.3) * 0.8, sz * sp * 0.6 + tz * sp * 0.5,
      C.life * (0.7 + 0.5 * rng.next()), C.size * (0.7 + 0.6 * rng.next()),
      c.r * glow, c.g * glow, c.b * glow,
      delay + C.sweep * u, 3, 0,
    );
  }
}

/** Gölge izi: (ax,az) → (bx,bz) çizgisi boyunca koyu mor duman, gecikmeyle uçtan uca ilerler. */
export function emitShadowTrail(p: ParticlePool, rng: Rng, ax: number, az: number, bx: number, bz: number, c: Rgb, delay: number): void {
  const C = SKILL_VFX.shadowTrail;
  for (let k = 0; k < C.count; k++) {
    const u = k / (C.count - 1);
    const x = ax + (bx - ax) * u + (rng.next() - 0.5) * 0.3;
    const z = az + (bz - az) * u + (rng.next() - 0.5) * 0.3;
    const y = C.height + (rng.next() - 0.5) * 0.5;
    const dark = 0.35 + 0.65 * rng.next();
    p.spawn(
      x, y, z,
      (rng.next() - 0.5) * 0.6, C.rise * (0.5 + rng.next()), (rng.next() - 0.5) * 0.6,
      C.life * (0.6 + 0.6 * rng.next()), C.size * (0.6 + 0.8 * rng.next()),
      c.r * dark, c.g * dark, c.b * dark,
      delay + 0.12 * u, 2, 0,
    );
  }
}

/** Küresel kıvılcım patlaması (hedefte). */
export function emitBurst(
  p: ParticlePool, rng: Rng, x: number, y: number, z: number, c: Rgb,
  cfg: { count: number; life: number; size: number; speed: number; gravity?: number }, delay = 0,
): void {
  for (let k = 0; k < cfg.count; k++) {
    const th = rng.next() * Math.PI * 2;
    const ph = Math.acos(2 * rng.next() - 1);
    const sp = cfg.speed * (0.4 + 0.6 * rng.next());
    const s = Math.sin(ph);
    const glow = 0.7 + 0.3 * rng.next();
    p.spawn(
      x, y, z,
      Math.cos(th) * s * sp, Math.abs(Math.cos(ph)) * sp * 0.8 + 0.6, Math.sin(th) * s * sp,
      cfg.life * (0.6 + 0.6 * rng.next()), cfg.size * (0.6 + 0.7 * rng.next()),
      c.r * glow, c.g * glow, c.b * glow,
      delay, 4, cfg.gravity ?? 0,
    );
  }
}

/** Kan akışı: hedeften (sx,sy,sz) kahramana (hx,hy,hz) doğru yönelen damlalar. */
export function emitBloodFlow(
  p: ParticlePool, rng: Rng, sx: number, sy: number, sz: number, hx: number, hy: number, hz: number, c: Rgb,
): void {
  const C = SKILL_VFX.bloodFlow;
  for (let k = 0; k < C.count; k++) {
    const i = p.spawn(
      sx + (rng.next() - 0.5) * C.spread, sy + (rng.next() - 0.5) * C.spread, sz + (rng.next() - 0.5) * C.spread,
      (rng.next() - 0.5) * 2.5, 1 + rng.next() * 2, (rng.next() - 0.5) * 2.5,
      C.life * (0.7 + 0.5 * rng.next()), C.size * (0.6 + 0.7 * rng.next()),
      c.r, c.g * (0.6 + 0.4 * rng.next()), c.b,
      0.04 * k * rng.next(), 0, 0,
    );
    p.setHome(i, hx, hy, hz, 3.2);
  }
}

/** Kahramanın etrafında toplanan (içe çekilen) kan halkası — yetenek başlangıcı. */
export function emitGather(p: ParticlePool, rng: Rng, x: number, y: number, z: number, c: Rgb): void {
  const C = SKILL_VFX.bloodGather;
  for (let k = 0; k < C.count; k++) {
    const a = (k / C.count) * Math.PI * 2;
    const r = C.radius * (0.8 + 0.4 * rng.next());
    const i = p.spawn(
      x + Math.sin(a) * r, y + (rng.next() - 0.5) * 0.6, z + Math.cos(a) * r,
      0, 0.3, 0,
      C.life * (0.8 + 0.4 * rng.next()), C.size * (0.7 + 0.6 * rng.next()),
      c.r * 0.8, c.g * 0.8, c.b * 0.8,
      0.12 * rng.next(), 0, 0,
    );
    p.setHome(i, x, y, z, 4);
  }
}
