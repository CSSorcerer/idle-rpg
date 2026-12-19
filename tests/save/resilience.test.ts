/**
 * Görev 22: kayıt dayanıklılığı — bozuk kayıtta yedekten kurtarma + bozuk kopyanın saklanması, sayfa kapanırken
 * eşzamanlı acil kopya, oynanış ayarları (isteğe bağlı alan, sürüm artmaz).
 */
import { describe, expect, it, vi } from 'vitest';
import { SAVE_RULES } from '../../src/data/save';
import { TIP_IDS } from '../../src/data/ui';
import { SaveManager, type SyncStore } from '../../src/save/SaveManager';
import { parseSave, sanitizeGameplay, SAVE_VERSION } from '../../src/save/schema';
import { restoreCombat, snapshot } from '../../src/save/serialize';
import { memoryStore, type KvStore } from '../../src/save/storage';
import { Combat } from '../../src/sim/Combat';

function syncStore(): SyncStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

/** Yazımı askıda kalan depo (sayfa öldürülünce IndexedDB işlemi hiç bitmez). */
function hangingStore(base: KvStore): KvStore & { hang: boolean } {
  const s = {
    kind: 'indexeddb' as const,
    hang: false,
    get: (k: string) => base.get(k),
    set: (k: string, v: string) => (s.hang ? new Promise<void>(() => {}) : base.set(k, v)),
    del: (k: string) => base.del(k),
  };
  return s;
}

describe('oynanış ayarları (settings.gameplay)', () => {
  it('varsayılan: otomatik ilerleme açık, ipucu görülmemiş; bozuk alan varsayılana düşer', () => {
    expect(sanitizeGameplay(undefined)).toEqual({ autoAdvance: true, tips: [] });
    expect(sanitizeGameplay({ autoAdvance: 'evet', tips: 'x' })).toEqual({ autoAdvance: true, tips: [] });
    expect(sanitizeGameplay({ autoAdvance: false, tips: ['skill', 'yok', 'loot', 'loot'] })).toEqual({ autoAdvance: false, tips: ['loot', 'skill'] });
  });

  it('kayıt gidiş-dönüş; alanı olmayan eski v7 kayıt reddedilmez (sürüm aynı)', () => {
    const c = new Combat({ seed: 4 });
    const d = snapshot(c, 1, { audio: { master: 1, music: 0.5, sfx: 1, muted: false }, gameplay: { autoAdvance: false, tips: [...TIP_IDS] } });
    expect(d.version).toBe(SAVE_VERSION);
    const back = parseSave(JSON.stringify(d));
    expect(back.settings.gameplay).toEqual({ autoAdvance: false, tips: [...TIP_IDS] });
    const old = JSON.parse(JSON.stringify(d));
    delete old.settings.gameplay;
    expect(parseSave(old).settings.gameplay).toEqual({ autoAdvance: true, tips: [] });
  });
});

describe('bozuk kayıt → yedek', () => {
  it('başarılı yükleme yedek alır; ana kayıt bozulursa yedekten yüklenir + hata bildirilir + bozuk kopya saklanır', async () => {
    const store = memoryStore();
    let t = 1000;
    const m = new SaveManager(store, () => t);
    const c = new Combat({ seed: 9 });
    c.fastForward(6000);
    const good = await m.saveNow(c);
    expect((await m.load()).source).toBe('main');
    expect(await store.get(SAVE_RULES.backupKey)).toBe(JSON.stringify(good));
    await store.set(SAVE_RULES.key, '{"version":7,"seed":');
    const r = await m.load();
    expect(r.error).toBeTruthy();
    expect(r.source).toBe('backup');
    expect(r.save).toEqual(good);
    expect(await store.get(SAVE_RULES.corruptKey)).toBe('{"version":7,"seed":');
    // Yedekten kurulan oyun aynı durumda.
    expect(restoreCombat(r.save!).stage).toBe(c.stage);
    // İkinci bozulma ilk bozuk kopyanın üzerine yazmaz.
    await store.set(SAVE_RULES.key, 'çöp');
    await m.load();
    expect(await store.get(SAVE_RULES.corruptKey)).toBe('{"version":7,"seed":');
    // Gelecek sürüm de bozuk sayılır (yeni oyun yerine yedek).
    t = 2000;
    await store.set(SAVE_RULES.key, JSON.stringify({ ...good, version: SAVE_VERSION + 1 }));
    expect((await m.load()).source).toBe('backup');
  });

  it('yedek de yoksa: yeni oyun + hata (sessiz değil)', async () => {
    const store = memoryStore();
    await store.set(SAVE_RULES.key, '{bozuk');
    const r = await new SaveManager(store).load();
    expect(r).toMatchObject({ save: null, source: null });
    expect(r.error).toBeTruthy();
    expect(await store.get(SAVE_RULES.corruptKey)).toBe('{bozuk');
  });

  it('clear tüm kopyaları siler', async () => {
    const store = memoryStore();
    const sync = syncStore();
    const m = new SaveManager({ ...store, kind: 'indexeddb' }, () => 5, sync);
    const c = new Combat({ seed: 1 });
    await m.saveNow(c);
    await m.load();
    m.saveOnExit(c);
    await store.set(SAVE_RULES.corruptKey, 'x');
    await m.clear();
    for (const k of [SAVE_RULES.key, SAVE_RULES.backupKey, SAVE_RULES.corruptKey]) expect(await store.get(k)).toBeNull();
    expect(sync.map.size).toBe(0);
    expect(await m.load()).toEqual({ save: null, error: null, source: null });
  });
});

