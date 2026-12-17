import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import { ZONES } from '../../src/data/zones';
import { BOSS_RULES, ENEMY_UNITS, HERO_BASE, STAGE_RAMP, STAGE_SCALING, WAVE_RULES, type CombatStats } from '../../src/data/combat';
import { ENEMIES } from '../../src/data/enemies';
import { Combat, composeWave, isBossStage } from '../../src/sim/Combat';
import { baseDamage, defenseFactor, expectedDps, rollDamage } from '../../src/sim/damage';
import type { SimEvents } from '../../src/sim/events';
import { attackIntervalMs, enemyStats, heroStats, stageRamp } from '../../src/sim/stats';

const S = (o: Partial<CombatStats> = {}): CombatStats => ({
  hp: 100, atk: 100, def: 0, atkSpeed: 1, critRate: 0, critDmg: 2, ...o,
});

type Ev = { [K in keyof SimEvents]: { type: K; p: SimEvents[K] } }[keyof SimEvents];
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => log.push({ type, p } as Ev);
  return { log, emit };
}

function snapshot(c: Combat) {
  const u = (x: (typeof c)['hero']) => [x.uid, x.hp, x.alive, x.timerMs, x.pendingMs, x.pendingTarget];
  return {
    ticks: c.ticks, timeMs: c.timeMs, stage: c.stage, wave: c.wave, phase: c.phase, farming: c.farming,
    boss: c.bossTimerMs, hero: u(c.hero), enemies: c.enemies.slice(0, c.enemyCount).map(u),
    counters: { ...c.counters }, next: c.ticksToNextEvent(),
  };
}

