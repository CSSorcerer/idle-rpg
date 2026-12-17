/**
 * Kayıt şeması + migration zinciri (Görev 8, TD-05). Saf TS (DOM/Three yok).
 * `MIGRATIONS[v]` v → v+1 dönüştürür; yükleme sürümü `SAVE_VERSION`'a kadar sırayla yükseltir.
 */
import { ITEM_BASES, ITEM_STATS, RARITIES, SLOTS, type SlotId } from '../data/items';
import { hashSeed } from '../core/rng';
import type { Item } from '../sim/items';
import { UPGRADE_RULES } from '../data/progression';
import { isSkillId, skillMaxRank, type SkillId } from '../data/skills';
import { skillPointsAt, spentPoints, type SkillRanks } from '../sim/skills';
import { AUDIO_DEFAULTS, type AudioSettings } from '../data/audio';
import { ECONOMY_RULES, QUESTS, isQuestId, type QuestId } from '../data/economy';
import { defaultEconomy, emptyProgress, type EconomyState } from '../sim/economy';
import { SHOP_RULES, STORE_RULES } from '../data/shop';
import { defaultShop, type ShopState } from '../sim/shop';
import { isQualityLevel, type QualityLevel } from '../render/QualitySettings';
import { FPS_CAPS, type FpsCap } from '../data/platform';
import { TIP_IDS, type TipId } from '../data/ui';

export const SAVE_VERSION = 7;

export interface SaveV1 {
  version: 1;
  /** Son kayıt zamanı (Date.now(), ms). */
  savedAt: number;
  seed: number;
  stage: number;
  farming: boolean;
  heroLevel: number;
  /** Savaş RNG durumu (dalga başından devam). */
  combatRng: number;
  loot: { nextItemUid: number; rng: number };
  inventory: {
    gold: number;
    stones: number;
    autoEquip: boolean;
    items: Item[];
    equipped: Record<SlotId, Item | null>;
  };
}

/** v2 (Görev 9): kahraman XP birikimi + eşyalarda `plus` (+0…+20). */
export interface SaveV2 extends Omit<SaveV1, 'version'> {
  version: 2;
  /** Mevcut seviyedeki XP birikimi. */
  heroXp: number;
}

/** v3 (Görev 10): öğrenilmiş yetenek rank'ları (kimlik → rank). */
export interface SaveV3 extends Omit<SaveV2, 'version'> {
  version: 3;
  skills: SkillRanks;
}

/** Oyuncu ayarları (Görev 16): şimdilik ses. */
/**
 * Grafik ayarları (Görev 19, v6 içinde isteğe bağlı alan — sürüm artmadı; yoksa varsayılan).
 * `quality`: kullanıcı seçimi ('auto' = otomatik); `autoLevel`: otomatik ölçümün sonucu (null = henüz ölçülmedi).
 */
export interface GraphicsSettings {
  quality: QualityLevel | 'auto';
  autoLevel: QualityLevel | null;
  fpsCap: FpsCap;
}

export const defaultGraphics = (): GraphicsSettings => ({ quality: 'auto', autoLevel: null, fpsCap: 60 });

/**
 * Oynanış ayarları (Görev 22, v7 içinde isteğe bağlı alan — sürüm artmadı; yoksa varsayılan).
 * `autoAdvance`: farm'dan otomatik ilerleme; `tips`: görülen onboarding ipuçları.
 */
export interface GameplaySettings {
  autoAdvance: boolean;
  tips: TipId[];
}

export const defaultGameplay = (): GameplaySettings => ({ autoAdvance: true, tips: [] });

/** Oynanış ayarlarını doğrula; bozuk alan varsayılana düşer, bilinmeyen ipucu kimliği atılır (kayıt reddedilmez). */
export function sanitizeGameplay(x: unknown): GameplaySettings {
  const d = defaultGameplay();
  if (!isObj(x)) return d;
  const tips = Array.isArray(x.tips) ? TIP_IDS.filter((id) => (x.tips as unknown[]).includes(id)) : d.tips;
  return { autoAdvance: typeof x.autoAdvance === 'boolean' ? x.autoAdvance : d.autoAdvance, tips };
}

export interface SaveSettings {
  audio: AudioSettings;
  graphics?: GraphicsSettings;
  gameplay?: GameplaySettings;
}

export const defaultSettings = (): SaveSettings => ({ audio: { ...AUDIO_DEFAULTS }, graphics: defaultGraphics(), gameplay: defaultGameplay() });

