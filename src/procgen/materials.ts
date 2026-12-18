/** Paylaşılan karakter malzemeleri. Renk vertex color'dan gelir; böylece tüm karakterler aynı malzemeleri kullanır. */
import { Color, DoubleSide, MeshStandardMaterial, type Material } from 'three';
import type { MaterialSlot } from './skinned';
import { CHARACTER_RIM } from '../data/presentation';

/**
 * Karakter kenar ışığı (Görsel kalite aşama 1): görüş açısına dik yüzeylere (siluet) eklenen soğuk emissive —
 * koyu zeminde kahraman/düşman okunabilirliği. Tek paylaşılan uniform; arena rengi `Arena` yazar
 * (`ArenaDef.rim`). Işık hesabı yok (fragment başına bir dot + pow) → tüm kalitelerde.
 */
export const RIM_UNIFORMS = {
  uRimColor: { value: new Color(CHARACTER_RIM.color).multiplyScalar(CHARACTER_RIM.intensity) },
  uRimPower: { value: CHARACTER_RIM.power },
};

/** Malzemeye kenar ışığı enjekte eder (`userData.rim` → `cloneCharacterMaterial` klonda yeniden uygular). */
export function addCharacterRim(mat: MeshStandardMaterial): void {
  mat.userData['rim'] = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uRimColor'] = RIM_UNIFORMS.uRimColor;
    shader.uniforms['uRimPower'] = RIM_UNIFORMS.uRimPower;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimPower;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  float rimNV = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
  // Üst kenarlar daha parlak (ay yukarıdan): görünüm uzayı normalinin y'si.
  totalEmissiveRadiance += uRimColor * pow(rimNV, uRimPower) * (0.55 + 0.45 * saturate(normal.y + 0.3));`,
      );
  };
  mat.customProgramCacheKey = () => 'charRim';
}

/** Malzeme klonu (görünüme özel renk/opaklık için); kenar ışığı enjeksiyonu klona da uygulanır. */
export function cloneCharacterMaterial<M extends Material>(m: M): M {
  const c = m.clone() as M;
  if (m.userData['rim'] && (c as unknown as MeshStandardMaterial).isMeshStandardMaterial) addCharacterRim(c as unknown as MeshStandardMaterial);
  return c;
}

let body: MeshStandardMaterial | null = null;
let metal: MeshStandardMaterial | null = null;
const runes = new Map<number, MeshStandardMaterial>();

export function getMaterial(slot: MaterialSlot, runeColor: number): MeshStandardMaterial {
  if (slot === 'body') {
    if (!body) {
      body = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: DoubleSide });
      addCharacterRim(body);
    }
    body.name = 'char_body';
    return body;
  }
  if (slot === 'metal') {
    if (!metal) {
      metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.75, flatShading: true, side: DoubleSide });
      addCharacterRim(metal);
    }
    metal.name = 'char_metal';
    return metal;
  }
  let m = runes.get(runeColor);
  if (!m) {
    m = new MeshStandardMaterial({ color: 0x000000, emissive: new Color(runeColor), emissiveIntensity: 2.2, roughness: 1 });
    m.name = `char_rune_${runeColor.toString(16)}`;
    runes.set(runeColor, m);
  }
  return m;
}
