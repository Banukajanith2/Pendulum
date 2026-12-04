import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import { INTAKE_HALL, INTAKE_PRESS } from '../src/data/intakeHall';
import type { ControlAction, ControlInput } from '../src/runner/controller';
import { WaterRatchet, waterTarget } from '../src/world/water';
import { World } from '../src/world/world';

const DT = 1 / 60;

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
  hold(...a: ControlAction[]): void {
    this.heldSet = new Set(a);
  }
}

function setup(x: number, y?: number): { w: World; input: FakeInput } {
  const w = new World(INTAKE_HALL);
  w.teleport(x, y);
  return { w, input: new FakeInput() };
}

/** Steps until `until` holds (returns true) or the time runs out (false). */
function run(w: World, input: FakeInput, seconds: number, until?: () => boolean): boolean {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w.step(DT, input);
    input.pressedSet.clear();
    if (until?.()) return true;
  }
  return false;
}

// ------------------------------------------------------------------ water ratchet

test('the water target follows its keys and clamps at both ends', () => {
  const def = INTAKE_HALL.water!;
  assert.equal(waterTarget(def, -50), def.keys[0]![1]);
  assert.equal(waterTarget(def, 500), def.keys[def.keys.length - 1]![1]);
  assert.ok(Math.abs(waterTarget(def, 15) - 0.175) < 1e-9);
});

test('the water never falls: walking back keeps the level, it only climbs', () => {
  const r = new WaterRatchet(INTAKE_HALL.water!, 0);
  for (let i = 0; i < 600; i++) r.update(100, DT, 0.06);
  const high = r.level;
  assert.ok(high > 0.3, `rose to ${high}`);
  for (let i = 0; i < 600; i++) r.update(0, DT, 0.06);
  assert.equal(r.level, high);
  assert.ok(r.furthest === 100);
});

test('the water climbs steadily toward its target, not in a jump', () => {
  const r = new WaterRatchet(INTAKE_HALL.water!, 0);
  const start = r.level;
  r.update(120, DT, 0.06);
  assert.ok(Math.abs(r.level - start - 0.06 * DT) < 1e-12);
});

// ------------------------------------------------------------------ water and the runner

test('falling into a flooded channel drowns the runner', () => {
  const { w, input } = setup(10.6);
  input.hold('right');
  const died = run(w, input, 3, () => w.controller.mode === 'dead');
  assert.ok(died);
  assert.equal(w.controller.deathCause, 'drown');
});

test('the channel is a fair jump from a walk', () => {
  const { w, input } = setup(9.5);
  input.hold('right');
  run(w, input, 2, () => w.controller.x > 11.05); // the last step before the edge
  input.press('jump');
  run(w, input, 1.5);
  assert.notEqual(w.controller.mode, 'dead', w.controller.deathCause);
  assert.ok(w.controller.x > 12.3);
});

test('wading through the press trench is slower than walking', () => {
  const { w, input } = setup(82, 0);
  input.hold('right');
  let wadeVx = 0;
  run(w, input, 2.5, () => {
    const c = w.controller;
    if (c.x > 85.6 && c.x < 86.4) wadeVx = Math.max(wadeVx, Math.abs(c.vx));
    return c.x > 86.5;
  });
  assert.ok(wadeVx > 0 && wadeVx < TUNING.move.walkSpeed * 0.9, `wading speed ${wadeVx}`);
});

// ------------------------------------------------------------------ sluice gate

test('the sluice blocks the tunnel until its valve is turned', () => {
  const { w, input } = setup(26);
  input.hold('right');
  run(w, input, 2.5);
  assert.ok(w.controller.x < 29.8, `stopped at the gate (x=${w.controller.x.toFixed(2)})`);
  // Back up to the valve and use it.
  input.hold('left');
  run(w, input, 0.5);
  input.hold();
  input.press('interact');
  const done = run(w, input, 6, () => w.controller.mode === 'ground' && w.gates.isOpen('sluice') && w.gates.states[0]!.t >= 1);
  assert.ok(done, 'valve used and gate fully open');
  input.hold('right');
  run(w, input, 3);
  assert.ok(w.controller.x > 31, `walked through (x=${w.controller.x.toFixed(2)})`);
});

