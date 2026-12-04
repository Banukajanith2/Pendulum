import { DebugOverlay } from './debug/overlay';
import { DebugPanel } from './debug/panel';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { Game } from './game/game';
import { installPendulumFog } from './render/fog';
import { PostFX } from './render/postfx';
import { createCorridor } from './scene/corridor';
import { GalleryScene } from './scene/gallery';
import { LookTestScene } from './scene/lookTest';
import { createMachineRoom } from './scene/machineRoom';
import type { GameScene } from './scene/types';
import { ViewerScene } from './scene/viewer';

installPendulumFog(); // before any material compiles

// URL params (dev and scripted screenshots):
//   ?scene=intro (default) | menu | intake | pumps | shafts   the game: title sequence,
//                 straight to the menu, or straight into a zone (zones 2 and 3 start with the
//                 earlier lamps lit)
//   ?scene=corridor|machines|look|gallery|viewer   a dev scene instead of the game
//   ?x=<n>        intake/corridor/machines: runner start x; look/gallery: camera start x
//   ?dist=<n>     look test: camera distance (close-ups)
//   ?layout=grid|sides|poses   viewer layout
const params = new URLSearchParams(location.search);
const initial = params.get('scene') ?? 'intro';
const xParam = params.get('x');
const startX = Number(xParam ?? 0) || 0;
const camDist = Number(params.get('dist') ?? 0) || undefined;
const layout = params.get('layout');

const renderer = createRenderer();
const input = new Input();
const post = new PostFX(renderer);
const ZONE_SCENES = ['intake', 'pumps', 'shafts'];
const zoneParam = ZONE_SCENES.indexOf(initial);
const game = new Game(input, post, initial === 'intake' ? 'play' : initial === 'menu' ? 'menu' : 'intro');
if (zoneParam > 0) game.startZone(zoneParam);
const yParam = params.get('y');
if (zoneParam >= 0 && xParam !== null) game.play?.teleport(startX, yParam !== null ? Number(yParam) : undefined);

// Dev scenes, built only when first used (dev builds or ?scene=...).
const devFactories: Record<string, () => GameScene> = {
  corridor: () => createCorridor(input, initial === 'corridor' && xParam !== null ? startX : undefined),
  machines: () => createMachineRoom(input, initial === 'machines' && xParam !== null ? startX : undefined),
  look: () => new LookTestScene(input, initial === 'look' ? startX : 0, camDist),
  gallery: () => new GalleryScene(input, initial === 'gallery' ? startX : 0),
  viewer: () => new ViewerScene(layout === 'sides' || layout === 'poses' ? layout : 'grid'),
};
const devScenes = new Map<string, GameScene>();
const devScene = (name: string): GameScene => {
  let s = devScenes.get(name);
  if (!s) {
    s = devFactories[name]!();
    devScenes.set(name, s);
    bindResize(renderer, [s.camera], () => {});
  }
  return s;
};
/** A dev scene shown instead of the game (null = the game). */
let dev: GameScene | null = devFactories[initial] ? devScene(initial) : null;
dev?.setActive?.(true);

const debug = new DebugOverlay(renderer);
const panel = import.meta.env.DEV ? new DebugPanel(game) : null;
debug.info = () => (dev ?? game.play ?? game.menuScene).debugInfo?.() ?? '';
debug.onToggle = (on) => {
  for (const s of [game.menuScene, game.play, ...devScenes.values()]) s?.setDebug?.(on);
  panel?.setVisible(on);
};

bindResize(renderer, [game.menuScene.camera], (w, h, pr) => post.setSize(w, h, pr));
// The level's camera is created per game: keep its aspect right every frame.
const fitCamera = (s: Pick<GameScene, 'camera'>): void => {
  const aspect = renderer.domElement.clientWidth / Math.max(1, renderer.domElement.clientHeight);
  if (Math.abs(s.camera.aspect - aspect) > 1e-4) {
    s.camera.aspect = aspect;
    s.camera.updateProjectionMatrix();
  }
};

// Dev tools (dev builds): G kit gallery, V character viewer, L look test, M machine room,
// C step-4 corridor. The same key returns to the game.
if (import.meta.env.DEV) {
  const keys: Record<string, string> = { KeyG: 'gallery', KeyV: 'viewer', KeyL: 'look', KeyM: 'machines', KeyC: 'corridor' };
  window.addEventListener('keydown', (e) => {
    const name = keys[e.code];
    if (!name || e.repeat || game.menus.isOpen) return;
    const target = devScene(name);
    dev?.setActive?.(false);
    dev = dev === target ? null : target;
    dev?.setActive?.(true);
  });
}

const loop = new GameLoop({
  update(dt) {
    input.tick();
    if (dev) dev.update(dt);
    else game.update(dt);
  },
  render(alpha, frameDt) {
    renderer.info.reset();
    if (dev) {
      fitCamera(dev);
      const t = dev.render(alpha);
      post.render(dev.scene, dev.camera, t, dev.fade?.() ?? 0);
    } else {
      const f = game.frame(alpha);
      fitCamera(f.scene);
      post.render(f.scene.scene, f.scene.camera, f.t, f.fade, f.hole);
    }
    debug.afterRender(frameDt);
  },
});

loop.start();

// Dev hook for scripted screenshots: `intake` is the level being played (null at the menu).
if (import.meta.env.DEV) {
  (window as unknown as { pendulum: unknown }).pendulum = {
    game,
    loop,
    get intake() {
      return game.play;
    },
    get menu() {
      return game.menuScene;
    },
    get corridor() {
      return devScene('corridor');
    },
    get machines() {
      return devScene('machines');
    },
  };
}
