import { describe, expect, it } from 'vitest';
import { DirectionalLight, Fog, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { ARENA_BOSS, ARENA_DARK_FOREST, ARENA_DUNGEON, ARENA_GRAVEYARD, ARENAS } from '../../src/data/arenas';
import { Arena } from '../../src/world/Arena';
import { buildEnvScene } from '../../src/procgen/env/envMap';
import type { ArenaDef } from '../../src/data/arenas';

/**
 * Savaş alanı ayak izi (aşama 1 portre ARPG kadrajı): kahraman (r 1.0) + her düşman yuvası (r 0.9) çevresi boş
 * kalmalı. Eski "darkenRadius dışı" kuralı yerine — dar portre kadrajda çerçeve dekoru savaşın yanına yaklaşır.
 */
function outsideBattle(def: ArenaDef, x: number, z: number, margin = 0): boolean {
  const [hx, hz] = def.layout.hero;
  if (Math.hypot(x - hx, z - hz) < 1.0 + margin) return false;
  for (const [ex, ez] of def.layout.enemies) if (Math.hypot(x - ex, z - ez) < 0.9 + margin) return false;
  return true;
}
/** Konumu savaş dışında olması gerekmeyen katmanlar: ritüel çember (savaşın altında, zemin çıkartması). */
const FLOOR_DECALS = new Set(['ritual']);
/** Kül Köyü dekor türleri (aşama 5: blok, ceset, mezar taşı, kalas, iskele). */
const GRAVEYARD_PROPS = ['blocks', 'braziers', 'corpses', 'fireFlames', 'gravestones', 'lightPools', 'pillars', 'planks', 'rocks', 'scaffolds'];
/** Malzeme dizisi (ceset) dahil tüm malzemeler. */
const matsOf = (m: { material: unknown }) => (Array.isArray(m.material) ? m.material : [m.material]) as MeshStandardMaterial[];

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
    expect(arena.props.map((m) => m.name).sort()).toEqual(GRAVEYARD_PROPS);
    for (const im of arena.props) {
      expect(im).toBeInstanceOf(InstancedMesh);
      expect(im.count).toBeGreaterThan(0);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(outsideBattle(def, p.x, p.z)).toBe(true);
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
    const old = [arena.ground.geometry, gmat, gmat.map!, gmat.normalMap!, ...arena.props.flatMap((m) => [...(m.userData['sharedGeometry'] ? [] : [m.geometry]), ...matsOf(m)])];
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
    expect(arena.props.map((m) => m.name).sort()).toEqual(['blocks', 'corpses', 'fireFlames', 'gravestones', 'lightPools', 'rocks', 'roots', 'torches', 'trees']);
    const nmat = arena.ground.material as MeshStandardMaterial;
    expect((nmat.map!.image as { width: number }).width).toBeLessThanOrEqual(512);
    expect(nmat.map).not.toBe(gmat.map);
    // Aynı arena → işlem yok.
    expect(arena.load(ARENA_DARK_FOREST)).toBe(false);
    // Geri dönüş çalışır.
    expect(arena.load(ARENA_GRAVEYARD)).toBe(true);
    expect(arena.props.map((m) => m.name).sort()).toEqual(GRAVEYARD_PROPS);
    let envChildren = 0;
    arena.envRoot.traverse(() => envChildren++);
    // kök + zemin + dekor + atmosfer (yağmur, dalgacık, sıçrama, toz, pus)
    expect(envChildren).toBe(1 + 1 + GRAVEYARD_PROPS.length + 5);
    expect(arena.atmosphere.map((a) => a.name)).toEqual(['atmo_rain', 'atmo_ripple', 'atmo_splash', 'atmo_dust', 'atmo_mist']);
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
        expect(outsideBattle(ARENA_DARK_FOREST, p.x, p.z)).toBe(true);
      }
      if (im.name === 'corpses') continue; // ceset bütçesi ayrı (tests/world/narrative.test.ts)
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

describe('Zindan arenası (Görev 12)', () => {
  const names = ['arches', 'blocks', 'braziers', 'candles', 'chains', 'corpses', 'fireFlames', 'flames', 'lightPools', 'planks', 'rocks', 'scaffolds', 'torches', 'walls'];

  it('orman → zindan: eski dekor dispose, zindan dekoru kurulur, geri dönüşte duvar dokusu GPU kopyası bırakılır', () => {
    const arena = new Arena(ARENA_DARK_FOREST);
    const disposed = new Set<unknown>();
    const watch = (o: { addEventListener(t: 'dispose', f: () => void): void }) => o.addEventListener('dispose', () => disposed.add(o));
    const old = arena.props.flatMap((m) => [...(m.userData['sharedGeometry'] ? [] : [m.geometry]), ...matsOf(m)]);
    old.forEach(watch);
    expect(arena.load(ARENA_DUNGEON)).toBe(true);
    for (const o of old) expect(disposed.has(o)).toBe(true);
    expect(arena.props.map((m) => m.name).sort()).toEqual(names);
    expect((arena.scene.fog as Fog).color.getHex()).toBe(ARENA_DUNGEON.background);
    const dirs: DirectionalLight[] = [];
    arena.scene.traverse((o) => o instanceof DirectionalLight && dirs.push(o));
    expect(dirs).toHaveLength(1); // nokta ışığı eklenmez (ışık bütçesi)
    const walls = arena.props.find((m) => m.name === 'walls')!;
    const wmat = walls.material as MeshStandardMaterial;
    expect((wmat.map!.image as { width: number }).width).toBeLessThanOrEqual(512);
    watch(wmat.map!);
    watch(wmat.normalMap!);
    expect(arena.load(ARENA_GRAVEYARD)).toBe(true);
    expect(disposed.has(wmat.map)).toBe(true);
    expect(disposed.has(wmat.normalMap)).toBe(true);
    arena.dispose();
  });

  it('dekor instanced, savaş alanı dışında, üçgen bütçesi; alevler emissive ve mumlarla aynı yerde', () => {
    const arena = new Arena(ARENA_DUNGEON);
    const m = new Matrix4();
    const m2 = new Matrix4();
    const p = new Vector3();
    for (const im of arena.props) {
      expect(im).toBeInstanceOf(InstancedMesh);
      expect(im.count).toBeGreaterThan(0);
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(outsideBattle(ARENA_DUNGEON, p.x, p.z, 0.4)).toBe(true);
      }
      if (im.name === 'corpses') continue; // ceset bütçesi ayrı (tests/world/narrative.test.ts)
      const tris = im.geometry.attributes.position!.count / 3;
      expect(tris).toBeLessThan(1500);
    }
    const candles = arena.props.find((x) => x.name === 'candles')!;
    const flames = arena.props.find((x) => x.name === 'flames')!;
    expect(flames.count).toBe(candles.count);
    for (let i = 0; i < candles.count; i++) {
      candles.getMatrixAt(i, m);
      flames.getMatrixAt(i, m2);
      expect(m2.equals(m)).toBe(true);
    }
    const fm = flames.material as MeshStandardMaterial;
    expect(fm.emissiveIntensity).toBeGreaterThan(1);
    expect(fm.emissive.getHex()).toBe(ARENA_DUNGEON.props.candles!.flame);
    // Arka duvarda kapı açıklığı boş (koridor derinliği görünür); kapı kemeri ortada.
    const walls = arena.props.find((x) => x.name === 'walls')!;
    const w = ARENA_DUNGEON.props.walls!;
    let back = 0;
    for (let i = 0; i < walls.count; i++) {
      walls.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      if (Math.abs(p.z - (w.back.z - w.thickness / 2)) < 1e-6) {
        back++;
        expect(Math.abs(p.x) - w.segment / 2).toBeGreaterThanOrEqual(w.back.door / 2 - 1e-6);
      }
    }
    expect(back).toBeGreaterThanOrEqual(2);
    const arches = arena.props.find((x) => x.name === 'arches')!;
    arches.getMatrixAt(0, m);
    p.setFromMatrixPosition(m);
    expect(p.x).toBe(0);
    arena.dispose();
  });
});

