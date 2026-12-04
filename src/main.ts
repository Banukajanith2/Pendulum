import { DebugOverlay } from './debug/overlay';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { bindResize, createRenderer } from './core/renderer';
import { ScaffoldScene } from './scene/scaffoldScene';

const renderer = createRenderer();
const input = new Input();
const world = new ScaffoldScene(input);
const debug = new DebugOverlay(renderer);

bindResize(renderer, world.camera);

const loop = new GameLoop({
  update(dt) {
    input.tick();
    world.update(dt);
  },
  render(alpha, frameDt) {
    world.render(alpha);
    renderer.render(world.scene, world.camera);
    debug.afterRender(frameDt);
  },
});

loop.start();
