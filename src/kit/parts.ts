import { BufferGeometry, ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import type { AO, GeoBuilder } from './builder';
import type { Rng } from '../core/rng';

/**
 * First pass of the procedural kit, written for the step 2 look test.
 * Step 3 turns these into the full seeded, parameterized kit with a gallery.
 * All parts are built in the xy plane facing +z (toward the camera).
 */

/** I-beam column or girder: a web with two flanges. Vertical when `vertical` is true. */
export function girder(
  b: GeoBuilder,
  hex: number,
  x: number,
  y: number,
  z: number,
  length: number,
  size: number,
  vertical: boolean,
  ao?: AO,
): void {
  const flange = size * 0.18;
  if (vertical) {
    b.box(size * 0.25, length, size * 0.8, hex, { x, y, z }, ao);
    b.box(flange, length, size, hex, { x: x - size / 2 + flange / 2, y, z }, ao);
    b.box(flange, length, size, hex, { x: x + size / 2 - flange / 2, y, z }, ao);
  } else {
    b.box(length, size * 0.25, size * 0.8, hex, { x, y, z }, ao);
    b.box(length, flange, size, hex, { x, y: y - size / 2 + flange / 2, z }, ao);
    b.box(length, flange, size, hex, { x, y: y + size / 2 - flange / 2, z }, ao);
  }
}

/**
 * Lattice tower seen from the side: four corner chords, horizontal struts and X bracing
 * on the front and back faces.
 */
export function trussTower(
  b: GeoBuilder,
  hex: number,
  x: number,
  bottom: number,
  top: number,
  z: number,
  width: number,
  panel: number,
  chord: number,
): void {
  const h = top - bottom;
  const half = width / 2;
  const depth = width * 0.8;
  for (const dz of [-depth / 2, depth / 2]) {
    for (const dx of [-half, half]) b.box(chord, h, chord, hex, { x: x + dx, y: bottom + h / 2, z: z + dz });
    const brace = chord * 0.45;
    for (let y = bottom; y < top - 0.01; y += panel) {
      const y2 = Math.min(y + panel, top);
      b.box(width, brace, brace, hex, { x, y: y2, z: z + dz });
      b.bar(new Vector3(x - half, y, z + dz), new Vector3(x + half, y2, z + dz), brace, brace, hex);
      b.bar(new Vector3(x + half, y, z + dz), new Vector3(x - half, y2, z + dz), brace, brace, hex);
    }
  }
}

/** Horizontal truss girder (a bridge between towers): two chords and a Warren web. */
export function trussSpan(
  b: GeoBuilder,
  hex: number,
  x0: number,
  x1: number,
  y: number,
  z: number,
  height: number,
  panel: number,
  chord: number,
): void {
  const len = x1 - x0;
  b.box(len, chord, chord * 1.4, hex, { x: (x0 + x1) / 2, y: y + height / 2, z });
  b.box(len, chord, chord * 1.4, hex, { x: (x0 + x1) / 2, y: y - height / 2, z });
  const n = Math.max(1, Math.round(len / panel));
  const step = len / n;
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * step;
    const up = i % 2 === 0;
    b.bar(
      new Vector3(xa, y + (up ? -height / 2 : height / 2), z),
      new Vector3(xa + step, y + (up ? height / 2 : -height / 2), z),
      chord * 0.6,
      chord * 0.6,
      hex,
    );
  }
}

/** Catwalk deck with posts and two rails on the front and back edges, plus underside slats. */
export function catwalk(
  b: GeoBuilder,
  deckHex: number,
  railHex: number,
  x0: number,
  x1: number,
  y: number,
  z: number,
  depth: number,
  rails: { front: boolean; back: boolean } = { front: true, back: true },
): void {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  b.box(len, 0.08, depth, deckHex, { x: cx, y: y - 0.04, z }, { bottom: 0.8 });
  // Edge stringers (the side-on silhouette of the walkway).
  b.box(len, 0.22, 0.06, deckHex, { x: cx, y: y - 0.11, z: z + depth / 2 });
  b.box(len, 0.22, 0.06, deckHex, { x: cx, y: y - 0.11, z: z - depth / 2 });
  for (let x = x0 + 0.3; x < x1; x += 0.6) b.box(0.05, 0.12, depth, deckHex, { x, y: y - 0.2, z });

  const sides: number[] = [];
  if (rails.front) sides.push(z + depth / 2 - 0.03);
  if (rails.back) sides.push(z - depth / 2 + 0.03);
  for (const rz of sides) {
    for (let x = x0 + 0.1; x <= x1 - 0.05; x += 1.5) b.box(0.05, 1.0, 0.05, railHex, { x, y: y + 0.5, z: rz });
    b.box(len, 0.05, 0.05, railHex, { x: cx, y: y + 1.0, z: rz });
    b.box(len, 0.035, 0.035, railHex, { x: cx, y: y + 0.55, z: rz });
    b.box(len, 0.1, 0.02, railHex, { x: cx, y: y + 0.05, z: rz }); // toe board
  }
}

