/**
 * Görev 22: onboarding ipuçları (saf durum makinesi + sim olayı eşlemesi + UI köprüsü), seviye atlama bildirimi,
 * İlerle/otomatik ilerleme komutları.
 */
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { ONBOARDING_TEXT, TIP_IDS, TIPS, UI_RULES } from '../../src/data/ui';
import { Combat } from '../../src/sim/Combat';
import { Inventory } from '../../src/sim/inventory';
import { Onboarding, connectOnboarding, isTipId } from '../../src/ui/onboarding';
import { connectOnboardingUi, connectUi, createCommands, createUiState } from '../../src/ui/state';

describe('onboarding — durum makinesi', () => {
  it('her ipucunun metni var; kimlik denetimi', () => {
    for (const id of TIP_IDS) {
      expect(TIPS[id].title.length).toBeGreaterThan(0);
      expect(TIPS[id].text.length).toBeGreaterThan(10);
    }
    expect(isTipId('loot')).toBe(true);
    expect(isTipId('yok')).toBe(false);
  });

  it('tetik → göster; aynı ipucu ikinci kez gösterilmez; kapatınca görüldü', () => {
    const ob = new Onboarding();
    let changes = 0;
    ob.onChange = () => changes++;
    expect(ob.trigger('autoBattle')).toBe(true);
    expect(ob.current).toBe('autoBattle');
    expect(ob.trigger('autoBattle')).toBe(false);
    ob.dismiss();
    expect(ob.current).toBeNull();
    expect(ob.has('autoBattle')).toBe(true);
    expect(ob.trigger('autoBattle')).toBe(false);
    expect(ob.toJSON()).toEqual(['autoBattle']);
    expect(changes).toBe(2);
  });

  it('aynı anda tetiklenenler TIP_IDS sırasıyla kuyruğa girer', () => {
    const ob = new Onboarding();
    ob.trigger('offline');
    ob.trigger('skill');
    ob.trigger('loot');
    expect(ob.current).toBe('offline'); // ilk gelen hemen gösterilir
    expect(ob.pending).toBe(2);
    ob.dismiss();
    expect(ob.current).toBe('loot');
    ob.dismiss();
    expect(ob.current).toBe('skill');
    ob.dismiss();
    expect(ob.current).toBeNull();
    expect(ob.toJSON()).toEqual(['loot', 'skill', 'offline']);
  });

  it('skipAll: şimdiki + kuyruk + gelecektekiler kapanır; reset yeniden açar', () => {
    const ob = new Onboarding();
    ob.trigger('autoBattle');
    ob.trigger('loot');
    ob.skipAll();
    expect(ob.current).toBeNull();
    expect(ob.pending).toBe(0);
    for (const id of TIP_IDS) expect(ob.trigger(id)).toBe(false);
    expect(ob.toJSON()).toEqual([...TIP_IDS]);
    ob.reset();
    expect(ob.toJSON()).toEqual([]);
    expect(ob.trigger('boss')).toBe(true);
  });

  it('kayıttan görülenler: bilinmeyen kimlikler yok sayılır', () => {
    const ob = new Onboarding(['loot', 'eski-ipucu', 'skill']);
    expect(ob.toJSON()).toEqual(['loot', 'skill']);
    expect(ob.trigger('loot')).toBe(false);
    expect(ob.trigger('autoBattle')).toBe(true);
  });
});

function game(opts: { stage?: number; level?: number; weak?: boolean } = {}) {
  const bus = new EventBus<GameEvents>();
  const combat = new Combat({
    seed: 3,
    startStage: opts.stage ?? 1,
    heroLevel: opts.level ?? 1,
    inventory: opts.weak ? new Inventory({ autoEquip: false }) : undefined,
    loot: !opts.weak,
    emit: (t, p) => bus.emit(t, p as GameEvents[typeof t]),
  });
  const ob = new Onboarding();
  const shown: string[] = [];
  ob.onChange = () => {
    if (ob.current && shown.at(-1) !== ob.current) shown.push(ob.current);
  };
  connectOnboarding(bus, ob);
  return { bus, combat, ob, shown };
}

