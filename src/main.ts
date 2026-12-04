import { DebugOverlay } from './debug/overlay';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { installPendulumFog } from './render/fog';
import { PostFX } from './render/postfx';
import { createCorridor } from './scene/corridor';
import { createIntakeHall } from './scene/intakeHall';
import { GalleryScene } from './scene/gallery';
import { LookTestScene } from './scene/lookTest';
import { createMachineRoom } from './scene/machineRoom';
import type { GameScene } from './scene/types';
import { ViewerScene } from './scene/viewer';

installPendulumFog(); // before any material compiles

// Dev URL params (used by `npm run shot`):
//   ?scene=intake|corridor|machines|look|gallery|viewer   which scene starts (default: intake)
//   ?x=<n>        intake/corridor/machines: runner start x; look/gallery: camera start x
//   ?dist=<n>     look test: camera distance (close-ups)
//   ?layout=grid|sides|poses   viewer layout
const params = new URLSearchParams(location.search);
const initial = params.get('scene') ?? 'intake';
const xParam = params.get('x');
const startX = Number(xParam ?? 0) || 0;
const camDist = Number(params.get('dist') ?? 0) || undefined;
const layout = params.get('layout');

const renderer = createRenderer();
const input = new Input();
const scenes = {
  intake: createIntakeHall(input, initial === 'intake' && xParam !== null ? startX : undefined),
  corridor: createCorridor(input, initial === 'corridor' && xParam !== null ? startX : undefined),
  machines: createMachineRoom(input, initial === 'machines' && xParam !== null ? startX : undefined),
  look: new LookTestScene(input, initial === 'look' ? startX : 0, camDist),
  gallery: new GalleryScene(input, initial === 'gallery' ? startX : 0),
  viewer: new ViewerScene(layout === 'sides' || layout === 'poses' ? layout : 'grid'),
};
let active: GameScene = scenes[initial as keyof typeof scenes] ?? scenes.intake;
active.setActive?.(true);

const post = new PostFX(renderer);
const debug = new DebugOverlay(renderer);
debug.info = () => active.debugInfo?.() ?? '';
debug.onToggle = (on) => Object.values(scenes).forEach((s: GameScene) => s.setDebug?.(on));

bindResize(renderer, Object.values(scenes).map((s) => s.camera), (w, h, pr) => post.setSize(w, h, pr));

// Dev tools: G kit gallery, V character viewer, L look test, M machine room, C step-4
// corridor. Pressing the same key again returns to the game (the Intake Hall).
const toggles: Record<string, GameScene> = { KeyG: scenes.gallery, KeyV: scenes.viewer, KeyL: scenes.look, KeyM: scenes.machines, KeyC: scenes.corridor };
window.addEventListener('keydown', (e) => {
  const target = toggles[e.code];
  if (!target || e.repeat) return;
  active.setActive?.(false);
  active = active === target ? scenes.intake : target;
  active.setActive?.(true);
});

const loop = new GameLoop({
  update(dt) {
    input.tick();
    active.update(dt);
  },
  render(alpha, frameDt) {
    renderer.info.reset();
    const t = active.render(alpha);
    post.render(active.scene, active.camera, t, active.fade?.() ?? 0);
    debug.afterRender(frameDt);
  },
});

loop.start();

// Dev hook for scripted screenshots (scripts in the scratchpad drive the game with real
// key presses and read state). Only in dev builds.
if (import.meta.env.DEV) {
  (window as unknown as { pendulum: unknown }).pendulum = { intake: scenes.intake, corridor: scenes.corridor, machines: scenes.machines, loop };
}
