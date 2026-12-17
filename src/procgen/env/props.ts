/**
 * Arena dekoru: kaya, kırık sütun (+ Görev 11: ağaç, kök) geometrileri ve bunları halka üzerinde dağıtan
 * InstancedMesh'ler. Her tür tek draw call (ART_ASSETS §5).
 */
import {
  BufferAttribute,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import type { ArenaDef } from '../../data/arenas';
import { PeriodicValueNoise } from '../textures/noise';
import { rootGeometry, treeGeometry } from './trees';

/** Gürültüyle ezilmiş, alt yüzü düzleştirilmiş kaya (birim boy ~1 m). */
export function rockGeometry(seed: number): BufferGeometry {
  const base = mergeVertices(new IcosahedronGeometry(0.6, 1));
  const n = new PeriodicValueNoise(4, seed);
  const p = base.attributes.position as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const dir = v.clone().normalize();
    const k = 0.75 + 0.5 * n.sample(dir.x * 0.5 + 0.5, dir.z * 0.25 + dir.y * 0.25 + 0.5);
    v.multiplyScalar(k);
    v.y = v.y < -0.1 ? -0.1 : v.y * 0.8;
    p.setXYZ(i, v.x, v.y + 0.1, v.z);
  }
  const g = base.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** Kırık sütun: sekizgen gövde, altta kaide, üstte eğik kırık yüz. Taban y=0. */
export function pillarGeometry(height: number, radius: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const g = new CylinderGeometry(radius * 0.92, radius, height, 8, 6, false);
  g.translate(0, height / 2, 0);
  const p = g.attributes.position as BufferAttribute;
  const tilt = rng.range(0.25, 0.6);
  const dirA = rng.range(0, Math.PI * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Kaide: alttaki halkayı genişlet.
    const s = y < height * 0.12 ? 1.25 : 1;
    // Kırık üst: düzlemsel eğim + hafif pürüz.
    let ny = y;
    if (y > height * 0.99) ny = y - tilt * (1 + Math.cos(Math.atan2(z, x) - dirA)) * 0.5 - rng.range(0, 0.08);
    p.setXYZ(i, x * s, ny, z * s);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** Arena dekoru: tür başına bir InstancedMesh (yalnızca tanımda olan türler). */
export type ArenaProps = InstancedMesh[];

const _m = new Matrix4();
const _q = new Quaternion();
const _s = new Vector3();
const _p = new Vector3();
const UP = new Vector3(0, 1, 0);

function finish(im: InstancedMesh): InstancedMesh {
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

/** Halka üzerinde deterministik dağıtım; savaş alanının (darkenRadius içi) dışında kalır. */
export function createArenaProps(def: ArenaDef): ArenaProps {
  const rng = mulberry32(def.seed * 7 + 1);
  const out: InstancedMesh[] = [];

  const r = def.props.rocks;
  if (r) {
    const rockMat = new MeshStandardMaterial({ color: r.color, roughness: 0.95, flatShading: true });
    rockMat.name = 'env_rock';
    const rocks = new InstancedMesh(rockGeometry(def.seed), rockMat, r.count);
    rocks.name = 'rocks';
    for (let i = 0; i < r.count; i++) {
      const a = (i / r.count) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const d = rng.range(r.ringMin, r.ringMax);
      _p.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      const sc = rng.range(r.scaleMin, r.scaleMax);
      _s.set(sc * rng.range(0.8, 1.3), sc * rng.range(0.6, 1.1), sc * rng.range(0.8, 1.3));
      rocks.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    out.push(finish(rocks));
  }

  const pd = def.props.pillars;
  if (pd) {
    const pillarMat = new MeshStandardMaterial({ color: pd.color, roughness: 0.88, flatShading: true });
    pillarMat.name = 'env_pillar';
    const pillars = new InstancedMesh(pillarGeometry(pd.height, pd.radius, def.seed), pillarMat, pd.count);
    pillars.name = 'pillars';
    for (let i = 0; i < pd.count; i++) {
      // Kameranın baktığı yöne (−Z) yoğunlaş: arka yarım halka.
      const a = Math.PI * (0.55 + (i / Math.max(1, pd.count - 1)) * 0.9) + rng.range(-0.08, 0.08);
      const d = pd.ring + rng.range(-0.8, 0.8);
      _p.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      _s.set(1, rng.range(0.45, 1.1), 1);
      pillars.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    out.push(finish(pillars));
  }

  const td = def.props.trees;
  if (td) {
    const mat = new MeshStandardMaterial({ color: td.color, roughness: 0.92, flatShading: true });
    mat.name = 'env_tree';
    const trees = new InstancedMesh(treeGeometry(td.height, td.radius, def.seed + 17), mat, td.count);
    trees.name = 'trees';
    for (let i = 0; i < td.count; i++) {
      // backBias kadarı arka yarım halkaya (−Z, kameranın baktığı yön), kalanı tüm çembere.
      const back = i < Math.round(td.count * td.backBias);
      const a = back
        ? Math.PI * (0.6 + rng.range(0, 0.8))
        : (i / td.count) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const d = rng.range(td.ringMin, td.ringMax);
      _p.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      const sc = rng.range(td.scaleMin, td.scaleMax);
      _s.set(sc * rng.range(0.85, 1.15), sc, sc * rng.range(0.85, 1.15));
      trees.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    out.push(finish(trees));
  }

  const rd = def.props.roots;
  if (rd) {
    const mat = new MeshStandardMaterial({ color: rd.color, roughness: 0.95, flatShading: true });
    mat.name = 'env_root';
    const roots = new InstancedMesh(rootGeometry(def.seed + 29), mat, rd.count);
    roots.name = 'roots';
    for (let i = 0; i < rd.count; i++) {
      const a = (i / rd.count) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const d = rng.range(rd.ringMin, rd.ringMax);
      _p.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      // Kök kabaca merkeze dik uzansın (teğet yön ± sapma).
      _q.setFromAxisAngle(UP, a + rng.range(-0.6, 0.6));
      const sc = rng.range(rd.scaleMin, rd.scaleMax);
      _s.set(sc, sc * rng.range(0.7, 1.2), sc);
      roots.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    out.push(finish(roots));
  }
  return out;
}
