/**
 * Envanter (Görev 6): sınırlı çanta, 5 ekipman yuvası, kuşan/çıkar, otomatik kuşanma (CP artıyorsa),
 * sat/parçala, altın + geliştirme taşı sayaçları. Saf TS; olaylar `emit` ile.
 */
import { INVENTORY_RULES, RARITY_DEFS, SLOTS, type SlotId } from '../data/items';
import type { DropOutcome, SimEmit } from './events';
import type { Item } from './items';
import { heroPower } from './power';
import type { SkillTree } from './skills';
import { roundAmount } from './num';
import { itemUpgradeCost, plusOf } from './progression';
import { UPGRADE_RULES } from '../data/progression';

/** Geliştirme sonucu: ok veya neden yapılamadığı. */
export type UpgradeResult = 'ok' | 'missing' | 'max' | 'gold' | 'stones';

export type Equipped = Record<SlotId, Item | null>;

export interface InventoryOptions {
  capacity?: number;
  autoEquip?: boolean;
  emit?: SimEmit;
}

const noopEmit: SimEmit = () => {};

/** Satış değeri (altın). */
export function sellValue(item: Item): number {
  return roundAmount(INVENTORY_RULES.sellBase * RARITY_DEFS[item.rarity].valueMult * item.level * (1 + UPGRADE_RULES.sellPerPlus * plusOf(item)));
}

/** Parçalama: altın + geliştirme taşı. */
export function salvageValue(item: Item): { gold: number; stones: number } {
  return {
    gold: roundAmount(sellValue(item) * INVENTORY_RULES.salvageGoldRatio, 0),
    stones: roundAmount(INVENTORY_RULES.stoneBase * RARITY_DEFS[item.rarity].valueMult),
  };
}

export class Inventory {
  /** Temel çanta kapasitesi; mağaza genişletmesi `bonusCapacity` (Görev 18). */
  readonly baseCapacity: number;
  bonusCapacity = 0;
  /** Çanta (kuşanılmamış eşyalar), ekleme sırasıyla. */
  readonly items: Item[] = [];
  readonly equipped: Equipped;
  gold = 0;
  stones = 0;
  autoEquip: boolean;
  /** Kahraman seviyesi (CP karşılaştırması için) — Combat günceller. */
  heroLevel = 1;
  /** Kahramanın yetenek ağacı (CP karşılaştırması için) — Combat bağlar (Görev 10). */
  skills: SkillTree | null = null;
  /** Ekipman değişince çağrılır (Combat kahraman statlarını yeniler ve `hero:equip` yayar). */
  onGearChange: ((slot: SlotId, item: Item | null) => void) | null = null;
  emit: SimEmit;

  constructor(opts: InventoryOptions = {}) {
    this.baseCapacity = opts.capacity ?? INVENTORY_RULES.capacity;
    this.autoEquip = opts.autoEquip ?? true;
    this.emit = opts.emit ?? noopEmit;
    this.equipped = {} as Equipped;
    for (const s of SLOTS) this.equipped[s] = null;
  }

  get capacity(): number {
    return this.baseCapacity + this.bonusCapacity;
  }

  /** Ek kapasiteyi ayarla (Görev 18: mağaza genişletmesi / kayıt yükleme). */
  setBonusCapacity(n: number): void {
    const v = Math.max(0, Math.floor(n));
    if (v === this.bonusCapacity) return;
    this.bonusCapacity = v;
    this.changed();
  }

  get count(): number {
    return this.items.length;
  }

  get full(): boolean {
    return this.items.length >= this.capacity;
  }

  equippedList(): (Item | null)[] {
    return SLOTS.map((s) => this.equipped[s]);
  }

  power(): number {
    return heroPower(this.heroLevel, this.equippedList(), this.skills);
  }

  /** Bu eşyayı kuşanınca CP ne kadar değişir (aynı yuvadakinin yerine). */
  powerDelta(item: Item): number {
    const cur = this.power();
    const gear = SLOTS.map((s) => (s === item.slot ? item : this.equipped[s]));
    return heroPower(this.heroLevel, gear, this.skills) - cur;
  }

  find(uid: number): Item | null {
    for (const it of this.items) if (it.uid === uid) return it;
    return null;
  }

  /** Çantaya ekle. Doluysa false. */
  add(item: Item): boolean {
    if (this.full) return false;
    this.items.push(item);
    this.changed();
    return true;
  }

  /**
   * Ganimet al: otomatik kuşanma açık ve CP artıyorsa kuşan (eskisi çantaya; çanta doluysa eskisi satılır),
   * değilse çantaya koy; çanta doluysa yeni eşyayı sat.
   */
  receive(item: Item): DropOutcome {
    if (this.autoEquip && this.powerDelta(item) > 0) {
      const old = this.equipped[item.slot];
      this.setSlot(item.slot, item);
      if (old) {
        if (this.full) this.gold += sellValue(old);
        else this.items.push(old);
      }
      this.changed();
      return 'equipped';
    }
    if (this.add(item)) return 'stored';
    this.gold += sellValue(item);
    this.changed();
    return 'sold';
  }

