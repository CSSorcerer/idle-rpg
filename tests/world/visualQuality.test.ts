/**
 * Görsel kalite aşama 1: portre ARPG kadrajı okunabilirliği, ateş ışıkları + atmosfer kalite bütçeleri,
 * taş dekor katmanları, kenar ışığı. WebGL gerektirmez (izdüşüm/sayım/veri).
 */
import { describe, expect, it } from 'vitest';
import { Box3, SkinnedMesh, BoxGeometry, BufferAttribute, Color, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Vector3, type Texture } from 'three';
import { ARENAS, ARENA_BOSS, ARENA_DUNGEON, ARENA_GRAVEYARD, CAMERA_RIG_DEFAULT, type ArenaDef } from '../../src/data/arenas';
import { BOSS_ARENA_ZONE, ZONES } from '../../src/data/zones';
import { COMBAT_VIEW } from '../../src/data/presentation';
import { CameraRig } from '../../src/render/CameraRig';
import { MAX_POINT_LIGHTS, QUALITY_LEVELS, QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { Arena } from '../../src/world/Arena';
import { FIRE_UNIFORMS } from '../../src/procgen/env/fire';
import { ATMO_UNIFORMS, applyAtmosphereBudget, createAtmosphere } from '../../src/procgen/env/atmosphere';
import { applyStoneLayers } from '../../src/procgen/env/stoneLayers';
import { RIM_UNIFORMS } from '../../src/procgen/materials';
import { BOSS_ASH_CROWN } from '../../src/data/bosses';
import { getBossTemplate } from '../../src/procgen/boss/BossGenerator';
import { createCharacter } from '../../src/procgen/characters';
import { ENEMIES } from '../../src/data/enemies';
import { AnimationController } from '../../src/entities/AnimationController';

/** Portre telefon (412×915 CSS px). HUD üstte ~%14, alt menü ~%7 → güvenli NDC y bandı. */
const ASPECT = 412 / 915;
const SAFE = { xMax: 0.95, yMin: -0.86, yMax: 0.74 };
/** Bölge boss'ları (humanoid varyantları) ölçek 1 boyu ≈ 2.35 m (kask/taç dahil üst sınır). */
const BOSS_HEIGHT = 2.35;
/** Kül Tacı (aşama 2 yeniden yapım): üretilen modelin bağlama pozu tepe noktası (boynuz uçları). */
const ASH_CROWN_HEIGHT = new Box3().setFromObject(getBossTemplate(BOSS_ASH_CROWN).root).max.y;

function frameCamera(def: ArenaDef): PerspectiveCamera {
  const cam = new PerspectiveCamera(def.camera.fov, ASPECT, 0.1, 80);
  const rig = new CameraRig(cam, def.camera);
  const hero = new Object3D();
  hero.position.set(def.layout.hero[0], 0, def.layout.hero[1]);
  rig.follow(hero);
  cam.updateMatrixWorld();
  return cam;
}

const ndc = (cam: PerspectiveCamera, x: number, y: number, z: number) => new Vector3(x, y, z).project(cam);
const inSafe = (v: Vector3) => Math.abs(v.x) <= SAFE.xMax && v.y >= SAFE.yMin && v.y <= SAFE.yMax;

describe('Kamera kadrajı (portre ARPG, aşama 1)', () => {
  it('varsayılan kamera yüksek/eğik: ~45–60° eğim, kahraman alt yarıda', () => {
    const [, oy, oz] = CAMERA_RIG_DEFAULT.offset;
    const [, ly, lz] = CAMERA_RIG_DEFAULT.lookOffset;
    const pitch = (Math.atan2(oy - ly, oz - lz) * 180) / Math.PI;
    expect(pitch).toBeGreaterThanOrEqual(45);
    expect(pitch).toBeLessThanOrEqual(60);
    const cam = frameCamera(ARENA_GRAVEYARD);
    const [hx, hz] = ARENA_GRAVEYARD.layout.hero;
    expect(ndc(cam, hx, 0, hz).y).toBeLessThan(0);
  });

  it('her arenada kahraman (ayak + baş) ve 6 düşman yuvası (genişlik payıyla) HUD/menü dışında, ekranda', () => {
    for (const def of Object.values(ARENAS)) {
      const cam = frameCamera(def);
      const [hx, hz] = def.layout.hero;
      for (const y of [0, 1.9]) expect(inSafe(ndc(cam, hx, y, hz)), `${def.id} kahraman y=${y}`).toBe(true);
      for (const [x, z] of def.layout.enemies) {
        for (const y of [0, 1.9]) {
          const v = ndc(cam, x + Math.sign(x) * 0.45, y, z);
          expect(inSafe(v), `${def.id} yuva ${x},${z} y=${y} → ${v.x.toFixed(2)},${v.y.toFixed(2)}`).toBe(true);
        }
      }
      // Kahraman okunur boyda: ekran boyunun ≥ %10'u.
      const hh = ndc(cam, hx, 1.9, hz).y - ndc(cam, hx, 0, hz).y;
      expect(hh / 2).toBeGreaterThan(0.1);
    }
  });

  it('bölge bossları kendi arenasında ve Kül Tacı Boss Arenası\'nda baştan ayağa kadrajda; Kül Tacı kahramanın ≥2.5 katı', () => {
    type View = { scale: number; back?: number };
    const cases: [ArenaDef, View, number][] = ZONES.map((z) => [ARENAS[z.arena], z.boss.view, BOSS_HEIGHT] as [ArenaDef, View, number]);
    expect(ASH_CROWN_HEIGHT).toBeGreaterThan(2.4);
    for (const [def, view, height] of cases) {
      const cam = frameCamera(def);
      const [x, sz] = def.layout.enemies[0]!;
      const z = sz - (view.back ?? COMBAT_VIEW.boss.backOffset);
      const top = ndc(cam, x, height * view.scale, z);
      const foot = ndc(cam, x, 0, z);
      expect(inSafe(top), `${def.id} boss başı ${top.y.toFixed(2)}`).toBe(true);
      expect(inSafe(foot), `${def.id} boss ayağı`).toBe(true);
    }
    // Kül Tacı (aşama 2): gerçek Idle pozu (kambur duruş, boynuzlar) CPU skinning ile, CombatView yerleşimiyle
    // izdüşürülür — boynuz uçları HUD'un altında, ayaklar menünün üstünde.
    {
      const cam = frameCamera(ARENA_BOSS);
      const [x, sz] = ARENA_BOSS.layout.enemies[0]!;
      const z = sz - BOSS_ARENA_ZONE.boss.view.back!;
      const inst = createCharacter(ENEMIES.ash_crown);
      const o = inst.object;
      o.position.set(x, 0, z);
      o.scale.setScalar(BOSS_ARENA_ZONE.boss.view.scale);
      o.rotation.set(0, Math.atan2(ARENA_BOSS.layout.hero[0] - x, ARENA_BOSS.layout.hero[1] - z), 0);
      const ac = new AnimationController(o, inst.clips);
      let mesh: SkinnedMesh | null = null;
      o.traverse((c) => {
        if ((c as SkinnedMesh).isSkinnedMesh) mesh = c as SkinnedMesh;
      });
      const m = mesh! as SkinnedMesh;
      const p = new Vector3();
      let top = -Infinity;
      let bottom = Infinity;
      for (const at of [0, 0.75, 1.5, 2.25]) {
        ac.pose('Idle', at);
        o.updateMatrixWorld(true);
        m.skeleton.update();
        const n = m.geometry.getAttribute('position').count;
        for (let i = 0; i < n; i += 3) {
          m.getVertexPosition(i, p);
          p.applyMatrix4(m.matrixWorld).project(cam);
          top = Math.max(top, p.y);
          bottom = Math.min(bottom, p.y);
        }
      }
      ac.dispose();
      expect(top, `Kül Tacı tepe ${top.toFixed(2)}`).toBeLessThanOrEqual(SAFE.yMax);
      expect(bottom, `Kül Tacı alt ${bottom.toFixed(2)}`).toBeGreaterThanOrEqual(SAFE.yMin);
    }
    expect((ASH_CROWN_HEIGHT * BOSS_ARENA_ZONE.boss.view.scale) / 1.9).toBeGreaterThan(2.5);
    // Boss arenada ekranın yarısından fazlasını dikey kaplar (arka plan varlığı).
    const cam = frameCamera(ARENA_BOSS);
    const z = ARENA_BOSS.layout.enemies[0]![1] - BOSS_ARENA_ZONE.boss.view.back!;
    const span = ndc(cam, 0, ASH_CROWN_HEIGHT * BOSS_ARENA_ZONE.boss.view.scale, z).y - ndc(cam, 0, 0, z).y;
    expect(span / 2).toBeGreaterThan(0.4);
  });
});

describe('Kalite ön ayarları (aşama 1)', () => {
  it('low ucuz (nokta ışığı/derecelendirme/pus yok), bütçeler seviyeyle azalmaz', () => {
    const low = QUALITY_PRESETS.low;
    expect(low.pointLights).toBe(0);
    expect(low.grade).toBe(false);
    expect(low.mistLayers).toBe(0);
    expect(low.surfaceMaps).toBe(false);
    expect(QUALITY_PRESETS.high.surfaceMaps).toBe(true);
    for (let i = 1; i < QUALITY_LEVELS.length; i++) {
      const a = QUALITY_PRESETS[QUALITY_LEVELS[i - 1]!];
      const b = QUALITY_PRESETS[QUALITY_LEVELS[i]!];
      expect(b.pointLights).toBeGreaterThanOrEqual(a.pointLights);
      expect(b.mistLayers).toBeGreaterThanOrEqual(a.mistLayers);
      expect(b.particleBudget).toBeGreaterThanOrEqual(a.particleBudget);
    }
    expect(MAX_POINT_LIGHTS).toBe(QUALITY_PRESETS.high.pointLights);
    expect(MAX_POINT_LIGHTS).toBeLessThanOrEqual(4);
  });
});

describe('Ateş ışıkları (aşama 1)', () => {
  const lights = (a: Arena) => {
    const out: PointLight[] = [];
    a.scene.traverse((o) => o instanceof PointLight && out.push(o));
    return out;
  };

  it('ışık sayısı sabit (bölge geçişinde shader yeniden derlenmez); görünür = kalite bütçesi; fazlası şiddet 0', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    const before = lights(arena);
    expect(before).toHaveLength(MAX_POINT_LIGHTS);
    for (const q of QUALITY_LEVELS) {
      arena.setQuality(q);
      expect(before.filter((l) => l.visible)).toHaveLength(QUALITY_PRESETS[q].pointLights);
      expect(arena.activeFireLights).toBe(Math.min(QUALITY_PRESETS[q].pointLights, ARENA_GRAVEYARD.props.fires!.spots.length));
    }
    for (const def of [ARENA_DUNGEON, ARENA_BOSS, ARENA_GRAVEYARD]) {
      arena.load(def);
      expect(lights(arena)).toEqual(before);
      const spots = def.props.fires?.spots ?? [];
      arena.fireLights.forEach((l, i) => {
        if (i >= spots.length) expect(l.intensity).toBe(0);
        else expect(l.intensity).toBeGreaterThan(0);
      });
    }
    arena.dispose();
  });

  it('titreşim: şiddet taban ±flicker içinde, zamanla değişir; paylaşılan alev zamanı ilerler', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    arena.setQuality('high');
    const f = ARENA_GRAVEYARD.props.fires!;
    const seen = new Set<number>();
    const t0 = FIRE_UNIFORMS.uFireTime.value;
    for (let i = 0; i < 30; i++) {
      arena.update(1 / 30);
      const l = arena.fireLights[0]!;
      expect(l.intensity).toBeGreaterThanOrEqual(f.intensity * (1 - f.flicker) - 1e-6);
      expect(l.intensity).toBeLessThanOrEqual(f.intensity * (1 + f.flicker) + 1e-6);
      seen.add(Math.round(l.intensity * 1000));
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(FIRE_UNIFORMS.uFireTime.value).toBeGreaterThan(t0);
    expect(ATMO_UNIFORMS.uAtmoTime.value).toBe(FIRE_UNIFORMS.uFireTime.value);
    arena.dispose();
  });

  it('kaynaklar savaş alanı dışında ve kadraj kenarında; havuz sayısı = görünür kaynak + havuzlu mum', () => {
    for (const def of Object.values(ARENAS)) {
      const f = def.props.fires;
      expect(f, def.id).toBeTruthy();
      expect(f!.spots.length).toBeGreaterThanOrEqual(2);
      for (const sp of f!.spots) {
        if (sp.kind === 'glow') continue;
        const [hx, hz] = def.layout.hero;
        expect(Math.hypot(sp.x - hx, sp.z - hz), `${def.id} kahramana`).toBeGreaterThan(1.5);
        for (const [ex, ez] of def.layout.enemies) expect(Math.hypot(sp.x - ex, sp.z - ez), `${def.id} yuva`).toBeGreaterThan(1.3);
      }
      const arena = new Arena(def);
      const pools = arena.props.find((m) => m.name === 'lightPools')!;
      const candles = def.props.candles;
      const expected = f!.spots.filter((s) => s.kind !== 'glow').length + (candles?.pool ? candles.count : 0);
      expect(pools.count, def.id).toBe(expected);
      const flames = arena.props.find((m) => m.name === 'fireFlames')!;
      expect(flames.count).toBe(f!.spots.filter((s) => s.kind !== 'glow').length);
      arena.dispose();
    }
  });

  it('kenar ışığı rengi arena tanımından (boss arenası daha güçlü soğuk kenar)', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    const g = RIM_UNIFORMS.uRimColor.value.clone();
    arena.load(ARENA_BOSS);
    const b = RIM_UNIFORMS.uRimColor.value.clone();
    expect(b.equals(g)).toBe(false);
    const want = new Color(ARENA_BOSS.rim!.color).multiplyScalar(ARENA_BOSS.rim!.intensity);
    expect(b.r).toBeCloseTo(want.r, 5);
    expect(b.b).toBeGreaterThan(b.r);
    arena.dispose();
  });
});

