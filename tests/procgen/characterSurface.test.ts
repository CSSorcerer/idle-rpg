import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, CylinderGeometry, MeshStandardMaterial, ShaderLib, SphereGeometry, Vector3 } from 'three';
import { HERO_KNIGHT, ENEMY_GRAVE_SOLDIER, ENEMY_SKELETON_WARRIOR } from '../../src/data/characters';
import { ENEMY_DIRE_WOLF } from '../../src/data/creatures';
import { CHARACTER_RIM_UNITS, CHARACTER_SURFACE } from '../../src/data/presentation';
import { ENEMIES } from '../../src/data/enemies';
import { buildHumanoid } from '../../src/procgen/humanoid/HumanoidGenerator';
import { buildQuadrupedTemplate } from '../../src/procgen/quadruped/QuadrupedGenerator';
import { BONE_NAMES } from '../../src/procgen/humanoid/skeleton';
import { edgeMask } from '../../src/procgen/skinned';
import { normalize } from '../../src/procgen/geom';
import { CHAR_SURFACE_UNIFORMS, SURF, setCharacterSurfaceDetail } from '../../src/procgen/characterSurface';
import { cloneCharacterMaterial, rimTintOf, setRimTint } from '../../src/procgen/materials';
import { QUALITY_PRESETS } from '../../src/render/QualitySettings';
import type { HumanoidDef } from '../../src/procgen/humanoid/types';

function edges(g: ReturnType<typeof normalize>): Float32Array {
  const out = new Float32Array(g.getAttribute('position').count);
  edgeMask(g, 0, out);
  return out;
}

function kinds(def: HumanoidDef): Set<number> {
  const s = buildHumanoid(def, 1).mesh.geometry.getAttribute('surf');
  const out = new Set<number>();
  for (let i = 0; i < s.count; i++) out.add(s.getX(i));
  return out;
}

const fakeShader = () => ({
  uniforms: {} as Record<string, { value: unknown }>,
  vertexShader: ShaderLib.standard.vertexShader,
  fragmentShader: ShaderLib.standard.fragmentShader,
});

