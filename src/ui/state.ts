/**
 * UI durumu (Görev 7, TD-04): @preact/signals sinyalleri + bus → sinyal köprüsü.
 * UI sim'e yazmaz; okuma bus olaylarından ve salt-okunur `UiSource` görünümünden, yazma `UiCommands` üzerinden.
 */
import type { AdFail, ProviderStatus, PurchaseFail } from '../platform/purchases';
import { batch, signal, type Signal } from '@preact/signals';
import { RARITIES, RARITY_DEFS, type SlotId } from '../data/items';
import { ECONOMY_TEXT, ONBOARDING_TEXT, SHOP_TEXT, UI_RULES, ZONE_TEXT, type TipId } from '../data/ui';
import type { Onboarding } from './onboarding';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { QualityLevel } from '../render/QualitySettings';
import type { FpsCap } from '../data/platform';
import type { Inventory, UpgradeResult } from '../sim/inventory';
import type { Item } from '../sim/items';
import type { OfflineReward } from '../sim/offline';
import { HERO_UID } from '../sim/events';
import { formatNum, itemName, rarityName } from './format';
import { ACTIVE_SKILL_IDS, ACTIVE_SKILLS, type ActiveSkillId, type SkillId } from '../data/skills';
import type { LearnResult } from '../sim/skills';
import { ZONE_TRANSITION, type ZoneDef } from '../data/zones';
import { zoneById } from '../sim/zones';
import { AUDIO_DEFAULTS, type AudioSettings } from '../data/audio';
import { isQuestId as isQuestIdStr, type QuestId } from '../data/economy';
import { dayOf, type Economy, type LoginClaim, type QuestClaim } from '../sim/economy';
import type { BuyResult, GrantResult, Shop } from '../sim/shop';
import type { AdRewardId, DiamondProductId, RealProductId } from '../data/shop';

/** Sim'in UI'nin okuduğu kısmı (Combat yapısal olarak uyar). */
export interface UiSource {
  readonly hero: { readonly hp: number; readonly maxHp: number; readonly level: number };
  readonly heroXp: number;
  readonly heroXpNext: number;
  readonly stage: number;
  readonly wave: number;
  readonly isBossStage: boolean;
  readonly farming: boolean;
  readonly bossTimerMs: number;
  readonly heroPower: number;
  /** Mevcut aşamanın bölgesi (Görev 11). */
  readonly zone: Pick<ZoneDef, 'id' | 'name'>;
  /** Yetenekler (Görev 10): harcanmamış puan, rank, bekleme oranı (1 = yeni, 0 = hazır). */
  readonly skillPoints: number;
  readonly skills: { rank(id: SkillId): number };
  skillCooldown(id: ActiveSkillId, def: (typeof ACTIVE_SKILLS)[ActiveSkillId]): number;
  readonly inventory: Readonly<Pick<Inventory, 'items' | 'equipped' | 'capacity' | 'gold' | 'stones' | 'autoEquip' | 'powerDelta' | 'canUpgrade'>>;
}

/** UI'nin sim'e/uygulamaya verdiği komutlar — tek giriş noktası. */
export interface UiCommands {
  equip(uid: number): boolean;
  unequip(slot: SlotId): boolean;
  sell(uid: number): number;
  salvage(uid: number): { gold: number; stones: number } | null;
  /** Eşyayı +1 geliştir (Görev 9). */
  upgrade(uid: number): UpgradeResult;
  setAutoEquip(on: boolean): void;
  challengeBoss(): void;
  setQuality(level: QualityLevel): void;
  /** Grafik ayarı (Görev 19): kalite seçimi ('auto' dahil) ve kare sınırı. */
  setGraphics(patch: { choice?: QualityLevel | 'auto'; fpsCap?: FpsCap }): void;
  /** Yetenek ağacı (Görev 10). */
  learnSkill(id: SkillId): LearnResult;
  resetSkills(): boolean;
  /** Ses ayarlarını değiştir (Görev 16; kısmi güncelleme). */
  setAudio(patch: Partial<AudioSettings>): void;
  /** Günlük giriş / görev ödülünü al (Görev 17). */
  claimLogin(): LoginClaim;
  claimQuest(id: QuestId): QuestClaim;
  /** Onboarding (Görev 22): ipucunu kapat / tümünü kapat / yeniden göster; otomatik ilerleme ayarı. */
  dismissTip(): void;
  skipTips(): void;
  resetTips(): void;
  setAutoAdvance(on: boolean): void;
}

