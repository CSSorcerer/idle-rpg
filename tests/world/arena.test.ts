import { describe, expect, it } from 'vitest';
import { DirectionalLight, Fog, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { ARENA_DARK_FOREST, ARENA_GRAVEYARD, ARENAS } from '../../src/data/arenas';
import { Arena } from '../../src/world/Arena';
import { buildEnvScene } from '../../src/procgen/env/envMap';

describe('Arena', () => {
  const arena = new Arena(ARENA_GRAVEYARD);
  const def = ARENA_GRAVEYARD;

  it('tek directional + hemisfer, sis, zemin gölge alır, doku ≤512', () => {
    const dirs: DirectionalLight[] = [];
    arena.scene.traverse((o) => o instanceof DirectionalLight && dirs.push(o));
    expect(dirs.length).toBe(1);
    expect(arena.scene.fog).toBeInstanceOf(Fog);
    expect(arena.ground.receiveShadow).toBe(true);
    const mat = arena.ground.material as MeshStandardMaterial;
    expect((mat.map?.image as { width: number }).width).toBeLessThanOrEqual(512);
    expect(mat.normalMap).toBeTruthy();
    expect(arena.envMap).toBeNull(); // renderer verilmedi
  });

  it('gölge kamerası sıkı ve odağı izler (texel hizalı)', () => {
    const sc = arena.sun.shadow.camera;
    expect(sc.right - sc.left).toBeLessThanOrEqual(12);
    const texel = (2 * def.sun.shadowExtent) / (arena.sun.shadow.mapSize.x || 1024);
    for (const f of [new Vector3(0, 0, 0), new Vector3(3.3, 0, -2.1), new Vector3(3.3 + texel * 0.3, 0, -2.1)]) {
      arena.setFocus(f);
      expect(arena.sun.target.position.distanceTo(f)).toBeLessThan(texel);
      const d = arena.sun.position.clone().sub(arena.sun.target.position);
      expect(d.y).toBeGreaterThan(0);
    }
  });

  it('dekor instanced (tür başına tek mesh) ve savaş alanının dışında', () => {
    const m = new Matrix4();
    const p = new Vector3();
    expect(arena.props.map((m) => m.name).sort()).toEqual(['pillars', 'rocks']);
    for (const im of arena.props) {
      expect(im).toBeInstanceOf(InstancedMesh);
      expect(im.count).toBeGreaterThan(0);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(def.ground.darkenRadius);
      }
    }
  });

  it('düzen: kahraman ve düşmanlar zemin/gölge kamerası içinde', () => {
    const pts = [def.layout.hero, ...def.layout.enemies];
    for (const [x, z] of pts) {
      expect(Math.abs(x - def.layout.hero[0])).toBeLessThan(def.sun.shadowExtent);
      expect(Math.abs(z - def.layout.hero[1])).toBeLessThan(def.sun.shadowExtent);
    }
  });

  it('ortam sahnesi: gökyüzü + paneller', () => {
    const s = buildEnvScene(def.env);
    expect(s.children.length).toBe(1 + def.env.panels.length);
  });
});

describe('Arena geçişi (Görev 11)', () => {
  it('load: eski zemin/dekor/doku dispose, yeni ortam kurulur, karakterler sahnede kalır', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    const keep = new Object3D();
    arena.scene.add(keep);
    const disposed = new Set<unknown>();
    const watch = (o: { addEventListener(t: 'dispose', f: () => void): void }) => o.addEventListener('dispose', () => disposed.add(o));
    const gmat = arena.ground.material as MeshStandardMaterial;
    const old = [arena.ground.geometry, gmat, gmat.map!, gmat.normalMap!, ...arena.props.flatMap((m) => [m.geometry, m.material as MeshStandardMaterial])];
    old.forEach(watch);
    const oldGround = arena.ground;
    const sun = arena.sun;

    expect(arena.load(ARENA_DARK_FOREST)).toBe(true);
    for (const o of old) expect(disposed.has(o)).toBe(true);
    expect(oldGround.parent).toBeNull();
    expect(arena.def).toBe(ARENA_DARK_FOREST);
    expect(keep.parent).toBe(arena.scene);
    // Tek ışık seti korunur (renderer gölge kaydı geçerli kalır).
    const dirs: DirectionalLight[] = [];
    arena.scene.traverse((o) => o instanceof DirectionalLight && dirs.push(o));
    expect(dirs).toEqual([sun]);
    expect((arena.scene.fog as Fog).color.getHex()).toBe(ARENA_DARK_FOREST.background);
    expect((arena.scene.fog as Fog).far).toBe(ARENA_DARK_FOREST.fog.far);
    expect(sun.color.getHex()).toBe(ARENA_DARK_FOREST.sun.color);
    expect(arena.props.map((m) => m.name).sort()).toEqual(['rocks', 'roots', 'trees']);
    const nmat = arena.ground.material as MeshStandardMaterial;
    expect((nmat.map!.image as { width: number }).width).toBeLessThanOrEqual(512);
    expect(nmat.map).not.toBe(gmat.map);
    // Aynı arena → işlem yok.
    expect(arena.load(ARENA_DARK_FOREST)).toBe(false);
    // Geri dönüş çalışır.
    expect(arena.load(ARENA_GRAVEYARD)).toBe(true);
    expect(arena.props.map((m) => m.name).sort()).toEqual(['pillars', 'rocks']);
    let envChildren = 0;
    arena.envRoot.traverse(() => envChildren++);
    expect(envChildren).toBe(1 + 1 + 2); // kök + zemin + 2 dekor
    arena.dispose();
  });

  it('orman dekoru: instanced, savaş alanı dışında, ağaç/kök üçgen bütçesi', () => {
    const arena = new Arena(ARENA_DARK_FOREST);
    const m = new Matrix4();
    const p = new Vector3();
    for (const im of arena.props) {
      expect(im).toBeInstanceOf(InstancedMesh);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(ARENA_DARK_FOREST.ground.darkenRadius);
      }
      const tris = im.geometry.attributes.position!.count / 3;
      expect(tris).toBeLessThan(1500);
    }
    arena.dispose();
  });

  it('tüm arenalar: düzen aynı (CombatView yuvaları), doku ≤512, kamera tanımlı', () => {
    for (const a of Object.values(ARENAS)) {
      expect(a.layout).toBe(ARENA_GRAVEYARD.layout);
      expect(a.ground.texture.size).toBeLessThanOrEqual(512);
      expect(a.camera.fov).toBeGreaterThan(20);
    }
  });
});
