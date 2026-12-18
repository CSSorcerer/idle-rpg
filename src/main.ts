import { PerspectiveCamera } from 'three';
import { bus, type GameEvents } from './core/events';
import { GameLoop } from './core/GameLoop';
import { Renderer } from './render/Renderer';
import { isQualityLevel, type QualityLevel } from './render/QualitySettings';
import { CameraRig } from './render/CameraRig';
import { Arena } from './world/Arena';
import { CombatView } from './world/CombatView';
import { Combat } from './sim/Combat';
import { ARENAS, type ArenaDef } from './data/arenas';
import { zoneById, zoneForStage } from './sim/zones';
import { ZoneTransition } from './world/ZoneTransition';
import { StatsPanel } from './debug/StatsPanel';
import { connectOnboardingUi, connectUi, createCommands, createUiState } from './ui/state';
import { mountUi } from './ui/App';
import { SaveManager, type LoadResult } from './save/SaveManager';
import { memoryStore, openStore } from './save/storage';
import { restoreCombat } from './save/serialize';
import { applyOffline, estimateOffline, offlineElapsedMs } from './sim/offline';
import { OFFLINE_RULES } from './data/save';
import { RARITIES, type RarityId, type SlotId } from './data/items';
import { rollItem } from './sim/loot';
import { mulberry32 } from './core/rng';
import { AudioDirector } from './audio/AudioDirector';
import { WebAudioBackend } from './audio/WebAudioBackend';
import { sanitizeAudio } from './audio/settings';
import { AUDIO_RULES, type AudioSettings } from './data/audio';
import { Economy, trackEconomy } from './sim/economy';
import { killGold } from './sim/loot';
import { connectEconomyUi, connectShopUi, pushToast, type ShopCommands } from './ui/state';
import { createRealCommands, restorePurchases, type FlowCtx } from './platform/purchaseFlow';
import { SAVE_TEXT, SHOP_TEXT, TIP_IDS, UI_RULES } from './data/ui';
import { STORE_RULES } from './data/shop';
import { Shop } from './sim/shop';
import type { AdProvider, PurchaseProvider } from './platform/purchases';
import { createProviders } from './platform/providers';
import { isNative, platformId } from './platform/native';
import { backAction } from './platform/backButton';
import { bindNativeLifecycle, type NativeApp } from './platform/lifecycle';
import { AutoQualityProbe } from './render/autoQuality';
import { AUTO_QUALITY, type FpsCap } from './data/platform';
import { sanitizeGameplay, sanitizeGraphics, type GraphicsSettings } from './save/schema';
import { Onboarding, connectOnboarding } from './ui/onboarding';
import type { OfflineEstimate, OfflineReward } from './sim/offline';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const params = new URLSearchParams(location.search);

const qParam = params.get('q');
const qForced = isQualityLevel(qParam) ? qParam : null;

// Savaş: sim (sabit adım) → bus → CombatView (render yalnızca okur, TD-02).
// Debug: ?seed=<n> sim seed'i, ?stage=<n> başlangıç aşaması, ?anim=<Klip>&at=<sn> kareyi dondurur (ilk dalgada sim durur).
const numParam = (k: string, d: number): number => {
  const v = Number(params.get(k));
  return params.has(k) && Number.isFinite(v) ? v : d;
};
// Kayıt (Görev 8, TD-05): ?seed/?stage/?level/?anim/?nosave → kayıt kapalı (okuma/yazma yok), ?reset → kaydı sil.
// ?level=<n> başlangıç kahraman seviyesi (debug; boss aşaması ekran görüntüsü / smoke, Görev 13).
const saveOff = ['seed', 'stage', 'level', 'anim', 'nosave'].some((k) => params.has(k));
// Acil eşzamanlı kopya (Görev 22): sayfa kapanırken IndexedDB yazımı yetişmezse localStorage'daki kopya kullanılır.
const syncStorage = ((): Storage | null => {
  try {
    return saveOff ? null : window.localStorage;
  } catch {
    return null;
  }
})();
const saves = new SaveManager(saveOff ? memoryStore() : await openStore(), undefined, syncStorage);
saves.enabled = !saveOff;
if (params.has('reset')) await saves.clear();
const loaded: LoadResult = saveOff ? { save: null, error: null, source: null } : await saves.load();
if (loaded.error) console.warn(`Kayıt okunamadı (${loaded.source ? `${loaded.source} kopyasından yüklendi` : 'yeni oyun'}):`, loaded.error);
else if (loaded.source === 'emergency') console.info('Kayıt: sayfa kapanırken yazılan acil kopya daha yeni — o yüklendi.');