/** Oynanış komutları (Görev 22) — uygulama sağlar (kayıt + onboarding). */
export type GameplayCommands = Pick<UiCommands, 'dismissTip' | 'skipTips' | 'resetTips' | 'setAutoAdvance'>;

/** Onboarding makinesini UI sinyaline bağla (ipucu değişince `state.tip`). Döner: komutlar (kayıt tetikleyicisiyle). */
export function connectOnboardingUi(state: UiState, ob: Onboarding, save: () => void = () => {}): Pick<UiCommands, 'dismissTip' | 'skipTips' | 'resetTips'> {
  const sync = (): void => {
    state.tip.value = ob.current;
  };
  ob.onChange = sync;
  sync();
  return {
    dismissTip: () => {
      ob.dismiss();
      save();
    },
    skipTips: () => {
      ob.skipAll();
      save();
    },
    resetTips: () => {
      ob.reset();
      save();
    },
  };
}

const NO_GAMEPLAY: GameplayCommands = { dismissTip: () => {}, skipTips: () => {}, resetTips: () => {}, setAutoAdvance: () => {} };

/** Ekonomi komutları (Görev 17): saat ve altın birimi uygulamadan gelir. */
export interface EconomyCommands {
  claimLogin(): LoginClaim;
  claimQuest(id: QuestId): QuestClaim;
}

/** UI'nin okuduğu ekonomi görünümü: salt-okunur Economy + saat. */
export interface EconomySource {
  readonly econ: Pick<Economy, 'diamonds' | 'quests' | 'loginStatus' | 'questDone' | 'questClaimed' | 'pendingCount'>;
  now(): number;
  /** Mevcut aşamanın öldürme altını (ödül önizlemesi). */
  goldUnit(): number;
}

export interface CommandTarget {
  readonly inventory: Pick<Inventory, 'equip' | 'unequip' | 'sell' | 'salvage' | 'upgrade' | 'autoEquip'>;
  challengeBoss(): void;
  learnSkill(id: string): LearnResult;
  resetSkills(): boolean;
}

export function createCommands(
  target: CommandTarget,
  setQuality: (q: QualityLevel) => void,
  after?: () => void,
  setAudio: (patch: Partial<AudioSettings>) => void = () => {},
  econ: EconomyCommands | null = null,
  setGraphics: UiCommands['setGraphics'] = () => {},
  gameplay: GameplayCommands = NO_GAMEPLAY,
): UiCommands {
  const done = <T>(v: T): T => {
    after?.();
    return v;
  };
  return {
    equip: (uid) => done(target.inventory.equip(uid)),
    unequip: (slot) => done(target.inventory.unequip(slot)),
    sell: (uid) => done(target.inventory.sell(uid)),
    salvage: (uid) => done(target.inventory.salvage(uid)),
    upgrade: (uid) => done(target.inventory.upgrade(uid)),
    setAutoEquip: (on) => {
      (target.inventory as { autoEquip: boolean }).autoEquip = on;
      after?.();
    },
    challengeBoss: () => done(target.challengeBoss()),
    setQuality: (q) => done(setQuality(q)),
    setGraphics: (patch) => setGraphics(patch),
    learnSkill: (id) => done(target.learnSkill(id)),
    resetSkills: () => done(target.resetSkills()),
    setAudio: (patch) => setAudio(patch),
    claimLogin: () => (econ ? done(econ.claimLogin()) : { ok: false, reason: 'claimed' }),
    claimQuest: (id) => (econ ? done(econ.claimQuest(id)) : { ok: false, reason: 'incomplete' }),
    dismissTip: () => gameplay.dismissTip(),
    skipTips: () => gameplay.skipTips(),
    resetTips: () => gameplay.resetTips(),
    setAutoAdvance: (on) => gameplay.setAutoAdvance(on),
  };
}

