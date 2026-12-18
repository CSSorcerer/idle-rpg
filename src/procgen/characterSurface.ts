/**
 * Karakter katmanlı yüzey shader'ı (Görsel kalite aşama 4, TD-16). Dokusuz: tüm detay bağlama pozu konumundan
 * (`position` = skinning öncesi → desen animasyonla kaymaz) ve köşe başına `surf` özniteliğinden hesaplanır.
 *
 * `surf.x` = yüzey türü (`SURF`), `surf.y` = kenar ölçüsü (keskin kenar / açık plaka kenarı, `skinned.ts`).
 * - metal/süs: lekeli kararma (grime) + kenarlarda parlak çıplak çelik aşınması + ince çizikler + dövme çukurları.
 * - kumaş: lekeli renk + lif dokusu, açık kenarda (etek ucu) koyulaşma; işlenmiş deri: damar + kenarda cila.
 * - kemik: çatlak/oyuk koyuluğu; kürk: uzamış tel deseni; zincir: sık halka deseni.
 * - Tümü: ayak hizasında kir. `uCharDetail` 1 (medium/high): gürültü katmanları + türev tabanlı kabartı normali;
 *   0 (low): yalnız tür pürüzlülüğü/metalikliği + gürültüsüz kenar aşınması + kir (gürültü örneği yok).
 *   Uniform dal → kalite değişiminde yeniden derleme yok.
 * Ayarlar `data/presentation` `CHARACTER_SURFACE`. Uygulama: `procgen/materials` (gövde + metal yuvası).
 */
import { Color } from 'three';
import { CHARACTER_SURFACE as S } from '../data/presentation';

/** Yüzey türü kodları (`surf.x`). Sıra `CHARACTER_SURFACE.roughness/metalness` dizileriyle aynı. */
export const SURF = { skin: 0, cloth: 1, leather: 2, bone: 3, fur: 4, metal: 5, trim: 6, plain: 7, mail: 8 } as const;
export type SurfKind = (typeof SURF)[keyof typeof SURF];

/** Paylaşılan uniform (tüm karakter gövde/metal malzemeleri ve klonları aynı nesneyi kullanır). */
export const CHAR_SURFACE_UNIFORMS = { uCharDetail: { value: 1 } };

/** Kalite ön ayarı (`QualityPreset.characterDetail`). */
export function setCharacterSurfaceDetail(on: boolean): void {
  CHAR_SURFACE_UNIFORMS.uCharDetail.value = on ? 1 : 0;
}

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : String(x));
const arr = (a: readonly number[]): string => `float[${a.length}](${a.map(f).join(', ')})`;
const lin = (hex: number): string => {
  const c = new Color(hex);
  return `vec3(${f(+c.r.toFixed(4))}, ${f(+c.g.toFixed(4))}, ${f(+c.b.toFixed(4))})`;
};

const COMMON = /* glsl */ `
uniform float uCharDetail;
varying vec2 vSurf;
varying vec3 vRest;
const float SURF_ROUGH[${S.roughness.length}] = ${arr(S.roughness)};
const float SURF_METAL[${S.metalness.length}] = ${arr(S.metalness)};
float chash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float cnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(chash(i), chash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(chash(i + vec3(0.0, 1.0, 0.0)), chash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(chash(i + vec3(0.0, 0.0, 1.0)), chash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(chash(i + vec3(0.0, 1.0, 1.0)), chash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
`;

