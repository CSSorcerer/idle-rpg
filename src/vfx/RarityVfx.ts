/**
 * Nadirlik efektleri çizimi (Görev 14). Sim'e yazmaz; `loot:drop`, `hero:equip`, `quality:changed` dinler.
 *  - Ganimet ışık sütunu: tek `InstancedMesh` (açık uçlu silindir + zemin parıltı diski, tek draw call),
 *    nadirlik renginde, yükselip söner; epic+ kıvılcımlı. Havuz `BeamPool` (sabit kapasite).
 *  - Kahraman aurası (legendary+): ayak altında dönen rün halkası (tek düzlem, shader) + yükselen zerreler.
 *  - Mythic rün shader'ı: mythic kuşanılınca kahramanın rün malzemesi (klon + `onBeforeCompile`) kırmızı ↔ altın akar.
 *  - Kıvılcım/zerreler tek `Points` (SkillVfx çizicisi, ayrı havuz). Parçacık sayıları kalite bütçesiyle (TD-10).
 * update() tahsissiz.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { mulberry32, type Rng } from '../core/rng';
import { RARITIES, RARITY_DEFS, SLOTS, type RarityId, type SlotId } from '../data/items';
import { RARITY_VFX, type AuraDef } from '../data/presentation';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualitySettings';
import { HERO_UID } from '../sim/events';
import { ParticlePool, type Rgb } from './particlePool';
import { SkillVfx } from './SkillVfx';
import { auraFor, beamFor, BeamPool, beamShape, budgeted, emitAuraMotes, emitBeamSparks, highestRarity, RateAccumulator } from './rarityFx';

const BEAM_VERT = /* glsl */ `
attribute vec4 aBeam;
attribute float aPart;
uniform float uTime;
varying vec4 vCol;
varying vec2 vUv;
varying float vFacing;
varying float vPart;
varying float vPhase;
void main() {
  vec3 p = position;
  float sy = length(instanceMatrix[1].xyz);
  if (aPart > 0.5) p.y = 0.03 / max(sy, 0.001);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vFacing = abs(dot(n, normalize(-mv.xyz)));
  vCol = aBeam;
  vUv = uv;
  vPart = aPart;
  vPhase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
  gl_Position = projectionMatrix * mv;
}`;

const BEAM_FRAG = /* glsl */ `
uniform float uTime;
varying vec4 vCol;
varying vec2 vUv;
varying float vFacing;
varying float vPart;
varying float vPhase;
void main() {
  float a;
  float core;
  if (vPart > 0.5) {
    float d = length(vUv - 0.5) * 2.0;
    float ring = exp(-pow((d - 0.55 - 0.08 * sin(uTime * 3.0 + vPhase)) * 9.0, 2.0)) * 0.5;
    a = pow(max(0.0, 1.0 - d), 2.2) * 0.9 + ring;
    core = pow(max(0.0, 1.0 - d * 2.5), 2.0);
  } else {
    float v = vUv.y;
    float streak = 0.72 + 0.28 * sin(vUv.x * 18.85 + v * 9.0 - uTime * 4.5 + vPhase);
    a = pow(vFacing, 1.6) * pow(1.0 - v, 1.4) * streak * smoothstep(0.0, 0.04, v + 0.02);
    core = pow(vFacing, 10.0) * (1.0 - v);
  }
  a *= vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb * a * (1.0 + 1.6 * core), 1.0);
  #include <colorspace_fragment>
}`;

