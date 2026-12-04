import { DebugOverlay } from './debug/overlay';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { installPendulumFog } from './render/fog';
import { PostFX } from './render/postfx';
import { LookTestScene } from './scene/lookTest';

installPendulumFog(); // before any material compiles

const renderer = createRenderer();
const input = new Input();
const world = new LookTestScene(input);
const post = new PostFX(renderer);
const debug = new DebugOverlay(renderer);

bindResize(renderer, world.camera, (w, h, pr) => post.setSize(w, h, pr));

const loop = new GameLoop({
  update(dt) {
    input.tick();
    world.update(dt);
  },
  render(alpha, frameDt) {
    renderer.info.reset();
    const t = world.render(alpha);
    post.render(world.scene, world.camera, t);
    debug.afterRender(frameDt);
  },
});

loop.start();
