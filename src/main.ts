import { PerspectiveCamera } from 'three';
import { bus } from './core/events';
import { GameLoop } from './core/GameLoop';
import { Renderer } from './render/Renderer';
import { isQualityLevel, type QualityLevel } from './render/QualitySettings';
import { CameraRig } from './render/CameraRig';
import { Arena } from './world/Arena';
import { createArenaDemo } from './world/arenaDemo';
import { ARENA_GRAVEYARD, CAMERA_RIG_DEFAULT } from './data/arenas';
import { StatsPanel } from './debug/StatsPanel';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const params = new URLSearchParams(location.search);

// Geçici: ?q=low|medium|high. Otomatik seçim (TD-10) sonraki görevde.
const qParam = params.get('q');
const initialQuality: QualityLevel = isQualityLevel(qParam) ? qParam : 'medium';

const renderer = new Renderer(canvas, initialQuality);
const arena = new Arena(ARENA_GRAVEYARD, renderer.three);
renderer.addShadowLight(arena.sun);

const camera = new PerspectiveCamera(CAMERA_RIG_DEFAULT.fov, 1, 0.1, 80);
const rig = new CameraRig(camera, CAMERA_RIG_DEFAULT, bus);
// Debug: ?spin=<rad> kamerayı kahraman etrafında sabit açıyla döndürür.
const spin = Number(params.get('spin'));
if (Number.isFinite(spin)) rig.yaw = spin;
renderer.setCamera(camera);

const demo = createArenaDemo(ARENA_GRAVEYARD, bus, params);
arena.scene.add(demo.hero, ...demo.enemies);
rig.follow(demo.hero);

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
    const dt = Math.min(frameMs, 100) * 0.001;
    demo.update(dt);
    rig.update(dt);
    arena.setFocus(rig.focus);
    renderer.render(arena.scene, camera);
    stats.update(frameMs);
  },
});
loop.bindVisibility();
loop.start();

if (import.meta.env.DEV || params.has('debug')) {
  (window as unknown as { __game: unknown }).__game = { renderer, loop, setQuality, arena, rig, demo, bus };
}