// Kalite (TD-10, Görev 19): ?q=<seviye> zorlar (debug/smoke); yoksa kullanıcı seçimi (kayıt) → önceki otomatik
// sonuç → ilk açılışta kısa FPS ölçümü (AutoQualityProbe; kullanıcı seçimi ölçümü iptal eder).
let graphics: GraphicsSettings = sanitizeGraphics(loaded.save?.settings.graphics);
const initialQuality: QualityLevel = qForced ?? (graphics.quality !== 'auto' ? graphics.quality : (graphics.autoLevel ?? AUTO_QUALITY.start));
let probe: AutoQualityProbe | null = !qForced && graphics.quality === 'auto' && graphics.autoLevel === null ? new AutoQualityProbe(initialQuality) : null;
const renderer = new Renderer(canvas, initialQuality);
const emit = (type: keyof GameEvents, payload: unknown): void => bus.emit(type, payload as GameEvents[typeof type]);
const combat = loaded.save
  ? restoreCombat(loaded.save, { emit })
  : new Combat({ seed: numParam('seed', 1), startStage: numParam('stage', 1), heroLevel: Math.max(1, numParam('level', 1)), emit });
// Arena: başlangıç aşamasının bölgesinden (Görev 11). Bölge değişince `zone:enter` → kararma + ortam değişimi.
const startArena = ARENAS[zoneForStage(combat.stage).arena];
const arena = new Arena(startArena, renderer.three);
arena.setQuality(initialQuality);
renderer.addShadowLight(arena.sun);
renderer.setGrade(startArena.grade);

const camera = new PerspectiveCamera(startArena.camera.fov, 1, 0.1, 80);
const rig = new CameraRig(camera, startArena.camera, bus);
// Debug: ?spin=<rad> kamerayı kahraman etrafında sabit açıyla döndürür.
const spin = Number(params.get('spin'));
if (Number.isFinite(spin)) rig.yaw = spin;
renderer.setCamera(camera);

const fadeEl = document.createElement('div');
fadeEl.id = 'fade';
canvas.after(fadeEl);
const transition = new ZoneTransition();
const applyArena = (def: ArenaDef): void => {
  if (arena.load(def)) {
    rig.setDef(def.camera);
    renderer.setGrade(def.grade);
  }
};
bus.on('zone:enter', (p) => {
  const def = ARENAS[zoneById(p.zone).arena];
  if (p.prev === null || def === arena.def) applyArena(def);
  else transition.start(() => applyArena(def));
});

const animParam = params.get('anim');
const view = new CombatView(startArena, bus, {
  freeze: animParam ? { clip: animParam, at: numParam('at', 0) } : null,
  quality: initialQuality,
});
// Nadirlik efektleri (Görev 14): kayıttan yüklenen ekipmanın aurası / Mythic shader'ı.
view.rarity.setEquipped(combat.inventory.equippedList());
arena.scene.add(view.root);
rig.follow(view.hero);
// Aşama 3: yetenek vuruşunda kısa ışık patlaması (ateş ışığı havuzundan ödünç; low'da yok).
bus.on('vfx:flash', (p) => arena.flash(p.x, p.y, p.z, p.color));

const applyQuality = (level: QualityLevel): void => {
  if (renderer.level === level) return;
  renderer.setQuality(level);
  arena.setQuality(level);
  bus.emit('quality:changed', { level });
};