/** Grafik ayarlarını doğrula; eksik/bozuk alan varsayılana düşer (ayar yüzünden kayıt reddedilmez). */
export function sanitizeGraphics(x: unknown): GraphicsSettings {
  const d = defaultGraphics();
  if (!isObj(x)) return d;
  return {
    quality: x.quality === 'auto' || isQualityLevel(x.quality) ? x.quality : d.quality,
    autoLevel: isQualityLevel(x.autoLevel) ? x.autoLevel : null,
    fpsCap: (FPS_CAPS as readonly unknown[]).includes(x.fpsCap) ? (x.fpsCap as FpsCap) : d.fpsCap,
  };
}

/** v4 (Görev 16): ayarlar (ses düzeyleri + sessiz). */
export interface SaveV4 extends Omit<SaveV3, 'version'> {
  version: 4;
  settings: SaveSettings;
}

/** v5 (Görev 17): ekonomi (elmas, günlük giriş, günlük görevler). */
export interface SaveV5 extends Omit<SaveV4, 'version'> {
  version: 5;
  economy: EconomyState;
}

/** v6 (Görev 18): mağaza (üyelik, başlangıç paketi, ek yuva, 2× hız, reklam sayacı, üyelik günlüğü). */
export interface SaveV6 extends Omit<SaveV5, 'version'> {
  version: 6;
  shop: ShopState;
}

/** v7 (Görev 20): mağaza `orders` (teslim edilmiş sipariş anahtarları — tekrar teslim koruması). */
export interface SaveV7 extends Omit<SaveV6, 'version'> {
  version: 7;
}

export type SaveData = SaveV7;

type Json = Record<string, unknown>;

/** Sıralı migration'lar: indeks = kaynak sürüm. */
export const MIGRATIONS: ((d: Json) => Json)[] = [
  // v0 (sürüm alanı olmayan ilk biçim: { seed, stage, gold, savedAt? }) → v1
  (d) => {
    const equipped: Json = {};
    for (const s of SLOTS) equipped[s] = null;
    const seed = typeof d.seed === 'number' ? d.seed >>> 0 : 1;
    return {
      version: 1,
      savedAt: typeof d.savedAt === 'number' ? d.savedAt : 0,
      seed,
      stage: d.stage ?? 1,
      farming: false,
      heroLevel: d.heroLevel ?? 1,
      // RNG'ler seed'in başlangıç durumundan (Combat/Loot kurucularıyla aynı).
      combatRng: hashSeed(`combat|${seed}`),
      loot: { nextItemUid: 1, rng: hashSeed(`loot|${seed}`) },
      inventory: { gold: d.gold ?? 0, stones: 0, autoEquip: true, items: [], equipped },
    };
  },
  // v1 → v2: heroXp = 0, her eşyaya plus = 0 (çanta + yuvalar).
  (d) => {
    const withPlus = (it: unknown) => (isObj(it) ? { ...it, plus: it.plus ?? 0 } : it);
    const inv = isObj(d.inventory) ? d.inventory : {};
    const eq = isObj(inv.equipped) ? inv.equipped : {};
    const equipped: Json = {};
    for (const k of Object.keys(eq)) equipped[k] = eq[k] == null ? null : withPlus(eq[k]);
    return {
      ...d,
      version: 2,
      heroXp: 0,
      inventory: { ...inv, items: Array.isArray(inv.items) ? inv.items.map(withPlus) : inv.items, equipped },
    };
  },
  // v2 → v3: yetenek ağacı boş (puanlar seviyeden hesaplanır, hepsi harcanmamış).
  (d) => ({ ...d, version: 3, skills: {} }),
  // v3 → v4: varsayılan ayarlar.
  (d) => ({ ...d, version: 4, settings: defaultSettings() }),
  // v4 → v5: boş ekonomi (elmas 0, giriş döngüsü başta, görevler ilk günde kurulur).
  (d) => ({ ...d, version: 5, economy: defaultEconomy() }),
  // v5 → v6: boş mağaza durumu (üyelik yok, paket alınmamış, ek yuva 0).
  (d) => ({ ...d, version: 6, shop: defaultShop() }),
  (d) => ({ ...d, version: 7, shop: isObj(d.shop) ? { ...d.shop, orders: [] } : d.shop }),
];

export class SaveError extends Error {}

