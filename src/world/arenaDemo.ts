/**
 * GEÇİCİ arena demosu (Görev 3/3b): kahraman + düşman kadrosunu (`def.demoRoster`) arenaya dizer ve
 * AnimationController'larla basit bir vuruş döngüsü oynatır; düşmanlar sırayla karşı saldırır. Görev 4'te savaş sim'i (src/sim) bu sürücünün yerini alır; render sim'i okuyacak.
 * Debug: `?anim=<Klip>&at=<sn>` tüm karakterleri o karede dondurur.
 */
import type { Object3D } from 'three';
import type { ArenaDef } from '../data/arenas';
import { HERO_KNIGHT } from '../data/characters';
import { ENEMIES } from '../data/enemies';
import { createCharacter } from '../procgen/characters';
import { createHumanoid } from '../procgen/humanoid/HumanoidGenerator';
import { AnimationController } from '../entities/AnimationController';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';

/** Demo zamanlaması (sn) ve sarsıntı şiddetleri. */
const DEMO = {
  attackEvery: 2.4,
  /** Attack1 içinde vuruş anı (klipte kılıcın indiği an). */
  impactAt: 0.42,
  killEvery: 4,
  reviveAfter: 3.2,
  hitShake: 0.28,
  killShake: 0.55,
  /** Kahraman saldırısından sonra düşman karşı saldırısının gecikmesi ve vuruş anı (Attack1 içinde). */
  counterDelay: 1.2,
  counterImpactAt: 0.5,
  heroHitShake: 0.18,
} as const;

export interface ArenaDemo {
  hero: Object3D;
  enemies: Object3D[];
  anims: AnimationController[];
  update(dt: number): void;
}

export function createArenaDemo(def: ArenaDef, bus: EventBus<GameEvents>, params: URLSearchParams): ArenaDemo {
  const hero = createHumanoid(HERO_KNIGHT);
  hero.name = 'hero';
  hero.position.set(def.layout.hero[0], 0, def.layout.hero[1]);
  const insts = def.layout.enemies.map((_, i) => createCharacter(ENEMIES[def.demoRoster[i % def.demoRoster.length]!], i + 1));
  const enemies = def.layout.enemies.map(([x, z], i) => {
    const e = insts[i]!.object;
    e.name = `enemy_${i}`;
    e.position.set(x, 0, z);
    e.rotation.y = Math.atan2(hero.position.x - x, hero.position.z - z);
    return e;
  });
  // Kahraman düşman grubunun ortasına bakar.
  let cx = 0;
  let cz = 0;
  for (const e of enemies) {
    cx += e.position.x / enemies.length;
    cz += e.position.z / enemies.length;
  }
  hero.rotation.y = Math.atan2(cx - hero.position.x, cz - hero.position.z);

  const heroAc = new AnimationController(hero);
  const enemyAcs = enemies.map((e, i) => new AnimationController(e, insts[i]!.clips));
  const anims = [heroAc, ...enemyAcs];

  const forced = params.get('anim');
  const frozen = forced !== null && heroAc.has(forced);
  if (frozen) {
    const at = Number(params.get('at') ?? 0);
    for (const a of anims) a.pose(forced, Number.isFinite(at) ? at : 0);
  }

  let t = 0;
  let nextAttack = 0.8;
  let impactAt = -1;
  let target = 0;
  let hits = 0;
  let nextCounter = 0.8 + DEMO.counterDelay;
  let counterImpact = -1;
  let attacker = 0;
  const deadUntil = enemies.map(() => -1);

  return {
    hero,
    enemies,
    anims,
    update(dt: number): void {
      if (frozen) return;
      t += dt;
      for (let i = 0; i < enemyAcs.length; i++) {
        const d = deadUntil[i]!;
        if (d > 0 && t >= d) {
          deadUntil[i] = -1;
          enemyAcs[i]!.revive();
        }
      }
      if (t >= nextAttack) {
        nextAttack += DEMO.attackEvery;
        heroAc.play('Attack1');
        impactAt = t + DEMO.impactAt;
      }
      if (impactAt > 0 && t >= impactAt) {
        impactAt = -1;
        // Sıradaki canlı düşman.
        for (let k = 0; k < enemyAcs.length; k++) {
          const i = (target + k) % enemyAcs.length;
          const ac = enemyAcs[i]!;
          if (ac.isLocked) continue;
          target = i + 1;
          if (++hits % DEMO.killEvery === 0) {
            ac.play('Death');
            deadUntil[i] = t + DEMO.reviveAfter;
            bus.emit('camera:shake', { strength: DEMO.killShake });
          } else {
            ac.play('Hit');
            bus.emit('camera:shake', { strength: DEMO.hitShake });
          }
          break;
        }
      }
      // Düşman karşı saldırısı (sırayla canlı olan).
      if (t >= nextCounter) {
        nextCounter += DEMO.attackEvery;
        for (let k = 0; k < enemyAcs.length; k++) {
          const i = (attacker + k) % enemyAcs.length;
          if (enemyAcs[i]!.isLocked) continue;
          attacker = i + 1;
          enemyAcs[i]!.play('Attack1');
          counterImpact = t + DEMO.counterImpactAt;
          break;
        }
      }
      if (counterImpact > 0 && t >= counterImpact) {
        counterImpact = -1;
        if (heroAc.clip !== 'Attack1') heroAc.play('Hit');
        bus.emit('camera:shake', { strength: DEMO.heroHitShake });
      }
      for (const a of anims) a.update(dt);
    },
  };
}
