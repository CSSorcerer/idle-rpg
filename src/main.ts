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
import { connectUi, createCommands, createUiState } from './ui/state';
import { mountUi } from './ui/App';
import { SaveManager } from './save/SaveManager';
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
import { connectEconomyUi, connectShopUi, type ShopCommands } from './ui/state';
import { Shop } from './sim/shop';
import { MockAdProvider, MockPurchaseProvider, type AdProvider, type PurchaseProvider } from './platform/purchases';
import type { OfflineEstimate, OfflineReward } from './sim/offline';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const params = new URLSearchParams(location.search);

// Geçici: ?q=low|medium|high. Otomatik seçim (TD-10) sonraki görevde.
const qParam = params.get('q');
const initialQuality: QualityLevel = isQualityLevel(qParam) ? qParam : 'medium';

const renderer = new Renderer(canvas, initialQuality);

// Savaş: sim (sabit adım) → bus → CombatView (render yalnızca okur, TD-02).
// Debug: ?seed=<n> sim seed'i, ?stage=<n> başlangıç aşaması, ?anim=<Klip>&at=<sn> kareyi dondurur (ilk dalgada sim durur).
const numParam = (k: string, d: number): number => {
  const v = Number(params.get(k));
  return params.has(k) && Number.isFinite(v) ? v : d;
};
// Kayıt (Görev 8, TD-05): ?seed/?stage/?level/?anim/?nosave → kayıt kapalı (okuma/yazma yok), ?reset → kaydı sil.
// ?level=<n> başlangıç kahraman seviyesi (debug; boss aşaması ekran görüntüsü / smoke, Görev 13).
const saveOff = ['seed', 'stage', 'level', 'anim', 'nosave'].some((k) => params.has(k));
const saves = new SaveManager(saveOff ? memoryStore() : await openStore());
saves.enabled = !saveOff;
if (params.has('reset')) await saves.clear();
const loaded = saveOff ? { save: null, error: null } : await saves.load();
if (loaded.error) console.warn('Kayıt okunamadı, yeni oyun:', loaded.error);
const emit = (type: keyof GameEvents, payload: unknown): void => bus.emit(type, payload as GameEvents[typeof type]);
const combat = loaded.save
  ? restoreCombat(loaded.save, { emit })
  : new Combat({ seed: numParam('seed', 1), startStage: numParam('stage', 1), heroLevel: Math.max(1, numParam('level', 1)), emit });
// Arena: başlangıç aşamasının bölgesinden (Görev 11). Bölge değişince `zone:enter` → kararma + ortam değişimi.
const startArena = ARENAS[zoneForStage(combat.stage).arena];
const arena = new Arena(startArena, renderer.three);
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

const setQuality = (level: QualityLevel): void => {
  renderer.setQuality(level);
  bus.emit('quality:changed', { level });
};

// Ses (Görev 16, TD-17): bus → AudioDirector → WebAudio (prosedürel sesler). Ayarlar kayıtta (v4).
const audioBackend = new WebAudioBackend(window);
const audio = new AudioDirector(audioBackend);
let audioSettings: AudioSettings = sanitizeAudio(loaded.save?.settings.audio);
audio.applySettings(audioSettings);
audio.connect(bus);
saves.settings = () => ({ audio: { ...audioSettings } });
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
const purchases: PurchaseProvider = new MockPurchaseProvider();
const ads: AdProvider = new MockAdProvider();
const saveSoon = (): void => void saves.saveNow(combat).catch(() => {});

// UI (Görev 7, TD-04): bus → sinyaller; komutlar tek arayüzden sim'e.
const uiState = createUiState(initialQuality, audioSettings);
connectUi(bus, uiState, combat);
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
);
const econSource = { econ: economy, now: econNow, goldUnit };
connectEconomyUi(bus, uiState, econSource);

const shopDeps = () => ({ econ: economy, inventory: combat.inventory, loot: combat.loot, stage: combat.stage, goldUnit: goldUnit() });
const shopCommands: ShopCommands = {
  buy: (id) => {
    const r = shop.buy(id, econNow(), shopDeps());
    if (r.ok) saveSoon();
    return r;
  },
  buyReal: async (id) => {
    if (uiState.shopBusy.value) return { ok: false, reason: 'limit' };
    if (id === 'starter' && shop.starterBought) return { ok: false, reason: 'owned' };
    uiState.shopBusy.value = id;
    try {
      const p = await purchases.purchase(id);
      if (!p.ok) return { ok: false, reason: 'inactive' };
      const r = id === 'membership' ? shop.grantMembership(econNow(), economy) : shop.grantStarter(shopDeps());
      if (r.ok) saveSoon();
      return r;
    } finally {
      uiState.shopBusy.value = null;
    }
  },
  watchAd: async (kind) => {
    if (uiState.shopBusy.value) return { ok: false, reason: 'limit' };
    if (shop.adStatus(econNow()).left <= 0) return { ok: false, reason: 'limit' };
    if (kind === 'offlineDouble' && (!lastOffline || uiState.offline.value?.doubled)) return { ok: false, reason: 'inactive' };
    uiState.shopBusy.value = `ad:${kind}`;
    try {
      const a = await ads.show(kind);
      if (!a.ok) return { ok: false, reason: 'inactive' };
      const r = shop.useAd(kind, econNow(), economy);
      if (r.ok && kind === 'offlineDouble' && lastOffline) doubleOffline(lastOffline);
      if (r.ok) saveSoon();
      return r;
    } finally {
      uiState.shopBusy.value = null;
    }
  },
  claimMember: () => {
    const r = shop.claimMemberDaily(econNow(), economy);
    if (r.ok) saveSoon();
    return r;
  },
};
const shopSource = { shop, testMode: purchases.testMode || ads.testMode, now: econNow };
connectShopUi(bus, uiState, shopSource);
mountUi(ui, uiState, combat, commands, econSource, shopCommands, shopSource);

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
    const dt = Math.min(frameMs, 100) * 0.001;
    view.update(dt);
    if (transition.active) {
      transition.update(dt);
      fadeEl.style.opacity = String(transition.fade);
    }
    rig.update(dt);
    arena.setFocus(rig.focus);
    renderer.render(arena.scene, camera, dt);
    stats.update(frameMs);
  },
});
loop.bindVisibility();
loop.start();

if (!debug) stats.el.style.display = 'none';
if (debug) {
  (window as unknown as { __game: unknown }).__game = {
    renderer, loop, setQuality, arena, rig, combat, view, bus, ui: uiState, commands, saves, transition, economy, econClock, shop, shopCommands,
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
