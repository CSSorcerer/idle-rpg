/**
 * Prosedürel zemin dokusu: dikişsiz döşenen taş döşeme (Voronoi parke ya da kaydırmalı karo + derz + yosun + kılcal
 * çatlak) renk, normal ve ORM (AO + pürüzlülük; ıslak lekeler/su birikintileri) haritası.
 * Saf veri üretimi (Uint8Array RGBA) → node testlerinde de çalışır; three dokuları `createGroundTextures` ile.
 */
import {
  DataTexture,
  LinearMipmapLinearFilter,
  LinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import type { GroundTextureDef } from '../../data/arenas';
import { PeriodicFbm, PeriodicVoronoi, type VoronoiResult } from './noise';

export const MAX_TEXTURE_SIZE = 512;

export interface GroundTextureData {
  size: number;
  /** sRGB RGBA renk. */
  color: Uint8Array;
  /** Teğet uzayı normal (RGB), A = yükseklik. */
  normal: Uint8Array;
  /**
   * Doğrusal "ORM" paketi (three kanal düzeni): R = ortam kapanması (aoMap), G = pürüzlülük (roughnessMap),
   * B = metaliklik (0), A = ıslaklık maskesi (debug/test).
   */
  orm: Uint8Array;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ch = (hex: number, s: number): number => (hex >> s) & 0xff;
const clamp255 = (x: number): number => Math.max(0, Math.min(255, Math.round(x)));
/** Hücre kimliğinden [0,1) karma. */
const hash01 = (n: number, seed: number): number => {
  let h = Math.imul(n ^ seed, 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Yarım kaydırmalı kare karo: hücre kimliği + kenara mesafe (hücre birimi). Periyodik (n karo / kenar). */
function sampleTiles(u: number, w: number, n: number, seed: number, out: VoronoiResult): void {
  const y = w * n;
  const row = Math.floor(y);
  const shift = (row & 1) * 0.5 + (hash01(((row % n) + n) % n, seed + 3) - 0.5) * 0.3;
  const x = u * n + shift;
  const col = Math.floor(x);
  const fx = x - col;
  const fy = y - row;
  const ex = Math.min(fx, 1 - fx);
  const ey = Math.min(fy, 1 - fy);
  // Köşeler yuvarlatılır (aşınmış taş): köşe bölgesinde yuvarlak dikdörtgen mesafesi.
  const r = 0.12;
  const d = ex < r && ey < r ? r - Math.hypot(r - ex, r - ey) : Math.min(ex, ey);
  out.f1 = 0;
  out.f2 = 2 * Math.max(0, d);
  const wr = ((row % n) + n) % n;
  const wc = ((col % n) + n) % n;
  out.id = wr * n + wc;
}

/** Sarmalanan kutu bulanıklığı (ayrılabilir, kayan toplam) — boşluk/AO tahmini için. */
function boxBlurWrap(src: Float32Array, size: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + ((k + size) % size)]!;
    for (let x = 0; x < size; x++) {
      tmp[row + x] = acc * inv;
      acc += src[row + ((x + r + 1) % size)]! - src[row + ((x - r + size) % size)]!;
    }
  }
  for (let x = 0; x < size; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[((k + size) % size) * size + x]!;
    for (let y = 0; y < size; y++) {
      out[y * size + x] = acc * inv;
      acc += tmp[((y + r + 1) % size) * size + x]! - tmp[((y - r + size) % size) * size + x]!;
    }
  }
  return out;
}

export function generateGroundTexture(def: GroundTextureDef, seed: number): GroundTextureData {
  const size = Math.min(def.size, MAX_TEXTURE_SIZE);
  const tiles = def.pattern === 'tiles';
  const crackAmt = def.cracks ?? 0;
  const gritAmt = def.grit ?? 0;
  const aoAmt = def.ao ?? 0;
  const wetness = def.wetness ?? 0;
  const dryRough = def.roughness ?? 0.9;
  const vor = new PeriodicVoronoi(def.stones, seed);
  const crackVor = crackAmt > 0 ? new PeriodicVoronoi(def.stones * 3, seed + 37, 1) : null;
  const detail = new PeriodicFbm(8, 5, seed + 11);
  const macro = new PeriodicFbm(2, 3, seed + 23);
  const gritN = gritAmt > 0 ? new PeriodicFbm(64, 2, seed + 29) : null;
  const wetN = wetness > 0 ? new PeriodicFbm(3, 4, seed + 31) : null;
  const warp = tiles ? new PeriodicFbm(4, 3, seed + 43) : null;
  const n2 = size * size;
  const height = new Float32Array(n2);
  const stoneM = new Float32Array(n2);
  const base = new Float32Array(n2 * 3);
  const v: VoronoiResult = { f1: 0, f2: 0, id: 0 };
  const cv: VoronoiResult = { f1: 0, f2: 0, id: 0 };
  const gw = def.groutWidth;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const w = (y + 0.5) / size;
      if (warp) {
        // El kesimi karo: kenarlar hafifçe dalgalı.
        const a = warp.sample(u, w) - 0.5;
        const b = warp.sample(w, u) - 0.5;
        sampleTiles(u + a * 0.02, w + b * 0.02, def.stones, seed, v);
      } else vor.sample(u, w, v);
      const edge = (v.f2 - v.f1) * 0.5; // sınıra yaklaşık mesafe (hücre birimi)
      const n = detail.sample(u, w);
      const m = macro.sample(u, w);
      const g = gritN ? gritN.sample(u, w) - 0.5 : 0;
      const stoneMask = smooth(gw, gw + 0.03, edge);
      const bevel = smooth(gw, gw + 0.16, edge);
      const cellR = hash01(v.id, seed);
      const cellTilt = hash01(v.id + 7919, seed) * (tiles ? 0.12 : 0.25);
      // Kılcal çatlak: ince Voronoi kenarları, gürültüyle maskeli (her taşta değil).
      let crack = 0;
      if (crackVor) {
        crackVor.sample(u, w, cv);
        const ce = (cv.f2 - cv.f1) * 0.5;
        crack = (1 - smooth(0.0, 0.035, ce)) * smooth(1 - crackAmt, 1 - crackAmt + 0.2, n * 0.6 + hash01(cv.id, seed + 5) * 0.6) * stoneMask * bevel;
      }
      const i = y * size + x;
      height[i] = stoneMask * (0.55 + 0.3 * bevel + 0.2 * n + cellTilt * (u - w) + g * 0.12 * gritAmt - crack * 0.3) + (1 - stoneMask) * n * 0.08;
      stoneM[i] = stoneMask;

      // Taş rengi: hücre başına iki renk arası + parlaklık sapması + ince gürültü + kenarda koyulaşma.
      const tone = (0.82 + 0.3 * cellR) * (0.72 + 0.5 * n) * (0.7 + 0.3 * bevel) * (1 + g * 0.35 * gritAmt) * (1 - crack * 0.55);
      const mossT = smooth(1 - def.mossAmount, 1, m * 0.7 + n * 0.45 + (1 - bevel) * 0.25) * 0.85;
      for (let c = 0; c < 3; c++) {
        const sh = 16 - c * 8;
        const stone = mix(ch(def.stone, sh), ch(def.stoneAlt, sh), cellR) * tone;
        const grout = ch(def.grout, sh) * (0.7 + 0.6 * n);
        let col = mix(grout, stone, stoneMask);
        col = mix(col, ch(def.moss, sh) * (0.6 + 0.6 * n), mossT);
        base[i * 3 + c] = col;
      }
    }
  }

  // Boşluk AO: yerel ortalamanın altında kalan (derz, çatlak, çukur) yerler kararır.
  const blur = aoAmt > 0 || wetness > 0 ? boxBlurWrap(height, size, Math.max(2, Math.round(size / 64))) : null;
  // Islaklık: düşük frekans leke + alçak yerler; leke içinde çukurlar su seviyesine kadar dolar (düz yüzey).
  const surf = wetness > 0 ? new Float32Array(n2) : height;
  const color = new Uint8Array(n2 * 4);
  const orm = new Uint8Array(n2 * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const h = height[i]!;
      const cavity = blur ? Math.max(0, blur[i]! - h) : 0;
      const ao = 1 - aoAmt * (0.55 * smooth(0, 0.22, cavity) + 0.35 * (1 - stoneM[i]!));
      let wet = 0;
      let water = 0;
      if (wetN) {
        const u = (x + 0.5) / size;
        const w = (y + 0.5) / size;
        const wv = wetN.sample(u, w);
        // Nemli alan (geniş, yumuşak kenarlı); içinde leke biçimli birikinti: su taş tepelerine kadar çıkar
        // (yalnız derzi değil alanı kaplar → düz, ayna gibi leke; derz ağı çizgi gibi parlamaz).
        wet = smooth(1 - wetness, 1 - wetness + 0.25, wv * 0.9 + (1 - h) * 0.15);
        const puddle = smooth(1 - wetness * 0.72, 1 - wetness * 0.72 + 0.07, wv);
        const level = 0.5 + 0.35 * puddle;
        water = puddle * smooth(-0.02, 0.06, level - h);
        surf[i] = puddle > 0 ? mix(h, Math.max(h, level), puddle) : h;
      }
      // Pürüzlülük: kuru taş ± taş başına sapma, derz daha pürüzlü; nemli taş yarıya, su birikintisi ayna gibi.
      const dry = Math.min(1, mix(Math.min(1, dryRough + 0.08), dryRough, stoneM[i]!) + (blur ? (h - blur[i]!) * 0.3 : 0));
      const rough = mix(mix(dry, dry * 0.55, wet), 0.1, water);
      const darken = (1 - 0.38 * wet - 0.12 * water) * mix(1, ao, 0.65);
      const j = i * 4;
      for (let c = 0; c < 3; c++) color[j + c] = clamp255(base[i * 3 + c]! * darken);
      color[j + 3] = 255;
      orm[j] = clamp255(ao * 255);
      orm[j + 1] = clamp255(rough * 255);
      orm[j + 2] = 0;
      orm[j + 3] = clamp255(Math.max(wet, water) * 255);
    }
  }

  // Normal: (su dolu) yüzey yüksekliğinden sarmalanan merkezi fark.
  const normal = new Uint8Array(n2 * 4);
  const k = def.bumpStrength;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size;
    const yd = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size;
      const xr = (x + 1) % size;
      const dx = (surf[y * size + xr]! - surf[y * size + xl]!) * k;
      // Doku satırı y aşağı → v yukarı: (flipY yok, DataTexture'da satır 0 = v 0) — dy doğrudan.
      const dy = (surf[yd + x]! - surf[yu + x]!) * k;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      normal[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[i + 3] = Math.round(Math.min(1, surf[y * size + x]!) * 255);
    }
  }
  return { size, color, normal, orm };
}

export interface GroundTextures {
  map: DataTexture;
  normalMap: DataTexture;
  /** R = AO, G = pürüzlülük (aoMap + roughnessMap olarak aynı doku). */
  ormMap: DataTexture;
}

const cache = new Map<string, GroundTextures>();

/** Bölge yüklenirken bir kez üretilir, önbelleklenir (ART_ASSETS §5). */
export function createGroundTextures(def: GroundTextureDef, seed: number): GroundTextures {
  const key = `${JSON.stringify(def)}#${seed}`;
  let t = cache.get(key);
  if (t) return t;
  const data = generateGroundTexture(def, seed);
  const make = (buf: Uint8Array, srgb: boolean): DataTexture => {
    const tex = new DataTexture(buf, data.size, data.size, RGBAFormat, UnsignedByteType);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  t = { map: make(data.color, true), normalMap: make(data.normal, false), ormMap: make(data.orm, false) };
  cache.set(key, t);
  return t;
}

export function disposeGroundTextures(): void {
  for (const t of cache.values()) {
    t.map.dispose();
    t.normalMap.dispose();
    t.ormMap.dispose();
  }
  cache.clear();
}
