import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import type { LevelData } from '../src/data/level';
import type { Ease, MachineBase } from '../src/data/machine';
import { LIFT, MACHINE_ROOM, PRESS } from '../src/data/machineRoom';
import { liftPose, machineBodies, pressPose } from '../src/machines/bodies';
import { hoistPath, linksAlong, loopPath, pathLength, type Link } from '../src/machines/chain';
import { ease, phaseAt, progressAt, xForPhase } from '../src/machines/phase';
import { MachineSystem } from '../src/machines/system';
import { RunnerController, type ControlAction, type ControlInput } from '../src/runner/controller';

const DT = 1 / 60;
const CRUSH = TUNING.body.height + TUNING.machines.crushMargin;
const CURVES: Ease[] = ['linear', 'smooth', 'smoother', 'in', 'out', PRESS.ease];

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
  endTick(): void {
    this.pressedSet.clear();
  }
}

// ------------------------------------------------------------------ phase function

test('every curve maps 0 → 0 and 1 → 1 and never decreases', () => {
  for (const c of CURVES) {
    assert.ok(Math.abs(ease(c, 0)) < 1e-12, `${JSON.stringify(c)} at 0`);
    assert.ok(Math.abs(ease(c, 1) - 1) < 1e-12, `${JSON.stringify(c)} at 1`);
    let prev = -Infinity;
    for (let i = 0; i <= 1000; i++) {
      const v = ease(c, i / 1000);
      assert.ok(v >= prev - 1e-12, `${JSON.stringify(c)} decreases at ${i / 1000}`);
      assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `${JSON.stringify(c)} leaves [0,1] at ${i / 1000}`);
      prev = v;
    }
  }
});

test('an authored curve passes through its keyframes', () => {
  for (const [u, v] of PRESS.ease as readonly (readonly [number, number])[]) {
    assert.ok(Math.abs(ease(PRESS.ease, u) - v) < 1e-9, `key ${u} → ${ease(PRESS.ease, u)} vs ${v}`);
  }
});

test('phase clamps outside the scrub range', () => {
  const m: MachineBase = { id: 't', xa: 2, xb: 6, ease: 'smooth' };
  assert.equal(phaseAt(m, -100), 0);
  assert.equal(phaseAt(m, 2), 0);
  assert.equal(phaseAt(m, 6), 1);
  assert.equal(phaseAt(m, 100), 1);
  assert.equal(progressAt(m, 4), 0.5);
  assert.equal(phaseAt(m, 4), 0.5); // smoothstep is symmetric
});

test('a reversed range (xb < xa) is driven walking left', () => {
  const m: MachineBase = { id: 't', xa: 6, xb: 2, ease: 'linear' };
  assert.equal(phaseAt(m, 6), 0);
  assert.equal(phaseAt(m, 5), 0.25);
  assert.equal(phaseAt(m, 2), 1);
  assert.equal(phaseAt(m, 0), 1);
});

test('xForPhase inverts the phase function', () => {
  for (const def of [LIFT, PRESS] as MachineBase[]) {
    for (const p of [0, 0.1, 0.33, 0.5, 0.78, 0.9, 1]) {
      const x = xForPhase(def, p);
      assert.ok(Math.abs(phaseAt(def, x) - p) < 1e-6, `${def.id} p=${p} → x=${x} → ${phaseAt(def, x)}`);
    }
  }
});

test('poses are linear in phase and the bodies keep their count and order', () => {
  assert.equal(pressPose(PRESS, 0).headBottom, PRESS.raised);
  assert.equal(pressPose(PRESS, 1).headBottom, PRESS.lowered);
  assert.equal(liftPose(LIFT, 0).deckTop, LIFT.low);
  assert.equal(liftPose(LIFT, 1).deckTop, LIFT.high);
  // The counterweight falls exactly as far as the deck rises (the chain keeps its length).
  const l0 = liftPose(LIFT, 0);
  const l1 = liftPose(LIFT, 0.6);
  assert.ok(Math.abs(l1.deckTop - l0.deckTop - (l0.counterTop - l1.counterTop)) < 1e-12);
  for (const p of [0, 0.3, 1]) {
    assert.equal(machineBodies(PRESS, p, CRUSH).solids.length, 1);
    assert.equal(machineBodies(LIFT, p, CRUSH).solids.length, 1);
  }
});