// ------------------------------------------------------------------ the press puzzle

test('wading under the press is always safe, in both directions', () => {
  const { w, input } = setup(81, 0);
  input.hold('right');
  run(w, input, 4, () => w.controller.x > 87.28); // against the trench wall, clear of the head
  input.press('jump'); // out of the trench
  run(w, input, 2, () => w.controller.x > 88.5);
  assert.notEqual(w.controller.mode, 'dead', w.controller.deathCause);
  assert.ok(w.controller.x > 88.5, 'climbed out at the dead end');
  input.hold('left');
  // Back down into the trench and under the head again.
  run(w, input, 2, () => w.controller.x < 85);
  assert.notEqual(w.controller.mode, 'dead', w.controller.deathCause);
});

test('the ledge cannot be reached from the floor', () => {
  const { w, input } = setup(82.5, 0);
  input.press('jump');
  let top = 0;
  run(w, input, 1.2, () => ((top = Math.max(top, w.controller.y)), false));
  assert.ok(top < 2.3, `jumped to ${top}`);
});

test('the press puzzle: board its head at the dead end, walk BACK, ride up to the ledge', () => {
  const { w, input } = setup(88.6);
  assert.ok(w.machines.states.find((s) => s.def.id === 'press')!.phase < 0.01, 'head is low at the dead end');
  input.hold('left');
  run(w, input, 2, () => w.controller.x < 87.65); // to the edge of the dead end
  input.press('jump');
  let rode = false;
  const reached = run(w, input, 5, () => {
    if (w.controller.riding === 'press') rode = true;
    return w.controller.x < 83 && w.controller.mode === 'ground';
  });
  assert.ok(rode, 'rode the press head');
  assert.ok(reached, `reached the ledge side (x=${w.controller.x.toFixed(2)})`);
  assert.ok(Math.abs(w.controller.y - 2.6) < 1e-6, `standing on the ledge (y=${w.controller.y})`);
  assert.notEqual(w.controller.mode, 'dead');
});

test('the press head is level with the ledge exactly when the runner can step onto it', () => {
  const sys = new World(INTAKE_HALL).machines;
  const hw = TUNING.body.halfWidth;
  sys.update(INTAKE_PRESS.x0 + hw); // feet just past the ledge edge
  const head = sys.movers.find((m) => m.machine === 'press')!;
  assert.ok(Math.abs(head.top - 2.6) < 1e-9, `head top ${head.top}`);
});

test('from the ledge, the ladder leads to the upper gantry and on to the lamp ledge', () => {
  const { w, input } = setup(79, 2.6);
  input.hold('up');
  run(w, input, 3, () => w.controller.mode === 'ground' && w.controller.y > 5.3);
  assert.ok(w.controller.y > 5.3);
  input.hold('right', 'run');
  // Off the gantry onto the stone pier, then jump the gap to the lamp ledge.
  run(w, input, 10, () => w.controller.x > 109.2);
  input.press('jump');
  run(w, input, 2, () => w.controller.mode === 'ground' && w.controller.x > 112); // (on: the lift)
  assert.notEqual(w.controller.mode, 'dead', w.controller.deathCause);
  assert.ok(w.controller.x > 112 && Math.abs(w.controller.y - 3.6) < 1e-6, `on the lamp ledge (${w.controller.x}, ${w.controller.y})`);
});

test('the broken gantry needs a run: a walking jump falls short, a running one clears it', () => {
  for (const running of [false, true]) {
    const { w, input } = setup(44, 2.4);
    input.hold('right', ...(running ? (['run'] as const) : []));
    run(w, input, 3, () => w.controller.x > 48.75); // the last step before the edge (49)
    input.press('jump');
    run(w, input, 1.6, () => w.controller.mode === 'dead');
    const made = w.controller.mode !== 'dead' && w.controller.x > 50.8 && Math.abs(w.controller.y - 2.4) < 1e-6;
    assert.equal(made, running, running ? 'a running jump clears the gap' : 'a walking jump must not');
  }
});