// Ses (Görev 16, TD-17): bus → AudioDirector → WebAudio (prosedürel sesler). Ayarlar kayıtta (v4).
const audioBackend = new WebAudioBackend(window);
const audio = new AudioDirector(audioBackend);
let audioSettings: AudioSettings = sanitizeAudio(loaded.save?.settings.audio);
audio.applySettings(audioSettings);
audio.connect(bus);
// Oynanış (Görev 22): otomatik ilerleme + onboarding ipuçları (kayıtta `settings.gameplay`).
const gameplay = sanitizeGameplay(loaded.save?.settings.gameplay);
combat.autoAdvance = gameplay.autoAdvance;
const onboarding = new Onboarding(params.has('notips') ? TIP_IDS : gameplay.tips);
connectOnboarding(bus, onboarding);
saves.settings = () => ({ audio: { ...audioSettings }, graphics: { ...graphics }, gameplay: { autoAdvance: combat.autoAdvance, tips: onboarding.toJSON() } });
let audioSaveTimer: ReturnType<typeof setTimeout> | null = null;

// Ekonomi (Görev 17): elmas + günlük giriş + günlük görevler. Saat dışarıdan (Date.now); kayıtta (v5).
// Debug: ?debug ile `__game.econClock.offsetMs` saati ileri/geri kaydırır (gün dönümü / saat geri alma testi).
const econClock = { offsetMs: 0 };
const econNow = (): number => Date.now() + econClock.offsetMs;
const economy = new Economy(loaded.save?.economy, emit);
economy.rollover(econNow());
trackEconomy((k, fn) => bus.on(k, fn), economy, econNow);
saves.economy = () => economy.toJSON();
const goldUnit = (): number => killGold(Math.max(1, combat.stage), false);

// Mağaza (Görev 18): elmas ürünleri + mock gerçek para / reklam (sağlayıcı arayüzü; Görev 20'de gerçek eklenti).
const shop = new Shop(loaded.save?.shop, emit);
shop.applyTo(combat.inventory);
saves.shop = () => shop.toJSON();
// Sağlayıcı seçim noktası (Görev 20): tarayıcıda mock, yerelde Play Billing + AdMob (test); eklenti yoksa kullanılamaz.
const providers = createProviders(platformId());
const purchases: PurchaseProvider = providers.purchases;
const ads: AdProvider = providers.ads;
const saveSoon = (): void => void saves.saveNow(combat).catch(() => {});

// UI (Görev 7, TD-04): bus → sinyaller; komutlar tek arayüzden sim'e.
const uiState = createUiState(initialQuality, audioSettings);
connectUi(bus, uiState, combat);
const syncGraphics = (): void => {
  uiState.graphics.value = { choice: graphics.quality, autoLevel: graphics.autoLevel, measuring: !!probe && !probe.done, fpsCap: graphics.fpsCap };
};
syncGraphics();
let graphicsSaveTimer: ReturnType<typeof setTimeout> | null = null;
const saveGraphicsSoon = (): void => {
  if (graphicsSaveTimer) clearTimeout(graphicsSaveTimer);
  graphicsSaveTimer = setTimeout(() => void saves.saveNow(combat).catch(() => {}), AUDIO_RULES.saveDebounceMs);
};
/** Kare sınırı: ölçüm sürerken kapalı (ölçüm gerçek kapasiteyi görsün). */
const applyFrameCap = (): void => {
  if (loop) loop.minFrameMs = graphics.fpsCap === 30 && !(probe && !probe.done) ? 1000 / 30 : 0;
};
/** Kullanıcı seçimi (Ayarlar / debug paneli): otomatik ölçümden önceliklidir. */
const setGraphics = (patch: { choice?: QualityLevel | 'auto'; fpsCap?: FpsCap }): void => {
  if (patch.fpsCap) graphics = { ...graphics, fpsCap: patch.fpsCap };
  if (patch.choice) {
    graphics = { ...graphics, quality: patch.choice };
    if (patch.choice !== 'auto') {
      probe?.cancel();
      applyQuality(patch.choice);
    } else if (graphics.autoLevel) applyQuality(graphics.autoLevel);
    else if (!probe || probe.done) {
      probe = new AutoQualityProbe(renderer.level);
    }
  }
  applyFrameCap();
  syncGraphics();
  saveGraphicsSoon();
};
const setQuality = (level: QualityLevel): void => setGraphics({ choice: level });
const setAudio = (patch: Partial<AudioSettings>): void => {
  audioSettings = sanitizeAudio({ ...audioSettings, ...patch });
  uiState.audio.value = audioSettings;
  audio.applySettings(audioSettings);
  if (audioSaveTimer) clearTimeout(audioSaveTimer);
  audioSaveTimer = setTimeout(() => void saves.saveNow(combat).catch(() => {}), AUDIO_RULES.saveDebounceMs);
};
const commands = createCommands(
  combat,
  setQuality,
  () => {
    uiState.autoEquip.value = combat.inventory.autoEquip;
  },
  setAudio,
  {
    claimLogin: () => {
      const r = economy.claimLogin(econNow(), goldUnit(), combat.inventory);
      if (r.ok) saveSoon();
      return r;
    },
    claimQuest: (id) => {
      const r = economy.claimQuest(id, econNow(), goldUnit(), combat.inventory);
      if (r.ok) saveSoon();
      return r;
    },
  },
  setGraphics,
  {
    ...connectOnboardingUi(uiState, onboarding, saveSoon),
    setAutoAdvance: (on) => {
      combat.autoAdvance = on;
      uiState.autoAdvance.value = on;
      saveSoon();
    },
  },
);
uiState.autoAdvance.value = combat.autoAdvance;
if (loaded.error) {
  pushToast(uiState, {
    id: 4_000_000,
    text: loaded.save ? SAVE_TEXT.restoredBackup : SAVE_TEXT.corruptNewGame,
    sub: SAVE_TEXT.sub,
    color: SHOP_TEXT.noticeColor,
    until: performance.now() + UI_RULES.toastMs * 3,
  });
}
const econSource = { econ: economy, now: econNow, goldUnit };
connectEconomyUi(bus, uiState, econSource);

