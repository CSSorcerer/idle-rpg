/**
 * Arena dekoru: kaya, kırık sütun (+ Görev 11: ağaç, kök; Görev 12: duvar, kemer, zincir, mum/alev) geometrileri ve bunları halka üzerinde dağıtan
 * InstancedMesh'ler. Her tür tek draw call (ART_ASSETS §5).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  CylinderGeometry,
  MeshBasicMaterial,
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
import type { ArenaDef, StoneLayerDef } from '../../data/arenas';
import { PeriodicValueNoise } from '../textures/noise';
import { rootGeometry, treeGeometry } from './trees';
import { archGeometry, candleGeometry, chainGeometry, flameGeometry, wallGeometry } from './dungeon';
import { createGroundTextures } from '../textures/groundTexture';
import { monolithGeometry, monolithRuneGeometry, moonGeometry, ritualCircleGeometry } from './ritual';
import { applyStoneLayers } from './stoneLayers';
import { createNarrativeProps } from './narrative';
import { addFireFlicker, BRAZIER_TOP, brazierGeometry, createFlameMaterial, createPoolMaterial, flameBillboardGeometry, poolGeometry, TORCH_TOP, torchGeometry } from './fire';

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

/** Taş malzemesi: katman tanımı varsa renk vertex'te (beyaz × vertex rengi), yoksa düz renk (eski görünüm). */
function stoneMaterial(color: number, roughness: number, layers: StoneLayerDef | undefined): MeshStandardMaterial {
  return layers
    ? new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness, flatShading: true })
    : new MeshStandardMaterial({ color, roughness, flatShading: true });
}

/** Katman tanımı varsa geometriye yüz başına katmanlı renk yazar (aşama 1). */
function stoneGeometry(g: BufferGeometry, color: number, layers: StoneLayerDef | undefined, seed: number): BufferGeometry {
  return layers ? applyStoneLayers(g, color, layers, seed) : g;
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
    const rockMat = stoneMaterial(r.color, 0.95, def.props.stoneLayers);
    rockMat.name = 'env_rock';
    const rocks = new InstancedMesh(stoneGeometry(rockGeometry(def.seed), r.color, def.props.stoneLayers, def.seed + 3), rockMat, r.count);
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
    const pillarMat = stoneMaterial(pd.color, 0.88, def.props.stoneLayers);
    pillarMat.name = 'env_pillar';
    const pillars = new InstancedMesh(stoneGeometry(pillarGeometry(pd.height, pd.radius, def.seed), pd.color, def.props.stoneLayers, def.seed + 5), pillarMat, pd.count);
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
  const pools: PoolSpot[] = [];
  out.push(...createDungeonProps(def, pools));
  out.push(...createRitualProps(def));
  out.push(...createFireProps(def, pools));
  out.push(...createNarrativeProps(def));
  if (pools.length) out.push(createPools(pools));
  return out;
}

/** Zemin ışık havuzu örneği (dünya x/z, yarıçap, doğrusal renk × şiddet). */
interface PoolSpot {
  x: number;
  z: number;
  radius: number;
  color: number;
  intensity: number;
}

const _c = new Color();

/** Toplamsal zemin ışık havuzları: tek InstancedMesh (renk/şiddet instanceColor'da). */
function createPools(pools: readonly PoolSpot[]): InstancedMesh {
  const im = new InstancedMesh(poolGeometry(), createPoolMaterial(), pools.length);
  im.name = 'lightPools';
  im.castShadow = false;
  im.receiveShadow = false;
  im.renderOrder = 1;
  _q.identity();
  pools.forEach((p, i) => {
    _p.set(p.x, 0.012, p.z);
    _s.set(p.radius, 1, p.radius);
    im.setMatrixAt(i, _m.compose(_p, _q, _s));
    im.setColorAt(i, _c.set(p.color).multiplyScalar(p.intensity));
  });
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return finish(im);
}

/** Alev tabanı yüksekliği (ölçek 1): mangal ağzı / meşale kafesi / parıltı. */
export function fireTop(spot: { kind: 'brazier' | 'torch' | 'glow'; y?: number; scale?: number }): number {
  const s = spot.scale ?? 1;
  return spot.kind === 'brazier' ? BRAZIER_TOP * s : spot.kind === 'torch' ? TORCH_TOP * s : (spot.y ?? 0.5);
}