const W = S.wear;
const COLOR = /* glsl */ `
  int sKind = int(vSurf.x + 0.5);
  float sEdge = vSurf.y;
  float sRough = SURF_ROUGH[sKind];
  float sMetal = SURF_METAL[sKind];
  float sH = 0.0;
  bool sDetail = uCharDetail > 0.5;
  if (sKind == ${SURF.metal} || sKind == ${SURF.trim}) {
    float wearN = sEdge;
    if (sDetail) {
      float g1 = cnoise(vRest * ${f(S.grime.scale)});
      float g2 = cnoise(vRest * ${f(S.grime.scale * 2.7)} + 5.0);
      float clean = smoothstep(0.3, 0.75, g1 * 0.65 + g2 * 0.35);
      diffuseColor.rgb *= 1.0 - ${f(S.grime.strength)} * (1.0 - clean);
      sRough += (1.0 - clean) * ${f(S.grime.roughness)};
      wearN += (g2 - 0.5) * ${f(W.noise)};
      float sc = 1.0 - abs(cnoise(vRest * vec3(${f(S.scratch.scale)}, ${f(S.scratch.scale * 0.12)}, ${f(S.scratch.scale)})) * 2.0 - 1.0);
      float scratch = smoothstep(${f(S.scratch.threshold)}, 1.0, sc);
      wearN = max(wearN, scratch * ${f(W.threshold + W.soft * 0.5)});
      sH = g1 * 0.5 + g2 * 0.3 - scratch * 0.5;
    }
    float wear = smoothstep(${f(W.threshold)}, ${f(W.threshold + W.soft)}, wearN);
    vec3 bare = sKind == ${SURF.trim} ? diffuseColor.rgb * 1.7 + 0.04 : ${lin(W.color)};
    diffuseColor.rgb = mix(diffuseColor.rgb, bare, wear * ${f(W.strength)});
    sRough = mix(sRough, ${f(W.roughness)}, wear);
    sMetal = mix(sMetal, 1.0, wear);
  } else if (sKind == ${SURF.cloth}) {
    diffuseColor.rgb *= 1.0 - ${f(S.cloth.hemDarken)} * sEdge;
    if (sDetail) {
      float n = cnoise(vRest * ${f(S.cloth.scale)});
      float fib = cnoise(vRest * vec3(${f(S.cloth.fiber)}, ${f(S.cloth.fiber * 0.15)}, ${f(S.cloth.fiber)}));
      diffuseColor.rgb *= 1.0 - ${f(S.cloth.mottle)} * (1.0 - n) + 0.12 * (fib - 0.5);
      sH = n * 0.6 + fib * 0.35;
    }
  } else if (sKind == ${SURF.leather}) {
    diffuseColor.rgb *= 1.0 + ${f(W.leatherPolish)} * sEdge;
    sRough -= ${f(W.leatherPolish)} * sEdge;
    if (sDetail) {
      float n = cnoise(vRest * ${f(S.leather.scale)});
      float crease = 1.0 - abs(cnoise(vRest * ${f(S.leather.scale * 0.5)} + 9.0) * 2.0 - 1.0);
      diffuseColor.rgb *= 1.0 - ${f(S.leather.mottle)} * (1.0 - n) - 0.25 * smoothstep(0.85, 1.0, crease);
      sRough += (n - 0.5) * 0.2;
      sH = n * 0.5 - crease * 0.3;
    }
  } else if (sKind == ${SURF.bone}) {
    // Kemik: geniş lekeli sararma + oyuklarda koyulaşma (ince çatlak bu ölçekte nokta gibi okunuyordu).
    if (sDetail) {
      float n = cnoise(vRest * ${f(S.bone.scale)});
      float n2 = cnoise(vRest * ${f(S.bone.scale * 2.3)} + 3.0);
      diffuseColor.rgb *= 1.0 - ${f(S.bone.crack)} * (1.0 - n) * (0.6 + 0.4 * n2);
      sH = n * 0.5 + n2 * 0.3;
    }
  } else if (sKind == ${SURF.fur}) {
    if (sDetail) {
      float n = cnoise(vRest * vec3(${f(S.fur.scale)}, ${f(S.fur.scale * S.fur.stretch)}, ${f(S.fur.scale)}));
      diffuseColor.rgb *= 1.0 - ${f(S.fur.contrast)} * (1.0 - n);
      sH = n;
    }
  } else if (sKind == ${SURF.mail}) {
    if (sDetail) {
      vec3 mp = vRest * ${f(S.mail.scale)};
      float rings = abs(sin(mp.x + mp.z) * sin(mp.y * 1.7));
      diffuseColor.rgb *= 1.0 - ${f(S.mail.contrast)} * (1.0 - rings);
      sH = rings;
    }
  } else if (sKind == ${SURF.skin}) {
    if (sDetail) sH = cnoise(vRest * 70.0) * 0.25;
  }
  diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, ${f(S.dirt.height)}, vRest.y)) * ${f(S.dirt.strength)};
`;

const BUMP = /* glsl */ `
  if (sDetail) {
    // Türev tabanlı kabartı (dokusuz ince detay normali).
    vec3 cdpx = dFdx(-vViewPosition);
    vec3 cdpy = dFdy(-vViewPosition);
    float cdhx = dFdx(sH) * ${f(S.bump)} * 0.01;
    float cdhy = dFdy(sH) * ${f(S.bump)} * 0.01;
    vec3 cr1 = cross(cdpy, normal);
    vec3 cr2 = cross(normal, cdpx);
    float cdet = dot(cdpx, cr1);
    vec3 cgrad = sign(cdet) * (cdhx * cr1 + cdhy * cr2);
    normal = normalize(abs(cdet) * normal - cgrad);
  }
`;

/** Katmanlı yüzey enjeksiyonu (kenar ışığından önce çağrılır; `#include` kancalarını değiştirir). */
export function injectSurface(shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }): void {
  shader.uniforms['uCharDetail'] = CHAR_SURFACE_UNIFORMS.uCharDetail;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 surf;\nvarying vec2 vSurf;\nvarying vec3 vRest;\n#ifdef CHAR_REST_ATTR\nattribute vec3 rest;\n#endif')
    // Aşama 5: pozu pişirilmiş statik geometri (ceset) desen/kir için bağlama pozu konumunu ayrı öznitelikte taşır.
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSurf = surf;\n#ifdef CHAR_REST_ATTR\n  vRest = rest;\n#else\n  vRest = position;\n#endif');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${COMMON}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(sRough, 0.06, 1.0);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = sMetal;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`);
}
