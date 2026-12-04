import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import { aimArm, handPosition } from '../src/runner/animator';

const L = TUNING.lever;
const LEAN = 0.2; // the lever pose's torso lean

/** The handle's grip relative to the runner's feet, in the runner's facing frame. */
function gripFor(facing: 1 | -1): { dx: number; dy: number } {
  const leverX = 10;
  const runnerX = leverX - facing * L.gripDistance; // where the controller parks the runner
  const angle = L.pull * facing; // pulled toward the runner
  const gx = leverX - Math.sin(angle) * L.gripHeight;
  const gy = L.pivotY + Math.cos(angle) * L.gripHeight;
  return { dx: (gx - runnerX) * facing, dy: gy };
}

test('aimArm is the exact inverse of handPosition (round trip)', () => {
  const cases: [number, number, number][] = [
    [LEAN, 0, 0],
    [-0.1, 0.05, -0.03],
  ];
  for (const angle of [0.6, 1.2, 1.6, 2.2]) {
    for (const [lean, tilt, bodyY] of cases) {
      const hand = handPosition(angle, lean, tilt, bodyY);
      const back = aimArm(hand.x, hand.y, lean, tilt, bodyY);
      assert.ok(Math.abs(back - angle) < 1e-9, `angle ${angle} came back as ${back}`);
    }
  }
});

test('hands meet the lever grip from the left and from the right', () => {
  for (const facing of [1, -1] as const) {
    const g = gripFor(facing);
    assert.ok(g.dx > 0, `grip must be in front of the runner (facing ${facing})`);
    const a = aimArm(g.dx, g.dy, LEAN, -0.03 * 0);
    const hand = handPosition(a, LEAN, 0);
    const miss = Math.hypot(hand.x - g.dx, hand.y - g.dy);
    assert.ok(miss < 0.06, `facing ${facing}: hand misses the grip by ${miss.toFixed(3)}`);
  }
});

test('the pulled handle leans toward the runner on either side', () => {
  for (const facing of [1, -1] as const) {
    const g = gripFor(facing);
    // In the facing frame the grip is between the lever base (at gripDistance) and the runner.
    assert.ok(g.dx < L.gripDistance, `facing ${facing}: handle should tilt toward the runner`);
  }
});
