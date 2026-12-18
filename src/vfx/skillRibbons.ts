/**
 * Yetenek şerit efektleri — saf mantık + tampon yazıcı (Görsel kalite aşama 3). Three.js'e bağlı değil:
 * sabit kapasiteli efekt havuzu (doluysa en eskisi geri dönüştürülür) + kıvılcım SoA havuzu; `build()` her karede
 * görünür efektleri dörtgen olarak önceden ayrılmış tipli dizilere yazar (tahsissiz). Çizim `SkillVfx.ts`
 * (tek dinamik mesh, ortak enerji shader'ı `procgen/fx/energy` → tek draw call).
 *
 * Efektler: yay kesiği (Yarma), kamera yüzlü iz (Gölge Darbesi), yatay darbe halkası, kavisli akış (Kan Emme),
 * çakma (kamera yüzlü radyal), zemin parıltısı (yatay radyal), kıvılcım çizgileri (hıza göre uzayan).
 */
import type { Rng } from '../core/rng';
import { SKILL_FX } from '../data/presentation';
import type { Rgb } from './particlePool';

export type RibbonKind = 'arc' | 'trail' | 'ring' | 'flow' | 'flash' | 'glow';

/** Shader biçim kodu (`aFx.y`). */
const STYLE_TAIL = 0;
const STYLE_RADIAL = 1;
const STYLE_FLAT = 2;

const P_LEN = 12;

interface Fx {
  kind: RibbonKind;
  /** Yaş (sn; negatif = gecikmeli), ömür; ömür 0 = boş yuva. */
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
  seed: number;
  /** Tür parametreleri (anlamı türe göre; bkz. yayıcılar). */
  p: Float32Array;
  /** Yazılma sırası (geri dönüşüm için en eski). */
  order: number;
}

export interface ViewBasis {
  /** Kamera ileri (bakış) ve sağ/üst eksenleri (dünya, birim). */
  fx: number; fy: number; fz: number;
  rx: number; ry: number; rz: number;
  ux: number; uy: number; uz: number;
}

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

/** Kolaylaştırma: hızlı çıkış. */
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u) * (1 - u);
const clamp01 = (u: number): number => (u < 0 ? 0 : u > 1 ? 1 : u);

export class RibbonSystem {
  readonly capacity: number;
  readonly quadCapacity: number;
  readonly sparkCapacity: number;
  /** Dörtgen köşe tamponları (köşe başına: konum 3, uv 2, renk 3, fx 4). */
  readonly position: Float32Array;
  readonly uv: Float32Array;
  readonly color: Float32Array;
  readonly fx: Float32Array;
  /** Statik indeks (dörtgen başına 2 üçgen). */
  readonly index: Uint16Array;
  /** Son `build()` dörtgen sayısı. */
  quadCount = 0;
  /** Kapasite yüzünden çizilemeyen dörtgen sayısı (son build). */
  dropped = 0;

  readonly fxs: Fx[] = [];
  private order = 0;
  /** Kıvılcımlar (SoA). */
  readonly sPos: Float32Array;
  readonly sVel: Float32Array;
  readonly sCol: Float32Array;
  readonly sAge: Float32Array;
  readonly sLife: Float32Array;
  private sCursor = 0;

  /** low: daha az dilim / halka / akış kolu. */
  low = false;
  /** Kıvılcım sayısı çarpanı (`QualityPreset.particleBudget`). */
  budget = 1;
  /** Kamera tabanı (SkillVfx her karede yazar; bir kare gecikmeli olabilir). */
  readonly view: ViewBasis = { fx: 0, fy: -0.7, fz: -0.7, rx: 1, ry: 0, rz: 0, ux: 0, uy: 0.7, uz: -0.7 };
  /** Toplam süre (gürültü tohumu/akış dalgalanması için). */
  time = 0;