describe('Yüzey haritaları (ORM) kalite bütçesi (aşama 1)', () => {
  it('low: zemin + zindan duvarı AO/pürüzlülük haritasız (sabit kuru pürüzlülük); medium/high: ORM; geçişte ORM dispose', () => {
    const arena = new Arena(ARENA_DUNGEON);
    const walls = () => arena.props.find((m) => m.name === 'walls')!.material as MeshStandardMaterial;
    const ground = () => arena.ground.material as MeshStandardMaterial;
    for (const q of QUALITY_LEVELS) {
      arena.setQuality(q);
      for (const m of [ground(), walls()]) {
        const orm = m.userData['orm'] as Texture;
        expect(orm).toBeTruthy();
        if (QUALITY_PRESETS[q].surfaceMaps) {
          expect(m.roughnessMap).toBe(orm);
          expect(m.aoMap).toBe(orm);
          expect(m.roughness).toBe(1);
        } else {
          expect(m.roughnessMap).toBeNull();
          expect(m.aoMap).toBeNull();
          expect(m.roughness).toBeLessThan(1);
        }
      }
    }
    // low'dayken bölge değişse bile ORM GPU kopyası bırakılır.
    arena.setQuality('low');
    const orm = ground().userData['orm'] as Texture;
    let freed = false;
    orm.addEventListener('dispose', () => (freed = true));
    arena.load(ARENA_GRAVEYARD);
    expect(freed).toBe(true);
    expect(ground().roughnessMap).toBeNull();
    arena.dispose();
  });
});

