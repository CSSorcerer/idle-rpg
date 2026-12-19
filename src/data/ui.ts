/**
 * UI metinleri ve ayarları (Görev 7). Eşya/yuva/nadirlik/stat adları, bildirim kuralları.
 * Saf veri — `src/ui/` okur.
 */
import type { SkillBranch, SkillId, SkillStatId } from './skills';
import type { ItemBaseId, ItemStatId, RarityId, SlotId } from './items';

export const SLOT_NAMES: Record<SlotId, string> = {
  weapon: 'Weapon',
  helmet: 'Helmet',
  chest: 'Chest',
  gloves: 'Gloves',
  boots: 'Boots',
};

export const RARITY_NAMES: Record<RarityId, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  mythic: 'Mythic',
};

export const ITEM_NAMES: Record<ItemBaseId, string> = {
  rusted_sword: 'Rusted Sword',
  war_axe: 'War Axe',
  iron_helm: 'Iron Helm',
  bone_crown: 'Bone Crown',
  chain_mail: 'Chain Mail',
  plate_armor: 'Plate Armor',
  leather_gloves: 'Leather Gloves',
  iron_gauntlets: 'Iron Gauntlets',
  worn_boots: 'Worn Boots',
  greaves: 'Greaves',
};

/** Stat adı + biçim (pct: 0.03 → %3). */
export const STAT_LABELS: Record<ItemStatId, { name: string; pct: boolean }> = {
  hp: { name: 'HP', pct: false },
  atk: { name: 'Attack', pct: false },
  def: { name: 'Defense', pct: false },
  critRate: { name: 'Crit Rate', pct: true },
  critDmg: { name: 'Crit Damage', pct: true },
  atkSpeed: { name: 'Attack Speed', pct: true },
  hpPct: { name: 'HP', pct: true },
  atkPct: { name: 'Attack', pct: true },
};

export const UI_RULES = {
  /** Bu nadirlik ve üstü düşünce bildirim gösterilir. */
  toastMinRarity: 'rare' as RarityId,
  /** Bildirim ekranda kalma süresi (ms) ve aynı anda en çok bildirim. */
  toastMs: 2600,
  toastMax: 3,
  /** HP bu oranın altına inince bar kırmızı yanıp söner. */
  lowHpRatio: 0.3,
  /** Seviye atlama bildirimi rengi (Görev 22). */
  levelUpColor: '#ffc94a',
} as const;

/** Dönüş ekranı metinleri (Görev 8). */
export const OFFLINE_TEXT = {
  title: 'Welcome back',
  away: 'Away for',
  fought: (stage: number, zone?: string) => `Stage farmed: ${stage}${zone ? ` · ${zone}` : ''}`,
  gold: 'Gold',
  items: 'Items',
  best: 'Best',
  equipped: 'equipped',
  sold: 'sold',
  collect: 'Collect',
  xp: 'XP',
  levels: (n: number) => `+${n} ${n === 1 ? 'level' : 'levels'}`,
  units: { h: 'h', m: 'm', s: 's' },
} as const;

/** İlerleme metinleri (Görev 9): HUD seviyesi, eşya geliştirme. */
export const PROGRESS_TEXT = {
  level: (n: number) => `Lv ${n}`,
  upgrade: 'Upgrade',
  maxed: 'Max upgrade',
  /** Geliştirilemiyorsa düğme altındaki kısa neden. */
  reason: { gold: 'Not enough gold', stones: 'Not enough stones', max: 'Max', missing: '', ok: '' },
} as const;

