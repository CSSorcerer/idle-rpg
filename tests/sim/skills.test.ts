import { describe, expect, it } from 'vitest';
import { ACTIVE_SKILL_IDS, ACTIVE_SKILLS, PASSIVE_SKILL_IDS, PASSIVE_SKILLS, SKILL_RULES, SKILL_TREE } from '../../src/data/skills';
import { parseSave, SAVE_VERSION, SaveError } from '../../src/save/schema';
import { restoreCombat, snapshot } from '../../src/save/serialize';
import { Combat } from '../../src/sim/Combat';
import { baseDamage } from '../../src/sim/damage';
import type { SimEvents } from '../../src/sim/events';
import { HERO_UID } from '../../src/sim/events';
import { Inventory } from '../../src/sim/inventory';
import { estimateOffline } from '../../src/sim/offline';
import { combatPower, heroPower } from '../../src/sim/power';
import { emptySkillBonus, learnedActives, skillAttackRate, skillPointsAt, SkillTree } from '../../src/sim/skills';
import { heroStats } from '../../src/sim/stats';

type Ev = { [K in keyof SimEvents]: { type: K; p: SimEvents[K] } }[keyof SimEvents];
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => log.push({ type, p } as Ev);
  return { log, emit };
}
const of = <K extends keyof SimEvents>(log: Ev[], k: K) => log.filter((e) => e.type === k).map((e) => e.p as SimEvents[K]);

function state(c: Combat) {
  const u = (x: (typeof c)['hero']) => [x.uid, x.hp, x.alive, x.timerMs, x.pendingMs, x.pendingTarget];
  return {
    ticks: c.ticks, stage: c.stage, wave: c.wave, phase: c.phase,
    hero: u(c.hero), enemies: c.enemies.slice(0, c.enemyCount).map(u), counters: { ...c.counters },
    timers: { ...c.skillTimers }, cast: c.castSkill?.id ?? null, left: c.castHitsLeft, next: c.ticksToNextEvent(),
  };
}

const ALL = { cleave: 1, shadowStrike: 1, bloodDrain: 1 } as const;

describe('yetenek verisi', () => {
  it('3 dal × (1 aktif + 2 pasif), değerler geçerli', () => {
    expect(ACTIVE_SKILL_IDS).toHaveLength(3);
    expect(PASSIVE_SKILL_IDS).toHaveLength(6);
    const branches = new Set<string>();
    for (const [b, t] of Object.entries(SKILL_TREE)) {
      branches.add(b);
      expect(ACTIVE_SKILLS[t.active].branch).toBe(b);
      expect(t.passives).toHaveLength(2);
      for (const p of t.passives) expect(PASSIVE_SKILLS[p].branch).toBe(b);
    }
    expect(branches.size).toBe(3);
    for (const s of Object.values(ACTIVE_SKILLS)) {
      expect(Number.isInteger(s.cooldownMs) && s.cooldownMs > s.windupMs + s.hits * s.hitIntervalMs).toBe(true);
      expect(s.skillMult).toBeGreaterThan(0);
      expect(s.hits).toBeGreaterThanOrEqual(1);
    }
    expect(new Set(Object.values(ACTIVE_SKILLS).map((s) => s.priority)).size).toBe(3);
  });
});

