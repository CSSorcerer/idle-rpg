import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, Object3D } from 'three';
import { mulberry32 } from '../../src/core/rng';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
import { RARITIES } from '../../src/data/items';
import { RARITY_VFX } from '../../src/data/presentation';
import { rollItem } from '../../src/sim/loot';
import type { Item } from '../../src/sim/items';
import { ParticlePool } from '../../src/vfx/particlePool';
import { auraFor, beamFor, BeamPool, beamShape, budgeted, emitBeamSparks, highestRarity, RateAccumulator } from '../../src/vfx/rarityFx';
import { RarityVfx } from '../../src/vfx/RarityVfx';
import { CombatView } from '../../src/world/CombatView';
import type { RarityId, SlotId } from '../../src/data/items';

const item = (rarity: RarityId, uid = 1, slot?: SlotId): Item => {
  const rng = mulberry32(uid);
  let it = rollItem(rng, uid, 5, rarity);
  while (slot && it.slot !== slot) it = rollItem(rng, uid, 5, rarity);
  return it;
};

describe('nadirlik → efekt eşlemesi', () => {
  it('sütun rare+, aura legendary+; sütun nadirlikle yükselir', () => {
    expect(beamFor('common')).toBeNull();
    expect(beamFor('uncommon')).toBeNull();
    const hs = (['rare', 'epic', 'legendary', 'mythic'] as const).map((r) => beamFor(r)!);
    for (let i = 1; i < hs.length; i++) {
      expect(hs[i]!.height).toBeGreaterThan(hs[i - 1]!.height);
      expect(hs[i]!.intensity).toBeGreaterThan(hs[i - 1]!.intensity);
    }
    expect(hs[0]!.sparks).toBe(0);
    expect(hs[1]!.sparks).toBeGreaterThan(0);
    for (const r of ['common', 'uncommon', 'rare', 'epic'] as const) expect(auraFor(r)).toBeNull();
    expect(auraFor('legendary')).not.toBeNull();
    expect(auraFor('mythic')!.radius).toBeGreaterThan(auraFor('legendary')!.radius);
    expect(auraFor(null)).toBeNull();
    expect(highestRarity([null, { rarity: 'rare' }, { rarity: 'epic' }, null])).toBe('epic');
    expect(highestRarity([null, null])).toBeNull();
  });
});

describe('kalite bütçesi (TD-10)', () => {
  it('%40 / %70 / %100, sıfır sıfır kalır, pozitif en az 1', () => {
    expect(budgeted(100, 'low')).toBe(40);
    expect(budgeted(100, 'medium')).toBe(70);
    expect(budgeted(100, 'high')).toBe(100);
    expect(budgeted(0, 'high')).toBe(0);
    expect(budgeted(1, 'low')).toBe(1);
  });

  it('hız biriktirici kesirleri taşır', () => {
    const acc = new RateAccumulator();
    let n = 0;
    for (let i = 0; i < 100; i++) n += acc.take(14, 0.01);
    expect(n).toBe(14);
    expect(acc.take(0, 1)).toBe(0);
  });
});

describe('ışık sütunu havuzu', () => {
  it('sabit kapasite; dolunca en yaşlı geri dönüştürülür; ömür bitince serbest', () => {
    const p = new BeamPool(3);
    expect(p.spawn(0, 0, 'common')).toBe(-1);
    const a = p.spawn(1, 0, 'mythic');
    p.update(0.5);
    const b = p.spawn(2, 0, 'mythic');
    p.update(0.1);
    p.spawn(3, 0, 'mythic');
    expect(p.active).toBe(3);
    const d = p.spawn(4, 0, 'mythic');
    expect(d).toBe(a); // en yaşlı
    expect(p.x[d]).toBe(4);
    expect(p.active).toBe(3);
    for (let i = 0; i < 20; i++) p.update(0.25);
    expect(p.active).toBe(0);
    expect(b).not.toBe(a);
  });

  it('şekil: yükselir, sonda söner', () => {
    const s = { height: 0, alpha: 0 };
    beamShape(0, 2, s);
    expect(s.height).toBe(0);
    beamShape(RARITY_VFX.beam.rise, 2, s);
    expect(s.height).toBeCloseTo(1);
    expect(s.alpha).toBe(1);
    beamShape(1.9, 2, s);
    expect(s.alpha).toBeGreaterThan(0);
    expect(s.alpha).toBeLessThan(0.3);
  });

  it('kıvılcımlar deterministik ve havuzu aşmaz', () => {
    const run = () => {
      const p = new ParticlePool(64);
      emitBeamSparks(p, mulberry32(3), 0, 0, beamFor('mythic')!, 40, { r: 1, g: 0.2, b: 0.1 });
      for (let k = 0; k < 10; k++) p.update(0.1);
      return Array.from(p.pos.slice(0, 30));
    };
    expect(run()).toEqual(run());
    const p = new ParticlePool(16);
    emitBeamSparks(p, mulberry32(3), 0, 0, beamFor('mythic')!, 40, { r: 1, g: 1, b: 1 });
    expect(p.active).toBeLessThanOrEqual(16);
  });
});

