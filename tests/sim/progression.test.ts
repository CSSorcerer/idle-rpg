import { describe, expect, it } from 'vitest';
import { KILL_XP, UPGRADE_RULES, XP_CURVE } from '../../src/data/progression';
import { ITEM_BASES, type ItemBaseId } from '../../src/data/items';
import { parseSave, SaveError, SAVE_VERSION } from '../../src/save/schema';
import { restoreCombat, snapshot } from '../../src/save/serialize';
import { Combat } from '../../src/sim/Combat';
import type { SimEvents } from '../../src/sim/events';
import { Inventory, sellValue } from '../../src/sim/inventory';
import type { Item } from '../../src/sim/items';
import { applyOffline, estimateOffline } from '../../src/sim/offline';
import { heroPower } from '../../src/sim/power';
import { addXp, itemMainValue, killXp, upgradeCost, xpToNext } from '../../src/sim/progression';
import { heroStats } from '../../src/sim/stats';

type Ev = { [K in keyof SimEvents]: { type: K; p: SimEvents[K] } }[keyof SimEvents];
function recorder() {
  const log: Ev[] = [];
  const emit = <K extends keyof SimEvents>(type: K, p: SimEvents[K]) => log.push({ type, p } as Ev);
  return { log, emit };
}

let uid = 1000;
function item(base: ItemBaseId, level = 5, plus = 0): Item {
  const d = ITEM_BASES[base];
  return { uid: uid++, base, slot: d.slot, rarity: 'rare', level, main: { stat: d.main, value: 50 }, subs: [], plus };
}

describe('XP eğrisi + seviye atlama', () => {
  it('xp(n) = 100 × n^2 (Görev 21: 1.6 → 2.0, öldürme XP büyümesi 1.06), monoton', () => {
    expect(XP_CURVE).toMatchObject({ base: 100, exp: 2 });
    expect(xpToNext(1)).toBe(100);
    expect(xpToNext(2)).toBe(Math.round(100 * 2 ** XP_CURVE.exp));
    expect(xpToNext(10)).toBe(Math.round(100 * 10 ** XP_CURVE.exp));
    for (let n = 1; n < 300; n++) expect(xpToNext(n + 1)).toBeGreaterThan(xpToNext(n));
  });

  it('tek seferde çoklu seviye; artan XP taşınır; üst sınır', () => {
    const st = { level: 1, xp: 0 };
    expect(addXp(st, 99)).toBe(0);
    expect(st).toEqual({ level: 1, xp: 99 });
    expect(addXp(st, 1 + xpToNext(2) + xpToNext(3) + 7)).toBe(3);
    expect(st).toEqual({ level: 4, xp: 7 });
    expect(addXp(st, 0)).toBe(0);
    expect(addXp(st, -5)).toBe(0);
    const big = { level: 1, xp: 0 };
    addXp(big, 1e15);
    expect(big).toEqual({ level: XP_CURVE.maxLevel, xp: 0 });
  });

  it('öldürme XP: aşamayla monoton, boss çarpanı', () => {
    for (let s = 1; s < 200; s++) expect(killXp(s + 1, false)).toBeGreaterThanOrEqual(killXp(s, false));
    expect(killXp(1, false)).toBe(KILL_XP.base);
    expect(killXp(10, true)).toBe(Math.round(KILL_XP.base * KILL_XP.growth ** 9 * KILL_XP.bossMult));
  });

  it('Combat.gainXp: çoklu seviye tek hero:levelup, statlar artar, HP oranı korunur', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 1, emit });
    const h = c.hero;
    const max1 = h.maxHp;
    h.hp = Math.round(max1 / 2);
    const cp1 = c.heroPower;
    const ups = c.gainXp(xpToNext(1) + xpToNext(2) + xpToNext(3) + 5);
    expect(ups).toBe(3);
    expect(h.level).toBe(4);
    expect(c.heroXp).toBe(5);
    expect(c.heroXpNext).toBe(xpToNext(4));
    expect(h.maxHp).toBe(heroStats(4).hp);
    expect(h.hp / h.maxHp).toBeCloseTo(0.5, 2);
    expect(c.heroPower).toBeGreaterThan(cp1);
    const lv = log.filter((e) => e.type === 'hero:levelup');
    expect(lv.length).toBe(1);
    expect(lv[0]!.p).toMatchObject({ level: 4, prev: 1, maxHp: h.maxHp, hp: h.hp, cp: c.heroPower });
    const xp = log.filter((e) => e.type === 'hero:xp');
    expect(xp.at(-1)!.p).toMatchObject({ level: 4, xp: 5, need: xpToNext(4) });
    expect(c.counters.levelUps).toBe(3);
  });

  it('öldürmeler XP verir; XP toplamı birikim + harcanan eşiklere eşit', () => {
    const c = new Combat({ seed: 5 });
    c.fastForward(20 * 60 * 10);
    expect(c.counters.kills).toBeGreaterThan(100);
    expect(c.hero.level).toBeGreaterThan(1);
    let spent = 0;
    for (let n = 1; n < c.hero.level; n++) spent += xpToNext(n);
    expect(spent + c.heroXp).toBe(c.counters.xp);
    expect(c.counters.levelUps).toBe(c.hero.level - 1);
    const off = new Combat({ seed: 5, xp: false });
    off.fastForward(600);
    expect(off.counters.xp).toBe(0);
    expect(off.hero.level).toBe(1);
  });

  it('fastForward ≡ runTicks (XP + seviye dahil)', () => {
    for (const [seed, n] of [[3, 9000], [8, 24000]] as const) {
      const a = recorder(), b = recorder();
      const ca = new Combat({ seed, emit: a.emit });
      const cb = new Combat({ seed, emit: b.emit });
      ca.runTicks(n);
      cb.fastForward(n);
      expect(ca.hero.level).toBeGreaterThan(1);
      expect([cb.hero.level, cb.heroXp, cb.counters.xp]).toEqual([ca.hero.level, ca.heroXp, ca.counters.xp]);
      expect(b.log.filter((e) => e.type.startsWith('hero:'))).toEqual(a.log.filter((e) => e.type.startsWith('hero:')));
    }
  });
});

