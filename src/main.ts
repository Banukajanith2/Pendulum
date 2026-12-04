import { DebugOverlay } from './debug/overlay';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { installPendulumFog } from './render/fog';
import { PostFX } from './render/postfx';
import { GalleryScene } from './scene/gallery';
import { LookTestScene } from './scene/lookTest';
import type { GameScene } from './scene/types';
import { ViewerScene } from './scene/viewer';

installPendulumFog(); // before any material compiles

// Dev URL params: ?scene=gallery|look, ?x=<camera start x>, ?dist=<camera distance> (look
// test close-ups). Used by `npm run shot`.
const params = new URLSearchParams(location.search);
const startX = Number(params.get('x') ?? 0) || 0;
const camDist = Number(params.get('dist') ?? 0) || undefined;

const renderer = createRenderer();
const input = new Input();
const scenes = {
  look: new LookTestScene(input, params.get('scene') === 'gallery' ? 0 : startX, camDist),
  gallery: new GalleryScene(input, params.get('scene') === 'gallery' ? startX : 0),
  viewer: new ViewerScene(params.get('layout') === 'sides' ? 'sides' : 'grid'),
};
const initial = params.get('scene');
let active: GameScene = initial === 'gallery' ? scenes.gallery : initial === 'viewer' ? scenes.viewer : scenes.look;
active.setActive?.(true);

const post = new PostFX(renderer);
const debug = new DebugOverlay(renderer);

bindResize(renderer, [scenes.look.camera, scenes.gallery.camera, scenes.viewer.camera], (w, h, pr) =>
  post.setSize(w, h, pr),
);

// Dev tools: G toggles the kit gallery, V the character viewer. Pressing again returns
// to the look test.
const toggles: Record<string, GameScene> = { KeyG: scenes.gallery, KeyV: scenes.viewer };
window.addEventListener('keydown', (e) => {
  const target = toggles[e.code];
  if (!target || e.repeat) return;
  active.setActive?.(false);
  active = active === target ? scenes.look : target;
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
    post.render(active.scene, active.camera, t);
    debug.afterRender(frameDt);
  },
});

loop.start();
