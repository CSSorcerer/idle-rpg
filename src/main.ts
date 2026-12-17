import { PerspectiveCamera } from 'three';
import { bus, type GameEvents } from './core/events';
import { GameLoop } from './core/GameLoop';
import { Renderer } from './render/Renderer';
import { isQualityLevel, type QualityLevel } from './render/QualitySettings';
import { CameraRig } from './render/CameraRig';
import { Arena } from './world/Arena';
import { CombatView } from './world/CombatView';
import { Combat } from './sim/Combat';
import { ARENA_GRAVEYARD, CAMERA_RIG_DEFAULT } from './data/arenas';
import { StatsPanel } from './debug/StatsPanel';
import { connectUi, createCommands, createUiState } from './ui/state';
import { mountUi } from './ui/App';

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

// Savaş: sim (sabit adım) → bus → CombatView (render yalnızca okur, TD-02).
// Debug: ?seed=<n> sim seed'i, ?stage=<n> başlangıç aşaması, ?anim=<Klip>&at=<sn> kareyi dondurur (ilk dalgada sim durur).
const numParam = (k: string, d: number): number => {
  const v = Number(params.get(k));
  return params.has(k) && Number.isFinite(v) ? v : d;
};
const combat = new Combat({ seed: numParam('seed', 1), startStage: numParam('stage', 1), emit: (type, payload) => bus.emit(type, payload as GameEvents[typeof type]) });
const animParam = params.get('anim');
const view = new CombatView(ARENA_GRAVEYARD, bus, {
  freeze: animParam ? { clip: animParam, at: numParam('at', 0) } : null,
});
arena.scene.add(view.root);
rig.follow(view.hero);

const setQuality = (level: QualityLevel): void => {
  renderer.setQuality(level);
  bus.emit('quality:changed', { level });
};

// UI (Görev 7, TD-04): bus → sinyaller; komutlar tek arayüzden sim'e.
const uiState = createUiState(initialQuality);
connectUi(bus, uiState, combat);
const commands = createCommands(combat, setQuality, () => {
  uiState.autoEquip.value = combat.inventory.autoEquip;
});
mountUi(ui, uiState, combat, commands);

let loop: GameLoop | null = null;
const debug = import.meta.env.DEV || params.has('debug');
const stats = new StatsPanel(ui, renderer.three, setQuality, () =>
  `q   ${renderer.level} pr ${renderer.three.getPixelRatio()}\ntick ${loop?.tickCount ?? 0}\nst  ${combat.stage}-${combat.wave}${combat.isBossStage ? ' B' : ''} e${combat.aliveEnemies}\ncp  ${combat.heroPower} g${combat.inventory.gold} i${combat.inventory.count}`,
);

loop = new GameLoop({
  onTick: () => {
    if (view.frozen && combat.wave > 0) return;
    combat.step();
    bus.emit('sim:tick', { tick: loop?.tickCount ?? 0 });
  },
  onOverflow: (droppedMs) => bus.emit('loop:overflow', { droppedMs }),
  onRender: (_alpha, frameMs) => {
    const dt = Math.min(frameMs, 100) * 0.001;
    view.update(dt);
    rig.update(dt);
    arena.setFocus(rig.focus);
    renderer.render(arena.scene, camera);
    stats.update(frameMs);
  },
});
loop.bindVisibility();
loop.start();

if (!debug) stats.el.style.display = 'none';
if (debug) {
  (window as unknown as { __game: unknown }).__game = { renderer, loop, setQuality, arena, rig, combat, view, bus, ui: uiState, commands };
}