const AURA_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const AURA_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform float uSpin;
uniform float uPulse;
varying vec2 vP;
#define TAU 6.2831853
float band(float r, float c, float w) { return exp(-pow((r - c) / w, 2.0)); }
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float ang = atan(vP.y, vP.x);
  float pulse = 0.75 + 0.25 * sin(uTime * uPulse * TAU);
  // Dış ve iç halka, aralarında dönen rün çentikleri, içte yumuşak dolgu.
  float rings = band(r, 0.93, 0.035) + 0.7 * band(r, 0.7, 0.025);
  float u = fract((ang + uTime * uSpin) / TAU * 18.0);
  float tick = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.38, 0.46, u)) * band(r, 0.815, 0.045);
  float u2 = fract((ang - uTime * uSpin * 1.6) / TAU * 7.0);
  float arc = (1.0 - smoothstep(0.0, 0.5, u2)) * band(r, 0.55, 0.03) * 0.8;
  float fill = pow(1.0 - r, 1.5) * 0.25;
  float a = (rings + tick * 0.9 + arc + fill) * pulse * uIntensity;
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <colorspace_fragment>
}`;

const tmpM = new Matrix4();
const tmpP = new Vector3();
const tmpS = new Vector3();
const tmpQ = new Quaternion();
const tmpC = new Color();
const shape = { height: 0, alpha: 0 };
const rgb: Rgb = { r: 0, g: 0, b: 0 };

/** Nadirlik rengi (doğrusal) — RARITIES sırasıyla önbellek. */
const RARITY_LINEAR: Color[] = RARITIES.map((r) => new Color(RARITY_DEFS[r].color));

function rarityRgb(r: RarityId): Rgb {
  const c = RARITY_LINEAR[RARITIES.indexOf(r)]!;
  rgb.r = c.r;
  rgb.g = c.g;
  rgb.b = c.b;
  return rgb;
}

function beamGeometry(): BufferGeometry {
  const cyl = new CylinderGeometry(1, 1, 1, 20, 1, true);
  cyl.translate(0, 0.5, 0);
  cyl.setAttribute('aPart', new BufferAttribute(new Float32Array(cyl.attributes.position!.count), 1));
  const disc = new CircleGeometry(RARITY_VFX.beam.groundScale, 24);
  disc.rotateX(-Math.PI / 2);
  disc.setAttribute('aPart', new BufferAttribute(new Float32Array(disc.attributes.position!.count).fill(1), 1));
  const g = mergeGeometries([cyl, disc])!;
  cyl.dispose();
  disc.dispose();
  return g;
}

/** Mythic rün malzemesi: verilen rün malzemesinin klonu; emissive kırmızı ↔ altın akar + parıltı. */
export function createMythicRuneMaterial(base: MeshStandardMaterial, time: { value: number }): MeshStandardMaterial {
  const M = RARITY_VFX.mythic;
  const m = base.clone();
  m.name = `${base.name}_mythic`;
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.uTime = time;
    s.uniforms.uMythA = { value: new Color(M.colorA) };
    s.uniforms.uMythB = { value: new Color(M.colorB) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMythPos;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvMythPos = transformed;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMythPos;\nuniform float uTime;\nuniform vec3 uMythA;\nuniform vec3 uMythB;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  float mythFl = 0.5 + 0.5 * sin(vMythPos.y * ${M.flowScale.toFixed(3)} - uTime * ${M.flowSpeed.toFixed(3)});
  float mythSp = pow(max(0.0, sin(vMythPos.x * 31.0 + vMythPos.y * 17.0 + vMythPos.z * 23.0 + uTime * 3.0)), 12.0);
  totalEmissiveRadiance = mix(uMythA, uMythB, mythFl) * (${M.intensity.toFixed(3)} * (0.6 + 0.7 * mythFl) + mythSp * ${M.sparkle.toFixed(3)});`,
      );
  };
  m.customProgramCacheKey = () => 'mythic-rune';
  return m;
}

export interface RarityVfxOptions {
  /** Kaynak düşmanın konumu (uid → out); bulunamazsa false (sütun kahramanın önüne konur). */
  sourcePosition?: (uid: number, out: Vector3) => boolean;
  quality?: QualityLevel;
  seed?: number;
}

export class RarityVfx {
  readonly root = new Group();
  readonly beams: BeamPool;
  readonly beamMesh: InstancedMesh<BufferGeometry, ShaderMaterial>;
  readonly aura: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly particles: SkillVfx;
  quality: QualityLevel;
  /** Yuva → kuşanılmış eşyanın nadirliği. */
  readonly equipped = {} as Record<SlotId, RarityId | null>;
  /** Etkin aura nadirliği (yoksa null) ve Mythic shader açık mı. */
  auraRarity: RarityId | null = null;
  mythicActive = false;

