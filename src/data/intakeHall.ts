import type { LevelData } from './level';
import type { ZoneStory } from './story';
import type { PressDef } from './machine';

/**
 * Zone 1, the Intake Hall: flooded low tunnels at the bottom of the Cistern Works. The
 * runner learns to move, opens a sluice with the first tagged valve, then solves the
 * first press by stepping back.
 *
 *  S1 entry tunnel (0–34): low ceiling, drips, clock, tallies; a block, a channel, a step
 *  S2 sluice (~30): a gate, opened by the valve beside it                     checkpoint 31
 *  S3 gallery (34–72): ladder to a broken gantry over a flooded pit, a fenced lower
 *     floor; a far runner crosses a distant gantry                              checkpoint 58.5
 *  S4 press chamber (72–93): wade under the press through a trench; at the dead end its
 *     lowered head is a step; walk BACK along it and it lifts you to the ledge checkpoint 80
 *  S5 upper route (78–121): over the dead end, a gap, the first lit lamp, the lift up
 */

/** The first real machine. Phase 0 at its right end (head low), 1 at its left end (high):
 *  walking left along the head lifts it. */
export const INTAKE_PRESS: PressDef = {
  kind: 'press',
  id: 'press',
  xa: 87.0,
  xb: 84.25,
  // Stays low over the first stretch so it can be boarded from the dead end.
  ease: [
    [0, 0],
    [0.3, 0.04],
    [1, 1],
  ],
  x0: 84,
  x1: 87,
  headHeight: 0.45,
  raised: 0.65, // head bottom at phase 0 (low: top 1.1, a step from the floor)
  lowered: 2.15, // head bottom at phase 1 (high: top 2.6, level with the ledge)
  floorY: -0.6, // the trench under it: wading under the head is always safe
  housingY: 4.1,
  drive: [{ a: [87.75, 0.35], b: [87.75, 4.3], z: -0.8, radius: 0.16 }],
};

