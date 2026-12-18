/**
 * Ateş kaynakları (Görsel kalite aşama 1): mangal (demir tas + üç ayak), direk meşalesi, alev kümesi, zemin ışık
 * havuzu ve alev titreşimi shader enjeksiyonu. Hepsi deterministik ve tahsissiz çizilir: titreşim tek paylaşılan
 * `FIRE_UNIFORMS.uFireTime` ile vertex/fragment shader'da (CPU'da örnek başına iş yok). Işık havuzu = toplamsal
 * zemin çıkartması (tüm kalitelerde, nokta ışığı olmadan da sıcak ışık hissi); nokta ışıkları `world/Arena`
 * kalite bütçesine göre ekler.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  CylinderGeometry,
  LatheGeometry,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';

/** Tüm alev malzemelerinin paylaştığı zaman (sn). `Arena.update` yazar. */
export const FIRE_UNIFORMS = { uFireTime: { value: 0 } };

/** Parçaları düz gölgeli tek geometride birleştirir; isteğe bağlı sabit vertex rengi. */
function merge(parts: { g: BufferGeometry; color?: readonly [number, number, number] }[]): BufferGeometry {
  const ng = parts.map(({ g, color }) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute('uv');
    if (color) {
      const c = new Float32Array(n.attributes.position!.count * 3);
      for (let i = 0; i < c.length; i += 3) c.set(color, i);
      n.setAttribute('color', new BufferAttribute(c, 3));
    }
    return n;
  });
  const merged = mergeGeometries(ng)!;
  for (const g of ng) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

const _a = new Vector3();
const _b = new Vector3();
const _q = new Quaternion();
const UP = new Vector3(0, 1, 0);

/** a→b arasında ince silindir (ayak/çubuk). */
function rod(a: Vector3, b: Vector3, r0: number, r1: number, sides = 5): BufferGeometry {
  const len = a.distanceTo(b);
  const g = new CylinderGeometry(r1, r0, len, sides, 1);
  _b.subVectors(b, a).normalize();
  _q.setFromUnitVectors(UP, _b);
  g.applyQuaternion(_q);
  _a.addVectors(a, b).multiplyScalar(0.5);
  g.translate(_a.x, _a.y, _a.z);
  return g;
}

const IRON: readonly [number, number, number] = [0.2, 0.19, 0.18];
const IRON_RUST: readonly [number, number, number] = [0.3, 0.2, 0.14];
const WOOD: readonly [number, number, number] = [0.32, 0.22, 0.15];

/** Mangal üstü (alev tabanı) yüksekliği (m, ölçek 1). */
export const BRAZIER_TOP = 1.02;
/** Direk meşalesi alev tabanı yüksekliği (m). */
export const TORCH_TOP = 1.82;

/** Mangal: lathe demir tas + kenar + üç yayvan ayak + çember destek. Taban y=0, tas ağzı `BRAZIER_TOP`. */
export function brazierGeometry(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const prof = [
    new Vector2(0.04, 0.8),
    new Vector2(0.2, 0.83),
    new Vector2(0.31, 0.9),
    new Vector2(0.37, 0.98),
    new Vector2(0.4, BRAZIER_TOP),
    new Vector2(0.36, BRAZIER_TOP - 0.01),
    new Vector2(0.3, BRAZIER_TOP - 0.06),
  ];
  const parts: { g: BufferGeometry; color?: readonly [number, number, number] }[] = [{ g: new LatheGeometry(prof, 10), color: IRON }];
  // Kenar perçinleri / dişler: ağız kenarında küçük sivri çıkıntılar.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const t = new OctahedronGeometry(0.035, 0);
    t.scale(1, 2.2, 1);
    t.translate(Math.cos(a) * 0.4, BRAZIER_TOP + 0.04, Math.sin(a) * 0.4);
    parts.push({ g: t, color: IRON_RUST });
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rng.range(-0.1, 0.1);
    const top = new Vector3(Math.cos(a) * 0.22, 0.86, Math.sin(a) * 0.22);
    const knee = new Vector3(Math.cos(a) * 0.36, 0.42, Math.sin(a) * 0.36);
    const foot = new Vector3(Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46);
    parts.push({ g: rod(top, knee, 0.03, 0.028), color: IRON }, { g: rod(knee, foot, 0.028, 0.035), color: IRON_RUST });
  }
  const ring = new TorusGeometry(0.36, 0.016, 4, 12);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, 0.42, 0);
  parts.push({ g: ring, color: IRON });
  return merge(parts);
}

