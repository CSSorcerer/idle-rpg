import type { WebGLRenderer } from 'three';
import { QUALITY_LEVELS, type QualityLevel } from '../render/QualitySettings';

const WINDOW = 120; // son ~2 sn (60 FPS'de)
const REFRESH_MS = 500;

/** Köşede küçük hata ayıklama paneli: FPS (ort + min), frame ms, draw call, üçgen. */
export class StatsPanel {
  readonly el: HTMLDivElement;
  private readonly text: HTMLPreElement;
  private readonly samples = new Float32Array(WINDOW);
  private count = 0;
  private head = 0;
  private sinceRefresh = 0;

  constructor(
    parent: HTMLElement,
    private readonly renderer: WebGLRenderer,
    onQuality?: (level: QualityLevel) => void,
    private readonly extra?: () => string,
  ) {
    this.el = document.createElement('div');
    this.el.id = 'stats';
    Object.assign(this.el.style, {
      position: 'absolute',
      // Görev 22: savaş alanının sol orta bölgesi — alt sayfaları, eşya detayını ve ipucu kartını örtmez.
      top: 'calc(env(safe-area-inset-top) + 250px)',
      left: 'calc(env(safe-area-inset-left) + 4px)',
      background: 'rgba(0,0,0,0.6)',
      color: '#9f9',
      font: '11px/1.3 ui-monospace, monospace',
      padding: '4px 6px',
      borderRadius: '4px',
      pointerEvents: 'auto',
      minWidth: '120px',
    } satisfies Partial<CSSStyleDeclaration>);
    this.text = document.createElement('pre');
    this.text.style.margin = '0';
    this.el.appendChild(this.text);

    if (onQuality) {
      const row = document.createElement('div');
      row.style.marginTop = '3px';
      for (const q of QUALITY_LEVELS) {
        const b = document.createElement('button');
        b.textContent = q;
        b.dataset.quality = q;
        Object.assign(b.style, { font: 'inherit', marginRight: '3px', padding: '1px 4px' });
        b.addEventListener('click', () => onQuality(q));
        row.appendChild(b);
      }
      this.el.appendChild(row);
    }
    // UI katmanının altına (Görev 22): açılan sayfalar/kartlar paneli örter, panel onları örtmez.
    parent.prepend(this.el);
  }

  /** Her render karesinden sonra çağrılır (renderer.info güncel iken). */
  update(frameMs: number): void {
    if (frameMs > 0) {
      this.samples[this.head] = frameMs;
      this.head = (this.head + 1) % WINDOW;
      if (this.count < WINDOW) this.count++;
    }
    this.sinceRefresh += frameMs;
    if (this.sinceRefresh < REFRESH_MS) return;
    this.sinceRefresh = 0;

    let sum = 0;
    let worst = 0;
    for (let i = 0; i < this.count; i++) {
      const v = this.samples[i] ?? 0;
      sum += v;
      if (v > worst) worst = v;
    }
    const avgMs = this.count ? sum / this.count : 0;
    const info = this.renderer.info.render;
    const lines = [
      `FPS ${fmt(avgMs ? 1000 / avgMs : 0)} min ${fmt(worst ? 1000 / worst : 0)}`,
      `ms  ${avgMs.toFixed(1)}`,
      `dc  ${info.calls}`,
      `tri ${info.triangles}`,
    ];
    const ex = this.extra?.();
    if (ex) lines.push(ex);
    this.text.textContent = lines.join('\n');
  }

  dispose(): void {
    this.el.remove();
  }
}

function fmt(n: number): string {
  return n.toFixed(0).padStart(3, ' ');
}
