import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import type { LevelData } from '../src/data/level';
import { RunnerController, type ControlAction, type ControlInput } from '../src/runner/controller';

const DT = 1 / 60;

/** Scriptable input: set which actions are held; presses register for one tick. */
class FakeInput implements ControlInput {
  heldSet = new Set<ControlAction>();
  pressedSet = new Set<ControlAction>();
  held(a: ControlAction): boolean {
    return this.heldSet.has(a);
  }
  pressed(a: ControlAction): boolean {
    return this.pressedSet.has(a);
  }
  press(a: ControlAction): void {
    this.heldSet.add(a);
    this.pressedSet.add(a);
  }
  release(a: ControlAction): void {
    this.heldSet.delete(a);
  }
  endTick(): void {
    this.pressedSet.clear();
  }
}

/** Long floor from -50 to 0, then a drop to a lower floor at -5 from 0 to 50. */
const LEVEL: LevelData = {
  spawn: { x: -10, y: 0 },
  solids: [
    { x0: -50, x1: 0, bottom: -1, top: 0 },
    { x0: 0, x1: 50, bottom: -6, top: -5 },
  ],
  ladders: [],
  interactables: [],
  checkpoints: [],
};

function run(c: RunnerController, input: FakeInput, seconds: number, each?: (t: number) => void): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    each?.(i * DT);
    c.update(DT, input);
    input.endTick();
  }
}

test('a held jump reaches the tuned apex height', () => {
  const c = new RunnerController(LEVEL);
  const input = new FakeInput();
  run(c, input, 0.2); // settle on the floor
  input.press('jump');
  let apex = 0;
  run(c, input, 1, () => (apex = Math.max(apex, c.y)));
  const h = TUNING.jump.height;
  assert.ok(Math.abs(apex - h) < 0.06 * h, `apex ${apex.toFixed(3)} vs tuned ${h}`);
});

test('releasing jump early gives a clearly lower hop', () => {
  const c = new RunnerController(LEVEL);
  const input = new FakeInput();
  run(c, input, 0.2);
  input.press('jump');
  let apex = 0;
  run(c, input, 0.06, () => (apex = Math.max(apex, c.y)));
  input.release('jump');
  run(c, input, 1, () => (apex = Math.max(apex, c.y)));
  assert.ok(apex < TUNING.jump.height * 0.6, `short hop apex ${apex.toFixed(3)}`);
});

test('falling is faster than rising (no floaty arcs)', () => {
  const c = new RunnerController(LEVEL);
  const input = new FakeInput();
  run(c, input, 0.2);
  input.press('jump');
  let up = 0;
  let down = 0;
  run(c, input, 1.2, () => {
    if (c.mode !== 'air') return;
    if (c.vy > 0) up += DT;
    else down += DT;
  });
  assert.ok(down < up, `fall time ${down.toFixed(3)} should be shorter than rise ${up.toFixed(3)}`);
});

test('coyote time: a jump just after walking off the edge still works', () => {
  // Start at the edge moving right and step until the feet are no longer supported.
  const c2 = new RunnerController(LEVEL);
  c2.x = -0.3;
  c2.vx = TUNING.move.walkSpeed;
  const in2 = new FakeInput();
  in2.heldSet.add('right');
  let steps = 0;
  while (c2.mode === 'ground' && steps++ < 120) {
    c2.update(DT, in2);
    in2.endTick();
  }
  assert.equal(c2.mode, 'air');
  run(c2, in2, TUNING.jump.coyoteTime * 0.5);
  in2.press('jump');
  c2.update(DT, in2);
  in2.endTick();
  assert.ok(c2.vy > TUNING.jump.height, `expected a jump, vy=${c2.vy.toFixed(2)}`);
});

test('no jump after coyote time has run out', () => {
  const c = new RunnerController(LEVEL);
  c.x = -0.3;
  c.vx = TUNING.move.walkSpeed;
  const input = new FakeInput();
  input.heldSet.add('right');
  let steps = 0;
  while (c.mode === 'ground' && steps++ < 120) {
    c.update(DT, input);
    input.endTick();
  }
  run(c, input, TUNING.jump.coyoteTime + 0.05);
  input.press('jump');
  c.update(DT, input);
  input.endTick();
  assert.ok(c.vy < 0, `should still be falling, vy=${c.vy.toFixed(2)}`);
});

test('jump buffering: a press just before landing fires on landing', () => {
  const c = new RunnerController(LEVEL);
  c.x = 10;
  c.y = -4; // falls 1 unit onto the lower floor (top -5)
  c.mode = 'air';
  const input = new FakeInput();
  // Fall until about 0.06 s before touching down, then press jump once.
  let pressed = false;
  for (let i = 0; i < 120 && c.mode !== 'ground'; i++) {
    const timeToGround = (c.y - -5) / Math.max(1e-3, -c.vy);
    if (!pressed && c.vy < 0 && timeToGround < 0.06) {
      input.press('jump');
      pressed = true;
    }
    c.update(DT, input);
    input.endTick();
  }
  assert.ok(pressed, 'test never pressed jump');
  run(c, input, 0.05);
  assert.ok(c.y > -5 + 0.05, `buffered jump should have fired (y=${c.y.toFixed(3)})`);
});

test('dying respawns at the furthest checkpoint passed', () => {
  const level: LevelData = {
    spawn: { x: 0, y: 0 },
    solids: [{ x0: -10, x1: 30, bottom: -1, top: 0 }],
    ladders: [],
    interactables: [],
    checkpoints: [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 20, y: 0 },
    ],
  };
  const c = new RunnerController(level);
  const input = new FakeInput();
  input.heldSet.add('right');
  run(c, input, 3.2); // walks past x = 5 but not 20
  input.heldSet.clear();
  assert.ok(c.x > 5 && c.x < 20);
  c.die();
  run(c, input, TUNING.death.collapseTime + 0.1);
  assert.equal(c.mode, 'ground');
  assert.equal(c.x, 5);
});

test('walking into a wall stops, and the runner never tunnels through a thin floor', () => {
  const level: LevelData = {
    spawn: { x: 0, y: 5 },
    solids: [
      { x0: -10, x1: 10, bottom: -0.05, top: 0 },
      { x0: 2, x1: 3, bottom: 0, top: 3 },
    ],
    ladders: [],
    interactables: [],
    checkpoints: [],
  };
  const c = new RunnerController(level);
  const input = new FakeInput();
  run(c, input, 2);
  assert.ok(Math.abs(c.y) < 1e-6 && c.mode === 'ground', `landed on the 0.05-thick floor (y=${c.y})`);
  input.heldSet.add('right');
  input.heldSet.add('run');
  run(c, input, 2);
  assert.ok(c.x <= 2 - TUNING.body.halfWidth + 1e-6, `stopped at the wall (x=${c.x.toFixed(3)})`);
});