/** Yetenek ekranı metinleri (Görev 10). */
export const SKILL_TEXT = {
  title: 'Skills',
  points: 'Points',
  /** Pasif düğümde rank başına artış soneki. */
  perPoint: ' / point',
  reset: 'Reset',
  learn: 'Learn',
  learned: 'Learned',
  locked: (lv: number) => `Lv ${lv}`,
  cooldown: (sec: number) => `${sec}s cooldown`,
  branches: { sword: 'Sword', shadow: 'Shadow', blood: 'Blood' } as Record<SkillBranch, string>,
  names: {
    cleave: 'Cleave',
    shadowStrike: 'Shadow Strike',
    bloodDrain: 'Blood Drain',
    bladeMastery: 'Blade Mastery',
    executioner: 'Executioner',
    swiftness: 'Swiftness',
    precision: 'Keen Eye',
    vitality: 'Vitality',
    thirst: 'Bloodthirst',
  } as Record<SkillId, string>,
  /** Aktif açıklamaları (değerler veriden eklenir). */
  activeDesc: {
    cleave: (m: number, n: number) => `${m}% damage to ${n} enemies in front`,
    shadowStrike: (m: number, n: number) => `${n} quick strikes, ${m}% each`,
    bloodDrain: (m: number, ls: number) => `${m}% damage, heals ${ls}% of damage dealt`,
  },
  passiveStat: {
    atkPct: 'ATK',
    hpPct: 'HP',
    critRate: 'Crit rate',
    critDmg: 'Crit damage',
    atkSpeed: 'Attack speed',
    lifesteal: 'Lifesteal',
  } as Record<SkillStatId, string>,
} as const;

/** Bölge metinleri (Görev 11): HUD, geçiş kartı, ayarlar, dönüş ekranı. */
/** Boss savaşı HUD metinleri (Görev 13). */
export const BOSS_TEXT = {
  phase: (n: number, total: number) => `Phase ${n}/${total}`,
} as const;

export const ZONE_TEXT = {
  /** Kart alt satırı: bölgenin aşama aralığı. */
  range: (first: number, last: number) => `Stage ${first}–${last}`,
  /** Son bölgeden sonra (tekrar eden bölge). */
  beyond: (stage: number) => `Stage ${stage}+`,
  /** Boss Arenası (Görev 13): tek aşamalık özel savaş. */
  special: (stage: number) => `Stage ${stage} · Special battle`,
  boss: (name: string) => `Boss: ${name}`,
  setting: 'Zone',
  current: (zone: string, stage: number) => `${zone} · Stage ${stage}`,
} as const;

/** Ses ayarları (Görev 16). */
export const AUDIO_TEXT = {
  sound: 'Sound',
  music: 'Music',
  sfx: 'Effects',
  on: 'On',
  off: 'Off',
} as const;

/** Ekonomi / Görevler paneli metinleri (Görev 17). */
export const ECONOMY_TEXT = {
  tab: 'Quests',
  diamonds: 'diamonds',
  gold: 'gold',
  stones: 'stones',
  loginTitle: 'Daily login',
  questsTitle: 'Daily quests',
  day: (n: number) => `Day ${n}`,
  claim: 'Claim',
  claimed: 'Claimed',
  done: 'Done',
  tomorrow: 'Come back tomorrow',
  rollback: 'Device clock appears to have been set back',
  resetIn: (hm: string) => `Resets in ${hm}`,
  loginToast: 'Login reward',
  questToast: (name: string) => `Quest: ${name}`,
  toastColor: '#7fd6ff',
  quests: {
    slayer: { name: 'Slayer', desc: (n: number) => `Kill ${n} enemies` },
    bossHunter: { name: 'Boss Hunter', desc: (n: number) => `Defeat ${n} ${n === 1 ? 'boss' : 'bosses'}` },
    forge: { name: 'Blacksmith', desc: (n: number) => `Upgrade items ${n} ${n === 1 ? 'time' : 'times'}` },
    skillful: { name: 'Adept', desc: (n: number) => `Use skills ${n} ${n === 1 ? 'time' : 'times'}` },
    returner: { name: 'Homecoming', desc: (_n: number) => 'Collect an offline reward' },
  },
} as const;