describe('yetenek ağacı', () => {
  it('puan: seviye başına 1, sınır aşılamaz, seviye kilidi, azami rank', () => {
    const t = new SkillTree();
    expect(skillPointsAt(1)).toBe(SKILL_RULES.startPoints);
    expect(skillPointsAt(10)).toBe(SKILL_RULES.startPoints + 9 * SKILL_RULES.pointsPerLevel);
    expect(t.learn('cleave', 1)).toBe('ok');
    expect(t.available(1)).toBe(0);
    expect(t.learn('bladeMastery', 1)).toBe('level');
    expect(t.learn('bladeMastery', 2)).toBe('ok');
    expect(t.learn('bladeMastery', 2)).toBe('points');
    expect(t.learn('cleave', 10)).toBe('max');
    expect(t.learn('nope', 10)).toBe('unknown');
    for (let i = 0; i < 10; i++) t.learn('bladeMastery', 50);
    expect(t.rank('bladeMastery')).toBe(PASSIVE_SKILLS.bladeMastery.maxRank);
    expect(t.spent()).toBeLessThanOrEqual(skillPointsAt(50));
    expect(t.reset()).toBe(true);
    expect(t.available(50)).toBe(skillPointsAt(50));
  });

  it('pasif → stat ve CP (her pasif monoton artırır), aktif → CP artırır', () => {
    const base = heroStats(10);
    const cp0 = combatPower(base);
    for (const id of PASSIVE_SKILL_IDS) {
      const b = emptySkillBonus();
      b[PASSIVE_SKILLS[id].stat] = PASSIVE_SKILLS[id].perRank;
      const s = heroStats(10, [], b);
      expect(combatPower(s), id).toBeGreaterThan(cp0);
    }
    const b = emptySkillBonus();
    b.atkPct = 0.1;
    b.lifesteal = 0.04;
    const s = heroStats(1, [], b);
    expect(s.atk).toBe(Math.round(heroStats(1).atk * 1.1));
    expect(s.lifesteal).toBe(0.04);
    expect(combatPower(base, skillAttackRate(learnedActives({ cleave: 1 })))).toBeGreaterThan(cp0);
  });

  it('Combat.learnSkill: puan azalır, CP artar, skills:changed; sıfırla geri verir; envanter CP karşılaştırması ağacı kullanır', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 1, heroLevel: 8, emit, loot: false });
    const p0 = c.skillPoints, cp0 = c.heroPower;
    expect(c.learnSkill('vitality')).toBe('ok');
    expect(c.skillPoints).toBe(p0 - 1);
    expect(c.heroPower).toBeGreaterThan(cp0);
    expect(c.hero.maxHp).toBe(heroStats(8, [], c.skills.bonus()).hp);
    const ch = of(log, 'skills:changed');
    expect(ch.at(-1)).toEqual({ points: c.skillPoints, cp: c.heroPower, maxHp: c.hero.maxHp });
    c.learnSkill('cleave');
    expect(c.actives.map((a) => a.id)).toEqual(['cleave']);
    expect(c.inventory.power()).toBe(c.heroPower);
    expect(heroPower(8, [], c.skills)).toBe(c.heroPower);
    expect(c.resetSkills()).toBe(true);
    expect(c.skillPoints).toBe(skillPointsAt(8));
    expect(c.heroPower).toBe(cp0);
    expect(c.resetSkills()).toBe(false);
  });
});

