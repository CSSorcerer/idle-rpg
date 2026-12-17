/**
 * Bölge geçişi zamanlaması (Görev 11): kararma → (ortam değişimi) → bekleme → açılma.
 * DOM/Three'den bağımsız durum makinesi; `fade` (0 = açık, 1 = siyah) her karede okunur ve bir
 * katmana (main.ts: `#fade`) uygulanır. Ortam değişimi ekran tamamen karardığında çağrılır →
 * prosedürel üretim takılması siyah ekranda kalır.
 */
import { ZONE_TRANSITION } from '../data/zones';

export type TransitionPhase = 'idle' | 'out' | 'hold' | 'in';

export interface TransitionTiming {
  readonly fadeOutMs: number;
  readonly holdMs: number;
  readonly fadeInMs: number;
}

export class ZoneTransition {
  fade = 0;
  phase: TransitionPhase = 'idle';
  private t = 0;
  private swap: (() => void) | null = null;

  constructor(private readonly timing: TransitionTiming = ZONE_TRANSITION) {}

  get active(): boolean {
    return this.phase !== 'idle';
  }

  /**
   * Geçiş başlat. Kararma sürüyorsa yalnızca bekleyen değişim güncellenir (son istek kazanır); açılma
   * sırasındaysa mevcut karanlıktan yeniden kararılır.
   */
  start(swap: () => void): void {
    this.swap = swap;
    if (this.phase === 'out') return;
    if (this.phase === 'hold') {
      // Değişim zaten yapıldı; yenisini hemen uygula.
      this.runSwap();
      return;
    }
    // idle / in → kararmaya, mevcut fade'den devam.
    this.phase = 'out';
    this.t = this.fade * this.timing.fadeOutMs;
  }

  /** dt saniye. Tahsissiz. */
  update(dt: number): void {
    if (this.phase === 'idle') return;
    this.t += dt * 1000;
    const tm = this.timing;
    if (this.phase === 'out') {
      this.fade = Math.min(1, this.t / Math.max(1, tm.fadeOutMs));
      if (this.t >= tm.fadeOutMs) {
        this.fade = 1;
        this.runSwap();
        this.phase = 'hold';
        this.t = 0;
      }
    } else if (this.phase === 'hold') {
      if (this.t >= tm.holdMs) {
        this.phase = 'in';
        this.t = 0;
      }
    } else {
      this.fade = Math.max(0, 1 - this.t / Math.max(1, tm.fadeInMs));
      if (this.t >= tm.fadeInMs) {
        this.fade = 0;
        this.phase = 'idle';
      }
    }
  }

  private runSwap(): void {
    const s = this.swap;
    this.swap = null;
    s?.();
  }
}
