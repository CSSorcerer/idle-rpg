import { describe, expect, it } from 'vitest';
import { AdditiveBlending, Color } from 'three';
import { mulberry32 } from '../../src/core/rng';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { ARENA_BOSS, ARENA_GRAVEYARD } from '../../src/data/arenas';
import { SKILL_FX } from '../../src/data/presentation';
import { createEnergyMaterial, ENERGY_FRAG } from '../../src/procgen/fx/energy';
import { QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { HERO_UID } from '../../src/sim/events';
import { RibbonSystem } from '../../src/vfx/skillRibbons';
import { SkillVfx } from '../../src/vfx/SkillVfx';
import { Arena } from '../../src/world/Arena';
import { CombatView } from '../../src/world/CombatView';

const GOLD = { r: 1, g: 0.7, b: 0.2 };

const run = (r: RibbonSystem, sec: number, dt = 1 / 60) => {
  for (let t = 0; t < sec - 1e-9; t += dt) r.update(dt);
};

describe('şerit efektleri (aşama 3, saf mantık)', () => {
  it('yay: gecikmede çizilmez; high 2 katman × dilim, low 1 katman × az dilim; ömür sonunda biter', () => {
    const A = SKILL_FX.arc;
    const r = new RibbonSystem();
    r.arc(0, 0, 0, GOLD, 0.1, mulberry32(1));
    expect(r.count('arc')).toBe(2);
    run(r, 0.05);
    expect(r.build()).toBe(0); // henüz gecikmede
    run(r, 0.15);
    expect(r.build()).toBe(2 * A.segments);
    run(r, A.life);
    expect(r.build()).toBe(0);
    expect(r.active).toBe(0);
    const lo = new RibbonSystem();
    lo.low = true;
    lo.arc(0, 0, 0, GOLD, 0, mulberry32(1));
    run(lo, A.sweep);
    expect(lo.build()).toBe(A.lowSegments);
  });

  it('yay kahramanın önünde, hedef yönünde (yaw) ve yarıçapta; renk HDR (bloom eşiğini aşar)', () => {
    const A = SKILL_FX.arc;
    const r = new RibbonSystem();
    r.low = true;
    const yaw = Math.PI; // -Z
    r.arc(2, 3, yaw, GOLD, 0, mulberry32(2));
    run(r, A.sweep);
    const n = r.build();
    let sx = 0, sz = 0, maxD = 0;
    for (let v = 0; v < n * 4; v++) {
      const x = r.position[v * 3]! - 2, z = r.position[v * 3 + 2]! - 3;
      sx += x;
      sz += z;
      maxD = Math.max(maxD, Math.hypot(x, z));
    }
    expect(sz / (n * 4)).toBeLessThan(-0.3); // ağırlık merkezi önde (-Z)
    expect(Math.abs(sx / (n * 4))).toBeLessThan(0.6);
    expect(maxD).toBeCloseTo(A.radius, 3);
    expect(r.color[1]! + r.color[0]!).toBeGreaterThan(1.05);
  });

  it('gölge izi + darbe halkaları (high 2 / low 1); halka zamanla büyür', () => {
    const r = new RibbonSystem();
    const rng = mulberry32(3);
    r.trail(0, 0, 0, -4, GOLD, 0, rng);
    r.rings(0, 1, -4, GOLD, rng);
    expect(r.count('ring')).toBe(SKILL_FX.rings.count);
    const lo = new RibbonSystem();
    lo.low = true;
    lo.rings(0, 1, -4, GOLD, rng);
    expect(lo.count('ring')).toBe(SKILL_FX.rings.lowCount);
    const ringRadius = () => {
      // Yalnız halka: iz bittikten sonra ölçmek yerine yeni sistemde tek halka.
      const s = new RibbonSystem();
      s.low = true;
      s.rings(0, 1, 0, GOLD, mulberry32(4));
      return (t: number) => {
        run(s, t);
        const n = s.build();
        let m = 0;
        for (let v = 0; v < n * 4; v++) m = Math.max(m, Math.hypot(s.position[v * 3]!, s.position[v * 3 + 2]!));
        return m;
      };
    };
    const at = ringRadius();
    const a = at(0.05);
    const b = at(0.15);
    expect(b).toBeGreaterThan(a);
    run(r, 0.06);
    expect(r.build()).toBeGreaterThan(SKILL_FX.trail.segments / 2);
  });

  it('kan akışı: kollar hedeften çıkar, baş kahramanın eline varır', () => {
    const F = SKILL_FX.flow;
    const r = new RibbonSystem();
    r.flow(0, 1, -4, 0, 1.2, 0, GOLD, mulberry32(5));
    expect(r.count('flow')).toBe(F.strands);
    run(r, F.travel + 0.15);
    const n = r.build();
    expect(n).toBeGreaterThan(0);
    // Bir kolun baş ucu (u = 1 köşeleri) ele yakın.
    let best = Infinity;
    for (let v = 0; v < n * 4; v++) {
      if (r.uv[v * 2]! < 0.999) continue;
      best = Math.min(best, Math.hypot(r.position[v * 3]!, r.position[v * 3 + 1]! - 1.2, r.position[v * 3 + 2]!));
    }
    expect(best).toBeLessThan(0.3);
  });

  it('vuruş: çakma + zemin parıltısı + bütçeli kıvılcım (low az, en az 1); kıvılcımlar zemine düşer ve söner', () => {
    const S = SKILL_FX.hit.sparks;
    const hi = new RibbonSystem();
    hi.budget = QUALITY_PRESETS.high.particleBudget;
    hi.hit(0, 1, 0, GOLD, mulberry32(6));
    const lo = new RibbonSystem();
    lo.budget = QUALITY_PRESETS.low.particleBudget;
    lo.hit(0, 1, 0, GOLD, mulberry32(6));
    expect(hi.activeSparks).toBe(S.count);
    expect(lo.activeSparks).toBe(Math.round(S.count * QUALITY_PRESETS.low.particleBudget));
    expect(lo.activeSparks).toBeLessThan(hi.activeSparks);
    expect(hi.count('flash') + hi.count('glow')).toBe(2);
    run(hi, 0.1);
    for (let i = 0; i < hi.sparkCapacity; i++) if (hi.sLife[i]! > 0) expect(hi.sPos[i * 3 + 1]!).toBeGreaterThanOrEqual(0.02);
    run(hi, S.life * 1.3);
    expect(hi.activeSparks).toBe(0);
    const tiny = new RibbonSystem();
    tiny.budget = 0.01;
    tiny.hit(0, 1, 0, GOLD, mulberry32(6), 0.5);
    expect(tiny.activeSparks).toBe(1);
  });

  it('sabit kapasite: efekt havuzu en eskiyi geri dönüştürür, dörtgen sınırı aşılmaz, tamponlar aynı', () => {
    const r = new RibbonSystem(4, 32, 8);
    const pos = r.position;
    const rng = mulberry32(7);
    for (let i = 0; i < 10; i++) r.arc(0, 0, 0, GOLD, 0, rng);
    expect(r.active).toBe(4);
    run(r, 0.1);
    expect(r.build()).toBeLessThanOrEqual(32);
    expect(r.quadCount).toBe(32);
    expect(r.dropped).toBeGreaterThan(0);
    expect(r.position).toBe(pos);
    const s = new RibbonSystem(4, 32, 8);
    for (let i = 0; i < 5; i++) s.hit(0, 1, 0, GOLD, rng);
    expect(s.activeSparks).toBe(8);
  });

  it('deterministik: aynı tohum aynı tampon', () => {
    const go = () => {
      const r = new RibbonSystem();
      const rng = mulberry32(9);
      r.arc(0, 0, 0.3, GOLD, 0, rng);
      r.trail(0, 0, 1, -4, GOLD, 0.05, rng);
      r.rings(1, 1, -4, GOLD, rng);
      r.flow(1, 1, -4, 0, 1.2, 0, GOLD, rng);
      r.hit(1, 1, -4, GOLD, rng);
      run(r, 0.12);
      const n = r.build();
      return Array.from(r.position.slice(0, n * 12));
    };
    expect(go()).toEqual(go());
  });
});

describe('ortak enerji shader\'ı', () => {
  it('toplamsal, ton eşlemesiz, derinlik yazmaz; beyaz-mavi çekirdek', () => {
    const m = createEnergyMaterial(SKILL_FX.energy);
    expect(m.blending).toBe(AdditiveBlending);
    expect(m.toneMapped).toBe(false);
    expect(m.depthWrite).toBe(false);
    expect(m.fog).toBe(false);
    const c = m.uniforms.uCore!.value as Color;
    expect(c.b).toBeGreaterThanOrEqual(c.r);
    expect(c.r).toBeGreaterThan(0.6);
    expect(new Color(SKILL_FX.magicColor).b).toBeGreaterThan(new Color(SKILL_FX.magicColor).r);
    expect(ENERGY_FRAG).toContain('uEnergyTime');
    m.dispose();
  });
});

describe('SkillVfx şerit mesh\'i', () => {
  it('yalnız efekt varken görünür (+1 draw call), nadirlik parçacıklarında şerit yok', () => {
    const v = new SkillVfx();
    expect(v.ribbonMesh).not.toBeNull();
    expect(v.ribbonMesh!.visible).toBe(false);
    v.setQuality('low');
    v.cleave(0, 0, 0, 0xff9a3c, 0);
    v.impact(0, 1, -2, 0xb48cff);
    v.update(0.05);
    expect(v.ribbonMesh!.visible).toBe(true);
    expect(v.ribbonQuads).toBeGreaterThan(0);
    expect(v.ribbonMesh!.geometry.drawRange.count).toBe(v.ribbonQuads * 6);
    for (let k = 0; k < 30; k++) v.update(0.05);
    expect(v.ribbonMesh!.visible).toBe(false);
    v.timeScale = 0;
    v.impact(0, 1, -2, 0xb48cff);
    v.update(1);
    v.update(1);
    expect(v.ribbonMesh!.visible).toBe(true); // donmuş: ömür ilerlemez
    v.dispose();
    const plain = new SkillVfx(undefined, 3, false);
    expect(plain.ribbonMesh).toBeNull();
    plain.update(0.1);
    plain.dispose();
  });
});

describe('yetenek vuruşu → ışık patlaması', () => {
  it('CombatView yetenek vuruşunda vfx:flash yayar (aralık sınırlı), şerit mesh kökte', () => {
    const bus = new EventBus<GameEvents>();
    const flashes: number[] = [];
    bus.on('vfx:flash', (p) => flashes.push(p.color));
    const view = new CombatView(ARENA_GRAVEYARD, bus);
    expect(view.root.children).toContain(view.vfx.ribbonMesh);
    bus.emit('combat:spawn', { uid: 5, enemyId: 'skeleton_warrior', slot: 0, maxHp: 10, boss: false });
    for (let k = 0; k < 20; k++) view.update(0.05);
    const hit = (skill: 'cleave' | 'shadowStrike' | 'bloodDrain') =>
      bus.emit('combat:hit', { attacker: HERO_UID, target: 5, amount: 10, crit: false, hp: 5, skill });
    hit('shadowStrike');
    hit('shadowStrike'); // aynı kare → seyreltilir
    expect(flashes.length).toBe(1);
    expect(view.vfx.ribbons!.count('ring')).toBeGreaterThan(0);
    view.update(SKILL_FX.light.minInterval + 0.01);
    hit('cleave');
    expect(flashes.length).toBe(2);
    expect(flashes[1]).toBe(SKILL_FX.arc.color);
    // Normal vuruş: ışık yok.
    view.update(0.2);
    bus.emit('combat:hit', { attacker: HERO_UID, target: 5, amount: 10, crit: true, hp: 4 });
    expect(flashes.length).toBe(2);
    view.dispose();
  });

  it('Arena.flash: low yok; medium/high son görünür ateş ışığını ödünç alır, ışık sayısı değişmez, sonra geri yüklenir', () => {
    const arena = new Arena(ARENA_BOSS);
    arena.setQuality('low');
    expect(arena.flash(0, 1, 0, 0xffffff)).toBe(false);
    expect(arena.flashLight).toBe(-1);
    for (const q of ['medium', 'high'] as const) {
      arena.setQuality(q);
      const n = QUALITY_PRESETS[q].pointLights;
      const visible = () => arena.fireLights.filter((l) => l.visible).length;
      const l = arena.fireLights[n - 1]!;
      const pos = l.position.clone();
      const col = l.color.getHex();
      const before = visible();
      expect(arena.flash(0.5, 1, -2, 0x8844ff)).toBe(true);
      expect(arena.flashLight).toBe(n - 1);
      expect(l.position.x).toBeCloseTo(0.5);
      expect(l.intensity).toBeCloseTo(SKILL_FX.light.intensity);
      expect(visible()).toBe(before);
      arena.update(SKILL_FX.light.life / 2);
      expect(l.intensity).toBeLessThan(SKILL_FX.light.intensity);
      expect(l.intensity).toBeGreaterThan(0);
      arena.update(SKILL_FX.light.life);
      expect(arena.flashLight).toBe(-1);
      expect(l.position.equals(pos)).toBe(true);
      expect(l.color.getHex()).toBe(col);
      expect(visible()).toBe(before);
    }
    // Patlama sürerken kalite düşerse yuva geri yüklenir.
    arena.setQuality('high');
    const l = arena.fireLights[QUALITY_PRESETS.high.pointLights - 1]!;
    const pos = l.position.clone();
    arena.flash(0, 1, 0, 0xffffff);
    arena.setQuality('medium');
    expect(arena.flashLight).toBe(-1);
    expect(l.position.equals(pos)).toBe(true);
    arena.dispose?.();
  });
});