/**
 * Ateş kaynakları (aşama 1): mangal + meşale gövdeleri (ortak demir/ahşap vertex renkli malzeme, tür başına tek
 * InstancedMesh), tüm alevler tek InstancedMesh (ışıksız HDR, titreşim shader'da), zemin havuzları `pools`a.
 */
function createFireProps(def: ArenaDef, pools: PoolSpot[]): InstancedMesh[] {
  const f = def.props.fires;
  if (!f) return [];
  const out: InstancedMesh[] = [];
  const rng = mulberry32(def.seed * 19 + 7);
  const standMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.55, flatShading: true });
  standMat.name = 'env_fire_stand';
  const kinds = ['brazier', 'torch'] as const;
  for (const kind of kinds) {
    const spots = f.spots.filter((s) => s.kind === kind);
    if (!spots.length) continue;
    const geo = kind === 'brazier' ? brazierGeometry(def.seed + 83) : torchGeometry(def.seed + 89);
    const im = new InstancedMesh(geo, standMat, spots.length);
    im.name = kind === 'brazier' ? 'braziers' : 'torches';
    im.castShadow = true;
    spots.forEach((sp, i) => {
      const sc = sp.scale ?? 1;
      _p.set(sp.x, 0, sp.z);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      _s.set(sc, sc, sc);
      im.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    out.push(finish(im));
  }
  const visible = f.spots.filter((s) => s.kind !== 'glow');
  if (visible.length) {
    const flames = new InstancedMesh(flameBillboardGeometry(), createFlameMaterial(f.flame, f.flameIntensity), visible.length);
    flames.name = 'fireFlames';
    flames.castShadow = false;
    flames.receiveShadow = false;
    flames.renderOrder = 2;
    // Billboard: matris = konum + (genişlik, boy) ölçeği; dönüş shader'da kameraya.
    _q.identity();
    visible.forEach((sp, i) => {
      const sc = (sp.scale ?? 1) * (sp.kind === 'torch' ? 0.5 : 1);
      _p.set(sp.x, fireTop(sp) - 0.06 * sc, sp.z);
      _s.set(0.62 * sc, 0.95 * sc, 1);
      flames.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    out.push(finish(flames));
  }
  // Geometrisiz parıltı (glow) zemine havuz bırakmaz: yükseklikteki kaynağı (ör. boss'u) aydınlatır.
  for (const sp of f.spots) {
    if (sp.kind === 'glow') continue;
    const k = sp.power ?? 1;
    pools.push({ x: sp.x, z: sp.z, radius: f.pool.radius * (sp.scale ?? 1) * Math.sqrt(k), color: f.pool.color, intensity: f.pool.intensity * k });
  }
  return out;
}

/** Boss Arenası dekoru (Görev 13): dikili taşlar + rünleri, ritüel çember, kırmızı ay + hale. */
function createRitualProps(def: ArenaDef): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  const rng = mulberry32(def.seed * 17 + 3);
  const m = def.props.monoliths;
  if (m) {
    const mat = stoneMaterial(m.color, 0.9, def.props.stoneLayers);
    mat.name = 'env_monolith';
    const runeMat = new MeshStandardMaterial({ color: 0x000000, emissive: m.rune, emissiveIntensity: m.runeIntensity, roughness: 1, fog: false });
    runeMat.name = 'env_monolith_rune';
    const seed = def.seed + 61;
    const stones = new InstancedMesh(stoneGeometry(monolithGeometry(m.height, m.width, seed), m.color, def.props.stoneLayers, seed + 2), mat, m.count);
    stones.name = 'monoliths';
    const runes = new InstancedMesh(monolithRuneGeometry(m.height, m.width, seed + 1), runeMat, m.count);
    runes.name = 'monolithRunes';
    runes.castShadow = false;
    const arc = (m.arcDeg * Math.PI) / 180;
    for (let i = 0; i < m.count; i++) {
      // −Z merkezli yay (kameranın baktığı yön); ön yüz (+Z yerel) merkeze döner.
      const a = Math.PI - arc / 2 + (i / Math.max(1, m.count - 1)) * arc + rng.range(-0.06, 0.06);
      const d = m.ring + rng.range(-0.6, 0.6);
      _p.set(Math.sin(a) * d, 0, Math.cos(a) * d);
      _q.setFromAxisAngle(UP, a + Math.PI);
      const sc = rng.range(0.75, 1.15);
      _s.set(sc * rng.range(0.85, 1.1), sc, sc);
      _m.compose(_p, _q, _s);
      stones.setMatrixAt(i, _m);
      runes.setMatrixAt(i, _m);
    }
    out.push(finish(stones), finish(runes));
  }

  const r = def.props.ritual;
  if (r) {
    // Zemin çıkartması: emissive, gölge yok, zeminle z-fighting'e karşı polygonOffset.
    const mat = new MeshStandardMaterial({
      color: 0x000000,
      emissive: r.color,
      emissiveIntensity: r.intensity,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    mat.name = 'env_ritual';
    const ring = new InstancedMesh(ritualCircleGeometry(r.radius, def.seed + 67), mat, 1);
    ring.name = 'ritual';
    ring.castShadow = false;
    ring.receiveShadow = false;
    _p.set(0, 0, r.z);
    _q.identity();
    _s.set(1, 1, 1);
    ring.setMatrixAt(0, _m.compose(_p, _q, _s));
    out.push(finish(ring));
  }

  const mo = def.props.moon;
  if (mo) {
    const g = moonGeometry(mo.radius, mo.color, def.seed + 71);
    // Gök cismi: ışık/sis almaz, gölge yok; hale toplamsal ve derinlik yazmaz.
    const discMat = new MeshBasicMaterial({ vertexColors: true, fog: false });
    discMat.color.setScalar(mo.intensity);
    discMat.name = 'env_moon';
    const haloMat = new MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending });
    haloMat.name = 'env_moon_halo';
    const disc = new InstancedMesh(g.disc, discMat, 1);
    disc.name = 'moon';
    const halo = new InstancedMesh(g.halo, haloMat, 1);
    halo.name = 'moonHalo';
    for (const im of [disc, halo]) {
      im.castShadow = false;
      im.receiveShadow = false;
    }
    _q.identity();
    _s.set(1, 1, 1);
    _p.set(mo.x, mo.y, mo.z);
    disc.setMatrixAt(0, _m.compose(_p, _q, _s));
    _p.z -= 0.5;
    halo.setMatrixAt(0, _m.compose(_p, _q, _s));
    out.push(finish(disc), finish(halo));
  }
  return out;
}

/** [xMin, xMax] mutlak x (iki yan, sırayla), z aralığı; savaş alanından `margin` dışarıda kalana dek yeniden dener. */
function sideSpot(rng: ReturnType<typeof mulberry32>, i: number, xMin: number, xMax: number, zMin: number, zMax: number, minR: number): void {
  const side = i % 2 === 0 ? -1 : 1;
  for (let k = 0; k < 32; k++) {
    _p.set(side * rng.range(xMin, xMax), 0, rng.range(zMin, zMax));
    if (Math.hypot(_p.x, _p.z) > minR) return;
  }
  _p.z = Math.min(_p.z, -minR); // yedek: kesin dışarıda
}

/** Zindan dekoru (Görev 12): duvarlar, kemerler, zincirler, mum gövdeleri + alevleri. */
function createDungeonProps(def: ArenaDef, pools: PoolSpot[]): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  const rng = mulberry32(def.seed * 13 + 5);
  const minR = def.ground.darkenRadius + 0.3;

  const w = def.props.walls;
  const doorSegs: number[] = []; // arka duvar parça merkezleri (kör kemerler için)
  if (w) {
    // Arka duvar: kapının iki yanında dışa doğru parçalar.
    const backPer = Math.ceil((w.back.halfWidth - w.back.door / 2) / w.segment);
    for (let k = 0; k < backPer; k++) {
      const cx = w.back.door / 2 + (k + 0.5) * w.segment;
      doorSegs.push(-cx, cx);
    }
    const rowCounts = w.rows.map((r) => Math.ceil((r.zMax - r.zMin) / w.segment));
    const total = doorSegs.length + 2 * rowCounts.reduce((x, y) => x + y, 0);
    const tex = createGroundTextures(w.texture, def.seed + 41);
    const mat = new MeshStandardMaterial({ color: w.color, map: tex.map, normalMap: tex.normalMap, roughness: 1 });
    // ORM kaliteye bağlı (`world/Arena.applySurfaceMaps`; low'da kapalı).
    mat.userData['orm'] = tex.ormMap;
    mat.userData['roughLow'] = w.texture.roughness ?? 0.9;
    mat.name = 'env_wall';
    const walls = new InstancedMesh(wallGeometry(w.segment, w.height, w.thickness, w.tileMeters, def.seed + 43), mat, total);
    walls.name = 'walls';
    let i = 0;
    // Arka duvar: iç yüz (yerel +Z) kameraya (+Z) bakar.
    _q.identity();
    for (const cx of doorSegs) {
      _p.set(cx, 0, w.back.z - w.thickness / 2);
      _s.set(1, rng.range(0.9, 1.08), 1);
      walls.setMatrixAt(i++, _m.compose(_p, _q, _s));
    }
    w.rows.forEach((r, ri) => {
      for (const side of [-1, 1]) {
        for (let j = 0; j < rowCounts[ri]!; j++) {
          // Sol sıra +X'e, sağ sıra −X'e bakar.
          _p.set(side * (r.x + w.thickness / 2), 0, r.zMin + (j + 0.5) * w.segment);
          _q.setFromAxisAngle(UP, -side * Math.PI * 0.5);
          _s.set(1, rng.range(0.85, 1.1), 1);
          walls.setMatrixAt(i++, _m.compose(_p, _q, _s));
        }
      }
    });
    walls.receiveShadow = true;
    out.push(finish(walls));
  }

  const a = def.props.arches;
  if (a && w) {
    const mat = stoneMaterial(a.color, 0.9, def.props.stoneLayers);
    mat.name = 'env_arch';
    const arches = new InstancedMesh(stoneGeometry(archGeometry(a.width, a.height, def.seed + 47), a.color, def.props.stoneLayers, def.seed + 49), mat, 1 + doorSegs.length);
    arches.name = 'arches';
    const z = w.back.z + 0.21; // ayak kesitinin yarısı kadar duvar önünde
    _q.identity();
    // Kapı kemeri: ayaklar açıklığın kenarına oturur.
    const k = (w.back.door + 0.42) / a.width;
    _p.set(0, 0, z);
    _s.set(k, k, 1);
    arches.setMatrixAt(0, _m.compose(_p, _q, _s));
    doorSegs.forEach((cx, j) => {
      _p.set(cx, 0, z);
      _s.set(1, 1, 1);
      arches.setMatrixAt(j + 1, _m.compose(_p, _q, _s));
    });
    out.push(finish(arches));
  }

  const c = def.props.chains;
  if (c) {
    const mat = new MeshStandardMaterial({ color: c.color, roughness: 0.45, metalness: 0.85, flatShading: true });
    mat.name = 'env_chain';
    const chains = new InstancedMesh(chainGeometry(c.links, 0.07, 0.018), mat, c.count);
    chains.name = 'chains';
    for (let i = 0; i < c.count; i++) {
      sideSpot(rng, i, c.xMin, c.xMax, c.zMin, c.zMax, minR);
      _p.y = c.top - rng.range(0, 0.8);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      const sc = rng.range(c.scaleMin, c.scaleMax);
      _s.set(sc, sc, sc);
      chains.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    out.push(finish(chains));
  }

  const cd = def.props.candles;
  if (cd) {
    // Mum gövdesi: hafif emissive (alevin vurduğu balmumu hissi).
    const bodyMat = new MeshStandardMaterial({ color: cd.color, emissive: cd.flame, emissiveIntensity: 0.12, roughness: 0.7, flatShading: true });
    bodyMat.name = 'env_candle';
    // Alev: emissive (nokta ışığı yok); ışık kaynağı olduğundan sisten etkilenmez (doygun turuncu kalır). Aşama 1: titreşim.
    const flameMat = new MeshStandardMaterial({ color: 0x000000, emissive: cd.flame, emissiveIntensity: cd.flameIntensity, roughness: 1, fog: false });
    flameMat.name = 'env_flame';
    addFireFlicker(flameMat, 0.12);
    const seed = def.seed + 53;
    const bodies = new InstancedMesh(candleGeometry(seed), bodyMat, cd.count);
    bodies.name = 'candles';
    const flames = new InstancedMesh(flameGeometry(seed), flameMat, cd.count);
    flames.name = 'flames';
    flames.castShadow = false;
    for (let i = 0; i < cd.count; i++) {
      sideSpot(rng, i, cd.xMin, cd.xMax, cd.zMin, cd.zMax, minR);
      _q.setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      const sc = rng.range(1.1, 1.6);
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      bodies.setMatrixAt(i, _m);
      flames.setMatrixAt(i, _m);
      if (cd.pool) pools.push({ x: _p.x, z: _p.z, radius: cd.pool.radius, color: cd.flame, intensity: cd.pool.intensity });
    }
    out.push(finish(bodies), finish(flames));
  }
  return out;
}
