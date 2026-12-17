import { describe, expect, it } from 'vitest';
import { Quaternion, type Bone, type Object3D } from 'three';
import { HUMANOID_DEFS } from '../../src/data/characters';
import { createHumanoid } from '../../src/procgen/humanoid/HumanoidGenerator';
import { BONE_NAMES, RIG_NAME } from '../../src/procgen/humanoid/skeleton';
import { HUMANOID_CLIPS } from '../../src/procgen/anim/humanoidPoses';
import { buildClip, expandKeys, getHumanoidClips } from '../../src/procgen/anim/clipBuilder';
import { AnimationController } from '../../src/entities/AnimationController';

const REQUIRED = ['Idle', 'Run', 'Attack1', 'Hit', 'Death', 'Skill1', 'Skill2', 'Skill3'];
const NODES = new Set<string>([...BONE_NAMES, RIG_NAME]);

function bone(o: Object3D, name: string): Bone {
  const b = o.getObjectByName(name);
  if (!b) throw new Error(name);
  return b as Bone;
}

describe('humanoid klipleri', () => {
  const { clips, defs } = getHumanoidClips();

  it('zorunlu klipler var, süreler veriyle aynı', () => {
    for (const n of REQUIRED) expect(clips.has(n)).toBe(true);
    for (const d of HUMANOID_CLIPS) {
      const c = clips.get(d.name);
      expect(c?.duration).toBeCloseTo(d.duration, 6);
      expect(d.duration).toBeGreaterThan(0.2);
      expect(d.duration).toBeLessThan(3);
    }
  });

  it('track adları iskelette/humanoidde var ve hepsi beklenen özellik', () => {
    const hero = createHumanoid(HUMANOID_DEFS[0]!);
    for (const c of clips.values()) {
      expect(c.tracks.length).toBeGreaterThan(5);
      for (const t of c.tracks) {
        const [node, prop] = t.name.split('.');
        expect(NODES.has(node!), t.name).toBe(true);
        expect(hero.getObjectByName(node!), t.name).toBeTruthy();
        expect(['quaternion', 'position']).toContain(prop);
        // Tüm anahtarlar [0, süre] içinde.
        expect(t.times[0]).toBe(0);
        expect(t.times[t.times.length - 1]!).toBeLessThanOrEqual(c.duration + 1e-5);
      }
    }
  });

  it('kuaterniyonlar birim; döngülü kliplerde son kare = ilk kare', () => {
    for (const c of clips.values()) {
      const loop = defs.get(c.name)!.loop;
      for (const t of c.tracks) {
        const v = t.values;
        const s = t.getValueSize();
        if (s === 4) {
          for (let i = 0; i < v.length; i += 4) {
            expect(Math.hypot(v[i]!, v[i + 1]!, v[i + 2]!, v[i + 3]!)).toBeCloseTo(1, 5);
          }
        }
        if (loop) {
          expect(t.times[t.times.length - 1]).toBeCloseTo(c.duration, 5);
          for (let k = 0; k < s; k++) expect(v[v.length - s + k]).toBeCloseTo(v[k]!, 6);
        }
      }
    }
  });

  it('mirrorHalf: ikinci yarı sol/sağ aynalı', () => {
    const run = HUMANOID_CLIPS.find((d) => d.name === 'Run')!;
    const keys = expandKeys(run);
    const half = keys.find((k) => Math.abs(k.t - run.duration / 2) < 1e-9)!;
    expect(half.bones.thigh_R).toEqual(run.keys[0]!.bones.thigh_L);
    expect(half.bones.hips![1]).toBe(-run.keys[0]!.bones.hips![1]);
  });

  it('klipler önbellekli ve deterministik', () => {
    expect(getHumanoidClips().clips.get('Run')).toBe(clips.get('Run'));
    const a = buildClip(HUMANOID_CLIPS[0]!);
    const b = buildClip(HUMANOID_CLIPS[0]!);
    expect(Array.from(a.tracks[0]!.values)).toEqual(Array.from(b.tracks[0]!.values));
  });
});

describe('AnimationController', () => {
  const make = () => {
    const root = createHumanoid(HUMANOID_DEFS[0]!);
    return { root, ac: new AnimationController(root) };
  };

  it('Idle ile başlar ve kemikleri hareket ettirir', () => {
    const { root, ac } = make();
    expect(ac.clip).toBe('Idle');
    ac.update(0.5);
    const q = bone(root, 'shin_L').quaternion;
    expect(q.angleTo(new Quaternion())).toBeGreaterThan(0.1);
  });

  it('tek seferlik klip bitince taban klibe döner', () => {
    const { ac } = make();
    const dur = getHumanoidClips().clips.get('Attack1')!.duration;
    expect(ac.play('Attack1')).toBe(true);
    expect(ac.clip).toBe('Attack1');
    for (let t = 0; t < dur + 0.1; t += 1 / 30) ac.update(1 / 30);
    expect(ac.clip).toBe('Idle');
    ac.setBase('Run');
    expect(ac.clip).toBe('Run');
    ac.play('Hit');
    for (let t = 0; t < 1; t += 1 / 30) ac.update(1 / 30);
    expect(ac.clip).toBe('Run');
  });

  it('Death son karede kalır ve kilitler; revive açar', () => {
    const { root, ac } = make();
    ac.play('Death');
    for (let t = 0; t < 3; t += 1 / 30) ac.update(1 / 30);
    expect(ac.clip).toBe('Death');
    expect(ac.play('Hit')).toBe(false);
    // Yerde yatıyor: rig ~-90° X.
    const rig = root.getObjectByName(RIG_NAME)!;
    expect(rig.quaternion.angleTo(new Quaternion())).toBeGreaterThan(1.4);
    ac.revive(0);
    ac.update(0.1);
    expect(ac.clip).toBe('Idle');
    expect(rig.quaternion.angleTo(new Quaternion())).toBeLessThan(0.05);
  });

  it('klip nesneleri karakterler arasında paylaşılır', () => {
    const a = make().ac;
    const b = make().ac;
    const clipA = a.mixer.existingAction(getHumanoidClips().clips.get('Run')!)!.getClip();
    const clipB = b.mixer.existingAction(getHumanoidClips().clips.get('Run')!)!.getClip();
    expect(clipA).toBe(clipB);
  });
});
