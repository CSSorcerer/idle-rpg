/** Eşya modeli + ekipman statlarının kahraman statlarına uygulanması (Görev 6). Saf TS. */
import type { CombatStats } from '../data/combat';
import type { ItemBaseId, ItemStatId, RarityId, SlotId } from '../data/items';
import { clamp, roundAmount } from './num';
import { itemMainValue } from './progression';

export interface ItemStat {
  stat: ItemStatId;
  value: number;
}

export interface Item {
  /** Oyun boyu benzersiz (ganimet sayacı). */
  uid: number;
  base: ItemBaseId;
  slot: SlotId;
  rarity: RarityId;
  level: number;
  /** Taban ana stat (geliştirme hariç; etkin değer `itemMainValue`). */
  main: ItemStat;
  subs: ItemStat[];
  /** Geliştirme seviyesi +0…+20 (Görev 9). Alan yoksa 0. */
  plus?: number;
}

export type GearStats = Record<ItemStatId, number>;

export function emptyGearStats(): GearStats {
  return { hp: 0, atk: 0, def: 0, critRate: 0, critDmg: 0, atkSpeed: 0, hpPct: 0, atkPct: 0 };
}

/** Kuşanılmış eşyaların stat toplamı. `out` verilirse sıfırlanıp yeniden kullanılır. */
export function sumGear(items: Iterable<Item | null | undefined>, out: GearStats = emptyGearStats()): GearStats {
  for (const k in out) out[k as ItemStatId] = 0;
  for (const it of items) {
    if (!it) continue;
    out[it.main.stat] += itemMainValue(it);
    for (const s of it.subs) out[s.stat] += s.value;
  }
  return out;
}

/** Taban statlara ekipman toplamını uygula: düz ekle → yüzde çarp; kritik eklenir; hız çarpılır. */
export function applyGear(base: CombatStats, g: GearStats): CombatStats {
  return {
    hp: roundAmount((base.hp + g.hp) * (1 + g.hpPct)),
    atk: roundAmount((base.atk + g.atk) * (1 + g.atkPct)),
    def: roundAmount(base.def + g.def, 0),
    atkSpeed: base.atkSpeed * (1 + g.atkSpeed),
    critRate: clamp(base.critRate + g.critRate, 0, 1),
    critDmg: base.critDmg + g.critDmg,
  };
}
