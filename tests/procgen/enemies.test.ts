import { describe, expect, it } from 'vitest';
import { Box3, SkinnedMesh, Vector3, type Object3D } from 'three';
import { ENEMY_SKELETON_WARRIOR } from '../../src/data/characters';
import { ENEMY_DIRE_WOLF, QUADRUPED_DEFS } from '../../src/data/creatures';
import { ENEMIES } from '../../src/data/enemies';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
import { WAVE_RULES } from '../../src/data/combat';
import { buildHumanoid, resolveLoadout } from '../../src/procgen/humanoid/HumanoidGenerator';
import { buildQuadrupedTemplate, createQuadruped, getQuadrupedTemplate } from '../../src/procgen/quadruped/QuadrupedGenerator';
import { QUAD_BONE_NAMES } from '../../src/procgen/quadruped/skeleton';
import { QUADRUPED_CLIPS } from '../../src/procgen/anim/quadrupedPoses';
import { expandKeys, getQuadrupedClips } from '../../src/procgen/anim/clipBuilder';
import { RIG_NAME } from '../../src/procgen/skinned';
import { createCharacter } from '../../src/procgen/characters';
import { AnimationController } from '../../src/entities/AnimationController';
import { hashSeed, mulberry32 } from '../../src/core/rng';

function findMesh(o: Object3D): SkinnedMesh {
  let m: SkinnedMesh | null = null;
  o.traverse((c) => {
    if ((c as SkinnedMesh).isSkinnedMesh) m = c as SkinnedMesh;
  });
  if (!m) throw new Error('SkinnedMesh yok');
  return m;
}

/** CPU skinning ile pozlanmış mesh'in sınır kutusu. */
function skinnedBox(root: Object3D): Box3 {
  root.updateMatrixWorld(true);
  const m = findMesh(root);
  m.skeleton.update();
  const box = new Box3();
  const p = new Vector3();
  const n = m.geometry.getAttribute('position').count;
  for (let i = 0; i < n; i += 3) {
    m.getVertexPosition(i, p);
    box.expandByPoint(p.applyMatrix4(m.matrixWorld));
  }
  return box;
}

describe('İskelet savaşçı (humanoid, body: bone)', () => {
  it('üçgen bütçesi 1.5–5k, ≤3 grup', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = buildHumanoid(ENEMY_SKELETON_WARRIOR, seed);
      expect(t.triangles).toBeGreaterThanOrEqual(1500);
      expect(t.triangles).toBeLessThanOrEqual(5000);
      expect(t.mesh.geometry.groups.length).toBeLessThanOrEqual(3);
    }
  });

  it('loadout seed ile değişir ve deterministiktir', () => {
    const pick = (seed: number) => {
      const d = resolveLoadout(ENEMY_SKELETON_WARRIOR, mulberry32(seed));
      return `${d.armor.weapon}|${d.armor.helmet ?? '-'}|${d.armor.shield}|${d.armor.pauldrons ? 'p' : '-'}|${d.palette.cloth}`;
    };
    expect(pick(3)).toBe(pick(3));
    const set = new Set(Array.from({ length: 16 }, (_, i) => pick(i + 1)));
    expect(set.size).toBeGreaterThan(4);
  });

  it('loadout olmayan tanımda rng tüketilmez', () => {
    const r1 = mulberry32(9);
    const r2 = mulberry32(9);
    resolveLoadout({ ...ENEMY_SKELETON_WARRIOR, loadout: undefined } as never, r1);
    expect(r1.next()).toBe(r2.next());
  });
});

describe('QuadrupedGenerator (dire_wolf)', () => {
  for (const def of QUADRUPED_DEFS) {
    it(`${def.id}: 21 kemik, ≤2 grup, ağırlıklar toplamı 1, boyut makul`, () => {
      const t = buildQuadrupedTemplate(def, 3);
      expect(t.mesh.skeleton.bones.map((b) => b.name)).toEqual([...QUAD_BONE_NAMES]);
      expect(t.mesh.geometry.groups.length).toBeLessThanOrEqual(2);
      const sw = t.mesh.geometry.getAttribute('skinWeight');
      const si = t.mesh.geometry.getAttribute('skinIndex');
      for (let i = 0; i < sw.count; i++) {
        expect(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i)).toBeCloseTo(1, 5);
        expect(si.getX(i)).toBeLessThan(QUAD_BONE_NAMES.length);
      }
      const bb = t.mesh.geometry.boundingBox!;
      expect(bb.min.y).toBeGreaterThan(-0.03);
      expect(bb.min.y).toBeLessThan(0.03); // pençeler yerde
      expect(bb.max.y).toBeGreaterThan(0.8);
      expect(bb.max.y).toBeLessThan(1.4);
      expect(bb.max.z - bb.min.z).toBeGreaterThan(1.2); // burun → kuyruk
      expect(t.triangles).toBeGreaterThanOrEqual(1500);
      expect(t.triangles).toBeLessThanOrEqual(5000);
    });
  }

  it('deterministik; farklı seed farklı oran/renk', () => {
    const a = buildQuadrupedTemplate(ENEMY_DIRE_WOLF, 5).mesh.geometry;
    const b = buildQuadrupedTemplate(ENEMY_DIRE_WOLF, 5).mesh.geometry;
    const c = buildQuadrupedTemplate(ENEMY_DIRE_WOLF, 6).mesh.geometry;
    expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array));
    expect(Array.from(a.getAttribute('position').array)).not.toEqual(Array.from(c.getAttribute('position').array));
    expect(hashSeed('dire_wolf')).toBe(hashSeed('dire_wolf'));
  });

  it('önbellek + klon geometri paylaşır, iskelet ayrı', () => {
    const t = getQuadrupedTemplate(ENEMY_DIRE_WOLF, 2);
    expect(getQuadrupedTemplate(ENEMY_DIRE_WOLF, 2)).toBe(t);
    const m1 = findMesh(createQuadruped(ENEMY_DIRE_WOLF, 2));
    const m2 = findMesh(createQuadruped(ENEMY_DIRE_WOLF, 2));
    expect(m1.geometry).toBe(t.mesh.geometry);
    expect(m1.skeleton.bones[0]).not.toBe(m2.skeleton.bones[0]);
  });
});