export interface Toast {
  id: number;
  text: string;
  sub: string;
  color: string;
  until: number;
}

/** Bölge geçiş kartı (Görev 11). */
export interface ZoneCard {
  id: number;
  name: string;
  sub: string;
  boss: string;
  until: number;
}

export type Tab = 'battle' | 'inventory' | 'skills' | 'quests' | 'shop' | 'settings';

export interface UiState {
  hp: Signal<number>;
  maxHp: Signal<number>;
  gold: Signal<number>;
  stones: Signal<number>;
  bagCount: Signal<number>;
  bagCapacity: Signal<number>;
  cp: Signal<number>;
  /** Kahraman seviyesi + mevcut seviyedeki XP / gereken XP (Görev 9). */
  level: Signal<number>;
  xp: Signal<number>;
  xpNext: Signal<number>;
  stage: Signal<number>;
  wave: Signal<number>;
  /** Bölge adı (HUD) ve geçiş kartı (null = gizli). */
  zone: Signal<string>;
  zoneCard: Signal<ZoneCard | null>;
  boss: Signal<boolean>;
  farming: Signal<boolean>;
  /** Boss süresinden kalan tam saniye (boss değilse 0). */
  bossSecs: Signal<number>;
  /** Boss savaşı (Görev 13): boss HP oranı (0..1), mevcut faz (1 tabanlı), toplam faz, faz eşikleri (HP oranı). */
  bossHp: Signal<number>;
  bossPhase: Signal<number>;
  bossPhases: Signal<number>;
  bossMarks: Signal<readonly number[]>;
  autoEquip: Signal<boolean>;
  quality: Signal<QualityLevel>;
  /** Envanter/ekipman her değiştiğinde artar (bileşenler listeyi kaynaktan yeniden okur). */
  invVersion: Signal<number>;
  toasts: Signal<readonly Toast[]>;
  tab: Signal<Tab>;
  /** Seçili eşya (detay paneli); null = kapalı. */
  selected: Signal<number | null>;
  /** Dönüş ekranı (Görev 8): uygulanmış çevrimdışı ödülün özeti; null = kapalı. */
  offline: Signal<OfflineReward | null>;
  /** Yetenekler (Görev 10): harcanmamış puan, ağaç sürümü (rank değişince artar), aktif bekleme oranları. */
  skillPoints: Signal<number>;
  skillVersion: Signal<number>;
  cooldowns: Record<ActiveSkillId, Signal<number>>;
  /** Ses ayarları (Görev 16). */
  audio: Signal<AudioSettings>;
  /** Ekonomi (Görev 17): elmas, alınabilir ödül sayısı (rozet), görev/giriş sürümü (değişince artar). */
  diamonds: Signal<number>;
  pendingRewards: Signal<number>;
  econVersion: Signal<number>;
  /** Mağaza (Görev 18): sürüm, 2× hız kalan saniye (0 = yok), rozet, onay penceresi, meşgul ürün/reklam. */
  shopVersion: Signal<number>;
  speedSecs: Signal<number>;
  shopPending: Signal<number>;
  shopConfirm: Signal<ShopProductId | null>;
  shopBusy: Signal<string | null>;
  /** Satın alma / reklam sağlayıcı durumu (Görev 20): `ready` değilse ilgili düğmeler devre dışı. */
  storeStatus: Signal<{ purchases: ProviderStatus; ads: ProviderStatus; privacyOptions: boolean }>;
  /** Grafik (Görev 19): kullanıcı seçimi, otomatik ölçüm sonucu, ölçüm sürüyor mu, kare sınırı. */
  graphics: Signal<GraphicsView>;
  /** Çıkış onayı (Android geri tuşu, en üst katmanda). */
  exitConfirm: Signal<boolean>;
  /** Onboarding (Görev 22): gösterilen ipucu (null = yok); otomatik ilerleme ayarı. */
  tip: Signal<TipId | null>;
  autoAdvance: Signal<boolean>;
}

