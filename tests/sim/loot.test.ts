import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import { HERO_BASE } from '../../src/data/combat';
import { ITEM_BASES, LOOT_RULES, RARITIES, RARITY_DEFS, SLOTS } from '../../src/data/items';
import { Combat } from '../../src/sim/Combat';
import type { SimEvents } from '../../src/sim/events';
import { Inventory, salvageValue, sellValue } from '../../src/sim/inventory';
import type { Item } from '../../src/sim/items';
import { killGold, Loot, mainStatValue, rarityWeights, rollItem, rollRarity } from '../../src/sim/loot';
import { combatPower, heroPower } from '../../src/sim/power';
import { heroStats } from '../../src/sim/stats';

type Ev = { [K in keyof SimEvents]: { type: K; p: SimEvents[K] } }[keyof SimEvents];
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => log.push({ type, p } as Ev);
  return { log, emit };
}

let uid = 1000;
function item(o: Partial<Item> & Pick<Item, 'slot'>): Item {
  const base = (Object.keys(ITEM_BASES) as (keyof typeof ITEM_BASES)[]).find((b) => ITEM_BASES[b].slot === o.slot)!;
  return { uid: uid++, base, rarity: 'common', level: 1, main: { stat: ITEM_BASES[base].main, value: 10 }, subs: [], ...o };
}

function state(c: Combat) {
  const inv = c.inventory;
  return {
    ticks: c.ticks, stage: c.stage, wave: c.wave, hero: [c.hero.hp, c.hero.maxHp, c.hero.timerMs, c.hero.pendingMs],
    counters: { ...c.counters }, gold: inv.gold, stones: inv.stones, bag: inv.items.map((i) => i.uid),
    eq: inv.equippedList().map((i) => i?.uid ?? 0), nextUid: c.loot.nextItemUid, next: c.ticksToNextEvent(),
  };
}

describe('nadirlik', () => {
  it('6 nadirlik, ana stat çarpanı ve alt stat sayısı artan (GAME_DESIGN §3)', () => {
    expect(RARITIES.length).toBe(6);
    expect(SLOTS).toEqual(['weapon', 'helmet', 'chest', 'gloves', 'boots']);
    for (let i = 1; i < RARITIES.length; i++) {
      const a = RARITY_DEFS[RARITIES[i - 1]!], b = RARITY_DEFS[RARITIES[i]!];
      expect(b.mainMult).toBeGreaterThan(a.mainMult);
      expect(b.subCount).toBe(a.subCount + 1);
      expect(b.weight).toBeLessThan(a.weight);
    }
    expect(RARITY_DEFS.mythic.mainMult).toBe(4.5);
  });

  it('dağılım ağırlıklarla uyumlu (100k örnek, ±tolerans), seed ile tekrar', () => {
    const N = 100_000;
    const w = rarityWeights(false);
    const total = w.reduce((a, b) => a + b, 0);
    const count = (seed: number) => {
      const rng = mulberry32(seed);
      const c: Record<string, number> = {};
      for (let i = 0; i < N; i++) { const r = rollRarity(rng, false); c[r] = (c[r] ?? 0) + 1; }
      return c;
    };
    const c = count(42);
    expect(count(42)).toEqual(c);
    RARITIES.forEach((r, i) => {
      const p = w[i]! / total;
      const tol = 4 * Math.sqrt((p * (1 - p)) / N) + 1e-4; // ~4σ
      expect(Math.abs((c[r] ?? 0) / N - p), r).toBeLessThan(tol);
    });
    expect(c.mythic ?? 0).toBeGreaterThan(0);
  });

  it('boss: rare altı düşmez, üst nadirlikler normalden sık', () => {
    const rng = mulberry32(5);
    const c: Record<string, number> = {};
    for (let i = 0; i < 20_000; i++) { const r = rollRarity(rng, true); c[r] = (c[r] ?? 0) + 1; }
    expect(c.common ?? 0).toBe(0);
    expect(c.uncommon ?? 0).toBe(0);
    const wn = rarityWeights(false), tn = wn.reduce((a, b) => a + b, 0);
    expect((c.legendary ?? 0) / 20_000).toBeGreaterThan(wn[4]! / tn * 3);
  });
});

