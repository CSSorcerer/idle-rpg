import { describe, expect, it } from 'vitest';
import { OFFLINE_RULES } from '../../src/data/save';
import { Combat } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import { applyOffline, estimateOffline, farmStageFor, offlineElapsedMs } from '../../src/sim/offline';
import { heroStats } from '../../src/sim/stats';

const HOUR = 3600_000;
const input = (stage: number, seed = 7, level = 1) => ({ hero: heroStats(level), heroLevel: level, stage, seed });

describe('çevrimdışı süre', () => {
  it('saat geri alma → 0, üst sınır 12 saat', () => {
    expect(offlineElapsedMs(10_000, 5_000)).toBe(0);
    expect(offlineElapsedMs(10_000, 10_000)).toBe(0);
    expect(offlineElapsedMs(0, 90_000)).toBe(90_000);
    expect(offlineElapsedMs(0, 100 * HOUR)).toBe(OFFLINE_RULES.capMs);
    expect(OFFLINE_RULES.capMs).toBe(12 * HOUR);
    expect(offlineElapsedMs(Number.NaN, 5)).toBe(0);
  });
});

describe('analitik tahmin', () => {
  it('süreyle monoton, üst sınırda sabit, 0 sürede 0', () => {
    const inp = input(5);
    expect(estimateOffline(inp, 0)).toMatchObject({ gold: 0, itemCount: 0, kills: 0 });
    let prev = estimateOffline(inp, 0);
    for (let m = 1; m <= 14 * 60; m += 7) {
      const e = estimateOffline(inp, m * 60_000);
      expect(e.gold).toBeGreaterThanOrEqual(prev.gold);
      expect(e.itemCount).toBeGreaterThanOrEqual(prev.itemCount);
      expect(e.kills).toBeGreaterThanOrEqual(prev.kills);
      prev = e;
    }
    expect(estimateOffline(inp, 13 * HOUR)).toEqual(estimateOffline(inp, 12 * HOUR));
    expect(estimateOffline(inp, -5)).toMatchObject({ gold: 0, itemCount: 0 });
  });

  it('boss aşamasından ve dayanılamayan aşamadan aşağı iner; güçlü kahraman daha yüksek aşamada farm eder', () => {
    expect(farmStageFor(input(10))!.stage).toBeLessThan(10);
    const weak = farmStageFor(input(60))!;
    expect(weak.stage).toBeLessThan(60);
    expect(weak.survives).toBe(true);
    const strong = farmStageFor({ ...input(60), hero: { ...heroStats(1), atk: 4000, hp: 200_000, def: 600 } })!;
    expect(strong.stage).toBeGreaterThan(weak.stage);
  });

  for (const [stage, seed] of [[4, 7], [6, 3], [12, 11]] as const) {
    it(`fastForward ile kaba karşılaştırma ±%30 (aşama ${stage}, seed ${seed}, farm, 2 saat)`, () => {
      const inv = new Inventory({ autoEquip: false });
      const c = new Combat({ seed, startStage: stage, inventory: inv, xp: false });
      // Model doğruluğu: ham analitik hız (verim 1; oyun içi çevrimdışı ödül × OFFLINE_RULES.efficiency, Görev 21).
      const est = estimateOffline({ ...input(stage, seed), efficiency: 1 }, 2 * HOUR);
      c.stage = est.farmStage;
      c.farming = true;
      c.fastForward((2 * HOUR) / c.stepMs);
      expect(c.counters.heroDeaths).toBe(0);
      const ratio = (a: number, b: number) => a / b;
      expect(ratio(est.kills, c.counters.kills)).toBeGreaterThan(0.7);
      expect(ratio(est.kills, c.counters.kills)).toBeLessThan(1.3);
      expect(ratio(est.gold, c.counters.gold)).toBeGreaterThan(0.7);
      expect(ratio(est.gold, c.counters.gold)).toBeLessThan(1.3);
      expect(ratio(est.itemCount, c.counters.items)).toBeGreaterThan(0.7);
      expect(ratio(est.itemCount, c.counters.items)).toBeLessThan(1.3);
      console.log(`aşama ${est.farmStage}: kills ${est.kills}/${c.counters.kills} gold ${est.gold}/${c.counters.gold} items ${est.itemCount}/${c.counters.items}`);
    });
  }
});

describe('ödül uygulama', () => {
  it('altın + eşyalar ganimet RNG ile; alım kuralı oyun içiyle aynı; deterministik', () => {
    const run = () => {
      const c = new Combat({ seed: 5, startStage: 3 });
      const est = estimateOffline(input(3, 5), 6 * HOUR);
      const uid0 = c.loot.nextItemUid;
      const r = applyOffline(est, c.inventory, c.loot);
      expect(c.loot.nextItemUid - uid0).toBe(est.itemCount);
      expect(r.items).toBe(est.itemCount);
      expect(r.equipped + r.stored + r.sold).toBe(r.items);
      expect(r.gold).toBeGreaterThanOrEqual(est.gold);
      expect(c.inventory.count).toBeLessThanOrEqual(c.inventory.capacity);
      expect(r.equipped).toBeGreaterThan(0);
      expect(r.bestRarity).not.toBeNull();
      return { r, gold: c.inventory.gold, bag: c.inventory.items.map((i) => i.uid), cp: c.heroPower };
    };
    expect(run()).toEqual(run());
  });

  it('12 saatte çanta dolar → fazlası satılır', () => {
    const c = new Combat({ seed: 9, startStage: 8 });
    const r = applyOffline(estimateOffline(input(8, 9), 12 * HOUR), c.inventory, c.loot);
    expect(r.items).toBeGreaterThan(c.inventory.capacity);
    expect(r.sold).toBeGreaterThan(0);
    expect(c.inventory.full).toBe(true);
  });
});

describe('beklenen vuruş sayısı', () => {
  it('kritiksiz = ceil(hp/hit), tam kritik = ceil(hp/(hit×cd)), arada monoton', async () => {
    const { expectedHitsToKill } = await import('../../src/sim/offline');
    expect(expectedHitsToKill(250, 100, 0, 1.5)).toBeCloseTo(3, 9);
    expect(expectedHitsToKill(250, 100, 1, 1.5)).toBeCloseTo(2, 9);
    const a = expectedHitsToKill(250, 100, 0.2, 1.5), b = expectedHitsToKill(250, 100, 0.6, 1.5);
    expect(a).toBeLessThan(3);
    expect(b).toBeLessThan(a);
    expect(expectedHitsToKill(1e6, 10, 0, 2)).toBeCloseTo(1e5 + 0.5, 6);
  });
});