describe('savaşta yetenekler', () => {
  it('bekleme dolunca kullanılır, öncelik sırası, normal saldırıyla çakışmaz', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 3, heroLevel: 10, skills: ALL, emit, loot: false, xp: false });
    c.runTicks(1); // dalga başlar
    c.runTicks(1);
    const casts = of(log, 'skill:cast');
    // Hepsi aynı anda hazır → en düşük priority önce (shadowStrike).
    expect(casts[0]!.skill).toBe('shadowStrike');
    expect(casts[0]!.targets.length).toBe(1);
    expect(casts[0]!.windupMs).toBe(ACTIVE_SKILLS.shadowStrike.windupMs);
    // Kahraman meşgulken normal saldırı başlamaz; aynı anda iki eylem yok.
    let busy = 0;
    for (let i = 0; i < 600; i++) {
      const before = log.length;
      c.step();
      const evs = log.slice(before);
      const heroStarts = evs.filter((e) => (e.type === 'combat:attack' && e.p.attacker === HERO_UID) || e.type === 'skill:cast');
      expect(heroStarts.length).toBeLessThanOrEqual(1);
      if (c.castSkill) busy++;
    }
    expect(busy).toBeGreaterThan(0);
    const all = of(log, 'skill:cast');
    for (const id of ACTIVE_SKILL_IDS) expect(all.some((x) => x.skill === id), id).toBe(true);
    // Ardışık aynı yetenek kullanımları arası ≥ bekleme süresi.
    const times: Record<string, number[]> = {};
    let t = 0;
    const { log: l2, emit: e2 } = recorder();
    const c2 = new Combat({ seed: 3, heroLevel: 10, skills: ALL, emit: (k, p) => { e2(k, p); if (k === 'skill:cast') (times[(p as SimEvents['skill:cast']).skill] ??= []).push(t); }, loot: false, xp: false });
    for (let i = 0; i < 3000; i++) { t = c2.timeMs; c2.step(); }
    expect(l2.length).toBeGreaterThan(0);
    for (const [id, ts] of Object.entries(times)) {
      for (let i = 1; i < ts.length; i++) expect(ts[i]! - ts[i - 1]!, id).toBeGreaterThanOrEqual(ACTIVE_SKILLS[id as keyof typeof ACTIVE_SKILLS].cooldownMs);
    }
  });

  it('skillMult hasarı, çok vuruş ve çok hedef', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 5, heroLevel: 10, skills: { cleave: 1 }, emit, loot: false, xp: false, startStage: 3 });
    c.runTicks(2);
    const cast = of(log, 'skill:cast')[0]!;
    expect(cast.skill).toBe('cleave');
    expect(cast.targets.length).toBe(2);
    c.runTicks(ACTIVE_SKILLS.cleave.windupMs / c.stepMs);
    const hits = of(log, 'combat:hit').filter((h) => h.skill === 'cleave');
    expect(hits.map((h) => h.target)).toEqual(cast.targets);
    const e = c.enemies.find((x) => x.uid === hits[0]!.target)!;
    const exp = baseDamage(c.hero.stats.atk, e.stats.def, c.hero.level, ACTIVE_SKILLS.cleave.skillMult);
    const h = hits[0]!;
    const mult = h.crit ? c.hero.stats.critDmg : 1;
    expect(h.amount).toBeGreaterThanOrEqual(Math.floor(exp * mult * 0.95));
    expect(h.amount).toBeLessThanOrEqual(Math.ceil(exp * mult * 1.05));

    const r2 = recorder();
    const c2 = new Combat({ seed: 5, heroLevel: 10, skills: { shadowStrike: 1 }, emit: r2.emit, loot: false, xp: false, startStage: 30 });
    c2.runTicks(2 + 30);
    const sh = of(r2.log, 'combat:hit').filter((x) => x.skill === 'shadowStrike');
    expect(sh.length).toBe(ACTIVE_SKILLS.shadowStrike.hits);
  });

  it('can çalma: kan yeteneği ve pasif kahramanı iyileştirir', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 9, heroLevel: 10, skills: { bloodDrain: 1, thirst: 3 }, emit, loot: false, xp: false, startStage: 8 });
    expect(c.hero.stats.lifesteal).toBeCloseTo(PASSIVE_SKILLS.thirst.perRank * 3);
    c.runTicks(1);
    c.hero.hp = Math.round(c.hero.maxHp * 0.3);
    c.runTicks(1 + ACTIVE_SKILLS.bloodDrain.windupMs / c.stepMs);
    const hit = of(log, 'combat:hit').find((h) => h.skill === 'bloodDrain')!;
    expect(hit).toBeTruthy();
    const ratio = ACTIVE_SKILLS.bloodDrain.lifesteal + c.hero.stats.lifesteal!;
    const heals = of(log, 'hero:heal');
    expect(heals.length).toBeGreaterThan(0);
    expect(c.counters.lifesteal).toBeGreaterThanOrEqual(Math.round(hit.amount * ratio) - 1);
    expect(c.hero.hp).toBeLessThanOrEqual(c.hero.maxHp);
  });

  it('fastForward ≡ runTicks (yetenekli, çeşitli seed/aşama)', () => {
    for (const [seed, stage, lvl] of [[1, 1, 10], [7, 9, 20], [13, 10, 30], [21, 25, 12]] as const) {
      const mk = () => new Combat({ seed, startStage: stage, heroLevel: lvl, skills: { ...ALL, swiftness: 2, vitality: 2 } });
      const a = mk(), b = mk();
      for (const n of [1, 7, 33, 250, 1200, 5000]) {
        a.runTicks(n);
        b.fastForward(n);
        expect(state(b), `seed ${seed} n ${n}`).toEqual(state(a));
      }
      expect(a.counters.skillCasts).toBeGreaterThan(0);
    }
  });

  it('yetenekler savaşı hızlandırır (aynı süre, daha çok öldürme)', () => {
    const run = (skills: Record<string, number>) => {
      const c = new Combat({ seed: 4, startStage: 5, heroLevel: 10, skills, loot: false, xp: false });
      c.farming = true;
      c.fastForward(10 * 60_000 / c.stepMs);
      return c.counters.kills;
    };
    expect(run(ALL)).toBeGreaterThan(run({}) * 1.15);
  });
});

