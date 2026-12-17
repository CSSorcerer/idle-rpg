/**
 * Denge simülasyonu (Görev 21): deterministiklik + kaba hedef aralıkları ("ilk 3 gün").
 * Hedefler (SESSION_QUEUE / PROJECT_STATE): bölge 2 ~ilk 1 sa, zindan ~1. gün, gün 3'te ilerleme yavaşlar ama durmaz,
 * çevrimdışı ödül aktif oyunun ~%40–60'ı, elmas akışı mağaza fiyatlarıyla dengeli, XP kaçağı yok.
 */
import { describe, expect, it } from 'vitest';
import { SHOP_RULES } from '../../src/data/shop';
import { Combat } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import { applyOffline, estimateOffline } from '../../src/sim/offline';
import { PROFILE_ACTIVE, PROFILE_IDLE, PROFILE_MEMBER } from '../../tools/balance/profiles';
import { toCsv, toMarkdown } from '../../tools/balance/report';
import { simulateProfile, type BalanceResult } from '../../tools/balance/sim';

const SEEDS = [1, 2, 3];
const at = (r: BalanceResult, h: number) => r.rows.find((x) => x.hour === h)!;
const active = SEEDS.map((s) => simulateProfile(PROFILE_ACTIVE, s));
const idle = SEEDS.map((s) => simulateProfile(PROFILE_IDLE, s));
const member = SEEDS.map((s) => simulateProfile(PROFILE_MEMBER, s));

describe('denge simülasyonu — araç', () => {
  it('deterministik: aynı seed → aynı sonuç; farklı seed → farklı', () => {
    const a = simulateProfile(PROFILE_ACTIVE, 7, 30);
    const b = simulateProfile(PROFILE_ACTIVE, 7, 30);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const c = simulateProfile(PROFILE_ACTIVE, 8, 30);
    expect(JSON.stringify(c.rows)).not.toBe(JSON.stringify(a.rows));
  });

  it('saatlik satırlar 0…72, birikimli sayaçlar azalmaz; rapor md + CSV', () => {
    const r = active[0]!;
    expect(r.rows.map((x) => x.hour)).toEqual(Array.from({ length: 73 }, (_, i) => i));
    for (let i = 1; i < r.rows.length; i++) {
      const p = r.rows[i - 1]!, x = r.rows[i]!;
      expect(x.maxStage).toBeGreaterThanOrEqual(p.maxStage);
      expect(x.level).toBeGreaterThanOrEqual(p.level);
      expect(x.goldEarned).toBeGreaterThanOrEqual(p.goldEarned);
      expect(x.activeMin).toBeGreaterThanOrEqual(p.activeMin);
    }
    expect(r.final.activeMin).toBe(3 * 120);
    expect(toCsv([r]).split('\n').length).toBe(73 + 2);
    expect(toMarkdown([r])).toContain('| active |');
  });
});

describe('denge hedefleri — ilk 3 gün (seed 1–3)', () => {
  it('Sv 1 ekipmansız kahraman ilk aşamaları ölmeden geçer (erken rampa)', () => {
    const c = new Combat({ seed: 7, loot: false, xp: false, inventory: new Inventory({ autoEquip: false }) });
    c.fastForward(5 * 60 * 10);
    expect(c.stage).toBeGreaterThanOrEqual(4);
    expect(c.counters.heroDeaths).toBe(0);
  });

  it('aktif: bölge 2 ilk saatte, zindan 1. gün içinde (≤ 26 sa)', () => {
    for (const r of active) {
      expect(r.firstsMin.zone2!).toBeGreaterThanOrEqual(5);
      expect(r.firstsMin.zone2!).toBeLessThanOrEqual(60);
      expect(r.firsts.zone2!).toBeLessThanOrEqual(1);
      expect(r.firsts.dungeon!).toBeGreaterThanOrEqual(3);
      expect(r.firsts.dungeon!).toBeLessThanOrEqual(26);
    }
  });

  it('aktif: gün 3’te ilerleme yavaşlar ama durmaz; seviye kaçağı yok', () => {
    for (const r of active) {
      const s24 = at(r, 24).maxStage, s48 = at(r, 48).maxStage, s72 = at(r, 72).maxStage;
      expect(s24).toBeGreaterThanOrEqual(18);
      expect(s24).toBeLessThanOrEqual(30);
      expect(s48).toBeGreaterThan(s24);
      expect(s72).toBeGreaterThan(s48);
      expect(s72 - s48).toBeLessThan(s24);
      expect(s72).toBeLessThan(40); // Kül Tacı (40) ilk 3 günde ücretsiz oyuncuya duvar
      expect(at(r, 72).level).toBeGreaterThanOrEqual(15);
      expect(at(r, 72).level).toBeLessThanOrEqual(45);
    }
  });

  it('çevrimdışı ağırlıklı oyuncu da ilerler (aktiften yavaş)', () => {
    for (let i = 0; i < SEEDS.length; i++) {
      expect(at(idle[i]!, 72).maxStage).toBeGreaterThanOrEqual(25);
      expect(at(idle[i]!, 24).maxStage).toBeLessThanOrEqual(at(active[i]!, 24).maxStage);
    }
  });

  it('çevrimdışı saatlik ödül aktif oyunun ~%35–65’i (altın + XP, tüm profiller)', () => {
    for (const r of [...active, ...idle, ...member]) {
      for (const share of [r.rates.goldShare, r.rates.xpShare]) {
        expect(share).toBeGreaterThanOrEqual(0.35);
        expect(share).toBeLessThanOrEqual(0.65);
      }
    }
  });

  it('elmas: ücretsiz 3 günde en az bir sandık, ama birkaçtan fazla değil; üyelik belirgin fazla', () => {
    for (let i = 0; i < SEEDS.length; i++) {
      const f = active[i]!.diamonds.earned;
      expect(f).toBeGreaterThanOrEqual(SHOP_RULES.chest.price);
      expect(f).toBeLessThanOrEqual(SHOP_RULES.chest.price * 4);
      expect(member[i]!.diamonds.earned).toBeGreaterThan(f * 3);
    }
  });

  it('çevrimdışı XP cömert değil: Sv 1, 3 sa → en çok +6 seviye (eskiden +12)', () => {
    const c = new Combat({ seed: 7, startStage: 2 });
    const est = estimateOffline({ hero: c.hero.stats, heroLevel: 1, stage: 2, seed: 7 }, 3 * 3600_000);
    const r = applyOffline(est, c.inventory, c.loot, c);
    expect(r.levels).toBeGreaterThan(0);
    expect(r.levels).toBeLessThanOrEqual(6);
  });
});
