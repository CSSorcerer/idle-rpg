import { bus } from './core/events';
import { GameLoop } from './core/GameLoop';
import { Renderer } from './render/Renderer';
import { isQualityLevel, type QualityLevel } from './render/QualitySettings';
import { createTestScene } from './render/TestScene';
import { StatsPanel } from './debug/StatsPanel';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;

// Geçici: ?q=low|medium|high. Otomatik seçim (TD-10) sonraki görevde.
const qParam = new URLSearchParams(location.search).get('q');
const initialQuality: QualityLevel = isQualityLevel(qParam) ? qParam : 'medium';

const renderer = new Renderer(canvas, initialQuality);
const test = createTestScene();
renderer.setCamera(test.camera);
renderer.addShadowLight(test.sun);

const setQuality = (level: QualityLevel): void => {
  renderer.setQuality(level);
  bus.emit('quality:changed', { level });
};

let loop: GameLoop | null = null;
const stats = new StatsPanel(ui, renderer.three, setQuality, () =>
  `q   ${renderer.level} pr ${renderer.three.getPixelRatio()}\ntick ${loop?.tickCount ?? 0}`,
);

loop = new GameLoop({
  onTick: () => bus.emit('sim:tick', { tick: loop?.tickCount ?? 0 }),
  onOverflow: (droppedMs) => bus.emit('loop:overflow', { droppedMs }),
  onRender: (_alpha, frameMs) => {
    test.update(frameMs);
    renderer.render(test.scene, test.camera);
    stats.update(frameMs);
  },
});
loop.bindVisibility();
loop.start();

if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __game: unknown }).__game = { renderer, loop, setQuality, test };
}
