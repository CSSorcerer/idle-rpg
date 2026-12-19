import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Combat } from '../../src/sim/Combat';
import { rollItem } from '../../src/sim/loot';
import { mulberry32 } from '../../src/core/rng';
import { SLOTS, RARITIES, type RarityId } from '../../src/data/items';
import { BOSS_TEXT, ITEM_NAMES, RARITY_NAMES, SLOT_NAMES, STAT_LABELS, UI_RULES, ZONE_TEXT } from '../../src/data/ui';
import { BOSS_ARENA_ZONE, ZONE_TRANSITION, ZONES } from '../../src/data/zones';
import { ITEM_BASES, ITEM_STATS } from '../../src/data/items';
import { connectUi, createCommands, createUiState, findItem, pushToast } from '../../src/ui/state';
import { badgeText, formatDelta, formatNum, formatTimer, sortBag, statValue } from '../../src/ui/format';
import type { Item } from '../../src/sim/items';

function setup(opts: { seed?: number; stage?: number } = {}) {
  const bus = new EventBus<GameEvents>();
  const combat = new Combat({
    seed: opts.seed ?? 3,
    startStage: opts.stage ?? 1,
    emit: (t, p) => bus.emit(t, p as GameEvents[typeof t]),
  });
  let clock = 0;
  const state = createUiState();
  const off = connectUi(bus, state, combat, { now: () => clock });
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) {
      combat.step();
      clock += combat.stepMs;
      bus.emit('sim:tick', { tick: combat.ticks });
    }
  };
  const quality: string[] = [];
  const cmd = createCommands(combat, (q) => quality.push(q), () => (state.autoEquip.value = combat.inventory.autoEquip));
  return { bus, combat, state, off, tick, cmd, quality, setClock: (t: number) => (clock = t) };
}

function makeItem(uid: number, rarity: RarityId, level = 5): Item {
  return rollItem(mulberry32(uid * 7919), uid, level, rarity);
}

describe('UI verisi', () => {
  it('her yuva/nadirlik/taban/stat için ad var', () => {
    for (const s of SLOTS) expect(SLOT_NAMES[s]).toBeTruthy();
    for (const r of RARITIES) expect(RARITY_NAMES[r]).toBeTruthy();
    for (const b of Object.keys(ITEM_BASES)) expect(ITEM_NAMES[b as keyof typeof ITEM_NAMES]).toBeTruthy();
    for (const st of ITEM_STATS) expect(STAT_LABELS[st]).toBeTruthy();
  });
});

describe('format', () => {
  it('formatNum kısaltır', () => {
    expect(formatNum(0)).toBe('0');
    expect(formatNum(9999)).toBe('9999');
    expect(formatNum(12345)).toBe('12.3K');
    expect(formatNum(456789)).toBe('456K');
    expect(formatNum(7_800_000)).toBe('7.8M');
    expect(formatNum(20_000)).toBe('20K');
    expect(formatNum(-5)).toBe('0');
  });
  it('formatDelta / statValue / formatTimer', () => {
    expect(formatDelta(120)).toBe('+120');
    expect(formatDelta(-35)).toBe('−35');
    expect(formatDelta(0.2)).toBe('0');
    expect(statValue('critRate', 0.025)).toBe('+2.5%');
    expect(statValue('atkPct', 0.12)).toBe('+12%');
    expect(statValue('hp', 340)).toBe('+340');
    expect(formatTimer(30000)).toBe('0:30');
    expect(formatTimer(4100)).toBe('0:05');
    expect(formatTimer(-1)).toBe('0:00');
  });
  it('sortBag: nadirlik ↓, seviye ↓; girdiyi değiştirmez', () => {
    const items = [makeItem(1, 'common', 9), makeItem(2, 'epic', 3), makeItem(3, 'rare', 4), makeItem(4, 'epic', 7)];
    const before = items.map((i) => i.uid);
    expect(sortBag(items).map((i) => i.uid)).toEqual([4, 2, 3, 1]);
    expect(items.map((i) => i.uid)).toEqual(before);
  });
});