describe('ekipman geliştirme', () => {
  it('maliyet: plus ve seviyeyle monoton artan; +10 öncesi taş yok, sonrası var; +20 üst sınır', () => {
    expect(UPGRADE_RULES.maxPlus).toBe(20);
    for (const lv of [1, 10, 40]) {
      for (let p = 0; p < 19; p++) {
        const a = upgradeCost(lv, p)!, b = upgradeCost(lv, p + 1)!;
        expect(b.gold).toBeGreaterThan(a.gold);
        expect(b.stones).toBeGreaterThanOrEqual(a.stones);
        expect(a.stones > 0).toBe(p >= UPGRADE_RULES.stoneFromPlus);
      }
      expect(upgradeCost(lv, 20)).toBeNull();
      expect(upgradeCost(lv + 1, 5)!.gold).toBeGreaterThan(upgradeCost(lv, 5)!.gold);
    }
  });

  it('ana stat + satış değeri plus ile artar', () => {
    const a = item('rusted_sword', 5, 0), b = item('rusted_sword', 5, 5);
    expect(itemMainValue(a)).toBe(50);
    expect(itemMainValue(b)).toBe(Math.round(50 * (1 + 5 * UPGRADE_RULES.mainPerPlus)));
    expect(sellValue(b)).toBeGreaterThan(sellValue(a));
    expect(heroPower(1, [b])).toBeGreaterThan(heroPower(1, [a]));
    const legacy = { ...a, plus: undefined };
    expect(itemMainValue(legacy)).toBe(50); // alan yoksa 0
  });

  it('altın/taş yetersiz → değişiklik yok; +20 sonrası max; çanta eşyası geliştirilebilir', () => {
    const inv = new Inventory({ autoEquip: false });
    const it = item('iron_helm', 3);
    inv.add(it);
    expect(inv.upgrade(it.uid)).toBe('gold');
    expect(it.plus).toBe(0);
    expect(inv.upgrade(99999)).toBe('missing');
    inv.gold = 1e12;
    for (let p = 0; p < UPGRADE_RULES.stoneFromPlus; p++) expect(inv.upgrade(it.uid)).toBe('ok');
    expect(it.plus).toBe(10);
    expect(inv.stones).toBe(0);
    expect(inv.upgrade(it.uid)).toBe('stones');
    expect(it.plus).toBe(10);
    inv.stones = 1e6;
    const gold0 = inv.gold, stones0 = inv.stones;
    const cost = upgradeCost(it.level, 10)!;
    expect(inv.upgrade(it.uid)).toBe('ok');
    expect([gold0 - inv.gold, stones0 - inv.stones]).toEqual([cost.gold, cost.stones]);
    while (inv.upgrade(it.uid) === 'ok');
    expect(it.plus).toBe(20);
    expect(inv.upgrade(it.uid)).toBe('max');
    expect(inv.canUpgrade(it.uid)).toBe('max');
  });

  it('kuşanılmış eşya: altın azalır, CP + statlar artar, hero:equip yayılır', () => {
    const { log, emit } = recorder();
    const c = new Combat({ seed: 2, emit, loot: false });
    const w = item('war_axe', 4);
    c.inventory.add(w);
    c.inventory.equip(w.uid);
    c.inventory.gold = 10_000;
    const cp0 = c.heroPower, atk0 = c.hero.stats.atk;
    log.length = 0;
    expect(c.inventory.upgrade(w.uid)).toBe('ok');
    expect(c.inventory.gold).toBe(10_000 - upgradeCost(4, 0)!.gold);
    expect(c.heroPower).toBeGreaterThan(cp0);
    expect(c.hero.stats.atk).toBeGreaterThan(atk0);
    const eq = log.filter((e) => e.type === 'hero:equip');
    expect(eq.length).toBe(1);
    expect(eq[0]!.p).toMatchObject({ slot: 'weapon', cp: c.heroPower });
    expect(log.some((e) => e.type === 'inventory:changed')).toBe(true);
  });
});

