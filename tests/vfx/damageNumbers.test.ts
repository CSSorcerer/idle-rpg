import { describe, expect, it } from 'vitest';
import { DAMAGE_NUMBERS } from '../../src/data/presentation';
import { buildGlyphPixels, getGlyphAtlas, GLYPH_ORDER } from '../../src/procgen/textures/glyphAtlas';
import { DamageNumberPool, formatAmount, numberAnim, softClampNdcY } from '../../src/vfx/damageNumberPool';
import { DamageNumbers } from '../../src/vfx/DamageNumbers';

const str = (n: number) => {
  const out = new Uint8Array(DAMAGE_NUMBERS.maxGlyphs);
  const len = formatAmount(n, out);
  return Array.from(out.subarray(0, len), (g) => GLYPH_ORDER[g]).join('');
};

describe('hasar sayısı biçimi', () => {
  it('tam sayı ve kısaltmalar', () => {
    expect(str(0)).toBe('0');
    expect(str(7)).toBe('7');
    expect(str(1234)).toBe('1234');
    expect(str(9999)).toBe('9999');
    expect(str(12345)).toBe('12.3K');
    expect(str(456789)).toBe('456K');
    expect(str(7_850_000)).toBe('7.8M');
    expect(str(3.2e9)).toBe('3.2B');
    expect(str(5e13)).toBe('50.0T');
    expect(str(12.6)).toBe('13');
  });
  it('kapasiteyi aşmaz', () => {
    const out = new Uint8Array(3);
    expect(formatAmount(123456789, out)).toBeLessThanOrEqual(3);
  });
});

describe('DamageNumberPool', () => {
  it('kapasite sınırı: doluysa en eskiyi geri dönüştürür', () => {
    const p = new DamageNumberPool(4, 7, 1);
    const first = p.spawn(0, 0, 0, 1, 'normal');
    for (let i = 0; i < 3; i++) p.spawn(0, 0, 0, 2 + i, 'normal');
    expect(p.active).toBe(4);
    const fifth = p.spawn(0, 0, 0, 99, 'crit');
    expect(p.active).toBe(4);
    expect(p.items.length).toBe(4);
    expect(fifth).toBe(first); // en eski yuva yeniden kullanıldı
    expect(fifth.kind).toBe('crit');
  });
  it('ömür dolunca söner; kritik daha uzun yaşar', () => {
    const p = new DamageNumberPool(8, 7, 1);
    const n = p.spawn(0, 0, 0, 5, 'normal');
    const c = p.spawn(0, 0, 0, 5, 'crit');
    p.update(DAMAGE_NUMBERS.life + 0.01);
    expect(n.active).toBe(false);
    expect(c.active).toBe(true);
    p.update(DAMAGE_NUMBERS.critLife);
    expect(p.active).toBe(0);
  });
  it('animasyon: yükselir, pop sonra 1, sonunda saydam', () => {
    const p = new DamageNumberPool(1, 7, 1);
    const it = p.spawn(0, 0, 0, 5, 'normal');
    const a = { rise: 0, scale: 0, alpha: 0 };
    numberAnim(it, a);
    expect(a.scale).toBeGreaterThan(1);
    expect(a.alpha).toBe(1);
    it.age = it.life * 0.999;
    numberAnim(it, a);
    expect(a.scale).toBe(1);
    expect(a.rise).toBeGreaterThan(DAMAGE_NUMBERS.rise * 0.95);
    expect(a.alpha).toBeLessThan(0.01);
  });
});

describe('DamageNumbers (instanced)', () => {
  it('karakter başına bir örnek, kapasiteyi aşmaz, söner', () => {
    const d = new DamageNumbers(new DamageNumberPool(5, 7, 3));
    d.spawn(0, 1, 0, 1234, 'normal');
    d.spawn(0, 1, 0, 56, 'crit');
    d.update(0.016);
    expect(d.instanceCount).toBe(4 + 2);
    for (let i = 0; i < 50; i++) d.spawn(0, 1, 0, 123456789012, 'hero');
    d.update(0.016);
    expect(d.pool.active).toBe(5);
    expect(d.instanceCount).toBeLessThanOrEqual(d.maxInstances);
    d.update(2);
    expect(d.instanceCount).toBe(0);
    expect(d.mesh.frustumCulled).toBe(false);
    d.dispose();
  });
});

