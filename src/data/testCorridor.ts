import type { LevelData } from './level';

/**
 * Step 4 test corridor: floor, a walkable gap, a step up, a gap that needs a run-up,
 * a ladder to a one-way ledge, a crank, a valve and a lever. Walls at both ends.
 *
 *   spawn                 step         run gap           ladder → ledge, lever
 *   ▭▭▭▭▭▭▭▭▭▭▭  gap ▭▭▭▭▭▭█████        ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭
 */
export const TEST_CORRIDOR: LevelData = {
  spawn: { x: 0, y: 0 },
  solids: [
    { x0: -8, x1: -6.5, bottom: -10, top: 6, look: 'wall' },
    { x0: -6.5, x1: 7.6, bottom: -0.3, top: 0, look: 'catwalk' },
    // Gap 7.6 → 8.8 (1.2): clears at walking speed.
    { x0: 8.8, x1: 14, bottom: -0.3, top: 0, look: 'catwalk' },
    // Step up 0.9 (a full jump clears it).
    { x0: 14, x1: 17, bottom: -0.3, top: 0.9, look: 'block' },
    // Gap 17 → 19.2 (2.2): needs a run-up.
    { x0: 19.2, x1: 30, bottom: 0.1, top: 0.4, look: 'catwalk' },
    // One-way ledge reached by the ladder.
    { x0: 22.6, x1: 30, bottom: 3.7, top: 4.0, oneWay: true, look: 'catwalk' },
    { x0: 30, x1: 31.5, bottom: -10, top: 8, look: 'wall' },
  ],
  ladders: [{ x: 24, y0: 0.4, y1: 4.0 }],
  interactables: [
    // Used from the left and from the right, to show the anchor walk.
    { id: 'crank-1', type: 'crank', x: 11.6, y: 0, side: 1 },
    { id: 'valve-1', type: 'valve', x: 21.6, y: 0.4, side: -1 },
    { id: 'lever-1', type: 'lever', x: 28.4, y: 4.0, side: 1 },
  ],
  checkpoints: [
    { x: 0, y: 0 },
    { x: 20, y: 0.4 },
  ],
};
