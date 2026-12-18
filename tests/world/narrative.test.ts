/**
 * Görsel kalite aşama 5: anlatı dekoru (mezar taşı, yontma blok, ahşap iskele, kalas yığını, ceset) + yağmur
 * sıçraması / ıslak zemin dalgacıkları. WebGL gerektirmez (geometri/sayım/izdüşüm).
 */
import { describe, expect, it } from 'vitest';
import { Box3, Color, FrontSide, Matrix4, MeshStandardMaterial, Object3D, PerspectiveCamera, Vector3, type BufferGeometry } from 'three';
import { ARENAS, ARENA_GRAVEYARD, type ArenaDef, type DecorSpot } from '../../src/data/arenas';
import { FALLEN_KNIGHT, HUMANOID_DEFS } from '../../src/data/characters';
import { CameraRig } from '../../src/render/CameraRig';
import { QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { Arena } from '../../src/world/Arena';
import { applyAtmosphereBudget } from '../../src/procgen/env/atmosphere';
import {
  applyMossLayers,
  carvedBlockGeometry,
  decorMatrix,
  gravestoneGeometry,
  plankPileGeometry,
  scaffoldGeometry,
  SCAFFOLD,
} from '../../src/procgen/env/narrative';
import { bakeCorpseGeometry } from '../../src/procgen/env/corpse';

const NARRATIVE = ['gravestones', 'blocks', 'scaffolds', 'planks', 'corpses'] as const;
const tris = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const bbox = (g: BufferGeometry) => {
  g.computeBoundingBox();
  return g.boundingBox!;
};

function spotsOf(def: ArenaDef): { kind: string; sp: DecorSpot }[] {
  const out: { kind: string; sp: DecorSpot }[] = [];
  for (const k of NARRATIVE) for (const sp of def.props[k]?.spots ?? []) out.push({ kind: k, sp });
  return out;
}

/** Savaş ayak izi (tests/world/arena.test.ts ile aynı kural) + pay. */
function outsideBattle(def: ArenaDef, x: number, z: number, margin = 0): boolean {
  const [hx, hz] = def.layout.hero;
  if (Math.hypot(x - hx, z - hz) < 1.0 + margin) return false;
  for (const [ex, ez] of def.layout.enemies) if (Math.hypot(x - ex, z - ez) < 0.9 + margin) return false;
  return true;
}

function frameCamera(def: ArenaDef): PerspectiveCamera {
  const cam = new PerspectiveCamera(def.camera.fov, 412 / 915, 0.1, 80);
  const rig = new CameraRig(cam, def.camera);
  const hero = new Object3D();
  hero.position.set(def.layout.hero[0], 0, def.layout.hero[1]);
  rig.follow(hero);
  cam.updateMatrixWorld();
  return cam;
}

describe('Anlatı dekoru geometrileri (aşama 5)', () => {
  it('mezar taşı: taban y≈0, ~0.8–1 m boy, ön yüz +Z, ucuz', () => {
    const g = gravestoneGeometry(7);
    const b = bbox(g);
    expect(b.min.y).toBeGreaterThan(-0.06);
    expect(b.max.y).toBeGreaterThan(0.75);
    expect(b.max.y).toBeLessThan(1.05);
    expect(b.max.x - b.min.x).toBeLessThan(0.8);
    expect(b.max.z).toBeGreaterThan(0.08); // kabartma haç ön yüzde
    expect(tris(g)).toBeLessThan(600);
  });

  it('yontma blok: birim küp tabanı y=0, pahlı (köşeler içeri çekik), katmanlar: üst yüzde liken/yosun, tabanda koyu', () => {
    const g = carvedBlockGeometry(3);
    const b = bbox(g);
    expect(b.min.y).toBeGreaterThan(-0.05);
    expect(b.max.y).toBeLessThan(1.06);
    // Pah: köşe (0.5, 1, 0.5) civarında köşe yok.
    const p = g.getAttribute('position');
    let corner = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.49 && p.getY(i) > 0.99 && Math.abs(p.getZ(i)) > 0.49) corner++;
    expect(corner).toBe(0);
    const def = { color: 0x5c5a56, moss: 0x3c4422, lichen: 0x8c7a32, amount: 0.9 };
    applyMossLayers(g, def, 4);
    const c = g.getAttribute('color');
    const base = new Color(def.color);
    // Üst yüzlerin ortalaması taban taştan daha "yeşil/sarı" (g − b farkı büyük); alt bant daha koyu.
    let topGB = 0, topN = 0, lowL = 0, lowN = 0, midL = 0, midN = 0;
    for (let i = 0; i + 2 < p.count; i += 3) {
      const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const r = c.getX(i), gg = c.getY(i), bb = c.getZ(i);
      if (y > 0.98) {
        topGB += gg - bb;
        topN++;
      } else if (y < 0.15) {
        lowL += r + gg + bb;
        lowN++;
      } else if (y > 0.45 && y < 0.6) {
        midL += r + gg + bb;
        midN++;
      }
    }
    expect(topGB / topN).toBeGreaterThan(base.g - base.b + 0.01);
    expect(lowL / lowN).toBeLessThan(midL / midN);
    // Deterministik.
    const g2 = applyMossLayers(carvedBlockGeometry(3), def, 4);
    expect(Array.from(g2.getAttribute('color').array)).toEqual(Array.from(c.array));
  });

  it('iskele: döşeme yüksekliğinde kalaslar, merdiven +Z yüzünde yere iner, demir plakalar; üçgen bütçesi', () => {
    const g = scaffoldGeometry(0x4a3a2a, 0x2a2826, 11);
    const b = bbox(g);
    expect(b.min.y).toBeGreaterThan(-0.08);
    expect(b.max.y).toBeGreaterThan(SCAFFOLD.deck + 0.6); // korkuluk direkleri
    expect(b.max.z).toBeGreaterThan(SCAFFOLD.depth / 2 + 0.5); // dayalı merdiven ayağı
    expect(b.max.x - b.min.x).toBeLessThan(SCAFFOLD.width + 0.7);
    expect(tris(g)).toBeLessThan(1500);
    // Renk: ahşap tonları (kırmızı > mavi) + koyu demir.
    const c = g.getAttribute('color');
    let wood = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) > c.getZ(i) * 1.15) wood++;
    expect(wood / c.count).toBeGreaterThan(0.8);
  });

  it('kalas yığını: alçak (≤0.45 m), ~1.7 m uzun, ucuz', () => {
    const g = plankPileGeometry(0x5c4834, 5);
    const b = bbox(g);
    expect(b.max.y).toBeLessThan(0.45);
    expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeGreaterThan(1.3);
    expect(tris(g)).toBeLessThan(400);
  });

  it('yerleşim matrisi: konum/yaw/tilt/ölçek (dizi ölçek dahil)', () => {
    const m = decorMatrix({ x: 1, z: -2, y: 0.5, yaw: 90, tilt: 0, scale: [2, 3, 4] }, new Matrix4());
    const p = new Vector3(0, 1, 1).applyMatrix4(m);
    expect(p.x).toBeCloseTo(1 + 4, 5); // yerel +Z → dünya +X (yaw 90), ölçek z 4
    expect(p.y).toBeCloseTo(0.5 + 3, 5);
    expect(p.z).toBeCloseTo(-2, 5);
  });
});

