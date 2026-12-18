import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
import { WAVE_RULES } from '../../src/data/combat';
import { CHARACTER_RIM_UNITS, COMBAT_VIEW } from '../../src/data/presentation';
import { rimTintOf } from '../../src/procgen/materials';
import { CHAR_SURFACE_UNIFORMS } from '../../src/procgen/characterSurface';
import { getHumanoidClips } from '../../src/procgen/anim/clipBuilder';
import { AnimationController } from '../../src/entities/AnimationController';
import { createHumanoid } from '../../src/procgen/humanoid/HumanoidGenerator';
import { HERO_KNIGHT } from '../../src/data/characters';
import { Combat } from '../../src/sim/Combat';
import { HERO_UID } from '../../src/sim/events';
import { CombatView } from '../../src/world/CombatView';
import { BOSS_ARENA_ZONE, ZONES } from '../../src/data/zones';
import { Color, type MeshStandardMaterial } from 'three';

function setup() {
  const bus = new EventBus<GameEvents>();
  const shakes: number[] = [];
  bus.on('camera:shake', (p) => shakes.push(p.strength));
  const view = new CombatView(ARENA_GRAVEYARD, bus);
  return { bus, view, shakes };
}

const step = (view: CombatView, sec: number, dt = 0.05) => {
  for (let t = 0; t < sec; t += dt) view.update(dt);
};

describe('AnimationController.playSynced', () => {
  it('vuruş karesi windup ile hizalı (ortadan başla / yavaşlat)', () => {
    const ac = new AnimationController(createHumanoid(HERO_KNIGHT));
    const clip = getHumanoidClips().clips.get('Attack1')!;
    const impact = ac.impactTime('Attack1');
    expect(impact).toBeCloseTo(0.42);
    ac.playSynced('Attack1', 0.35, 0);
    const a = ac.mixer.existingAction(clip)!;
    expect(a.time).toBeCloseTo(impact - 0.35);
    expect(a.getEffectiveTimeScale()).toBe(1);
    // 0.35 sn sonra klip vuruş anında.
    ac.update(0.35);
    expect(a.time).toBeCloseTo(impact, 3);
    ac.playSynced('Attack1', 0.6, 0);
    expect(a.time).toBe(0);
    expect(a.getEffectiveTimeScale()).toBeCloseTo(impact / 0.6);
    ac.dispose();
  });
});