/** A run of pipe along x or y with flange rings every `flangeEvery` units. */
export function pipe(
  b: GeoBuilder,
  hex: number,
  from: Vector3,
  to: Vector3,
  radius: number,
  flangeEvery: number,
  segments = 8,
): void {
  const dir = new Vector3().subVectors(to, from);
  const len = dir.length();
  const vertical = Math.abs(dir.y) > Math.abs(dir.x);
  const mid = new Vector3().addVectors(from, to).multiplyScalar(0.5);
  const rot = vertical ? {} : { rz: Math.PI / 2 };
  b.cylinder(radius, radius, len, segments, hex, { x: mid.x, y: mid.y, z: mid.z, ...rot }, { bottom: 0.7 });
  const n = Math.floor(len / flangeEvery);
  for (let i = 1; i <= n; i++) {
    const t = (i * flangeEvery) / len;
    if (t >= 0.999) break;
    const at = new Vector3().lerpVectors(from, to, t);
    b.cylinder(radius * 1.3, radius * 1.3, radius * 0.35, segments, hex, { x: at.x, y: at.y, z: at.z, ...rot });
  }
}

/** Ladder with two rails and evenly spaced rungs, from y0 to y1. */
export function ladder(b: GeoBuilder, hex: number, x: number, y0: number, y1: number, z: number, width = 0.5): void {
  const h = y1 - y0;
  b.box(0.06, h + 0.9, 0.06, hex, { x: x - width / 2, y: y0 + (h + 0.9) / 2, z });
  b.box(0.06, h + 0.9, 0.06, hex, { x: x + width / 2, y: y0 + (h + 0.9) / 2, z });
  for (let y = y0 + 0.3; y < y1 + 0.01; y += 0.3) b.box(width, 0.035, 0.035, hex, { x, y, z });
}

/** A sagging cable between two points, built from short straight segments. */
export function cable(b: GeoBuilder, hex: number, a: Vector3, c: Vector3, sag: number, thickness: number, segments = 14): void {
  let prev = a.clone();
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const pt = new Vector3().lerpVectors(a, c, t);
    pt.y -= sag * 4 * t * (1 - t);
    b.bar(prev, pt, thickness, thickness, hex, { bottom: 1 });
    prev = pt;
  }
}

/** A hanging chain of alternating links, from top downward. */
export function chain(b: GeoBuilder, hex: number, x: number, top: number, bottom: number, z: number, link = 0.16): void {
  let i = 0;
  for (let y = top; y > bottom; y -= link * 0.8, i++) {
    b.box(link * 0.45, link, link * 0.12, hex, { x, y, z, ry: i % 2 ? Math.PI / 2 : 0 }, { bottom: 1 });
  }
}

/**
 * Spur gear outline with spoke windows, extruded along z.
 * Low curve resolution keeps it faceted and cheap.
 */
export function gearGeometry(opts: {
  radius: number;
  teeth: number;
  toothDepth: number;
  thickness: number;
  spokes: number;
  hubRadius: number;
  rimWidth: number;
}): BufferGeometry {
  const { radius, teeth, toothDepth, thickness, spokes, hubRadius, rimWidth } = opts;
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
      const px = Math.cos(ang) * r;
      const py = Math.sin(ang) * r;
      if (i === 0 && k === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    });
  }
  shape.closePath();

  // Spoke windows between the hub and the rim.
  const inner = root - rimWidth;
  const spokeHalf = 0.09; // fraction of the window angle taken by each half spoke
  const win = (Math.PI * 2) / spokes;
  for (let i = 0; i < spokes; i++) {
    const a0 = i * win + win * spokeHalf;
    const a1 = (i + 1) * win - win * spokeHalf;
    const hole = new Path();
    const arc = 6;
    for (let k = 0; k <= arc; k++) {
      const ang = a0 + ((a1 - a0) * k) / arc;
      const fn = k === 0 ? hole.moveTo : hole.lineTo;
      fn.call(hole, Math.cos(ang) * inner, Math.sin(ang) * inner);
    }
    const hubOuter = hubRadius * 1.6;
    for (let k = arc; k >= 0; k--) {
      const ang = a0 + ((a1 - a0) * k) / arc;
      hole.lineTo(Math.cos(ang) * hubOuter, Math.sin(ang) * hubOuter);
    }
    hole.closePath();
    shape.holes.push(hole);
  }
  const axle = new Path();
  axle.absarc(0, 0, hubRadius * 0.5, 0, Math.PI * 2, true);
  shape.holes.push(axle);

  const geo = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * Stand-in silhouette of the runner for judging scale (the real one is step 4):
 * a small figure in an oversized coat, ~1.15 units tall.
 */
export function figureStandIn(b: GeoBuilder, hex: number, x: number, y: number, z: number): void {
  b.box(0.09, 0.32, 0.1, hex, { x: x - 0.07, y: y + 0.16, z }); // legs
  b.box(0.09, 0.32, 0.1, hex, { x: x + 0.07, y: y + 0.16, z });
  b.cylinder(0.17, 0.27, 0.6, 7, hex, { x, y: y + 0.6, z, rz: -0.04 }); // coat, wide at the hem
  b.cylinder(0.08, 0.17, 0.12, 7, hex, { x, y: y + 0.96, z }); // collar
  b.cylinder(0.05, 0.11, 0.1, 7, hex, { x: x + 0.02, y: y + 1.16, z }); // head, rounded top
  b.cylinder(0.11, 0.09, 0.1, 7, hex, { x: x + 0.02, y: y + 1.06, z }); // head, lower half
  b.box(0.08, 0.42, 0.08, hex, { x: x + 0.2, y: y + 0.63, z: z + 0.04, rz: 0.25 }); // arm
}

/** Scatter helper: picks n values in [min,max] with jitter around even spacing. */
export function jittered(rng: Rng, n: number, min: number, max: number, jitter = 0.35): number[] {
  const out: number[] = [];
  const step = (max - min) / n;
  for (let i = 0; i < n; i++) out.push(min + step * (i + 0.5 + rng.range(-jitter, jitter)));
  return out;
}