describe('UI köprüsü (bus → sinyaller)', () => {
  it('ilk senkron sim durumunu yansıtır', () => {
    const { state, combat } = setup({ stage: 4 });
    expect(state.hp.value).toBe(combat.hero.hp);
    expect(state.maxHp.value).toBe(combat.hero.maxHp);
    expect(state.cp.value).toBe(combat.heroPower);
    expect(state.stage.value).toBe(4);
    expect(state.bagCapacity.value).toBe(combat.inventory.capacity);
    expect(state.autoEquip.value).toBe(true);
  });

  it('10 dk boyunca HP/altın/aşama/CP/çanta sim ile aynı kalır', () => {
    const { state, combat, tick } = setup({ seed: 7 });
    let heroHitSeen = false;
    let fights = 0;
    for (let i = 0; i < 6000; i++) {
      const hp = state.hp.value;
      tick(1);
      if (state.hp.value < hp) heroHitSeen = true;
      if (i % 50 === 0 || i === 5999) {
        expect(state.hp.value).toBe(combat.hero.hp);
        expect(state.maxHp.value).toBe(combat.hero.maxHp);
        expect(state.gold.value).toBe(combat.inventory.gold);
        expect(state.bagCount.value).toBe(combat.inventory.count);
        expect(state.cp.value).toBe(combat.heroPower);
        // Aşama sayacı temizlikte artar; HUD yeni aşamayı stage:start ile gösterir → savaş fazında karşılaştır.
        if (combat.phase === 'fight') {
          fights++;
          expect(state.stage.value).toBe(combat.stage);
          expect(state.wave.value).toBe(combat.wave);
          expect(state.boss.value).toBe(combat.isBossStage);
          expect(state.farming.value).toBe(combat.farming);
        }
      }
    }
    expect(heroHitSeen).toBe(true);
    expect(fights).toBeGreaterThan(50);
    expect(combat.stage).toBeGreaterThan(3);
    expect(state.gold.value).toBeGreaterThan(0);
  });

  it('boss aşamasında kalan saniye her tick güncellenir', () => {
    const { state, combat, tick } = setup({ stage: 10 });
    tick(1);
    expect(state.boss.value).toBe(true);
    expect(state.bossSecs.value).toBe(Math.ceil(combat.bossTimerMs / 1000));
    const s0 = state.bossSecs.value;
    tick(25);
    expect(state.bossSecs.value).toBe(Math.ceil(combat.bossTimerMs / 1000));
    expect(state.bossSecs.value).toBeLessThan(s0);
  });

  it('düşme bildirimi: yalnızca rare+, en çok toastMax, süre dolunca silinir', () => {
    const { bus, state, setClock } = setup();
    setClock(1000);
    bus.emit('loot:drop', { source: 1, item: makeItem(100, 'common'), outcome: 'stored' });
    bus.emit('loot:drop', { source: 1, item: makeItem(101, 'uncommon'), outcome: 'stored' });
    expect(state.toasts.value.length).toBe(0);
    bus.emit('loot:drop', { source: 1, item: makeItem(102, 'rare'), outcome: 'equipped' });
    expect(state.toasts.value.length).toBe(1);
    expect(state.toasts.value[0]!.color).toBe('#3f7fe0');
    expect(state.toasts.value[0]!.sub).toBe('kuşanıldı');
    for (let i = 0; i < 5; i++) bus.emit('loot:drop', { source: 1, item: makeItem(110 + i, 'mythic'), outcome: 'stored' });
    expect(state.toasts.value.length).toBe(UI_RULES.toastMax);
    expect(state.toasts.value.at(-1)!.text).toContain(RARITY_NAMES.mythic);
    setClock(1000 + UI_RULES.toastMs + 1);
    bus.emit('sim:tick', { tick: 1 });
    expect(state.toasts.value.length).toBe(0);
  });

  it('süresi farklı bildirimler: öndeki uzun ömürlüyken arkadaki süresi dolan yine silinir', () => {
    const { bus, state, setClock } = setup();
    setClock(1000);
    pushToast(state, { id: 1, text: 'kayıt', sub: '', color: '#fff', until: 1000 + UI_RULES.toastMs * 3 });
    bus.emit('loot:drop', { source: 1, item: makeItem(120, 'epic'), outcome: 'stored' });
    expect(state.toasts.value.length).toBe(2);
    setClock(1000 + UI_RULES.toastMs + 1);
    bus.emit('sim:tick', { tick: 1 });
    expect(state.toasts.value.map((t) => t.id)).toEqual([1]);
  });

  it('bağlantı kesilince sinyaller değişmez', () => {
    const { state, off, tick } = setup();
    off();
    const v = state.invVersion.value;
    tick(600);
    expect(state.invVersion.value).toBe(v);
    expect(state.wave.value).toBe(0);
  });
});