describe('sim saflığı', () => {
  it('src/sim Three.js import etmez', () => {
    const dir = 'src/sim';
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/from ['"]three/);
      expect(src, f).not.toMatch(/procgen|render\/|world\//);
    }
  });
});

describe('statlar', () => {
  it('her ENEMIES id için savaş verisi var', () => {
    expect(Object.keys(ENEMY_UNITS).sort()).toEqual(Object.keys(ENEMIES).sort());
    for (const u of Object.values(ENEMY_UNITS)) expect(u.windupMs).toBeLessThan(attackIntervalMs(u.stats));
    expect(HERO_BASE.windupMs).toBeLessThan(attackIntervalMs(HERO_BASE.stats));
  });

  it('kahraman seviye artışı', () => {
    const a = heroStats(1), b = heroStats(5);
    expect(a).toEqual(HERO_BASE.stats);
    expect(b.hp).toBeGreaterThan(a.hp);
    expect(b.atk).toBeGreaterThan(a.atk);
    expect(b.critRate).toBe(a.critRate);
  });

  it('düşman aşama ölçeklemesi bileşik ve boss çarpanlı', () => {
    const base = ENEMY_UNITS.grave_soldier.stats;
    // Görev 21: erken rampa — aşama 1'de HP/ATK × STAGE_RAMP.start, DEF etkilenmez.
    const s1 = enemyStats('grave_soldier', 1);
    expect(s1.hp).toBe(Math.round(base.hp * STAGE_RAMP.start));
    expect(s1.atk).toBe(Math.round(base.atk * STAGE_RAMP.start));
    expect(s1.def).toBe(base.def);
    const s11 = enemyStats('grave_soldier', 11);
    const forest = ZONES[1]!;
    expect(s11.hp).toBe(Math.round(base.hp * STAGE_SCALING.hp ** 10 * stageRamp(11) * forest.scale.hp));
    expect(s11.atk).toBe(Math.round(base.atk * STAGE_SCALING.atk ** 10 * stageRamp(11) * forest.scale.atk));
    const b = enemyStats('grave_soldier', 10, true);
    expect(b.hp).toBe(Math.round(base.hp * STAGE_SCALING.hp ** 9 * stageRamp(10) * ZONES[0]!.boss.hpMult));
    const s30 = enemyStats('grave_soldier', 30);
    expect(s30.hp).toBe(Math.round(base.hp * STAGE_SCALING.hp ** 29 * ZONES[2]!.scale.hp));
    for (let st = 1; st < 60; st++) expect(enemyStats('dire_wolf', st + 1).hp).toBeGreaterThanOrEqual(enemyStats('dire_wolf', st).hp);
  });

  it('erken rampa: start → 1 doğrusal, rampa sonrası 1', () => {
    expect(stageRamp(1)).toBeCloseTo(STAGE_RAMP.start);
    expect(stageRamp(STAGE_RAMP.stages)).toBe(1);
    expect(stageRamp(STAGE_RAMP.stages + 20)).toBe(1);
    for (let st = 1; st < STAGE_RAMP.stages; st++) expect(stageRamp(st + 1)).toBeGreaterThan(stageRamp(st));
  });

  it('saldırı aralığı', () => {
    expect(attackIntervalMs(S({ atkSpeed: 1.25 }))).toBe(800);
    expect(attackIntervalMs(S({ atkSpeed: 0.7 }))).toBe(1429);
  });
});

describe('hasar formülü', () => {
  it('DEF azaltması: 1 − DEF/(DEF+200+10·lvl)', () => {
    expect(defenseFactor(0, 1)).toBe(1);
    expect(defenseFactor(210, 1)).toBeCloseTo(0.5);
    expect(defenseFactor(300, 10)).toBeCloseTo(1 - 300 / 600);
    expect(defenseFactor(1e9, 1)).toBeGreaterThan(0);
    expect(defenseFactor(100, 20)).toBeGreaterThan(defenseFactor(100, 1)); // yüksek seviye zırhı deler
    expect(baseDamage(100, 210, 1, 2)).toBeCloseTo(100);
  });

  it('varyans ±%5 içinde, en az 1, kritik yoksa crit=false', () => {
    const rng = mulberry32(1);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 5000; i++) {
      const r = rollDamage(S({ atk: 1000 }), 0, 1, rng);
      expect(r.crit).toBe(false);
      lo = Math.min(lo, r.amount); hi = Math.max(hi, r.amount);
    }
    expect(lo).toBeGreaterThanOrEqual(950); expect(hi).toBeLessThanOrEqual(1050);
    expect(lo).toBeLessThan(960); expect(hi).toBeGreaterThan(1040);
    expect(rollDamage(S({ atk: 0.1 }), 1e6, 1, rng).amount).toBe(1);
  });

  it('kritik çarpanı uygulanır (critRate 1)', () => {
    const rng = mulberry32(2);
    for (let i = 0; i < 200; i++) {
      const r = rollDamage(S({ atk: 1000, critRate: 1, critDmg: 2.5 }), 0, 1, rng);
      expect(r.crit).toBe(true);
      expect(r.amount).toBeGreaterThanOrEqual(2375); expect(r.amount).toBeLessThanOrEqual(2625);
    }
  });

  it('kritik dağılımı seed ile tekrarlanabilir ve oranla uyumlu', () => {
    const count = (seed: number, rate: number) => {
      const rng = mulberry32(seed);
      const seq: boolean[] = [];
      for (let i = 0; i < 20000; i++) seq.push(rollDamage(S({ critRate: rate }), 0, 1, rng).crit);
      return seq;
    };
    const a = count(42, 0.25), b = count(42, 0.25), c = count(43, 0.25);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    const freq = a.filter(Boolean).length / a.length;
    expect(Math.abs(freq - 0.25)).toBeLessThan(0.015);
    expect(count(7, 0).some(Boolean)).toBe(false);
  });

  it('beklenen DPS = taban × kritik ortalaması × hız; örneklem ortalamasıyla uyumlu', () => {
    const st = S({ atk: 200, critRate: 0.3, critDmg: 2, atkSpeed: 1.5 });
    const e = expectedDps(st, 100, 3);
    expect(e).toBeCloseTo(baseDamage(200, 100, 3) * 1.3 * 1.5);
    const rng = mulberry32(9);
    let sum = 0;
    const N = 40000;
    for (let i = 0; i < N; i++) sum += rollDamage(st, 100, 3, rng).amount;
    expect((sum / N) * 1.5).toBeCloseTo(e, -1);
  });
});