describe('Ceset (aşama 5)', () => {
  it('ölüm pozunda pişirilmiş statik geometri: yerde yatar, rest/surf/renk öznitelikleri, rün grubu yok, bütçe', () => {
    const g = bakeCorpseGeometry(FALLEN_KNIGHT);
    const b = bbox(g);
    expect(b.min.y).toBeCloseTo(-0.02, 3);
    expect(b.max.y).toBeLessThan(0.75); // ayakta ~1.9 m; yatarken alçak
    expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeGreaterThan(1.3);
    for (const a of ['position', 'normal', 'color', 'surf', 'rest']) expect(g.getAttribute(a), a).toBeTruthy();
    expect(g.getAttribute('skinIndex')).toBeUndefined();
    expect(g.groups.length).toBeGreaterThan(0);
    expect(g.groups.length).toBeLessThanOrEqual(2);
    expect(tris(g)).toBeLessThan(8000);
    // rest = bağlama pozu (ayakta): yükseklik aralığı insan boyu.
    const rest = new Box3().setFromBufferAttribute(g.getAttribute('rest') as never);
    expect(rest.max.y - rest.min.y).toBeGreaterThan(1.6);
    // Önbellekli (arenalar arası paylaşılır).
    expect(bakeCorpseGeometry(FALLEN_KNIGHT)).toBe(g);
    expect(HUMANOID_DEFS).not.toContain(FALLEN_KNIGHT);
  });

  it('malzemeler: karakter yüzeyi klonu, bağlama pozu tanımı (CHAR_REST_ATTR), ön yüz; arena geçişinde malzeme dispose, geometri kalır', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    const corpse = arena.props.find((m) => m.name === 'corpses')!;
    expect(corpse.castShadow).toBe(true);
    const mats = corpse.material as MeshStandardMaterial[];
    const surf = mats.filter((m) => m.userData['decorator'] === 'charSurface');
    expect(surf.length).toBeGreaterThanOrEqual(2);
    for (const m of surf) {
      expect(m.defines?.['CHAR_REST_ATTR']).toBe('');
      expect(m.side).toBe(FrontSide);
    }
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>' };
    surf[0]!.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('vRest = rest;');
    const disposed = new Set<unknown>();
    for (const m of mats) m.addEventListener('dispose', () => disposed.add(m));
    let geoDisposed = false;
    corpse.geometry.addEventListener('dispose', () => (geoDisposed = true));
    arena.load(ARENAS.dungeon!);
    for (const m of mats) expect(disposed.has(m)).toBe(true);
    expect(geoDisposed).toBe(false);
    const again = arena.props.find((m) => m.name === 'corpses')!;
    expect(again.geometry).toBe(corpse.geometry);
    arena.dispose();
  });
});