describe('alt menü rozeti', () => {
  it('badgeText: 1…99 aynen, üstü 99+ (rozet taşmaz)', () => {
    expect(badgeText(1)).toBe('1');
    expect(badgeText(30)).toBe('30');
    expect(badgeText(UI_RULES.badgeMax)).toBe(String(UI_RULES.badgeMax));
    expect(badgeText(UI_RULES.badgeMax + 1)).toBe(`${UI_RULES.badgeMax}+`);
    expect(badgeText(5000)).toBe(`${UI_RULES.badgeMax}+`);
    expect(badgeText(2.7)).toBe('2');
  });
});

describe('UI komutları', () => {
  it('kuşan / çıkar / sat / parçala envantere gider, sinyaller olayla güncellenir', () => {
    const { combat, state, cmd } = setup();
    const inv = combat.inventory;
    const a = makeItem(500, 'epic', 6);
    const b = makeItem(501, 'rare', 6);
    const c = makeItem(502, 'common', 6);
    inv.add(a);
    inv.add(b);
    inv.add(c);
    expect(state.bagCount.value).toBe(3);

    const cp0 = state.cp.value;
    expect(cmd.equip(a.uid)).toBe(true);
    expect(inv.equipped[a.slot]).toBe(a);
    expect(state.bagCount.value).toBe(2);
    expect(state.cp.value).toBe(combat.heroPower);
    expect(state.cp.value).toBeGreaterThan(cp0);
    expect(findItem(combat, a.uid)).toEqual({ item: a, equipped: true });

    const g0 = state.gold.value;
    expect(cmd.sell(b.uid)).toBeGreaterThan(0);
    expect(state.gold.value).toBeGreaterThan(g0);
    const sv = cmd.salvage(c.uid);
    expect(sv && sv.stones).toBeGreaterThan(0);
    expect(state.stones.value).toBe(inv.stones);
    expect(state.bagCount.value).toBe(0);

    expect(cmd.unequip(a.slot)).toBe(true);
    expect(inv.equipped[a.slot]).toBeNull();
    expect(state.cp.value).toBe(cp0);
    expect(state.bagCount.value).toBe(1);
  });

  it('seçili eşya satılınca seçim kalkar', () => {
    const { combat, state, cmd } = setup();
    const a = makeItem(600, 'rare');
    combat.inventory.add(a);
    state.selected.value = a.uid;
    cmd.sell(a.uid);
    expect(state.selected.value).toBeNull();
  });

  it('otomatik kuşanma, boss meydan okuma, kalite', () => {
    const { combat, state, cmd, quality } = setup();
    cmd.setAutoEquip(false);
    expect(combat.inventory.autoEquip).toBe(false);
    expect(state.autoEquip.value).toBe(false);
    combat.farming = true;
    cmd.challengeBoss();
    expect(combat.farming).toBe(false);
    cmd.setQuality('high');
    expect(quality).toEqual(['high']);
  });

  it('geliştir: altın azalır, CP sinyali artar; XP/seviye sinyalleri sim ile aynı (Görev 9)', () => {
    const { combat, state, cmd, tick } = setup();
    const a = makeItem(700, 'rare', 4);
    combat.inventory.add(a);
    cmd.equip(a.uid);
    expect(cmd.upgrade(a.uid)).toBe('gold');
    combat.inventory.addGold(5000);
    const g0 = state.gold.value, cp0 = state.cp.value;
    expect(cmd.upgrade(a.uid)).toBe('ok');
    expect(a.plus).toBe(1);
    expect(state.gold.value).toBeLessThan(g0);
    expect(state.cp.value).toBe(combat.heroPower);
    expect(state.cp.value).toBeGreaterThan(cp0);
    tick(6000);
    expect(combat.hero.level).toBeGreaterThan(1);
    expect([state.level.value, state.xp.value, state.xpNext.value]).toEqual([combat.hero.level, combat.heroXp, combat.heroXpNext]);
    expect(state.maxHp.value).toBe(combat.hero.maxHp);
    expect(state.cp.value).toBe(combat.heroPower);
  });
});