/** Ham JSON (dize veya nesne) → doğrulanmış güncel kayıt. Bozuksa `SaveError`. */
export function parseSave(raw: unknown): SaveData {
  let d: unknown = raw;
  if (typeof raw === 'string') {
    try {
      d = JSON.parse(raw);
    } catch {
      throw new SaveError('JSON çözülemedi');
    }
  }
  if (!isObj(d)) throw new SaveError('kayıt nesne değil');
  const v0: unknown = d.version === undefined ? 0 : d.version;
  if (typeof v0 !== 'number' || !Number.isInteger(v0) || v0 < 0) throw new SaveError(`geçersiz sürüm: ${String(v0)}`);
  if (v0 > SAVE_VERSION) throw new SaveError(`gelecek sürüm: ${v0}`);
  let v = v0;
  let cur: Json = d;
  while (v < SAVE_VERSION) {
    cur = MIGRATIONS[v]!(cur);
    v++;
  }
  return validateV7(cur);
}

function isObj(x: unknown): x is Json {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function num(o: Json, k: string, min = -Infinity, int = false): number {
  const x = o[k];
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || (int && !Number.isInteger(x))) throw new SaveError(`alan: ${k}`);
  return x;
}

function bool(o: Json, k: string): boolean {
  if (typeof o[k] !== 'boolean') throw new SaveError(`alan: ${k}`);
  return o[k] as boolean;
}

function validItem(x: unknown): Item {
  if (!isObj(x)) throw new SaveError('eşya');
  const base = x.base as string;
  if (!(base in ITEM_BASES)) throw new SaveError(`eşya tabanı: ${base}`);
  if (!RARITIES.includes(x.rarity as never)) throw new SaveError('eşya nadirliği');
  const def = ITEM_BASES[base as keyof typeof ITEM_BASES];
  if (x.slot !== def.slot) throw new SaveError('eşya yuvası');
  const stat = (s: unknown) => {
    if (!isObj(s) || !ITEM_STATS.includes(s.stat as never)) throw new SaveError('eşya statı');
    return { stat: s.stat as Item['main']['stat'], value: num(s, 'value') };
  };
  if (!Array.isArray(x.subs)) throw new SaveError('alt statlar');
  return {
    uid: num(x, 'uid', 1, true),
    base: base as Item['base'],
    slot: def.slot,
    rarity: x.rarity as Item['rarity'],
    level: num(x, 'level', 1, true),
    main: stat(x.main),
    subs: x.subs.map(stat),
    plus: plusField(x),
  };
}

function plusField(x: Json): number {
  const p = num(x, 'plus', 0, true);
  if (p > UPGRADE_RULES.maxPlus) throw new SaveError('eşya plus');
  return p;
}

function validateV7(d: Json): SaveV7 {
  if (d.version !== 7) throw new SaveError('sürüm 7 değil');
  const base = validateCore(d);
  return {
    ...base,
    version: 7,
    skills: validSkills(d.skills, base.heroLevel),
    settings: validSettings(d.settings),
    economy: validEconomy(d.economy),
    shop: validShop(d.shop),
  };
}

/** Mağaza: zamanlar ≥ 0, ek yuva 0..maxBonus, reklam sayacı 0..günlük sınır. */
function validShop(x: unknown): ShopState {
  if (!isObj(x)) throw new SaveError('mağaza');
  const inventoryBonus = num(x, 'inventoryBonus', 0, true);
  if (inventoryBonus > SHOP_RULES.bagExpand.maxBonus) throw new SaveError('ek yuva');
  const adsUsed = num(x, 'adsUsed', 0, true);
  if (adsUsed > SHOP_RULES.ads.dailyLimit) throw new SaveError('reklam sayacı');
  return {
    membershipUntil: num(x, 'membershipUntil', 0),
    starterBought: bool(x, 'starterBought'),
    inventoryBonus,
    speedUntil: num(x, 'speedUntil', 0),
    adsDate: num(x, 'adsDate', -1, true),
    adsUsed,
    memberClaimDay: num(x, 'memberClaimDay', -1, true),
    orders: validOrders(x.orders),
  };
}

/** Sipariş anahtarları: dizi, boş olmayan dizgeler (≤ 256 karakter), en çok `maxOrders` (fazlası eskiden kırpılır). */
function validOrders(x: unknown): string[] {
  if (!Array.isArray(x)) throw new SaveError('siparişler');
  for (const k of x) if (typeof k !== 'string' || k.length === 0 || k.length > 256) throw new SaveError('sipariş anahtarı');
  return (x as string[]).slice(-STORE_RULES.maxOrders);
}