describe('Atmosfer (aşama 1)', () => {
  it('her arenada parçacık + pus; kalite bütçesi örnek sayısını ölçekler (low pus yok), yeniden kurulum yok', () => {
    for (const def of Object.values(ARENAS)) {
      const layers = createAtmosphere(def.atmosphere, def.seed);
      expect(layers.length, def.id).toBeGreaterThanOrEqual(2);
      expect(layers.some((m) => m.userData['mist'])).toBe(true);
      for (const q of QUALITY_LEVELS) {
        const p = QUALITY_PRESETS[q];
        for (const m of layers) {
          const geo = m.geometry;
          const n = applyAtmosphereBudget(m, p.particleBudget, p.mistLayers);
          const cap = m.userData['capacity'] as number;
          expect(geo.instanceCount).toBe(n);
          if (m.userData['mist']) expect(n).toBe(Math.min(cap, p.mistLayers));
          else expect(n).toBe(Math.floor(cap * p.particleBudget));
          expect(m.visible).toBe(n > 0);
          expect(m.geometry).toBe(geo);
          expect(m.frustumCulled).toBe(false);
        }
      }
      // Parçacık bütçesi high'da makul (mobil): toplam ≤ 1200 örnek.
      const total = layers.filter((m) => !m.userData['mist']).reduce((s, m) => s + (m.userData['capacity'] as number), 0);
      expect(total).toBeLessThanOrEqual(1200);
      for (const m of layers) {
        m.geometry.dispose();
        m.material.dispose();
      }
    }
  });

  it('bölge geçişinde atmosfer geometri/malzemesi dispose edilir, odak uniform\'u setFocus ile izlenir', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    arena.setQuality('low');
    const old = arena.atmosphere.flatMap((m) => [m.geometry, m.material]);
    const disposed = new Set<unknown>();
    for (const o of old) o.addEventListener('dispose', () => disposed.add(o));
    arena.load(ARENA_BOSS);
    for (const o of old) expect(disposed.has(o)).toBe(true);
    // Yeni arenaya kalite bütçesi uygulanmış (low: pus yok).
    const mist = arena.atmosphere.find((m) => m.userData['mist'])!;
    expect(mist.visible).toBe(false);
    arena.setFocus(new Vector3(1, 0, -2));
    expect(ATMO_UNIFORMS.uFocus.value.toArray()).toEqual([1, 0, -2]);
    arena.dispose();
  });
});

