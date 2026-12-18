/**
 * Düşmüş savaşçı cesedi (Görsel kalite aşama 5): humanoid üreteciyle (`buildHumanoid`, önbelleksiz) model kurulur,
 * `Death` klibinin son karesinde (sırt üstü yatış) poz verilir ve kemik dönüşümleri CPU'da köşelere uygulanarak
 * **statik** geometriye pişirilir (iskelet/skinning yok → sıradan InstancedMesh, gölge geçişi ucuz). Malzeme:
 * aşama 4 `characterSurface` gövde/metal/rün malzemelerinin klonu; desen/kir bağlama pozu konumundan (`rest`
 * özniteliği, `CHAR_REST_ATTR`) okunur — yoksa yatan beden boydan boya "ayak kiri" alırdı. Kenar ışığı kısık.
 */
import {
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  FrontSide,
  InstancedMesh,
  LoopOnce,
  Vector3,
  type Material,
  type MeshStandardMaterial,
} from 'three';
import type { HumanoidDef } from '../humanoid/types';
import { buildHumanoid } from '../humanoid/HumanoidGenerator';
import { getHumanoidClips } from '../anim/clipBuilder';
import { cloneCharacterMaterial, setRimTint } from '../materials';

/** Pişirilmiş ceset önbelleği (tanım kimliği → geometri + şablon malzemeleri; arenalar arası paylaşılır, dispose edilmez). */
const cache = new Map<string, { geometry: BufferGeometry; materials: Material[] }>();

/** Kalkık uzuv/silah bastırma: bu yükseklik (m) üstü × k. */
const SQUASH = { from: 0.42, k: 0.35 } as const;

const _a = new Vector3();
const _b = new Vector3();

/** Ölüm pozunda statik geometri (taban y≈0, yerel uzay). Gruplar = humanoid malzeme yuvaları. */
export function bakeCorpseGeometry(def: HumanoidDef): BufferGeometry {
  return bake(def).geometry;
}

function bake(def: HumanoidDef): { geometry: BufferGeometry; materials: Material[] } {
  const hit = cache.get(def.id);
  if (hit) return hit;
  const t = buildHumanoid(def, 0);
  const mesh = t.mesh;
  const clip = getHumanoidClips().clips.get('Death');
  if (clip) {
    const mixer = new AnimationMixer(t.root);
    const act = mixer.clipAction(clip);
    act.setLoop(LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
    mixer.update(clip.duration - 1e-3);
  }
  t.root.updateMatrixWorld(true);
  const src = mesh.geometry;
  const pos = src.attributes.position as BufferAttribute;
  const nrm = src.attributes.normal as BufferAttribute;
  const n = pos.count;
  const outPos = new Float32Array(n * 3);
  const outNrm = new Float32Array(n * 3);
  let minY = Infinity;
  for (let i = 0; i < n; i++) {
    _a.fromBufferAttribute(pos, i);
    _b.fromBufferAttribute(nrm, i).multiplyScalar(0.01).add(_a);
    mesh.applyBoneTransform(i, _a);
    mesh.applyBoneTransform(i, _b);
    _b.sub(_a).normalize();
    outPos.set([_a.x, _a.y, _a.z], i * 3);
    outNrm.set([_b.x, _b.y, _b.z], i * 3);
    if (_a.y < minY) minY = _a.y;
  }
  // Zemine oturt (2 cm gömülü: yere yığılmış ağırlık hissi, ince parçalar zemin altında kaybolur).
  // Ölüm pozunda kalkık kalan el/kalkan/kılıç (≤ ~0.95 m) yere doğru yumuşak bastırılır: `SQUASH.from` üstü
  // `SQUASH.k` ile ezilir (normal ters dönüşümle düzeltilir) → silahlar bedenin yanında yatar gibi okunur.
  for (let i = 1; i < outPos.length; i += 3) {
    const y = outPos[i]! - minY - 0.02;
    if (y > SQUASH.from) {
      outPos[i] = SQUASH.from + (y - SQUASH.from) * SQUASH.k;
      _b.set(outNrm[i - 1]!, outNrm[i]! / SQUASH.k, outNrm[i + 1]!).normalize();
      outNrm.set([_b.x, _b.y, _b.z], i - 1);
    } else outPos[i] = y;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(outPos, 3));
  g.setAttribute('normal', new BufferAttribute(outNrm, 3));
  g.setAttribute('rest', pos.clone());
  for (const name of ['color', 'surf']) {
    const a = src.getAttribute(name);
    if (a) g.setAttribute(name, (a as BufferAttribute).clone());
  }
  // Rün yuvası (parlayan süs) cesette yok: o grubun üçgenleri atlanır → en çok 2 draw call (gövde + metal).
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const keep = src.groups.filter((gr) => !mats[gr.materialIndex ?? 0]?.name.startsWith('char_rune'));
  if (src.index) {
    const idx = src.index;
    const parts: number[] = [];
    for (const gr of keep) {
      g.addGroup(parts.length, gr.count, gr.materialIndex);
      for (let k = 0; k < gr.count; k++) parts.push(idx.getX(gr.start + k));
    }
    g.setIndex(parts);
  } else for (const gr of keep) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.computeBoundingSphere();
  src.dispose();
  const out = { geometry: g, materials: Array.isArray(mesh.material) ? mesh.material : [mesh.material] };
  cache.set(def.id, out);
  return out;
}

/**
 * Ceset InstancedMesh'i (malzemeler klon → arena geçişinde güvenle dispose; geometri önbellekte paylaşılır,
 * `userData.sharedGeometry`). `rim` = kenar ışığı tonu × ölçek (düşmanlardan sönük).
 */
export function createCorpseMesh(def: HumanoidDef, rim: { tint: number; scale: number }, count: number): InstancedMesh {
  const t = buildMaterialsFor(def);
  const im = new InstancedMesh(bakeCorpseGeometry(def), t, count);
  im.name = 'corpses';
  im.userData['sharedGeometry'] = true;
  setRimTint(t, rim.tint, rim.scale);
  return im;
}

/** Humanoid malzeme yuvalarının (gövde/metal/rün) klonları + bağlama pozu desen tanımı. */
function buildMaterialsFor(def: HumanoidDef): Material[] {
  return bake(def).materials.map((m) => {
    const c = cloneCharacterMaterial(m) as MeshStandardMaterial;
    c.side = FrontSide; // statik ceset arka yüz gerektirmez (dolum maliyeti)
    if (c.userData['decorator']) c.defines = { ...(c.defines ?? {}), CHAR_REST_ATTR: '' };
    c.name = `${m.name}_corpse`;
    return c;
  });
}
