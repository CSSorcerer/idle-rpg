import { describe, expect, it } from 'vitest';
import { SkinnedMesh, Vector3, type Object3D } from 'three';
import { HERO_KNIGHT, ENEMY_GRAVE_SOLDIER, HUMANOID_DEFS } from '../../src/data/characters';
import {
  buildHumanoid,
  createHumanoid,
  getHumanoidTemplate,
} from '../../src/procgen/humanoid/HumanoidGenerator';
import { BONE_NAMES } from '../../src/procgen/humanoid/skeleton';
import { mulberry32 } from '../../src/core/rng';

function findMesh(o: Object3D): SkinnedMesh {
  let m: SkinnedMesh | null = null;
  o.traverse((c) => {
    if ((c as SkinnedMesh).isSkinnedMesh) m = c as SkinnedMesh;
  });
  if (!m) throw new Error('SkinnedMesh yok');
  return m;
}

describe('mulberry32', () => {
  it('aynı seed aynı diziyi verir', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 5; i++) expect(a.next()).toBe(b.next());
    expect(mulberry32(1).next()).not.toBe(mulberry32(2).next());
  });
});

describe('HumanoidGenerator', () => {
  for (const def of HUMANOID_DEFS) {
    it(`${def.id}: 19 kemik, ≤3 grup, ağırlıklar toplamı 1`, () => {
      const t = buildHumanoid(def, 7);
      expect(t.mesh.skeleton.bones.map((b) => b.name)).toEqual([...BONE_NAMES]);
      expect(t.mesh.geometry.groups.length).toBeGreaterThan(0);
      expect(t.mesh.geometry.groups.length).toBeLessThanOrEqual(3);
      const sw = t.mesh.geometry.getAttribute('skinWeight');
      const si = t.mesh.geometry.getAttribute('skinIndex');
      for (let i = 0; i < sw.count; i++) {
        const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
        expect(sum).toBeCloseTo(1, 5);
        expect(si.getX(i)).toBeLessThan(BONE_NAMES.length);
      }
      // Ayaklar yerde, karakter makul boyda
      const bb = t.mesh.geometry.boundingBox!;
      expect(bb.min.y).toBeGreaterThan(-0.05);
      expect(bb.max.y).toBeGreaterThan(1.5);
      expect(bb.max.y).toBeLessThan(2.4);
    });
  }

  it('üçgen bütçeleri (kahraman 5–12k, düşman 1.5–5k)', () => {
    const hero = buildHumanoid(HERO_KNIGHT, 1).triangles;
    const enemy = buildHumanoid(ENEMY_GRAVE_SOLDIER, 1).triangles;
    expect(hero).toBeGreaterThanOrEqual(5000);
    expect(hero).toBeLessThanOrEqual(12000);
    expect(enemy).toBeGreaterThanOrEqual(1500);
    expect(enemy).toBeLessThanOrEqual(5000);
  });

  it('deterministik: aynı seed aynı geometri, farklı seed farklı (variance > 0)', () => {
    const a = buildHumanoid(ENEMY_GRAVE_SOLDIER, 5).mesh.geometry.getAttribute('position');
    const b = buildHumanoid(ENEMY_GRAVE_SOLDIER, 5).mesh.geometry.getAttribute('position');
    const c = buildHumanoid(ENEMY_GRAVE_SOLDIER, 6).mesh.geometry.getAttribute('position');
    expect(Array.from(a.array)).toEqual(Array.from(b.array));
    expect(Array.from(a.array)).not.toEqual(Array.from(c.array));
  });

  it('önbellek + klon geometri/malzeme paylaşır, iskelet ayrı', () => {
    const t = getHumanoidTemplate(HERO_KNIGHT);
    expect(getHumanoidTemplate(HERO_KNIGHT, 99)).toBe(t); // variance 0 → seed yok sayılır
    const m1 = findMesh(createHumanoid(HERO_KNIGHT));
    const m2 = findMesh(createHumanoid(HERO_KNIGHT));
    expect(m1.geometry).toBe(t.mesh.geometry);
    expect(m2.geometry).toBe(t.mesh.geometry);
    expect(m1.material).toEqual(t.mesh.material);
    expect(m1.skeleton).not.toBe(m2.skeleton);
    expect(m1.skeleton.bones[0]).not.toBe(m2.skeleton.bones[0]);
  });

  it('skinning: kemik dönünce bağlı vertex hareket eder, diğerleri sabit kalır', () => {
    const t = buildHumanoid(HERO_KNIGHT, 0);
    const mesh = t.mesh;
    const g = mesh.geometry;
    const si = g.getAttribute('skinIndex');
    const sw = g.getAttribute('skinWeight');
    const handIdx = BONE_NAMES.indexOf('hand_L');
    const footIdx = BONE_NAMES.indexOf('foot_R');
    let hv = -1;
    let fv = -1;
    for (let i = 0; i < si.count && (hv < 0 || fv < 0); i++) {
      if (si.getX(i) === handIdx && sw.getX(i) === 1) hv = i;
      if (si.getX(i) === footIdx && sw.getX(i) === 1) fv = i;
    }
    expect(hv).toBeGreaterThanOrEqual(0);
    expect(fv).toBeGreaterThanOrEqual(0);
    const pos = g.getAttribute('position');
    const before = (i: number) => new Vector3().fromBufferAttribute(pos, i);
    const skinned = (i: number) => mesh.applyBoneTransform(i, before(i));

    // Bağlama pozunda skinning sonucu = orijinal konum
    expect(skinned(hv).distanceTo(before(hv))).toBeLessThan(1e-5);

    const arm = mesh.skeleton.bones[BONE_NAMES.indexOf('arm_L')]!;
    arm.rotation.z = Math.PI / 2;
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    expect(skinned(hv).distanceTo(before(hv))).toBeGreaterThan(0.3);
    expect(skinned(fv).distanceTo(before(fv))).toBeLessThan(1e-5);
  });

  it('üretim süresi raporlanır (bütçe 50 ms, Node ölçümü bilgi amaçlı)', () => {
    const t = buildHumanoid(HERO_KNIGHT, 3);
    expect(t.buildMs).toBeGreaterThan(0);
    console.log(`hero build ${t.buildMs.toFixed(1)} ms, ${t.triangles} tris`);
  });
});
