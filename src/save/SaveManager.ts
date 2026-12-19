/**
 * Kayıt yöneticisi (Görev 8, TD-05): yükleme (bozuksa güvenli başlangıç), otomatik kayıt 30 sn +
 * `visibilitychange` (gizlenince) / `pagehide`. Combat'a yalnızca okuma için erişir (snapshot).
 *
 * Görev 22 dayanıklılık:
 * - Başarılı yüklemede ham kayıt `backupKey`e kopyalanır. Ana kayıt okunamazsa ham hâli `corruptKey`e saklanır
 *   (üzerine yazılmaz) ve yedekten (veya acil kopyadan) yüklenir; o da yoksa yeni oyun + uyarı (`LoadResult.error`).
 * - Sayfa gizlenirken/kapanırken IndexedDB yazımı asenkron olduğundan tarayıcı sayfayı öldürürse son kayıt
 *   kaybolabilir: aynı anda eşzamanlı `sync` depoya (localStorage) acil kopya yazılır. Yüklemede ana kayıt ile acil
 *   kopyadan geçerli ve daha yeni olanı seçilir.
 */
import { SAVE_RULES } from '../data/save';
import type { Combat } from '../sim/Combat';
import { defaultSettings, parseSave, type SaveData, type SaveSettings } from './schema';
import { snapshot } from './serialize';
import type { KvStore } from './storage';
import { defaultEconomy, type EconomyState } from '../sim/economy';
import { defaultShop, type ShopState } from '../sim/shop';

/** Eşzamanlı anahtar-değer depo (localStorage alt kümesi). */
export type SyncStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type LoadSource = 'main' | 'emergency' | 'backup';

export interface LoadResult {
  save: SaveData | null;
  /** Ana kayıt vardı ama okunamadı (bozuk/gelecek sürüm). `save` doluysa yedekten kurtarıldı, değilse yeni oyun. */
  error: string | null;
  /** Yüklenen kaydın kaynağı (null = kayıt yok / yeni oyun). */
  source: LoadSource | null;
}

type Parsed = { save: SaveData; raw: string } | { error: string } | null;