test('hazards come from the phase: only a gap too low to stand in is lethal', () => {
  // Raised press: room to stand under it.
  assert.equal(machineBodies(PRESS, 0, CRUSH).hazards.length, 0);
  // Fully lowered: no gap at all, the head itself is the obstacle.
  assert.equal(machineBodies(PRESS, 1, CRUSH).hazards.length, 0);
  // Part way down, below standing height: lethal zone under the head.
  const p = (PRESS.raised - 1.0) / (PRESS.raised - PRESS.lowered);
  const h = machineBodies(PRESS, p, CRUSH).hazards;
  assert.equal(h.length, 1);
  assert.ok(Math.abs(h[0]!.top - 1.0) < 1e-9 && h[0]!.bottom === PRESS.floorY);
  // The lift's deck at rest has no gap; raised high, room under it.
  assert.equal(machineBodies(LIFT, 0, CRUSH).hazards.length, 0);
  assert.equal(machineBodies(LIFT, 1, CRUSH).hazards.length, 0);
  assert.equal(machineBodies(LIFT, 0.2, CRUSH).hazards.length, 1);
});

test('machines are deterministic and fully reversible: any path, same x, same state', () => {
  const sys = new MachineSystem(MACHINE_ROOM.machines!, CRUSH, 0);
  const snapshot = (): string => JSON.stringify(sys.states.map((s) => [s.phase, s.bodies]));
  sys.update(13.37);
  const direct = snapshot();
  // Wander forward and back in odd steps, overshoot both ranges, come back.
  for (const x of [0, 4, 7.1, 9, 25, 17.2, 3, 18.9, 13.37]) sys.update(x);
  assert.equal(snapshot(), direct);
});

// ------------------------------------------------------------------ chain cue

test('chain links sit on their path and loop seamlessly', () => {
  const loop = loopPath({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
  const total = pathLength(loop, true);
  assert.ok(Math.abs(total - (8 + 2 * Math.PI * 0.2)) < 0.02, `loop length ${total}`);
  const a: Link[] = [];
  const b: Link[] = [];
  const n = linksAlong(loop, true, 0.15, 0.37, a);
  const m = linksAlong(loop, true, 0.15, 0.37 + total, b);
  assert.equal(n, m);
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(a[i]!.x - b[i]!.x) < 1e-9 && Math.abs(a[i]!.y - b[i]!.y) < 1e-9, 'offset by a loop = same links');
    // Every link is on the loop: within radius of the a–b segment.
    const l = a[i]!;
    const cx = Math.min(4, Math.max(0, l.x));
    assert.ok(Math.abs(Math.hypot(l.x - cx, l.y) - 0.2) < 0.01, `link off the loop at ${l.x},${l.y}`);
  }
});

test('the drive chain top run moves the way the runner walks', () => {
  const loop = loopPath({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
  const before: Link[] = [];
  const after: Link[] = [];
  linksAlong(loop, true, 0.15, 0, before);
  linksAlong(loop, true, 0.15, 0.05, after);
  const top = before.findIndex((l) => l.y > 0.19 && l.x > 1 && l.x < 3);
  assert.ok(top >= 0);
  assert.ok(after[top]!.x > before[top]!.x, 'top run moves toward b');
  assert.ok(Math.abs(before[top]!.angle) < 1e-9, 'top run links point along +x');
});

test('the hoist chain spans deck to counterweight over the wheel', () => {
  const pose = liftPose(LIFT, 0.5);
  const path = hoistPath(pose.deckTop, LIFT.wheel, pose.counterTop);
  const links: Link[] = [];
  const n = linksAlong(path, false, 0.15, 0, links);
  const len = pathLength(path, false);
  assert.equal(n, Math.floor(len / 0.15) + 1);
  assert.ok(Math.abs(links[0]!.x - (LIFT.wheel.x + LIFT.wheel.radius)) < 1e-9);
  assert.ok(Math.max(...links.slice(0, n).map((l) => l.y)) <= LIFT.wheel.y + LIFT.wheel.radius + 1e-9);
});

// ------------------------------------------------------------------ runner + machines

function world(x: number): { c: RunnerController; sys: MachineSystem; input: FakeInput } {
  const c = new RunnerController(MACHINE_ROOM);
  const sys = new MachineSystem(MACHINE_ROOM.machines!, CRUSH, x);
  c.x = c.prevX = x;
  c.applyMachines(sys.movers, sys.hazards);
  return { c, sys, input: new FakeInput() };
}

/** Steps the world; stops early at a death when `untilDead` (before the respawn). */
function run(w: ReturnType<typeof world>, seconds: number, each?: () => void, untilDead = false): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w.sys.step(w.c, DT, w.input);
    w.input.endTick();
    each?.();
    if (untilDead && w.c.mode === 'dead') return;
  }
}