/** Ekonomi: elmas tam sayı ≥ 0, giriş günü 0..döngü, görev kimlikleri geçerli; ilerleme hedefle sınırlanır. */
function validEconomy(x: unknown): EconomyState {
  if (!isObj(x) || !isObj(x.login) || !isObj(x.quests)) throw new SaveError('ekonomi');
  const diamonds = num(x, 'diamonds', 0, true);
  if (diamonds > ECONOMY_RULES.maxDiamonds) throw new SaveError('elmas');
  const day = num(x.login, 'day', 0, true);
  if (day > ECONOMY_RULES.loginCycle) throw new SaveError('giriş günü');
  const q = x.quests;
  if (!isObj(q.progress) || !Array.isArray(q.claimed)) throw new SaveError('görevler');
  const progress = emptyProgress();
  for (const k of Object.keys(q.progress)) {
    if (!isQuestId(k)) throw new SaveError(`görev: ${k}`);
    progress[k] = Math.min(QUESTS[k].target, num(q.progress, k, 0, true));
  }
  const claimed: QuestId[] = [];
  for (const c of q.claimed) {
    if (typeof c !== 'string' || !isQuestId(c) || claimed.includes(c)) throw new SaveError('alınan görev');
    claimed.push(c);
  }
  return {
    diamonds,
    login: { day, lastClaim: num(x.login, 'lastClaim', -1, true) },
    quests: { date: num(q, 'date', -1, true), progress, claimed },
  };
}

/** Ayarlar: ses düzeyleri 0..1, sessiz boolean; aksi → SaveError. */
function validSettings(x: unknown): SaveSettings {
  if (!isObj(x) || !isObj(x.audio)) throw new SaveError('ayarlar');
  const a = x.audio;
  const lvl = (k: keyof AudioSettings): number => {
    const v = num(a, k, 0);
    if (v > 1) throw new SaveError(`ses: ${k}`);
    return v;
  };
  return { audio: { master: lvl('master'), music: lvl('music'), sfx: lvl('sfx'), muted: bool(a, 'muted') }, graphics: sanitizeGraphics(x.graphics), gameplay: sanitizeGameplay(x.gameplay) };
}

/** Yetenek rank'ları: bilinmeyen kimlik / geçersiz rank / bütçe aşımı → SaveError. */
function validSkills(x: unknown, level: number): SkillRanks {
  if (!isObj(x)) throw new SaveError('yetenekler');
  const out: SkillRanks = {};
  for (const k of Object.keys(x)) {
    if (!isSkillId(k)) throw new SaveError(`yetenek: ${k}`);
    const r = num(x, k, 0, true);
    if (r > skillMaxRank(k as SkillId)) throw new SaveError(`yetenek rank: ${k}`);
    if (r > 0) out[k as SkillId] = r;
  }
  if (spentPoints(out) > skillPointsAt(level)) throw new SaveError('yetenek puanı aşıldı');
  return out;
}

function validateCore(d: Json): Omit<SaveV2, 'version'> {
  const loot = d.loot, inv = d.inventory;
  if (!isObj(loot) || !isObj(inv)) throw new SaveError('loot/inventory');
  if (!Array.isArray(inv.items) || !isObj(inv.equipped)) throw new SaveError('envanter');
  const eqIn = inv.equipped;
  const equipped = {} as Record<SlotId, Item | null>;
  for (const s of SLOTS) {
    const it = eqIn[s] == null ? null : validItem(eqIn[s]);
    if (it && it.slot !== s) throw new SaveError('yuva uyuşmuyor');
    equipped[s] = it;
  }
  const items = inv.items.map(validItem);
  const nextItemUid = num(loot, 'nextItemUid', 1, true);
  // Benzersiz uid + sayaç hepsinden büyük olmalı (aksi hâlde yeni eşyalar çakışır).
  const uids = new Set<number>();
  for (const it of [...items, ...SLOTS.map((s) => equipped[s])]) {
    if (!it) continue;
    if (uids.has(it.uid)) throw new SaveError('yinelenen eşya uid');
    uids.add(it.uid);
  }
  const maxUid = uids.size ? Math.max(...uids) : 0;
  return {
    savedAt: num(d, 'savedAt', 0),
    seed: num(d, 'seed', 0, true) >>> 0,
    stage: num(d, 'stage', 1, true),
    farming: bool(d, 'farming'),
    heroLevel: num(d, 'heroLevel', 1, true),
    heroXp: num(d, 'heroXp', 0),
    combatRng: num(d, 'combatRng', 0, true) >>> 0,
    loot: { nextItemUid: Math.max(nextItemUid, maxUid + 1), rng: num(loot, 'rng', 0, true) >>> 0 },
    inventory: {
      gold: num(inv, 'gold', 0),
      stones: num(inv, 'stones', 0),
      autoEquip: bool(inv, 'autoEquip'),
      items,
      equipped,
    },
  };
}
