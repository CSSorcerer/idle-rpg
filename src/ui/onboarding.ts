/**
 * Onboarding ipuçları (Görev 22): saf TS durum makinesi + sim olayı → ipucu eşlemesi.
 * Her ipucu bir kez gösterilir; aynı anda tetiklenenler `TIP_IDS` sırasıyla kuyruğa girer. "Kapat" kalan hepsini
 * görüldü sayar. UI yalnızca okur (`current`) ve `dismiss`/`skipAll` çağırır; sim'e yazmaz.
 */
import { TIP_IDS, TIP_RULES, type TipId } from '../data/ui';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { isBossStage } from '../sim/Combat';

export const isTipId = (x: unknown): x is TipId => typeof x === 'string' && (TIP_IDS as readonly string[]).includes(x);

export class Onboarding {
  private readonly seen = new Set<TipId>();
  private readonly queue: TipId[] = [];
  /** Gösterilen ipucu (null = yok). */
  current: TipId | null = null;
  /** Durum değişince (göster/kapat) çağrılır. */
  onChange: () => void = () => {};

  constructor(seen: readonly string[] = []) {
    for (const id of seen) if (isTipId(id)) this.seen.add(id);
  }

  has(id: TipId): boolean {
    return this.seen.has(id);
  }

  /** İpucunu tetikle: görülmemiş ve kuyrukta değilse sıraya girer. Döner: kabul edildi mi. */
  trigger(id: TipId): boolean {
    if (this.seen.has(id) || this.current === id || this.queue.includes(id)) return false;
    this.queue.push(id);
    this.queue.sort((a, b) => TIP_IDS.indexOf(a) - TIP_IDS.indexOf(b));
    if (this.current === null) this.next();
    else this.onChange();
    return true;
  }

  /** Gösterileni görüldü say, sıradakini aç. */
  dismiss(): void {
    if (this.current === null) return;
    this.seen.add(this.current);
    this.current = null;
    this.next();
  }

  /** Tüm ipuçlarını kapat (şimdiki + kuyruk + gelecektekiler). */
  skipAll(): void {
    for (const id of TIP_IDS) this.seen.add(id);
    this.queue.length = 0;
    this.current = null;
    this.onChange();
  }

  /** Görüldü bayraklarını temizle (Ayarlar → yeniden göster). */
  reset(): void {
    this.seen.clear();
    this.queue.length = 0;
    this.current = null;
    this.onChange();
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Kayıt için görülenler (`TIP_IDS` sırasında). */
  toJSON(): TipId[] {
    return TIP_IDS.filter((id) => this.seen.has(id));
  }

  private next(): void {
    this.current = this.queue.shift() ?? null;
    this.onChange();
  }
}

/**
 * Sim olayları → ipuçları. Döner: dinleyicileri kaldırma fonksiyonu.
 * `autoBattle` ilk `stage:start`, `loot` ilk eşya, `upgrade` `upgradeAfterStage` temizlenince, `skill` ilk seviye atlama,
 * `boss` ilk boss başarısızlığı, `retreat` ilk geri çekilme. `offline` dönüş ekranı açılınca uygulamadan tetiklenir.
 */
export function connectOnboarding(bus: EventBus<GameEvents>, ob: Onboarding): () => void {
  const offs = [
    bus.on('stage:start', () => void ob.trigger('autoBattle')),
    bus.on('loot:drop', () => void ob.trigger('loot')),
    bus.on('stage:clear', (p) => {
      if (p.stage >= TIP_RULES.upgradeAfterStage) ob.trigger('upgrade');
    }),
    bus.on('hero:levelup', () => void ob.trigger('skill')),
    bus.on('stage:fail', (p) => {
      if (p.reason === 'boss-timeout' || isBossStage(p.stage)) ob.trigger('boss');
      else if (p.retreat) ob.trigger('retreat');
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
