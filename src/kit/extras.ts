import { Vector3 } from 'three';
import type { GeoBuilder } from './builder';

/**
 * Small inline helpers that add straight into a band's builder (no own geometry).
 */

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
 * Stand-in silhouette of the runner for judging scale (replaced by the real runner in
 * step 4): a small figure in an oversized coat, ~1.2 units tall.
 */
export function figureStandIn(b: GeoBuilder, hex: number, x: number, y: number, z: number): void {
  b.box(0.09, 0.32, 0.1, hex, { x: x - 0.07, y: y + 0.16, z });
  b.box(0.09, 0.32, 0.1, hex, { x: x + 0.07, y: y + 0.16, z });
  b.cylinder(0.17, 0.27, 0.6, 7, hex, { x, y: y + 0.6, z, rz: -0.04 });
  b.cylinder(0.08, 0.17, 0.12, 7, hex, { x, y: y + 0.96, z });
  b.cylinder(0.05, 0.11, 0.1, 7, hex, { x: x + 0.02, y: y + 1.16, z });
  b.cylinder(0.11, 0.09, 0.1, 7, hex, { x: x + 0.02, y: y + 1.06, z });
  b.box(0.08, 0.42, 0.08, hex, { x: x + 0.2, y: y + 0.63, z: z + 0.04, rz: 0.25 });
}
