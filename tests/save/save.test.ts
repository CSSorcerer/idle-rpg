import { describe, expect, it } from 'vitest';
import { mulberry32, hashSeed } from '../../src/core/rng';
import { SLOTS } from '../../src/data/items';
import { MIGRATIONS, parseSave, SAVE_VERSION, SaveError } from '../../src/save/schema';
import { applySave, restoreCombat, snapshot } from '../../src/save/serialize';
import { SaveManager } from '../../src/save/SaveManager';
import { memoryStore, openStore } from '../../src/save/storage';
import { Combat } from '../../src/sim/Combat';

const HOUR = 3600_000;

function invState(c: Combat) {
  const inv = c.inventory;
  return {
    gold: inv.gold, stones: inv.stones, autoEquip: inv.autoEquip,
    bag: JSON.stringify(inv.items), eq: JSON.stringify(inv.equippedList()),
    cp: c.heroPower, maxHp: c.hero.maxHp, stage: c.stage, farming: c.farming, uid: c.loot.nextItemUid,
  };
}

describe('rng durumu', () => {
  it('getState/setState akışı birebir sürdürür', () => {
    const a = mulberry32(123);
    for (let i = 0; i < 17; i++) a.next();
    const s = a.getState();
    const seqA = Array.from({ length: 50 }, () => a.next());
    const b = mulberry32(999);
    b.setState(s);
    expect(Array.from({ length: 50 }, () => b.next())).toEqual(seqA);
    expect(mulberry32(42).getState()).toBe(42);
  });
});

describe('serileştir → geri yükle', () => {
  it('envanter birebir + ganimet/savaş RNG akışı aynı devam eder', () => {
    const c = new Combat({ seed: 21 });
    c.fastForward((40 * 60_000) / c.stepMs); // 40 dk: eşyalar, otomatik kuşanma
    c.inventory.autoEquip = false;
    expect(c.inventory.count).toBeGreaterThan(0);
    const data = snapshot(c, 1_000);
    const json = JSON.stringify(data);
    const r = restoreCombat(parseSave(json));
    expect(invState(r)).toEqual(invState(c));
    expect(r.rngState).toBe(c.rngState);
    // Kayıt yükleme JSON'u değiştirmez (derin kopya).
    expect(JSON.stringify(snapshot(r, 1_000))).toBe(json);
    // Ganimet akışı: aynı sıradaki eşyalar.
    const next = (x: Combat) => Array.from({ length: 30 }, () => JSON.stringify(x.loot.roll(x.stage, false)));
    expect(next(r)).toEqual(next(c));
  });

  it('dalga başından başlayan iki kopya aynı ilerler (kayıt anı dalga ortasında olsa da)', () => {
    const c = new Combat({ seed: 4 });
    c.runTicks(3_337);
    const save = parseSave(JSON.stringify(snapshot(c, 0)));
    const a = restoreCombat(save), b = restoreCombat(save);
    expect(a.wave).toBe(0);
    expect(a.phase).toBe('wait');
    a.fastForward(20_000);
    b.runTicks(20_000);
    expect(invState(a)).toEqual(invState(b));
    expect(a.counters).toEqual(b.counters);
  });

  it('applySave seed uyuşmazsa hata', () => {
    const save = snapshot(new Combat({ seed: 1 }), 0);
    expect(() => applySave(new Combat({ seed: 2 }), save)).toThrow();
  });
});

describe('migration', () => {
  it('v0 (sürümsüz) → güncel; RNG seed başlangıç durumunda', () => {
    expect(MIGRATIONS.length).toBe(SAVE_VERSION);
    const s = parseSave({ seed: 9, stage: 14, gold: 500, savedAt: 1234 });
    expect(s.version).toBe(SAVE_VERSION);
    expect(s).toMatchObject({ seed: 9, stage: 14, savedAt: 1234, farming: false, heroLevel: 1 });
    expect(s.inventory.gold).toBe(500);
    expect(s.inventory.items).toEqual([]);
    for (const k of SLOTS) expect(s.inventory.equipped[k]).toBeNull();
    expect(s.loot.rng).toBe(hashSeed('loot|9'));
    // v0'dan kurulan savaş, aynı seed'li yeni savaşla aynı RNG akışında.
    const fresh = new Combat({ seed: 9, startStage: 14 });
    const r = restoreCombat(s);
    expect(r.rngState).toBe(fresh.rngState);
    expect(r.loot.roll(14, false)).toEqual(fresh.loot.roll(14, false));
  });

  it('güncel sürüm değişmeden geçer', () => {
    const d = snapshot(new Combat({ seed: 3 }), 77);
    expect(parseSave(JSON.stringify(d))).toEqual(d);
  });
});

