import { describe, expect, it } from 'vitest';
import { ZoneTransition } from '../../src/world/ZoneTransition';

const T = { fadeOutMs: 300, holdMs: 100, fadeInMs: 400 };
const run = (z: ZoneTransition, sec: number, dt = 1 / 60) => {
  for (let t = 0; t < sec; t += dt) z.update(dt);
};

describe('ZoneTransition', () => {
  it('kararma → tam siyahta değişim (bir kez) → bekleme → açılma → boşta', () => {
    const z = new ZoneTransition(T);
    let swaps = 0;
    let fadeAtSwap = -1;
    z.start(() => {
      swaps++;
      fadeAtSwap = z.fade;
    });
    expect(z.active).toBe(true);
    run(z, 0.15);
    expect(z.fade).toBeGreaterThan(0.3);
    expect(z.fade).toBeLessThan(0.7);
    expect(swaps).toBe(0);
    run(z, 0.2);
    expect(swaps).toBe(1);
    expect(fadeAtSwap).toBe(1);
    expect(z.phase).toBe('hold');
    run(z, 0.12);
    expect(z.phase).toBe('in');
    run(z, 0.5);
    expect(z.fade).toBe(0);
    expect(z.active).toBe(false);
    expect(swaps).toBe(1);
  });

  it('kararma sırasında yeni istek: yalnızca son değişim uygulanır', () => {
    const z = new ZoneTransition(T);
    const log: string[] = [];
    z.start(() => log.push('a'));
    run(z, 0.1);
    z.start(() => log.push('b'));
    run(z, 1.5);
    expect(log).toEqual(['b']);
  });

  it('açılma sırasında yeni istek: mevcut karanlıktan yeniden kararır', () => {
    const z = new ZoneTransition(T);
    const log: string[] = [];
    z.start(() => log.push('a'));
    run(z, 0.45);
    run(z, 0.1);
    expect(z.phase).toBe('in');
    const f = z.fade;
    z.start(() => log.push('b'));
    z.update(0.001);
    expect(z.fade).toBeGreaterThanOrEqual(f);
    run(z, 1.5);
    expect(log).toEqual(['a', 'b']);
    expect(z.active).toBe(false);
  });
});