describe('CombatView olay → görünüm', () => {
  it('spawn → yükselme → alive; attack/hit/death → klipler, sayılar, sarsıntı; havuza dönüş ve yeniden kullanım', () => {
    const { bus, view, shakes } = setup();
    bus.emit('combat:spawn', { uid: 1, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    const v = view.byUid.get(1)!;
    expect(v.state).toBe('spawn');
    expect(v.object.parent).toBe(view.root);
    expect(v.object.position.y).toBeLessThan(0);
    const [sx, sz] = ARENA_GRAVEYARD.layout.enemies[0]!;
    expect(v.object.position.x).toBe(sx);
    expect(v.object.position.z).toBe(sz);
    step(view, COMBAT_VIEW.spawnDuration + 0.1);
    expect(v.state).toBe('alive');
    expect(v.object.position.y).toBe(0);

    bus.emit('combat:attack', { attacker: HERO_UID, target: 1, windupMs: 350 });
    expect(view.heroAnim.clip).toBe('Attack1');
    expect(view.heroTargetUid).toBe(1);
    bus.emit('combat:hit', { attacker: HERO_UID, target: 1, amount: 12, crit: false, hp: 5 });
    expect(v.anim.clip).toBe('Hit');
    expect(view.numbers.pool.active).toBe(1);
    bus.emit('combat:hit', { attacker: HERO_UID, target: 1, amount: 30, crit: true, hp: 1 });
    expect(view.numbers.pool.items.some((n) => n.active && n.kind === 'crit')).toBe(true);
    expect(shakes[1]!).toBeGreaterThan(shakes[0]!); // kritik sarsıntı daha güçlü

    bus.emit('combat:attack', { attacker: 1, target: HERO_UID, windupMs: 400 });
    expect(v.anim.clip).toBe('Attack1');
    bus.emit('combat:hit', { attacker: 1, target: HERO_UID, amount: 3, crit: false, hp: 900 });
    expect(view.numbers.pool.items.some((n) => n.active && n.kind === 'hero')).toBe(true);

    bus.emit('combat:death', { uid: 1, side: 'enemy' });
    expect(v.state).toBe('dying');
    expect(v.anim.clip).toBe('Death');
    expect(view.byUid.has(1)).toBe(false);
    expect(view.heroTargetUid).toBe(-1);
    step(view, COMBAT_VIEW.corpseFadeStart + 0.1);
    expect(v.state).toBe('fade');
    expect(v.mats.every((m) => m.transparent && m.opacity < 1)).toBe(true);
    step(view, COMBAT_VIEW.fadeDuration + 0.1);
    expect(v.state).toBe('free');
    expect(v.object.parent).toBeNull();
    expect(v.mats.every((m) => !m.transparent && m.opacity === 1)).toBe(true);

    // Aynı tür → aynı görünüm yeniden kullanılır; ölüm kilidi açılır.
    bus.emit('combat:spawn', { uid: 2, enemyId: 'skeleton_warrior', slot: 3, maxHp: 10, boss: true });
    expect(view.pool.length).toBe(1);
    expect(view.byUid.get(2)).toBe(v);
    expect(v.anim.isLocked).toBe(false);
    expect(v.object.scale.x).toBeCloseTo(ZONES[0]!.boss.view.scale);
    // Boss renk çarpanı uygulanır; normal spawn'da özgün renge döner (Görev 11).
    const colored = v.mats.map((m, i) => [m as MeshStandardMaterial, v.baseColors[i]] as const).filter(([, b]) => b);
    expect(colored.length).toBeGreaterThan(0);
    const tint = new Color(ZONES[0]!.boss.view.tint);
    for (const [m, b] of colored) expect(m.color.r).toBeCloseTo(b!.r * tint.r);
    // Orman bölgesine girince boss ölçeği/rengi o bölgeninki.
    bus.emit('combat:death', { uid: 2, side: 'enemy' });
    // Boss cesedi daha uzun kalır (Görev 13).
    step(view, COMBAT_VIEW.boss.corpseFadeStart + COMBAT_VIEW.fadeDuration + 0.3);
    bus.emit('zone:enter', { zone: 'dark_forest', stage: 11, prev: 'ash_village' });
    bus.emit('combat:spawn', { uid: 4, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: true });
    expect(view.byUid.get(4)).toBe(v);
    expect(v.object.scale.x).toBeCloseTo(ZONES[1]!.boss.view.scale);
    expect(v.tint).toBe(ZONES[1]!.boss.view.tint);
    bus.emit('combat:despawn', { uid: 4 });
    step(view, COMBAT_VIEW.fadeDuration + 0.3);
    bus.emit('combat:spawn', { uid: 6, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    expect(v.object.scale.x).toBeCloseTo(1);
    for (const [m, b] of colored) expect(m.color.getHex()).toBe(b!.getHex());
    // Başka tür → yeni görünüm.
    bus.emit('combat:spawn', { uid: 3, enemyId: 'dire_wolf', slot: 1, maxHp: 10, boss: false });
    expect(view.pool.length).toBe(2);
    view.dispose();
  });

  it('despawn → solup kaybolur; kahraman ölümü → stage:start ile yeniden doğar', () => {
    const { bus, view } = setup();
    bus.emit('combat:spawn', { uid: 5, enemyId: 'dire_wolf', slot: 2, maxHp: 10, boss: false });
    step(view, 0.5);
    bus.emit('combat:death', { uid: HERO_UID, side: 'hero' });
    expect(view.heroDead).toBe(true);
    expect(view.heroAnim.clip).toBe('Death');
    bus.emit('stage:fail', { stage: 1, reason: 'hero-death', nextStage: 1, retreat: false });
    bus.emit('combat:despawn', { uid: 5 });
    const v = view.pool[0]!;
    expect(v.state).toBe('fade');
    expect(view.byUid.size).toBe(0);
    step(view, COMBAT_VIEW.fadeDuration + 0.1);
    expect(v.state).toBe('free');
    expect(view.inUse).toBe(0);
    bus.emit('stage:start', { stage: 1, boss: false, farming: false });
    expect(view.heroDead).toBe(false);
    expect(view.heroAnim.isLocked).toBe(false);
    expect(view.heroAnim.clip).toBe('Idle');
    view.dispose();
  });

  it('aşama 4: düşman başına kenar ışığı tonu (klon malzemede), kahraman kendi tonunda; kalite yüzey detayını açar/kapar', () => {
    const { bus, view } = setup();
    bus.emit('combat:spawn', { uid: 1, enemyId: 'grave_soldier', slot: 0, maxHp: 10, boss: false });
    bus.emit('combat:spawn', { uid: 2, enemyId: 'skeleton_warrior', slot: 1, maxHp: 10, boss: false });
    const tint = (uid: number) => rimTintOf(view.byUid.get(uid)!.mats[0]!).value;
    const want = (k: string) => new Color(CHARACTER_RIM_UNITS[k]!.tint).multiplyScalar(CHARACTER_RIM_UNITS[k]!.scale);
    expect(tint(1).equals(want('grave_soldier'))).toBe(true);
    expect(tint(2).equals(want('skeleton_warrior'))).toBe(true);
    let heroMat: MeshStandardMaterial | null = null;
    view.hero.traverse((o) => {
      const m = (o as { material?: MeshStandardMaterial[] }).material;
      if (Array.isArray(m) && !heroMat) heroMat = m[0]!;
    });
    expect(rimTintOf(heroMat!).value.equals(want('hero'))).toBe(true);
    view.setQuality('low');
    expect(CHAR_SURFACE_UNIFORMS.uCharDetail.value).toBe(0);
    view.setQuality('high');
    expect(CHAR_SURFACE_UNIFORMS.uCharDetail.value).toBe(1);
    view.dispose();
  });

  it('kahraman hedefe döner', () => {
    const { bus, view } = setup();
    bus.emit('combat:spawn', { uid: 1, enemyId: 'grave_soldier', slot: 5, maxHp: 10, boss: false });
    bus.emit('combat:attack', { attacker: HERO_UID, target: 1, windupMs: 350 });
    step(view, 1.5);
    const h = view.hero.position;
    const e = view.byUid.get(1)!.object.position;
    const want = Math.atan2(e.x - h.x, e.z - h.z);
    expect(Math.abs(Math.atan2(Math.sin(want - view.hero.rotation.y), Math.cos(want - view.hero.rotation.y)))).toBeLessThan(0.02);
    view.dispose();
  });

  it('boss (Görev 13): Kül Tacı görünümü, ağır vuruş → Attack2, boss:phase → PhaseChange + rün parlaması + sarsıntı', () => {
    const { bus, view, shakes } = setup();
    bus.emit('zone:enter', { zone: 'boss_arena', stage: 40, prev: 'forgotten_dungeon' });
    bus.emit('combat:spawn', { uid: 7, enemyId: 'ash_crown', slot: 0, maxHp: 100, boss: true });
    const v = view.byUid.get(7)!;
    expect(v.boss).toBe(true);
    expect(v.object.scale.x).toBeCloseTo(BOSS_ARENA_ZONE.boss.view.scale);
    // Aşama 1: dev boss kendi `view.back` mesafesi kadar yuvasının gerisinde (kahramanla iç içe geçmez).
    expect(v.object.position.z).toBeCloseTo(ARENA_GRAVEYARD.layout.enemies[0]![1] - BOSS_ARENA_ZONE.boss.view.back!);
    expect(v.numberHeight).toBe(COMBAT_VIEW.numberHeight.boss);
    // Kenar ışığı enjeksiyonu görünüme özel klon malzemelerde de var (okunabilirlik).
    expect(v.mats.some((m) => m.userData['rim'] === true && m.customProgramCacheKey() === 'charRim')).toBe(true);
    expect(v.anim.has('Attack2') && v.anim.has('PhaseChange')).toBe(true);
    expect(v.runes.length).toBeGreaterThan(0);
    step(view, COMBAT_VIEW.spawnDuration + 0.1);
    bus.emit('combat:attack', { attacker: 7, target: HERO_UID, windupMs: 650 });
    expect(v.anim.clip).toBe('Attack1');
    step(view, 1.5);
    bus.emit('combat:attack', { attacker: 7, target: HERO_UID, windupMs: 950, heavy: true });
    expect(v.anim.clip).toBe('Attack2');
    // Ağır vuruş isabeti → güçlü sarsıntı.
    shakes.length = 0;
    bus.emit('combat:hit', { attacker: 7, target: HERO_UID, amount: 50, crit: false, hp: 10 });
    expect(shakes).toContain(COMBAT_VIEW.boss.heavyShake);
    step(view, 2);
    const base = v.runeBase[0]!;
    shakes.length = 0;
    bus.emit('boss:phase', { uid: 7, phase: 1, prev: 0, phases: 2, hp: 60, maxHp: 100, roarMs: 1400 });
    expect(v.anim.clip).toBe('PhaseChange');
    expect(v.runes[0]!.emissiveIntensity).toBeCloseTo(base * (1 + COMBAT_VIEW.boss.runeBoost));
    expect(shakes).toContain(COMBAT_VIEW.boss.phaseShake);
    view.update(0.02);
    expect(view.vfx.points.geometry.drawRange.count).toBeGreaterThan(0);
    // Hit, PhaseChange'i kesmez.
    bus.emit('combat:hit', { attacker: HERO_UID, target: 7, amount: 5, crit: false, hp: 55 });
    expect(v.anim.clip).toBe('PhaseChange');
    // Ölüm → ceset boss süresi kadar kalır; yeni spawn'da rün parlaklığı sıfırlanır.
    bus.emit('combat:death', { uid: 7, side: 'enemy' });
    step(view, COMBAT_VIEW.corpseFadeStart + 0.2);
    expect(v.state).toBe('dying');
    step(view, COMBAT_VIEW.boss.corpseFadeStart + COMBAT_VIEW.fadeDuration);
    expect(v.state).toBe('free');
    bus.emit('combat:spawn', { uid: 8, enemyId: 'ash_crown', slot: 0, maxHp: 100, boss: true });
    expect(view.byUid.get(8)).toBe(v);
    expect(v.runes[0]!.emissiveIntensity).toBeCloseTo(base);
    // Bölge boss varyantı (PhaseChange klibi yok) → Hit'e düşer.
    bus.emit('zone:enter', { zone: 'ash_village', stage: 10, prev: null });
    bus.emit('combat:spawn', { uid: 9, enemyId: 'grave_soldier', slot: 0, maxHp: 100, boss: true });
    step(view, 1);
    bus.emit('boss:phase', { uid: 9, phase: 1, prev: 0, phases: 1, hp: 40, maxHp: 100, roarMs: 900 });
    expect(view.byUid.get(9)!.anim.clip).toBe('Hit');
    view.dispose();
  });

  it('dispose dinleyicileri kaldırır', () => {
    const { bus, view } = setup();
    view.dispose();
    bus.emit('combat:spawn', { uid: 1, enemyId: 'grave_soldier', slot: 0, maxHp: 10, boss: false });
    expect(view.pool.length).toBe(0);
  });
});

describe('CombatView + Combat (sim bağlantısı)', () => {
  it('uzun savaşta havuz sınırlı, sızıntı yok, uid eşlemesi sim ile tutarlı', () => {
    const { bus, view } = setup();
    let deaths = 0;
    let fails = 0;
    bus.on('combat:death', (p) => p.side === 'hero' && deaths++);
    bus.on('stage:fail', () => fails++);
    // Aşama 8'den başla: duvar + boss (10) → ölüm/başarısızlık/despawn akışları da çalışır.
    const combat = new Combat({ seed: 3, startStage: 8, emit: (k, p) => bus.emit(k, p as GameEvents[typeof k]) });
    const ticks = 6000; // 10 dk
    let maxInUse = 0;
    for (let i = 0; i < ticks; i++) {
      combat.step();
      view.update(combat.stepMs / 1000);
      maxInUse = Math.max(maxInUse, view.inUse);
      // Her tick: görünüm uid'leri = sim'deki canlı düşmanlar.
      let alive = 0;
      for (let k = 0; k < combat.enemyCount; k++) {
        const e = combat.enemies[k]!;
        if (!e.alive) continue;
        alive++;
        const v = view.byUid.get(e.uid);
        expect(v, `uid ${e.uid}`).toBeTruthy();
        expect(v!.id).toBe(e.enemyId);
        expect(['spawn', 'alive']).toContain(v!.state);
      }
      expect(view.byUid.size).toBe(alive);
    }
    expect(deaths + fails).toBeGreaterThan(0);
    expect(combat.counters.kills).toBeGreaterThan(20);
    // Havuz: aynı anda en çok (canlı + solan) — tür başına 2 dalga kapasitesini aşmaz.
    expect(maxInUse).toBeLessThanOrEqual(WAVE_RULES.maxEnemies * 2);
    const perType = new Map<string, Set<number>>();
    for (const v of view.pool) {
      if (!perType.has(v.id)) perType.set(v.id, new Set());
      perType.get(v.id)!.add(v.seed);
    }
    for (const [id, seeds] of perType) {
      expect(seeds.size, id).toBeLessThanOrEqual(COMBAT_VIEW.seedsPerType);
      expect(view.pool.filter((v) => v.id === id).length, id).toBeLessThanOrEqual(WAVE_RULES.maxEnemies * 2);
    }
    // Sahnedeki düşman nesneleri = kullanımdaki görünümler.
    const inRoot = view.root.children.filter((o) => o.name.startsWith('enemy_')).length;
    expect(inRoot).toBe(view.inUse);
    // Savaş bitince (bekleme) tüm solmalar tamamlanır.
    step(view, 3);
    expect(view.inUse).toBe(view.byUid.size);
    expect(view.numbers.pool.active).toBeLessThanOrEqual(view.numbers.pool.capacity);
    view.dispose();
  });
});

describe('CombatView blob gölge + kamera ipuçları (Görev 15)', () => {
  it('blob gölge yalnız low: örnek sayısı = kahraman + kullanımdaki düşman; kalite değişimiyle aç/kapa', () => {
    const bus = new EventBus<GameEvents>();
    const view = new CombatView(ARENA_GRAVEYARD, bus, { quality: 'low' });
    view.update(0.016);
    expect(view.blobs.count).toBe(1);
    bus.emit('combat:spawn', { uid: 1, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    bus.emit('combat:spawn', { uid: 2, enemyId: 'dire_wolf', slot: 1, maxHp: 10, boss: false });
    bus.emit('combat:spawn', { uid: 3, enemyId: 'grave_soldier', slot: 2, maxHp: 10, boss: false });
    step(view, 0.6);
    expect(view.inUse).toBe(3);
    expect(view.blobs.count).toBe(4);
    expect(view.blobs.mesh.visible).toBe(true);
    bus.emit('quality:changed', { level: 'medium' });
    view.update(0.016);
    expect(view.blobs.count).toBe(0);
    expect(view.blobs.mesh.visible).toBe(false);
    bus.emit('quality:changed', { level: 'high' });
    view.update(0.016);
    expect(view.blobs.count).toBe(0);
    bus.emit('quality:changed', { level: 'low' });
    // Ölen düşman solup havuza dönünce gölgesi de gider.
    bus.emit('combat:death', { uid: 1, side: 'enemy' });
    view.update(0.016);
    expect(view.blobs.count).toBe(4);
    step(view, COMBAT_VIEW.corpseFadeStart + COMBAT_VIEW.fadeDuration + 0.2);
    expect(view.inUse).toBe(2);
    expect(view.blobs.count).toBe(3);
    expect(view.blobs.count).toBeLessThanOrEqual(view.blobs.capacity);
    view.dispose();
  });

  it('boss spawn → bossIntro (boss konumunda), faz → phasePunch; normal spawn ipucu vermez', () => {
    const bus = new EventBus<GameEvents>();
    const cues: GameEvents['camera:cue'][] = [];
    bus.on('camera:cue', (p) => cues.push(p));
    const view = new CombatView(ARENA_GRAVEYARD, bus);
    bus.emit('combat:spawn', { uid: 1, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    expect(cues).toEqual([]);
    bus.emit('combat:spawn', { uid: 2, enemyId: 'skeleton_warrior', slot: 3, maxHp: 10, boss: true });
    expect(cues.length).toBe(1);
    const v = view.byUid.get(2)!;
    expect(cues[0]).toEqual({ cue: 'bossIntro', x: v.object.position.x, z: v.object.position.z });
    bus.emit('boss:phase', { uid: 2, phase: 1, prev: 0, phases: 3, hp: 5, maxHp: 10, roarMs: 800 });
    expect(cues[1]!.cue).toBe('phasePunch');
    view.dispose();
  });

  it('seviye atlama (Görev 22): kahramanda altın parçacık efekti', () => {
    const { bus, view } = setup();
    view.vfx.update(0.016);
    const before = view.vfx.pool.active;
    bus.emit('hero:levelup', { level: 2, prev: 1, maxHp: 1000, hp: 1000, cp: 100 });
    expect(view.vfx.pool.active).toBeGreaterThan(before);
    view.dispose();
  });
});
