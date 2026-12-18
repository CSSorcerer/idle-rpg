/**
 * Boss malzemeleri (Görsel kalite aşama 2, TD-16). Dokusuz: tüm ince yüzey detayı shader'da bağlama pozu
 * konumundan (`position` = skinning öncesi → çatlaklar animasyonla kaymaz) hesaplanır.
 *
 * - `body` → **kor derisi**: vertex color (kül/kömür, oyuk koyuluğu) + köşe başına `ember` maskesi. Fragment'ta
 *   sırt gürültüsünden ince kor çatlakları (emissive → high'da bloom), çatlak içi albedo kararır, çevresinde
 *   yumuşak kor halesi. `uSurfDetail` 1 (medium/high): ikinci çatlak oktavı + türev tabanlı kabartı normali
 *   (deri kıvrımı/gözenek); 0 (low): tek oktav çatlak, kabartı yok. Uniform dal → yeniden derleme yok.
 *   Ad `char_rune_*` → CombatView faz parlaması (`emissiveIntensity` çarpanı) deriyi de yakar.
 * - `metal` → kemik/boynuz/demir: vertex color, yarı pürüzlü, düşük metalik + kenar ışığı.
 * - `rune` → paylaşılan karakter rün malzemesi (göz, ağız, göğüs yarığı, taç halkası, satır ağzı).
 */
import { Color, DoubleSide, MeshStandardMaterial, type Material } from 'three';
import { getMaterial, injectRim, registerMaterialDecorator } from '../materials';
import type { MaterialSlot } from '../skinned';
import type { BossDef } from './types';

/** Paylaşılan uniform'lar (tek boss sahnede; klonlar aynı nesneleri kullanır). */
export const BOSS_SURFACE_UNIFORMS = {
  uSurfDetail: { value: 1 },
  uCrackScale: { value: 6.5 },
  uCrackWidth: { value: 0.07 },
  uBump: { value: 0.5 },
  uBumpScale: { value: 22 },
};

/** Kalite ön ayarı (`QualityPreset.characterDetail`): low'da ikinci oktav + kabartı kapalı. */
export function setBossSurfaceDetail(on: boolean): void {
  BOSS_SURFACE_UNIFORMS.uSurfDetail.value = on ? 1 : 0;
}

const NOISE_GLSL = /* glsl */ `
float bhash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float bnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bhash(i), bhash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(bhash(i + vec3(0.0, 1.0, 0.0)), bhash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(bhash(i + vec3(0.0, 0.0, 1.0)), bhash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(bhash(i + vec3(0.0, 1.0, 1.0)), bhash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
`;

const DECORATOR = 'bossEmberSkin';

/** Kor derisi enjeksiyonu (kenar ışığı dahil). Klonlarda `cloneCharacterMaterial` yeniden uygular. */
export function addEmberSkin(mat: MeshStandardMaterial): void {
  mat.userData['decorator'] = DECORATOR;
  mat.userData['rim'] = true;
  mat.onBeforeCompile = (shader) => {
    const U = BOSS_SURFACE_UNIFORMS;
    shader.uniforms['uSurfDetail'] = U.uSurfDetail;
    shader.uniforms['uCrackScale'] = U.uCrackScale;
    shader.uniforms['uCrackWidth'] = U.uCrackWidth;
    shader.uniforms['uBump'] = U.uBump;
    shader.uniforms['uBumpScale'] = U.uBumpScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float ember;\nvarying float vEmber;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEmber = ember;\n  vRest = position;');
    // Önce kenar ışığı (emissive sonrası eklenir), sonra kor çarpanı doğrudan emissive'in ardına → kenar ışığı çarpılmaz.
    injectRim(shader, mat);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSurfDetail;
uniform float uCrackScale;
uniform float uCrackWidth;
uniform float uBump;
uniform float uBumpScale;
varying float vEmber;
varying vec3 vRest;
${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  vec3 rp = vRest * uCrackScale;
  // Alan bükmesi: kontur halkaları yerine kırık, dallanan çatlak çizgileri.
  // low: tek gürültüyle köşegen bükme (ucuz); medium/high: eksen başına ayrı bükme.
  float warpA = bnoise(rp * 0.5 + 11.0) - 0.5;
  vec3 warp = vec3(warpA, -warpA, warpA * 0.5);
  if (uSurfDetail > 0.5) warp = vec3(warpA, bnoise(rp * 0.5 + 23.0) - 0.5, bnoise(rp * 0.5 + 37.0) - 0.5);
  rp += warp * 1.6;
  float ridgeA = 1.0 - abs(bnoise(rp) * 2.0 - 1.0);
  float ridge = ridgeA;
  float surfH = 0.0;
  if (uSurfDetail > 0.5) {
    float ridgeB = 1.0 - abs(bnoise(rp * 2.3 + 7.1) * 2.0 - 1.0);
    ridge = max(ridgeA, ridgeB * 0.985 * smoothstep(0.25, 0.7, vEmber));
    surfH = bnoise(vRest * uBumpScale) * 0.6 + bnoise(vRest * uBumpScale * 2.7 + 3.0) * 0.4;
  }
  float cw = uCrackWidth * vEmber * (0.4 + 0.6 * vEmber);
  float crack = smoothstep(1.0 - cw, 1.0 - cw * 0.3, ridge);
  float halo = smoothstep(1.0 - cw * 4.0, 1.0, ridge) * vEmber;
  diffuseColor.rgb *= 1.0 - 0.85 * crack;
  surfH -= crack * 0.9;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  if (uSurfDetail > 0.5) {
    // Türev tabanlı kabartı (dokusuz detay normali): yükseklik = gözenek/kıvrım − çatlak oluğu.
    vec3 dpx = dFdx(-vViewPosition);
    vec3 dpy = dFdy(-vViewPosition);
    float dhx = dFdx(surfH) * uBump * 0.01;
    float dhy = dFdy(surfH) * uBump * 0.01;
    vec3 r1 = cross(dpy, normal);
    vec3 r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    normal = normalize(abs(det) * normal - grad);
  }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= crack + halo * 0.28;');
  };
  mat.customProgramCacheKey = () => DECORATOR;
}
registerMaterialDecorator(DECORATOR, addEmberSkin);

const cache = new Map<string, Record<MaterialSlot, Material>>();

/** Boss başına malzeme seti (önbellekli; görünümler `cloneCharacterMaterial` ile klonlar). */
export function bossMaterials(def: BossDef): Record<MaterialSlot, Material> {
  let set = cache.get(def.id);
  if (set) return set;
  const U = BOSS_SURFACE_UNIFORMS;
  U.uCrackScale.value = def.surface.crackScale;
  U.uCrackWidth.value = def.surface.crackWidth;
  U.uBump.value = def.surface.bump;
  U.uBumpScale.value = def.surface.bumpScale;
  const skin = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0,
    side: DoubleSide,
    emissive: new Color(def.palette.rune),
    emissiveIntensity: def.surface.ember,
  });
  skin.name = `char_rune_skin_${def.id}`;
  addEmberSkin(skin);
  const bone = new MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.15, side: DoubleSide });
  bone.name = `char_bone_${def.id}`;
  bone.userData['rim'] = true;
  bone.onBeforeCompile = (shader) => injectRim(shader, bone);
  bone.customProgramCacheKey = () => 'charRim';
  set = { body: skin, metal: bone, rune: getMaterial('rune', def.palette.rune) };
  cache.set(def.id, set);
  return set;
}