/** Mağaza metinleri (Görev 18). Gerçek para ürünleri mock — "TEST MODU" etiketi her zaman görünür. */
export const SHOP_TEXT = {
  tab: 'Shop',
  title: 'Shop',
  testMode: 'TEST MODE — no real payments/ads',
  diamondSection: 'For diamonds',
  realSection: 'Packs',
  adSection: 'Rewarded ads (optional)',
  mockPrice: (label: string) => `${label} · mock`,
  products: {
    chest: { name: 'Dark Chest', desc: (n: number) => `${n} items · Rare or better` },
    bagExpand: { name: 'Bag Expansion', desc: (n: number, cur: number, max: number) => `+${n} slots (${cur}/${max})` },
    speed: { name: '2× Battle Speed', desc: (min: number) => `Lasts ${min} min` },
    membership: { name: 'Monthly Membership', desc: (days: number, gems: number) => `${days} days · ${gems} diamonds daily · 24 h offline cap` },
    starter: { name: 'Starter Pack', desc: (gems: number) => `${gems} diamonds + gold + Epic item · one-time` },
  },
  buy: 'Buy',
  owned: 'Owned',
  max: 'Maxed',
  busy: 'Waiting…',
  confirmTitle: 'Confirm purchase',
  confirmDiamonds: (price: number) => `This will spend ${price} diamonds.`,
  confirmReal: (label: string) => `${label} (mock — no charge).`,
  /** Yerel (Play): kesin fiyat Google Play penceresinde gösterilir. */
  confirmStore: 'Payment is confirmed in the Google Play window.',
  confirm: 'Confirm',
  cancel: 'Cancel',
  notEnough: 'Not enough diamonds',
  memberActive: (days: number) => `Membership active · ${days} ${days === 1 ? 'day' : 'days'} left`,
  memberClaim: (gems: number) => `Claim ${gems} daily diamonds`,
  memberClaimed: "Today's diamonds claimed",
  extend: 'Extend',
  adDiamonds: (gems: number) => `Watch ad → ${gems} diamonds`,
  adLeft: (left: number, max: number) => `${left}/${max} left today`,
  adNone: 'No ads left today',
  adDouble: (left: number) => `Watch ad: 2× (${left} left)`,
  doubled: 'Reward doubled',
  speedHud: (t: string) => `2× ${t}`,
  toast: {
    chest: (n: number) => `Chest opened · ${n} items`,
    bagExpand: (cap: number) => `Bag: ${cap} slots`,
    speed: '2× battle speed active',
    membership: 'Membership active',
    starter: 'Starter pack',
    memberDaily: 'Membership daily diamonds',
    ad: 'Ad reward',
  },
  toastColor: '#e8c26a',
  // Görev 20: yerel sağlayıcı durumları
  unavailable: 'Unavailable',
  storeUnavailable: 'The store is currently unavailable (no Google Play connection).',
  adUnavailable: 'Ads are currently unavailable',
  loading: 'Connecting…',
  fail: {
    cancelled: 'Purchase cancelled',
    failed: 'Purchase failed — you were not charged',
    pending: 'Payment pending — the reward is granted once it completes',
    unavailable: 'Store unavailable',
  },
  adFail: {
    unavailable: 'No ads right now, try again later',
    skipped: 'Ad closed early — no reward',
    timeout: 'Ad timed out',
    failed: 'Ad could not be shown',
  },
  noticeColor: '#b9a7a0',
  privacyTitle: 'Privacy',
  privacyPolicy: 'Privacy policy',
  privacySoon: 'Privacy policy (coming soon)',
  privacyOptions: 'Ad privacy options',
} as const;

/**
 * Onboarding ipuçları (Görev 22): ilk açılışta kısa, atlanabilir kartlar. Sıra = öncelik (aynı anda tetiklenirse).
 * Tetikler `ui/onboarding.ts` içinde sim olaylarından eşlenir; görüldü bayrakları kayıtta (`settings.gameplay.tips`).
 */
export const TIP_IDS = ['autoBattle', 'loot', 'upgrade', 'skill', 'boss', 'retreat', 'offline'] as const;
export type TipId = (typeof TIP_IDS)[number];