/** Mağaza bildirimi (başarısız / bekleyen satın alma, reklam yok) — bildirim kuyruğu. */
let shopNoticeId = 3_000_000;
const shopNotice = (text: string): void =>
  pushToast(uiState, { id: ++shopNoticeId, text, sub: '', color: SHOP_TEXT.noticeColor, until: performance.now() + UI_RULES.toastMs });
const shopDeps = () => ({ econ: economy, inventory: combat.inventory, loot: combat.loot, stage: combat.stage, goldUnit: goldUnit() });
const flowCtx: FlowCtx = { shop, now: econNow, deps: shopDeps, save: () => saves.saveNow(combat) };
const shopCommands: ShopCommands = {
  buy: (id) => {
    const r = shop.buy(id, econNow(), shopDeps());
    if (r.ok) saveSoon();
    return r;
  },
  ...createRealCommands({
    ...flowCtx,
    purchases,
    ads,
    busy: uiState.shopBusy,
    econ: economy,
    notice: shopNotice,
    offlineDoubleReady: () => !!lastOffline && !uiState.offline.value?.doubled,
    afterAd: (kind) => {
      if (kind === 'offlineDouble' && lastOffline) doubleOffline(lastOffline);
    },
    saveSoon,
  }),
  claimMember: () => {
    const r = shop.claimMemberDaily(econNow(), economy);
    if (r.ok) saveSoon();
    return r;
  },
};
const shopSource = {
  shop,
  testMode: purchases.testMode || ads.testMode,
  now: econNow,
  privacyUrl: STORE_RULES.privacyPolicyUrl,
  privacyOptions: () => void ads.showPrivacyOptions?.(),
};
connectShopUi(bus, uiState, shopSource);
const syncStore = (): void => {
  uiState.storeStatus.value = { purchases: purchases.status, ads: ads.status, privacyOptions: !!ads.privacyOptionsRequired };
};
syncStore();
// Yerelde eklentileri başlat (UMP onayı dahil) → yarım kalan satın almaları geri yükle + üyelik durumunu oku.
let restoring = false;
const restoreStore = async (): Promise<void> => {
  if (restoring || purchases.status !== 'ready') return;
  restoring = true;
  try {
    await restorePurchases(purchases, flowCtx);
  } finally {
    restoring = false;
  }
};
void providers.init().then(() => {
  syncStore();
  return restoreStore();
});
let nativeApp: NativeApp | null = null;
mountUi(ui, uiState, combat, commands, econSource, shopCommands, shopSource, {
  exit: () => {
    void saves.saveNow(combat).catch(() => {}).finally(() => nativeApp?.exit());
  },
});