describe('Görsel kalite aşama 4: katmanlı karakter yüzeyi', () => {
  it('kenar ölçüsü: düzgün küre 0, kutu köşeleri keskin, açık silindir ucu 1, taban değeri korunur', () => {
    const sphere = edges(normalize(new SphereGeometry(1, 12, 8)));
    expect(Math.max(...sphere)).toBeLessThan(0.05);
    const box = edges(normalize(new BoxGeometry(1, 1, 1)));
    expect(Math.min(...box)).toBeGreaterThan(0.5);
    const open = normalize(new CylinderGeometry(1, 1, 2, 12, 4, true));
    const e = edges(open);
    const pos = open.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(Math.abs(pos.getY(i)) - 1) < 1e-6) expect(e[i]).toBe(1);
      else expect(e[i]).toBeLessThan(0.05);
    }
    const out = new Float32Array(pos.count);
    edgeMask(open, 0.6, out);
    expect(Math.min(...out)).toBeCloseTo(0.6, 5);
  });

  it('kahraman: surf özniteliği (tür + kenar) tüm köşelerde; kumaş/deri/ten/metal/süs/zincir ayrı', () => {
    const g = buildHumanoid(HERO_KNIGHT, 1).mesh.geometry;
    const s = g.getAttribute('surf');
    expect(s.itemSize).toBe(2);
    expect(s.count).toBe(g.getAttribute('position').count);
    let open = 0;
    for (let i = 0; i < s.count; i++) {
      expect(s.getY(i)).toBeGreaterThanOrEqual(0);
      expect(s.getY(i)).toBeLessThanOrEqual(1);
      if (s.getY(i) === 1) open++;
    }
    expect(open).toBeGreaterThan(100); // omuzluk/eldiven/etek/pelerin kenarları
    const k = kinds(HERO_KNIGHT);
    for (const want of [SURF.cloth, SURF.leather, SURF.skin, SURF.metal, SURF.trim, SURF.mail, SURF.plain]) expect(k.has(want)).toBe(true);
    for (const x of k) expect(x).toBeLessThan(CHARACTER_SURFACE.roughness.length);
  });

  it('düşmanlar: iskelet/mezar askeri kemik, kurt kürk + kemik; tür dizileri eşit uzunlukta', () => {
    expect(kinds(ENEMY_SKELETON_WARRIOR).has(SURF.bone)).toBe(true);
    expect(kinds(ENEMY_GRAVE_SOLDIER).has(SURF.bone)).toBe(true);
    expect(kinds(ENEMY_GRAVE_SOLDIER).has(SURF.skin)).toBe(false);
    const w = buildQuadrupedTemplate(ENEMY_DIRE_WOLF, 1).mesh.geometry.getAttribute('surf');
    const wk = new Set<number>();
    for (let i = 0; i < w.count; i++) wk.add(w.getX(i));
    expect(wk.has(SURF.fur)).toBe(true);
    expect(wk.has(SURF.bone)).toBe(true);
    expect(CHARACTER_SURFACE.metalness.length).toBe(CHARACTER_SURFACE.roughness.length);
    expect(Object.keys(SURF).length).toBe(CHARACTER_SURFACE.roughness.length);
  });

  it('kahraman silueti: pelerin arkada aşağı iner, etek kalça altında; bütçe 5–12k, ≤3 draw call', () => {
    const withAll = buildHumanoid(HERO_KNIGHT, 1);
    const plain = buildHumanoid({ ...HERO_KNIGHT, id: 'hero_plain', armor: { ...HERO_KNIGHT.armor, cape: undefined, skirt: undefined, baldric: false, pouches: 0, gorget: false, lames: 0 } }, 1);
    const a = new Box3().setFromBufferAttribute(withAll.mesh.geometry.getAttribute('position') as never);
    const b = new Box3().setFromBufferAttribute(plain.mesh.geometry.getAttribute('position') as never);
    expect(a.min.z).toBeLessThan(b.min.z - 0.05); // pelerin sırtın arkasında
    expect(withAll.triangles).toBeGreaterThan(plain.triangles);
    expect(withAll.triangles).toBeLessThanOrEqual(12000);
    expect(withAll.mesh.geometry.groups.length).toBeLessThanOrEqual(3);
    // Pelerin/etek köşeleri omurga zincirine (göğüs/omurga/kalça/uyluk) bağlı, ağırlık toplamı 1.
    const pos = withAll.mesh.geometry.getAttribute('position');
    const si = withAll.mesh.geometry.getAttribute('skinIndex');
    const sw = withAll.mesh.geometry.getAttribute('skinWeight');
    const allowed = new Set(['chest', 'spine', 'hips', 'thigh_L', 'thigh_R'].map((n) => BONE_NAMES.indexOf(n as never)));
    const p = new Vector3();
    let capeVerts = 0;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (p.z < b.min.z - 0.02) {
        capeVerts++;
        expect(allowed.has(si.getX(i))).toBe(true);
        expect(sw.getX(i) + sw.getY(i)).toBeCloseTo(1, 5);
      }
    }
    expect(capeVerts).toBeGreaterThan(20);
  });

  it('malzeme: yüzey + kenar ışığı enjeksiyonu (klonda da), kalite uniform\'u paylaşılır, kenar ışığı tonu malzeme başına', () => {
    const mats = buildHumanoid(HERO_KNIGHT, 1).mesh.material as MeshStandardMaterial[];
    for (const m of [mats[0]!, mats[1]!, cloneCharacterMaterial(mats[1]!)]) {
      const sh = fakeShader();
      m.onBeforeCompile(sh as never, null as never);
      expect(sh.vertexShader).toContain('attribute vec2 surf');
      expect(sh.vertexShader).toContain('vRest = position');
      expect(sh.fragmentShader).toContain('roughnessFactor = clamp(sRough');
      expect(sh.fragmentShader).toContain('metalnessFactor = sMetal');
      expect(sh.fragmentShader).toContain('uRimTint');
      expect(sh.uniforms['uCharDetail']).toBe(CHAR_SURFACE_UNIFORMS.uCharDetail);
      expect(sh.uniforms['uRimTint']).toBe(rimTintOf(m));
      expect(m.customProgramCacheKey()).toBe('charSurface');
    }
    const clone = cloneCharacterMaterial(mats[0]!);
    setRimTint([clone], 0xffffff, 2);
    expect(rimTintOf(clone).value.r).toBeCloseTo(2, 5);
    expect(rimTintOf(clone)).not.toBe(rimTintOf(mats[0]!));
  });

  it('kalite: characterDetail low kapalı (uniform 0), medium/high açık', () => {
    setCharacterSurfaceDetail(QUALITY_PRESETS.low.characterDetail);
    expect(CHAR_SURFACE_UNIFORMS.uCharDetail.value).toBe(0);
    setCharacterSurfaceDetail(QUALITY_PRESETS.high.characterDetail);
    expect(CHAR_SURFACE_UNIFORMS.uCharDetail.value).toBe(1);
  });

  it('kenar ışığı ayarı: kahraman + her düşman için tanımlı, koyu siluetler iskeletten güçlü', () => {
    expect(CHARACTER_RIM_UNITS['hero']).toBeDefined();
    for (const id of Object.keys(ENEMIES)) expect(CHARACTER_RIM_UNITS[id]).toBeDefined();
    expect(CHARACTER_RIM_UNITS['grave_soldier']!.scale).toBeGreaterThan(CHARACTER_RIM_UNITS['skeleton_warrior']!.scale);
    expect(CHARACTER_RIM_UNITS['dire_wolf']!.scale).toBeGreaterThan(CHARACTER_RIM_UNITS['skeleton_warrior']!.scale);
  });
});
