/**
 * Atmosfer (Görsel kalite aşama 1): bölgeye göre GPU parçacık alanları (yağmur çizgisi, toz zerresi, kor/kıvılcım;
 * aşama 5: zeminde yağmur sıçraması `splash` + ıslak zemin dalgacığı `ripple` — periyodik ömür, döngü başına yeni nokta)
 * ve katmanlı yer pusu. Tamamen shader güdümlü: her örneğin sabit tohumu (aSeed) + paylaşılan zaman/odak
 * uniform'ları → konum vertex shader'da hesaplanır (CPU'da örnek başına iş yok, kare başına tahsis yok). Alan,
 * kamera odağını izleyen kutu içinde dünyaya sabit sarmalanır (odak kayınca parçacıklar kaymaz); kutu kenarında
 * ve sisle söner. Kalite: görünür örnek sayısı = kapasite × `particleBudget` (`instanceCount`), pus katmanı
 * sayısı = `mistLayers` — yeniden kurulum yok.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import { mulberry32 } from '../../core/rng';
import type { AtmosphereDef, AtmoParticleDef, MistDef } from '../../data/arenas';

/** Tüm atmosfer malzemelerinin paylaştığı zaman (sn) ve odak (dünya). `Arena` yazar. */
export const ATMO_UNIFORMS = { uAtmoTime: { value: 0 }, uFocus: { value: new Vector3() } };

/** Kaliteye göre ölçeklenen alan: `userData.capacity` = tam örnek sayısı. */
export type AtmoMesh = Mesh<InstancedBufferGeometry, ShaderMaterial>;

const KIND_DEFINE = { rain: 'KIND_RAIN', dust: 'KIND_DUST', ember: 'KIND_EMBER', splash: 'KIND_SPLASH', ripple: 'KIND_RIPPLE' } as const;

/** Dörtgen köşeleri (x ∈ ±0.5, y ∈ 0..1), örnek başına tohum. */
function quadGeometry(count: number, seed: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const rng = mulberry32(seed);
  const s = new Float32Array(count * 4);
  for (let i = 0; i < s.length; i++) s[i] = rng.next();
  g.setAttribute('aSeed', new InstancedBufferAttribute(s, 4));
  g.instanceCount = count;
  return g;
}

