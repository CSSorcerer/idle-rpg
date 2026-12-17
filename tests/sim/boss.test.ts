import { describe, expect, it } from 'vitest';
import { BOSS_RULES, ENEMY_UNITS } from '../../src/data/combat';
import { BOSS_ARENA_ZONE, ZONES, type ZoneDef } from '../../src/data/zones';
import { ARENAS } from '../../src/data/arenas';
import { Combat, bossPhaseStats } from '../../src/sim/Combat';
import { farmStageFor } from '../../src/sim/offline';
import type { SimEvents } from '../../src/sim/events';
import { attackIntervalMs, enemyStats, heroStats } from '../../src/sim/stats';
import { zoneForStage } from '../../src/sim/zones';

type Ev = { type: keyof SimEvents; p: any };
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => void log.push({ type, p });
  return { log, emit };
}

const ALL: readonly ZoneDef[] = [...ZONES, BOSS_ARENA_ZONE];
const bossStageOf = (z: ZoneDef) => (z === BOSS_ARENA_ZONE ? z.firstStage : z.lastStage);

describe('boss fazları — veri', () => {
  it('eşikler (0,1) aralığında azalan; ağır vuruş windup < fazın saldırı aralığı; Kül Tacı roster’da yok', () => {
    for (const z of ALL) {
      let prev = 1;
      for (const p of z.boss.phases) {
        expect(p.at).toBeGreaterThan(0);
        expect(p.at).toBeLessThan(prev);
        prev = p.at;
        expect(p.atk).toBeGreaterThan(0);
        expect(p.speed).toBeGreaterThan(0);
        expect(p.roarMs).toBeGreaterThan(0);
        const st = bossPhaseStats(enemyStats(z.boss.enemy, bossStageOf(z), true), p);
        const interval = attackIntervalMs(st);
        expect(ENEMY_UNITS[z.boss.enemy].windupMs).toBeLessThan(interval);
        if (p.heavy) {
          expect(p.heavy.every).toBeGreaterThanOrEqual(1);
          expect(p.heavy.mult).toBeGreaterThan(1);
          expect(p.heavy.windupMs).toBeLessThan(interval);
        }
      }
      expect(z.roster).not.toContain('ash_crown');
    }
    expect(BOSS_ARENA_ZONE.boss.phases.length).toBe(2);
    expect(ARENAS[BOSS_ARENA_ZONE.arena].id).toBe('boss_arena');
  });

  it('faz statları: HP aynı, ATK/DEF/hız çarpılır (önceki fazla birikmez)', () => {
    const base = enemyStats('ash_crown', 40, true);
    const [p1, p2] = BOSS_ARENA_ZONE.boss.phases;
    const s1 = bossPhaseStats(base, p1!);
    const s2 = bossPhaseStats(base, p2!);
    expect(s1.hp).toBe(base.hp);
    expect(s1.atk).toBe(Math.round(base.atk * p1!.atk));
    expect(s2.atkSpeed).toBeCloseTo(base.atkSpeed * p2!.speed);
    expect(s2.atk).toBeGreaterThan(s1.atk);
  });
});

/** Boss aşaması savaşı: ilk boss spawn'ına kadar ilerlet. */
function toBoss(stage: number, heroLevel: number, emit?: Combat['inventory']['emit']) {
  const c = new Combat({ seed: 5, startStage: stage, heroLevel, loot: false, xp: false, emit });
  let k = 0;
  while (!(c.phase === 'fight' && c.isBossStage) && k++ < 100) c.step();
  return c;
}