describe('kayıt v3', () => {
  it('yetenekler kaydedilir/geri yüklenir; v2 → v3 boş ağaç', () => {
    const c = new Combat({ seed: 2, heroLevel: 9, loot: false });
    c.learnSkill('cleave');
    c.learnSkill('swiftness');
    c.learnSkill('swiftness');
    const s = snapshot(c, 5);
    expect(s.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(3);
    const r = restoreCombat(parseSave(JSON.stringify(s)));
    expect(r.skills.toJSON()).toEqual(c.skills.toJSON());
    expect(r.heroPower).toBe(c.heroPower);
    expect(r.skillPoints).toBe(c.skillPoints);

    const v2 = { ...s, version: 2 } as Record<string, unknown>;
    delete v2.skills;
    const m = parseSave(JSON.stringify(v2));
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.skills).toEqual({});
    expect(restoreCombat(m).skillPoints).toBe(skillPointsAt(9));
  });

  it('geçersiz yetenek kaydı reddedilir', () => {
    const s = snapshot(new Combat({ seed: 2, heroLevel: 3, loot: false }), 5);
    const bad = (skills: unknown) => () => parseSave(JSON.stringify({ ...s, skills }));
    expect(bad({ nope: 1 })).toThrow(SaveError);
    expect(bad({ cleave: 2 })).toThrow(SaveError);
    expect(bad({ bladeMastery: 1.5 })).toThrow(SaveError);
    expect(bad({ bladeMastery: 5 })).toThrow(SaveError); // seviye 3 → 3 puan
    expect(bad('x')).toThrow(SaveError);
    expect(parseSave(JSON.stringify({ ...s, skills: { cleave: 1, vitality: 2 } })).skills).toEqual({ cleave: 1, vitality: 2 });
  });
});

describe('çevrimdışı (yetenekli)', () => {
  for (const [stage, seed, lvl] of [[6, 3, 10], [14, 11, 25], [25, 5, 40]] as const) {
    it(`fastForward ile ±%30 (aşama ${stage}, seed ${seed}, sv ${lvl}, tüm yetenekler)`, () => {
      const skills = { ...ALL, bladeMastery: 3, swiftness: 2, thirst: 2 };
      const inv = new Inventory({ autoEquip: false });
      const c = new Combat({ seed, startStage: stage, heroLevel: lvl, inventory: inv, xp: false, skills });
      const est = estimateOffline({ hero: c.hero.stats, heroLevel: lvl, stage, seed, actives: c.actives, efficiency: 1 }, 2 * 3600_000);
      expect(est.farmStage).toBeGreaterThan(0);
      c.stage = est.farmStage;
      c.farming = true;
      c.fastForward((2 * 3600_000) / c.stepMs);
      expect(c.counters.heroDeaths).toBe(0);
      const r = est.kills / c.counters.kills;
      console.log(`yetenekli aşama ${est.farmStage}: kills ${est.kills}/${c.counters.kills} (${r.toFixed(2)})`);
      expect(r).toBeGreaterThan(0.7);
      expect(r).toBeLessThan(1.3);
    });
  }
});
