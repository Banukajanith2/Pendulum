import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RUNNER_HEAD } from '../src/config/runner';
import { tailControlPoints, tailCurve, tailGeometry, tailRadiusAt } from '../src/runner/tail';

const H = RUNNER_HEAD.height;

test('tail tip hangs at least 0.7H below the crown', () => {
  const pts = tailControlPoints();
  const crown = pts[0]!;
  const tip = pts[pts.length - 1]!;
  assert.ok(crown.y - tip.y >= 0.7 * H, `drop is ${((crown.y - tip.y) / H).toFixed(2)}H, needs ≥ 0.7H`);
  // The curve itself ends there too (not just the control point).
  const end = tailCurve().getPointAt(1);
  assert.ok(crown.y - end.y >= 0.7 * H);
});

test('tail tip is behind the back plane of the hood', () => {
  const tip = tailCurve().getPointAt(1);
  assert.ok(tip.x < RUNNER_HEAD.backX, `tip x ${tip.x.toFixed(3)} must be < back plane ${RUNNER_HEAD.backX}`);
});

test('tail starts at the crown and rises before it falls', () => {
  const curve = tailCurve();
  const start = curve.getPointAt(0);
  assert.ok(Math.abs(start.x - RUNNER_HEAD.crownX) < 1e-9 && Math.abs(start.y - RUNNER_HEAD.crownY) < 1e-9);
  let peak = start.y;
  for (let i = 1; i <= 50; i++) peak = Math.max(peak, curve.getPointAt(i / 50).y);
  assert.ok(peak > start.y, 'the tail should rise slightly from the crown');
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
