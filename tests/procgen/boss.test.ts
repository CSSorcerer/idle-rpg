import { describe, expect, it } from 'vitest';
import { Box3, MeshStandardMaterial, ShaderLib, SkinnedMesh, Vector3, type Object3D } from 'three';
import { BOSS_SURFACE_UNIFORMS, setBossSurfaceDetail } from '../../src/procgen/boss/bossMaterials';
import { cloneCharacterMaterial } from '../../src/procgen/materials';
import { QUALITY_PRESETS } from '../../src/render/QualitySettings';
import { BOSS_ASH_CROWN } from '../../src/data/bosses';
import { ENEMIES } from '../../src/data/enemies';
import { buildBoss, createBoss, getBossTemplate } from '../../src/procgen/boss/BossGenerator';
import { BONE_NAMES } from '../../src/procgen/humanoid/skeleton';
import { BOSS_CLIPS } from '../../src/procgen/anim/bossPoses';
import { getBossClips } from '../../src/procgen/anim/clipBuilder';
import { RIG_NAME } from '../../src/procgen/skinned';
import { createCharacter } from '../../src/procgen/characters';
import { AnimationController } from '../../src/entities/AnimationController';
import { BOSS_ARENA_ZONE } from '../../src/data/zones';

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
  for (let i = 0; i < n; i += 2) {
    m.getVertexPosition(i, p);
    box.expandByPoint(p.applyMatrix4(m.matrixWorld));
  }
  return box;
}

