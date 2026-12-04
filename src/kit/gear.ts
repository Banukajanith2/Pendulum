import { CylinderGeometry, ExtrudeGeometry, Path, Shape, type BufferGeometry } from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';

export interface GearOptions {
  seed: number;
  radius: number;
  tone: number;
  /** Tooth count. Defaults to about 3 teeth per unit of circumference. */
  teeth?: number;
  toothDepth?: number;
  /** Thickness along z. */
  thickness?: number;
  /** Spoke count (0 = solid web). Seeded 4–6 when omitted. */
  spokes?: number;
  hubRadius?: number;
  rimWidth?: number;
}

/** The flat gear outline: trapezoid teeth, spoke windows, axle hole. */
function gearShape(radius: number, teeth: number, toothDepth: number, spokes: number, hubRadius: number, rimWidth: number): Shape {
  const shape = new Shape();
  const root = radius - toothDepth;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts: [number, number][] = [
      [a, root],
      [a + step * 0.15, radius],
      [a + step * 0.45, radius],
      [a + step * 0.6, root],
    ];
    pts.forEach(([ang, r], k) => {
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();

  if (spokes > 0) {
    const inner = root - rimWidth;
    const hubOuter = hubRadius * 1.6;
    const win = (Math.PI * 2) / spokes;
    const spokeFrac = 0.09;
    for (let i = 0; i < spokes; i++) {
      const a0 = i * win + win * spokeFrac;
      const a1 = (i + 1) * win - win * spokeFrac;
      const hole = new Path();
      const arc = Math.max(3, Math.round(12 / spokes) + 2);
      for (let k = 0; k <= arc; k++) {
        const ang = a0 + ((a1 - a0) * k) / arc;
        if (k === 0) hole.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        else hole.lineTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      }
      for (let k = arc; k >= 0; k--) {
        const ang = a0 + ((a1 - a0) * k) / arc;
        hole.lineTo(Math.cos(ang) * hubOuter, Math.sin(ang) * hubOuter);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const axle = new Path();
  axle.absarc(0, 0, hubRadius * 0.45, 0, Math.PI * 2, true);
  shape.holes.push(axle);
  return shape;
}

/**
 * Spur gear centered at the origin, axle along z. Faceted teeth, spoke windows,
 * a raised hub boss with bolts on the front face.
 */
export function gear(o: GearOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.03, ao: { bottom: 0.75 } });
  const r = o.radius;
  const teeth = o.teeth ?? Math.max(8, Math.round(r * Math.PI * 2 * 3));
  const toothDepth = o.toothDepth ?? Math.min(r * 0.12, ((Math.PI * 2 * r) / teeth) * 0.7);
  const thick = o.thickness ?? r * 0.18;
  const spokes = o.spokes ?? rng.int(4, 6);
  const hub = o.hubRadius ?? r * 0.16;
  const rim = o.rimWidth ?? r * 0.12;

  const shape = gearShape(r, teeth, toothDepth, spokes, hub, rim);
  const body = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 4 });
  body.translate(0, 0, -thick / 2);
  b.add(body, o.tone, {}, { bottom: 0.8, under: 0.85, over: 1.05 });

  // Hub boss: a ring that stands proud of both faces.
  const boss = new CylinderGeometry(hub * 1.6, hub * 1.6, thick * 1.5, 10, 1);
  b.add(boss, o.tone, { rx: Math.PI / 2 }, { bottom: 0.85 });
  const bolts = rng.int(5, 8);
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2;
    b.box(hub * 0.28, hub * 0.28, hub * 0.2, o.tone, {
      x: Math.cos(a) * hub * 1.15,
      y: Math.sin(a) * hub * 1.15,
      z: thick * 0.75 + hub * 0.1,
      rz: a,
    }, { bottom: 1 });
  }
  // Axle stub.
  b.cylinder(hub * 0.45, hub * 0.45, thick * 2.4, 8, o.tone, { rx: Math.PI / 2 });
  return b.build();
}
