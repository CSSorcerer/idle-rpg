import { describe, expect, it } from 'vitest';
import { Color, Vector2, Vector3, type WebGLRenderer } from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { PostFx, PostFxSwitch, type PostFxMode } from '../../src/render/PostFx';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { cssVignette, postFxMode } from '../../src/render/Renderer';
import { ARENAS } from '../../src/data/arenas';
import { POST_FX } from '../../src/data/presentation';

/** WebGL'siz sahte renderer: composer kurulumu yalnız boyut/pixelRatio okur. */
const stubRenderer = (w = 412, h = 915, pr = 2) =>
  ({ getSize: (v: Vector2) => v.set(w, h), getPixelRatio: () => pr, toneMappingExposure: 1 }) as unknown as WebGLRenderer;

describe('PostFx (Görev 15 + görsel kalite aşama 1, TD-10)', () => {
  it('kalite → mod: low yok (ucuz), medium derecelendirme, high bloom + derecelendirme', () => {
    expect(QUALITY_LEVELS.map(postFxMode)).toEqual([null, 'grade', 'bloom']);
    expect(QUALITY_LEVELS.filter((q) => QUALITY_PRESETS[q].bloom)).toEqual(['high']);
  });

  it('kalite değişimi: mod değişince eski composer dispose + yenisi kurulur, aynı mod → işlem yok, sızıntı yok', () => {
    let alive = 0;
    const made: PostFxMode[] = [];
    const sw = new PostFxSwitch((mode: PostFxMode) => {
      alive++;
      made.push(mode);
      return { dispose: () => alive-- };
    });
    const seq = ['low', 'high', 'high', 'medium', 'high', 'low', 'medium'] as const;
    const has: boolean[] = [];
    for (const q of seq) has.push(sw.sync(postFxMode(q)) !== null);
    expect(has).toEqual([false, true, true, true, true, false, true]);
    expect(made).toEqual(['bloom', 'grade', 'bloom', 'grade']);
    expect(sw.created).toBe(4);
    expect(sw.disposed).toBe(3);
    expect(alive).toBe(1);
    expect(sw.mode).toBe('grade');
    sw.dispose();
    expect(alive).toBe(0);
    expect(sw.instance).toBeNull();
  });

  it('high zinciri: render → bloom (yarım çözünürlük) → birleşik derecelendirme/çıkış; dispose tüm hedefleri bırakır', () => {
    const fx = new PostFx(stubRenderer(), 'bloom', 4);
    const passes = fx.composer.passes;
    expect(passes.length).toBe(3);
    expect(passes[0]).toBe(fx.renderPass);
    expect(passes[1]).toBeInstanceOf(UnrealBloomPass);
    expect(passes[2]).toBe(fx.grade);
    // Ton eşleme + sRGB derecelendirme geçişinin içinde (three ön eki ikinci kez eklemesin).
    expect(fx.grade.material.toneMapped).toBe(false);
    expect(fx.composer.renderTarget1.samples).toBe(4);
    fx.setSize(412, 915, 2);
    expect(fx.composer.renderTarget1.width).toBe(824);
    const bloom = fx.bloom!;
    expect(bloom.renderTargetBright.width).toBe(412);
    expect(bloom.renderTargetBright.height).toBeLessThanOrEqual(915);

    const targets = [fx.composer.renderTarget1, fx.composer.renderTarget2, bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical];
    let freed = 0;
    for (const t of targets) t.addEventListener('dispose', () => freed++);
    fx.dispose();
    expect(freed).toBe(targets.length);
  });

  it('medium zinciri: bloom yok, iki geçiş (render → derecelendirme/çıkış)', () => {
    const fx = new PostFx(stubRenderer(), 'grade', 4);
    expect(fx.bloom).toBeNull();
    expect(fx.composer.passes).toEqual([fx.renderPass, fx.grade]);
    fx.dispose();
  });

  it('arena derecelendirmesi: bloom gücü, vinyet, lift/gamma/gain, grain uygulanır; tüm arenalarda makul aralıkta', () => {
    const fx = new PostFx(stubRenderer(), 'bloom', 0);
    for (const def of Object.values(ARENAS)) {
      const g = def.grade;
      expect(g.exposure).toBeGreaterThan(0.6);
      expect(g.exposure).toBeLessThan(1.6);
      expect(g.vignette).toBeGreaterThanOrEqual(0);
      expect(g.vignette).toBeLessThanOrEqual(1);
      expect(g.grain).toBeGreaterThanOrEqual(0);
      expect(g.grain).toBeLessThanOrEqual(0.08);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(g.lift[i]!)).toBeLessThan(0.05);
        expect(g.gamma[i]!).toBeGreaterThan(0.8);
        expect(g.gamma[i]!).toBeLessThan(1.25);
        expect(g.gain[i]!).toBeGreaterThan(0.8);
        expect(g.gain[i]!).toBeLessThan(1.25);
      }
      // Soğuk gölge + sıcak parlak (tamamlayıcı kontrast): lift mavi ≥ kırmızı, gain kırmızı ≥ mavi.
      expect(g.lift[2]).toBeGreaterThanOrEqual(g.lift[0]);
      expect(g.gain[0]).toBeGreaterThanOrEqual(g.gain[2]);
      fx.setGrade(g);
      const u = fx.grade.uniforms;
      expect(fx.bloom!.strength).toBeCloseTo(POST_FX.bloom.strength * g.bloom);
      expect(u['uVignette']!.value).toBe(g.vignette);
      expect((u['uLift']!.value as Vector3).toArray()).toEqual([...g.lift]);
      expect((u['uGain']!.value as Vector3).toArray()).toEqual([...g.gain]);
      expect(u['uGrain']!.value).toBe(g.grain);
      expect((u['uVignetteColor']!.value as Color).getHex()).toBe(g.vignetteColor);
    }
    // Pozlama her karede renderer'dan okunur.
    const r = stubRenderer();
    const fx2 = new PostFx(r, 'grade', 0);
    (r as unknown as { toneMappingExposure: number }).toneMappingExposure = 1.23;
    fx2.composer.render = () => {};
    fx2.render(null as never, null as never, 0.5);
    expect(fx2.grade.uniforms['uExposure']!.value).toBe(1.23);
    expect(fx2.grade.uniforms['uTime']!.value).toBe(0.5);
    fx2.dispose();
    fx.dispose();
  });

  it('low: CSS vinyet gradyanı arena renginden, şiddet vinyetle orantılı', () => {
    const g = ARENAS.graveyard.grade;
    const css = cssVignette(g);
    const c = g.vignetteColor;
    expect(css).toContain(`rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},0)`);
    expect(css).toContain((g.vignette * 0.95).toFixed(3));
    expect(cssVignette({ ...g, vignette: 2 })).toContain('0.950');
  });
});
