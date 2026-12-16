/**
 * Hasar sayısı karakter atlası (Görev 5, TD-09/TD-16): karakterler çizgi (polyline) olarak tanımlanır,
 * her piksel için çizgilere uzaklık hesaplanıp yumuşak dolgu + dış hat kanalları üretilir. DOM/canvas yok →
 * Node'da test edilir. R = dolgu kapsaması, G = dış hat kapsaması (dolgunun üst kümesi).
 * Atlas satır 0 = dokunun altı (DataTexture, flipY yok).
 */
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { DAMAGE_NUMBERS } from '../../data/presentation';

type Pt = readonly [number, number];
/** Karakter alanı: x 0..0.6, y 0..1 (yukarı), birim = karakter yüksekliği. */
interface GlyphDef {
  strokes: readonly (readonly Pt[])[];
  /** Yatay ilerleme (karakter yüksekliği oranı). */
  advance: number;
}

const flip = (s: readonly Pt[]): Pt[] => s.map(([x, y]) => [0.6 - x, 1 - y] as const);

const SIX: Pt[] = [
  [0.55, 0.93], [0.4, 1], [0.2, 1], [0.05, 0.86], [0, 0.55], [0, 0.15], [0.15, 0], [0.45, 0],
  [0.6, 0.15], [0.6, 0.42], [0.45, 0.57], [0.15, 0.57], [0, 0.45],
];

const D = 0.68;
export const GLYPHS: Readonly<Record<string, GlyphDef>> = {
  '0': { advance: D, strokes: [[[0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.15], [0.15, 0]]] },
  '1': { advance: 0.56, strokes: [[[0.1, 0.78], [0.32, 1], [0.32, 0]], [[0.12, 0], [0.52, 0]]] },
  '2': { advance: D, strokes: [[[0, 0.8], [0.12, 0.96], [0.3, 1], [0.48, 0.96], [0.6, 0.8], [0.57, 0.6], [0, 0], [0.6, 0]]] },
  '3': {
    advance: D,
    strokes: [
      [[0, 0.9], [0.15, 1], [0.45, 1], [0.6, 0.87], [0.6, 0.66], [0.45, 0.54], [0.2, 0.54]],
      [[0.45, 0.54], [0.6, 0.4], [0.6, 0.13], [0.45, 0], [0.15, 0], [0, 0.1]],
    ],
  },
  '4': { advance: D, strokes: [[[0.46, 0], [0.46, 1], [0, 0.32], [0.62, 0.32]]] },
  '5': { advance: D, strokes: [[[0.58, 1], [0.06, 1], [0.03, 0.56], [0.3, 0.62], [0.5, 0.58], [0.6, 0.42], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.1]]] },
  '6': { advance: D, strokes: [SIX] },
  '7': { advance: D, strokes: [[[0, 1], [0.6, 1], [0.2, 0]]] },
  '8': {
    advance: D,
    strokes: [[
      [0.3, 0.55], [0.08, 0.63], [0.04, 0.83], [0.16, 1], [0.44, 1], [0.56, 0.83], [0.52, 0.63], [0.3, 0.55],
      [0.04, 0.45], [0, 0.18], [0.15, 0], [0.45, 0], [0.6, 0.18], [0.56, 0.45], [0.3, 0.55],
    ]],
  },
  '9': { advance: D, strokes: [flip(SIX)] },
  '.': { advance: 0.32, strokes: [[[0.3, 0.02], [0.3, 0.04]]] },
  K: { advance: D, strokes: [[[0, 0], [0, 1]], [[0.6, 1], [0, 0.4]], [[0.17, 0.57], [0.6, 0]]] },
  M: { advance: 0.74, strokes: [[[0, 0], [0, 1], [0.3, 0.45], [0.6, 1], [0.6, 0]]] },
  B: {
    advance: D,
    strokes: [
      [[0, 0], [0, 1], [0.42, 1], [0.56, 0.88], [0.56, 0.65], [0.42, 0.54], [0, 0.54]],
      [[0.42, 0.54], [0.6, 0.41], [0.6, 0.13], [0.45, 0], [0, 0]],
    ],
  },
  T: { advance: D, strokes: [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]] },
};

/** Atlas sırası: indeks = karakter kodu (DamageNumberPool bunu kullanır). */
export const GLYPH_ORDER = '0123456789.KMBT';

export interface GlyphAtlas {
  texture: DataTexture;
  width: number;
  height: number;
  cols: number;
  rows: number;
  /** Hücre boyutu karakter yüksekliği biriminde (shader quad boyutu). */
  cellW: number;
  cellH: number;
  /** GLYPH_ORDER sırasıyla ilerleme değerleri. */
  advances: Float32Array;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const ex = px - (ax + t * dx);
  const ey = py - (ay + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

const smooth = (edge: number, aa: number, d: number): number => {
  const x = (edge + aa - d) / (2 * aa);
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
};

/** Atlas piksel verisini üretir (saf hesap; test edilebilir). */
export function buildGlyphPixels(cfg = DAMAGE_NUMBERS.atlas): { data: Uint8Array; width: number; height: number; rows: number } {
  const rows = Math.ceil(GLYPH_ORDER.length / cfg.cols);
  const width = cfg.cellW * cfg.cols;
  const height = cfg.cellH * rows;
  const data = new Uint8Array(width * height * 4);
  const g = cfg.glyphPx;
  const aa = 0.9 / g; // ~1 px kenar yumuşatma
  for (let gi = 0; gi < GLYPH_ORDER.length; gi++) {
    const def = GLYPHS[GLYPH_ORDER[gi]!]!;
    const col = gi % cfg.cols;
    const row = Math.floor(gi / cfg.cols);
    const ox = col * cfg.cellW;
    const oy = row * cfg.cellH;
    for (let y = 0; y < cfg.cellH; y++) {
      for (let x = 0; x < cfg.cellW; x++) {
        // Piksel merkezi → karakter alanı (hücre merkezi = (0.3, 0.5)).
        const gx = (x + 0.5 - cfg.cellW / 2) / g + 0.3;
        const gy = (y + 0.5 - cfg.cellH / 2) / g + 0.5;
        let d = Infinity;
        for (const s of def.strokes) {
          for (let k = 0; k + 1 < s.length; k++) {
            const a = s[k]!;
            const b = s[k + 1]!;
            const dd = segDist(gx, gy, a[0], a[1], b[0], b[1]);
            if (dd < d) d = dd;
          }
        }
        const i = ((oy + y) * width + ox + x) * 4;
        const fill = smooth(cfg.stroke, aa, d);
        const outline = Math.max(fill, smooth(cfg.outline, aa, d));
        data[i] = Math.round(fill * 255);
        data[i + 1] = Math.round(outline * 255);
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
  }
  return { data, width, height, rows };
}

let cached: GlyphAtlas | null = null;

/** Paylaşılan atlas (tek doku, TD-09). */
export function getGlyphAtlas(): GlyphAtlas {
  if (cached) return cached;
  const cfg = DAMAGE_NUMBERS.atlas;
  const { data, width, height, rows } = buildGlyphPixels(cfg);
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  texture.name = 'glyphAtlas';
  const advances = new Float32Array(GLYPH_ORDER.length);
  for (let i = 0; i < GLYPH_ORDER.length; i++) advances[i] = GLYPHS[GLYPH_ORDER[i]!]!.advance;
  cached = { texture, width, height, cols: cfg.cols, rows, cellW: cfg.cellW / cfg.glyphPx, cellH: cfg.cellH / cfg.glyphPx, advances };
  return cached;
}