// Not: ekipmansız kahraman 40. aşamada Kül Tacı'nı ancak ~Sv 6000–8000'de yener (Görev 21 dengesi; eskiden ~1300).
// Gerçek oyunda güç ekipman/geliştirme/yeteneklerden gelir. Testler fazları görmek için yüksek seviye kullanır.
describe('boss fazları — savaş', () => {
  it('Kül Tacı: 40. aşama Boss Arenası, fazlar sırayla, eşikte; kükreme beklemesi; ağır vuruş deseni', () => {
    const r = recorder();
    const c = new Combat({ seed: 5, startStage: 40, heroLevel: 5000, loot: false, xp: false, emit: r.emit });
    c.fastForward((BOSS_RULES.timeLimitMs / 100) * 3);
    const zone = r.log.find((e) => e.type === 'zone:enter')!;
    expect(zone.p.zone).toBe('boss_arena');
    const spawn = r.log.find((e) => e.type === 'combat:spawn')!;
    expect(spawn.p.enemyId).toBe('ash_crown');
    const uid = spawn.p.uid as number;
    const phases = r.log.filter((e) => e.type === 'boss:phase' && e.p.uid === uid);
    expect(phases.map((e) => e.p.phase)).toEqual([1, 2]);
    const P = BOSS_ARENA_ZONE.boss.phases;
    for (const e of phases) {
      expect(e.p.phases).toBe(2);
      expect(e.p.hp).toBeLessThanOrEqual(e.p.maxHp * P[e.p.phase - 1]!.at);
      expect(e.p.roarMs).toBe(P[e.p.phase - 1]!.roarMs);
    }
    // Faz başına: önceki eşiği yeni geçti (bir önceki vuruştan önce HP eşiğin üstündeydi).
    const hits = r.log.filter((e) => e.type === 'combat:hit' && e.p.target === uid);
    for (const e of phases) {
      const i = r.log.indexOf(e);
      const last = r.log.slice(0, i).filter((x) => x.type === 'combat:hit' && x.p.target === uid);
      const before = last.length > 1 ? last[last.length - 2]!.p.hp : e.p.maxHp;
      expect(before).toBeGreaterThan(e.p.maxHp * P[e.p.phase - 1]!.at);
    }
    expect(hits.length).toBeGreaterThan(5);
    // Boss saldırıları: faz 0'da ağır yok; faz geçişinden sonra ilk saldırı ≥ roarMs; ağır desen her `every`.
    const atkTimes: { phase: number; heavy: boolean; t: number }[] = [];
    let phase = 0;
    let t = 0;
    let phaseAt = 0;
    for (const e of r.log) {
      if (e.type === 'boss:phase' && e.p.uid === uid) {
        phase = e.p.phase;
        phaseAt = t;
      }
      if (e.type === 'combat:attack' && e.p.attacker === uid) atkTimes.push({ phase, heavy: e.p.heavy === true, t: t - phaseAt });
      if (e.type === 'combat:hit' || e.type === 'combat:attack' || e.type === 'boss:phase') t++;
    }
    expect(atkTimes.filter((a) => a.phase === 0 && a.heavy).length).toBe(0);
    for (const ph of [1, 2]) {
      const list = atkTimes.filter((a) => a.phase === ph);
      const every = P[ph - 1]!.heavy!.every;
      list.forEach((a, i) => expect(a.heavy).toBe((i + 1) % every === 0));
    }
    expect(c.counters.bossPhases).toBe(2);
    expect(c.counters.heavyAttacks).toBeGreaterThan(0);
  });

  it('faz geçişi: bekleyen saldırı iptal, kükreme süresince saldırı yok, statlar faz çarpanlı', () => {
    const r = recorder();
    const c = toBoss(40, 1000, r.emit);
    const boss = c.enemies[0]!;
    const base = boss.stats;
    // Faz 1 eşiğine kadar HP'yi düşür → bir sonraki kahraman vuruşu fazı tetikler.
    boss.hp = Math.floor(boss.maxHp * BOSS_ARENA_ZONE.boss.phases[0]!.at) + 1;
    let k = 0;
    while (boss.phase === 0 && k++ < 200) c.step();
    expect(boss.phase).toBe(1);
    expect(boss.pendingMs).toBe(-1);
    expect(boss.stats).toEqual(bossPhaseStats(base, BOSS_ARENA_ZONE.boss.phases[0]!));
    expect(boss.intervalMs).toBe(attackIntervalMs(boss.stats));
    const n0 = r.log.length;
    // Geçiş tick’inde de zamanlayıcı düşer → ilk saldırı en erken roarMs − stepMs sonra.
    const roarTicks = Math.floor(BOSS_ARENA_ZONE.boss.phases[0]!.roarMs / c.stepMs) - 2;
    for (let i = 0; i < roarTicks; i++) c.step();
    expect(r.log.slice(n0).some((e) => e.type === 'combat:attack' && e.p.attacker === boss.uid)).toBe(false);
  });

  it('tek vuruşta birden çok eşik: tek olay, prev 0 → faz 2', () => {
    const r = recorder();
    const c = toBoss(40, 1000, r.emit);
    const boss = c.enemies[0]!;
    boss.hp = Math.floor(boss.maxHp * BOSS_ARENA_ZONE.boss.phases[1]!.at) + 1;
    let k = 0;
    while (boss.phase === 0 && k++ < 200) c.step();
    const ev = r.log.filter((e) => e.type === 'boss:phase');
    expect(ev.length).toBe(1);
    expect(ev[0]!.p.prev).toBe(0);
    expect(ev[0]!.p.phase).toBe(2);
  });

  it('ağır vuruş hasarı ≈ çarpan × normal vuruş (aynı fazda)', () => {
    const r = recorder();
    const c = new Combat({ seed: 11, startStage: 40, heroLevel: 5000, loot: false, xp: false, emit: r.emit });
    c.fastForward((BOSS_RULES.timeLimitMs / 100) * 6);
    const uid = r.log.find((e) => e.type === 'combat:spawn')!.p.uid;
    let phase = 0;
    let lastHeavy = false;
    const normal: number[] = [];
    const heavy: number[] = [];
    for (const e of r.log) {
      if (e.type === 'combat:spawn' && e.p.uid !== uid) break;
      if (e.type === 'boss:phase' && e.p.uid === uid) phase = e.p.phase;
      if (e.type === 'combat:attack' && e.p.attacker === uid) lastHeavy = e.p.heavy === true;
      if (e.type === 'combat:hit' && e.p.attacker === uid && !e.p.crit && phase === 2) (lastHeavy ? heavy : normal).push(e.p.amount);
    }
    expect(heavy.length).toBeGreaterThan(0);
    expect(normal.length).toBeGreaterThan(0);
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const ratio = avg(heavy) / avg(normal);
    const m = BOSS_ARENA_ZONE.boss.phases[1]!.heavy!.mult;
    expect(ratio).toBeGreaterThan(m * 0.88);
    expect(ratio).toBeLessThan(m * 1.12);
  });

  it('bölge boss’ları da fazlı (10/20/30): eşikte boss:phase', () => {
    for (const st of [10, 20, 30]) {
      const r = recorder();
      const c = new Combat({ seed: 3, startStage: st, heroLevel: st === 30 ? 400 : st === 20 ? 200 : 60, loot: false, xp: false, emit: r.emit });
      c.fastForward((BOSS_RULES.timeLimitMs / 100) * 2);
      const ph = r.log.filter((e) => e.type === 'boss:phase');
      expect(ph.length).toBeGreaterThan(0);
      expect(ph[0]!.p.phases).toBe(zoneForStage(st).boss.phases.length);
    }
  });

  it('40 → 41: Boss Arenası’ndan zindana dönüş; başarısızlıkta 39’a (zindan) düşülür', () => {
    const r = recorder();
    const c = new Combat({ seed: 5, startStage: 40, heroLevel: 8000, loot: false, xp: false, emit: r.emit });
    c.fastForward(60 * 10);
    const zones = r.log.filter((e) => e.type === 'zone:enter').map((e) => e.p.zone);
    expect(zones.slice(0, 2)).toEqual(['boss_arena', 'forgotten_dungeon']);
    const weak = recorder();
    const w = new Combat({ seed: 5, startStage: 40, heroLevel: 20, loot: false, xp: false, emit: weak.emit });
    w.fastForward((BOSS_RULES.timeLimitMs / 100) * 2);
    expect(w.farming).toBe(true);
    // İlk başarısızlık 39'a düşürür (sonrasında zayıf kahraman art arda ölümle daha da geri çekilebilir — Görev 22).
    expect(weak.log.find((e) => e.type === 'stage:fail')!.p).toMatchObject({ stage: 40, nextStage: 39, retreat: false });
    expect(weak.log.filter((e) => e.type === 'zone:enter').map((e) => e.p.zone).slice(0, 2)).toEqual(['boss_arena', 'forgotten_dungeon']);
  });

  it('fastForward ≡ runTicks (fazlar + ağır vuruşlar + arena geçişi, olay günlüğü birebir)', () => {
    for (const [stage, lvl] of [
      [40, 5000],
      [40, 8000],
      [30, 600],
      [10, 60],
    ] as const) {
      const a = recorder();
      const b = recorder();
      const ca = new Combat({ seed: 9, startStage: stage, heroLevel: lvl, emit: a.emit });
      const cb = new Combat({ seed: 9, startStage: stage, heroLevel: lvl, emit: b.emit });
      const n = 4 * 60 * 10;
      ca.runTicks(n);
      for (let left = n; left > 0; left -= 777) cb.fastForward(Math.min(777, left));
      expect(cb.stage).toBe(ca.stage);
      expect(cb.counters).toEqual(ca.counters);
      expect(JSON.stringify(b.log)).toBe(JSON.stringify(a.log));
      expect(ca.counters.bossPhases).toBeGreaterThan(0);
    }
  });

  it('çevrimdışı hesap boss aşamasında farm etmez (fazlar formüle girmez); 40’tan zindan aşamasına iner', () => {
    const hero = heroStats(300);
    const r = farmStageFor({ hero, heroLevel: 300, stage: 40, seed: 5 });
    expect(r).not.toBeNull();
    expect(r!.stage).toBeLessThan(40);
    expect(zoneForStage(r!.stage).id).toBe('forgotten_dungeon');
  });
});
