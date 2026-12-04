import { CatmullRomCurve3, TubeGeometry, Vector3, type BufferGeometry } from 'three';
import { RUNNER_HEAD, RUNNER_LOOK } from '../config/runner';

/**
 * The hood's tail, built as its own tapered tube along a Catmull-Rom curve. Everything here
 * is in head-local space (origin at the neck pivot, +x facing, +y up), so the tail moves
 * and mirrors with the head. Kept free of kit imports so plain Node tests can load it.
 */

/** Control points in head-local world units, from the crown to the tip. */
export function tailControlPoints(): Vector3[] {
  const H = RUNNER_HEAD.height;
  return RUNNER_LOOK.tail.points.map(
    ([x, y]) => new Vector3(RUNNER_HEAD.crownX + x * H, RUNNER_HEAD.crownY + y * H, 0),
  );
}

/** The curve through the control points (centripetal Catmull-Rom: no loops or overshoot). */
export function tailCurve(): CatmullRomCurve3 {
  return new CatmullRomCurve3(tailControlPoints(), false, 'centripetal');
}

/** Tube radius at arc-length fraction t (0 at the crown, 1 at the tip). */
export function tailRadiusAt(t: number): number {
  const { radius, taper } = RUNNER_LOOK.tail;
  return Math.max(0.002, radius * RUNNER_HEAD.height * (1 - t) ** taper);
}

/**
 * A tube along the curve whose rings shrink to a point. TubeGeometry places ring i at
 * curve.getPointAt(i / tubular) with unit radius, so each ring is scaled about its center.
 */
export function tailGeometry(tubular = 28, radial = 7): BufferGeometry {
  return taperedTube(tailCurve(), tailRadiusAt, tubular, radial);
}

/**
 * The hidden filler: the first `span` of the tail path, pulled toward the dome's center,
 * as a fuller tube. It fills the space between the dome and the tail so the hood reads as
 * one piece of cloth, and stays inside the tail's outline.
 */
export function tailFillerGeometry(tubular = 20, radial = 8): BufferGeometry | null {
  const { pull, radius, span, endRadius } = RUNNER_LOOK.tail.filler;
  if (span <= 0) return null;
  const H = RUNNER_HEAD.height;
  const center = new Vector3(RUNNER_HEAD.crownX, RUNNER_HEAD.centerY, 0);
  const path = tailCurve();
  const pts: Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const p = path.getPointAt((i / 8) * span);
    pts.push(p.lerp(center, pull));
  }
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  return taperedTube(curve, (t) => radius * H * (1 - (1 - endRadius) * t), tubular, radial);
}

function taperedTube(
  curve: CatmullRomCurve3,
  radiusAt: (t: number) => number,
  tubular: number,
  radial: number,
): BufferGeometry {
  const geo = new TubeGeometry(curve, tubular, 1, radial, false);
  const pos = geo.attributes.position!;
  const center = new Vector3();
  const v = new Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, center);
    const r = radiusAt(t);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}
