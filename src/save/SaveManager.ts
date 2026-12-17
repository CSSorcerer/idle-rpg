/**
 * Kayıt yöneticisi (Görev 8, TD-05): yükleme (bozuksa güvenli başlangıç), otomatik kayıt 30 sn +
 * `visibilitychange` (gizlenince) / `pagehide`. Combat'a yalnızca okuma için erişir (snapshot).
 */
import { SAVE_RULES } from '../data/save';
import type { Combat } from '../sim/Combat';
import { defaultSettings, parseSave, type SaveData, type SaveSettings } from './schema';
import { snapshot } from './serialize';
import type { KvStore } from './storage';
import { defaultEconomy, type EconomyState } from '../sim/economy';
import { defaultShop, type ShopState } from '../sim/shop';

export interface LoadResult {
  save: SaveData | null;
  /** Kayıt vardı ama okunamadı (bozuk/gelecek sürüm) → yeni oyun. */
  error: string | null;
}

export class SaveManager {
  readonly store: KvStore;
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

  constructor(store: KvStore, now: () => number = () => Date.now()) {
    this.store = store;
    this.now = now;
  }

  async load(): Promise<LoadResult> {
    let raw: string | null;
    try {
      raw = await this.store.get(SAVE_RULES.key);
    } catch (e) {
      return { save: null, error: `okuma: ${String(e)}` };
    }
    if (raw == null) return { save: null, error: null };
    try {
      return { save: parseSave(raw), error: null };
    } catch (e) {
      return { save: null, error: e instanceof Error ? e.message : String(e) };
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

  async clear(): Promise<void> {
    await this.store.del(SAVE_RULES.key);
  }

  /** Otomatik kaydı başlat (aralık + sayfa gizlenme/kapanma). */
  start(c: Combat, win: Window | null = typeof window !== 'undefined' ? window : null): void {
    this.stop();
    this.source = c;
    const save = (): void => {
      void this.saveNow().catch(() => {});
    };
    this.timer = setInterval(save, SAVE_RULES.autosaveMs);
    if (win) {
      const onVis = (): void => {
        if (win.document.hidden) save();
      };
      win.document.addEventListener('visibilitychange', onVis);
      win.addEventListener('pagehide', save);
      this.offs.push(
        () => win.document.removeEventListener('visibilitychange', onVis),
        () => win.removeEventListener('pagehide', save),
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
