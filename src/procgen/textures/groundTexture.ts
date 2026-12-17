/**
 * Prosedürel zemin dokusu: dikişsiz döşenen taş döşeme (Voronoi taşlar + derz + yosun) renk ve normal haritası.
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
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ch = (hex: number, s: number): number => (hex >> s) & 0xff;
/** Hücre kimliğinden [0,1) karma. */
const hash01 = (n: number, seed: number): number => {
  let h = Math.imul(n ^ seed, 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function generateGroundTexture(def: GroundTextureDef, seed: number): GroundTextureData {
  const size = Math.min(def.size, MAX_TEXTURE_SIZE);
  const vor = new PeriodicVoronoi(def.stones, seed);
  const detail = new PeriodicFbm(8, 5, seed + 11);
  const macro = new PeriodicFbm(2, 3, seed + 23);
  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const v: VoronoiResult = { f1: 0, f2: 0, id: 0 };
  const gw = def.groutWidth;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const w = (y + 0.5) / size;
      vor.sample(u, w, v);
      const edge = (v.f2 - v.f1) * 0.5; // sınıra yaklaşık mesafe (hücre birimi)
      const n = detail.sample(u, w);
      const m = macro.sample(u, w);
      const stoneMask = smooth(gw, gw + 0.03, edge);
      const bevel = smooth(gw, gw + 0.16, edge);
      const cellR = hash01(v.id, seed);
      const cellTilt = hash01(v.id + 7919, seed) * 0.25;
      height[y * size + x] = stoneMask * (0.55 + 0.3 * bevel + 0.2 * n + cellTilt * (u - w)) + (1 - stoneMask) * n * 0.08;

      // Taş rengi: hücre başına iki renk arası + parlaklık sapması + ince gürültü + kenarda koyulaşma.
      const tone = (0.82 + 0.3 * cellR) * (0.72 + 0.5 * n) * (0.7 + 0.3 * bevel);
      const mossT = smooth(1 - def.mossAmount, 1, m * 0.7 + n * 0.45 + (1 - bevel) * 0.25) * 0.85;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const sh = 16 - c * 8;
        const stone = mix(ch(def.stone, sh), ch(def.stoneAlt, sh), cellR) * tone;
        const grout = ch(def.grout, sh) * (0.7 + 0.6 * n);
        let col = mix(grout, stone, stoneMask);
        col = mix(col, ch(def.moss, sh) * (0.6 + 0.6 * n), mossT);
        color[i + c] = Math.max(0, Math.min(255, Math.round(col)));
      }
      color[i + 3] = 255;
    }
  }

  // Normal: yükseklikten sarmalanan merkezi fark.
  const normal = new Uint8Array(size * size * 4);
  const k = def.bumpStrength;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size;
    const yd = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size;
      const xr = (x + 1) % size;
      const dx = (height[y * size + xr]! - height[y * size + xl]!) * k;
      // Doku satırı y aşağı → v yukarı: (flipY yok, DataTexture'da satır 0 = v 0) — dy doğrudan.
      const dy = (height[yd + x]! - height[yu + x]!) * k;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      normal[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[i + 3] = Math.round(height[y * size + x]! * 255);
    }
  }
  return { size, color, normal };
}

export interface GroundTextures {
  map: DataTexture;
  normalMap: DataTexture;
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
  t = { map: make(data.color, true), normalMap: make(data.normal, false) };
  cache.set(key, t);
  return t;
}

export function disposeGroundTextures(): void {
  for (const t of cache.values()) {
    t.map.dispose();
    t.normalMap.dispose();
  }
  cache.clear();
}