  /** Çantadaki eşyayı kuşan; yuvadaki eşya çantaya döner. */
  equip(uid: number): boolean {
    const i = this.indexOf(uid);
    if (i < 0) return false;
    const item = this.items[i]!;
    const old = this.equipped[item.slot];
    this.items.splice(i, 1);
    if (old) this.items.push(old);
    this.setSlot(item.slot, item);
    this.changed();
    return true;
  }

  /** Yuvayı boşalt (çanta doluysa false). */
  unequip(slot: SlotId): boolean {
    const old = this.equipped[slot];
    if (!old || this.full) return false;
    this.items.push(old);
    this.setSlot(slot, null);
    this.changed();
    return true;
  }

  /** Çantadaki eşyayı sat → altın. Döner: kazanılan altın (yoksa 0). */
  sell(uid: number): number {
    const i = this.indexOf(uid);
    if (i < 0) return 0;
    const [item] = this.items.splice(i, 1);
    const g = sellValue(item!);
    this.gold += g;
    this.changed();
    return g;
  }

  /** Çantadaki eşyayı parçala → altın + taş. */
  salvage(uid: number): { gold: number; stones: number } | null {
    const i = this.indexOf(uid);
    if (i < 0) return null;
    const [item] = this.items.splice(i, 1);
    const v = salvageValue(item!);
    this.gold += v.gold;
    this.stones += v.stones;
    this.changed();
    return v;
  }

  /** Çantada veya yuvada uid'li eşya (yuvadaysa slot). */
  locate(uid: number): { item: Item; slot: SlotId | null } | null {
    const it = this.find(uid);
    if (it) return { item: it, slot: null };
    for (const s of SLOTS) {
      const e = this.equipped[s];
      if (e && e.uid === uid) return { item: e, slot: s };
    }
    return null;
  }

  /** Bu eşya şu an geliştirilebilir mi (neden değilse o). */
  canUpgrade(uid: number): UpgradeResult {
    const loc = this.locate(uid);
    if (!loc) return 'missing';
    const cost = itemUpgradeCost(loc.item);
    if (!cost) return 'max';
    if (this.gold < cost.gold) return 'gold';
    if (this.stones < cost.stones) return 'stones';
    return 'ok';
  }

  /**
   * Eşyayı +1 geliştir (çanta veya yuva; başarısızlık yok). Altın (+ `stoneFromPlus` sonrası taş) harcanır.
   * Kuşanılmışsa `onGearChange` ile kahraman statları yenilenir.
   */
  upgrade(uid: number): UpgradeResult {
    const r = this.canUpgrade(uid);
    if (r !== 'ok') return r;
    const { item, slot } = this.locate(uid)!;
    const cost = itemUpgradeCost(item)!;
    this.gold -= cost.gold;
    this.stones -= cost.stones;
    item.plus = plusOf(item) + 1;
    if (slot) this.onGearChange?.(slot, item);
    this.changed();
    this.emit('item:upgrade', { uid, plus: item.plus });
    return 'ok';
  }

  /**
   * Kayıttan yükle (Görev 8): çanta + yuvalar + sayaçlar tek seferde değiştirilir.
   * Yuva başına `onGearChange` çağrılmaz; sonunda tek `onGearChange` (ilk yuva) ile kahraman yenilenir.
   */
  load(data: { items: readonly Item[]; equipped: Partial<Record<SlotId, Item | null>>; gold: number; stones: number; autoEquip: boolean }): void {
    this.items.length = 0;
    for (const it of data.items.slice(0, this.capacity)) this.items.push(it);
    for (const s of SLOTS) this.equipped[s] = data.equipped[s] ?? null;
    this.gold = data.gold;
    this.stones = data.stones;
    this.autoEquip = data.autoEquip;
    this.onGearChange?.(SLOTS[0], this.equipped[SLOTS[0]]);
    this.changed();
  }

  addGold(n: number): void {
    if (n === 0) return;
    this.gold += n;
    this.changed();
  }

  /** Taş ekle (Görev 17: giriş/görev ödülü). */
  addStones(n: number): void {
    if (!(n > 0)) return;
    this.stones += n;
    this.changed();
  }

  /** Altın harca (yetersizse false). */
  spendGold(n: number): boolean {
    if (n < 0 || this.gold < n) return false;
    this.gold -= n;
    this.changed();
    return true;
  }

  private indexOf(uid: number): number {
    for (let i = 0; i < this.items.length; i++) if (this.items[i]!.uid === uid) return i;
    return -1;
  }

  private setSlot(slot: SlotId, item: Item | null): void {
    this.equipped[slot] = item;
    this.onGearChange?.(slot, item);
  }

  private changed(): void {
    this.emit('inventory:changed', { count: this.items.length, capacity: this.capacity, gold: this.gold, stones: this.stones });
  }
}
