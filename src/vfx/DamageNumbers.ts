/**
 * Hasar sayıları çizimi (Görev 5, TD-09): tek InstancedBufferGeometry (karakter başına bir örnek quad),
 * tek atlas dokusu, tek draw call, DOM yok. Kamera yüzüne dönük (billboard) — vertex shader'da.
 * update() tahsissiz: aktif sayıların karakterleri örnek dizilerine yazılır, `instanceCount` ayarlanır.
 */
import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { DAMAGE_NUMBERS } from '../data/presentation';
import { getGlyphAtlas, type GlyphAtlas } from '../procgen/textures/glyphAtlas';
import { DamageNumberPool, isCritKind, numberAnim, type NumberKind } from './damageNumberPool';

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iOff;   // x: karakter merkezi (karakter birimi), y: dikey ofset, z: ölçek (m), w: karakter kodu
attribute vec4 iCol;   // rgb + alfa
uniform vec2 uCells;   // sütun, satır
uniform vec2 uCell;    // hücre boyutu (karakter birimi)
uniform vec2 uClampY;  // ekran üst sınırı (NDC y): x başlangıç, y üst sınır — softClampNdcY ile aynı
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = position.xy * uCell;
  vec3 wp = iPos + right * ((iOff.x + q.x) * iOff.z) + up * ((iOff.y + q.y) * iOff.z);
  float col = mod(iOff.w, uCells.x);
  float row = floor(iOff.w / uCells.x + 0.001);
  vUv = vec2((col + uv.x) / uCells.x, (row + uv.y) / uCells.y);
  vCol = iCol;
  vec4 clip = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  // Sayının çapası HUD bandına yükselirse tüm sayı (aynı çapa → aynı kayma) aşağı itilir.
  vec4 anchor = projectionMatrix * viewMatrix * vec4(iPos, 1.0);
  float span = uClampY.y - uClampY.x;
  if (anchor.w > 0.0 && span > 0.0) {
    float ay = anchor.y / anchor.w;
    if (ay > uClampY.x) clip.y += (uClampY.x + span * tanh((ay - uClampY.x) / span) - ay) * clip.w;
  }
  gl_Position = clip;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uOutline;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = t.g * vCol.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uOutline, vCol.rgb, t.r), a);
  #include <colorspace_fragment>
}`;

const anim = { rise: 0, scale: 1, alpha: 1 };
const skillColor = new Color();

export class DamageNumbers {
  readonly pool: DamageNumberPool;
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly maxInstances: number;
  private readonly atlas: GlyphAtlas;
  private readonly pos: InstancedBufferAttribute;
  private readonly off: InstancedBufferAttribute;
  private readonly col: InstancedBufferAttribute;
  private readonly colors: Record<'normal' | 'crit' | 'hero', Color>;

  constructor(pool = new DamageNumberPool()) {
    this.pool = pool;
    this.atlas = getGlyphAtlas();
    this.maxInstances = pool.capacity * pool.maxGlyphs;
    const quad = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    const mk = (n: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(this.maxInstances * n), n);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.pos = mk(3);
    this.off = mk(4);
    this.col = mk(4);
    geo.setAttribute('iPos', this.pos);
    geo.setAttribute('iOff', this.off);
    geo.setAttribute('iCol', this.col);
    geo.instanceCount = 0;

    const c = DAMAGE_NUMBERS.colors;
    this.colors = { normal: new Color(c.normal), crit: new Color(c.crit), hero: new Color(c.hero) };
    const mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uAtlas: { value: this.atlas.texture },
        uOutline: { value: new Color(c.outline) },
        uCells: { value: [this.atlas.cols, this.atlas.rows] },
        uCell: { value: [this.atlas.cellW, this.atlas.cellH] },
        uClampY: { value: [DAMAGE_NUMBERS.screenClamp.start, DAMAGE_NUMBERS.screenClamp.max] },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.name = 'damageNumbers';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }

  /** Çizilen karakter sayısı. */
  get instanceCount(): number {
    return this.mesh.geometry.instanceCount;
  }

  spawn(x: number, y: number, z: number, amount: number, kind: NumberKind, color?: number): void {
    this.pool.spawn(x, y, z, amount, kind, color);
  }

  update(dt: number): void {
    this.pool.update(dt);
    const P = this.pos.array as Float32Array;
    const O = this.off.array as Float32Array;
    const C = this.col.array as Float32Array;
    const adv = this.atlas.advances;
    let n = 0;
    for (const it of this.pool.items) {
      if (!it.active) continue;
      numberAnim(it, anim);
      const crit = isCritKind(it.kind);
      const skill = it.kind === 'skill' || it.kind === 'skillCrit';
      const size = (crit ? DAMAGE_NUMBERS.critSize : DAMAGE_NUMBERS.size) * (skill ? DAMAGE_NUMBERS.skillScale : 1) * anim.scale;
      const color = skill ? skillColor.setHex(it.color) : this.colors[it.kind as 'normal' | 'crit' | 'hero'];
      let width = 0;
      for (let k = 0; k < it.len; k++) width += adv[it.glyphs[k]!]!;
      let cx = -width / 2;
      for (let k = 0; k < it.len; k++) {
        const g = it.glyphs[k]!;
        const a = adv[g]!;
        P[n * 3] = it.x;
        P[n * 3 + 1] = it.y + anim.rise;
        P[n * 3 + 2] = it.z;
        O[n * 4] = cx + a / 2;
        O[n * 4 + 1] = 0;
        O[n * 4 + 2] = size;
        O[n * 4 + 3] = g;
        C[n * 4] = color.r;
        C[n * 4 + 1] = color.g;
        C[n * 4 + 2] = color.b;
        C[n * 4 + 3] = anim.alpha;
        cx += a;
        n++;
      }
    }
    this.mesh.geometry.instanceCount = n;
    if (n > 0) {
      this.pos.needsUpdate = true;
      this.off.needsUpdate = true;
      this.col.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