describe('Anlatı dekoru yerleşimi (aşama 5)', () => {
  it('her arenada: savaş ayak izi dışında (pay 0.3), kadraj kenarında (alt köşe / yan / üst), kısmen ekranda', () => {
    for (const def of Object.values(ARENAS)) {
      const cam = frameCamera(def);
      for (const { kind, sp } of spotsOf(def)) {
        expect(outsideBattle(def, sp.x, sp.z, 0.3), `${def.id} ${kind} (${sp.x}, ${sp.z})`).toBe(true);
        const v = new Vector3(sp.x, 0.3, sp.z).project(cam);
        expect(Math.abs(v.x), `${def.id} ${kind} (${sp.x}, ${sp.z}) ekranda x`).toBeLessThan(1.3);
        expect(Math.abs(v.y), `${def.id} ${kind} (${sp.x}, ${sp.z}) ekranda y`).toBeLessThan(1);
        const edge = Math.abs(v.x) > 0.4 || v.y > 0.3 || v.y < -0.45;
        expect(edge, `${def.id} ${kind} kenarda (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`).toBe(true);
      }
    }
  });

  it('dekor ateş kaynaklarının üstüne binmez (mangal/meşale ≥0.9 m)', () => {
    for (const def of Object.values(ARENAS)) {
      for (const { kind, sp } of spotsOf(def)) {
        for (const f of def.props.fires?.spots ?? []) {
          if (f.kind === 'glow') continue;
          expect(Math.hypot(sp.x - f.x, sp.z - f.z), `${def.id} ${kind}`).toBeGreaterThan(0.9);
        }
      }
    }
  });

  it('tür başına tek InstancedMesh (low draw call ölçülü): Kül Köyü 5 tür, ceset ≤2 grup', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    const names = arena.props.map((m) => m.name);
    for (const k of NARRATIVE) expect(names.filter((n) => n === k)).toHaveLength(1);
    const ext = NARRATIVE.reduce((s, k) => {
      const m = arena.props.find((x) => x.name === k)!;
      return s + (Array.isArray(m.material) ? m.geometry.groups.length : 1);
    }, 0);
    expect(ext).toBeLessThanOrEqual(6);
    // İskele + kalas aynı ahşap malzemesi.
    expect(arena.props.find((m) => m.name === 'scaffolds')!.material).toBe(arena.props.find((m) => m.name === 'planks')!.material);
    arena.dispose();
  });
});

describe('Yağmur sıçraması + ıslak zemin dalgacıkları (aşama 5)', () => {
  it('Kül Köyü: sıçrama + dalgacık alanı zeminde; kalite bütçesi örnek sayısını ölçekler; döngü hızı uniform', () => {
    const arena = new Arena(ARENA_GRAVEYARD);
    for (const kind of ['splash', 'ripple'] as const) {
      const def = ARENA_GRAVEYARD.atmosphere!.particles.find((p) => p.kind === kind)!;
      expect(def.offset[1]).toBeLessThan(0.05);
      expect(def.rate).toBeGreaterThan(0);
      const m = arena.atmosphere.find((a) => a.name === `atmo_${kind}`)!;
      expect(m.material.defines![kind === 'splash' ? 'KIND_SPLASH' : 'KIND_RIPPLE']).toBe('');
      expect(m.material.uniforms['uRate']!.value).toBe(def.rate);
      expect(m.material.vertexShader).toContain('floor(ph)');
      expect(applyAtmosphereBudget(m, QUALITY_PRESETS.low.particleBudget, 0)).toBe(Math.floor(def.count * 0.4));
      expect(applyAtmosphereBudget(m, QUALITY_PRESETS.high.particleBudget, 2)).toBe(def.count);
    }
    arena.dispose();
  });
});
