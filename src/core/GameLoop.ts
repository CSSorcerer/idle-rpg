/**
 * Sabit adımlı sim + değişken render döngüsü (TD-03).
 * Çekirdek mantık `advance()` saf ve DOM'suzdur; testler onu doğrudan sürer.
 */
export interface GameLoopOptions {
  /** Sim adımı (ms). Varsayılan 100 (10 Hz). */
  stepMs?: number;
  /** Birikimin üst sınırı (ms). Varsayılan 5000. */
  maxAccumulatedMs?: number;
  /** Her sabit adımda çağrılır. */
  onTick: (stepMs: number) => void;
  /** Her render karesinde çağrılır. alpha = birikim / adım (0..1), interpolasyon için. */
  onRender?: (alpha: number, frameMs: number) => void;
  /** Sınırı aşan süre bildirimi (çevrimdışı hesaba gider). */
  onOverflow?: (droppedMs: number) => void;
  /** Zaman kaynağı (ms). Test için enjekte edilebilir. */
  now?: () => number;
  /** Kare sınırı toleransı (ms; rAF titreşimi). Varsayılan 4. */
  frameCapSlackMs?: number;
}

/** Kare sınırı: son işlenen kareden beri `sinceMs` geçtiyse bu rAF karesi işlenir mi? (0 = sınırsız) */
export function frameDue(sinceMs: number, minFrameMs: number, slackMs: number): boolean {
  return minFrameMs <= 0 || sinceMs >= minFrameMs - slackMs;
}

export class GameLoop {
  readonly stepMs: number;
  readonly maxAccumulatedMs: number;
  private accumulator = 0;
  private lastTime = 0;
  private rafId = 0;
  private running = false;
  private ticks = 0;
  private suspendedAt = 0;
  /** En kısa kare süresi (ms); 0 = sınırsız. 30 FPS kilidi için 1000/30 (Görev 19). */
  minFrameMs = 0;
  private readonly opts: GameLoopOptions;
  private readonly now: () => number;

  constructor(opts: GameLoopOptions) {
    this.opts = opts;
    this.stepMs = opts.stepMs ?? 100;
    this.maxAccumulatedMs = opts.maxAccumulatedMs ?? 5000;
    this.now = opts.now ?? (() => performance.now());
  }

  get tickCount(): number {
    return this.ticks;
  }

  get accumulatedMs(): number {
    return this.accumulator;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /**
   * Geçen süreyi ekler, gereken sayıda sabit adım çalıştırır.
   * Döner: çalıştırılan adım sayısı.
   */
  advance(elapsedMs: number): number {
    if (!(elapsedMs > 0)) return 0;
    this.accumulator += elapsedMs;
    if (this.accumulator > this.maxAccumulatedMs) {
      const dropped = this.accumulator - this.maxAccumulatedMs;
      this.accumulator = this.maxAccumulatedMs;
      this.opts.onOverflow?.(dropped);
    }
    let steps = 0;
    while (this.accumulator >= this.stepMs) {
      this.accumulator -= this.stepMs;
      this.ticks++;
      steps++;
      this.opts.onTick(this.stepMs);
    }
    return steps;
  }

  /** rAF döngüsünü başlatır (tarayıcı). */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = this.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** rAF döngüsünü durdurur. Birikim korunur. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Arka planda mı (askıda)? */
  get isSuspended(): boolean {
    return this.suspendedAt > 0;
  }

  /** Arka plana geçiş: render + sim durur. İdempotent (görünürlük ve yerel `pause` ikisi de çağırabilir). */
  suspend(): void {
    if (this.suspendedAt > 0) return;
    this.suspendedAt = Math.max(1, this.now());
    this.stop();
  }

  /** Ön plana dönüş: geçen süre (sınırlı) işlenir, fazlası `onOverflow`. İdempotent. */
  resume(): void {
    if (this.suspendedAt === 0) return;
    const away = this.now() - this.suspendedAt;
    this.suspendedAt = 0;
    this.advance(away);
    this.start();
  }

  /** Sekme görünürlüğüne bağlar: gizliyken render durur, dönüşte geçen süre (sınırlı) işlenir. */
  bindVisibility(doc: Document = document): () => void {
    const onChange = (): void => {
      if (doc.hidden) this.suspend();
      else this.resume();
    };
    doc.addEventListener('visibilitychange', onChange);
    return () => doc.removeEventListener('visibilitychange', onChange);
  }

  private readonly frame = (): void => {
    if (!this.running) return;
    const t = this.now();
    if (!frameDue(t - this.lastTime, this.minFrameMs, this.opts.frameCapSlackMs ?? 4)) {
      this.rafId = requestAnimationFrame(this.frame);
      return;
    }
    const frameMs = t - this.lastTime;
    this.lastTime = t;
    this.advance(frameMs);
    this.opts.onRender?.(this.accumulator / this.stepMs, frameMs);
    this.rafId = requestAnimationFrame(this.frame);
  };
}
