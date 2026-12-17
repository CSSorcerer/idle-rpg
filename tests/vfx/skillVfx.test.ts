import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
import { ACTIVE_SKILLS } from '../../src/data/skills';
import { SKILL_VFX } from '../../src/data/presentation';
import { getHumanoidClips } from '../../src/procgen/anim/clipBuilder';
import { HERO_UID } from '../../src/sim/events';
import { DamageNumberPool } from '../../src/vfx/damageNumberPool';
import { emitBloodFlow, emitBurst, emitCleave, emitShadowTrail, particleFade, ParticlePool } from '../../src/vfx/particlePool';
import { SkillVfx } from '../../src/vfx/SkillVfx';
import { CombatView } from '../../src/world/CombatView';

const C = { r: 1, g: 0.5, b: 0.1 };

describe('parçacık havuzu', () => {
  it('sabit kapasite; doluysa geri dönüştürür; gecikme → görünmez; ömür bitince serbest', () => {
    const p = new ParticlePool(8);
    for (let i = 0; i < 20; i++) p.spawn(0, 0, 0, 1, 0, 0, 1, 0.2, 1, 1, 1);
    expect(p.active).toBe(8);
    p.clear();
    const i = p.spawn(0, 0, 0, 1, 0, 0, 0.5, 0.2, 1, 1, 1, 0.3);
    expect(p.isAlive(i)).toBe(true);
    expect(p.isVisible(i)).toBe(false);
    p.update(0.2);
    expect(p.pos[i * 3]).toBe(0); // gecikmede hareket yok
    p.update(0.2);
    expect(p.isVisible(i)).toBe(true);
    expect(p.pos[i * 3]).toBeGreaterThan(0);
    p.update(0.6);
    expect(p.isAlive(i)).toBe(false);
  });

  it('yerçekimi ve hedefe yönelme', () => {
    const p = new ParticlePool(4);
    const a = p.spawn(0, 5, 0, 0, 0, 0, 2, 0.1, 1, 1, 1, 0, 0, 9.8);
    const b = p.spawn(0, 0, 0, 0, 0, 0, 2, 0.1, 1, 1, 1);
    p.setHome(b, 3, 0, 0, 4);
    for (let k = 0; k < 20; k++) p.update(0.05);
    expect(p.pos[a * 3 + 1]).toBeLessThan(5);
    expect(p.pos[b * 3]).toBeGreaterThan(1);
  });

  it('yayıcılar deterministik, kapasiteyi aşmaz, solma 0..1', () => {
    const run = () => {
      const p = new ParticlePool(SKILL_VFX.capacity);
      const rng = mulberry32(5);
      emitCleave(p, rng, 0, 0, 0, C, 0.3);
      emitShadowTrail(p, rng, 0, 0, 0, -3, C, 0.1);
      emitBurst(p, rng, 0, 1, -3, C, SKILL_VFX.bloodBurst);
      emitBloodFlow(p, rng, 0, 1, -3, 0, 1, 0, C);
      for (let k = 0; k < 5; k++) p.update(0.1);
      return Array.from(p.pos.slice(0, 60));
    };
    expect(run()).toEqual(run());
    const p = new ParticlePool(16);
    for (let k = 0; k < 10; k++) emitCleave(p, mulberry32(k), 0, 0, 0, C, 0);
    expect(p.active).toBeLessThanOrEqual(16);
    for (const u of [0, 0.05, 0.12, 0.5, 0.99]) {
      const f = particleFade(u, 1);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    }
  });
});

describe('SkillVfx (tek Points)', () => {
  it('görünür parçacıkları çizer, döngüde öznitelik dizileri yeniden kullanılır', () => {
    const v = new SkillVfx();
    const arr = v.points.geometry.getAttribute('position').array;
    v.cleave(0, 0, 0, 0xff9a3c, 0);
    v.burst(0, 1, -2, 0xb48cff, 'shadow');
    v.update(0.05);
    expect(v.drawCount).toBeGreaterThan(SKILL_VFX.cleave.count / 2);
    for (let k = 0; k < 40; k++) v.update(0.05);
    expect(v.drawCount).toBe(0);
    expect(v.points.geometry.getAttribute('position').array).toBe(arr);
    v.dispose();
  });
});

describe('yetenek hasar sayıları', () => {
  it('skill/skillCrit türü renk taşır, kritik ömrü uzun', () => {
    const pool = new DamageNumberPool(4);
    const a = pool.spawn(0, 0, 0, 10, 'skill', 0xff3048);
    expect(a.color).toBe(0xff3048);
    const b = pool.spawn(0, 0, 0, 10, 'skillCrit', 0xff3048);
    expect(b.life).toBeGreaterThan(a.life);
  });
});

describe('CombatView yetenek olayları', () => {
  it('skill:cast → Skill klibi + efekt; yetenek vuruşu → renkli sayı + kıvılcım', () => {
    const bus = new EventBus<GameEvents>();
    const view = new CombatView(ARENA_GRAVEYARD, bus);
    bus.emit('combat:spawn', { uid: 1, enemyId: 'skeleton_warrior', slot: 0, maxHp: 100, boss: false });
    bus.emit('combat:spawn', { uid: 2, enemyId: 'dire_wolf', slot: 1, maxHp: 100, boss: false });
    for (let t = 0; t < 0.6; t += 0.05) view.update(0.05);
    for (const [id, def] of Object.entries(ACTIVE_SKILLS)) {
      expect(getHumanoidClips().clips.has(def.clip)).toBe(true);
      bus.emit('skill:cast', { skill: def.id, attacker: HERO_UID, targets: [1, 2], windupMs: def.windupMs });
      expect(view.heroAnim.clip, id).toBe(def.clip);
      view.update(def.windupMs / 1000 + 0.05);
      bus.emit('combat:hit', { attacker: HERO_UID, target: 1, amount: 50, crit: false, hp: 50, skill: def.id });
      const n = view.numbers.pool.items.find((x) => x.active && x.kind === 'skill' && x.color === def.color);
      expect(n, id).toBeTruthy();
      // Saldırı/yetenek klibi Hit ile kesilmez.
      bus.emit('combat:hit', { attacker: 1, target: HERO_UID, amount: 5, crit: false, hp: 900 });
      expect(view.heroAnim.clip).toBe(def.clip);
      expect(view.vfx.pool.active).toBeGreaterThan(0);
      for (let t = 0; t < 1.5; t += 0.05) view.update(0.05);
    }
    view.dispose();
  });
});
