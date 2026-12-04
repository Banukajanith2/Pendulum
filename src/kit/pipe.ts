import {
  BoxGeometry,
  CylinderGeometry,
  Matrix4,
  QuadraticBezierCurve3,
  Quaternion,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';

export interface PipeOptions {
  seed: number;
  /** Polyline in world units. Corners become elbows. */
  points: readonly Vector3[];
  radius: number;
  tone: number;
  /** Flanges along straight runs, roughly this far apart. 0 = only at elbows. */
  flangeEvery?: number;
  /** Radial segments. Low numbers read as faceted. */
  segments?: number;
  /** Elbow bend radius. Defaults to 2.2 × pipe radius. */
  bend?: number;
  /** Flanges on the two open ends. Default true; turn off where the run continues off-screen. */
  endFlanges?: boolean;
}

const UP = new Vector3(0, 1, 0);

/** Orients a y-aligned part along `dir` at `at`. */
function along(at: Vector3, dir: Vector3, spin = 0): Matrix4 {
  const q = new Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  if (spin) q.multiply(new Quaternion().setFromAxisAngle(UP, spin));
  return new Matrix4().compose(at, q, new Vector3(1, 1, 1));
}

/**
 * Pipe run through the given points, in world coordinates (no extra placement needed):
 * straight sections, bent elbows at corners, bolted flanges at joints.
 */
export function pipeRun(o: PipeOptions): BufferGeometry {
  if (o.points.length < 2) throw new Error('pipeRun needs at least two points');
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.03, ao: { bottom: 0.7 } });
  const r = o.radius;
  const seg = o.segments ?? 10;
  const bend = o.bend ?? r * 2.2;
  const pts = o.points;

  const flange = (at: Vector3, dir: Vector3): void => {
    const m = along(at, dir);
    b.add(new CylinderGeometry(r * 1.32, r * 1.32, r * 0.32, seg, 1), o.tone, m);
    const bolts = Math.max(4, Math.round(seg * 0.6));
    for (let k = 0; k < bolts; k++) {
      const a = (k / bolts) * Math.PI * 2;
      const local = new Matrix4().makeTranslation(Math.cos(a) * r * 1.18, 0, Math.sin(a) * r * 1.18);
      const bolt = new BoxGeometry(r * 0.16, r * 0.5, r * 0.16).applyMatrix4(local);
      b.add(bolt, o.tone, m, { bottom: 1 });
    }
  };

  // Each straight run is trimmed by the bend radius where it meets an elbow.
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const c = pts[i + 1]!;
    const dir = new Vector3().subVectors(c, a);
    const len = dir.length();
    dir.divideScalar(len);
    const trimA = i > 0 ? Math.min(bend, len / 2) : 0;
    const trimB = i < pts.length - 2 ? Math.min(bend, len / 2) : 0;
    const start = a.clone().addScaledVector(dir, trimA);
    const end = c.clone().addScaledVector(dir, -trimB);
    const runLen = start.distanceTo(end);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    b.add(new CylinderGeometry(r, r, runLen, seg, 1), o.tone, along(mid, dir));

    // Flanges where runs meet elbows, and end flanges on the open ends of the run.
    if (trimA || (i === 0 && (o.endFlanges ?? true))) flange(start, dir);
    if (trimB || (i === pts.length - 2 && (o.endFlanges ?? true))) flange(end, dir);
    const every = o.flangeEvery ?? r * 8;
    if (every > 0) {
      const count = Math.floor(runLen / every);
      const offset = (runLen - count * every) / 2 + rng.range(-0.1, 0.1) * every;
      for (let k = 1; k < count; k++) {
        flange(start.clone().addScaledVector(dir, offset + k * every), dir);
      }
    }

    // Elbow into the next run.
    if (i < pts.length - 2) {
      const next = pts[i + 2]!;
      const dir2 = new Vector3().subVectors(next, c).normalize();
      const p0 = end;
      const p2 = c.clone().addScaledVector(dir2, Math.min(bend, c.distanceTo(next) / 2));
      const curve = new QuadraticBezierCurve3(p0, c.clone(), p2);
      b.add(new TubeGeometry(curve, 4, r, seg, false), o.tone);
    }
  }
  return b.build();
}