describe('eşya üretimi', () => {
  it('yuva/ana stat tabandan; alt stat sayısı nadirliğe eşit, tekrar yok; deterministik', () => {
    for (const r of RARITIES) {
      const a = rollItem(mulberry32(9), 1, 12, r);
      const b = rollItem(mulberry32(9), 1, 12, r);
      expect(a).toEqual(b);
      expect(a.slot).toBe(ITEM_BASES[a.base].slot);
      expect(a.main.stat).toBe(ITEM_BASES[a.base].main);
      expect(a.subs.length).toBe(RARITY_DEFS[r].subCount);
      expect(new Set(a.subs.map((s) => s.stat)).size).toBe(a.subs.length);
      for (const s of a.subs) expect(s.value).toBeGreaterThan(0);
    }
  });

  it('ana stat seviye ve nadirlikle monoton', () => {
    let prev = 0;
    for (const r of RARITIES) {
      const v = mainStatValue('war_axe', 10, r);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(mainStatValue('war_axe', 30, 'common')).toBeGreaterThan(mainStatValue('war_axe', 10, 'common'));
  });

  it('Loot: seed ile tekrarlanır, uid artar, seviye ≈ aşama, boss garanti + daha iyi', () => {
    const a = new Loot(3), b = new Loot(3);
    const ra: Item[] = [], rb: Item[] = [];
    for (let i = 0; i < 500; i++) { ra.push(...a.onKill(20, false)); rb.push(...b.onKill(20, false)); }
    expect(ra).toEqual(rb);
    expect(ra.length / 500).toBeGreaterThan(LOOT_RULES.killDropChance * 0.5);
    expect(ra.length / 500).toBeLessThan(LOOT_RULES.killDropChance * 1.6);
    const uids = ra.map((i) => i.uid);
    expect(new Set(uids).size).toBe(uids.length);
    for (const it of ra) expect(Math.abs(it.level - 20)).toBeLessThanOrEqual(1);

    const boss = a.onKill(20, true);
    expect(boss.length).toBe(LOOT_RULES.bossDrops);
    for (const it of boss) {
      expect(RARITIES.indexOf(it.rarity)).toBeGreaterThanOrEqual(RARITIES.indexOf('rare'));
      expect(it.level).toBeGreaterThan(20);
    }
    expect(a.onStageClear(5, false).length).toBe(LOOT_RULES.stageClearDrops);
    expect(a.onStageClear(10, true).length).toBe(0);
    expect(killGold(10, true)).toBeGreaterThan(killGold(10, false));
    expect(killGold(20, false)).toBeGreaterThan(killGold(1, false));
  });
});

describe('CP + ekipman statları', () => {
  it('CP her stat artışında monoton artar', () => {
    const s = heroStats(1);
    const cp = combatPower(s);
    for (const k of ['hp', 'atk', 'def', 'atkSpeed', 'critRate', 'critDmg'] as const) {
      const bump = { ...s, [k]: s[k] * 1.1 + 0.01 };
      expect(combatPower(bump), k).toBeGreaterThan(cp);
    }
    expect(heroPower(5, [])).toBeGreaterThan(heroPower(1, []));
  });

  it('ekipman hasar/HP/kritik/hız statlarına uygulanır', () => {
    const base = heroStats(1);
    const w = item({ slot: 'weapon', main: { stat: 'atk', value: 25 }, subs: [{ stat: 'critRate', value: 0.05 }, { stat: 'atkSpeed', value: 0.1 }] });
    const c = item({ slot: 'chest', main: { stat: 'hp', value: 200 }, subs: [{ stat: 'hpPct', value: 0.1 }, { stat: 'def', value: 5 }] });
    const s = heroStats(1, [w, c, null]);
    expect(s.atk).toBe(base.atk + 25);
    expect(s.critRate).toBeCloseTo(base.critRate + 0.05);
    expect(s.atkSpeed).toBeCloseTo(base.atkSpeed * 1.1);
    expect(s.hp).toBe(Math.round((base.hp + 200) * 1.1));
    expect(s.def).toBe(base.def + 5);
    expect(heroPower(1, [w, c])).toBeGreaterThan(heroPower(1, []));
  });

  it('Combat: kuşanılan silah vuruşları, göğüslük maxHP\'yi artırır (hero:equip olayı)', () => {
    const run = (gear: Item[]) => {
      const { log, emit } = recorder();
      const c = new Combat({ seed: 11, emit, loot: false, xp: false });
      for (const g of gear) { c.inventory.add(g); c.inventory.equip(g.uid); }
      c.runTicks(600);
      const hits = log.filter((e) => e.type === 'combat:hit' && e.p.attacker === 0);
      return { c, log, avg: hits.reduce((a, e) => a + (e.p as SimEvents['combat:hit']).amount, 0) / hits.length };
    };
    const plain = run([]);
    const geared = run([item({ slot: 'weapon', main: { stat: 'atk', value: 40 } }), item({ slot: 'chest', main: { stat: 'hp', value: 500 } })]);
    expect(geared.avg).toBeGreaterThan(plain.avg * 1.6);
    expect(geared.c.hero.maxHp).toBe(HERO_BASE.stats.hp + 500);
    expect(geared.c.heroPower).toBeGreaterThan(plain.c.heroPower);
    const eq = geared.log.filter((e) => e.type === 'hero:equip');
    expect(eq.length).toBe(2);
    expect((eq[1]!.p as SimEvents['hero:equip']).maxHp).toBe(geared.c.hero.maxHp);
  });
});

describe('envanter', () => {
  it('kapasite: dolunca add false; receive yeni eşyayı satar', () => {
    const inv = new Inventory({ capacity: 3, autoEquip: false });
    for (let i = 0; i < 3; i++) expect(inv.add(item({ slot: 'boots' }))).toBe(true);
    expect(inv.full).toBe(true);
    expect(inv.add(item({ slot: 'boots' }))).toBe(false);
    const x = item({ slot: 'boots', level: 4, rarity: 'rare' });
    expect(inv.receive(x)).toBe('sold');
    expect(inv.gold).toBe(sellValue(x));
    expect(inv.count).toBe(3);
  });

  it('kuşan/çıkar: yuvadaki eşya çantaya döner; dolu çantada çıkarılamaz', () => {
    const inv = new Inventory({ capacity: 2, autoEquip: false });
    const a = item({ slot: 'weapon' }), b = item({ slot: 'weapon' });
    inv.add(a); inv.add(b);
    expect(inv.equip(a.uid)).toBe(true);
    expect(inv.equipped.weapon).toBe(a);
    expect(inv.items).toEqual([b]);
    expect(inv.equip(b.uid)).toBe(true);
    expect(inv.equipped.weapon).toBe(b);
    expect(inv.items).toEqual([a]);
    expect(inv.equip(9999)).toBe(false);
    inv.add(item({ slot: 'helmet' }));
    expect(inv.unequip('weapon')).toBe(false);
    inv.sell(a.uid);
    expect(inv.unequip('weapon')).toBe(true);
    expect(inv.equipped.weapon).toBeNull();
  });

  it('otomatik kuşanma yalnızca CP artınca; eskisi çantaya', () => {
    const inv = new Inventory({ autoEquip: true });
    const weak = item({ slot: 'weapon', main: { stat: 'atk', value: 5 } });
    const strong = item({ slot: 'weapon', main: { stat: 'atk', value: 50 } });
    expect(inv.receive(weak)).toBe('equipped');
    expect(inv.receive(strong)).toBe('equipped');
    expect(inv.items).toEqual([weak]);
    const weaker = item({ slot: 'weapon', main: { stat: 'atk', value: 20 } });
    expect(inv.receive(weaker)).toBe('stored');
    expect(inv.equipped.weapon).toBe(strong);
    inv.autoEquip = false;
    expect(inv.receive(item({ slot: 'weapon', main: { stat: 'atk', value: 500 } }))).toBe('stored');
    expect(inv.equipped.weapon).toBe(strong);
  });

  it('sat → altın, parçala → altın + taş; inventory:changed olayı', () => {
    const { log, emit } = recorder();
    const inv = new Inventory({ emit, autoEquip: false });
    const a = item({ slot: 'gloves', rarity: 'epic', level: 10 }), b = item({ slot: 'gloves', rarity: 'epic', level: 10 });
    inv.add(a); inv.add(b);
    expect(inv.sell(a.uid)).toBe(sellValue(a));
    const v = inv.salvage(b.uid)!;
    expect(v).toEqual(salvageValue(b));
    expect(v.stones).toBeGreaterThan(0);
    expect(inv.gold).toBe(sellValue(a) + v.gold);
    expect(inv.stones).toBe(v.stones);
    expect(inv.count).toBe(0);
    expect(inv.salvage(b.uid)).toBeNull();
    expect(inv.spendGold(inv.gold + 1)).toBe(false);
    const last = log[log.length - 1]!;
    expect(last.type).toBe('inventory:changed');
    expect(last.p).toEqual({ count: 0, capacity: inv.capacity, gold: inv.gold, stones: inv.stones });
  });
});

describe('Combat + ganimet', () => {
  it('ölümlerde altın + loot:drop olayları; ekipman CP\'yi artırır, ilerleme hızlanır', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 99, emit });
    c.fastForward(36000); // 1 saat
    const drops = log.filter((e) => e.type === 'loot:drop');
    expect(drops.length).toBe(c.counters.items);
    expect(drops.length).toBeGreaterThan(20);
    expect(c.inventory.gold).toBeGreaterThanOrEqual(c.counters.gold);
    expect(c.inventory.equippedList().filter(Boolean).length).toBe(5);
    expect(c.heroPower).toBeGreaterThan(combatPower(heroStats(1)));
    const bare = new Combat({ seed: 99, loot: false });
    bare.fastForward(36000);
    expect(c.stage).toBeGreaterThan(bare.stage);
    expect(c.inventory.count).toBeLessThanOrEqual(c.inventory.capacity);
  });

  it('ganimet RNG savaş RNG\'sinden ayrı: otomatik kuşanma kapalıyken savaş akışı ganimetten bağımsız', () => {
    const combatOnly = (loot: boolean) => {
      const { log, emit } = recorder();
      const c = new Combat({ seed: 5, emit, loot, inventory: new Inventory({ autoEquip: false }) });
      c.runTicks(9000);
      return log.filter((e) => e.type.startsWith('combat:') || e.type.startsWith('wave:') || e.type.startsWith('stage:'));
    };
    expect(combatOnly(true)).toEqual(combatOnly(false));
  });

  it('çevrimdışı eşdeğerlik: fastForward ≡ runTicks (ganimet + otomatik kuşanma dahil)', () => {
    for (const [seed, n] of [[2, 4000], [8, 36000], [13, 72000]] as const) {
      const a = recorder(), b = recorder();
      const ca = new Combat({ seed, emit: a.emit });
      const cb = new Combat({ seed, emit: b.emit });
      ca.runTicks(n);
      for (const k of [1, 999, n - 1000]) cb.fastForward(k);
      expect(state(cb)).toEqual(state(ca));
      expect(b.log).toEqual(a.log);
      expect(ca.counters.items).toBeGreaterThan(0);
    }
  });
});