describe('onboarding — sim olayları', () => {
  it('ilk açılış: otomatik savaş → ganimet → geliştirme → yetenek (gerçek Combat)', () => {
    const { combat, ob, shown } = game();
    combat.step();
    expect(ob.current).toBe('autoBattle');
    // Oyuncu kapatmadan ilerler: diğerleri kuyrukta bekler, hiçbiri kaybolmaz.
    combat.fastForward(15 * 60 * 10);
    expect(combat.stage).toBeGreaterThan(3);
    expect(ob.current).toBe('autoBattle');
    while (ob.current) ob.dismiss();
    expect(shown.slice(0, 4)).toEqual(['autoBattle', 'loot', 'upgrade', 'skill']);
  });

  it('boss başarısızlığı → boss ipucu; art arda ölümle geri çekilme → geri çekilme ipucu', () => {
    const b = game({ stage: 10, level: 1, weak: true });
    b.combat.fastForward(60 * 10);
    while (b.ob.current) b.ob.dismiss();
    expect(b.shown).toContain('boss');
    expect(b.shown).not.toContain('retreat');
    const r = game({ stage: 8, level: 1, weak: true });
    while (r.combat.counters.retreats === 0) r.combat.step();
    while (r.ob.current) r.ob.dismiss();
    expect(r.shown).toContain('retreat');
    expect(r.shown).not.toContain('boss');
  });
});

describe('onboarding — UI köprüsü', () => {
  it('state.tip ipucunu izler; komutlar makineyi sürer ve kaydı tetikler', () => {
    const state = createUiState();
    const ob = new Onboarding();
    let saves = 0;
    const tipCmd = connectOnboardingUi(state, ob, () => saves++);
    const combat = new Combat({ seed: 3 });
    let auto = combat.autoAdvance;
    const cmd = createCommands(combat, () => {}, undefined, undefined, null, undefined, {
      ...tipCmd,
      setAutoAdvance: (on) => {
        combat.autoAdvance = auto = on;
        state.autoAdvance.value = on;
      },
    });
    expect(state.tip.value).toBeNull();
    ob.trigger('loot');
    ob.trigger('skill');
    expect(state.tip.value).toBe('loot');
    cmd.dismissTip();
    expect(state.tip.value).toBe('skill');
    cmd.skipTips();
    expect(state.tip.value).toBeNull();
    expect(saves).toBe(2);
    cmd.resetTips();
    expect(ob.toJSON()).toEqual([]);
    cmd.setAutoAdvance(false);
    expect(auto).toBe(false);
    expect(combat.autoAdvance).toBe(false);
    expect(state.autoAdvance.value).toBe(false);
  });

  it('İlerle komutu farm’dan çıkarır (geri çekilmeden sonra)', () => {
    const bus = new EventBus<GameEvents>();
    const combat = new Combat({ seed: 3, startStage: 6, heroLevel: 5, loot: false, xp: false, inventory: new Inventory({ autoEquip: false }), emit: (t, p) => bus.emit(t, p as GameEvents[typeof t]) });
    const state = createUiState();
    connectUi(bus, state, combat);
    const cmd = createCommands(combat, () => {});
    while (combat.counters.retreats === 0) combat.step();
    expect(state.farming.value).toBe(true);
    expect(state.stage.value).toBe(5);
    cmd.challengeBoss();
    expect(combat.farming).toBe(false);
  });

  it('seviye atlama → bildirim (seviye + yetenek puanı)', () => {
    const bus = new EventBus<GameEvents>();
    const combat = new Combat({ seed: 3, emit: (t, p) => bus.emit(t, p as GameEvents[typeof t]) });
    const state = createUiState();
    connectUi(bus, state, combat, { now: () => 0 });
    combat.gainXp(combat.heroXpNext);
    const t = state.toasts.value.at(-1)!;
    expect(t.text).toBe(ONBOARDING_TEXT.levelUp(2));
    expect(t.sub).toBe(ONBOARDING_TEXT.levelUpSub(combat.skillPoints));
    expect(t.color).toBe(UI_RULES.levelUpColor);
    expect(state.level.value).toBe(2);
  });
});