/** Android geri tuşu (Görev 19): en üstteki katmanı kapat; savaş ekranındaysa çıkış onayı (yalnız yerelde). */
const onBack = (): void => {
  const act = backAction({
    exitConfirm: uiState.exitConfirm.value,
    shopConfirm: uiState.shopConfirm.value !== null,
    offline: uiState.offline.value !== null,
    busy: uiState.shopBusy.value !== null,
    selected: uiState.selected.value !== null,
    sheet: uiState.tab.value !== 'battle',
  });
  if (act === 'closeExit') uiState.exitConfirm.value = false;
  else if (act === 'closeShopConfirm') uiState.shopConfirm.value = null;
  else if (act === 'closeOffline') uiState.offline.value = null;
  else if (act === 'closeSelected') uiState.selected.value = null;
  else if (act === 'closeSheet') uiState.tab.value = 'battle';
  else if (act === 'openExit' && (nativeApp || debugBack)) uiState.exitConfirm.value = true;
};
// Tarayıcıda Escape aynı yığını kullanır (çıkış onayı yalnız ?debug'da açılır; Pages'te çıkılacak uygulama yok).
const debugBack = params.has('debug');
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') onBack();
});

// Çevrimdışı ödül (TD-06): yüklemede (son kayıttan beri) ve sekme arka planda kalınca (loop:overflow).
// Sınır: üyelikle 24 sa (Görev 18; yüklemede ayrılış anındaki üyelik durumu). Son tahmin reklamla 2× için saklanır.
let pendingOfflineMs = 0;
let lastOffline: OfflineEstimate | null = null;
const grantOffline = (ms: number, capMs: number = shop.offlineCapMs(econNow())): void => {
  pendingOfflineMs = Math.min(capMs, pendingOfflineMs + ms);
  if (pendingOfflineMs < OFFLINE_RULES.minMs) return;
  const est = estimateOffline(
    { hero: combat.hero.stats, heroLevel: combat.hero.level, stage: combat.stage, seed: combat.seed, actives: combat.actives },
    pendingOfflineMs,
    capMs,
  );
  pendingOfflineMs = 0;
  if (est.kills === 0) return;
  lastOffline = est;
  uiState.offline.value = applyOffline(est, combat.inventory, combat.loot, combat);
  onboarding.trigger('offline');
  economy.recordOffline(est.kills, econNow());
  saveSoon();
};
/** Reklam 2×: aynı tahmini bir kez daha uygula, özet toplanır. */
function doubleOffline(est: OfflineEstimate): void {
  const a = uiState.offline.value;
  const b = applyOffline(est, combat.inventory, combat.loot, combat);
  const sum: OfflineReward = a
    ? { ...a, gold: a.gold + b.gold, items: a.items + b.items, equipped: a.equipped + b.equipped, stored: a.stored + b.stored, sold: a.sold + b.sold, xp: a.xp + b.xp, levels: a.levels + b.levels, kills: a.kills + b.kills, bestRarity: bestOf(a.bestRarity, b.bestRarity) }
    : b;
  uiState.offline.value = { ...sum, doubled: true };
  lastOffline = null;
}
const bestOf = (a: RarityId | null, b: RarityId | null): RarityId | null =>
  !a ? b : !b ? a : RARITIES.indexOf(a) >= RARITIES.indexOf(b) ? a : b;
if (loaded.save) {
  const cap = shop.offlineCapMs(loaded.save.savedAt);
  grantOffline(offlineElapsedMs(loaded.save.savedAt, Date.now(), cap), cap);
}
saves.start(combat);