describe('kayıt v2', () => {
  const played = () => {
    const c = new Combat({ seed: 6 });
    c.fastForward(25 * 60 * 10);
    c.inventory.gold += 1e6;
    const eq = c.inventory.equippedList().find(Boolean)!;
    c.inventory.upgrade(eq.uid);
    c.inventory.upgrade(eq.uid);
    return c;
  };

  it('heroXp + plus korunur', () => {
    const c = played();
    expect(c.heroXp).toBeGreaterThan(0);
    const r = restoreCombat(parseSave(JSON.stringify(snapshot(c, 1))));
    expect([r.hero.level, r.heroXp, r.heroPower]).toEqual([c.hero.level, c.heroXp, c.heroPower]);
    expect(JSON.stringify(r.inventory.equippedList())).toBe(JSON.stringify(c.inventory.equippedList()));
    expect(r.inventory.equippedList().some((it) => it && it.plus === 2)).toBe(true);
  });

  it('v1 → v2: heroXp 0, tüm eşyalarda plus 0', () => {
    const c = new Combat({ seed: 6 });
    c.fastForward(25 * 60 * 10);
    const v1 = JSON.parse(JSON.stringify(snapshot(c, 1)));
    v1.version = 1;
    delete v1.heroXp;
    for (const it of v1.inventory.items) delete it.plus;
    for (const k of Object.keys(v1.inventory.equipped)) if (v1.inventory.equipped[k]) delete v1.inventory.equipped[k].plus;
    const s = parseSave(JSON.stringify(v1));
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.heroXp).toBe(0);
    expect(s.heroLevel).toBe(c.hero.level);
    const all = [...s.inventory.items, ...Object.values(s.inventory.equipped)].filter(Boolean) as Item[];
    expect(all.length).toBeGreaterThan(0);
    for (const it of all) expect(it.plus).toBe(0);
    expect(restoreCombat(s).heroPower).toBe(c.heroPower);
  });

  it('geçersiz plus / heroXp → SaveError', () => {
    const g = JSON.parse(JSON.stringify(snapshot(played(), 1)));
    const bad1 = structuredClone(g);
    (Object.values(bad1.inventory.equipped).find(Boolean) as Item).plus = 21;
    expect(() => parseSave(JSON.stringify(bad1))).toThrow(SaveError);
    expect(() => parseSave(JSON.stringify({ ...g, heroXp: -1 }))).toThrow(SaveError);
    const bad2 = structuredClone(g);
    (Object.values(bad2.inventory.equipped).find(Boolean) as Item).plus = 1.5;
    expect(() => parseSave(JSON.stringify(bad2))).toThrow(SaveError);
  });
});

describe('çevrimdışı XP', () => {
  const input = (stage: number) => ({ hero: heroStats(1), heroLevel: 1, stage, seed: 7 });
  it('süreyle monoton; öldürme × XP', () => {
    let prev = 0;
    for (let m = 0; m <= 13 * 60; m += 11) {
      const e = estimateOffline(input(6), m * 60_000);
      expect(e.xp).toBeGreaterThanOrEqual(prev);
      if (e.kills > 0) expect(e.xp).toBe(e.kills * killXp(e.farmStage, false));
      prev = e.xp;
    }
    expect(prev).toBeGreaterThan(0);
  });

  it('applyOffline XP verir, seviye atlatır; hedef yoksa XP yok', () => {
    const c = new Combat({ seed: 7, startStage: 6 });
    const est = estimateOffline(input(6), 3 * 3600_000);
    const r = applyOffline(est, c.inventory, c.loot, c);
    expect(r.xp).toBe(est.xp);
    expect(r.levels).toBe(c.hero.level - 1);
    expect(r.levels).toBeGreaterThan(0);
    expect(c.counters.xp).toBe(est.xp);
    const c2 = new Combat({ seed: 7, startStage: 6 });
    expect(applyOffline(est, c2.inventory, c2.loot).xp).toBe(0);
  });
});
