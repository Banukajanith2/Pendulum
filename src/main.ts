import { DebugOverlay } from './debug/overlay';
import { DebugPanel } from './debug/panel';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { Game } from './game/game';
import { installPendulumFog } from './render/fog';
import { PostFX } from './render/postfx';
import type { GameScene } from './scene/types';

installPendulumFog(); // before any material compiles

// URL params (dev and scripted screenshots):
//   ?scene=intro (default) | menu | intake | pumps | shafts   the game: title sequence,
//                 straight to the menu, or straight into a zone (zones 2 and 3 start with the
//                 earlier lamps lit)
//   ?x=<n>&y=<n>  zones: runner start position
const params = new URLSearchParams(location.search);
const initial = params.get('scene') ?? 'intro';
const xParam = params.get('x');
const startX = Number(xParam ?? 0) || 0;

const renderer = createRenderer();
const input = new Input();
const post = new PostFX(renderer);
const ZONE_SCENES = ['intake', 'pumps', 'shafts'];
const zoneParam = ZONE_SCENES.indexOf(initial);
const game = new Game(input, post, initial === 'intake' ? 'play' : initial === 'menu' ? 'menu' : 'intro');
if (zoneParam > 0) game.startZone(zoneParam);
const yParam = params.get('y');
if (zoneParam >= 0 && xParam !== null) game.play?.teleport(startX, yParam !== null ? Number(yParam) : undefined);

const debug = new DebugOverlay(renderer);
const panel = import.meta.env.DEV ? new DebugPanel(game) : null;
debug.info = () => (game.play ?? game.menuScene).debugInfo?.() ?? '';
debug.onToggle = (on) => {
  for (const s of [game.menuScene, game.play]) s?.setDebug?.(on);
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

const loop = new GameLoop({
  update(dt) {
    input.tick();
    game.update(dt);
  },
  render(alpha, frameDt) {
    renderer.info.reset();
    const f = game.frame(alpha);
    fitCamera(f.scene);
    post.render(f.scene.scene, f.scene.camera, f.t, f.fade, f.hole);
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
  };
}
