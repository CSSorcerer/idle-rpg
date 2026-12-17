import { describe, expect, it } from 'vitest';
import { BOSS_RULES, WAVE_RULES } from '../../src/data/combat';
import { ENEMIES } from '../../src/data/enemies';
import { ZONES } from '../../src/data/zones';
import { ARENAS } from '../../src/data/arenas';
import { Combat, composeWave, isBossStage } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import { estimateOffline } from '../../src/sim/offline';
import type { SimEvents } from '../../src/sim/events';
import { heroStats } from '../../src/sim/stats';
import { stageInZone, zoneById, zoneForStage } from '../../src/sim/zones';

type Ev = { type: keyof SimEvents; p: unknown };
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => void log.push({ type, p });
  return { log, emit };
}

describe('bölge verisi', () => {
  it('ardışık, boşluksuz aralıklar; roster/boss/arena geçerli', () => {
    expect(ZONES.length).toBeGreaterThanOrEqual(2);
    let next = 1;
    for (const z of ZONES) {
      expect(z.firstStage).toBe(next);
      expect(z.lastStage).toBeGreaterThanOrEqual(z.firstStage);
      // Bölge sonu boss aşaması (GAME_DESIGN §7: her bölge 10 aşama + boss).
      expect(isBossStage(z.lastStage)).toBe(true);
      next = z.lastStage + 1;
      expect(z.roster.length).toBeGreaterThan(0);
      for (const id of z.roster) expect(ENEMIES[id]).toBeDefined();
      expect(ENEMIES[z.boss.enemy]).toBeDefined();
      expect(ARENAS[z.arena]).toBeDefined();
      expect(z.boss.hpMult).toBeGreaterThan(1);
    }
    expect(new Set(ZONES.map((z) => z.arena)).size).toBe(ZONES.length);
  });

  it('zoneForStage sınırları + son bölgeden sonra tekrar', () => {
    expect(zoneForStage(1).id).toBe('ash_village');
    expect(zoneForStage(10).id).toBe('ash_village');
    expect(zoneForStage(11).id).toBe('dark_forest');
    expect(zoneForStage(20).id).toBe('dark_forest');
    expect(zoneForStage(21).id).toBe('forgotten_dungeon');
    expect(zoneForStage(30).id).toBe('forgotten_dungeon');
    // 30'dan sonrası = son bölge (zindan) tekrarı (Görev 12'de aralık kaydı).
    expect(zoneForStage(31).id).toBe('forgotten_dungeon');
    expect(zoneForStage(499).id).toBe('forgotten_dungeon');
    // Son bölgeden sonraki boss aşamaları = Boss Arenası (Görev 13); 30 hâlâ zindan boss'u.
    expect(zoneForStage(40).id).toBe('boss_arena');
    expect(zoneForStage(500).id).toBe('boss_arena');
    expect(zoneForStage(41).id).toBe('forgotten_dungeon');
    expect(stageInZone(40)).toBe(20);
    expect(zoneById('boss_arena').name).toBe('Boss Arenası');
    expect(stageInZone(21)).toBe(1);
    expect(stageInZone(30)).toBe(10);
    expect(zoneById('forgotten_dungeon').name).toBe('Unutulmuş Zindan');
    expect(zoneForStage(0).id).toBe('ash_village');
    expect(stageInZone(1)).toBe(1);
    expect(stageInZone(11)).toBe(1);
    expect(stageInZone(20)).toBe(10);
    expect(zoneById('dark_forest').name).toBe('Karanlık Orman');
    expect(() => zoneById('x' as never)).toThrow();
  });
});

describe('bölgeli dalga bileşimi', () => {
  it('düşmanlar aşamanın bölge roster’ından; boss aşaması bölge boss’u', () => {
    for (const z of ZONES) {
      const allowed = new Set(z.roster);
      const seen = new Set<string>();
      for (let st = z.firstStage; st <= z.lastStage + (z === ZONES[ZONES.length - 1] ? 15 : 0); st++) {
        if (isBossStage(st)) {
          expect(composeWave(3, st, 1)).toEqual([zoneForStage(st).boss.enemy]);
          continue;
        }
        for (let w = 1; w <= WAVE_RULES.wavesPerStage; w++) {
          for (const id of composeWave(3, st, w)) {
            expect(allowed.has(id)).toBe(true);
            seen.add(id);
          }
        }
      }
      expect(seen.size).toBe(allowed.size);
    }
    // Bölgeler farklı boss
    expect(composeWave(1, 10, 1)).not.toEqual(composeWave(1, 20, 1));
    // Zindan boss'u: Kemik Lordu, 30. aşamada; 40/50 = Boss Arenası'nda Kül Tacı (Görev 13).
    const dungeon = zoneById('forgotten_dungeon');
    expect(dungeon.boss.name).toBe('Kemik Lordu');
    expect(dungeon.arena).toBe('dungeon');
    expect(composeWave(1, 40, 1)).toEqual(['ash_crown']);
    expect(composeWave(1, 50, 1)).toEqual(['ash_crown']);
    expect(isBossStage(30)).toBe(true);
    expect(composeWave(1, 30, 1)).toEqual([ZONES[ZONES.length - 1]!.boss.enemy]);
  });
});