const PARTICLE_VERT = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float uAtmoTime;
  uniform vec3 uFocus;
  uniform vec3 uBox;
  uniform vec3 uBoxOffset;
  uniform vec3 uVel;
  uniform float uSize;
  uniform float uStreak;
  uniform float uRate;
  attribute vec4 aSeed;
  varying vec2 vQ;
  varying float vFade;
  varying float vTw;
  void main() {
  #if defined(KIND_SPLASH) || defined(KIND_RIPPLE)
    // Aşama 5 zemin olayı: örnek başına periyodik ömür; her döngüde yeni rastgele nokta (altın oran kayması).
    float ph = uAtmoTime * uRate * (0.85 + 0.3 * aSeed.z) + aSeed.w;
    float cyc = floor(ph);
    float life = fract(ph);
    vec2 rnd = fract(aSeed.xy + cyc * vec2(0.6180339, 0.4142135));
    vec3 lo = uFocus + uBoxOffset - 0.5 * uBox;
    vec3 p = vec3(lo.x + mod(rnd.x * uBox.x - lo.x, uBox.x), uBoxOffset.y, lo.z + mod(rnd.y * uBox.z - lo.z, uBox.z));
    vec2 e = min(p.xz - lo.xz, lo.xz + uBox.xz - p.xz) / (0.5 * uBox.xz);
    vFade = smoothstep(0.0, 0.25, min(e.x, e.y));
    vTw = life;
    float s = uSize * (0.7 + 0.6 * fract(aSeed.z * 7.0 + cyc * 0.37));
    #ifdef KIND_RIPPLE
      // Yatay dörtgen (xz), yarıçap s.
      vQ = vec2(position.x * 2.0, (position.y - 0.5) * 2.0);
      vec4 mvPosition = viewMatrix * vec4(p + vec3(vQ.x * s, 0.0, vQ.y * s), 1.0);
    #else
      // Kameraya dönük dikey dörtgen, taban zeminde.
      vec4 mvPosition = viewMatrix * vec4(p, 1.0);
      mvPosition.xy += vec2(position.x * s * 2.0, position.y * s * 1.6);
      vQ = vec2(position.x * 2.0, position.y);
    #endif
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    return;
  #else
    float t = uAtmoTime * (0.75 + 0.5 * aSeed.w);
    vec3 lo = uFocus + uBoxOffset - 0.5 * uBox;
    vec3 drift = uVel * t;
  #ifdef KIND_EMBER
    // Yükselirken kıvrılma (iki sinüs) — kor/kıvılcım.
    drift.x += sin(t * 1.7 + aSeed.w * 30.0) * 0.35;
    drift.z += cos(t * 1.3 + aSeed.x * 40.0) * 0.25;
  #endif
  #ifdef KIND_DUST
    drift += vec3(sin(t * 0.6 + aSeed.z * 20.0), sin(t * 0.45 + aSeed.x * 17.0) * 0.5, cos(t * 0.5 + aSeed.y * 23.0)) * 0.25;
  #endif
    // Dünyaya sabit sarmalama: kutu odakla kayar, parçacık yerinde kalır.
    vec3 p = lo + mod(aSeed.xyz * uBox + drift - lo, uBox);
    vec3 e = min(p - lo, lo + uBox - p) / (0.5 * uBox);
    vFade = smoothstep(0.0, 0.25, min(min(e.x, e.y), e.z));
    vTw = 0.6 + 0.4 * sin(uAtmoTime * (6.0 + 10.0 * aSeed.w) + aSeed.x * 50.0);
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  #ifdef KIND_RAIN
    // Hız yönünde ekran uzayı çizgisi: baş → kuyruk, dik eksende ince.
    vec4 tail = viewMatrix * vec4(p - normalize(uVel) * uStreak, 1.0);
    vec2 ax = tail.xy - mvPosition.xy;
    vec2 perp = normalize(vec2(-ax.y, ax.x) + 1e-5) * uSize;
    mvPosition = mix(mvPosition, tail, position.y);
    mvPosition.xy += perp * position.x;
    vQ = vec2(position.x * 2.0, position.y);
  #else
    float s = uSize * (0.6 + 0.8 * aSeed.w);
    mvPosition.xy += (position.xy - vec2(0.0, 0.5)) * s;
    vQ = vec2(position.x, position.y - 0.5) * 2.0;
  #endif
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  #endif
  }`;

const PARTICLE_FRAG = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform vec3 uColor;
  varying vec2 vQ;
  varying float vFade;
  varying float vTw;
  void main() {
  #if defined(KIND_RIPPLE)
    // Genişleyen ince halka + içte ikinci zayıf halka; ömür boyunca söner (vTw = ömür 0..1).
    float r = length(vQ);
    float l = vTw;
    float w = 0.06 + 0.05 * l;
    float ring = exp(-pow((r - l) / w, 2.0)) + 0.45 * exp(-pow((r - l * 0.55) / w, 2.0));
    float a = ring * (1.0 - l) * (1.0 - l) * step(r, 1.0);
  #elif defined(KIND_SPLASH)
    // Kısa ömürlü taç: tabanda çakma + parabolik yükselen 4 damla (ömrün ilk %45'i).
    float l = vTw / 0.45;
    float a = 0.0;
    if (l < 1.0) {
      a = pow(1.0 - l, 3.0) * max(0.0, 1.0 - length(vec2(vQ.x * 1.2, vQ.y * 6.0)));
      for (int k = 0; k < 4; k++) {
        float fk = float(k);
        vec2 dp = vec2((fk - 1.5) * 0.42 * l, (0.55 + 0.25 * mod(fk * 1.7, 1.0)) * 4.0 * l * (1.0 - l));
        vec2 d = (vQ - dp) * vec2(1.0, 0.75);
        a += smoothstep(0.022, 0.0, dot(d, d)) * (1.0 - l * 0.6);
      }
    }
  #elif defined(KIND_RAIN)
    float a = (1.0 - abs(vQ.x)) * smoothstep(0.0, 0.3, vQ.y) * (1.0 - vQ.y * 0.6);
  #else
    float r = dot(vQ, vQ);
    float a = max(0.0, 1.0 - r);
    a *= a;
  #endif
  #ifdef KIND_EMBER
    a *= vTw;
  #endif
    vec3 c = uColor * a * vFade;
  #ifdef USE_FOG
    c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Parçacık alanı (tek draw call, toplamsal, derinlik yazmaz). */
export function createParticleField(def: AtmoParticleDef, seed: number): AtmoMesh {
  const g = quadGeometry(def.count, seed);
  const mat = new ShaderMaterial({
    name: `atmo_${def.kind}`,
    defines: { [KIND_DEFINE[def.kind]]: '' },
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uBox: { value: new Vector3(...def.box) },
        uBoxOffset: { value: new Vector3(...def.offset) },
        uVel: { value: new Vector3(...def.velocity) },
        uSize: { value: def.size },
        uStreak: { value: def.streak ?? 0 },
        uRate: { value: def.rate ?? 1 },
        uColor: { value: new Color(def.color).multiplyScalar(def.intensity) },
      },
    ]),
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: true,
  });
  mat.uniforms['uAtmoTime'] = ATMO_UNIFORMS.uAtmoTime;
  mat.uniforms['uFocus'] = ATMO_UNIFORMS.uFocus;
  const m = new Mesh(g, mat) as AtmoMesh;
  m.name = `atmo_${def.kind}`;
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.userData['capacity'] = def.count;
  return m;
}

const MIST_VERT = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform vec3 uFocus;
  uniform float uMistSize;
  uniform float uMistY;
  uniform float uMistStep;
  attribute vec4 aSeed;
  varying vec2 vW;
  varying vec2 vQ;
  varying float vLayer;
  void main() {
    float layer = float(gl_InstanceID);
    vLayer = layer;
    vec3 p = vec3(uFocus.x + (position.x) * uMistSize, uMistY + layer * uMistStep, uFocus.z - 3.0 + (position.y - 0.5) * uMistSize);
    vW = p.xz;
    vQ = vec2(position.x * 2.0, (position.y - 0.5) * 2.0);
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const MIST_FRAG = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uAtmoTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uScale;
  uniform float uSpeed;
  varying vec2 vW;
  varying vec2 vQ;
  varying float vLayer;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    vec2 q = vW * uScale + vLayer * 7.3;
    float t = uAtmoTime * uSpeed;
    float n = vnoise(q + vec2(t, t * 0.4)) * 0.55 + vnoise(q * 2.3 - vec2(t * 1.6, -t * 0.7)) * 0.3 + vnoise(q * 5.1 + vec2(0.0, t * 2.0)) * 0.15;
    float a = smoothstep(0.35, 0.85, n) * uOpacity * (1.0 - vLayer * 0.35);
    // Kare kenarında yumuşak sönme (düzlem sınırı görünmesin).
    a *= 1.0 - smoothstep(0.55, 1.0, max(abs(vQ.x), abs(vQ.y)));
    gl_FragColor = vec4(uColor, a);
  #ifdef USE_FOG
    gl_FragColor.a *= 1.0 - 0.6 * smoothstep(fogNear, fogFar, vFogDepth);
  #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Yer pusu: yatay katmanlar (örnek = katman, en çok `def.layers`), odağı izler, kayan gürültü. */
export function createMist(def: MistDef, seed: number): AtmoMesh {
  const g = quadGeometry(def.layers, seed + 1);
  // Düzlem: x ∈ ±0.5, y ∈ 0..1 → vertex shader'da yatay (xz) açılır.
  const mat = new ShaderMaterial({
    name: 'atmo_mist',
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uMistSize: { value: def.size },
        uMistY: { value: def.height },
        uMistStep: { value: def.step },
        uColor: { value: new Color(def.color) },
        uOpacity: { value: def.opacity },
        uScale: { value: def.scale },
        uSpeed: { value: def.speed },
      },
    ]),
    vertexShader: MIST_VERT,
    fragmentShader: MIST_FRAG,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    side: DoubleSide,
    fog: true,
  });
  mat.uniforms['uAtmoTime'] = ATMO_UNIFORMS.uAtmoTime;
  mat.uniforms['uFocus'] = ATMO_UNIFORMS.uFocus;
  const m = new Mesh(g, mat) as AtmoMesh;
  m.name = 'atmo_mist';
  m.frustumCulled = false;
  m.renderOrder = 4;
  m.userData['capacity'] = def.layers;
  m.userData['mist'] = true;
  return m;
}

/** Arenanın tüm atmosfer katmanları (tanım yoksa boş). */
export function createAtmosphere(def: AtmosphereDef | undefined, seed: number): AtmoMesh[] {
  if (!def) return [];
  const out = def.particles.map((p, i) => createParticleField(p, seed + 101 + i * 13));
  if (def.mist) out.push(createMist(def.mist, seed + 211));
  return out;
}

/** Kalite bütçesi: parçacık = ⌊kapasite × bütçe⌋, pus = min(katman, mistLayers). Döner: görünür örnek sayısı. */
export function applyAtmosphereBudget(m: AtmoMesh, particleBudget: number, mistLayers: number): number {
  const cap = m.userData['capacity'] as number;
  const n = m.userData['mist'] ? Math.min(cap, mistLayers) : Math.floor(cap * particleBudget);
  m.geometry.instanceCount = n;
  m.visible = n > 0;
  return n;
}