let loop: GameLoop | null = null;
let debugItemUid = 9_000_000;
const debug = import.meta.env.DEV || params.has('debug');
const stats = new StatsPanel(ui, renderer.three, setQuality, () =>
  `q   ${renderer.level} pr ${renderer.three.getPixelRatio()}${renderer.postFx ? ' fx' : ''}\ntick ${loop?.tickCount ?? 0}\nst  ${combat.stage}-${combat.wave}${combat.isBossStage ? ' B' : ''} e${combat.aliveEnemies}\nlv  ${combat.hero.level} xp ${combat.heroXp}/${combat.heroXpNext}\ncp  ${combat.heroPower} g${combat.inventory.gold} i${combat.inventory.count}`,
);

loop = new GameLoop({
  onTick: () => {
    if (view.frozen && combat.wave > 0) return;
    // 2× savaş hızı (Görev 18): tik başına `stepsPerTick` sim adımı (sonuç fastForward/runTicks ile aynı).
    const n = shop.stepsPerTick(econNow());
    for (let i = 0; i < n; i++) combat.step();
    bus.emit('sim:tick', { tick: loop?.tickCount ?? 0 });
  },
  onOverflow: (droppedMs) => {
    bus.emit('loop:overflow', { droppedMs });
    grantOffline(droppedMs);
  },
  onRender: (_alpha, frameMs) => {
    if (probe && !probe.done) {
      const d = probe.frame(frameMs);
      if (d) {
        applyQuality(d.level);
        if (d.done) {
          graphics = { ...graphics, autoLevel: d.level };
          applyFrameCap();
          saveGraphicsSoon();
        }
        syncGraphics();
      }
    }
    const dt = Math.min(frameMs, 100) * 0.001;
    view.update(dt);
    if (transition.active) {
      transition.update(dt);
      fadeEl.style.opacity = String(transition.fade);
    }
    rig.update(dt);
    arena.update(dt);
    arena.setFocus(rig.focus);
    renderer.render(arena.scene, camera, dt);
    stats.update(frameMs);
  },
});
loop.bindVisibility();
applyFrameCap();
loop.start();

// Yerel yaşam döngüsü (Görev 19): pause → döngü askıya + hemen kayıt; resume → geçen süre / çevrimdışı ödül.
// visibilitychange de aynı askıya alma yolunu çağırır (idempotent), bu yüzden çift sayım olmaz.
if (isNative()) {
  nativeApp = await bindNativeLifecycle({
    pause: () => {
      loop?.suspend();
      void saves.saveNow(combat).catch(() => {});
    },
    resume: () => {
      loop?.resume();
      void restoreStore();
    },
    back: onBack,
  });
}

if (!debug) stats.el.style.display = 'none';
if (debug) {
  (window as unknown as { __game: unknown }).__game = {
    renderer, loop, setQuality, setGraphics, get probe() { return probe; }, get graphics() { return graphics; }, back: onBack, arena, rig, combat, view, bus, ui: uiState, commands, saves, transition, economy, econClock, shop, shopCommands, providers, restoreStore, onboarding,
    audio: { director: audio, backend: audioBackend, setAudio, get settings() { return audioSettings; } },
    /** Debug: `sec` saniyelik çevrimdışı ödülü hemen uygula (dönüş ekranı testi). */
    grantOffline: (sec: number) => grantOffline(sec * 1000),
    offlineCap: () => shop.offlineCapMs(econNow()),
    /**
     * Debug (Görev 14): `rarity` nadirlikte `slot` eşyası üret, çantaya koy ve kuşan (aura / Mythic shader)
     * ve ganimet sütununu göster (`loot:drop` sunum olayı; kaynak = canlı ilk düşman, yoksa kahraman önü).
     */
    giveItem: (rarity: RarityId, slot: SlotId = 'weapon') => {
      const rng = mulberry32(debugItemUid);
      let item = rollItem(rng, debugItemUid, Math.max(1, combat.stage), rarity);
      while (item.slot !== slot) item = rollItem(rng, debugItemUid, Math.max(1, combat.stage), rarity);
      debugItemUid++;
      if (combat.inventory.add(item)) combat.inventory.equip(item.uid);
      const src = view.byUid.keys().next();
      bus.emit('loot:drop', { source: src.done ? 0 : src.value, item, outcome: 'equipped' });
      return item;
    },
  };
}