function tryParse(raw: string | null): Parsed {
  if (raw == null) return null;
  try {
    return { save: parseSave(raw), raw };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export class SaveManager {
  readonly store: KvStore;
  /** Acil eşzamanlı kopya deposu (tarayıcıda localStorage; ana depo zaten localStorage ise null). */
  readonly sync: SyncStore | null;
  private readonly now: () => number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private offs: (() => void)[] = [];
  private source: Combat | null = null;
  /** Son başarılı kayıt zamanı. */
  lastSavedAt = 0;
  /** Kayıt kapalıyken (`?nosave` vb.) yazma yapılmaz. */
  enabled = true;
  /** Combat dışı ayarların kaynağı (Görev 16: ses ayarları). */
  settings: () => SaveSettings = defaultSettings;
  /** Ekonomi durumunun kaynağı (Görev 17). */
  economy: () => EconomyState = defaultEconomy;
  /** Mağaza durumunun kaynağı (Görev 18). */
  shop: () => ShopState = defaultShop;
  /**
   * Oyun askıda mı (sekme gizli / uygulama arka planda; sim durmuş). Askıdayken aralıklı otomatik kayıt yazmaz:
   * aksi hâlde `savedAt` ilerler ama sim ilerlemez, sayfa arka planda öldürülürse çevrimdışı süre kısalırdı.
   * Askıya geçiş anındaki kayıt (`saveOnExit` / yerel `pause`) son durumu zaten yazar.
   */
  paused: () => boolean = () => false;

  constructor(store: KvStore, now: () => number = () => Date.now(), sync: SyncStore | null = null) {
    this.store = store;
    this.now = now;
    this.sync = store.kind === 'localstorage' ? null : sync;
  }

  async load(): Promise<LoadResult> {
    let raw: string | null;
    try {
      raw = await this.store.get(SAVE_RULES.key);
    } catch (e) {
      raw = null;
      const em = this.readEmergency();
      if (em && 'save' in em) return { save: em.save, error: `okuma: ${String(e)}`, source: 'emergency' };
      return { save: null, error: `okuma: ${String(e)}`, source: null };
    }
    const main = tryParse(raw);
    const em = this.readEmergency();
    const emOk = em && 'save' in em ? em : null;

    if (main && 'save' in main) {
      // Son iyi kopya (sonraki açılışta ana kayıt bozulursa).
      await this.store.set(SAVE_RULES.backupKey, main.raw).catch(() => {});
      if (emOk && emOk.save.seed === main.save.seed && emOk.save.savedAt > main.save.savedAt) return { save: emOk.save, error: null, source: 'emergency' };
      return { save: main.save, error: null, source: 'main' };
    }
    if (main === null) {
      // Ana kayıt yok: acil kopya varsa (ilk kayıt asenkron tamamlanmadan sayfa kapandı) onu kullan.
      return emOk ? { save: emOk.save, error: null, source: 'emergency' } : { save: null, error: null, source: null };
    }
    // Ana kayıt bozuk: ham hâli sakla (önceki bozuk kopyanın üzerine yazma), yedeklerden kurtar.
    const error = main.error;
    try {
      if ((await this.store.get(SAVE_RULES.corruptKey)) == null && raw != null) await this.store.set(SAVE_RULES.corruptKey, raw);
    } catch {
      /* saklanamadı — yine de devam */
    }
    let bak: Parsed = null;
    try {
      bak = tryParse(await this.store.get(SAVE_RULES.backupKey));
    } catch {
      bak = null;
    }
    const bakOk = bak && 'save' in bak ? bak : null;
    if (emOk && (!bakOk || emOk.save.savedAt >= bakOk.save.savedAt)) return { save: emOk.save, error, source: 'emergency' };
    if (bakOk) return { save: bakOk.save, error, source: 'backup' };
    return { save: null, error, source: null };
  }

  private readEmergency(): Parsed {
    if (!this.sync) return null;
    try {
      return tryParse(this.sync.getItem(SAVE_RULES.emergencyKey));
    } catch {
      return null;
    }
  }

  /** Anlık kayıt. Döner: yazılan veri (kapalıysa null). */
  async saveNow(c: Combat | null = this.source): Promise<SaveData | null> {
    if (!this.enabled || !c) return null;
    const data = snapshot(c, this.now(), this.settings(), this.economy(), this.shop());
    await this.store.set(SAVE_RULES.key, JSON.stringify(data));
    this.lastSavedAt = data.savedAt;
    return data;
  }

  /**
   * Eşzamanlı acil kayıt (sayfa kapanırken): `sync` depoya hemen yazar, ardından asenkron ana kaydı başlatır.
   * Döner: acil kopya yazıldı mı.
   */
  saveOnExit(c: Combat | null = this.source): boolean {
    if (!this.enabled || !c) return false;
    const data = snapshot(c, this.now(), this.settings(), this.economy(), this.shop());
    const json = JSON.stringify(data);
    let ok = false;
    if (this.sync) {
      try {
        this.sync.setItem(SAVE_RULES.emergencyKey, json);
        ok = true;
      } catch {
        /* kota / engelli depolama */
      }
    }
    void this.store
      .set(SAVE_RULES.key, json)
      .then(() => {
        this.lastSavedAt = data.savedAt;
      })
      .catch(() => {});
    return ok;
  }

  async clear(): Promise<void> {
    await this.store.del(SAVE_RULES.key);
    await this.store.del(SAVE_RULES.backupKey);
    await this.store.del(SAVE_RULES.corruptKey);
    try {
      this.sync?.removeItem(SAVE_RULES.emergencyKey);
    } catch {
      /* yok say */
    }
  }

  /** Otomatik kaydı başlat (aralık + sayfa gizlenme/kapanma). */
  start(c: Combat, win: Window | null = typeof window !== 'undefined' ? window : null): void {
    this.stop();
    this.source = c;
    const save = (): void => {
      if (this.paused()) return;
      void this.saveNow().catch(() => {});
    };
    const exitSave = (): void => {
      this.saveOnExit();
    };
    this.timer = setInterval(save, SAVE_RULES.autosaveMs);
    if (win) {
      const onVis = (): void => {
        if (win.document.hidden) exitSave();
      };
      win.document.addEventListener('visibilitychange', onVis);
      win.addEventListener('pagehide', exitSave);
      this.offs.push(
        () => win.document.removeEventListener('visibilitychange', onVis),
        () => win.removeEventListener('pagehide', exitSave),
      );
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const off of this.offs) off();
    this.offs = [];
  }
}
