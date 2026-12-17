/**
 * Görev 22: art arda ölümde geri çekilme + otomatik ilerleme (RETREAT_RULES). fastForward ≡ runTicks korunur.
 */
import { describe, expect, it } from 'vitest';
import { RETREAT_RULES } from '../../src/data/combat';
import { Combat } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import type { SimEvents } from '../../src/sim/events';

type Ev = { [K in keyof SimEvents]: { type: K; p: SimEvents[K] } }[keyof SimEvents];
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => log.push({ type, p } as Ev);
  return { log, emit };
}
const MIN = 600; // tick / dk (100 ms adım)
const weak = (startStage: number, emit?: ReturnType<typeof recorder>['emit'], heroLevel = 5) =>
  new Combat({ seed: 3, startStage, heroLevel, loot: false, xp: false, inventory: new Inventory({ autoEquip: false }), emit });
const fails = (log: Ev[]) => log.filter((e): e is Extract<Ev, { type: 'stage:fail' }> => e.type === 'stage:fail').map((e) => e.p);

describe('geri çekilme (Görev 22)', () => {
  it(`normal aşamada art arda ${RETREAT_RULES.deathsToRetreat} ölüm → bir alt aşama + farm`, () => {
    const r = recorder();
    const c = weak(6, r.emit);
    while (c.counters.retreats === 0 && c.ticks < 20 * MIN) c.step();
    const f = fails(r.log);
    expect(f.length).toBe(RETREAT_RULES.deathsToRetreat);
    expect(f.slice(0, -1).every((p) => !p.retreat && p.nextStage === 6)).toBe(true);
    expect(f.at(-1)).toEqual({ stage: 6, reason: 'hero-death', nextStage: 5, retreat: true });
    expect(c.stage).toBe(5);
    expect(c.farming).toBe(true);
    expect(c.deathStreak).toBe(0);
  });

  it('boss aşamasının üstünden çekilirken boss aşaması atlanır (11 → 9)', () => {
    const r = recorder();
    const c = weak(11, r.emit, 1);
    while (c.counters.retreats === 0 && c.ticks < 20 * MIN) c.step();
    expect(fails(r.log).at(-1)).toMatchObject({ stage: 11, nextStage: 9, retreat: true });
    expect(c.stage).toBe(9);
  });

  it('otomatik ilerleme kapalı: farm aşamasının üstüne çıkılmaz', () => {
    const c = weak(6);
    c.fastForward(5 * MIN);
    expect(c.farming).toBe(true);
    const top = c.stage;
    for (let m = 0; m < 30; m++) {
      c.fastForward(MIN);
      expect(c.stage).toBeLessThanOrEqual(top);
    }
  });

  it('otomatik ilerleme: süre kuralı (CP aynı) → duvar aşamasına yeniden denenir', () => {
    const r = recorder();
    const c = weak(6, r.emit);
    c.autoAdvance = true;
    while (c.counters.retreats === 0) c.step();
    const t0 = c.timeMs;
    while (c.stage !== 6 && c.timeMs - t0 < 30 * 60_000) c.step();
    expect(c.stage).toBe(6);
    expect(c.farming).toBe(false);
    const waited = c.timeMs - t0;
    expect(waited).toBeGreaterThanOrEqual(RETREAT_RULES.autoAdvanceMs);
    expect(waited).toBeLessThan(RETREAT_RULES.autoAdvanceMs + 3 * 60_000); // bir aşama temizleme süresi içinde
  });

  it('otomatik ilerleme: CP kuralı → ilk aşama temizliğinde ilerler', () => {
    const c = weak(6);
    c.autoAdvance = true;
    while (c.counters.retreats === 0) c.step();
    const t0 = c.timeMs;
    c.setHeroLevel(c.hero.level + 3); // CP > %3 artış
    const cleared = c.counters.stagesCleared;
    while (c.counters.stagesCleared === cleared) c.step();
    expect(c.farming).toBe(false);
    expect(c.stage).toBe(6);
    expect(c.timeMs - t0).toBeLessThan(RETREAT_RULES.autoAdvanceMs);
  });

  it('kayıttan farm’da yüklenince ölçüt ilk temizlikte başlar (hemen ilerlemez)', () => {
    const c = weak(5);
    c.autoAdvance = true;
    c.farming = true;
    const cleared = c.counters.stagesCleared;
    while (c.counters.stagesCleared === cleared) c.step();
    expect(c.farming).toBe(true);
    expect(c.stage).toBe(5);
  });

  it('challengeBoss (İlerle) seriyi sıfırlar; aşama temizliği seriyi sıfırlar', () => {
    const c = weak(6);
    while (c.counters.heroDeaths < 2) c.step();
    expect(c.deathStreak).toBe(2);
    c.challengeBoss();
    expect(c.deathStreak).toBe(0);
    const strong = weak(3, undefined, 60);
    strong.deathStreak = 2;
    while (strong.counters.stagesCleared === 0) strong.step();
    expect(strong.deathStreak).toBe(0);
  });

  it('aşama 1’den geri çekilme yok', () => {
    const c = new Combat({ seed: 3, startStage: 1, heroLevel: 1, loot: false, xp: false, inventory: new Inventory({ autoEquip: false }) });
    c.deathStreak = RETREAT_RULES.deathsToRetreat - 1;
    c.hero.maxHp = c.hero.hp = 1; // ilk vuruşta ölür
    while (c.counters.heroDeaths === 0) c.step();
    expect(c.stage).toBe(1);
    expect(c.counters.retreats).toBe(0);
  });

  it('fastForward ≡ runTicks (geri çekilme + otomatik ilerleme döngüsü)', () => {
    for (const [st, lv, auto] of [[6, 5, true], [12, 1, true], [8, 3, false], [15, 8, true]] as const) {
      const ra = recorder(), rb = recorder();
      const a = weak(st, ra.emit, lv), b = weak(st, rb.emit, lv);
      a.autoAdvance = b.autoAdvance = auto;
      for (const n of [1, 37, 600, 4000, 12000, 9000]) {
        a.runTicks(n);
        b.fastForward(n);
        expect([b.stage, b.farming, b.deathStreak, b.timeMs, { ...b.counters }]).toEqual([a.stage, a.farming, a.deathStreak, a.timeMs, { ...a.counters }]);
      }
      expect(JSON.stringify(rb.log)).toBe(JSON.stringify(ra.log));
      expect(a.counters.retreats).toBeGreaterThan(0);
    }
  });
});