describe('dalga bileşimi', () => {
  it('3–6 düşman, roster içinden, deterministik', () => {
    for (let st = 1; st < 40; st++) {
      if (isBossStage(st)) continue;
      for (let w = 1; w <= WAVE_RULES.wavesPerStage; w++) {
        const ids = composeWave(5, st, w);
        expect(ids.length).toBeGreaterThanOrEqual(WAVE_RULES.minEnemies);
        expect(ids.length).toBeLessThanOrEqual(WAVE_RULES.maxEnemies);
        for (const id of ids) expect(ENEMIES[id]).toBeDefined();
        expect(composeWave(5, st, w)).toEqual(ids);
      }
    }
    const all = new Set<string>();
    for (let w = 1; w < 30; w++) composeWave(1, 1, w).forEach((x) => all.add(x));
    expect(all.size).toBe(3);
  });

  it('her 10. aşama tek boss', () => {
    expect(isBossStage(10)).toBe(true);
    expect(isBossStage(20)).toBe(true);
    expect(isBossStage(9)).toBe(false);
    expect(composeWave(1, 10, 1)).toHaveLength(1);
  });
});

describe('Combat akışı', () => {
  it('olay sırası: stage:start → wave:start → spawn → attack → hit … → wave:clear', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 1, emit });
    c.runTicks(1);
    expect(log.map((e) => e.type).slice(0, 4)).toEqual(['hero:heal', 'zone:enter', 'stage:start', 'wave:start']);
    const ws = log.find((e) => e.type === 'wave:start')!;
    expect(ws.type === 'wave:start' && ws.p.count).toBe(c.enemyCount);
    expect(log.filter((e) => e.type === 'combat:spawn')).toHaveLength(c.enemyCount);
    c.runTicks(1);
    const atk = log.find((e) => e.type === 'combat:attack');
    expect(atk?.p).toEqual({ attacker: 0, target: c.enemies[0]!.uid, windupMs: HERO_BASE.windupMs });
    // Vuruş windup sonra gelir.
    const before = log.length;
    c.runTicks(Math.ceil(HERO_BASE.windupMs / 100) - 1);
    expect(log.slice(before).some((e) => e.type === 'combat:hit')).toBe(false);
    c.runTicks(1);
    const hit = log.slice(before).find((e) => e.type === 'combat:hit');
    expect(hit && hit.type === 'combat:hit' && hit.p.attacker).toBe(0);
    c.runTicks(400);
    expect(log.some((e) => e.type === 'wave:clear')).toBe(true);
  });

  it('kahraman saldırı hızı: 10 sn savaşta ~atkSpeed×10 saldırı', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 3, emit, startStage: 1 });
    c.runTicks(1);
    // Düşmanlara dokunulmaz HP ver: dalga bitmesin.
    for (let i = 0; i < c.enemyCount; i++) { c.enemies[i]!.hp = 1e12; c.enemies[i]!.maxHp = 1e12; }
    c.hero.hp = c.hero.maxHp = 1e12;
    const from = log.length;
    c.runTicks(100);
    const n = log.slice(from).filter((e) => e.type === 'combat:attack' && e.p.attacker === 0).length;
    expect(n).toBeGreaterThanOrEqual(12);
    expect(n).toBeLessThanOrEqual(13);
  });

  it('5 dalga = 1 aşama; aşama ilerler, her olay öncesi tam HP ile başlar', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 11, emit });
    while (c.counters.stagesCleared < 1 && c.ticks < 20000) c.step();
    expect(c.counters.heroDeaths).toBe(0);
    expect(c.counters.wavesCleared).toBe(WAVE_RULES.wavesPerStage);
    expect(c.stage).toBe(2);
    const waves = log.filter((e) => e.type === 'wave:clear').map((e) => e.type === 'wave:clear' && e.p.wave);
    expect(waves).toEqual([1, 2, 3, 4, 5]);
    expect(log.filter((e) => e.type === 'combat:death' && e.p.side === 'enemy').length).toBe(c.counters.kills);
    c.runTicks(Math.ceil(WAVE_RULES.nextWaveDelayMs / 100));
    expect(c.hero.hp).toBe(c.hero.maxHp);
    expect(c.wave).toBe(1);
  });

  it('kahraman ölünce aşama tekrarlanır (ceza yok), düşmanlar kaldırılır', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 5, emit, startStage: 9 });
    c.hero.stats = { ...c.hero.stats, atk: 1, def: 0 };
    c.hero.maxHp = c.hero.hp = 50;
    while (c.counters.heroDeaths === 0 && c.ticks < 5000) c.step();
    expect(c.counters.heroDeaths).toBe(1);
    const fail = log.find((e) => e.type === 'stage:fail');
    expect(fail?.p).toEqual({ stage: 9, reason: 'hero-death', nextStage: 9, retreat: false });
    expect(log.some((e) => e.type === 'combat:despawn')).toBe(true);
    expect(c.phase).toBe('wait');
    expect(c.enemyCount).toBe(0);
    c.runTicks(Math.ceil(WAVE_RULES.restartDelayMs / 100));
    expect(c.hero.alive).toBe(true);
    expect(c.hero.hp).toBe(c.hero.maxHp);
    expect(c.stage).toBe(9);
    expect(c.wave).toBe(1);
  });

  it('boss: süre dolarsa önceki aşamaya düşer ve farm eder; challengeBoss ile geri döner', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 2, emit, startStage: 10 });
    c.runTicks(1);
    expect(c.isBossStage).toBe(true);
    expect(c.enemyCount).toBe(1);
    expect(c.enemies[0]!.boss).toBe(true);
    // Kahraman ölmesin ama boss'u öldüremesin.
    c.hero.stats = { ...c.hero.stats, atk: 1 };
    c.hero.hp = c.hero.maxHp = 1e9;
    c.runTicks(BOSS_RULES.timeLimitMs / 100);
    const fail = log.find((e) => e.type === 'stage:fail');
    expect(fail?.p).toEqual({ stage: 10, reason: 'boss-timeout', nextStage: 9, retreat: false });
    expect(c.farming).toBe(true);
    expect(c.stage).toBe(9);
    // Farm: aşama 9 temizlenince 9'da kalır.
    c.setHeroLevel(200);
    while (c.counters.stagesCleared < 1 && c.ticks < 20000) c.step();
    expect(c.stage).toBe(9);
    c.challengeBoss();
    while (c.counters.stagesCleared < 2 && c.ticks < 40000) c.step();
    expect(c.stage).toBe(10);
    while (c.counters.stagesCleared < 3 && c.ticks < 60000) c.step();
    expect(c.stage).toBe(11);
    expect(log.some((e) => e.type === 'stage:clear' && e.p.boss)).toBe(true);
  });

  it('taban kahraman ilk aşamaları geçer, yüksek aşamada duvara toslar', () => {
    const c = new Combat({ seed: 99 });
    c.fastForward(30 * 60 * 10); // 30 dk (Görev 9: seviye atlama duvarı geciktirir)
    expect(c.counters.stagesCleared).toBeGreaterThanOrEqual(3);
    expect(c.counters.heroDeaths + c.counters.bossFails).toBeGreaterThan(0);
  });
});