  private readonly aBeam: InstancedBufferAttribute;
  private readonly time = { value: 0 };
  private readonly rng: Rng;
  private readonly motes = new RateAccumulator();
  private auraDef: AuraDef | null = null;
  private heroDrops = 0;
  /** Aynı kaynaktan art arda düşüşler (Görev 22): sütunlar yana dizilir (boss 2 eşya üst üste binmesin). */
  private lastSource = -1;
  private sourceRepeat = 0;
  /** Kahramanın rün malzemesi yuvaları: [mesh, malzeme dizisindeki indeks, özgün, mythic]. */
  private readonly runeSlots: { mesh: Mesh; index: number; base: Material; mythic: MeshStandardMaterial }[] = [];
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly bus: EventBus<GameEvents>,
    private readonly hero: Object3D,
    private readonly opts: RarityVfxOptions = {},
  ) {
    this.root.name = 'rarityVfx';
    this.quality = opts.quality ?? 'medium';
    this.rng = mulberry32(opts.seed ?? 29);
    for (const s of SLOTS) this.equipped[s] = null;

    const B = RARITY_VFX.beam;
    this.beams = new BeamPool(B.capacity);
    const geo = beamGeometry();
    this.aBeam = new InstancedBufferAttribute(new Float32Array(B.capacity * 4), 4);
    this.aBeam.setUsage(DynamicDrawUsage);
    geo.setAttribute('aBeam', this.aBeam);
    const beamMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: { uTime: this.time },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.beamMesh = new InstancedMesh(geo, beamMat, B.capacity);
    this.beamMesh.name = 'lootBeams';
    this.beamMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.beamMesh.count = 0;
    this.beamMesh.frustumCulled = false;
    this.beamMesh.renderOrder = 880;

    const A = RARITY_VFX.aura;
    const auraMat = new ShaderMaterial({
      vertexShader: AURA_VERT,
      fragmentShader: AURA_FRAG,
      uniforms: {
        uColor: { value: new Color() },
        uIntensity: { value: 1 },
        uTime: this.time,
        uSpin: { value: A.spin },
        uPulse: { value: A.pulse },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.aura = new Mesh(new PlaneGeometry(2, 2), auraMat);
    this.aura.name = 'heroAura';
    this.aura.rotation.x = -Math.PI / 2;
    this.aura.visible = false;
    this.aura.renderOrder = 870;

    this.particles = new SkillVfx(new ParticlePool(RARITY_VFX.particleCapacity), (opts.seed ?? 29) + 1, false);
    this.particles.points.name = 'rarityParticles';

    this.root.add(this.beamMesh, this.aura, this.particles.points);
    this.collectRuneSlots();

    const on = <K extends keyof GameEvents>(k: K, fn: (p: GameEvents[K]) => void) => this.offs.push(bus.on(k, fn));
    on('loot:drop', (p) => this.drop(p.source, p.item.rarity));
    on('hero:equip', (p) => {
      this.equipped[p.slot] = p.item ? p.item.rarity : null;
      this.refresh();
    });
    on('quality:changed', (p) => {
      this.quality = p.level;
    });
  }

  /** Kuşanılmış eşyaları topluca ayarla (yükleme / başlangıç). */
  setEquipped(items: Iterable<{ slot: SlotId; rarity: RarityId } | null>): void {
    for (const s of SLOTS) this.equipped[s] = null;
    for (const it of items) if (it) this.equipped[it.slot] = it.rarity;
    this.refresh();
  }

  /** Görünür sütun sayısı. */
  get beamCount(): number {
    return this.beamMesh.count;
  }

  /** Ganimet düşüşü: kaynağın yerinde nadirlik sütunu (+ kıvılcım). Döner: sütun yuvası (yoksa -1). */
  drop(source: number, rarity: RarityId): number {
    const def = beamFor(rarity);
    if (!def) return -1;
    let x: number, z: number;
    if (source !== HERO_UID && this.opts.sourcePosition?.(source, tmpP)) {
      if (source === this.lastSource) this.sourceRepeat++;
      else {
        this.lastSource = source;
        this.sourceRepeat = 0;
      }
      // 0, +1, −1, +2, … × spread (dünya x ekseninde; kamera kahramanın arkasından bakar).
      const k = this.sourceRepeat;
      const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * RARITY_VFX.beam.spread;
      x = tmpP.x + side;
      z = tmpP.z;
    } else {
      // Aşama ödülü: kahramanın önünde, ardışık düşüşler yana kayar.
      const B = RARITY_VFX.beam;
      const h = this.hero.position;
      const yaw = this.hero.rotation.y;
      const side = ((this.heroDrops++ % 3) - 1) * B.spread;
      x = h.x + Math.sin(yaw) * B.heroOffset + Math.cos(yaw) * side;
      z = h.z + Math.cos(yaw) * B.heroOffset - Math.sin(yaw) * side;
    }
    const i = this.beams.spawn(x, z, rarity);
    const n = budgeted(def.sparks, this.quality);
    if (n > 0) emitBeamSparks(this.particles.pool, this.rng, x, z, def, n, rarityRgb(rarity));
    if (rarity === 'mythic') {
      this.bus.emit('camera:shake', { strength: RARITY_VFX.beam.mythicShake });
      // Görev 15: sütuna kısa kamera odağı.
      this.bus.emit('camera:cue', { cue: 'mythicFocus', x, z });
    }
    return i;
  }

  update(dt: number): void {
    this.time.value += dt;
    // Sütunlar → örnek matrisleri (yalnız canlılar, sıkıştırılmış).
    const P = this.beams;
    P.update(dt);
    const arr = this.aBeam.array as Float32Array;
    let n = 0;
    for (let i = 0; i < P.capacity; i++) {
      if (P.life[i]! <= 0) continue;
      const r = RARITIES[P.rarity[i]!]!;
      const def = beamFor(r)!;
      beamShape(P.age[i]!, P.life[i]!, shape);
      tmpP.set(P.x[i]!, 0, P.z[i]!);
      tmpS.set(def.radius, Math.max(0.01, def.height * shape.height), def.radius);
      tmpQ.identity();
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.beamMesh.setMatrixAt(n, tmpM);
      tmpC.copy(RARITY_LINEAR[P.rarity[i]!]!);
      arr[n * 4] = tmpC.r * def.intensity;
      arr[n * 4 + 1] = tmpC.g * def.intensity;
      arr[n * 4 + 2] = tmpC.b * def.intensity;
      arr[n * 4 + 3] = shape.alpha;
      n++;
    }
    this.beamMesh.count = n;
    if (n > 0) {
      this.beamMesh.instanceMatrix.needsUpdate = true;
      this.aBeam.needsUpdate = true;
    }
    // Aura: kahramanı izler, zerreler kalite bütçesiyle.
    const a = this.auraDef;
    if (a && this.auraRarity) {
      const h = this.hero.position;
      this.aura.position.set(h.x, 0.035, h.z);
      const k = this.motes.take(a.rate * QUALITY_PRESETS[this.quality].particleBudget, dt);
      if (k > 0) emitAuraMotes(this.particles.pool, this.rng, h.x, h.z, a, k, rarityRgb(this.auraRarity));
    }
    this.particles.update(dt);
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.setMythic(false);
    for (const s of this.runeSlots) s.mythic.dispose();
    this.beamMesh.geometry.dispose();
    this.beamMesh.material.dispose();
    this.beamMesh.dispose();
    this.aura.geometry.dispose();
    this.aura.material.dispose();
    this.particles.dispose();
    this.root.removeFromParent();
  }

  // ── iç ───────────────────────────────────────────────────────────────

  private refresh(): void {
    const best = highestRarity(SLOTS.map((s) => (this.equipped[s] ? { rarity: this.equipped[s]! } : null)));
    const def = auraFor(best);
    this.auraDef = def;
    this.auraRarity = def ? best : null;
    this.aura.visible = !!def;
    if (def && best) {
      this.aura.scale.setScalar(def.radius);
      const u = this.aura.material.uniforms;
      (u.uColor!.value as Color).copy(RARITY_LINEAR[RARITIES.indexOf(best)]!);
      u.uIntensity!.value = def.intensity;
    }
    this.setMythic(SLOTS.some((s) => this.equipped[s] === 'mythic'));
  }

  private collectRuneSlots(): void {
    this.hero.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m, index) => {
        if (m instanceof MeshStandardMaterial && m.name.startsWith('char_rune')) {
          this.runeSlots.push({ mesh, index, base: m, mythic: createMythicRuneMaterial(m, this.time) });
        }
      });
    });
  }

  private setMythic(on: boolean): void {
    if (on === this.mythicActive) return;
    this.mythicActive = on;
    for (const s of this.runeSlots) {
      const mat = on ? s.mythic : s.base;
      if (Array.isArray(s.mesh.material)) s.mesh.material[s.index] = mat;
      else s.mesh.material = mat;
    }
  }
}
