/**
 * UI metinleri ve ayarları (Görev 7). Eşya/yuva/nadirlik/stat adları, bildirim kuralları.
 * Saf veri — `src/ui/` okur.
 */
import type { SkillBranch, SkillId, SkillStatId } from './skills';
import type { ItemBaseId, ItemStatId, RarityId, SlotId } from './items';

export const SLOT_NAMES: Record<SlotId, string> = {
  weapon: 'Silah',
  helmet: 'Kask',
  chest: 'Göğüslük',
  gloves: 'Eldiven',
  boots: 'Çizme',
};

export const RARITY_NAMES: Record<RarityId, string> = {
  common: 'Sıradan',
  uncommon: 'Nadir Olmayan',
  rare: 'Nadir',
  epic: 'Destansı',
  legendary: 'Efsanevi',
  mythic: 'Mitik',
};

export const ITEM_NAMES: Record<ItemBaseId, string> = {
  rusted_sword: 'Paslı Kılıç',
  war_axe: 'Savaş Baltası',
  iron_helm: 'Demir Miğfer',
  bone_crown: 'Kemik Taç',
  chain_mail: 'Zincir Zırh',
  plate_armor: 'Plaka Zırh',
  leather_gloves: 'Deri Eldiven',
  iron_gauntlets: 'Demir Eldiven',
  worn_boots: 'Eski Çizme',
  greaves: 'Baldırlık',
};

/** Stat adı + biçim (pct: 0.03 → %3). */
export const STAT_LABELS: Record<ItemStatId, { name: string; pct: boolean }> = {
  hp: { name: 'Can', pct: false },
  atk: { name: 'Saldırı', pct: false },
  def: { name: 'Savunma', pct: false },
  critRate: { name: 'Kritik Şansı', pct: true },
  critDmg: { name: 'Kritik Hasarı', pct: true },
  atkSpeed: { name: 'Saldırı Hızı', pct: true },
  hpPct: { name: 'Can', pct: true },
  atkPct: { name: 'Saldırı', pct: true },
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
  /** Alt menü rozetinde gösterilen en büyük sayı; üstü "99+" (taşmasın). */
  badgeMax: 99,
} as const;

/** Dönüş ekranı metinleri (Görev 8). */
export const OFFLINE_TEXT = {
  title: 'Geri döndün',
  away: 'Yokluğun',
  fought: (stage: number, zone?: string) => `Savaşılan aşama: ${stage}${zone ? ` · ${zone}` : ''}`,
  gold: 'Altın',
  items: 'Eşya',
  best: 'En iyi',
  equipped: 'kuşanıldı',
  sold: 'satıldı',
  collect: 'Topla',
  xp: 'XP',
  levels: (n: number) => `+${n} seviye`,
  units: { h: 'sa', m: 'dk', s: 'sn' },
} as const;

/** İlerleme metinleri (Görev 9): HUD seviyesi, eşya geliştirme. */
export const PROGRESS_TEXT = {
  level: (n: number) => `Sv ${n}`,
  upgrade: 'Geliştir',
  maxed: 'Azami geliştirme',
  /** Geliştirilemiyorsa düğme altındaki kısa neden. */
  reason: { gold: 'Altın yetersiz', stones: 'Taş yetersiz', max: 'Azami', missing: '', ok: '' },
} as const;

/** Yetenek ekranı metinleri (Görev 10). */
export const SKILL_TEXT = {
  title: 'Yetenekler',
  points: 'Puan',
  reset: 'Sıfırla',
  learn: 'Öğren',
  learned: 'Öğrenildi',
  locked: (lv: number) => `Sv ${lv}`,
  cooldown: (sec: number) => `${sec} sn`,
  branches: { sword: 'Kılıç', shadow: 'Gölge', blood: 'Kan' } as Record<SkillBranch, string>,
  names: {
    cleave: 'Yarma',
    shadowStrike: 'Gölge Darbesi',
    bloodDrain: 'Kan Emme',
    bladeMastery: 'Kılıç Ustalığı',
    executioner: 'Cellat',
    swiftness: 'Çeviklik',
    precision: 'Keskin Göz',
    vitality: 'Dirilik',
    thirst: 'Kan Susuzluğu',
  } as Record<SkillId, string>,
  /** Aktif açıklamaları (değerler veriden eklenir). */
  activeDesc: {
    cleave: (m: number, n: number) => `Öndeki ${n} düşmana %${m} hasar`,
    shadowStrike: (m: number, n: number) => `${n} hızlı vuruş, her biri %${m}`,
    bloodDrain: (m: number, ls: number) => `%${m} hasar, hasarın %${ls}'i can`,
  },
  passiveStat: {
    atkPct: 'ATK',
    hpPct: 'HP',
    critRate: 'Kritik şansı',
    critDmg: 'Kritik hasarı',
    atkSpeed: 'Saldırı hızı',
    lifesteal: 'Can çalma',
  } as Record<SkillStatId, string>,
} as const;

