/**
 * Ortak büyü/enerji shader'ı (Görsel kalite aşama 3). Tüm yetenek şeritleri (yay kesiği, gölge izi, darbe
 * halkaları, kan akışı, kıvılcım çizgileri, çakma) tek malzemeyi paylaşır → tek program, tek draw call.
 *
 * Görünüm: beyaz-mavi sıcak çekirdek (`uCore`) + vertex rengiyle boyanmış hale (HDR; high'da bloom'u besler),
 * şerit boyunca kayan değer gürültüsü çizgileri (enerji akışı hissi), kuyrukta sönme. Toplamsal, ton eşlemesiz,
 * sissiz, derinlik yazmaz. Doku yok (TD-16: kodla üretilir).
 *
 * Vertex öznitelikleri: `position`, `uv` (u = şerit boyunca 0 kuyruk → 1 baş; v = enine 0..1), `aColor` (HDR
 * doğrusal renk), `aFx` = (x opaklık, y biçim 0 kuyruğu sönen şerit / 1 radyal / 2 sönmesiz şerit (halka),
 * z kenar eğilimi 0 ortalı / 1 dış kenar, w gürültü tohumu).
 */
import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from 'three';

export interface EnergyParams {
  /** Çekirdek rengi (beyaz-mavi). */
  core: number;
  /** Çekirdek keskinliği (üs) ve parlaklığı. */
  coreSharp: number;
  coreBoost: number;
  /** Çizgi gürültüsü kayma hızı (u/sn) ve sıklığı. */
  scroll: number;
  streak: number;
}

/** Shader zamanı (sn) — tüm enerji malzemeleri paylaşır; `SkillVfx.update` yazar. */
export const ENERGY_UNIFORMS = { uEnergyTime: { value: 0 } };

export const ENERGY_VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec4 aFx;
varying vec2 vUv;
varying vec3 vCol;
varying vec4 vFx;
void main() {
  vUv = uv;
  vCol = aColor;
  vFx = aFx;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const ENERGY_FRAG = /* glsl */ `
uniform float uEnergyTime;
uniform vec3 uCore;
uniform float uCoreSharp;
uniform float uCoreBoost;
uniform float uScroll;
uniform float uStreak;
varying vec2 vUv;
varying vec3 vCol;
varying vec4 vFx;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float prof;
  float along = 1.0;
  if (vFx.y < 0.5 || vFx.y > 1.5) {
    // Şerit: enine profil (ortalı ya da dış kenara yaslı hilal), boyunca kayan çizgiler, kuyrukta sönme.
    float v = vUv.y;
    // Dış kenar eğilimi: keskin parlak kenar + içe doğru hızla sönen hale (hilal kesik).
    prof = mix(1.0 - abs(v * 2.0 - 1.0), v * v * v, vFx.z);
    float n = vnoise(vec2(vUv.x * uStreak - uEnergyTime * uScroll + vFx.w * 31.0, v * 2.5 + vFx.w * 7.0));
    prof *= 0.55 + 0.75 * n;
    along = vFx.y < 0.5 ? smoothstep(0.0, 0.35, vUv.x) : 1.0;
  } else {
    // Radyal (çakma / zemin parıltısı): merkezde sıcak nokta.
    prof = 1.0 - length(vUv * 2.0 - 1.0);
  }
  prof = clamp(prof, 0.0, 1.0);
  float glow = prof * prof;
  float core = pow(prof, uCoreSharp) * uCoreBoost;
  float a = vFx.x * along;
  vec3 c = (vCol * glow + uCore * core * min(1.0, dot(vCol, vec3(0.333)) + 0.35)) * a;
  if (c.r + c.g + c.b < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Paylaşılan enerji malzemesi (toplamsal, önceden çarpılmış renk: ONE/ONE eşdeğeri). */
export function createEnergyMaterial(p: EnergyParams): ShaderMaterial {
  const m = new ShaderMaterial({
    name: 'energyFx',
    vertexShader: ENERGY_VERT,
    fragmentShader: ENERGY_FRAG,
    uniforms: {
      uEnergyTime: ENERGY_UNIFORMS.uEnergyTime,
      uCore: { value: new Color(p.core) },
      uCoreSharp: { value: p.coreSharp },
      uCoreBoost: { value: p.coreBoost },
      uScroll: { value: p.scroll },
      uStreak: { value: p.streak },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    fog: false,
    toneMapped: false,
    side: DoubleSide, // yay/halka alttan da görünür
  });
  return m;
}
