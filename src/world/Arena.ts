/**
 * Arena ortamı: prosedürel zemin, hemisfer + tek directional ışık, odağa sıkı oturan gölge kamerası,
 * sis, dekor (instanced kaya/sütun/ağaç/kök/duvar/kemer/zincir/mum) ve PMREM ortam haritası. Karakterler bu sahneye dışarıdan
 * eklenir. `load(def)` bölge geçişinde ortamı değiştirir (eskiler dispose, Görev 11).
 */
import {
  BufferAttribute,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { ArenaDef } from '../data/arenas';
import { createGroundTextures } from '../procgen/textures/groundTexture';
import { PeriodicValueNoise } from '../procgen/textures/noise';
import { createArenaProps, type ArenaProps } from '../procgen/env/props';
import { createEnvMap } from '../procgen/env/envMap';

const DEG = Math.PI / 180;
const SUN_DISTANCE = 20;

export class Arena {
  readonly scene = new Scene();
  readonly sun: DirectionalLight;
  readonly hemi: HemisphereLight;
  def: ArenaDef;
  ground!: Mesh;
  props: ArenaProps = [];
  envMap: Texture | null = null;
  /** Ortam içeriğinin (zemin + dekor) kökü — geçişte bütünüyle değiştirilir. Karakterler bunun dışında. */
  readonly envRoot = new Group();
  /** Güneşin geldiği yön (birim, hedeften ışığa). */
  private readonly sunDir = new Vector3();
  /** Gölge kamerası taban vektörleri (texel hizalaması için). */
  private readonly lsX = new Vector3();
  private readonly lsY = new Vector3();
  private readonly lastFocus = new Vector3();
  private readonly bg = new Color();
  private readonly fog: Fog;

  /** renderer verilirse PMREM ortam haritası üretilir (testlerde verilmez). */
  constructor(
    def: ArenaDef,
    private readonly renderer?: WebGLRenderer,
  ) {
    const scene = this.scene;
    scene.background = this.bg;
    this.fog = new Fog(this.bg, def.fog.near, def.fog.far);
    scene.fog = this.fog;
    this.hemi = new HemisphereLight();
    this.sun = new DirectionalLight();
    this.sun.shadow.autoUpdate = true;
    this.envRoot.name = 'arenaEnv';
    scene.add(this.hemi, this.sun, this.sun.target, this.envRoot);
    this.def = def;
    this.build(def);
  }

  /**
   * Ortamı başka bir arenaya çevir (bölge geçişi, Görev 11). Eski zemin/dekor geometrileri, malzemeleri,
   * zemin dokularının GPU kopyası ve PMREM haritası dispose edilir; ışıklar/sis yeni değerlere ayarlanır.
   * Sahnedeki diğer nesneler (karakterler, VFX) dokunulmaz. Aynı arena ise bir şey yapmaz.
   */
  load(def: ArenaDef): boolean {
    if (def === this.def) return false;
    this.disposeEnv();
    this.def = def;
    this.build(def);
    return true;
  }

  private build(def: ArenaDef): void {
    this.bg.set(def.background);
    this.fog.color.set(def.background);
    this.fog.near = def.fog.near;
    this.fog.far = def.fog.far;

    this.hemi.color.set(def.hemi.sky);
    this.hemi.groundColor.set(def.hemi.ground);
    this.hemi.intensity = def.hemi.intensity;

    const s = def.sun;
    const sun = this.sun;
    sun.color.set(s.color);
    sun.intensity = s.intensity;
    const el = s.elevation * DEG;
    const az = s.azimuth * DEG;
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    // Three'nin gölge kamerası lookAt(up=Y) tabanı: z = ışık yönü, x = up × z, y = z × x.
    this.lsX.set(0, 1, 0).cross(this.sunDir).normalize();
    this.lsY.copy(this.sunDir).cross(this.lsX);
    const sc = sun.shadow.camera;
    sc.left = -s.shadowExtent;
    sc.right = s.shadowExtent;
    sc.top = s.shadowExtent;
    sc.bottom = -s.shadowExtent;
    sc.near = 1;
    sc.far = SUN_DISTANCE * 2;
    sc.updateProjectionMatrix();
    sun.shadow.bias = s.shadowBias;
    sun.shadow.normalBias = s.shadowNormalBias;

    this.ground = this.buildGround();
    this.envRoot.add(this.ground);
    this.props = createArenaProps(def);
    if (this.props.length) this.envRoot.add(...this.props);

    this.envMap = this.renderer ? createEnvMap(this.renderer, def.env) : null;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = def.env.intensity;
    this.setFocus(this.lastFocus);
  }

  /**
   * Güneşi ve sıkı gölge kamerasını odağa taşır. Odak gölge texel'ine hizalanır → kamera kayarken
   * gölge kenarları titremez. Tahsissiz.
   */
  setFocus(focus: Vector3): void {
    if (focus !== this.lastFocus) this.lastFocus.copy(focus);
    const size = this.sun.shadow.mapSize.x || 1024;
    const texel = (2 * this.def.sun.shadowExtent) / size;
    const x = Math.round(focus.dot(this.lsX) / texel) * texel;
    const y = Math.round(focus.dot(this.lsY) / texel) * texel;
    const z = focus.dot(this.sunDir);
    const t = this.sun.target.position;
    t.copy(this.lsX).multiplyScalar(x).addScaledVector(this.lsY, y).addScaledVector(this.sunDir, z);
    this.sun.position.copy(t).addScaledVector(this.sunDir, SUN_DISTANCE);
    this.sun.target.updateMatrixWorld();
  }

  private buildGround(): Mesh {
    const g = this.def.ground;
    const segs = 32;
    const geo = new PlaneGeometry(g.size, g.size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    // UV: metre başına tekrarlama.
    const uv = geo.attributes.uv as BufferAttribute;
    const rep = g.size / g.tileMeters;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i) * rep);
    // Vertex color: savaş alanı dışında koyulaşma + düşük frekanslı leke → döşeme tekrarını kırar.
    const pos = geo.attributes.position as BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const n = new PeriodicValueNoise(6, this.def.seed + 5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const fall = Math.max(0, (r - g.darkenRadius) / (g.size * 0.5 - g.darkenRadius));
      const blotch = 0.78 + 0.32 * n.sample(x / g.size + 0.5, z / g.size + 0.5);
      const k = blotch * (1 - 0.55 * Math.min(1, fall * 1.6));
      col.set([k, k, k], i * 3);
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const tex = createGroundTextures(g.texture, this.def.seed);
    const mat = new MeshStandardMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
    });
    mat.name = 'env_ground';
    const mesh = new Mesh(geo, mat);
    mesh.name = 'ground';
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Zemin + dekor + ortam haritası: sahneden çıkar ve GPU kaynaklarını bırak. */
  private disposeEnv(): void {
    const mat = this.ground.material as MeshStandardMaterial;
    // Zemin dokularının CPU verisi önbellekte kalır (geri dönüşte yeniden üretim yok); GPU kopyası bırakılır.
    mat.map?.dispose();
    mat.normalMap?.dispose();
    mat.dispose();
    this.ground.geometry.dispose();
    for (const m of this.props) {
      m.geometry.dispose();
      const pm = m.material as MeshStandardMaterial;
      // Dekor dokuları (zindan duvarı) da zemin önbelleğinden: yalnızca GPU kopyası bırakılır.
      pm.map?.dispose();
      pm.normalMap?.dispose();
      pm.dispose();
      m.dispose();
    }
    this.envRoot.clear();
    this.props = [];
    this.envMap?.dispose();
    this.envMap = null;
    this.scene.environment = null;
  }

  dispose(): void {
    this.disposeEnv();
    this.sun.shadow.map?.dispose();
  }
}