const deckTop = (sys: MachineSystem): number => sys.states.find((s) => s.def.id === 'lift')!.bodies.solids[0]!.top;

for (const speed of ['walk', 'run'] as const) {
  test(`the lift carries the runner up and back down (${speed}), never losing the deck`, () => {
    const w = world(4.5);
    if (speed === 'run') w.input.heldSet.add('run');
    w.input.heldSet.add('right');
    let worst = 0;
    const check = (): void => {
      if (w.c.x > LIFT.x0 + 0.25 && w.c.x < LIFT.x1 - 0.25) {
        assert.equal(w.c.mode, 'ground', `left the deck at x=${w.c.x.toFixed(2)}`);
        worst = Math.max(worst, Math.abs(w.c.y - deckTop(w.sys)));
      }
    };
    run(w, 3, check);
    assert.ok(w.c.x > LIFT.x1, `walked onto the gantry (x=${w.c.x.toFixed(2)})`);
    assert.ok(Math.abs(w.c.y - LIFT.high) < 1e-6, `at gantry height (y=${w.c.y})`);
    w.input.heldSet.delete('right');
    w.input.heldSet.add('left');
    run(w, 3.2, check);
    assert.ok(w.c.x < LIFT.x0, 'walked back off the left of the deck');
    assert.ok(Math.abs(w.c.y - LIFT.low) < 1e-6, `back on the floor (y=${w.c.y})`);
    assert.ok(worst < 1e-6, `feet drifted ${worst} off the deck`);
    assert.notEqual(w.c.mode, 'dead');
  });
}

test('standing still on the lift: nothing drifts', () => {
  const w = world(xForPhase(LIFT, 0.5));
  w.c.y = deckTop(w.sys);
  run(w, 0.2);
  const y = w.c.y;
  run(w, 5);
  assert.equal(w.c.y, y);
  assert.equal(w.c.mode, 'ground');
  assert.ok(Math.abs(y - (LIFT.low + LIFT.high) / 2) < 1e-6);
});

test('walking under the press brings it down: crush', () => {
  const w = world(14);
  w.input.heldSet.add('right');
  run(w, 3, undefined, true);
  assert.equal(w.c.mode, 'dead');
  assert.equal(w.c.deathCause, 'crush');
  assert.ok(w.c.x > PRESS.x0 - 0.2 && w.c.x < PRESS.x1, `died under the head (x=${w.c.x.toFixed(2)})`);
});

test('stepping back from under the press raises it again (no death)', () => {
  const w = world(14);
  w.input.heldSet.add('right');
  // Walk until the head is just above the hood, then back off.
  run(w, 3, () => {
    if (w.c.x > PRESS.x0 - 0.1) w.input.heldSet.delete('right'), w.input.heldSet.add('left');
  });
  assert.notEqual(w.c.mode, 'dead');
  assert.ok(w.c.x < PRESS.x0);
});

test('under a raised deck, walking back lowers it onto the runner: crush', () => {
  const w = world(9.2); // lower floor right of the lift: deck is up
  assert.ok(deckTop(w.sys) > 3.9);
  w.input.heldSet.add('left');
  run(w, 3, undefined, true);
  assert.equal(w.c.mode, 'dead');
  assert.equal(w.c.deathCause, 'crush');
});

test('the lowered press head is a step: ride it back over from the far side', () => {
  const w = world(19.2);
  w.input.heldSet.add('left');
  run(w, 0.15);
  w.input.press('jump');
  let rode = false;
  run(w, 2.5, () => {
    if (w.c.riding === 'press') rode = true;
  });
  assert.ok(rode, 'stood on the press head while it moved');
  assert.notEqual(w.c.mode, 'dead', `died: ${w.c.deathCause}`);
  assert.ok(w.c.x < PRESS.x0 - 0.2 && Math.abs(w.c.y) < 1e-6, `got over to the left (x=${w.c.x.toFixed(2)}, y=${w.c.y.toFixed(2)})`);
});

test('static levels behave exactly as before (no machines, no colliders added)', () => {
  const level: LevelData = { ...MACHINE_ROOM, machines: [] };
  const c = new RunnerController(level);
  const sys = new MachineSystem([], CRUSH, c.x);
  const input = new FakeInput();
  input.heldSet.add('right');
  for (let i = 0; i < 60; i++) sys.step(c, DT, input);
  assert.equal(c.mode, 'ground');
  assert.ok(c.x > level.spawn.x + 1);
});
