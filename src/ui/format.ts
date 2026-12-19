/** UI biçimlendirme yardımcıları (Görev 7). Saf TS, DOM yok. */
import { RARITIES, RARITY_DEFS, type ItemStatId } from '../data/items';
import { ITEM_NAMES, OFFLINE_TEXT, RARITY_NAMES, SLOT_NAMES, STAT_LABELS, UI_RULES } from '../data/ui';
import type { Item, ItemStat } from '../sim/items';
import { plusOf } from '../sim/progression';

const SUFFIX = ['', 'K', 'M', 'B', 'T'];

/** Kısa sayı: <10 000 tam sayı (binlik ayırıcısız), üstü 12.3K / 456K / 7.8M … (aşağı yuvarlar). */
export function formatNum(n: number): string {
  let v = Math.max(0, Math.round(n));
  if (v < 10000) return String(v);
  let tier = 0;
  while (v >= 1000 && tier < SUFFIX.length - 1) {
    v /= 1000;
    tier++;
  }
  const s = v < 100 ? (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.floor(v));
  return s + SUFFIX[tier];
}

/** Alt menü rozeti: 1…99 aynen, üstü "99+" (rozet taşmasın). */
export function badgeText(n: number, max: number = UI_RULES.badgeMax): string {
  const v = Math.max(0, Math.floor(n));
  return v > max ? `${max}+` : String(v);
}

/** İşaretli CP farkı: +120 / −35 / 0. */
export function formatDelta(n: number): string {
  const r = Math.round(n);
  if (r > 0) return `+${formatNum(r)}`;
  if (r < 0) return `−${formatNum(-r)}`;
  return '0';
}

export function statValue(stat: ItemStatId, value: number): string {
  if (STAT_LABELS[stat].pct) {
    const p = value * 100;
    return `+${p >= 10 ? Math.round(p) : Math.round(p * 10) / 10}%`;
  }
  return `+${formatNum(value)}`;
}

export function statLine(s: ItemStat): { name: string; value: string } {
  return { name: STAT_LABELS[s.stat].name, value: statValue(s.stat, s.value) };
}

export function itemName(item: Item): string {
  return ITEM_NAMES[item.base];
}

/** Ad + geliştirme: "Paslı Kılıç +3". */
export function itemTitle(item: Item): string {
  const p = plusOf(item);
  return p > 0 ? `${ITEM_NAMES[item.base]} +${p}` : ITEM_NAMES[item.base];
}

export function slotName(item: Item): string {
  return SLOT_NAMES[item.slot];
}

export function rarityName(item: Item): string {
  return RARITY_NAMES[item.rarity];
}

export function rarityColor(item: Item): string {
  return RARITY_DEFS[item.rarity].color;
}

export function rarityRank(item: Item): number {
  return RARITIES.indexOf(item.rarity);
}

/** Çanta görünüm sırası: nadirlik ↓, seviye ↓, uid ↓ (yeni önce). Girdiyi değiştirmez. */
export function sortBag(items: readonly Item[]): Item[] {
  return items.slice().sort((a, b) => rarityRank(b) - rarityRank(a) || b.level - a.level || b.uid - a.uid);
}

/** Boss süresi: 0:27 */
export function formatTimer(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Süre: "3 sa 12 dk" / "12 dk" / "45 sn" (aşağı yuvarlar). */
export function formatDuration(ms: number): string {
  const u = OFFLINE_TEXT.units;
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h > 0) return m > 0 ? `${h} ${u.h} ${m} ${u.m}` : `${h} ${u.h}`;
  if (m > 0) return `${m} ${u.m}`;
  return `${sec} ${u.s}`;
}
