/**
 * Başsız denge simülasyonu (Görev 21, ROADMAP #21). Yalnız sim katmanı (Three.js yok), deterministik (seed).
 * Gerçek oyun akışı: aktif oyun = `Combat.fastForward`, dönüşte çevrimdışı ödül = `estimateOffline` + `applyOffline`
 * (main.ts ile aynı), günlük giriş/görev/üyelik/reklam = `Economy`/`Shop`. Oyuncu kararları basit kurallar (profiles.ts).
 */
import { ACTIVE_SKILL_IDS, ACTIVE_SKILLS } from '../../src/data/skills';
import { QUEST_IDS } from '../../src/data/economy';
import { BOSS_RULES } from '../../src/data/combat';
import { ECONOMY_RULES } from '../../src/data/economy';
import { Combat } from '../../src/sim/Combat';
import { Economy, trackEconomy } from '../../src/sim/economy';
import type { SimEvents } from '../../src/sim/events';
import { Inventory } from '../../src/sim/inventory';
import type { Item } from '../../src/sim/items';
import { killGold } from '../../src/sim/loot';
import { applyOffline, estimateOffline, offlineElapsedMs } from '../../src/sim/offline';
import { itemUpgradeCost } from '../../src/sim/progression';
import { Shop, type ShopDeps } from '../../src/sim/shop';
import { zoneForStage } from '../../src/sim/zones';
import { BALANCE_SIM, type BalanceProfile } from './profiles';

const HOUR = 3600 * 1000;
const MIN = 60 * 1000;
/** Simülasyon başlangıcı: yerel gün 0'ın gece yarısı (2026-01-01, UTC+3). */
export const SIM_EPOCH = Date.UTC(2026, 0, 1) - ECONOMY_RULES.dayOffsetMs;

export interface HourRow {
  hour: number;
  stage: number;
  maxStage: number;
  zone: string;
  level: number;
  cp: number;
  gold: number;
  /** Toplam kazanılan altın (öldürme + çevrimdışı + satış/parçalama + ödüller). */
  goldEarned: number;
  goldSpent: number;
  diamonds: number;
  diamondsEarned: number;
  stones: number;
  /** Kuşanılmış eşyaların ortalama geliştirme seviyesi (+). */
  avgPlus: number;
  /** Kuşanılmış eşyaların ortalama seviyesi. */
  gearLevel: number;
  items: number;
  /** Toplam aktif dakika. */
  activeMin: number;
  deaths: number;
  bossFails: number;
}

export interface Wall {
  stage: number;
  /** Duvarın başladığı saat (gerçek zaman). */
  startHour: number;
  /** Aynı en yüksek aşamada geçen aktif dakika. */
  activeMin: number;
  /** Aşıldı mı (simülasyon sonunda hâlâ duruyorsa false). */
  broken: boolean;
}

export interface BalanceResult {
  profile: string;
  seed: number;
  rows: HourRow[];
  walls: Wall[];
  /** İlk ulaşma saatleri (yoksa null): bölge 2 (aşama 11), zindan (21), ilk boss zaferleri. */
  /** Aynı eşikler aktif oyun dakikasıyla. */
  firstsMin: { zone2: number | null; dungeon: number | null };
  firsts: { zone2: number | null; dungeon: number | null; boss10: number | null; boss20: number | null; boss30: number | null; arena40: number | null };
  /** Saatlik oranlar: aktif ve çevrimdışı (kredilenen süre). */
  rates: { activeGoldH: number; offlineGoldH: number; activeXpH: number; offlineXpH: number; goldShare: number; xpShare: number };
  /** Elmas: kazanılan / harcanan, kaynaklara göre. */
  /** Aktif oyundaki öldürme sayısı. */
  kills: number;
  diamonds: { earned: number; spent: number; chests: number; bySource: Record<string, number> };
  final: HourRow;
}

type Listener = (p: unknown) => void;