  constructor(capacity: number = SKILL_FX.capacity, quadCapacity: number = SKILL_FX.quadCapacity, sparkCapacity: number = SKILL_FX.hit.sparkCapacity) {
    this.capacity = capacity;
    this.quadCapacity = quadCapacity;
    this.sparkCapacity = sparkCapacity;
    const v = quadCapacity * 4;
    this.position = new Float32Array(v * 3);
    this.uv = new Float32Array(v * 2);
    this.color = new Float32Array(v * 3);
    this.fx = new Float32Array(v * 4);
    this.index = new Uint16Array(quadCapacity * 6);
    for (let q = 0; q < quadCapacity; q++) {
      const o = q * 6;
      const b = q * 4;
      this.index[o] = b;
      this.index[o + 1] = b + 1;
      this.index[o + 2] = b + 2;
      this.index[o + 3] = b;
      this.index[o + 4] = b + 2;
      this.index[o + 5] = b + 3;
    }
    for (let i = 0; i < capacity; i++) {
      this.fxs.push({ kind: 'flash', age: 0, life: 0, r: 0, g: 0, b: 0, seed: 0, p: new Float32Array(P_LEN), order: 0 });
    }
    this.sPos = new Float32Array(sparkCapacity * 3);
    this.sVel = new Float32Array(sparkCapacity * 3);
    this.sCol = new Float32Array(sparkCapacity * 3);
    this.sAge = new Float32Array(sparkCapacity);
    this.sLife = new Float32Array(sparkCapacity);
  }

  /** Canlı (gecikmeli dahil) efekt sayısı. */
  get active(): number {
    let n = 0;
    for (const f of this.fxs) if (f.life > 0) n++;
    return n;
  }

  /** Canlı kıvılcım sayısı. */
  get activeSparks(): number {
    let n = 0;
    for (let i = 0; i < this.sparkCapacity; i++) if (this.sLife[i]! > 0) n++;
    return n;
  }

  /** Belirli türden canlı efekt sayısı. */
  count(kind: RibbonKind): number {
    let n = 0;
    for (const f of this.fxs) if (f.life > 0 && f.kind === kind) n++;
    return n;
  }

  private alloc(kind: RibbonKind, life: number, delay: number, c: Rgb, intensity: number, seed: number): Fx {
    let f: Fx | null = null;
    for (const x of this.fxs) {
      if (x.life <= 0) {
        f = x;
        break;
      }
    }
    if (!f) {
      f = this.fxs[0]!;
      for (const x of this.fxs) if (x.order < f.order) f = x;
    }
    f.kind = kind;
    f.age = -Math.max(0, delay);
    f.life = Math.max(1e-3, life);
    f.r = c.r * intensity;
    f.g = c.g * intensity;
    f.b = c.b * intensity;
    f.seed = seed;
    f.order = ++this.order;
    f.p.fill(0);
    return f;
  }

  // ── yayıcılar ───────────────────────────────────────────────────────

  /** Yarma yayı: (cx, cz) merkezli, `yaw` yönünde (atan2(dx, dz)), dış + iç katman. */
  arc(cx: number, cz: number, yaw: number, c: Rgb, delay: number, rng: Rng): void {
    const A = SKILL_FX.arc;
    const layers = this.low ? 1 : 2;
    for (let k = 0; k < layers; k++) {
      const inner = k === 1;
      const f = this.alloc('arc', A.life, delay, c, A.intensity * (inner ? A.inner.intensityK : 1), rng.next());
      f.p[0] = cx;
      f.p[1] = cz;
      f.p[2] = yaw;
      f.p[3] = A.radius * (inner ? A.inner.radiusK : 1);
      f.p[4] = A.width * (inner ? A.inner.widthK : 1);
    }
  }

  /** Gölge izi: a → b (yükseklik `trail.height`). */
  trail(ax: number, az: number, bx: number, bz: number, c: Rgb, delay: number, rng: Rng): void {
    const T = SKILL_FX.trail;
    const f = this.alloc('trail', T.life, delay, c, T.intensity, rng.next());
    f.p[0] = ax;
    f.p[1] = az;
    f.p[2] = bx;
    f.p[3] = bz;
  }

  /** Darbe halkaları: biri zeminde, diğerleri vuruş yüksekliğinde; ardışık gecikmeli. */
  rings(x: number, y: number, z: number, c: Rgb, rng: Rng): void {
    const R = SKILL_FX.rings;
    const n = this.low ? R.lowCount : R.count;
    for (let i = 0; i < n; i++) {
      const f = this.alloc('ring', R.life, i * R.stagger, c, R.intensity, rng.next());
      f.p[0] = x;
      f.p[1] = i === 0 ? R.groundY : y;
      f.p[2] = z;
      f.p[3] = i === 0 ? 1 : 0.7; // ölçek
    }
  }