describe('determinizm + hızlı ileri sarım', () => {
  it('aynı seed → aynı olay akışı; farklı seed → farklı', () => {
    const run = (seed: number) => {
      const { log, emit } = recorder();
      new Combat({ seed, emit }).runTicks(3000);
      return log;
    };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  it('fastForward(n) ≡ runTicks(n) (durum + olaylar), farklı uzunluklarda', () => {
    for (const [seed, n] of [[1, 1], [1, 37], [4, 6000], [12, 36000]] as const) {
      const a = recorder(), b = recorder();
      const ca = new Combat({ seed, emit: a.emit });
      const cb = new Combat({ seed, emit: b.emit });
      ca.runTicks(n);
      cb.fastForward(n);
      expect(snapshot(cb)).toEqual(snapshot(ca));
      expect(b.log).toEqual(a.log);
    }
  });

  it('parça parça fastForward ≡ tek seferde; adım sayısı belirgin şekilde azalır', () => {
    const ca = new Combat({ seed: 21 });
    const cb = new Combat({ seed: 21 });
    ca.runTicks(12345);
    for (const k of [1, 500, 3, 7000, 4841]) cb.fastForward(k);
    expect(snapshot(cb)).toEqual(snapshot(ca));

    let calls = 0;
    const cc = new Combat({ seed: 21 });
    const orig = cc.step.bind(cc);
    cc.step = () => { calls++; orig(); };
    cc.fastForward(12345);
    expect(calls).toBeLessThan(12345 * 0.6);
  });
});
