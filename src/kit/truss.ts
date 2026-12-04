import { Vector3, type BufferGeometry } from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';

export type TrussPattern = 'warren' | 'pratt' | 'x';

export interface TrussOptions {
  seed: number;
  /** Length along x. */
  length: number;
  /** Distance between top and bottom chords. */
  height: number;
  /** Distance between the front and back faces (z). */
  depth?: number;
  /** Target panel length; adjusted so panels divide the length evenly. */
  panel?: number;
  /** Chord thickness. Web members are thinner. */
  chord?: number;
  tone: number;
  pattern?: TrussPattern;
  /** 0..1: chance that a web member is missing. */
  damage?: number;
}

/**
 * Lattice truss along x, centered at the origin: two faces (front and back) of chords and
 * web members, tied together at every node, with gusset plates on the front face.
 * Rotate rz = π/2 for a tower.
 */
export function truss(o: TrussOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.04, ao: { bottom: 0.75 } });
  const L = o.length;
  const H = o.height;
  const D = o.depth ?? H * 0.8;
  const c = o.chord ?? Math.max(0.05, H * 0.08);
  const web = c * 0.55;
  const n = Math.max(1, Math.round(L / (o.panel ?? H)));
  const step = L / n;
  const pattern = o.pattern ?? 'x';
  const damage = o.damage ?? 0;
  const top = H / 2;
  const bot = -H / 2;
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

  for (const z of [D / 2, -D / 2]) {
    b.box(L, c, c, o.tone, { y: top, z });
    b.box(L, c, c, o.tone, { y: bot, z });
    for (let i = 0; i < n; i++) {
      const x0 = -L / 2 + i * step;
      const x1 = x0 + step;
      const keep = (): boolean => rng.next() >= damage;
      // Verticals (all patterns except pure warren use them).
      if (pattern !== 'warren' || i === 0) b.box(web, H, web, o.tone, { x: x0, z });
      if (i === n - 1) b.box(web, H, web, o.tone, { x: x1, z });
      if (pattern === 'x') {
        if (keep()) b.bar(V(x0, bot, z), V(x1, top, z), web, web, o.tone);
        if (keep()) b.bar(V(x1, bot, z), V(x0, top, z), web, web, o.tone);
      } else if (pattern === 'warren') {
        const up = i % 2 === 0;
        if (keep()) b.bar(V(x0, up ? bot : top, z), V(x1, up ? top : bot, z), web, web, o.tone);
      } else {
        // Pratt: diagonals lean toward the middle.
        const left = x0 + step / 2 < 0;
        if (keep()) b.bar(V(left ? x0 : x1, top, z), V(left ? x1 : x0, bot, z), web, web, o.tone);
      }
    }
  }

  // Ties between the faces, and gusset plates at front nodes.
  const gusset = c * 2.4;
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + i * step;
    for (const y of [top, bot]) {
      b.box(web, web, D, o.tone, { x, y });
      b.box(gusset, gusset, c * 0.3, o.tone, { x, y, z: D / 2 + c * 0.55 }, { bottom: 1 });
    }
  }
  return b.build();
}