describe('Dört ayaklı klipleri', () => {
  const set = getQuadrupedClips();

  it('zorunlu klipler (humanoid ile aynı adlar)', () => {
    for (const n of ['Idle', 'Run', 'Attack1', 'Hit', 'Death']) expect(set.clips.has(n)).toBe(true);
    expect(set.defs.get('Death')?.hold).toBe(true);
    expect(getQuadrupedClips()).toBe(set);
  });

  it('track adları iskelette var; döngüler kapalı', () => {
    const wolf = createQuadruped(ENEMY_DIRE_WOLF, 1);
    for (const clip of set.clips.values()) {
      for (const tr of clip.tracks) {
        const [node] = tr.name.split('.');
        expect(node === RIG_NAME || (QUAD_BONE_NAMES as readonly string[]).includes(node!)).toBe(true);
        expect(wolf.getObjectByName(node!)).toBeTruthy();
      }
    }
    for (const d of QUADRUPED_CLIPS.filter((c) => c.loop)) {
      const k = expandKeys(d);
      expect(k[k.length - 1]!.t).toBeCloseTo(d.duration, 6);
      expect(k[k.length - 1]!.bones).toEqual(k[0]!.bones);
    }
  });

  it('pozlar zemine gömülmez (CPU skinning): Idle pençeler yerde, Death yan yatmış', () => {
    const wolf = createQuadruped(ENEMY_DIRE_WOLF, 1);
    const ac = new AnimationController(wolf, set);
    ac.pose('Idle', 0.5);
    const idle = skinnedBox(wolf);
    expect(idle.min.y).toBeGreaterThan(-0.06);
    expect(idle.min.y).toBeLessThan(0.05);
    ac.pose('Death', 1.6);
    const dead = skinnedBox(wolf);
    expect(dead.min.y).toBeGreaterThan(-0.08);
    expect(dead.max.y).toBeLessThan(0.75); // yatıyor
    ac.pose('Attack1', 0.42);
    const lunge = skinnedBox(wolf);
    expect(lunge.max.z).toBeGreaterThan(idle.max.z + 0.2); // ileri atıldı
    ac.dispose();
  });

  it('AnimationController: tek seferlik → Idle, Death kilidi', () => {
    const ac = new AnimationController(createQuadruped(ENEMY_DIRE_WOLF, 1), set);
    ac.play('Attack1');
    for (let i = 0; i < 12; i++) ac.update(0.1);
    expect(ac.clip).toBe('Idle');
    ac.play('Death');
    for (let i = 0; i < 20; i++) ac.update(0.1);
    expect(ac.isLocked).toBe(true);
    expect(ac.play('Hit')).toBe(false);
    ac.revive();
    expect(ac.clip).toBe('Idle');
  });
});

describe('Düşman kaydı + demo kadrosu', () => {
  it('her kayıt createCharacter ile kurulur ve tüm zorunlu klipler bağlanır', () => {
    for (const [id, c] of Object.entries(ENEMIES)) {
      const inst = createCharacter(c, 1);
      expect(inst.object.name).toBe(id);
      const ac = new AnimationController(inst.object, inst.clips);
      for (const n of ['Idle', 'Run', 'Attack1', 'Hit', 'Death']) expect(ac.has(n)).toBe(true);
      ac.dispose();
    }
  });

  it('arena düşman yuvaları dalga kapasitesini karşılar', () => {
    expect(ARENA_GRAVEYARD.layout.enemies.length).toBeGreaterThanOrEqual(WAVE_RULES.maxEnemies);
    for (const id of Object.keys(ENEMIES)) expect(ENEMIES[id as keyof typeof ENEMIES]).toBeTruthy();
  });
});