describe('olay → efekt (RarityVfx)', () => {
  const heroWithRune = () => {
    const hero = new Object3D();
    const rune = new MeshStandardMaterial({ name: 'char_rune_ff0000' });
    rune.name = 'char_rune_ff0000';
    const body = new MeshStandardMaterial();
    const mesh = new Mesh(undefined, [body, rune]);
    hero.add(mesh);
    return { hero, mesh, rune };
  };

  it('loot:drop → kaynağın yerinde sütun; düşük nadirlik sütunsuz; mythic kamera vurgusu', () => {
    const bus = new EventBus<GameEvents>();
    const { hero } = heroWithRune();
    const shakes: number[] = [];
    bus.on('camera:shake', (p) => shakes.push(p.strength));
    const cues: GameEvents['camera:cue'][] = [];
    bus.on('camera:cue', (p) => cues.push(p));
    const fx = new RarityVfx(bus, hero, { sourcePosition: (uid, out) => (uid === 7 ? (out.set(2, 0, -3), true) : false) });
    bus.emit('loot:drop', { source: 7, item: item('common'), outcome: 'stored' });
    bus.emit('loot:drop', { source: 7, item: item('uncommon'), outcome: 'stored' });
    fx.update(0.016);
    expect(fx.beamCount).toBe(0);
    bus.emit('loot:drop', { source: 7, item: item('epic'), outcome: 'stored' });
    fx.update(0.016);
    expect(fx.beamCount).toBe(1);
    expect(fx.beams.x[0]).toBe(2);
    expect(fx.beams.z[0]).toBe(-3);
    expect(fx.particles.pool.active).toBe(budgeted(beamFor('epic')!.sparks, 'medium'));
    expect(shakes.length).toBe(0);
    bus.emit('loot:drop', { source: 0, item: item('mythic'), outcome: 'equipped' });
    fx.update(0.016);
    expect(fx.beamCount).toBe(2);
    expect(shakes).toEqual([RARITY_VFX.beam.mythicShake]);
    // Görev 15: yalnız mythic düşüşünde sütunun yerine kısa kamera odağı.
    expect(cues.length).toBe(1);
    expect(cues[0]!.cue).toBe('mythicFocus');
    expect(Number.isFinite(cues[0]!.x) && Number.isFinite(cues[0]!.z)).toBe(true);
    // Kapasiteyi aşan düşüşler havuzu büyütmez.
    for (let i = 0; i < 20; i++) bus.emit('loot:drop', { source: 0, item: item('rare', i + 10), outcome: 'stored' });
    fx.update(0.016);
    expect(fx.beamCount).toBe(RARITY_VFX.beam.capacity);
    // Ömür bitince tümü söner.
    for (let i = 0; i < 300; i++) fx.update(0.02);
    expect(fx.beamCount).toBe(0);
    fx.dispose();
  });

  it('kalite bütçesi: quality:changed sonrası kıvılcım sayısı', () => {
    const bus = new EventBus<GameEvents>();
    const fx = new RarityVfx(bus, new Object3D(), { quality: 'high' });
    bus.emit('quality:changed', { level: 'low' });
    bus.emit('loot:drop', { source: 0, item: item('mythic'), outcome: 'stored' });
    expect(fx.particles.pool.active).toBe(budgeted(beamFor('mythic')!.sparks, 'low'));
    fx.dispose();
  });

  it('hero:equip → aura (legendary+) ve Mythic rün shader takası; çıkarınca geri döner', () => {
    const bus = new EventBus<GameEvents>();
    const { hero, mesh, rune } = heroWithRune();
    const fx = new RarityVfx(bus, hero, { quality: 'high' });
    const mats = () => mesh.material as MeshStandardMaterial[];
    bus.emit('hero:equip', { slot: 'helmet', item: item('epic', 2, 'helmet'), cp: 1, maxHp: 1 });
    expect(fx.aura.visible).toBe(false);
    bus.emit('hero:equip', { slot: 'chest', item: item('legendary', 3, 'chest'), cp: 1, maxHp: 1 });
    expect(fx.aura.visible).toBe(true);
    expect(fx.auraRarity).toBe('legendary');
    expect(fx.mythicActive).toBe(false);
    // Aura zerreleri zamanla yayılır (bütçeli hız).
    for (let i = 0; i < 60; i++) fx.update(1 / 60);
    expect(fx.particles.pool.active).toBeGreaterThan(5);
    bus.emit('hero:equip', { slot: 'weapon', item: item('mythic', 4, 'weapon'), cp: 1, maxHp: 1 });
    expect(fx.auraRarity).toBe('mythic');
    expect(fx.mythicActive).toBe(true);
    expect(mats()[1]).not.toBe(rune);
    expect(mats()[1]!.name).toBe('char_rune_ff0000_mythic');
    expect(mats()[1]!.customProgramCacheKey()).toBe('mythic-rune');
    bus.emit('hero:equip', { slot: 'weapon', item: null, cp: 1, maxHp: 1 });
    expect(fx.mythicActive).toBe(false);
    expect(mats()[1]).toBe(rune);
    expect(fx.auraRarity).toBe('legendary');
    fx.setEquipped([null, null]);
    expect(fx.aura.visible).toBe(false);
    fx.dispose();
  });

  it('CombatView: ölen düşmanın yerinde sütun, kahramanın rün malzemesi bulunur', () => {
    const bus = new EventBus<GameEvents>();
    const view = new CombatView(ARENA_GRAVEYARD, bus);
    bus.emit('combat:spawn', { uid: 5, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    bus.emit('combat:death', { uid: 5, side: 'enemy' });
    bus.emit('loot:drop', { source: 5, item: item('legendary'), outcome: 'stored' });
    view.update(0.016);
    const v = view.pool.find((p) => p.uid === 5)!;
    expect(view.rarity.beamCount).toBe(1);
    expect(view.rarity.beams.x[0]).toBeCloseTo(v.object.position.x);
    expect(view.rarity.beams.z[0]).toBeCloseTo(v.object.position.z);
    bus.emit('hero:equip', { slot: 'weapon', item: item('mythic', 4, 'weapon'), cp: 1, maxHp: 1 });
    expect(view.rarity.mythicActive).toBe(true);
    let swapped = 0;
    view.hero.traverse((o) => {
      const m = (o as Mesh).material;
      if (Array.isArray(m) && m.some((x) => x.name.endsWith('_mythic'))) swapped++;
    });
    expect(swapped).toBeGreaterThan(0);
    expect(RARITIES.length).toBe(6);
    view.dispose();
  });

  it('aynı kaynaktan art arda düşüşler yana dizilir (Görev 22: boss 2 eşya üst üste binmez)', () => {
    const bus = new EventBus<GameEvents>();
    const { hero } = heroWithRune();
    const fx = new RarityVfx(bus, hero, { sourcePosition: (uid, out) => (out.set(uid, 0, -3), true) });
    for (let i = 0; i < 3; i++) bus.emit('loot:drop', { source: 4, item: item('epic'), outcome: 'stored' });
    bus.emit('loot:drop', { source: 6, item: item('epic'), outcome: 'stored' });
    fx.update(0.016);
    expect(fx.beamCount).toBe(4);
    const xs = [0, 1, 2, 3].map((i) => fx.beams.x[i]!);
    const S = RARITY_VFX.beam.spread;
    expect(xs[0]).toBeCloseTo(4);
    expect(xs[1]).toBeCloseTo(4 + S);
    expect(xs[2]).toBeCloseTo(4 - S);
    expect(xs[3]).toBeCloseTo(6); // yeni kaynak kendi yerinde
  });
});