describe('yetenek komutları (Görev 10)', () => {
  it('learnSkill/resetSkills: puan + CP sinyalleri, bekleme oranları tick ile güncellenir', () => {
    const { combat, state, cmd, tick } = setup();
    expect(state.skillPoints.value).toBe(combat.skillPoints);
    const v0 = state.skillVersion.value;
    const cp0 = state.cp.value;
    expect(cmd.learnSkill('cleave')).toBe('ok');
    expect(state.skillPoints.value).toBe(combat.skillPoints);
    expect(state.skillVersion.value).toBeGreaterThan(v0);
    expect(state.cp.value).toBe(combat.heroPower);
    expect(state.cp.value).toBeGreaterThan(cp0);
    expect(cmd.learnSkill('cleave')).toBe('max');
    expect(cmd.learnSkill('bladeMastery')).toBe('level');
    tick(3);
    expect(combat.counters.skillCasts).toBe(1);
    expect(state.cooldowns.cleave.value).toBeGreaterThan(0.9);
    expect(state.cooldowns.shadowStrike.value).toBe(0);
    tick(30);
    expect(state.cooldowns.cleave.value).toBeLessThan(0.95);
    expect(cmd.resetSkills()).toBe(true);
    expect(state.skillPoints.value).toBe(combat.skillPoints);
    expect(state.cooldowns.cleave.value).toBe(0);
    expect(state.cp.value).toBe(combat.heroPower);
  });

  it('seviye atlayınca puan sinyali artar', () => {
    const { combat, state } = setup();
    const p0 = state.skillPoints.value;
    combat.gainXp(combat.heroXpNext);
    expect(state.skillPoints.value).toBe(p0 + 1);
  });
});

describe('UI bölge (Görev 11)', () => {
  it('HUD bölge adı ilk senkronda; zone:enter → kart (süre dolunca kapanır)', () => {
    const { state, tick, combat } = setup({ stage: 11 });
    expect(state.zone.value).toBe('Karanlık Orman');
    expect(state.zoneCard.value).toBeNull();
    tick(1);
    const card = state.zoneCard.value!;
    expect(card.name).toBe('Karanlık Orman');
    expect(card.sub).toBe(ZONE_TEXT.range(11, 20));
    expect(card.boss).toBe(ZONE_TEXT.boss(ZONES[1]!.boss.name));
    tick(ZONE_TRANSITION.cardMs / combat.stepMs + 1);
    expect(state.zoneCard.value).toBeNull();
  });

  it('bölge geçişinde ad güncellenir, aynı bölgede kart tekrar açılmaz', () => {
    const { state, tick, combat, bus } = setup({ stage: 10 });
    let cards = 0;
    bus.on('zone:enter', () => cards++);
    expect(state.zone.value).toBe('Kül Köyü');
    combat.setHeroLevel(150);
    tick(1);
    expect(cards).toBe(1);
    for (let i = 0; i < 3000 && combat.stage < 12; i++) tick(10);
    expect(combat.stage).toBeGreaterThanOrEqual(12);
    expect(cards).toBe(2);
    expect(state.zone.value).toBe('Karanlık Orman');
    expect(state.zoneCard.value?.name ?? 'Karanlık Orman').toBe('Karanlık Orman');
    expect(ZONE_TEXT.current('Kül Köyü', 3)).toContain('Kül Köyü');
  });
});