/** Bölge metinleri (Görev 11): HUD, geçiş kartı, ayarlar, dönüş ekranı. */
/** Boss savaşı HUD metinleri (Görev 13). */
export const BOSS_TEXT = {
  phase: (n: number, total: number) => `Faz ${n}/${total}`,
} as const;

export const ZONE_TEXT = {
  /** Kart alt satırı: bölgenin aşama aralığı. */
  range: (first: number, last: number) => `Aşama ${first}–${last}`,
  /** Son bölgeden sonra (tekrar eden bölge). */
  beyond: (stage: number) => `Aşama ${stage}+`,
  /** Boss Arenası (Görev 13): tek aşamalık özel savaş. */
  special: (stage: number) => `Aşama ${stage} · Özel savaş`,
  boss: (name: string) => `Boss: ${name}`,
  setting: 'Bölge',
  current: (zone: string, stage: number) => `${zone} · Aşama ${stage}`,
} as const;

/** Ses ayarları (Görev 16). */
export const AUDIO_TEXT = {
  sound: 'Ses',
  music: 'Müzik',
  sfx: 'Efektler',
  on: 'Açık',
  off: 'Kapalı',
} as const;

/** Ekonomi / Görevler paneli metinleri (Görev 17). */
export const ECONOMY_TEXT = {
  tab: 'Görevler',
  diamonds: 'elmas',
  gold: 'altın',
  stones: 'taş',
  loginTitle: 'Günlük giriş',
  questsTitle: 'Günlük görevler',
  day: (n: number) => `${n}. gün`,
  claim: 'Al',
  claimed: 'Alındı',
  done: 'Tamam',
  tomorrow: 'Yarın gel',
  rollback: 'Cihaz saati geri alınmış görünüyor',
  resetIn: (hm: string) => `Yenilenme: ${hm}`,
  loginToast: 'Giriş ödülü',
  questToast: (name: string) => `Görev: ${name}`,
  toastColor: '#7fd6ff',
  quests: {
    slayer: { name: 'Katliam', desc: (n: number) => `${n} düşman öldür` },
    bossHunter: { name: 'Boss avcısı', desc: (n: number) => `${n} boss yen` },
    forge: { name: 'Demirci', desc: (n: number) => `${n} kez eşya geliştir` },
    skillful: { name: 'Usta', desc: (n: number) => `${n} kez yetenek kullan` },
    returner: { name: 'Dönüş', desc: (_n: number) => 'Çevrimdışı ödül topla' },
  },
} as const;

/** Mağaza metinleri (Görev 18). Gerçek para ürünleri mock — "TEST MODU" etiketi her zaman görünür. */
export const SHOP_TEXT = {
  tab: 'Mağaza',
  title: 'Mağaza',
  testMode: 'TEST MODU — gerçek ödeme/reklam yok',
  diamondSection: 'Elmasla',
  realSection: 'Paketler',
  adSection: 'Ödüllü reklam (isteğe bağlı)',
  mockPrice: (label: string) => `${label} · mock`,
  products: {
    chest: { name: 'Karanlık Sandık', desc: (n: number) => `${n} eşya · en az Nadir` },
    bagExpand: { name: 'Çanta Genişletme', desc: (n: number, cur: number, max: number) => `+${n} yuva (${cur}/${max})` },
    speed: { name: '2× Savaş Hızı', desc: (min: number) => `${min} dk süreli` },
    membership: { name: 'Aylık Üyelik', desc: (days: number, gems: number) => `${days} gün · her gün ${gems} elmas · çevrimdışı sınırı 24 sa` },
    starter: { name: 'Başlangıç Paketi', desc: (gems: number) => `${gems} elmas + altın + Destansı eşya · tek seferlik` },
  },
  buy: 'Al',
  owned: 'Alındı',
  max: 'Sınırda',
  busy: 'Bekleniyor…',
  confirmTitle: 'Satın alma onayı',
  confirmDiamonds: (price: number) => `${price} elmas harcanacak.`,
  confirmReal: (label: string) => `${label} (mock — ödeme alınmaz).`,
  /** Yerel (Play): kesin fiyat Google Play penceresinde gösterilir. */
  confirmStore: 'Ödeme Google Play penceresinde onaylanır.',
  confirm: 'Onayla',
  cancel: 'Vazgeç',
  notEnough: 'Yetersiz elmas',
  memberActive: (days: number) => `Üyelik aktif · ${days} gün kaldı`,
  memberClaim: (gems: number) => `Günlük ${gems} elmas al`,
  memberClaimed: 'Bugünkü elmas alındı',
  extend: 'Uzat',
  adDiamonds: (gems: number) => `Reklam izle → ${gems} elmas`,
  adLeft: (left: number, max: number) => `Bugün ${left}/${max} hak`,
  adNone: 'Bugünlük reklam hakkı bitti',
  adDouble: (left: number) => `Reklam izle: 2× (${left} hak)`,
  doubled: 'Ödül 2× alındı',
  speedHud: (t: string) => `2× ${t}`,
  toast: {
    chest: (n: number) => `Sandık açıldı · ${n} eşya`,
    bagExpand: (cap: number) => `Çanta ${cap} yuva`,
    speed: '2× savaş hızı etkin',
    membership: 'Üyelik etkin',
    starter: 'Başlangıç paketi',
    memberDaily: 'Üyelik günlük elması',
    ad: 'Reklam ödülü',
  },
  toastColor: '#e8c26a',
  // Görev 20: yerel sağlayıcı durumları
  unavailable: 'Kullanılamaz',
  storeUnavailable: 'Mağaza şu an kullanılamıyor (Google Play bağlantısı yok).',
  adUnavailable: 'Reklam şu an kullanılamıyor',
  loading: 'Bağlanıyor…',
  fail: {
    cancelled: 'Satın alma iptal edildi',
    failed: 'Satın alma başarısız — ücret alınmadı',
    pending: 'Ödeme bekleniyor — tamamlanınca ödül verilir',
    unavailable: 'Mağaza kullanılamıyor',
  },
  adFail: {
    unavailable: 'Şu an reklam yok, sonra tekrar dene',
    skipped: 'Reklam bitmeden kapatıldı — ödül yok',
    timeout: 'Reklam zaman aşımına uğradı',
    failed: 'Reklam gösterilemedi',
  },
  noticeColor: '#b9a7a0',
  privacyTitle: 'Gizlilik',
  privacyPolicy: 'Gizlilik politikası',
  privacySoon: 'Gizlilik politikası (yakında)',
  privacyOptions: 'Reklam gizlilik seçenekleri',
} as const;

