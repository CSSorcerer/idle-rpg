import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoQualityProbe, decideQuality, fpsFromSamples } from '../../src/render/autoQuality';
import { AUTO_QUALITY } from '../../src/data/platform';
import { backAction, type BackSnapshot } from '../../src/platform/backButton';
import { GameLoop, frameDue } from '../../src/core/GameLoop';
import { defaultGraphics, sanitizeGraphics, parseSave } from '../../src/save/schema';
import { snapshot } from '../../src/save/serialize';
import { Combat } from '../../src/sim/Combat';
import { createProviders } from '../../src/platform/providers';

const frames = (fps: number, n: number): number[] => Array.from({ length: n }, () => 1000 / fps);

describe('otomatik kalite: FPS ölçümü', () => {
  it('medyan kare süresinden FPS; uzun kareler (gizli sekme/senkron üretim) atılır', () => {
    const s = [...frames(60, 50), 900, 1500, 260];
    expect(fpsFromSamples(s)).toBeCloseTo(60, 5);
  });
  it('seyrek takılmalar medyanı bozmaz', () => {
    const s = [...frames(50, 40), ...frames(10, 8)];
    expect(fpsFromSamples(s)).toBeCloseTo(50, 5);
  });
  it('az örnek → null', () => {
    expect(fpsFromSamples(frames(60, AUTO_QUALITY.minSamples - 1))).toBeNull();
  });
});

describe('otomatik kalite: karar + histerezis', () => {
  it('orta 60 FPS → yüksek dene; yüksek 58 → yüksek (karar)', () => {
    const a = decideQuality('medium', 60);
    expect(a).toMatchObject({ level: 'high', done: false });
    const b = decideQuality('high', 58, a);
    expect(b).toMatchObject({ level: 'high', done: true });
  });
  it('orta iyi, yüksek kötü → ortaya dön ve dur (tekrar ölçme yok, salınım yok)', () => {
    const a = decideQuality('medium', 60);
    const b = decideQuality('high', 30, a);
    expect(b).toMatchObject({ level: 'medium', done: true });
    expect(b.rejected).toContain('high');
  });
  it('orta kötü → düşük (en alt, ölçmeden karar)', () => {
    expect(decideQuality('medium', 25)).toMatchObject({ level: 'low', done: true });
  });
  it('yüksek ilk seviyeyken kötü → ortayı ölç', () => {
    expect(decideQuality('high', 20)).toMatchObject({ level: 'medium', done: false });
  });
  it('histerezis bandı (down ≤ fps < up) → olduğu yerde kal', () => {
    for (const fps of [AUTO_QUALITY.downFps, 47, AUTO_QUALITY.upFps - 0.1]) {
      expect(decideQuality('medium', fps)).toMatchObject({ level: 'medium', done: true });
    }
  });
  it('reddedilen seviyeye bir daha çıkılmaz', () => {
    expect(decideQuality('medium', 70, { rejected: ['high'] })).toMatchObject({ level: 'medium', done: true });
  });
  it('düşük kötü → düşük kalır', () => {
    expect(decideQuality('low', 5)).toMatchObject({ level: 'low', done: true });
  });
  it('her FPS dizisi en çok 3 ölçümde biter ve geçerli seviye verir', () => {
    for (const seq of [[60, 60], [60, 20], [20], [45], [70, 10, 70]]) {
      const p = new AutoQualityProbe();
      let n = 0;
      for (const fps of seq) {
        if (p.done) break;
        const ms = 1000 / fps;
        let d = null;
        while (!d) d = p.frame(ms);
        n++;
      }
      expect(p.done).toBe(true);
      expect(n).toBeLessThanOrEqual(3);
      expect(['low', 'medium', 'high']).toContain(p.level);
    }
  });
  it('probe: ısınma örneğe girmez; iptal edilince karar vermez', () => {
    const p = new AutoQualityProbe('medium');
    // Isınmada çok yavaş kareler (shader derleme), sonra 60 FPS → yüksek denenir.
    for (let t = 0; t < AUTO_QUALITY.warmupMs; t += 100) expect(p.frame(100)).toBeNull();
    let d = null;
    while (!d) d = p.frame(1000 / 60);
    expect(d.level).toBe('high');
    p.cancel();
    expect(p.frame(16)).toBeNull();
    expect(p.done).toBe(true);
  });
  it('çok yavaş cihaz (geçerli kare yok) → 0 FPS sayılır, düşüğe iner', () => {
    const p = new AutoQualityProbe('medium');
    let d = null;
    while (!d) d = p.frame(400);
    expect(d).toMatchObject({ level: 'low', done: true });
  });
});