describe('UI boss (Görev 13)', () => {
  it('boss HP barı + faz: spawn → tam HP / Faz 1/3, vuruşlar oranı düşürür, boss:phase → faz sinyali; Boss Arenası kartı', () => {
    const { state, tick, combat } = setup({ stage: 40 });
    combat.setHeroLevel(5000); // Görev 21 dengesi: ekipmansız kahramanın Kül Tacı'nda 2. faza inmesi için
    tick(1);
    expect(state.boss.value).toBe(true);
    expect(state.zone.value).toBe('Boss Arenası');
    expect(state.zoneCard.value!.sub).toBe(ZONE_TEXT.special(40));
    expect(state.zoneCard.value!.boss).toBe(ZONE_TEXT.boss('Kül Tacı'));
    expect(state.bossHp.value).toBe(1);
    expect(state.bossPhase.value).toBe(1);
    expect(state.bossPhases.value).toBe(3);
    expect(state.bossMarks.value).toEqual(BOSS_ARENA_ZONE.boss.phases.map((p) => p.at));
    let k = 0;
    while (combat.enemies[0]!.phase < 2 && k++ < 3000) tick(1);
    const b = combat.enemies[0]!;
    expect(state.bossPhase.value).toBe(b.phase + 1);
    expect(state.bossHp.value).toBeCloseTo(b.hp / b.maxHp, 5);
    expect(BOSS_TEXT.phase(2, 3)).toBe('Faz 2/3');
  });
});


describe('ekonomi köprüsü (Görev 17)', () => {
  it('giriş ödülü alınınca elmas/rozet sinyalleri + bildirim; komut ekonomiye gider', async () => {
    const { Economy } = await import('../../src/sim/economy');
    const { connectEconomyUi } = await import('../../src/ui/state');
    const { LOGIN_REWARDS } = await import('../../src/data/economy');
    const { ECONOMY_TEXT } = await import('../../src/data/ui');
    const { bus, combat, state, setClock } = setup();
    setClock(0);
    const econ = new Economy(undefined, (t, p) => bus.emit(t, p as never));
    const now = () => 1_700_000_000_000;
    connectEconomyUi(bus, state, { econ, now, goldUnit: () => 10 }, { now: () => 0 });
    expect(state.pendingRewards.value).toBe(1);
    const cmd = createCommands(combat, () => {}, undefined, undefined, {
      claimLogin: () => econ.claimLogin(now(), 10, combat.inventory),
      claimQuest: (id) => econ.claimQuest(id, now(), 10, combat.inventory),
    });
    const gold0 = combat.inventory.gold;
    expect(cmd.claimLogin().ok).toBe(true);
    expect(combat.inventory.gold).toBe(gold0 + (LOGIN_REWARDS[0]!.goldKills ?? 0) * 10);
    expect(state.pendingRewards.value).toBe(0);
    expect(state.toasts.value.at(-1)!.text).toBe(ECONOMY_TEXT.loginToast);
    econ.addDiamonds(12);
    expect(state.diamonds.value).toBe(econ.diamonds);
    expect(econ.diamonds).toBe(12 + (LOGIN_REWARDS[0]!.diamonds ?? 0));
    expect(cmd.claimQuest('slayer').ok).toBe(false);
  });
});