describe('Taş dekor katmanları (aşama 1)', () => {
  it('yüz başına renk; taban koyu, yukarı bakan yüzlerde liken; deterministik', () => {
    const def = { lichen: 0xc8a020, amount: 0.9, ao: 0.6 };
    const make = () => applyStoneLayers(new BoxGeometry(1, 2, 1, 2, 4, 2).toNonIndexed(), 0x606060, def, 5);
    const g = make();
    const col = g.getAttribute('color') as BufferAttribute;
    const pos = g.getAttribute('position') as BufferAttribute;
    expect(col.count).toBe(pos.count);
    let lowSum = 0;
    let lowN = 0;
    let highSum = 0;
    let highN = 0;
    let topYellow = 0;
    for (let i = 0; i < col.count; i += 3) {
      // Üç köşe aynı renk (düz gölgeli yüz).
      expect(col.getX(i + 1)).toBe(col.getX(i));
      expect(col.getZ(i + 2)).toBe(col.getZ(i));
      const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const l = col.getX(i) + col.getY(i) + col.getZ(i);
      if (y < -0.7) {
        lowSum += l;
        lowN++;
      } else if (y > 0.7 && y < 0.99) {
        highSum += l;
        highN++;
      }
      if (y > 0.99 && col.getX(i) > col.getZ(i) * 1.3) topYellow++;
    }
    expect(lowSum / lowN).toBeLessThan(highSum / highN);
    expect(topYellow).toBeGreaterThan(0);
    expect(Array.from(make().getAttribute('color').array)).toEqual(Array.from(col.array));
  });
});
