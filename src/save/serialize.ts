/**
 * Combat ↔ kayıt dönüşümü (Görev 8). Saf TS. Yükleme dalga başından başlar (savaş anı kaydedilmez).
 */
import { SLOTS, type SlotId } from '../data/items';
import { Combat, type CombatOptions } from '../sim/Combat';
import type { Item } from '../sim/items';
import { SAVE_VERSION, defaultSettings, sanitizeGameplay, sanitizeGraphics, type SaveData, type SaveSettings } from './schema';
import { defaultEconomy, type EconomyState } from '../sim/economy';
import { defaultShop, type ShopState } from '../sim/shop';

const cloneItem = (it: Item): Item => ({ ...it, main: { ...it.main }, subs: it.subs.map((s) => ({ ...s })), plus: it.plus ?? 0 });

/** Combat'ın kalıcı durumunun anlık görüntüsü (derin kopya, JSON'a uygun). */
export function snapshot(c: Combat, now: number, settings: SaveSettings = defaultSettings(), economy: EconomyState = defaultEconomy(), shop: ShopState = defaultShop()): SaveData {
  const inv = c.inventory;
  const equipped = {} as Record<SlotId, Item | null>;
  for (const s of SLOTS) {
    const it = inv.equipped[s];
    equipped[s] = it ? cloneItem(it) : null;
  }
  return {
    version: SAVE_VERSION,
    savedAt: now,
    seed: c.seed,
    stage: c.stage,
    farming: c.farming,
    heroLevel: c.hero.level,
    heroXp: c.heroXp,
    skills: c.skills.toJSON(),
    settings: { audio: { ...settings.audio }, graphics: sanitizeGraphics(settings.graphics), gameplay: sanitizeGameplay(settings.gameplay) },
    economy: {
      diamonds: economy.diamonds,
      login: { ...economy.login },
      quests: { date: economy.quests.date, progress: { ...economy.quests.progress }, claimed: [...economy.quests.claimed] },
    },
    shop: { ...shop },
    combatRng: c.rngState,
    loot: c.loot.getState(),
    inventory: {
      gold: inv.gold,
      stones: inv.stones,
      autoEquip: inv.autoEquip,
      items: inv.items.map(cloneItem),
      equipped,
    },
  };
}

/** Kayıttan Combat kur. `opts` emit vb. için (seed/stage/heroLevel kayıttan gelir). */
export function restoreCombat(save: SaveData, opts: Omit<CombatOptions, 'seed' | 'startStage' | 'heroLevel'> = {}): Combat {
  const c = new Combat({ ...opts, seed: save.seed, startStage: save.stage, heroLevel: save.heroLevel });
  applySave(c, save);
  return c;
}

/** Var olan (henüz adım atmamış) Combat'a kaydı uygula. */
export function applySave(c: Combat, save: SaveData): void {
  if (c.seed !== save.seed) throw new Error('applySave: seed uyuşmuyor');
  c.stage = save.stage;
  c.farming = save.farming;
  c.rngState = save.combatRng;
  c.loot.setState(save.loot);
  const inv = save.inventory;
  const equipped = {} as Record<SlotId, Item | null>;
  for (const s of SLOTS) equipped[s] = inv.equipped[s] ? cloneItem(inv.equipped[s]!) : null;
  c.inventory.setBonusCapacity(save.shop.inventoryBonus);
  c.inventory.load({ items: inv.items.map(cloneItem), equipped, gold: inv.gold, stones: inv.stones, autoEquip: inv.autoEquip });
  c.setHeroLevel(save.heroLevel);
  c.heroXp = save.heroXp;
  c.skills.load(save.skills, save.heroLevel);
  c.skillsChanged();
}