describe('karakter atlası', () => {
  it('boyut, determinizm, her karakter boyalı ve hücre kenarları boş', () => {
    const cfg = DAMAGE_NUMBERS.atlas;
    const a = buildGlyphPixels();
    const b = buildGlyphPixels();
    expect(a.data).toEqual(b.data);
    expect(a.width).toBe(cfg.cellW * cfg.cols);
    expect(a.width).toBeLessThanOrEqual(512);
    expect(a.height).toBeLessThanOrEqual(512);
    for (let gi = 0; gi < GLYPH_ORDER.length; gi++) {
      const ox = (gi % cfg.cols) * cfg.cellW;
      const oy = Math.floor(gi / cfg.cols) * cfg.cellH;
      let fill = 0;
      let edge = 0;
      for (let y = 0; y < cfg.cellH; y++) {
        for (let x = 0; x < cfg.cellW; x++) {
          const i = ((oy + y) * a.width + ox + x) * 4;
          fill += a.data[i]!;
          expect(a.data[i + 1]!).toBeGreaterThanOrEqual(a.data[i]!); // dış hat ⊇ dolgu
          if (y === 0 || y === cfg.cellH - 1 || x === 0 || x === cfg.cellW - 1) edge += a.data[i + 1]!;
        }
      }
      expect(fill, GLYPH_ORDER[gi]).toBeGreaterThan(0);
      expect(edge, GLYPH_ORDER[gi]).toBe(0); // komşu hücreye taşma yok
    }
    const atlas = getGlyphAtlas();
    expect(getGlyphAtlas()).toBe(atlas);
    expect(atlas.advances.length).toBe(GLYPH_ORDER.length);
  });

  it('yığılma (Görev 22): aynı hedefe kısa sürede düşen sayılar üst üste dizilir, süre geçince sıfırlanır', () => {
    const p = new DamageNumberPool(12, 7, 1);
    const ys = [0, 1, 2].map(() => p.spawn(1, 2, 3, 10, 'normal').y);
    expect(ys).toEqual([2, 2 + DAMAGE_NUMBERS.stackStep, 2 + 2 * DAMAGE_NUMBERS.stackStep]);
    // Başka hedef etkilenmez.
    expect(p.spawn(-1, 2, 3, 10, 'normal').y).toBe(2);
    // stackMax katta başa döner.
    for (let i = 3; i < DAMAGE_NUMBERS.stackMax; i++) p.spawn(1, 2, 3, 10, 'normal');
    expect(p.spawn(1, 2, 3, 10, 'normal').y).toBe(2);
    p.update(DAMAGE_NUMBERS.stackWindow + 0.01);
    expect(p.spawn(1, 2, 3, 10, 'crit').y).toBe(2);
  });
});

describe('ekran üst sınırı (HUD bandı)', () => {
  const { start, max } = DAMAGE_NUMBERS.screenClamp;
  it('başlangıcın altı aynen; üstü monoton, max’a ulaşmaz (boss sayıları HUD’u örtmez)', () => {
    expect(softClampNdcY(-0.5, start, max)).toBe(-0.5);
    expect(softClampNdcY(start, start, max)).toBe(start);
    let prev: number = start;
    for (let y = start + 0.02; y < 3; y += 0.02) {
      const v = softClampNdcY(y, start, max);
      expect(v).toBeGreaterThan(prev - 1e-12);
      expect(v).toBeLessThan(max);
      expect(v).toBeLessThanOrEqual(y);
      prev = v;
    }
    // Başlangıca yakın sayılar neredeyse kaymaz (normal düşman sayıları etkilenmez).
    expect(start + 0.02 - softClampNdcY(start + 0.02, start, max)).toBeLessThan(0.001);
  });
  it('geçersiz aralıkta (max ≤ start) dokunmaz; shader aynı aralığı kullanır', () => {
    expect(softClampNdcY(0.9, 0.5, 0.5)).toBe(0.9);
    expect(max).toBeGreaterThan(start);
    expect(max).toBeLessThan(0.6);
    const dn = new DamageNumbers();
    expect(dn.mesh.material.uniforms.uClampY!.value).toEqual([start, max]);
    expect(dn.mesh.material.vertexShader).toContain('tanh');
    dn.dispose();
  });
});
