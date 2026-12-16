import { describe, expect, it } from 'vitest';
import { DirectionalLight, Fog, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { ARENA_GRAVEYARD } from '../../src/data/arenas';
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
    for (const im of [arena.props.rocks, arena.props.pillars]) {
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