describe('geri tuşu yığını', () => {
  const base: BackSnapshot = { exitConfirm: false, shopConfirm: false, offline: false, busy: false, selected: false, sheet: false };
  it('savaş ekranında → çıkış onayı aç', () => expect(backAction(base)).toBe('openExit'));
  it('çıkış onayı açıkken → kapat (ikinci geri çıkmaz)', () => expect(backAction({ ...base, exitConfirm: true, sheet: true })).toBe('closeExit'));
  it('en üstteki katman önce: mağaza onayı > dönüş ekranı > eşya detayı > sayfa', () => {
    const all = { ...base, shopConfirm: true, offline: true, selected: true, sheet: true };
    expect(backAction(all)).toBe('closeShopConfirm');
    expect(backAction({ ...all, shopConfirm: false })).toBe('closeOffline');
    expect(backAction({ ...all, shopConfirm: false, offline: false })).toBe('closeSelected');
    expect(backAction({ ...base, sheet: true })).toBe('closeSheet');
  });
  it('mağaza işlemi sürerken modal kapanmaz', () => {
    expect(backAction({ ...base, shopConfirm: true, busy: true })).toBe('none');
    expect(backAction({ ...base, offline: true, busy: true })).toBe('none');
  });
});

describe('GameLoop: arka plan + kare sınırı', () => {
  let raf: ReturnType<typeof vi.fn>;
  let caf: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    raf = vi.fn(() => 1);
    caf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('frameDue: 30 FPS sınırında 16 ms kare atlanır, ~33 ms işlenir; 0 = sınırsız', () => {
    expect(frameDue(16.7, 1000 / 30, 4)).toBe(false);
    expect(frameDue(30, 1000 / 30, 4)).toBe(true);
    expect(frameDue(1, 0, 4)).toBe(true);
  });

  it('gizlenince render durur (rAF iptal), görünür olunca geçen süre işlenir; çift askıya alma sayılmaz', () => {
    let t = 0;
    const onTick = vi.fn();
    const onOverflow = vi.fn();
    const loop = new GameLoop({ onTick, onOverflow, now: () => t });
    const doc = { hidden: false, listeners: [] as (() => void)[], addEventListener(_: string, f: () => void) { this.listeners.push(f); }, removeEventListener() {} };
    loop.bindVisibility(doc as unknown as Document);
    loop.start();
    expect(loop.isRunning).toBe(true);
    t = 1000;
    doc.hidden = true;
    doc.listeners.forEach((f) => f());
    expect(loop.isRunning).toBe(false);
    expect(loop.isSuspended).toBe(true);
    expect(caf).toHaveBeenCalled();
    t = 2000;
    loop.suspend(); // yerel `pause` da geldi — idempotent, askı başlangıcı değişmez
    t = 61_000;
    doc.hidden = false;
    doc.listeners.forEach((f) => f());
    loop.resume(); // yerel `resume` ikinci kez — etkisiz
    expect(loop.isRunning).toBe(true);
    // 60 sn uzakta: 5 sn sınır işlenir (50 adım), 55 sn çevrimdışı olarak bir kez bildirilir.
    expect(onTick).toHaveBeenCalledTimes(50);
    expect(onOverflow).toHaveBeenCalledTimes(1);
    expect(onOverflow.mock.calls[0]![0]).toBeCloseTo(55_000);
  });
});

describe('grafik ayarları kaydı', () => {
  it('varsayılan: otomatik, ölçülmedi, 60', () => {
    expect(defaultGraphics()).toEqual({ quality: 'auto', autoLevel: null, fpsCap: 60 });
  });
  it('bozuk alanlar varsayılana düşer (kayıt reddedilmez)', () => {
    expect(sanitizeGraphics({ quality: 'ultra', autoLevel: 'x', fpsCap: 45 })).toEqual(defaultGraphics());
    expect(sanitizeGraphics({ quality: 'low', autoLevel: 'high', fpsCap: 30 })).toEqual({ quality: 'low', autoLevel: 'high', fpsCap: 30 });
  });
  it('kayıt gidiş-dönüş; graphics alanı olmayan eski v6 kaydı varsayılanla açılır', () => {
    const c = new Combat({ seed: 3, emit: () => {} });
    const g = { quality: 'auto' as const, autoLevel: 'low' as const, fpsCap: 30 as const };
    const data = snapshot(c, 1000, { audio: { master: 1, music: 0.5, sfx: 0.5, muted: false }, graphics: g });
    const back = parseSave(JSON.parse(JSON.stringify(data)));
    expect(back.settings.graphics).toEqual(g);
    const old = JSON.parse(JSON.stringify(data));
    delete old.settings.graphics;
    expect(parseSave(old).settings.graphics).toEqual(defaultGraphics());
  });
});

describe('sağlayıcı seçim noktası', () => {
  it('Görev 20 öncesi her platformda mock (test modu)', () => {
    for (const p of ['web', 'android'] as const) {
      const r = createProviders(p);
      expect(r.purchases.testMode && r.ads.testMode).toBe(true);
    }
  });
});