  /** Kan akışı: s (hedef) → h (kahramanın eli), kavisli kollar. */
  flow(sx: number, sy: number, sz: number, hx: number, hy: number, hz: number, c: Rgb, rng: Rng): void {
    const F = SKILL_FX.flow;
    const n: number = this.low ? F.lowStrands : F.strands;
    for (let i = 0; i < n; i++) {
      const f = this.alloc('flow', F.life, i * 0.06, c, F.intensity, rng.next());
      f.p[0] = sx; f.p[1] = sy; f.p[2] = sz;
      f.p[3] = hx; f.p[4] = hy; f.p[5] = hz;
      // Kol yana kayması (-1..1) — tek kol ortada.
      f.p[6] = n === 1 ? 0 : (i / (n - 1)) * 2 - 1 + (rng.next() - 0.5) * 0.3;
    }
  }

  /** Vuruş: çakma + zemin parıltısı + kıvılcım çizgileri (sayı × bütçe; `scale` sayı çarpanı). */
  hit(x: number, y: number, z: number, c: Rgb, rng: Rng, scale = 1): void {
    const H = SKILL_FX.hit;
    const fl = this.alloc('flash', H.flash.life, 0, c, H.flash.intensity, rng.next());
    fl.p[0] = x; fl.p[1] = y; fl.p[2] = z; fl.p[3] = H.flash.size * Math.min(1, 0.5 + 0.5 * scale);
    const gl = this.alloc('glow', H.glow.life, 0, c, H.glow.intensity, rng.next());
    gl.p[0] = x; gl.p[1] = 0.04; gl.p[2] = z; gl.p[3] = H.glow.size * Math.min(1, 0.5 + 0.5 * scale);
    const S = H.sparks;
    const n = Math.max(1, Math.round(S.count * this.budget * scale));
    for (let i = 0; i < n; i++) {
      // Yarı küre (yukarı eğilimli) rastgele yön.
      const th = rng.next() * TWO_PI;
      const up = 0.15 + rng.next() * 0.85;
      const hz = Math.sqrt(1 - up * up);
      const sp = S.speed * (0.45 + rng.next() * 0.75);
      this.spark(x, y, z, Math.cos(th) * hz * sp, up * sp, Math.sin(th) * hz * sp, S.life * (0.6 + rng.next() * 0.6), c, S.intensity);
    }
  }

  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, c: Rgb, k: number): void {
    let i = -1;
    for (let n = 0; n < this.sparkCapacity; n++) {
      const j = (this.sCursor + n) % this.sparkCapacity;
      if (this.sLife[j]! <= 0) {
        i = j;
        break;
      }
    }
    if (i < 0) i = this.sCursor;
    this.sCursor = (i + 1) % this.sparkCapacity;
    const i3 = i * 3;
    this.sPos[i3] = x; this.sPos[i3 + 1] = y; this.sPos[i3 + 2] = z;
    this.sVel[i3] = vx; this.sVel[i3 + 1] = vy; this.sVel[i3 + 2] = vz;
    // Kıvılcım rengi: efekt renginin beyaza yakın sıcak hali.
    this.sCol[i3] = (0.55 + 0.45 * c.r) * k;
    this.sCol[i3 + 1] = (0.45 + 0.55 * c.g) * k;
    this.sCol[i3 + 2] = (0.35 + 0.65 * c.b) * k;
    this.sAge[i] = 0;
    this.sLife[i] = Math.max(1e-3, life);
  }

  clear(): void {
    for (const f of this.fxs) f.life = 0;
    this.sLife.fill(0);
  }

  // ── güncelleme + çizim ──────────────────────────────────────────────

  update(dt: number): void {
    this.time += dt;
    for (const f of this.fxs) {
      if (f.life <= 0) continue;
      f.age += dt;
      if (f.age >= f.life) f.life = 0;
    }
    const g = SKILL_FX.hit.sparks.gravity;
    for (let i = 0; i < this.sparkCapacity; i++) {
      if (this.sLife[i]! <= 0) continue;
      const a = this.sAge[i]! + dt;
      if (a >= this.sLife[i]!) {
        this.sLife[i] = 0;
        continue;
      }
      this.sAge[i] = a;
      const i3 = i * 3;
      this.sVel[i3 + 1] = this.sVel[i3 + 1]! - g * dt;
      const d = Math.max(0, 1 - 2.5 * dt);
      this.sVel[i3] = this.sVel[i3]! * d;
      this.sVel[i3 + 2] = this.sVel[i3 + 2]! * d;
      this.sPos[i3] = this.sPos[i3]! + this.sVel[i3]! * dt;
      this.sPos[i3 + 1] = Math.max(0.02, this.sPos[i3 + 1]! + this.sVel[i3 + 1]! * dt);
      this.sPos[i3 + 2] = this.sPos[i3 + 2]! + this.sVel[i3 + 2]! * dt;
    }
  }

  /** Görünür efektleri tamponlara yazar. Döner: dörtgen sayısı. */
  build(): number {
    this.quadCount = 0;
    this.dropped = 0;
    for (const f of this.fxs) {
      if (f.life <= 0 || f.age < 0) continue;
      switch (f.kind) {
        case 'arc': this.buildArc(f); break;
        case 'trail': this.buildTrail(f); break;
        case 'ring': this.buildRing(f); break;
        case 'flow': this.buildFlow(f); break;
        case 'flash': this.buildFlash(f); break;
        case 'glow': this.buildGlow(f); break;
      }
    }
    this.buildSparks();
    return this.quadCount;
  }

  /** Bir dörtgen: a(u0,v0) b(u0,v1) c(u1,v1) d(u1,v0). */
  private quad(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
    u0: number, u1: number, r: number, g: number, b: number, alpha: number, style: number, edge: number, seed: number,
  ): void {
    if (this.quadCount >= this.quadCapacity) {
      this.dropped++;
      return;
    }
    const q = this.quadCount++;
    const P = this.position;
    let o = q * 12;
    P[o] = ax; P[o + 1] = ay; P[o + 2] = az;
    P[o + 3] = bx; P[o + 4] = by; P[o + 5] = bz;
    P[o + 6] = cx; P[o + 7] = cy; P[o + 8] = cz;
    P[o + 9] = dx; P[o + 10] = dy; P[o + 11] = dz;
    const U = this.uv;
    o = q * 8;
    U[o] = u0; U[o + 1] = 0;
    U[o + 2] = u0; U[o + 3] = 1;
    U[o + 4] = u1; U[o + 5] = 1;
    U[o + 6] = u1; U[o + 7] = 0;
    const C = this.color;
    const F = this.fx;
    for (let k = 0; k < 4; k++) {
      const c3 = (q * 4 + k) * 3;
      C[c3] = r; C[c3 + 1] = g; C[c3 + 2] = b;
      const f4 = (q * 4 + k) * 4;
      F[f4] = alpha; F[f4 + 1] = style; F[f4 + 2] = edge; F[f4 + 3] = seed;
    }
  }

  // Şerit adımı: önceki dilimin iki kenarı (iç/dış ya da sol/sağ).
  private lx = 0; private ly = 0; private lz = 0;
  private rx = 0; private ry = 0; private rz = 0;
  private lu = 0;

  /** Şerit dilimi: i > 0 ise önceki dilimle dörtgen kurar. (l = v0, r = v1). */
  private strip(
    i: number, u: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number,
    f: Fx, alpha: number, style: number, edge: number,
  ): void {
    if (i > 0) {
      this.quad(this.lx, this.ly, this.lz, this.rx, this.ry, this.rz, rx, ry, rz, lx, ly, lz, this.lu, u, f.r, f.g, f.b, alpha, style, edge, f.seed);
    }
    this.lx = lx; this.ly = ly; this.lz = lz;
    this.rx = rx; this.ry = ry; this.rz = rz;
    this.lu = u;
  }

  /** Kamera yüzlü şerit için genişlik yönü: normalize(tanjant × kamera ileri). Sonuç (wx, wy, wz) alanlarında. */
  private wx = 0; private wy = 0; private wz = 0;
  private sideOf(tx: number, ty: number, tz: number): void {
    const v = this.view;
    let x = ty * v.fz - tz * v.fy;
    let y = tz * v.fx - tx * v.fz;
    let z = tx * v.fy - ty * v.fx;
    const l = Math.hypot(x, y, z);
    if (l < 1e-5) {
      x = v.rx; y = v.ry; z = v.rz;
    } else {
      x /= l; y /= l; z /= l;
    }
    this.wx = x; this.wy = y; this.wz = z;
  }

  private buildArc(f: Fx): void {
    const A = SKILL_FX.arc;
    const t = f.age;
    const head = easeOut(clamp01(t / A.sweep));
    const fade = clamp01((t - A.sweep) / Math.max(1e-3, f.life - A.sweep));
    const tail = Math.max(0, head - A.trail * (1 - fade));
    if (head - tail < 1e-3) return;
    const alpha = 1 - fade * fade;
    const n = this.low ? A.lowSegments : A.segments;
    const cx = f.p[0]!, cz = f.p[1]!, yaw = f.p[2]!, R = f.p[3]!, W = f.p[4]!;
    const arc = A.arcDeg * DEG;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const s = tail + (head - tail) * u;
      // Sağdan sola tarar; yükseklik baştan sona iner (çapraz kesik).
      const ang = yaw - (s - 0.5) * arc;
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      const y = A.height + A.tilt * (0.5 - s);
      const w = W * (0.2 + 0.8 * u);
      const ri = R - w;
      this.strip(i, u, cx + sx * ri, y - w * 0.25, cz + sz * ri, cx + sx * R, y, cz + sz * R, f, alpha, STYLE_TAIL, 1);
    }
  }

  private buildTrail(f: Fx): void {
    const T = SKILL_FX.trail;
    const t = f.age;
    const head = easeOut(clamp01(t / T.travel));
    const fade = clamp01((t - T.travel) / Math.max(1e-3, f.life - T.travel));
    const tail = clamp01(fade * 0.85);
    if (head - tail < 1e-3) return;
    const alpha = 1 - fade * fade;
    const n = this.low ? T.lowSegments : T.segments;
    const ax = f.p[0]!, az = f.p[1]!, bx = f.p[2]!, bz = f.p[3]!;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    this.sideOf(dx / len, 0, dz / len);
    const wx = this.wx, wy = this.wy, wz = this.wz;
    // Yatay sapma ekseni (dalgalanma).
    const px = -dz / len, pz = dx / len;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const s = tail + (head - tail) * u;
      const wob = Math.sin(s * 9 + this.time * 22 + f.seed * 6) * T.wobble * Math.sin(Math.PI * s);
      const x = ax + dx * s + px * wob;
      const z = az + dz * s + pz * wob;
      const y = T.height;
      const h = T.width * 0.5 * (0.3 + 0.7 * u);
      this.strip(i, u, x - wx * h, y - wy * h, z - wz * h, x + wx * h, y + wy * h, z + wz * h, f, alpha, STYLE_TAIL, 0);
    }
  }

  private buildRing(f: Fx): void {
    const R = SKILL_FX.rings;
    const u = clamp01(f.age / f.life);
    const e = easeOut(u);
    const k = f.p[3]!;
    const rad = (R.r0 + (R.r1 - R.r0) * e) * k;
    const w = R.width * k * (1 - 0.7 * u);
    const alpha = Math.pow(1 - u, 1.5);
    const n = this.low ? R.lowSegments : R.segments;
    const x = f.p[0]!, y = f.p[1]!, z = f.p[2]!;
    const ri = Math.max(0, rad - w * 0.5), ro = rad + w * 0.5;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TWO_PI;
      const c = Math.cos(a), s = Math.sin(a);
      this.strip(i, i / n, x + c * ri, y, z + s * ri, x + c * ro, y, z + s * ro, f, alpha, STYLE_FLAT, 0);
    }
  }

  private buildFlow(f: Fx): void {
    const F = SKILL_FX.flow;
    const t = f.age / f.life;
    // Baş `travel` sürede kahramana varır; kuyruk gecikmeyle izler ve ömür sonunda varır (akan kan).
    const head = easeOut(clamp01(f.age / F.travel));
    const lag = F.length * F.travel;
    const tail = clamp01((f.age - lag) / Math.max(1e-3, f.life - lag));
    if (head - tail < 1e-3) return;
    const alpha = t < 0.8 ? 1 : (1 - t) / 0.2;
    const n = this.low ? F.lowSegments : F.segments;
    const sx = f.p[0]!, sy = f.p[1]!, sz = f.p[2]!, hx = f.p[3]!, hy = f.p[4]!, hz = f.p[5]!;
    const side = f.p[6]!;
    const dx = hx - sx, dz = hz - sz;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    // Kontrol noktası: ortada, yukarı kalkık + yana açılmış.
    const cx = (sx + hx) * 0.5 + px * side * F.side;
    const cy = (sy + hy) * 0.5 + F.lift;
    const cz = (sz + hz) * 0.5 + pz * side * F.side;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const s = tail + (head - tail) * u;
      const m = 1 - s;
      const wob = Math.sin(s * 11 + this.time * 16 + f.seed * 9) * F.wobble * Math.sin(Math.PI * s);
      const x = m * m * sx + 2 * m * s * cx + s * s * hx + px * wob;
      const y = m * m * sy + 2 * m * s * cy + s * s * hy;
      const z = m * m * sz + 2 * m * s * cz + s * s * hz + pz * wob;
      // Tanjant (Bézier türevi).
      const tx = 2 * m * (cx - sx) + 2 * s * (hx - cx);
      const ty = 2 * m * (cy - sy) + 2 * s * (hy - cy);
      const tz = 2 * m * (cz - sz) + 2 * s * (hz - cz);
      const tl = Math.hypot(tx, ty, tz) || 1;
      this.sideOf(tx / tl, ty / tl, tz / tl);
      const h = F.width * 0.5 * (0.35 + 0.65 * Math.sin(Math.PI * u));
      this.strip(i, u, x - this.wx * h, y - this.wy * h, z - this.wz * h, x + this.wx * h, y + this.wy * h, z + this.wz * h, f, alpha, STYLE_TAIL, 0);
    }
  }

  private buildFlash(f: Fx): void {
    const u = clamp01(f.age / f.life);
    const size = f.p[3]! * (0.45 + 0.55 * Math.min(1, u * 5)) * 0.5;
    const alpha = (1 - u) * (1 - u);
    const v = this.view;
    const x = f.p[0]!, y = f.p[1]!, z = f.p[2]!;
    const rx = v.rx * size, ry = v.ry * size, rz = v.rz * size;
    const ux = v.ux * size, uy = v.uy * size, uz = v.uz * size;
    this.quad(
      x - rx - ux, y - ry - uy, z - rz - uz,
      x - rx + ux, y - ry + uy, z - rz + uz,
      x + rx + ux, y + ry + uy, z + rz + uz,
      x + rx - ux, y + ry - uy, z + rz - uz,
      0, 1, f.r, f.g, f.b, alpha, STYLE_RADIAL, 0, f.seed,
    );
  }

  private buildGlow(f: Fx): void {
    const u = clamp01(f.age / f.life);
    const s = f.p[3]! * 0.5 * (0.7 + 0.3 * easeOut(u));
    const alpha = Math.pow(1 - u, 1.5);
    const x = f.p[0]!, y = f.p[1]!, z = f.p[2]!;
    this.quad(x - s, y, z - s, x - s, y, z + s, x + s, y, z + s, x + s, y, z - s, 0, 1, f.r, f.g, f.b, alpha, STYLE_RADIAL, 0, f.seed);
  }

  private buildSparks(): void {
    const S = SKILL_FX.hit.sparks;
    for (let i = 0; i < this.sparkCapacity; i++) {
      if (this.sLife[i]! <= 0) continue;
      const i3 = i * 3;
      const x = this.sPos[i3]!, y = this.sPos[i3 + 1]!, z = this.sPos[i3 + 2]!;
      const vx = this.sVel[i3]!, vy = this.sVel[i3 + 1]!, vz = this.sVel[i3 + 2]!;
      const sp = Math.hypot(vx, vy, vz) || 1;
      this.sideOf(vx / sp, vy / sp, vz / sp);
      const h = S.width * 0.5;
      const tx = x - vx * S.streak, ty = y - vy * S.streak, tz = z - vz * S.streak;
      const u = this.sAge[i]! / this.sLife[i]!;
      const alpha = 1 - u * u;
      const wx = this.wx * h, wy = this.wy * h, wz = this.wz * h;
      this.quad(
        tx - wx, ty - wy, tz - wz, tx + wx, ty + wy, tz + wz,
        x + wx, y + wy, z + wz, x - wx, y - wy, z - wz,
        0, 1, this.sCol[i3]!, this.sCol[i3 + 1]!, this.sCol[i3 + 2]!, alpha, STYLE_TAIL, 0, 0,
      );
    }
  }
}
