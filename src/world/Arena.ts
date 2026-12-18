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
  PointLight,
  Scene,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { ArenaDef } from '../data/arenas';
import { createGroundTextures } from '../procgen/textures/groundTexture';
import { PeriodicValueNoise } from '../procgen/textures/noise';
import { createArenaProps, fireTop, type ArenaProps } from '../procgen/env/props';
import { createEnvMap } from '../procgen/env/envMap';
import { FIRE_UNIFORMS } from '../procgen/env/fire';
import { applyAtmosphereBudget, ATMO_UNIFORMS, createAtmosphere, type AtmoMesh } from '../procgen/env/atmosphere';
import { RIM_UNIFORMS } from '../procgen/materials';
import { CHARACTER_RIM, SKILL_FX } from '../data/presentation';
import { MAX_POINT_LIGHTS, QUALITY_PRESETS, type QualityLevel } from '../render/QualitySettings';

const DEG = Math.PI / 180;
const SUN_DISTANCE = 20;

export class Arena {
  readonly scene = new Scene();
  readonly sun: DirectionalLight;
  readonly hemi: HemisphereLight;
  def: ArenaDef;
  ground!: Mesh;
  props: ArenaProps = [];
  /** Atmosfer katmanları (parçacık alanları + pus, aşama 1); kalite bütçesiyle görünür örnek sayısı. */
  atmosphere: AtmoMesh[] = [];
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
  /**
   * Ateş nokta ışıkları (aşama 1): sabit `MAX_POINT_LIGHTS` adet; kalite bütçesi dışındakiler görünmez, arenada
   * karşılığı olmayanlar şiddet 0 → bölge geçişinde ışık sayısı değişmez (shader yeniden derlenmez).
   */
  readonly fireLights: PointLight[] = [];
  private readonly lightBase: number[] = [];
  private flicker = 0;
  private time = 0;
  /**
   * Aşama 3 ışık patlaması: ödünç alınan ateş ışığı yuvası (-1 = yok), geçen süre ve yuvanın asıl konum/renk/menzili
   * (bitince geri yüklenir). Işık sayısı/görünürlüğü değişmez → shader yeniden derlenmez.
   */
  private flashSlot = -1;
  private flashT = 0;
  private readonly flashSave = { pos: new Vector3(), color: new Color(), distance: 0 };
  private quality: QualityLevel = 'medium';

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
    for (let i = 0; i < MAX_POINT_LIGHTS; i++) {
      const l = new PointLight(0xffffff, 0, 6, 2);
      l.name = `fireLight${i}`;
      l.castShadow = false;
      this.fireLights.push(l);
      this.lightBase.push(0);
      scene.add(l);
    }
    this.applyQualityBudget();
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
    this.flashSlot = -1; // ışıklar aşağıda yeniden konumlanır
    this.bg.set(def.background);
    this.fog.color.set(def.background);
    this.fog.near = def.fog.near;
    this.fog.far = def.fog.far;

    const rim = def.rim ?? CHARACTER_RIM;
    RIM_UNIFORMS.uRimColor.value.set(rim.color).multiplyScalar(rim.intensity);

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
    this.atmosphere = createAtmosphere(def.atmosphere, def.seed);
    if (this.atmosphere.length) this.envRoot.add(...this.atmosphere);

    // Ateş ışıkları: `fires.spots` sırasıyla (önemlisi önce); fazlası şiddet 0.
    const f = def.props.fires;
    const spots = f?.spots ?? [];
    this.flicker = f?.flicker ?? 0;
    this.fireLights.forEach((l, i) => {
      const sp = spots[i];
      if (f && sp) {
        // Alevin biraz üstünde: kendi gövdesinde (ağız kenarı) ters kare patlaması olmasın.
        l.position.set(sp.x, fireTop(sp) + (sp.kind === 'glow' ? 0 : 0.75 * (sp.scale ?? 1)), sp.z);
        l.color.set(f.light);
        l.distance = f.distance * (sp.scale ?? 1);
        this.lightBase[i] = f.intensity * (sp.power ?? 1);
      } else this.lightBase[i] = 0;
      l.intensity = this.lightBase[i]!;
    });