/** Direk meşalesi: ahşap direk (hafif eğik) + üstte demir kafes. Taban y=0, alev tabanı `TORCH_TOP`. */
export function torchGeometry(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const lean = rng.range(-0.04, 0.04);
  const top = new Vector3(lean, TORCH_TOP - 0.12, 0);
  const parts: { g: BufferGeometry; color?: readonly [number, number, number] }[] = [
    { g: rod(new Vector3(0, 0, 0), top, 0.055, 0.04, 6), color: WOOD },
  ];
  // Kafes: iki çember + dört çubuk.
  for (const [y, r] of [
    [TORCH_TOP - 0.1, 0.07],
    [TORCH_TOP + 0.06, 0.1],
  ] as const) {
    const ring = new TorusGeometry(r, 0.012, 4, 8);
    ring.rotateX(Math.PI / 2);
    ring.translate(lean, y, 0);
    parts.push({ g: ring, color: IRON });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    parts.push({
      g: rod(new Vector3(lean + Math.cos(a) * 0.07, TORCH_TOP - 0.1, Math.sin(a) * 0.07), new Vector3(lean + Math.cos(a) * 0.1, TORCH_TOP + 0.08, Math.sin(a) * 0.1), 0.01, 0.01, 4),
      color: IRON,
    });
  }
  return merge(parts);
}

/** Alev billboard'ı: taban ortada (y=0), birim genişlik × birim boy dörtgen (örnek ölçeği boyutu verir). */
export function flameBillboardGeometry(): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

/**
 * Prosedürel alev malzemesi (toplamsal, ışıksız, HDR): ekrana dönük dörtgen (görünüm uzayında, kamera eğimine
 * rağmen dik), damla biçimli maske + yukarı akan iki oktav değer gürültüsüyle dalgalanan kenar, sıcaklık rampası
 * (beyaz-sarı çekirdek → turuncu → koyu kırmızı uç). Şiddet > 1 → high'da bloom. Örnek fazı konumdan.
 */