/**
 * Onboarding ipuçları (Görev 22): ilk açılışta kısa, atlanabilir kartlar. Sıra = öncelik (aynı anda tetiklenirse).
 * Tetikler `ui/onboarding.ts` içinde sim olaylarından eşlenir; görüldü bayrakları kayıtta (`settings.gameplay.tips`).
 */
export const TIP_IDS = ['autoBattle', 'loot', 'upgrade', 'skill', 'boss', 'retreat', 'offline'] as const;
export type TipId = (typeof TIP_IDS)[number];

export const TIPS: Record<TipId, { title: string; text: string }> = {
  autoBattle: {
    title: 'Otomatik savaş',
    text: 'Kahramanın kendi kendine savaşır. Düşmanlar altın, XP ve eşya düşürür; hepsi otomatik toplanır.',
  },
  loot: {
    title: 'İlk eşya',
    text: 'Eşyalar Envanter’e düşer. "Otomatik kuşan" açıkken daha güçlüsü kendiliğinden giyilir; bir eşyaya dokunup elle de kuşanabilirsin.',
  },
  upgrade: {
    title: 'Geliştirme',
    text: 'Altın birikiyor: Envanter’de kuşanılmış bir eşyaya dokun ve "Geliştir" ile güçlendir.',
  },
  skill: {
    title: 'Yetenek puanı',
    text: 'Seviye atladın! Her seviye 1 yetenek puanı verir — Yetenek sekmesinden harca.',
  },
  boss: {
    title: 'Boss',
    text: 'Boss’u yenemedin; bir önceki aşamada güç topluyorsun. Hazır olunca "Boss’a meydan oku"ya bas.',
  },
  retreat: {
    title: 'Geri çekilme',
    text: 'Üst üste yenildin: bir aşama geri çekildin. Güçlenince "İlerle" ile tekrar dene (Ayarlar’daki otomatik ilerleme bunu kendisi yapar).',
  },
  offline: {
    title: 'Çevrimdışı ödül',
    text: 'Oyun kapalıyken de savaşırsın; döndüğünde birikenleri toplarsın.',
  },
};

export const TIP_RULES = {
  /** "Geliştirme" ipucu bu aşama ilk kez temizlenince. */
  upgradeAfterStage: 3,
} as const;

/** Onboarding / ilerleme düğmeleri / oynanış ayarları metinleri (Görev 22). */
export const ONBOARDING_TEXT = {
  ok: 'Anladım',
  skipAll: 'İpuçlarını kapat',
  advance: 'İlerle',
  challengeBoss: 'Boss’a meydan oku',
  farming: 'Farm',
  levelUp: (n: number) => `Seviye ${n}!`,
  levelUpSub: (points: number) => (points > 0 ? `${points} yetenek puanı` : ''),
  settingsTitle: 'Oynanış',
  autoAdvance: 'Otomatik ilerleme',
  autoAdvanceHint: 'Farm sırasında güçlenince (veya 10 dk sonra) yeniden ilerlemeyi dener.',
  resetTips: 'İpuçlarını yeniden göster',
} as const;

/** Kayıt uyarıları (Görev 22). */
export const SAVE_TEXT = {
  restoredBackup: 'Kayıt okunamadı — son yedekten yüklendi',
  corruptNewGame: 'Kayıt okunamadı — yeni oyun başladı (eski kayıt saklandı)',
  sub: 'Ayrıntı: konsol',
} as const;
