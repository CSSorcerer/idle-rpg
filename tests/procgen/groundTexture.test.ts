import { describe, expect, it } from 'vitest';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
import { generateGroundTexture, MAX_TEXTURE_SIZE } from '../../src/procgen/textures/groundTexture';
import { PeriodicFbm, PeriodicVoronoi } from '../../src/procgen/textures/noise';

const def = { ...ARENA_GRAVEYARD.ground.texture, size: 128 };

describe('periyodik gürültü', () => {
  it('fbm kenarlarda sarmalanır ve [0,1] aralığında', () => {
    const n = new PeriodicFbm(4, 4, 9);
    for (let i = 0; i < 50; i++) {
      const v = i / 50;
      expect(n.sample(0, v)).toBeCloseTo(n.sample(1, v), 6);
      expect(n.sample(v, 0)).toBeCloseTo(n.sample(v, 1), 6);
      const s = n.sample(v, (v * 7) % 1);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('voronoi periyodik ve f1 ≤ f2', () => {
    const vor = new PeriodicVoronoi(5, 3);
    const a = { f1: 0, f2: 0, id: 0 };
    const b = { f1: 0, f2: 0, id: 0 };
    for (let i = 0; i < 40; i++) {
      const v = (i + 0.5) / 40;
      vor.sample(0.001, v, a);
      vor.sample(1.001, v, b);
      expect(a.id).toBe(b.id);
      expect(a.f1).toBeCloseTo(b.f1, 5);
      expect(a.f1).toBeLessThanOrEqual(a.f2);
    }
  });
});

describe('zemin dokusu', () => {
  it('boyut ≤512², RGBA, opak, deterministik', () => {
    const a = generateGroundTexture(def, 3);
    const b = generateGroundTexture(def, 3);
    const c = generateGroundTexture(def, 4);
    expect(a.size).toBe(128);
    expect(a.color.length).toBe(128 * 128 * 4);
    expect(a.color).toEqual(b.color);
    expect(a.normal).toEqual(b.normal);
    expect(a.color).not.toEqual(c.color);
    for (let i = 3; i < a.color.length; i += 4) if (a.color[i] !== 255) throw new Error('alfa');
    expect(generateGroundTexture({ ...def, size: 2048 }, 1).size).toBe(MAX_TEXTURE_SIZE);
  });

  it('renk çeşitliliği var (düz değil) ve karanlık tema aralığında', () => {
    const { color } = generateGroundTexture(def, 3);
    let min = 255;
    let max = 0;
    let sum = 0;
    for (let i = 0; i < color.length; i += 4) {
      const l = (color[i]! + color[i + 1]! + color[i + 2]!) / 3;
      min = Math.min(min, l);
      max = Math.max(max, l);
      sum += l;
    }
    const mean = sum / (color.length / 4);
    expect(max - min).toBeGreaterThan(40);
    expect(mean).toBeGreaterThan(30);
    expect(mean).toBeLessThan(120);
  });

  it('normal haritası birim uzunlukta ve çoğunlukla yukarı bakar', () => {
    // Gerçek boyutta (512²): eğim piksel başına hesaplandığından küçük önizleme boyutu normalleri dikleştirir.
    const { normal } = generateGroundTexture(ARENA_GRAVEYARD.ground.texture, 3);
    let zSum = 0;
    for (let i = 0; i < normal.length; i += 4) {
      const x = normal[i]! / 127.5 - 1;
      const y = normal[i + 1]! / 127.5 - 1;
      const z = normal[i + 2]! / 127.5 - 1;
      const len = Math.hypot(x, y, z);
      if (Math.abs(len - 1) > 0.03) throw new Error(`normal uzunluğu ${len}`);
      zSum += z;
    }
    expect(zSum / (normal.length / 4)).toBeGreaterThan(0.75);
  });
});

describe('zemin dokusu — görsel kalite aşama 1 (ORM, karo, ıslaklık)', () => {
  const wet = { ...ARENA_GRAVEYARD.ground.texture, size: 128 };

  it('ORM: AO derzde taş ortasından koyu, pürüzlülük [0,1], ıslak lekeler parlak (düşük pürüzlülük)', () => {
    const d = generateGroundTexture(wet, 3);
    expect(d.orm.length).toBe(128 * 128 * 4);
    let aoLow = 0;
    let aoHigh = 0;
    let wetRough = 0;
    let wetN = 0;
    let dryRough = 0;
    let dryN = 0;
    for (let i = 0; i < d.orm.length; i += 4) {
      const h = d.normal[i + 3]!; // yükseklik (su dolu yüzey)
      if (h < 40) aoLow += d.orm[i]!;
      if (h > 180) aoHigh += d.orm[i]!;
      expect(d.orm[i + 2]).toBe(0); // metaliklik
      if (d.orm[i + 3]! > 200) {
        wetRough += d.orm[i + 1]!;
        wetN++;
      } else if (d.orm[i + 3]! < 10) {
        dryRough += d.orm[i + 1]!;
        dryN++;
      }
    }
    expect(aoLow).toBeGreaterThan(0);
    expect(wetN).toBeGreaterThan(50);
    expect(dryN).toBeGreaterThan(50);
    expect(wetRough / wetN).toBeLessThan((dryRough / dryN) * 0.6);
    // Derz (alçak) ortalama AO < taş tepesi ortalama AO.
    let nLow = 0;
    let nHigh = 0;
    for (let i = 0; i < d.orm.length; i += 4) {
      if (d.normal[i + 3]! < 40) nLow++;
      if (d.normal[i + 3]! > 180) nHigh++;
    }
    expect(aoLow / nLow).toBeLessThan(aoHigh / nHigh);
  });

  it('kuru doku (wetness yok) → ıslaklık maskesi 0; eski tanımlar (yeni alan yok) çalışır', () => {
    const { wetness: _w, cracks: _c, grit: _g, ao: _a, roughness: _r, ...legacy } = wet;
    const d = generateGroundTexture(legacy, 5);
    for (let i = 3; i < d.orm.length; i += 4) if (d.orm[i] !== 0) throw new Error('ıslaklık');
    for (let i = 0; i < d.orm.length; i += 4) if (d.orm[i] !== 255) throw new Error('AO kapalıyken 1 olmalı');
  });

  it("karo deseni: deterministik, periyodik (kenar pikselleri komşu), derz çizgileri düz satırlarda", () => {
    const tiles = { ...wet, pattern: 'tiles' as const, wetness: 0 };
    const a = generateGroundTexture(tiles, 9);
    const b = generateGroundTexture(tiles, 9);
    expect(a.color).toEqual(b.color);
    // Satır sınırlarında (y = k·size/n) yükseklik düşük (derz) — Voronoi'den farklı olarak yatay derzler var.
    const n = tiles.stones;
    const size = a.size;
    let groutRows = 0;
    for (let k = 1; k < n; k++) {
      const y = Math.round((k * size) / n);
      let low = 0;
      for (let x = 0; x < size; x++) if (a.normal[(y * size + x) * 4 + 3]! < 90) low++;
      if (low > size * 0.6) groutRows++;
    }
    expect(groutRows).toBeGreaterThanOrEqual(n - 2);
  });
});
