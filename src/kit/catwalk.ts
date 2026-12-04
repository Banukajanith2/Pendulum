import type { BufferGeometry } from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';

export interface CatwalkOptions {
  seed: number;
  /** Length along x. Use short modules (e.g. 3) with instancing for long runs. */
  length: number;
  /** Walkway width along z. */
  depth?: number;
  /** Deck and stringers. */
  tone: number;
  /** Posts and rails. Defaults to `tone`. */
  railTone?: number;
  rails?: { front: boolean; back: boolean };
  /** Target post spacing. */
  postEvery?: number;
  /**
   * Which ends get a post. Use 'start' for modules laid end to end (instancing),
   * so seams don't show doubled posts; cap the last module with 'both'.
   */
  ends?: 'both' | 'start';
}

/**
 * Open-grating catwalk, centered on x and z, with the deck's top surface at y = 0.
 * C-channel stringers on both edges, handrails with a mid rail and toe board.
 */
export function catwalk(o: CatwalkOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.04 });
  const L = o.length;
  const D = o.depth ?? 1.2;
  const rail = o.railTone ?? o.tone;
  const rails = o.rails ?? { front: true, back: true };

  // Grating: bearing bars along x, cross bars along z. Reads as texture from above.
  const bars = Math.max(3, Math.round(D / 0.14));
  for (let i = 0; i < bars; i++) {
    const z = -D / 2 + 0.06 + (i * (D - 0.12)) / (bars - 1);
    b.box(L, 0.05, 0.022, o.tone, { y: -0.025, z }, { bottom: 0.85 });
  }
  for (let x = -L / 2 + 0.15; x < L / 2; x += 0.3) b.box(0.025, 0.02, D - 0.1, o.tone, { x, y: -0.01 });

  // C-channel stringers: web plus top and bottom lips, facing outward.
  for (const side of [1, -1]) {
    const z = side * (D / 2 - 0.02);
    b.box(L, 0.24, 0.04, o.tone, { y: -0.12, z });
    b.box(L, 0.035, 0.1, o.tone, { y: -0.02, z: z - side * 0.05 });
    b.box(L, 0.035, 0.1, o.tone, { y: -0.225, z: z - side * 0.05 });
  }
  // Cross beams underneath.
  for (let x = -L / 2 + 0.4; x < L / 2; x += 1.5) b.box(0.08, 0.1, D, o.tone, { x, y: -0.25 });

  const sides: number[] = [];
  if (rails.front) sides.push(D / 2 - 0.03);
  if (rails.back) sides.push(-D / 2 + 0.03);
  const nPosts = Math.max(1, Math.round(L / (o.postEvery ?? 1.5)));
  const span = L / nPosts;
  const lastPost = (o.ends ?? 'both') === 'both' ? nPosts : nPosts - 1;
  for (const z of sides) {
    for (let i = 0; i <= lastPost; i++) {
      const x = -L / 2 + i * span;
      b.box(0.05, 1.05, 0.05, rail, { x, y: 0.5, z });
    }
    // Top rail in per-span pieces, each with a hint of sag or a dent.
    for (let i = 0; i < nPosts; i++) {
      const x = -L / 2 + (i + 0.5) * span;
      const dent = rng.next() < 0.15 ? rng.range(-0.04, 0) : 0;
      b.box(span, 0.05, 0.05, rail, { x, y: 1.02 + dent, z, rz: dent * 0.3 });
    }
    b.box(L, 0.035, 0.035, rail, { y: 0.55, z });
    b.box(L, 0.1, 0.02, rail, { y: 0.05, z });
  }
  return b.build();
}
