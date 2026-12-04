import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RUNNER_HEAD } from '../src/config/runner';
import { tailControlPoints, tailCurve, tailGeometry, tailRadiusAt } from '../src/runner/tail';

const H = RUNNER_HEAD.height;

test('tail tip hangs at least 0.7H below the crown', () => {
  const pts = tailControlPoints();
  const crownY = RUNNER_HEAD.crownY; // the top of the hood, not the tail's first point
  const tip = pts[pts.length - 1]!;
  assert.ok(crownY - tip.y >= 0.7 * H, `drop is ${((crownY - tip.y) / H).toFixed(2)}H, needs ≥ 0.7H`);
  // The curve itself ends there too (not just the control point).
  const end = tailCurve().getPointAt(1);
  assert.ok(crownY - end.y >= 0.7 * H);
});

test('tail tip is behind the back plane of the hood', () => {
  const tip = tailCurve().getPointAt(1);
  assert.ok(tip.x < RUNNER_HEAD.backX, `tip x ${tip.x.toFixed(3)} must be < back plane ${RUNNER_HEAD.backX}`);
});

test('no part of the tail rises above the top of the head', () => {
  const curve = tailCurve();
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const top = curve.getPointAt(t).y + tailRadiusAt(t);
    assert.ok(top < RUNNER_HEAD.crownY, `tail top ${top.toFixed(3)} at t=${t} pokes above the crown ${RUNNER_HEAD.crownY}`);
  }
});

test('tail starts inside the dome, so no open tube end shows', () => {
  const start = tailCurve().getPointAt(0);
  const fromCenter = Math.hypot(start.x - RUNNER_HEAD.crownX, start.y - RUNNER_HEAD.centerY);
  assert.ok(fromCenter < Math.abs(RUNNER_HEAD.backX), 'start must be inside the hood dome');
});

test('tail tip points toward the floor', () => {
  const tangent = tailCurve().getTangentAt(1);
  assert.ok(tangent.y < -0.9, `tip direction y ${tangent.y.toFixed(2)} should point down`);
});

test('tail narrows to a point and the geometry is finite', () => {
  assert.ok(tailRadiusAt(0) > tailRadiusAt(0.5));
  assert.ok(tailRadiusAt(1) < 0.005);
  const pos = tailGeometry().attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
  }
});