describe('sayfa kapanırken acil kopya', () => {
  it('pagehide: eşzamanlı kopya yazılır; asenkron yazım bitmeden sayfa ölürse acil kopya yüklenir', async () => {
    const base = memoryStore();
    const store = hangingStore(base);
    const sync = syncStore();
    let t = 1000;
    const m = new SaveManager(store, () => t, sync);
    const c = new Combat({ seed: 2 });
    await m.saveNow(c); // eski kayıt (t=1000)
    const listeners: Record<string, () => void> = {};
    const doc = { hidden: false, addEventListener: (k: string, f: () => void) => (listeners['doc:' + k] = f), removeEventListener: () => {} };
    const win = { document: doc, addEventListener: (k: string, f: () => void) => (listeners['win:' + k] = f), removeEventListener: () => {} };
    m.start(c, win as unknown as Window);
    c.fastForward(3000);
    t = 5000;
    store.hang = true; // IndexedDB yazımı tamamlanmayacak
    listeners['win:pagehide']!();
    m.stop();
    expect(sync.map.has(SAVE_RULES.emergencyKey)).toBe(true);
    // Yeni oturum: ana kayıt eski, acil kopya yeni → acil kopya.
    store.hang = false;
    const r = await new SaveManager(store, () => t, sync).load();
    expect(r.source).toBe('emergency');
    expect(r.save!.savedAt).toBe(5000);
    expect(r.save!.stage).toBe(c.stage);
    expect(r.error).toBeNull();
  });

  it('gizlenme (visibilitychange) de acil kopya yazar; ana kayıt daha yeniyse ana kayıt seçilir', async () => {
    const store = { ...memoryStore(), kind: 'indexeddb' as const };
    const sync = syncStore();
    let t = 100;
    const m = new SaveManager(store, () => t, sync);
    const c = new Combat({ seed: 2 });
    const listeners: Record<string, () => void> = {};
    const doc = { hidden: true, addEventListener: (k: string, f: () => void) => (listeners['doc:' + k] = f), removeEventListener: () => {} };
    const win = { document: doc, addEventListener: () => {}, removeEventListener: () => {} };
    m.start(c, win as unknown as Window);
    listeners['doc:visibilitychange']!();
    m.stop();
    expect(parseSave(sync.map.get(SAVE_RULES.emergencyKey)!).savedAt).toBe(100);
    t = 200;
    await m.saveNow(c);
    expect((await m.load()).source).toBe('main');
  });

  it('askıdayken (gizli sekme / arka plan) aralıklı otomatik kayıt savedAt’i ilerletmez', async () => {
    vi.useFakeTimers();
    try {
      const store = { ...memoryStore(), kind: 'indexeddb' as const };
      let t = 1000;
      const m = new SaveManager(store, () => t, syncStore());
      const c = new Combat({ seed: 2 });
      let paused = false;
      m.paused = () => paused;
      m.start(c, null);
      t = 2000;
      await vi.advanceTimersByTimeAsync(SAVE_RULES.autosaveMs);
      expect(parseSave((await store.get(SAVE_RULES.key))!).savedAt).toBe(2000);
      paused = true; // sim durdu: arka planda geçen süre çevrimdışı ödüle sayılmalı
      t = 9000;
      await vi.advanceTimersByTimeAsync(SAVE_RULES.autosaveMs * 3);
      expect(parseSave((await store.get(SAVE_RULES.key))!).savedAt).toBe(2000);
      paused = false;
      t = 12000;
      await vi.advanceTimersByTimeAsync(SAVE_RULES.autosaveMs);
      expect(parseSave((await store.get(SAVE_RULES.key))!).savedAt).toBe(12000);
      m.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ana kayıt hiç yazılamadıysa acil kopya; başka seed’in acil kopyası ana kaydı ezmez', async () => {
    const store = { ...memoryStore(), kind: 'indexeddb' as const };
    const sync = syncStore();
    const other = snapshot(new Combat({ seed: 77 }), 9999);
    sync.setItem(SAVE_RULES.emergencyKey, JSON.stringify(other));
    const m = new SaveManager(store, () => 10, sync);
    expect((await m.load()).source).toBe('emergency');
    await m.saveNow(new Combat({ seed: 1 }));
    const r = await m.load();
    expect(r.source).toBe('main');
    expect(r.save!.seed).toBe(1);
  });

  it('ana depo localStorage ise acil kopya kullanılmaz (çift yazım yok); depolama hatası yutulur', () => {
    const sync = syncStore();
    const ls = new SaveManager({ ...memoryStore(), kind: 'localstorage' }, () => 1, sync);
    expect(ls.sync).toBeNull();
    expect(ls.saveOnExit(new Combat({ seed: 1 }))).toBe(false);
    const full: SyncStore = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
    const m = new SaveManager({ ...memoryStore(), kind: 'indexeddb' }, () => 1, full);
    expect(m.saveOnExit(new Combat({ seed: 1 }))).toBe(false);
    m.enabled = false;
    expect(m.saveOnExit(new Combat({ seed: 1 }))).toBe(false);
  });
});
