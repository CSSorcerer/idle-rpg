/**
 * Yetenek efektleri çizimi (Görev 10): `ParticlePool` → tek `Points` (tek draw call), toplamsal
 * karışım, yumuşak yuvarlak nokta shader'ı. update() tahsissiz: görünür parçacıklar sıkıştırılıp
 * öznitelik dizilerine yazılır, `drawRange` ayarlanır. Efekt yayıcıları `particlePool.ts`'de (saf mantık).
 *
 * Görsel kalite aşama 3: şerit efektleri (`skillRibbons.ts`: Yarma altın yay kesiği, Gölge Darbesi mor iz + darbe
 * halkaları, Kan Emme kırmızı akış, vuruş çakması/zemin parıltısı/kıvılcım çizgileri) tek dinamik `Mesh` + ortak
 * enerji shader'ı (`procgen/fx/energy`) → +1 draw call (yalnız efekt varken görünür). Kalite: low daha az dilim,
 * kıvılcım sayısı `particleBudget` ile.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  Points,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';
import { mulberry32, type Rng } from '../core/rng';
import { SKILL_FX, SKILL_VFX } from '../data/presentation';
import { createEnergyMaterial, ENERGY_UNIFORMS } from '../procgen/fx/energy';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualitySettings';
import { RibbonSystem } from './skillRibbons';
import {
  emitBloodFlow,
  emitBurst,
  emitCleave,
  emitGather,
  emitShadowTrail,
  particleFade,
  ParticlePool,
  type Rgb,
} from './particlePool';

const VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
uniform float uIntensity;
varying vec4 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vCol = vec4(aColor.rgb * uIntensity, aColor.a);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying vec4 vCol;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float a = (1.0 - smoothstep(0.0, 1.0, r)) * vCol.a;
  if (a < 0.01) discard;
  // Merkez daha parlak (sıcak çekirdek).
  vec3 c = vCol.rgb * (1.0 + 1.2 * (1.0 - smoothstep(0.0, 0.45, r)));
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

const tmpSize = new Vector2();
const tmpColor = new Color();
const rgb: Rgb = { r: 0, g: 0, b: 0 };

export class SkillVfx {
  readonly pool: ParticlePool;
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  /** Şerit efektleri (aşama 3); `ribbons: false` ile kurulursa null (yalnız parçacık — nadirlik efektleri). */
  readonly ribbons: RibbonSystem | null;
  readonly ribbonMesh: Mesh<BufferGeometry, ShaderMaterial> | null;
  /** Debug/ekran görüntüsü: efekt zamanı çarpanı (0 = dondur). */
  timeScale = 1;
  private readonly aPos: BufferAttribute;
  private readonly aCol: BufferAttribute;
  private readonly aSize: BufferAttribute;
  private readonly rAttrs: BufferAttribute[] = [];
  private readonly rng: Rng;

  constructor(pool = new ParticlePool(), seed = 11, ribbons = true) {
    this.pool = pool;
    this.rng = mulberry32(seed);
    this.ribbons = ribbons ? new RibbonSystem() : null;
    this.ribbonMesh = this.ribbons ? this.createRibbonMesh(this.ribbons) : null;
    const n = pool.capacity;
    const geo = new BufferGeometry();
    const mk = (k: number) => {
      const a = new BufferAttribute(new Float32Array(n * k), k);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.aPos = mk(3);
    this.aCol = mk(4);
    this.aSize = mk(1);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setDrawRange(0, 0);
    const mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 400 }, uIntensity: { value: SKILL_VFX.intensity } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.points = new Points(geo, mat);
    this.points.name = 'skillVfx';
    this.points.frustumCulled = false;
    this.points.renderOrder = 900;
    // Nokta boyutu ekran yüksekliğiyle ölçeklenir (projeksiyon odak uzaklığı × yarı yükseklik).
    this.points.onBeforeRender = (renderer: WebGLRenderer, _s, camera) => {
      renderer.getDrawingBufferSize(tmpSize);
      const f = camera.projectionMatrix.elements[5]!;
      mat.uniforms.uScale!.value = f * tmpSize.y * 0.5 * SKILL_VFX.pointScale;
    };
  }

  private createRibbonMesh(r: RibbonSystem): Mesh<BufferGeometry, ShaderMaterial> {
    const geo = new BufferGeometry();
    const mk = (arr: Float32Array, k: number) => {
      const a = new BufferAttribute(arr, k);
      a.setUsage(DynamicDrawUsage);
      this.rAttrs.push(a);
      return a;
    };
    geo.setAttribute('position', mk(r.position, 3));
    geo.setAttribute('uv', mk(r.uv, 2));
    geo.setAttribute('aColor', mk(r.color, 3));
    geo.setAttribute('aFx', mk(r.fx, 4));
    geo.setIndex(new BufferAttribute(r.index, 1));
    geo.setDrawRange(0, 0);
    const mesh = new Mesh(geo, createEnergyMaterial(SKILL_FX.energy));
    mesh.name = 'skillRibbons';
    mesh.frustumCulled = false;
    mesh.renderOrder = 899;
    mesh.visible = false;
    // Kamera tabanı (kamera yüzlü şeritler/çakma) — bir sonraki build'de kullanılır.
    mesh.onBeforeRender = (_r, _s, camera) => {
      const e = camera.matrixWorld.elements;
      const v = r.view;
      v.rx = e[0]!; v.ry = e[1]!; v.rz = e[2]!;
      v.ux = e[4]!; v.uy = e[5]!; v.uz = e[6]!;
      v.fx = -e[8]!; v.fy = -e[9]!; v.fz = -e[10]!;
    };
    return mesh;
  }

  /** Kalite: low'da az dilim/halka/kol; kıvılcım sayısı `particleBudget`. */
  setQuality(level: QualityLevel): void {
    if (!this.ribbons) return;
    this.ribbons.low = level === 'low';
    this.ribbons.budget = QUALITY_PRESETS[level].particleBudget;
  }

  /** Çizilen şerit dörtgeni sayısı. */
  get ribbonQuads(): number {
    return this.ribbons?.quadCount ?? 0;
  }

  /** Çizilen parçacık sayısı. */
  get drawCount(): number {
    return this.points.geometry.drawRange.count;
  }

  private color(hex: number): Rgb {
    tmpColor.setHex(hex);
    rgb.r = tmpColor.r;
    rgb.g = tmpColor.g;
    rgb.b = tmpColor.b;
    return rgb;
  }

  cleave(x: number, z: number, yaw: number, hex: number, delay: number): void {
    emitCleave(this.pool, this.rng, x, z, yaw, this.color(hex), delay);
    this.ribbons?.arc(x, z, yaw, this.color(SKILL_FX.arc.color), delay, this.rng);
  }

  shadowTrail(ax: number, az: number, bx: number, bz: number, hex: number, delay: number): void {
    emitShadowTrail(this.pool, this.rng, ax, az, bx, bz, this.color(hex), delay);
    this.ribbons?.trail(ax, az, bx, bz, this.color(hex), delay, this.rng);
  }

  /** Darbe halkaları (Gölge Darbesi vuruşu): zeminde + vuruş yüksekliğinde. */
  rings(x: number, y: number, z: number, hex: number): void {
    this.ribbons?.rings(x, y, z, this.color(hex), this.rng);
  }

  /** Vuruş çakması + zemin parıltısı + kıvılcım çizgileri (`scale` < 1: küçük vuruş). */
  impact(x: number, y: number, z: number, hex: number, scale = 1): void {
    this.ribbons?.hit(x, y, z, this.color(hex), this.rng, scale);
  }

  burst(x: number, y: number, z: number, hex: number, kind: 'hit' | 'shadow' | 'blood'): void {
    const cfg = kind === 'shadow' ? SKILL_VFX.shadowBurst : kind === 'blood' ? SKILL_VFX.bloodBurst : SKILL_VFX.hitBurst;
    emitBurst(this.pool, this.rng, x, y, z, this.color(hex), cfg);
  }

  bloodFlow(sx: number, sy: number, sz: number, hx: number, hy: number, hz: number, hex: number): void {
    emitBloodFlow(this.pool, this.rng, sx, sy, sz, hx, hy, hz, this.color(hex));
    this.ribbons?.flow(sx, sy, sz, hx, hy, hz, this.color(hex), this.rng);
  }

  gather(x: number, y: number, z: number, hex: number): void {
    emitGather(this.pool, this.rng, x, y, z, this.color(hex));
  }

  update(dt: number): void {
    dt *= this.timeScale;
    this.updateRibbons(dt);
    const p = this.pool;
    p.update(dt);
    const P = this.aPos.array as Float32Array;
    const C = this.aCol.array as Float32Array;
    const S = this.aSize.array as Float32Array;
    let n = 0;
    for (let i = 0; i < p.capacity; i++) {
      if (!p.isVisible(i)) continue;
      const i3 = i * 3;
      const f = particleFade(p.age[i]!, p.life[i]!);
      P[n * 3] = p.pos[i3]!;
      P[n * 3 + 1] = p.pos[i3 + 1]!;
      P[n * 3 + 2] = p.pos[i3 + 2]!;
      C[n * 4] = p.col[i3]!;
      C[n * 4 + 1] = p.col[i3 + 1]!;
      C[n * 4 + 2] = p.col[i3 + 2]!;
      C[n * 4 + 3] = f;
      S[n] = p.size[i]! * (0.8 + 0.4 * (p.age[i]! / p.life[i]!));
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    if (n > 0) {
      this.aPos.needsUpdate = true;
      this.aCol.needsUpdate = true;
      this.aSize.needsUpdate = true;
    }
  }

  private updateRibbons(dt: number): void {
    const r = this.ribbons;
    const m = this.ribbonMesh;
    if (!r || !m) return;
    ENERGY_UNIFORMS.uEnergyTime.value += dt;
    r.update(dt);
    const n = r.build();
    m.visible = n > 0;
    m.geometry.setDrawRange(0, n * 6);
    if (n > 0) {
      for (const a of this.rAttrs) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4 * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.ribbonMesh?.geometry.dispose();
    this.ribbonMesh?.material.dispose();
  }
}