export interface GraphicsView {
  choice: QualityLevel | 'auto';
  autoLevel: QualityLevel | null;
  measuring: boolean;
  fpsCap: FpsCap;
}

export function createUiState(quality: QualityLevel = 'medium', audio: AudioSettings = AUDIO_DEFAULTS): UiState {
  return {
    hp: signal(0),
    maxHp: signal(1),
    gold: signal(0),
    stones: signal(0),
    bagCount: signal(0),
    bagCapacity: signal(0),
    cp: signal(0),
    level: signal(1),
    xp: signal(0),
    xpNext: signal(1),
    stage: signal(1),
    wave: signal(0),
    zone: signal(''),
    zoneCard: signal(null),
    boss: signal(false),
    farming: signal(false),
    bossSecs: signal(0),
    bossHp: signal(1),
    bossPhase: signal(1),
    bossPhases: signal(1),
    bossMarks: signal([]),
    autoEquip: signal(true),
    quality: signal(quality),
    invVersion: signal(0),
    toasts: signal([]),
    tab: signal('battle'),
    selected: signal(null),
    offline: signal(null),
    skillPoints: signal(0),
    skillVersion: signal(0),
    cooldowns: { cleave: signal(0), shadowStrike: signal(0), bloodDrain: signal(0) },
    audio: signal({ ...audio }),
    diamonds: signal(0),
    pendingRewards: signal(0),
    econVersion: signal(0),
    shopVersion: signal(0),
    speedSecs: signal(0),
    shopPending: signal(0),
    shopConfirm: signal(null),
    shopBusy: signal(null),
    storeStatus: signal({ purchases: 'ready', ads: 'ready', privacyOptions: false }),
    graphics: signal({ choice: 'auto', autoLevel: null, measuring: false, fpsCap: 60 }),
    exitConfirm: signal(false),
    tip: signal(null),
    autoAdvance: signal(true),
  };
}

export interface BridgeOptions {
  now?: () => number;
}

const MIN_TOAST_RANK = RARITIES.indexOf(UI_RULES.toastMinRarity);