describe('Boss Arenası (Görev 13)', () => {
  it('zindan → boss arenası: dekor türleri, tek directional; dekor savaş alanı dışında (ritüel çember hariç), ay sisten bağımsız', () => {
    const arena = new Arena(ARENA_DUNGEON);
    arena.load(ARENA_BOSS);
    expect(arena.props.map((m) => m.name).sort()).toEqual([
      'blocks',
      'braziers',
      'candles',
      'corpses',
      'fireFlames',
      'flames',
      'lightPools',
      'monolithRunes',
      'monoliths',
      'moon',
      'moonHalo',
      'ritual',
      'rocks',
    ]);
    let dirs = 0;
    arena.scene.traverse((o) => {
      if (o instanceof DirectionalLight) dirs++;
    });
    expect(dirs).toBe(1);
    const m = new Matrix4();
    const p = new Vector3();
    for (const im of arena.props) {
      expect(im).toBeInstanceOf(InstancedMesh);
      if (FLOOR_DECALS.has(im.name)) continue;
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(outsideBattle(ARENA_BOSS, p.x, p.z)).toBe(true);
      }
      const g = im.geometry;
      if (im.name === 'corpses') continue; // ceset bütçesi ayrı (tests/world/narrative.test.ts)
      const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(tris).toBeLessThan(2500);
    }
    // Ritüel çember savaş alanını (kahraman + tüm yuvalar) çevreler, zeminin hemen üstünde.
    const ring = arena.props.find((x) => x.name === 'ritual')!;
    ring.geometry.computeBoundingBox();
    expect(ring.geometry.boundingBox!.max.y).toBeLessThan(0.05);
    const r = ARENA_BOSS.props.ritual!;
    for (const [x, z] of [ARENA_BOSS.layout.hero, ...ARENA_BOSS.layout.enemies]) expect(Math.hypot(x, z - r.z)).toBeLessThan(r.radius);
    // Ay ve rünler sisten etkilenmez; ay arka planda (−Z, yüksekte).
    for (const n of ['moon', 'moonHalo', 'monolithRunes']) {
      const mat = arena.props.find((x) => x.name === n)!.material as MeshStandardMaterial;
      expect(mat.fog).toBe(false);
    }
    expect(ARENA_BOSS.props.moon!.z).toBeLessThan(-ARENA_BOSS.fog.far);
    // Monolit rünleri taşlarla aynı matris.
    const st = arena.props.find((x) => x.name === 'monoliths')!;
    const ru = arena.props.find((x) => x.name === 'monolithRunes')!;
    const a = new Matrix4();
    const b = new Matrix4();
    for (let i = 0; i < st.count; i++) {
      st.getMatrixAt(i, a);
      ru.getMatrixAt(i, b);
      expect(b.equals(a)).toBe(true);
    }
    arena.dispose();
  });
});