export const TIPS: Record<TipId, { title: string; text: string }> = {
  autoBattle: {
    title: 'Auto battle',
    text: 'Your hero fights on their own. Enemies drop gold, XP and items, and everything is collected automatically.',
  },
  loot: {
    title: 'First item',
    text: 'Items go to your Inventory. With "Auto-equip" on, stronger gear is equipped automatically; you can also tap an item to equip it yourself.',
  },
  upgrade: {
    title: 'Upgrades',
    text: 'Gold is piling up: tap an equipped item in your Inventory and press "Upgrade" to make it stronger.',
  },
  skill: {
    title: 'Skill point',
    text: 'You leveled up! Each level grants 1 skill point — spend it in the Skills tab.',
  },
  boss: {
    title: 'Boss',
    text: 'The boss was too strong; you are now gathering strength on the previous stage. Press "Challenge boss" when you are ready.',
  },
  retreat: {
    title: 'Retreat',
    text: 'You were defeated several times in a row and fell back one stage. Once you are stronger, press "Advance" to try again (Auto-advance in Settings does this for you).',
  },
  offline: {
    title: 'Offline rewards',
    text: 'Your hero keeps fighting while the game is closed; collect the loot when you return.',
  },
};

export const TIP_RULES = {
  /** "Geliştirme" ipucu bu aşama ilk kez temizlenince. */
  upgradeAfterStage: 3,
} as const;

/** Onboarding / ilerleme düğmeleri / oynanış ayarları metinleri (Görev 22). */
export const ONBOARDING_TEXT = {
  ok: 'Got it',
  skipAll: 'Turn off tips',
  advance: 'Advance',
  challengeBoss: 'Challenge boss',
  farming: 'Farming',
  levelUp: (n: number) => `Level ${n}!`,
  levelUpSub: (points: number) => (points > 0 ? `${points} skill ${points === 1 ? 'point' : 'points'}` : ''),
  settingsTitle: 'Gameplay',
  autoAdvance: 'Auto-advance',
  autoAdvanceHint: 'While farming, tries to advance again once you get stronger (or after 10 min).',
  resetTips: 'Show tips again',
} as const;

/** Kayıt uyarıları (Görev 22). */
export const SAVE_TEXT = {
  restoredBackup: 'Save could not be read — loaded the latest backup',
  corruptNewGame: 'Save could not be read — started a new game (old save kept)',
  sub: 'Details: console',
} as const;

/** HUD metinleri (önceden `ui/App.tsx` içine gömülüydü). */
export const HUD_TEXT = {
  gold: 'Gold',
  diamonds: 'Diamonds',
  power: 'Combat Power',
  stage: (stage: number, wave: number) => `Stage ${stage}-${wave}`,
  bossStage: (stage: number) => `BOSS · Stage ${stage}`,
} as const;

/** Envanter / eşya ayrıntısı metinleri. */
export const INVENTORY_TEXT = {
  equipment: 'Equipment',
  bag: 'Bag',
  bagEmpty: 'Bag is empty',
  empty: 'empty',
  emptySlot: (slot: string) => `${slot} (empty)`,
  equipped: 'Equipped',
  unequip: 'Unequip',
  equip: 'Equip',
  sell: 'Sell',
  salvage: 'Salvage',
  close: 'Close',
} as const;

/** Düşme bildirimi alt satırı (`ui/state.ts`). */
export const LOOT_TEXT = {
  equipped: 'equipped',
  soldBagFull: 'bag full — sold',
} as const;

/** Ayarlar ekranı metinleri. */
export const SETTINGS_TEXT = {
  title: 'Settings',
  autoEquip: 'Auto-equip (if CP increases)',
  on: 'On',
  off: 'Off',
  show: 'Show',
  graphics: 'Graphics quality',
} as const;

/** Alt menü sekme adları. */
export const NAV_TEXT = {
  battle: 'Battle',
  inventory: 'Inventory',
  skills: 'Skills',
  settings: 'Settings',
} as const;