/** Bus olaylarını sinyallere bağlar. Döner: bağlantıyı kesen fonksiyon. */
export function connectUi(bus: EventBus<GameEvents>, state: UiState, src: UiSource, opts: BridgeOptions = {}): () => void {
  const now = opts.now ?? (() => performance.now());
  let toastId = 0;
  let cardId = 0;

  const syncInventory = (): void => {
    const inv = src.inventory;
    state.gold.value = inv.gold;
    state.stones.value = inv.stones;
    state.bagCount.value = inv.items.length;
    state.bagCapacity.value = inv.capacity;
    state.autoEquip.value = inv.autoEquip;
    state.invVersion.value++;
    const sel = state.selected.value;
    if (sel !== null && !findItem(src, sel)) state.selected.value = null;
  };
  const syncHero = (): void => {
    state.hp.value = src.hero.hp;
    state.maxHp.value = Math.max(1, src.hero.maxHp);
    state.cp.value = src.heroPower;
    syncXp();
  };
  function syncSkills(): void {
    state.skillPoints.value = src.skillPoints;
    state.skillVersion.value++;
    syncCooldowns();
  }
  function syncCooldowns(): void {
    for (const id of ACTIVE_SKILL_IDS) {
      // %5 adımla: 10 Hz'de gereksiz yeniden çizimi azaltır.
      const v = src.skills.rank(id) > 0 ? Math.ceil(src.skillCooldown(id, ACTIVE_SKILLS[id]) * 20) / 20 : 0;
      state.cooldowns[id].value = v;
    }
  }
  function syncXp(): void {
    state.level.value = src.hero.level;
    state.xp.value = src.heroXp;
    state.xpNext.value = Math.max(1, src.heroXpNext);
  }
  const syncStage = (): void => {
    state.stage.value = src.stage;
    state.wave.value = src.wave;
    state.zone.value = src.zone.name;
    state.boss.value = src.isBossStage;
    state.farming.value = src.farming;
    state.bossSecs.value = src.isBossStage ? Math.ceil(Math.max(0, src.bossTimerMs) / 1000) : 0;
  };
  /** Boss aşamasına girilince / dalga başında: tam HP, ilk faz, bölge boss'unun faz eşikleri. */
  let bossUid = -1;
  let bossMax = 1;
  const resetBoss = (): void => {
    const phases = src.isBossStage ? zoneById(src.zone.id).boss.phases : [];
    state.bossHp.value = 1;
    state.bossPhase.value = 1;
    state.bossPhases.value = phases.length + 1;
    state.bossMarks.value = phases.map((p) => p.at);
  };
  const prune = (): void => {
    const card = state.zoneCard.value;
    if (card && card.until <= now()) state.zoneCard.value = null;
    const list = state.toasts.value;
    if (list.length === 0) return;
    const t = now();
    // Süreler farklı olabilir (kayıt uyarısı 3× uzun): yalnız ilkine bakmak, arkasındaki süresi dolanları ekranda tutardı.
    if (!list.some((x) => x.until <= t)) return;
    state.toasts.value = list.filter((x) => x.until > t);
  };

  batch(() => {
    syncHero();
    syncStage();
    syncInventory();
    syncSkills();
  });

  const offs = [
    bus.on('combat:hit', (p) => {
      if (p.target === HERO_UID) state.hp.value = p.hp;
      else if (p.target === bossUid) state.bossHp.value = Math.max(0, p.hp / bossMax);
    }),
    bus.on('combat:spawn', (p) => {
      if (!p.boss) return;
      bossUid = p.uid;
      bossMax = Math.max(1, p.maxHp);
      batch(resetBoss);
    }),
    bus.on('boss:phase', (p) => {
      if (p.uid === bossUid) state.bossPhase.value = p.phase + 1;
    }),
    bus.on('combat:death', (p) => {
      if (p.side === 'hero') state.hp.value = 0;
    }),
    bus.on('hero:heal', (p) =>
      batch(() => {
        state.hp.value = p.hp;
        state.maxHp.value = Math.max(1, p.maxHp);
      }),
    ),
    bus.on('hero:equip', (p) =>
      batch(() => {
        state.cp.value = p.cp;
        state.maxHp.value = Math.max(1, p.maxHp);
        state.hp.value = src.hero.hp;
        syncInventory();
      }),
    ),
    bus.on('inventory:changed', () => batch(syncInventory)),
    bus.on('hero:xp', (p) =>
      batch(() => {
        state.level.value = p.level;
        state.xp.value = p.xp;
        state.xpNext.value = Math.max(1, p.need);
      }),
    ),
    bus.on('hero:levelup', (p) =>
      batch(() => {
        state.level.value = p.level;
        state.cp.value = p.cp;
        state.maxHp.value = Math.max(1, p.maxHp);
        state.hp.value = p.hp;
        state.invVersion.value++; // eşya detayındaki CP farkı seviyeye bağlı
        syncSkills(); // yeni puan / seviye kilidi açılan düğümler
        // Seviye atlama geri bildirimi (Görev 22): bildirim (ses AudioDirector'da, efekt CombatView'da).
        pushToast(state, {
          id: ++toastId,
          text: ONBOARDING_TEXT.levelUp(p.level),
          sub: ONBOARDING_TEXT.levelUpSub(src.skillPoints),
          color: UI_RULES.levelUpColor,
          until: now() + UI_RULES.toastMs,
        });
      }),
    ),
    bus.on('skills:changed', (p) =>
      batch(() => {
        state.cp.value = p.cp;
        state.maxHp.value = Math.max(1, p.maxHp);
        state.hp.value = src.hero.hp;
        state.invVersion.value++;
        syncSkills();
      }),
    ),
    bus.on('stage:start', () =>
      batch(() => {
        syncStage();
        syncHero();
      }),
    ),
    bus.on('zone:enter', (p) => {
      const z = zoneById(p.zone);
      const beyond = p.stage > z.lastStage;
      batch(() => {
        state.zone.value = z.name;
        state.zoneCard.value = {
          id: ++cardId,
          name: z.name,
          sub:
            z.id === 'boss_arena'
              ? ZONE_TEXT.special(p.stage)
              : beyond
                ? ZONE_TEXT.beyond(p.stage)
                : ZONE_TEXT.range(z.firstStage, z.lastStage),
          boss: ZONE_TEXT.boss(z.boss.name),
          until: now() + ZONE_TRANSITION.cardMs,
        };
      });
    }),
    bus.on('wave:start', () => batch(syncStage)),
    bus.on('stage:fail', () => batch(syncStage)),
    bus.on('sim:tick', () => {
      if (state.boss.value) state.bossSecs.value = Math.ceil(Math.max(0, src.bossTimerMs) / 1000);
      batch(syncCooldowns);
      prune();
    }),
    bus.on('quality:changed', (p) => {
      state.quality.value = p.level;
    }),
    bus.on('loot:drop', (p) => {
      const item = p.item;
      if (RARITIES.indexOf(item.rarity) < MIN_TOAST_RANK) return;
      const toast: Toast = {
        id: ++toastId,
        text: `${rarityName(item)} ${itemName(item)}`,
        sub: p.outcome === 'equipped' ? 'kuşanıldı' : p.outcome === 'sold' ? 'çanta dolu — satıldı' : `Sv ${item.level}`,
        color: RARITY_DEFS[item.rarity].color,
        until: now() + UI_RULES.toastMs,
      };
      const list = state.toasts.value;
      state.toasts.value = [...list.slice(Math.max(0, list.length - UI_RULES.toastMax + 1)), toast];
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}

/**
 * Ekonomi → sinyaller (Görev 17): elmas, rozet sayısı, sürüm; ödül alınınca bildirim.
 * Gün dönümü (rozet) ~1 sn'de bir `sim:tick` ile yoklanır.
 */
export function connectEconomyUi(bus: EventBus<GameEvents>, state: UiState, src: EconomySource, opts: BridgeOptions = {}): () => void {
  const now = opts.now ?? (() => performance.now());
  let toastId = 1_000_000;
  let ticks = 0;
  let lastDay = dayOf(src.now());
  const sync = (): void => {
    state.diamonds.value = src.econ.diamonds;
    state.pendingRewards.value = src.econ.pendingCount(src.now());
    state.econVersion.value++;
  };
  batch(sync);
  const offs = [
    bus.on('economy:changed', () => batch(sync)),
    bus.on('quests:changed', () => batch(sync)),
    bus.on('reward:claim', (p) => {
      const parts = [p.diamonds > 0 ? `+${formatNum(p.diamonds)} ${ECONOMY_TEXT.diamonds}` : '', p.gold > 0 ? `+${formatNum(p.gold)} ${ECONOMY_TEXT.gold}` : '', p.stones > 0 ? `+${formatNum(p.stones)} ${ECONOMY_TEXT.stones}` : '']
        .filter(Boolean)
        .join(' · ');
      const toast: Toast = {
        id: ++toastId,
        text: rewardTitle(p.source, p.id),
        sub: parts,
        color: p.source === 'shop' || p.source === 'ad' ? SHOP_TEXT.toastColor : ECONOMY_TEXT.toastColor,
        until: now() + UI_RULES.toastMs,
      };
      const list = state.toasts.value;
      state.toasts.value = [...list.slice(Math.max(0, list.length - UI_RULES.toastMax + 1)), toast];
      batch(sync);
    }),
    bus.on('sim:tick', () => {
      if (++ticks % 10 !== 0) return;
      const d = dayOf(src.now());
      if (d !== lastDay) {
        lastDay = d;
        batch(sync);
      }
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}

function rewardTitle(source: 'login' | 'quest' | 'shop' | 'ad', id: string): string {
  if (source === 'login') return ECONOMY_TEXT.loginToast;
  if (source === 'quest') return ECONOMY_TEXT.questToast(isQuestIdStr(id) ? ECONOMY_TEXT.quests[id].name : id);
  if (source === 'ad') return SHOP_TEXT.toast.ad;
  return id === 'starter' ? SHOP_TEXT.toast.starter : id === 'membership' ? SHOP_TEXT.toast.membership : SHOP_TEXT.toast.memberDaily;
}

/** Toast ekle (en fazla `toastMax`). */
export function pushToast(state: UiState, toast: Toast): void {
  const list = state.toasts.value;
  state.toasts.value = [...list.slice(Math.max(0, list.length - UI_RULES.toastMax + 1)), toast];
}

/** Mağaza komutları (Görev 18): elmas ürünleri senkron; mock gerçek para / reklam sağlayıcı üzerinden asenkron. */
export interface ShopCommands {
  buy(id: DiamondProductId): BuyResult;
  /** Mock satın alma → hak teslimi. Zaten alınmışsa / meşgulse sağlayıcı çağrılmaz. */
  buyReal(id: RealProductId): Promise<GrantResult | { ok: false; reason: PurchaseFail | 'pending' }>;
  /** Ödüllü reklam → hak tüket + ödül (`offlineDouble`: son çevrimdışı ödülü bir kez daha uygula). */
  watchAd(kind: AdRewardId): Promise<GrantResult | { ok: false; reason: AdFail }>;
  claimMember(): GrantResult;
}

/** UI'nin okuduğu mağaza görünümü. */
export interface ShopSource {
  readonly shop: Pick<Shop, 'starterBought' | 'inventoryBonus' | 'canBuy' | 'price' | 'speedLeftMs' | 'memberStatus' | 'adStatus' | 'pendingCount'>;
  /** Sağlayıcılar test modunda mı (UI etiketi). */
  readonly testMode: boolean;
  now(): number;
  /** Gizlilik politikası adresi (boş = henüz yok, yer tutucu). */
  readonly privacyUrl?: string;
  /** Reklam gizlilik seçenekleri formu (UMP, yalnız yerel). */
  privacyOptions?(): void;
}

/** Bekleyen onay penceresi (ürün kimliği) / meşgul ürün. */
export type ShopProductId = DiamondProductId | RealProductId;

/**
 * Mağaza → sinyaller (Görev 18): sürüm, 2× hız kalan saniye (HUD), rozet; elmasla alımda bildirim.
 * Hız göstergesi ~1 sn'de bir `sim:tick` ile güncellenir.
 */
export function connectShopUi(bus: EventBus<GameEvents>, state: UiState, src: ShopSource, opts: BridgeOptions = {}): () => void {
  const now = opts.now ?? (() => performance.now());
  let toastId = 2_000_000;
  let ticks = 0;
  const sync = (): void => {
    state.speedSecs.value = Math.ceil(src.shop.speedLeftMs(src.now()) / 1000);
    state.shopPending.value = src.shop.pendingCount(src.now());
    state.shopVersion.value++;
  };
  batch(sync);
  const offs = [
    bus.on('shop:changed', () => batch(sync)),
    bus.on('economy:changed', () => batch(sync)),
    bus.on('shop:buy', (p) => {
      const T = SHOP_TEXT.toast;
      const text = p.id === 'chest' ? T.chest(p.items) : p.id === 'bagExpand' ? T.bagExpand(state.bagCapacity.value) : T.speed;
      pushToast(state, { id: ++toastId, text, sub: `−${formatNum(p.price)} ${ECONOMY_TEXT.diamonds}`, color: SHOP_TEXT.toastColor, until: now() + UI_RULES.toastMs });
    }),
    bus.on('sim:tick', () => {
      if (++ticks % 10 !== 0) return;
      const secs = Math.ceil(src.shop.speedLeftMs(src.now()) / 1000);
      const pend = src.shop.pendingCount(src.now());
      if (secs !== state.speedSecs.value || pend !== state.shopPending.value) batch(sync);
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}

/** Çantada veya yuvada uid'li eşyayı bul. */
export function findItem(src: UiSource, uid: number): { item: Item; equipped: boolean } | null {
  for (const it of src.inventory.items) if (it.uid === uid) return { item: it, equipped: false };
  for (const k in src.inventory.equipped) {
    const it = src.inventory.equipped[k as SlotId];
    if (it && it.uid === uid) return { item: it, equipped: true };
  }
  return null;
}
