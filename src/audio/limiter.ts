/**
 * Sfx sınırlayıcı (Görev 16): aynı karede çok olay → tür başına en çok `maxVoices` eşzamanlı ses ve
 * ardışık çalmalar arasında en az `minIntervalMs`. Saf mantık (saat dışarıdan verilir), tahsissiz.
 */
export interface LimitRule {
  maxVoices: number;
  minIntervalMs: number;
  durationMs: number;
}

export class SfxLimiter<Id extends string> {
  private readonly rules: Record<Id, LimitRule>;
  /** Tür başına çalan seslerin bitiş zamanları (halka değil; küçük sabit diziler). */
  private readonly ends = new Map<Id, number[]>();
  private readonly last = new Map<Id, number>();
  /** Reddedilen çalma sayısı (debug/test). */
  dropped = 0;

  constructor(rules: Record<Id, LimitRule>) {
    this.rules = rules;
  }

  /** `now` anında `id` çalınabilir mi? Evetse ses kaydedilir. */
  tryPlay(id: Id, now: number): boolean {
    const r = this.rules[id];
    const last = this.last.get(id);
    if (last !== undefined && now - last < r.minIntervalMs) {
      this.dropped++;
      return false;
    }
    let ends = this.ends.get(id);
    if (!ends) {
      ends = [];
      this.ends.set(id, ends);
    }
    // Bitmiş sesleri yerinde temizle.
    let w = 0;
    for (let i = 0; i < ends.length; i++) if (ends[i]! > now) ends[w++] = ends[i]!;
    ends.length = w;
    if (ends.length >= r.maxVoices) {
      this.dropped++;
      return false;
    }
    ends.push(now + r.durationMs);
    this.last.set(id, now);
    return true;
  }

  /** `now` anında çalan ses sayısı. */
  active(id: Id, now: number): number {
    const ends = this.ends.get(id);
    if (!ends) return 0;
    let n = 0;
    for (const e of ends) if (e > now) n++;
    return n;
  }

  reset(): void {
    this.ends.clear();
    this.last.clear();
  }
}