/** Tek profil, tek seed: `hours` saatlik oyun süresini simüle et. */
export function simulateProfile(profile: BalanceProfile, seed: number, hours: number = BALANCE_SIM.hours): BalanceResult {
  const listeners = new Map<string, Listener[]>();
  const emit = (type: string, payload: unknown): void => {
    const ls = listeners.get(type);
    if (ls) for (const l of ls) l(payload);
  };
  const on = <K extends keyof SimEvents>(type: K, fn: (p: SimEvents[K]) => void): (() => void) => {
    const ls = listeners.get(type) ?? [];
    ls.push(fn as Listener);
    listeners.set(type, ls);
    return () => {};
  };

  const inventory = new Inventory();
  const combat = new Combat({ seed, inventory, emit: emit as never });
  const econ = new Economy(undefined, emit as never);
  const shop = new Shop(undefined, emit as never);
  let now = SIM_EPOCH;
  trackEconomy(on, econ, () => now);

  // Altın akışı: artışlar kazanç, azalışlar harcama (geliştirme).
  let goldEarned = 0;
  let goldSpent = 0;
  let lastGold = 0;
  const syncGold = (): void => {
    const g = inventory.gold;
    if (g > lastGold) goldEarned += g - lastGold;
    else goldSpent += lastGold - g;
    lastGold = g;
  };
  let diamondsEarned = 0;
  let diamondsSpent = 0;
  let chests = 0;
  const bySource: Record<string, number> = {};
  on('reward:claim', (p) => {
    if (p.diamonds > 0) {
      const k = `${p.source}:${p.source === 'quest' || p.source === 'login' ? p.source : p.id}`;
      bySource[k] = (bySource[k] ?? 0) + p.diamonds;
    }
  });
  on('economy:changed', () => {});
  let lastDiamonds = 0;
  const syncDiamonds = (): void => {
    const d = econ.diamonds;
    if (d > lastDiamonds) diamondsEarned += d - lastDiamonds;
    else diamondsSpent += lastDiamonds - d;
    lastDiamonds = d;
  };

  const deps = (): ShopDeps => ({ econ, inventory, loot: combat.loot, stage: combat.stage, goldUnit: killGold(combat.stage, false) });
  const wallet = { addGold: (n: number) => inventory.addGold(n), addStones: (n: number) => inventory.addStones(n) };

  // İlerleme takibi.
  let maxStage = combat.stage;
  let activeMs = 0;
  let wallStartActive = 0;
  let wallStartHour = 0;
  const walls: Wall[] = [];
  const firsts: BalanceResult['firsts'] = { zone2: null, dungeon: null, boss10: null, boss20: null, boss30: null, arena40: null };
  // Saat 0 = kurulum (ilk oturumun başı).
  const install = SIM_EPOCH + Math.round(profile.sessions[0]![0] * HOUR);
  const hourOf = (t: number): number => Math.round(((t - install) / HOUR) * 100) / 100;
  const firstsMin: BalanceResult['firstsMin'] = { zone2: null, dungeon: null };
  on('stage:clear', (p) => {
    if (!p.boss) return;
    const h = hourOf(now);
    if (p.stage === 10 && firsts.boss10 === null) firsts.boss10 = h;
    if (p.stage === 20 && firsts.boss20 === null) firsts.boss20 = h;
    if (p.stage === 30 && firsts.boss30 === null) firsts.boss30 = h;
    if (p.stage === 40 && firsts.arena40 === null) firsts.arena40 = h;
  });
  const trackStage = (): void => {
    if (combat.stage <= maxStage) return;
    const stuck = (activeMs - wallStartActive) / MIN;
    if (stuck > BALANCE_SIM.wallMin) walls.push({ stage: maxStage, startHour: wallStartHour, activeMin: Math.round(stuck), broken: true });
    maxStage = combat.stage;
    wallStartActive = activeMs;
    wallStartHour = hourOf(now);
    const h = hourOf(now);
    const m = Math.round(activeMs / MIN);
    if (maxStage >= 11 && firsts.zone2 === null) {
      firsts.zone2 = h;
      firstsMin.zone2 = m;
    }
    if (maxStage >= 21 && firsts.dungeon === null) {
      firsts.dungeon = h;
      firstsMin.dungeon = m;
    }
  };

  // Oyuncu kararları.
  let failCp = 0;
  let failActive = 0;
  on('stage:fail', (p) => {
    if (p.stage % BOSS_RULES.every === 0) {
      failCp = combat.heroPower;
      failActive = activeMs;
    }
  });
  const learnSkills = (): void => {
    for (;;) {
      let learned = false;
      for (const id of ACTIVE_SKILL_IDS) {
        if (!combat.skills.rank(id) && combat.hero.level >= ACTIVE_SKILLS[id].unlockLevel && combat.learnSkill(id) === 'ok') learned = true;
      }
      for (const id of BALANCE_SIM.passiveOrder) if (combat.learnSkill(id) === 'ok') learned = true;
      if (!learned || combat.skillPoints <= 0) return;
    }
  };
  const upgradeGear = (): void => {
    for (;;) {
      let best: { uid: number; gold: number } | null = null;
      for (const it of inventory.equippedList()) {
        if (!it || inventory.canUpgrade(it.uid) !== 'ok') continue;
        const c = itemUpgradeCost(it)!;
        if (!best || c.gold < best.gold) best = { uid: it.uid, gold: c.gold };
      }
      if (!best || inventory.upgrade(best.uid) !== 'ok') return;
    }
  };
  const manage = (): void => {
    syncGold();
    learnSkills();
    for (const it of inventory.items.slice()) inventory.salvage(it.uid);
    syncGold();
    upgradeGear();
    syncGold();
    for (const id of QUEST_IDS) econ.claimQuest(id, now, killGold(combat.stage, false), wallet);
    syncGold();
    syncDiamonds();
    if (profile.shop) {
      while (shop.canBuy('chest', econ, now) === 'ok') {
        if (!shop.buy('chest', now, deps()).ok) break;
        chests++;
      }
    }
    syncDiamonds();
    syncGold();
    if (combat.farming && (combat.heroPower >= failCp * BALANCE_SIM.bossRetryCpGain || activeMs - failActive >= BALANCE_SIM.bossRetryMin * MIN)) {
      combat.challengeBoss();
      failActive = activeMs;
      failCp = combat.heroPower;
    }
  };

  const avgOf = (f: (it: Item) => number): number => {
    let n = 0, sum = 0;
    for (const it of inventory.equippedList()) if (it) (n++, (sum += f(it)));
    return n ? Math.round((sum / n) * 10) / 10 : 0;
  };
  // Saatlik satırlar.
  const rows: HourRow[] = [];
  const snapshot = (hour: number): HourRow => ({
    hour,
    stage: combat.stage,
    maxStage,
    zone: zoneForStage(combat.stage).name,
    level: combat.hero.level,
    cp: combat.heroPower,
    gold: inventory.gold,
    goldEarned: Math.round(goldEarned),
    goldSpent: Math.round(goldSpent),
    diamonds: econ.diamonds,
    diamondsEarned,
    stones: inventory.stones,
    avgPlus: avgOf((it) => it.plus ?? 0),
    gearLevel: avgOf((it) => it.level),
    items: combat.counters.items,
    activeMin: Math.round(activeMs / MIN),
    deaths: combat.counters.heroDeaths,
    bossFails: combat.counters.bossFails,
  });
  let nextRow = 0;
  const rowsUntil = (t: number): void => {
    while (nextRow <= hours && install + nextRow * HOUR <= t) rows.push(snapshot(nextRow++));
  };

  // Çevrimdışı oranları.
  let offlineMs = 0, offlineGold = 0, offlineXp = 0;
  let lastEnd: number | null = null;
  const end = install + hours * HOUR;
  const ticksPerCheck = Math.round((BALANCE_SIM.checkMin * MIN) / combat.stepMs);
  const startDay = (): void => {
    econ.claimLogin(now, killGold(combat.stage, false), wallet);
    if (profile.member) shop.claimMemberDaily(now, econ);
    for (let i = 0; i < profile.adsPerDay; i++) shop.useAd('diamonds', now, econ);
  };

  for (let day = 0; ; day++) {
    let done = false;
    for (const [startH, mins] of profile.sessions) {
      const start = SIM_EPOCH + day * 24 * HOUR + Math.round(startH * HOUR);
      if (start >= end) {
        done = true;
        break;
      }
      rowsUntil(start);
      now = start;
      // Dönüş: çevrimdışı ödül (main.ts grantOffline ile aynı yol).
      if (lastEnd !== null) {
        const cap = shop.offlineCapMs(lastEnd);
        const ms = offlineElapsedMs(lastEnd, now, cap);
        const est = estimateOffline({ hero: combat.hero.stats, heroLevel: combat.hero.level, stage: combat.stage, seed: combat.seed, actives: combat.actives }, ms, cap);
        if (est.kills > 0) {
          const xpBefore = combat.counters.xp;
          applyOffline(est, inventory, combat.loot, combat);
          econ.recordOffline(est.kills, now);
          offlineMs += est.elapsedMs;
          offlineGold += est.gold;
          offlineXp += combat.counters.xp - xpBefore;
        }
      } else {
        if (profile.member) shop.grantMembership(now, econ);
        if (profile.starter) shop.grantStarter(deps());
      }
      startDay();
      syncDiamonds();
      if (combat.farming) {
        combat.challengeBoss();
        failActive = activeMs;
        failCp = combat.heroPower;
      }
      manage();
      const sessionEnd = Math.min(end, start + mins * MIN);
      while (now < sessionEnd) {
        const step = Math.min(ticksPerCheck, Math.round((sessionEnd - now) / combat.stepMs));
        if (step <= 0) break;
        combat.fastForward(step);
        now += step * combat.stepMs;
        activeMs += step * combat.stepMs;
        trackStage();
        manage();
        trackStage();
        rowsUntil(now);
      }
      lastEnd = sessionEnd;
      if (sessionEnd >= end) {
        done = true;
        break;
      }
    }
    if (done) break;
  }
  now = end;
  rowsUntil(end);
  const stuck = (activeMs - wallStartActive) / MIN;
  if (stuck > BALANCE_SIM.wallMin) walls.push({ stage: maxStage, startHour: wallStartHour, activeMin: Math.round(stuck), broken: false });

  const activeH = activeMs / HOUR;
  const offlineH = offlineMs / HOUR;
  const activeGoldH = activeH > 0 ? combat.counters.gold / activeH : 0;
  const offlineGoldH = offlineH > 0 ? offlineGold / offlineH : 0;
  const activeXpH = activeH > 0 ? (combat.counters.xp - offlineXp) / activeH : 0;
  const offlineXpH = offlineH > 0 ? offlineXp / offlineH : 0;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    profile: profile.id,
    seed,
    rows,
    walls,
    firsts,
    firstsMin,
    kills: combat.counters.kills,
    rates: {
      activeGoldH: Math.round(activeGoldH),
      offlineGoldH: Math.round(offlineGoldH),
      activeXpH: Math.round(activeXpH),
      offlineXpH: Math.round(offlineXpH),
      goldShare: activeGoldH > 0 ? r2(offlineGoldH / activeGoldH) : 0,
      xpShare: activeXpH > 0 ? r2(offlineXpH / activeXpH) : 0,
    },
    diamonds: { earned: diamondsEarned, spent: diamondsSpent, chests, bySource },
    final: rows[rows.length - 1]!,
  };
}
