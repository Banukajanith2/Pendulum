import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import type { Interactable, InteractType, LevelData } from '../src/data/level';
import { INTERACTIONS } from '../src/interact/defs';
import { aimArm, handPosition } from '../src/runner/animator';
import { RunnerController, type ControlAction, type ControlInput } from '../src/runner/controller';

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
}

function levelWith(o: Interactable): LevelData {
  return {
    spawn: { x: 0, y: 0 },
    solids: [{ x0: -20, x1: 20, bottom: -1, top: 0 }],
    ladders: [],
    interactables: [o],
    checkpoints: [],
  };
}

/** Stand at startX, press E once, then step until the animation is playing. */
function startAt(o: Interactable, startX: number): RunnerController {
  const c = new RunnerController(levelWith(o));
  const input = new FakeInput();
  c.x = c.prevX = startX;
  c.facing = startX < o.x ? 1 : -1;
  c.update(DT, input);
  input.pressedSet.add('interact');
  c.update(DT, input);
  input.pressedSet.clear();
  for (let i = 0; i < 240 && c.interaction?.phase !== 'act'; i++) c.update(DT, input);
  return c;
}

const TYPES: InteractType[] = ['lever', 'valve', 'crank'];

for (const type of TYPES) {
  test(`${type}: same anchor and facing whichever side the runner starts on`, () => {
    for (const side of [1, -1] as const) {
      const o: Interactable = { id: 't', type, x: 3, y: 0, side };
      const anchor = o.x - side * INTERACTIONS[type].standOff;
      for (const startX of [o.x - 1.1, o.x + 1.1]) {
        const c = startAt(o, startX);
        assert.equal(c.interaction?.phase, 'act', `side ${side}, start ${startX}: animation should be playing`);
        assert.ok(Math.abs(c.x - anchor) < 1e-9, `side ${side}, start ${startX}: x ${c.x} vs anchor ${anchor}`);
        assert.equal(c.facing, side);
      }
    }
  });

  test(`${type}: the hands land on the object's grips through the animation`, () => {
    const def = INTERACTIONS[type];
    for (let k = 0; k <= 20; k++) {
      const t = (k / 20) * def.duration;
      const q = def.pose(t);
      for (const [name, g] of [
        ['front', q.front],
        ['back', q.back],
      ] as const) {
        if (!g) continue;
        const aim = aimArm(g.dx, g.dy, q.torso, 0, q.bodyY);
        const h = handPosition(aim, q.torso, 0, q.bodyY);
        const miss = Math.hypot(h.x - g.dx, h.y - g.dy);
        assert.ok(miss < 0.12, `${type} ${name} hand misses its grip by ${miss.toFixed(3)} at t=${t.toFixed(2)}`);
      }
    }
  });
}

test('one-shots end by themselves; a lever is held, then let go on its own (or sooner with E)', () => {
  const input = new FakeInput();
  const valve = startAt({ id: 'v', type: 'valve', x: 3, y: 0, side: 1 }, 2.2);
  let ended = 0;
  valve.onInteractEnd = () => ended++;
  for (let i = 0; i < Math.ceil(INTERACTIONS.valve.duration / DT) + 2; i++) valve.update(DT, input);
  assert.equal(valve.mode, 'ground');
  assert.equal(ended, 1);

  const L = TUNING.interact.lever;
  const lever = startAt({ id: 'l', type: 'lever', x: 3, y: 0, side: 1 }, 2.2);
  for (let i = 0; i < 60; i++) lever.update(DT, input);
  assert.equal(lever.mode, 'interact', 'held through the release time');
  assert.ok(L.autoRelease > L.releaseHold + 0.3, 'held long enough to release a spillway');
  for (let i = 0; i < Math.ceil(L.autoRelease / DT) + 10; i++) lever.update(DT, input);
  assert.equal(lever.mode, 'ground', 'lets go on their own');

  const early = startAt({ id: 'l', type: 'lever', x: 3, y: 0, side: 1 }, 2.2);
  for (let i = 0; i < 30; i++) early.update(DT, input);
  input.pressedSet.add('interact');
  early.update(DT, input);
  assert.equal(early.mode, 'ground', 'E lets go sooner');
});
