import type { LevelData } from './level';
import type { LiftDef, PressDef } from './machine';

/**
 * Step 5 machine test room. Two position-driven machines and a route that uses both.
 *
 *                 wheel                       upper gantry (one-way)
 *            cw ◯────┐        ═══════════════════════════════════════╗ ladder
 *            ▓    chain   ladder      press beam ▀▀▀▀▀                ║
 *                    │       ║            rams │ │                    ║
 *   spawn ▭▭▭▭▭▭ [ deck ] ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭ head ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭
 *   lower floor   recess      ── drive chain ──
 *
 * Lift: its range is the deck itself. Walk right along the deck and it rises to the
 * gantry; walk back and it sinks. Under a raised deck the gap crushes.
 * Press: its range starts well before it, so it visibly comes down as the runner walks
 * up to it. Under the head it lowers further and crushes; stepping back raises it. From
 * the far side its lowered head is a step to ride back over (walking left raises it).
 */

export const LIFT: LiftDef = {
  kind: 'lift',
  id: 'lift',
  xa: 5.4,
  xb: 8.3,
  ease: 'smooth',
  x0: 5.0,
  x1: 8.6,
  thickness: 0.35,
  low: 0,
  high: 4.0,
  floorY: -0.35,
  wheel: { x: 5.6, y: 7.4, z: -0.85, radius: 1.2 },
  counterTop: 6.6,
};

export const PRESS: PressDef = {
  kind: 'press',
  id: 'press',
  xa: 12.0,
  xb: 18.6,
  // Slow at first, so the head still clears the runner's hood at the head's edge
  // (u ≈ 0.67), then it drops fast once the runner is under it.
  ease: [
    [0, 0],
    [0.4, 0.12],
    [0.667, 0.33],
    [0.85, 0.78],
    [1, 1],
  ],
  x0: 16.6,
  x1: 18.4,
  headHeight: 0.55,
  raised: 2.0,
  lowered: 0,
  floorY: 0,
  housingY: 3.1,
  drive: [
    { a: [12.0, 0.42], b: [15.9, 0.42], z: -0.75, radius: 0.16 },
    { a: [15.9, 0.42], b: [15.9, 3.38], z: -0.75, radius: 0.16 },
  ],
};

export const MACHINE_ROOM: LevelData = {
  spawn: { x: 1.5, y: 0 },
  solids: [
    { x0: -1.5, x1: 0, bottom: -10, top: 10, look: 'wall' },
    { x0: 0, x1: 5.0, bottom: -0.3, top: 0, look: 'catwalk' },
    // The recess the lift deck sits in (deck top flush with the floor at phase 0).
    { x0: 5.0, x1: 8.6, bottom: -0.65, top: -0.35, look: 'block' },
    { x0: 8.6, x1: 26, bottom: -0.3, top: 0, look: 'catwalk' },
    // Upper gantry, hung from above so the space under it stays clear.
    { x0: 8.6, x1: 23.0, bottom: 3.7, top: 4.0, oneWay: true, look: 'gantry' },
    { x0: 26, x1: 27.5, bottom: -10, top: 10, look: 'wall' },
  ],
  ladders: [
    // Out of the lower floor between the machines, and back up after the press.
    { x: 11.0, y0: 0, y1: 4.0 },
    { x: 22.4, y0: 0, y1: 4.0 },
  ],
  interactables: [],
  checkpoints: [
    { x: 1.5, y: 0 },
    { x: 9.6, y: 4.0 },
    { x: 19.6, y: 0 },
  ],
  machines: [LIFT, PRESS],
};