    this.envMap = this.renderer ? createEnvMap(this.renderer, def.env) : null;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = def.env.intensity;
    this.applyQualityBudget();
    this.setFocus(this.lastFocus);
  }

  /** Kalite (aşama 1): bütçe kadar ateş ışığı görünür (low 0). Işık sayısı değişince malzemeler yeniden derlenir. */
  setQuality(level: QualityLevel): void {
    this.quality = level;
    this.applyQualityBudget();
  }

  /** Etkin (görünür ve şiddetli) ateş ışığı sayısı. */
  get activeFireLights(): number {
    let n = 0;
    for (let i = 0; i < this.fireLights.length; i++) if (this.fireLights[i]!.visible && this.lightBase[i]! > 0) n++;
    return n;
  }

  /** Etkin ışık patlaması yuvası (-1 = yok). */
  get flashLight(): number {
    return this.flashSlot;
  }

  /**
   * Kısa ışık patlaması (yetenek vuruşu): kalite bütçesindeki son görünür ateş ışığı `SKILL_FX.light.life` süresince
   * vuruş noktasına taşınır, sonra yerine döner. low'da (`pointLights` 0) yapılmaz → false.
   */
  flash(x: number, y: number, z: number, color: number): boolean {
    const n = QUALITY_PRESETS[this.quality].pointLights;
    if (n === 0) return false;
    const i = n - 1;
    const l = this.fireLights[i]!;
    if (this.flashSlot !== i) {
      this.endFlash();
      this.flashSave.pos.copy(l.position);
      this.flashSave.color.copy(l.color);
      this.flashSave.distance = l.distance;
      this.flashSlot = i;
    }
    const L = SKILL_FX.light;
    l.position.set(x, Math.max(y, L.height), z);
    l.color.set(color);
    l.distance = L.distance;
    l.intensity = L.intensity;
    this.flashT = 0;
    return true;
  }

  private endFlash(): void {
    const i = this.flashSlot;
    if (i < 0) return;
    const l = this.fireLights[i]!;
    l.position.copy(this.flashSave.pos);
    l.color.copy(this.flashSave.color);
    l.distance = this.flashSave.distance;
    l.intensity = this.lightBase[i]!;
    this.flashSlot = -1;
  }

  private applyQualityBudget(): void {
    const p = QUALITY_PRESETS[this.quality];
    if (this.flashSlot >= p.pointLights) this.endFlash();
    this.fireLights.forEach((l, i) => (l.visible = i < p.pointLights));
    for (const m of this.atmosphere) applyAtmosphereBudget(m, p.particleBudget, p.mistLayers);
    if (this.ground) applySurfaceMaps(this.ground.material as MeshStandardMaterial, p.surfaceMaps);
    for (const m of this.props) if (!Array.isArray(m.material)) applySurfaceMaps(m.material as MeshStandardMaterial, p.surfaceMaps);
  }

  /** Alev/ışık titreşimi (paylaşılan shader zamanı + nokta ışığı şiddeti). Tahsissiz. */
  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    FIRE_UNIFORMS.uFireTime.value = t;
    ATMO_UNIFORMS.uAtmoTime.value = t;
    const k = this.flicker;
    if (this.flashSlot >= 0) {
      this.flashT += dt;
      const u = this.flashT / SKILL_FX.light.life;
      if (u >= 1) this.endFlash();
      else this.fireLights[this.flashSlot]!.intensity = SKILL_FX.light.intensity * (1 - u) * (1 - u);
    }
    for (let i = 0; i < this.fireLights.length; i++) {
      const b = this.lightBase[i]!;
      if (b === 0 || i === this.flashSlot) continue;
      const ph = i * 2.17;
      const w = Math.sin(t * 17 + ph) * 0.6 + Math.sin(t * 31 + ph * 3) * 0.25 + Math.sin(t * 5.3 + ph * 1.7) * 0.15;
      this.fireLights[i]!.intensity = b * (1 + k * w);
    }
  }

  /**
   * Güneşi ve sıkı gölge kamerasını odağa taşır. Odak gölge texel'ine hizalanır → kamera kayarken
   * gölge kenarları titremez. Tahsissiz.
   */
  setFocus(focus: Vector3): void {
    if (focus !== this.lastFocus) this.lastFocus.copy(focus);
    ATMO_UNIFORMS.uFocus.value.copy(focus);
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
    // ORM: AO (yalnız dolaylı ışığı keser; renge de kısmen işlendi) + pürüzlülük (ıslak lekeler parlak yansır).
    // Kaliteye bağlı (`surfaceMaps`, low kapalı) → `applySurfaceMaps`.
    const mat = new MeshStandardMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      vertexColors: true,
      roughness: 1,
      metalness: 0,
    });
    mat.userData['orm'] = tex.ormMap;
    mat.userData['roughLow'] = g.texture.roughness ?? 0.9;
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
    (mat.userData['orm'] as Texture | undefined)?.dispose();
    mat.dispose();
    this.ground.geometry.dispose();
    for (const m of this.props) {
      // Aşama 5 ceset: pişirilmiş geometri önbellekte paylaşılır (arenalar arası); malzemeleri klon → dispose.
      if (!m.userData['sharedGeometry']) m.geometry.dispose();
      for (const pm of (Array.isArray(m.material) ? m.material : [m.material]) as MeshStandardMaterial[]) {
        // Dekor dokuları (zindan duvarı) da zemin önbelleğinden: yalnızca GPU kopyası bırakılır.
        pm.map?.dispose();
        pm.normalMap?.dispose();
        (pm.userData['orm'] as Texture | undefined)?.dispose();
        pm.dispose();
      }
      m.dispose();
    }
    for (const a of this.atmosphere) {
      a.geometry.dispose();
      a.material.dispose();
    }
    this.atmosphere = [];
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

/**
 * ORM (AO + pürüzlülük) haritasını kaliteye göre takar/çıkarır (`userData.orm` olan malzemeler; zemin + zindan
 * duvarı). Değişince yeniden derleme (yalnız kalite değişiminde). Kapalıyken sabit kuru pürüzlülük.
 */
export function applySurfaceMaps(mat: MeshStandardMaterial, on: boolean): void {
  const orm = mat.userData['orm'] as Texture | undefined;
  if (!orm) return;
  const want = on ? orm : null;
  if (mat.roughnessMap === want) return;
  mat.roughnessMap = want;
  mat.aoMap = want;
  mat.roughness = on ? 1 : ((mat.userData['roughLow'] as number | undefined) ?? 0.9);
  mat.needsUpdate = true;
}