describe('bozuk kayıt', () => {
  const good = () => JSON.parse(JSON.stringify(snapshot((() => { const c = new Combat({ seed: 8 }); c.fastForward(30_000); return c; })(), 5)));
  const cases: [string, unknown][] = [
    ['json değil', '{oops'],
    ['dizi', '[]'],
    ['null', 'null'],
    ['gelecek sürüm', JSON.stringify({ ...good(), version: 99 })],
    ['negatif sürüm', JSON.stringify({ ...good(), version: -1 })],
    ['altın NaN', (() => { const g = good(); g.inventory.gold = 'x'; return JSON.stringify(g); })()],
    ['yanlış eşya tabanı', (() => { const g = good(); g.inventory.items.push({ ...g.inventory.items[0] ?? g.inventory.equipped.weapon, base: 'nope' }); return JSON.stringify(g); })()],
    ['yinelenen uid', (() => { const g = good(); const it = g.inventory.equipped.weapon; g.inventory.items.push(it); return JSON.stringify(g); })()],
    ['yuva uyuşmazlığı', (() => { const g = good(); g.inventory.equipped.helmet = g.inventory.equipped.weapon; g.inventory.equipped.weapon = null; return JSON.stringify(g); })()],
    ['aşama 0', JSON.stringify({ ...good(), stage: 0 })],
  ];
  for (const [name, raw] of cases) {
    it(`${name} → SaveError`, () => {
      expect(() => parseSave(raw)).toThrow(SaveError);
    });
  }

  it('nextItemUid eşyalardan küçükse düzeltilir (uid çakışması yok)', () => {
    const g = good();
    g.loot.nextItemUid = 1;
    const s = parseSave(JSON.stringify(g));
    const all = [...s.inventory.items, ...SLOTS.map((k) => s.inventory.equipped[k])].filter(Boolean).map((i) => i!.uid);
    expect(s.loot.nextItemUid).toBeGreaterThan(Math.max(...all));
  });

  it('SaveManager: bozuk kayıtta güvenli başlangıç (save null + hata), boşta hata yok', async () => {
    const store = memoryStore();
    const m = new SaveManager(store);
    expect(await m.load()).toEqual({ save: null, error: null, source: null });
    await store.set('save', '{bozuk');
    const r = await m.load();
    expect(r.save).toBeNull();
    expect(r.error).toBeTruthy();
  });
});

describe('SaveManager', () => {
  it('saveNow → load döngüsü; kapalıyken yazmaz; clear', async () => {
    const store = memoryStore();
    let t = 10_000;
    const m = new SaveManager(store, () => t);
    const c = new Combat({ seed: 6 });
    c.fastForward(20_000);
    const d = await m.saveNow(c);
    expect(d!.savedAt).toBe(10_000);
    expect(m.lastSavedAt).toBe(10_000);
    const r = await m.load();
    expect(r.save).toEqual(d);
    m.enabled = false;
    t = 20_000;
    expect(await m.saveNow(c)).toBeNull();
    expect((await m.load()).save!.savedAt).toBe(10_000);
    await m.clear();
    expect((await m.load()).save).toBeNull();
  });

  it('openStore Node ortamında bellek/yerel yedeğe düşer', async () => {
    const s = await openStore();
    expect(['memory', 'localstorage']).toContain(s.kind);
    await s.set('k', 'v');
    expect(await s.get('k')).toBe('v');
  });

  it('otomatik kayıt: pagehide ve gizlenme kaydeder', async () => {
    const store = memoryStore();
    const listeners: Record<string, () => void> = {};
    const doc = { hidden: false, addEventListener: (k: string, f: () => void) => (listeners['doc:' + k] = f), removeEventListener: () => {} };
    const win = { document: doc, addEventListener: (k: string, f: () => void) => (listeners['win:' + k] = f), removeEventListener: () => {} };
    const m = new SaveManager(store, () => 5);
    m.start(new Combat({ seed: 1 }), win as unknown as Window);
    listeners['win:pagehide']!();
    await new Promise((r) => setTimeout(r, 0));
    expect((await m.load()).save?.savedAt).toBe(5);
    await m.clear();
    doc.hidden = true;
    listeners['doc:visibilitychange']!();
    await new Promise((r) => setTimeout(r, 0));
    expect((await m.load()).save).not.toBeNull();
    m.stop();
  });
});

describe('kayıt + çevrimdışı', () => {
  it('12 saatten uzun yokluk 12 saate sınırlanır; saat geri → 0', async () => {
    const { offlineElapsedMs } = await import('../../src/sim/offline');
    const save = snapshot(new Combat({ seed: 2 }), 50 * HOUR);
    expect(offlineElapsedMs(save.savedAt, 70 * HOUR)).toBe(12 * HOUR);
    expect(offlineElapsedMs(save.savedAt, 49 * HOUR)).toBe(0);
  });
});