describe('Kül Tacı (büyük boss üreteci)', () => {
  it('19 kemik, ≤3 grup, üçgen bütçesi 15–30k, boynuz ucu ~2.5–3.1 m, deterministik', () => {
    const t = buildBoss(BOSS_ASH_CROWN);
    expect(t.mesh.skeleton.bones.length).toBe(BONE_NAMES.length);
    expect(t.mesh.geometry.groups.length).toBeLessThanOrEqual(3);
    expect(t.triangles).toBeGreaterThan(15000);
    expect(t.triangles).toBeLessThan(30000);
    // Bağlama pozunda satır yere doğru uzanır (dinlenme pozunda yerde değil) → boy = tepe noktası.
    const box = new Box3().setFromObject(t.root);
    expect(box.max.y).toBeGreaterThan(2.5);
    expect(box.max.y).toBeLessThan(3.1);
    const t2 = buildBoss(BOSS_ASH_CROWN);
    expect(t2.triangles).toBe(t.triangles);
    const a = t.mesh.geometry.getAttribute('position').array;
    const b = t2.mesh.geometry.getAttribute('position').array;
    expect(Array.from(a.slice(0, 600))).toEqual(Array.from(b.slice(0, 600)));
    // Skin ağırlık toplamı 1.
    const sw = t.mesh.geometry.getAttribute('skinWeight');
    for (let i = 0; i < sw.count; i += 97) expect(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i)).toBeCloseTo(1, 5);
    // Rün (kor) malzemesi var: gözler, ağız, taç halkası, göğüs yarığı, satır ağzı.
    expect(t.mesh.geometry.groups.length).toBe(3);
  });

  it('kor derisi: köşe başına ember maskesi, deri malzemesi faz parlamasına dahil, klonda shader zinciri korunur', () => {
    const t = getBossTemplate(BOSS_ASH_CROWN);
    const g = t.mesh.geometry;
    const em = g.getAttribute('ember');
    expect(em).toBeDefined();
    let lo = 1;
    let hi = 0;
    for (let i = 0; i < em.count; i++) {
      lo = Math.min(lo, em.getX(i));
      hi = Math.max(hi, em.getX(i));
    }
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThanOrEqual(1);
    expect(hi).toBeGreaterThan(0.8); // göğüs yarığı çevresi / önkollar
    const mats = t.mesh.material as MeshStandardMaterial[];
    const skin = mats[0]!;
    // CombatView faz parlaması `char_rune*` adlı malzemelerin emissiveIntensity'sini çarpar → deri çatlakları da.
    expect(skin.name.startsWith('char_rune')).toBe(true);
    expect(skin.emissiveIntensity).toBe(BOSS_ASH_CROWN.surface.ember);
    const fake = () => ({ uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader });
    const check = (m: MeshStandardMaterial): void => {
      const sh = fake();
      m.onBeforeCompile(sh as never, null as never);
      expect(sh.vertexShader).toContain('vRest = position');
      expect(sh.fragmentShader).toContain('bnoise');
      expect(sh.fragmentShader).toContain('uRimColor');
      expect(sh.uniforms['uSurfDetail']).toBe(BOSS_SURFACE_UNIFORMS.uSurfDetail);
      // Kor çarpanı emissive'in hemen ardında, kenar ışığından önce (kenar ışığı çatlak maskesiyle sönmez).
      const f = sh.fragmentShader;
      expect(f.indexOf('totalEmissiveRadiance *= crack')).toBeLessThan(f.indexOf('rimNV'));
    };
    check(skin);
    check(cloneCharacterMaterial(skin));
  });

  it('yüzey detayı kaliteye bağlı: low kapalı, medium/high açık (CombatView.setQuality)', () => {
    expect(QUALITY_PRESETS.low.characterDetail).toBe(false);
    expect(QUALITY_PRESETS.medium.characterDetail).toBe(true);
    expect(QUALITY_PRESETS.high.characterDetail).toBe(true);
    setBossSurfaceDetail(false);
    expect(BOSS_SURFACE_UNIFORMS.uSurfDetail.value).toBe(0);
    setBossSurfaceDetail(true);
    expect(BOSS_SURFACE_UNIFORMS.uSurfDetail.value).toBe(1);
  });

  it('önbellek + klon: geometri paylaşılır, iskelet ayrı', () => {
    const t = getBossTemplate(BOSS_ASH_CROWN);
    expect(getBossTemplate(BOSS_ASH_CROWN)).toBe(t);
    const a = findMesh(createBoss(BOSS_ASH_CROWN));
    const b = findMesh(createBoss(BOSS_ASH_CROWN));
    expect(a.geometry).toBe(b.geometry);
    expect(a.skeleton).not.toBe(b.skeleton);
  });

  it('klipler: zorunlu adlar + Attack2/PhaseChange, track adları iskelette, Death hold, impact < süre', () => {
    const set = getBossClips();
    for (const n of ['Idle', 'Run', 'Attack1', 'Attack2', 'Hit', 'PhaseChange', 'Death']) expect(set.clips.has(n)).toBe(true);
    expect(set.defs.get('Death')?.hold).toBe(true);
    for (const d of BOSS_CLIPS) if (d.impact !== undefined) expect(d.impact).toBeLessThan(d.duration);
    const obj = createBoss(BOSS_ASH_CROWN);
    const names = new Set<string>();
    obj.traverse((o) => names.add(o.name));
    for (const clip of set.clips.values()) {
      for (const tr of clip.tracks) {
        const node = tr.name.split('.')[0]!;
        expect(names.has(node) || node === RIG_NAME).toBe(true);
      }
    }
    // Sim windup'larıyla uyum: Attack1 vuruşu ≈ taban windup, Attack2 vuruşu ≈ ağır vuruş windup'ı.
    const heavy = BOSS_ARENA_ZONE.boss.phases.map((p) => p.heavy!.windupMs / 1000);
    for (const w of heavy) expect(Math.abs(set.defs.get('Attack2')!.impact! - w)).toBeLessThan(0.1);
    // PhaseChange ≈ kükreme süresi.
    for (const p of BOSS_ARENA_ZONE.boss.phases) expect(Math.abs(set.defs.get('PhaseChange')!.duration - p.roarMs / 1000)).toBeLessThan(0.15);
  });

  it('pozlar zemine gömülmez (CPU skinning): Idle ayaklar yerde, Death dizüstü çökmüş, Attack2 öne eğik', () => {
    const inst = createCharacter(ENEMIES.ash_crown);
    const ac = new AnimationController(inst.object, inst.clips);
    ac.pose('Idle', 0.7);
    const idle = skinnedBox(inst.object);
    expect(idle.min.y).toBeGreaterThan(-0.1);
    expect(idle.min.y).toBeLessThan(0.08);
    ac.pose('Death', 1.8);
    const dead = skinnedBox(inst.object);
    expect(dead.min.y).toBeGreaterThan(-0.12);
    expect(dead.max.y).toBeLessThan(idle.max.y * 0.8);
    ac.pose('PhaseChange', 0.55);
    const roar = skinnedBox(inst.object);
    expect(roar.max.x - roar.min.x).toBeGreaterThan(idle.max.x - idle.min.x);
    ac.pose('Attack2', 0.95);
    expect(skinnedBox(inst.object).min.y).toBeGreaterThan(-0.15);
    ac.dispose();
  });

  it('AnimationController: Attack2/PhaseChange tek seferlik → Idle, Death kilidi', () => {
    const inst = createCharacter(ENEMIES.ash_crown);
    const ac = new AnimationController(inst.object, inst.clips);
    ac.play('PhaseChange');
    expect(ac.clip).toBe('PhaseChange');
    for (let i = 0; i < 20; i++) ac.update(0.1);
    expect(ac.clip).toBe('Idle');
    ac.playSynced('Attack2', 0.95);
    expect(ac.clip).toBe('Attack2');
    ac.play('Death');
    for (let i = 0; i < 30; i++) ac.update(0.1);
    expect(ac.isLocked).toBe(true);
    ac.dispose();
  });
});