describe('bölge geçişi (Combat)', () => {
  const strong = { heroLevel: 120, loot: false, xp: false } as const;

  it('zone:enter ilk aşamada bir kez (prev null), sonra yalnızca bölge değişince', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 4, startStage: 8, emit, ...strong });
    c.fastForward(10 * 60 * 10);
    expect(c.stage).toBeGreaterThan(12);
    const zs = log.filter((e) => e.type === 'zone:enter').map((e) => e.p as SimEvents['zone:enter']);
    // (Güçlü kahraman 21'e de geçebilir — o geçiş ayrı testte.)
    expect(zs.slice(0, 2)).toEqual([
      { zone: 'ash_village', stage: 8, prev: null },
      { zone: 'dark_forest', stage: 11, prev: 'ash_village' },
    ]);
    // zone:enter hemen ardından aynı aşamanın stage:start'ı gelir.
    const i = log.findIndex((e) => e.type === 'zone:enter' && (e.p as SimEvents['zone:enter']).stage === 11);
    expect(log[i + 1]!.type).toBe('stage:start');
    expect((log[i + 1]!.p as SimEvents['stage:start']).stage).toBe(11);
    expect(c.zoneId).toBe(c.zone.id);
    expect(zs.every((z, i) => i === 0 || z.prev === zs[i - 1]!.zone)).toBe(true);
  });

  it('aynı bölgede ölüm/boss başarısızlığı olay üretmez', () => {
    const { log, emit } = recorder();
    // Zayıf kahraman 10. aşama boss'unda başarısız olur → 9'da farm (aynı bölge).
    const c = new Combat({ seed: 2, startStage: 10, emit, loot: false, xp: false });
    c.fastForward((BOSS_RULES.timeLimitMs / 100) * 4);
    expect(c.counters.bossFails + c.counters.heroDeaths).toBeGreaterThan(0);
    expect(log.filter((e) => e.type === 'zone:enter')).toHaveLength(1);
  });

  it('fastForward ≡ runTicks (bölge geçişi dahil, olaylar aynı)', () => {
    const a = recorder();
    const b = recorder();
    const ca = new Combat({ seed: 9, startStage: 9, emit: a.emit, heroLevel: 120 });
    const cb = new Combat({ seed: 9, startStage: 9, emit: b.emit, heroLevel: 120 });
    const n = 8 * 60 * 10;
    ca.runTicks(n);
    cb.fastForward(n);
    expect(ca.stage).toBeGreaterThan(11);
    expect(cb.stage).toBe(ca.stage);
    expect(cb.zoneId).toBe(ca.zoneId);
    expect(cb.counters).toEqual(ca.counters);
    expect(cb.inventory.gold).toBe(ca.inventory.gold);
    expect(JSON.stringify(b.log)).toBe(JSON.stringify(a.log));
  });

  it('20 → 21: zindana geçiş (zone:enter bir kez) + zindan roster’ı', () => {
    const { log, emit } = recorder();
    // Görev 21 dengesi: ekipmansız kahraman orman boss'unu ancak çok yüksek seviyede geçer (200 → 500).
    const c = new Combat({ seed: 6, startStage: 19, emit, heroLevel: 500, loot: false, xp: false });
    c.fastForward(10 * 60 * 10);
    expect(c.stage).toBeGreaterThan(21);
    const zs = log.filter((e) => e.type === 'zone:enter').map((e) => e.p as SimEvents['zone:enter']);
    expect(zs).toEqual([
      { zone: 'dark_forest', stage: 19, prev: null },
      { zone: 'forgotten_dungeon', stage: 21, prev: 'dark_forest' },
    ]);
    const d = new Combat({ seed: 3, startStage: 23, heroLevel: 200, loot: false, xp: false });
    d.runTicks(1);
    for (let i = 0; i < d.enemyCount; i++) expect(zoneById('forgotten_dungeon').roster).toContain(d.enemies[i]!.enemyId);
  });

  it('orman aşamasında düşmanlar orman roster’ından', () => {
    const c = new Combat({ seed: 1, startStage: 11, ...strong });
    c.runTicks(1);
    for (let i = 0; i < c.enemyCount; i++) expect(ZONES[1]!.roster).toContain(c.enemies[i]!.enemyId);
  });
});

describe('çevrimdışı (bölgeli)', () => {
  it('orman aşamasında tahmin ±%30 (fastForward ile)', () => {
    const level = 70;
    const stage = 15;
    const seed = 5;
    const est = estimateOffline({ hero: heroStats(level), heroLevel: level, stage, seed, efficiency: 1 }, 2 * 3600_000);
    expect(zoneForStage(est.farmStage).id).toBe('dark_forest');
    const c = new Combat({ seed, startStage: est.farmStage, heroLevel: level, inventory: new Inventory({ autoEquip: false }), xp: false });
    c.farming = true;
    c.fastForward((2 * 3600_000) / c.stepMs);
    expect(c.counters.heroDeaths).toBe(0);
    expect(est.kills / c.counters.kills).toBeGreaterThan(0.7);
    expect(est.kills / c.counters.kills).toBeLessThan(1.3);
    expect(est.gold / c.counters.gold).toBeGreaterThan(0.7);
    expect(est.gold / c.counters.gold).toBeLessThan(1.3);
  });
});
