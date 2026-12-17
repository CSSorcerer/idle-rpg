import { describe, expect, it } from 'vitest';
import { Vector2, type WebGLRenderer } from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { PostFx, PostFxSwitch } from '../../src/render/PostFx';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { ARENAS } from '../../src/data/arenas';
import { POST_FX } from '../../src/data/presentation';

/** WebGL'siz sahte renderer: composer kurulumu yalnız boyut/pixelRatio okur. */
const stubRenderer = (w = 412, h = 915, pr = 2) =>
  ({ getSize: (v: Vector2) => v.set(w, h), getPixelRatio: () => pr }) as unknown as WebGLRenderer;

describe('PostFx (Görev 15, TD-10)', () => {
  it('yalnız high bloom (post-fx) açar', () => {
    expect(QUALITY_LEVELS.filter((q) => QUALITY_PRESETS[q].bloom)).toEqual(['high']);
  });

  it('kalite değişimi: composer var/yok, sökülünce dispose, sızıntı yok', () => {
    let alive = 0;
    const sw = new PostFxSwitch(() => {
      alive++;
      return { dispose: () => alive-- };
    });
    const seq = ['low', 'high', 'high', 'medium', 'high', 'low', 'medium'] as const;
    const has: boolean[] = [];
    for (const q of seq) has.push(sw.sync(QUALITY_PRESETS[q].bloom) !== null);
    expect(has).toEqual([false, true, true, false, true, false, false]);
    expect(sw.created).toBe(2);
    expect(sw.disposed).toBe(2);
    expect(alive).toBe(0);
    sw.sync(true);
    sw.dispose();
    expect(alive).toBe(0);
    expect(sw.instance).toBeNull();
  });

  it('zincir: render → bloom (yarım çözünürlük) → derecelendirme → çıktı; dispose tüm hedefleri bırakır', () => {
    const fx = new PostFx(stubRenderer(), 4);
    const passes = fx.composer.passes;
    expect(passes.length).toBe(4);
    expect(passes[0]).toBe(fx.renderPass);
    expect(passes[1]).toBeInstanceOf(UnrealBloomPass);
    expect(passes[3]).toBe(fx.output);
    expect(fx.composer.renderTarget1.samples).toBe(4);
    fx.setSize(412, 915, 2);
    expect(fx.composer.renderTarget1.width).toBe(824);
    // Bloom'un ilk (en büyük) hedefi tam çözünürlüğün yarısı.
    expect(fx.bloom.renderTargetBright.width).toBe(412);
    expect(fx.bloom.renderTargetBright.height).toBeLessThanOrEqual(915);

    const targets = [fx.composer.renderTarget1, fx.composer.renderTarget2, fx.bloom.renderTargetBright, ...fx.bloom.renderTargetsHorizontal, ...fx.bloom.renderTargetsVertical];
    let freed = 0;
    for (const t of targets) t.addEventListener('dispose', () => freed++);
    fx.dispose();
    expect(freed).toBe(targets.length);
  });

  it('arena derecelendirmesi: bloom gücü + vinyet uygulanır, tüm arenalarda geçerli aralıkta', () => {
    const fx = new PostFx(stubRenderer(), 0);
    for (const def of Object.values(ARENAS)) {
      const g = def.grade;
      expect(g.exposure).toBeGreaterThan(0.6);
      expect(g.exposure).toBeLessThan(1.6);
      expect(g.vignette).toBeGreaterThanOrEqual(0);
      expect(g.vignette).toBeLessThanOrEqual(1);
      fx.setGrade(g);
      expect(fx.bloom.strength).toBeCloseTo(POST_FX.bloom.strength * g.bloom);
      expect(fx.grade.uniforms['uVignette']!.value).toBe(g.vignette);
    }
    fx.dispose();
  });
});