export const INTAKE_HALL: LevelData = {
  spawn: { x: 1.5, y: 0 },
  solids: [
    // The end walls run far past the screen edge: solid wall, no fog beyond them.
    { x0: -40, x1: 0, bottom: -4, top: 24, look: 'wall' },
    // S1 entry tunnel.
    { x0: 0, x1: 11, bottom: -3, top: 0, look: 'stone' },
    { x0: 5.6, x1: 6.6, bottom: 0, top: 0.7, look: 'stone' }, // fallen block: first hop
    { x0: 11, x1: 12.3, bottom: -4, top: -3, look: 'stone' }, // flooded channel: jump it
    { x0: 12.3, x1: 16, bottom: -3, top: 0, look: 'stone' },
    { x0: 16, x1: 19, bottom: -3, top: 0.6, look: 'stone' }, // a step up and down
    { x0: 19, x1: 43.5, bottom: -3, top: 0, look: 'stone' },
    { x0: 0, x1: 34, bottom: 3.1, top: 4.6, look: 'ceiling' },
    // S3 gallery: gantry over the pit, broken in the middle.
    { x0: 42.1, x1: 49, bottom: 2.1, top: 2.4, oneWay: true, look: 'gantry' },
    { x0: 50.8, x1: 57.5, bottom: 2.1, top: 2.4, look: 'gantry' },
    { x0: 43.5, x1: 57.5, bottom: -4, top: -3, look: 'stone' },
    { x0: 57.5, x1: 83.5, bottom: -3, top: 0, look: 'stone' },
    // S4 press chamber.
    { x0: 83.5, x1: 87.5, bottom: -3, top: -0.6, look: 'stone' }, // trench under the press
    { x0: 87.5, x1: 92, bottom: -3, top: 0, look: 'stone' }, // the dead end
    { x0: 92, x1: 93, bottom: -4, top: 5.0, look: 'wall' },
    { x0: 78, x1: 84, bottom: 2.3, top: 2.6, look: 'stone' }, // ledge only the press reaches
    { x0: 78.5, x1: 101, bottom: 5.1, top: 5.4, oneWay: true, look: 'gantry' },
    // S5 upper route over flooded depths.
    { x0: 93, x1: 121, bottom: -4, top: -3, look: 'stone' },
    { x0: 101.5, x1: 110, bottom: -3, top: 3.6, look: 'stone' },
    { x0: 111.6, x1: 120, bottom: -3, top: 3.6, look: 'stone' }, // the lamp ledge
    { x0: 120, x1: 160, bottom: -4, top: 30, look: 'wall' },
  ],
  ladders: [
    { x: 42.6, y0: 0, y1: 2.4 },
    { x: 79, y0: 2.6, y1: 5.4 },
  ],
  interactables: [{ id: 'valve-1', type: 'valve', x: 28.3, y: 0, side: 1, opens: 'sluice', wear: 0 }],
  gates: [{ id: 'sluice', x0: 29.8, x1: 30.2, bottom: 0, top: 3.1, rise: 2.9, openTime: 2.4 }],
  checkpoints: [
    { x: 1.5, y: 0 },
    { x: 31, y: 0 },
    { x: 58.5, y: 0 },
    { x: 80, y: 2.6 },
  ],
  machines: [INTAKE_PRESS],
  name: 'The Intake Hall',
  // The first lamp: already lit at its spillway lever when the player gets there.
  lamps: [{ id: 'lamp-1', x: 115.65, y: 5.12, z: -0.45, litAtStart: true, near: true }],
  // The way up: a service lift at the end of the lamp ledge carries the runner on.
  lifts: { departure: { x0: 117.0, x1: 119.6, y: 3.6 } },
  hints: [
    { id: 'move', x: 2.4, y: 0, range: 2.6, keys: ['A', 'D'], label: 'Move', action: 'right' },
    { id: 'jump', x: 4.7, y: 0, range: 1.3, keys: ['Space'], label: 'Jump', action: 'jump' },
    // The flooded channel (11–12.3) looks like the floor: stop and teach reading the water.
    { id: 'underwater', x: 10.15, y: 0, range: 0.3, keys: [], label: 'Gaps hide under the water.\nWhen in doubt, jump.', freeze: 1.5 },
    { id: 'use', x: 27.8, y: 0, range: 1.7, keys: ['E'], label: 'Use', action: 'interact' },
    { id: 'climb', x: 42.4, y: 0, range: 1.0, keys: ['W'], label: 'Climb', action: 'up' },
    // The broken gantry: 1.8 wide, too far for a walking jump. Shows on the way to it.
    { id: 'run-gap', x: 47.2, y: 2.4, range: 2.4, keys: ['Shift'], label: 'Hold to run', action: 'run' },
    { id: 'run', x: 106.5, y: 3.6, range: 3.0, keys: ['Shift'], label: 'Hold to run', action: 'run' },
  ],
  water: {
    keys: [
      [0, 0.15],
      [30, 0.2],
      [70, 0.28],
      [100, 0.36],
      [120, 0.42],
    ],
  },
  camera: [
    { x0: -10, x1: 34, distance: 10.5, height: 1.9, light: 0.5 },
    { x0: 34, x1: 72, distance: 13, height: 2.2, light: 0.8 },
    { x0: 72, x1: 130, distance: 13.5, height: 2.4, light: 0.75 },
  ],
  // From the underside of the pipes they hang under (tunnel pipe: centre 2.82, radius
  // 0.13; gallery pipe: centre 5.6, radius 0.16), at random spots along a stretch of each.
  drips: [
    { x: 3.4, y: 2.68, every: 2.6, span: 2.0 },
    { x: 8.1, y: 2.68, every: 3.4, span: 2.0 },
    { x: 13.8, y: 2.68, every: 2.2, span: 2.0 },
    { x: 21.2, y: 2.68, every: 3.0, span: 2.0 },
    { x: 26.5, y: 2.68, every: 2.8, span: 2.0 },
    // The gallery pipe (the main menu's view): three leaks wandering along it.
    { x: 40.0, y: 5.43, every: 3.6, span: 6.0 },
    { x: 46.0, y: 5.43, every: 3.0, span: 6.0 },
    { x: 52.0, y: 5.43, every: 4.2, span: 6.0 },
    { x: 65.4, y: 5.43, every: 3.6, span: 4.0 },
    { x: 90.4, y: 4.8, every: 3.0 },
  ],
};

/**
 * Story props for zone 1 (no collision). Tags are crisp and tallies plentiful down here;
 * both thin out higher up. The clock shows the stopped minute (STOPPED_CLOCK).
 */
export const INTAKE_STORY: ZoneStory = {
  tagWear: 0,
  tallyDensity: 1,
  clock: { x: 9.2, y: 2.05, z: -2.08 },
  tallies: [
    { x: 3.0, y: 1.0, z: -2.06, base: 17 },
    { x: 14.4, y: 1.2, z: -2.06, base: 23 },
    { x: 24.6, y: 0.9, z: -2.06, base: 12 },
    { x: 74.6, y: 1.1, z: -2.7, base: 9 },
  ],
  // A far runner with a lamp crosses a distant gantry to its spillway wheel, and stays.
  farRunners: [{ id: 'far-1', trigger: 44, points: [[38, 9.8, -26], [70.4, 9.8, -26]], speed: 2.0 }],
  foreground: [23.5, 52, 75.5, 99],
};
