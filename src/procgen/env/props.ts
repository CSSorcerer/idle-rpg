/**
 * Arena dekoru: kaya ve kırık sütun geometrileri + bunları halka üzerinde dağıtan InstancedMesh'ler.
 * Her tür tek draw call (ART_ASSETS §5).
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

export interface ArenaProps {
  rocks: InstancedMesh;
  pillars: InstancedMesh;
}

/** Halka üzerinde deterministik dağıtım; savaş alanının (darkenRadius içi) dışında kalır. */
export function createArenaProps(def: ArenaDef): ArenaProps {
  const rng = mulberry32(def.seed * 7 + 1);
  const m = new Matrix4();
  const q = new Quaternion();
  const s = new Vector3();
  const pos = new Vector3();
  const up = new Vector3(0, 1, 0);

  const r = def.props.rocks;
  const rockMat = new MeshStandardMaterial({ color: r.color, roughness: 0.95, flatShading: true });
  rockMat.name = 'env_rock';
  const rocks = new InstancedMesh(rockGeometry(def.seed), rockMat, r.count);
  rocks.name = 'rocks';
  for (let i = 0; i < r.count; i++) {
    const a = (i / r.count) * Math.PI * 2 + rng.range(-0.15, 0.15);
    const d = rng.range(r.ringMin, r.ringMax);
    pos.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
    const sc = rng.range(r.scaleMin, r.scaleMax);
    s.set(sc * rng.range(0.8, 1.3), sc * rng.range(0.6, 1.1), sc * rng.range(0.8, 1.3));
    rocks.setMatrixAt(i, m.compose(pos, q, s));
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();

  const pd = def.props.pillars;
  const pillarMat = new MeshStandardMaterial({ color: pd.color, roughness: 0.88, flatShading: true });
  pillarMat.name = 'env_pillar';
  const pillars = new InstancedMesh(pillarGeometry(pd.height, pd.radius, def.seed), pillarMat, pd.count);
  pillars.name = 'pillars';
  for (let i = 0; i < pd.count; i++) {
    // Kameranın baktığı yöne (−Z) yoğunlaş: arka yarım halka.
    const a = Math.PI * (0.55 + (i / Math.max(1, pd.count - 1)) * 0.9) + rng.range(-0.08, 0.08);
    const d = pd.ring + rng.range(-0.8, 0.8);
    pos.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
    const h = rng.range(0.45, 1.1);
    s.set(1, h, 1);
    pillars.setMatrixAt(i, m.compose(pos, q, s));
  }
  pillars.instanceMatrix.needsUpdate = true;
  pillars.computeBoundingSphere();
  return { rocks, pillars };
}