export function createFlameMaterial(color: number, intensity: number): ShaderMaterial {
  const mat = new ShaderMaterial({
    name: 'env_fire_flame',
    uniforms: { uFireTime: FIRE_UNIFORMS.uFireTime, uColor: { value: new Color(color).multiplyScalar(intensity) } },
    vertexShader: /* glsl */ `
      uniform float uFireTime;
      varying vec2 vUv;
      varying float vPh;
      void main() {
        vUv = uv;
        vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sx = length(instanceMatrix[0].xyz);
        float sy = length(instanceMatrix[1].xyz);
        vPh = dot(c.xz, vec2(3.1, 1.7));
        vec4 mv = viewMatrix * c;
        mv.xy += vec2(position.x * sx, position.y * sy * (1.0 + 0.08 * sin(uFireTime * 11.0 + vPh)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFireTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vPh;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float t = uFireTime + vPh;
        vec2 p = vec2(vUv.x - 0.5, vUv.y);
        float n = vnoise(vec2(p.x * 5.0 + vPh, p.y * 3.5 - t * 3.2)) * 0.65 + vnoise(vec2(p.x * 11.0, p.y * 8.0 - t * 5.5)) * 0.35;
        // Yükseldikçe yanlara kıvrılma.
        p.x += (n - 0.5) * 0.28 * p.y;
        // Damla profili: dipte yuvarlak, yukarıda incelir.
        float w = 0.42 * sqrt(max(p.y, 0.0) * 1.6) * pow(max(1.0 - p.y, 0.0), 0.8) + 0.02;
        float d = abs(p.x) / w;
        float m = 1.0 - smoothstep(0.35, 1.0, d + (n - 0.5) * 0.55 * p.y + p.y * 0.25);
        m *= smoothstep(0.0, 0.08, p.y);
        if (m <= 0.002) discard;
        float heat = m * (1.15 - p.y);
        vec3 ramp = mix(vec3(0.55, 0.08, 0.02), vec3(1.0, 0.45, 0.1), smoothstep(0.1, 0.5, heat));
        ramp = mix(ramp, vec3(1.0, 0.92, 0.7), smoothstep(0.6, 1.0, heat));
        vec3 col = ramp * uColor * m * (0.85 + 0.15 * n);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  return mat;
}

/**
 * Alev titreşimi: vertex'te yükseklikle artan salınım + boy nabzı, fragment'te parlaklık titremesi. Faz örnek
 * konumundan (instanceMatrix) → her alev farklı. `sway` m/m (yüksekliğe oranlı yatay salınım).
 * MeshBasicMaterial (çıkış ışığı) ve MeshStandardMaterial (emissive) desteklenir.
 */
export function addFireFlicker(mat: Material, sway: number): void {
  const uSway = { value: sway };
  const lit = (mat as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial === true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uFireTime'] = FIRE_UNIFORMS.uFireTime;
    shader.uniforms['uFireSway'] = uSway;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFireTime;\nuniform float uFireSway;\nvarying float vFireFlick;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
  float fph = dot(instanceMatrix[3].xz, vec2(3.1, 1.7));
#else
  float fph = 0.0;
#endif
  float fsw = sin(uFireTime * 6.3 + fph + transformed.y * 5.0) * 0.6 + sin(uFireTime * 11.7 + fph * 1.3) * 0.4;
  transformed.x += fsw * uFireSway * transformed.y;
  transformed.z += cos(uFireTime * 5.1 + fph) * uFireSway * 0.6 * transformed.y;
  transformed.y *= 1.0 + 0.1 * sin(uFireTime * 13.0 + fph * 2.0);
  vFireFlick = 0.86 + 0.09 * sin(uFireTime * 17.0 + fph) + 0.05 * sin(uFireTime * 31.0 + fph * 3.0);`,
      );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFireFlick;');
    shader.fragmentShader = lit
      ? shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vFireFlick;')
      : shader.fragmentShader.replace('#include <opaque_fragment>', '  outgoingLight *= vFireFlick;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => (lit ? 'fireFlickerLit' : 'fireFlicker');
}

/** Zemin ışık havuzu geometrisi: birim yarıçaplı yatay kare (UV merkezden mesafe için). */
export function poolGeometry(): BufferGeometry {
  const g = new PlaneGeometry(2, 2, 1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * Toplamsal zemin ışık havuzu malzemesi: örnek rengi (instanceColor = ışık rengi × şiddet) × yumuşak radyal düşüş ×
 * titreşim; sisle birlikte söner (toplamsal olduğundan sis rengine değil siyaha). Derinlik yazmaz, zemine
 * polygonOffset ile yapışır. Tek draw call.
 */
export function createPoolMaterial(): ShaderMaterial {
  const mat = new ShaderMaterial({
    name: 'env_light_pool',
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uFireTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform float uFireTime;
      varying vec2 vXY;
      varying vec3 vCol;
      varying float vFlick;
      void main() {
        vXY = position.xz;
        vCol = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vCol = instanceColor;
      #endif
        float ph = dot(instanceMatrix[3].xz, vec2(3.1, 1.7));
        vFlick = 0.9 + 0.07 * sin(uFireTime * 17.0 + ph) + 0.04 * sin(uFireTime * 31.0 + ph * 3.0);
        vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      varying vec2 vXY;
      varying vec3 vCol;
      varying float vFlick;
      void main() {
        float r2 = dot(vXY, vXY);
        float a = max(0.0, 1.0 - r2);
        a = a * a * (0.35 + 0.65 * a);
        vec3 c = vCol * a * vFlick;
      #ifdef USE_FOG
        c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
      #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  mat.uniforms['uFireTime'] = FIRE_UNIFORMS.uFireTime;
  return mat;
}
