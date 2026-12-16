/** Paylaşılan karakter malzemeleri. Renk vertex color'dan gelir; böylece tüm karakterler aynı malzemeleri kullanır. */
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import type { MaterialSlot } from './humanoid/parts';

let body: MeshStandardMaterial | null = null;
let metal: MeshStandardMaterial | null = null;
const runes = new Map<number, MeshStandardMaterial>();

export function getMaterial(slot: MaterialSlot, runeColor: number): MeshStandardMaterial {
  if (slot === 'body') {
    body ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: DoubleSide });
    body.name = 'char_body';
    return body;
  }
  if (slot === 'metal') {
    metal ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.75, flatShading: true, side: DoubleSide });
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
