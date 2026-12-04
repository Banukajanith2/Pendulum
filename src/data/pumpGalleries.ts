import type { LevelData } from './level';
import type { PistonDef, PressDef, VentDef } from './machine';
import type { ZoneStory } from './story';

/**
 * Zone 2, the Pump Galleries: long halls of pumps and steam above the flood. The space
 * opens up, a colossal gear shows through the haze, and this zone teaches the mechanic
 * itself: stepping forward advances a machine, stepping back rewinds it.
 *
 *  A  arrival (0–10): the service lift's cage, the stopped clock, tallies
 *  S1 vent hall (10–40): lethal steam from iron floor vents, each shut by the crank before
 *     it; a vent in a pit that blows on a timer (time the jump); a tagged valve opens the
 *     bulkhead                                                                            cp 34
 *  S2 pump row (40–50): four pump pistons. Walking along one moves it: two sink as you
 *     walk on, two rise. The third sinks under the water at its far end: the next one is
 *     only in reach from its high back end (step back to rewind it)                        cp 51
 *  S3 the press well (64–78): a pump piston that rises walking right, then a press head
 *     that rises walking LEFT (two machines, opposite directions) to a ledge, a ladder to
 *     the high gantry                                                                       cp 66.5
 *  S4 the spillway (78–97): hold the spillway lever: far off, water rushes away and a lamp
 *     lights where another runner stopped. The lift cage opens: the exit.
 */

const vent = (id: string, x: number, y: number, length: number, xa: number, xb: number): VentDef => ({
  kind: 'vent',
  id,
  xa,
  xb,
  ease: 'smooth',
  x0: x - 0.4,
  x1: x + 0.4,
  y,
  dir: 1,
  length,
});

/**
 * S1: the iron floor vents blow steadily (lethal) until the crank before each one shuts
 * it; the vent in the pit blows on a timer, so the jump over it is timed.
 */
export const PUMP_VENTS: VentDef[] = [
  { ...vent('vent-1', 16.0, 0, 3.6, 15.35, 13.0), steady: true },
  { ...vent('vent-2', 22.8, -0.55, 4.2, 21.45, 19.4), cycle: { on: 1.6, off: 1.5, ramp: 0.25 } },
  { ...vent('vent-3', 28.2, 0, 3.6, 27.55, 25.2), steady: true },
];

const piston = (id: string, x0: number, x1: number, from: number, to: number, ease: PistonDef['ease']): PistonDef => ({
  kind: 'piston',
  id,
  // Each pump runs over its own head: walking along it moves it.
  xa: x0 + 0.1,
  xb: x1 - 0.1,
  ease,
  x0,
  x1,
  from,
  to,
  baseY: -3,
  flywheel: 0.55,
});

/** S2: the pump row. Sink, rise, sink (under the water at its far end), rise. */
export const PUMP_ROW: PistonDef[] = [
  piston('pump-1', 40.6, 42.2, 0.3, -1.3, 'smooth'),
  piston('pump-2', 43.0, 44.6, -0.65, 0.95, 'smooth'),
  // Stays high over its back half, then sinks fast: the next pump is reached from back here.
  piston('pump-3', 45.4, 47.0, 1.75, -1.45, [
    [0, 0],
    [0.55, 0.06],
    [1, 1],
  ]),
  piston('pump-4', 47.3, 48.9, 1.45, 2.0, 'smooth'),
];

/** S3: the press well. A pump rising walking right, then a press head rising walking left. */
// Flush with the floor at its near end; it tops out low enough that jumping off it (even
// with its rise added) can't reach the ledge: only the press can.
export const WELL_PUMP: PistonDef = { ...piston('well-pump', 70.0, 71.6, 2.0, 2.8, 'linear'), xa: 70.0, xb: 71.6, flywheel: 0.7 };

export const WELL_PRESS: PressDef = {
  kind: 'press',
  id: 'well-press',
  xa: 75.0, // phase 0 at its right end: the head low
  xb: 72.2, // phase 1 at its left end: the head high
  ease: 'smooth',
  x0: 72.2,
  x1: 75.0,
  headHeight: 0.45,
  raised: 1.95, // head bottom at phase 0 (top 2.4)
  lowered: 3.25, // head bottom at phase 1 (top 3.7)
  floorY: -3, // over the flooded well: never a crush gap
  housingY: 7.2,
  drive: [{ a: [75.75, 2.3], b: [75.75, 7.6], z: -0.8, radius: 0.16 }],
};

export const PUMP_GALLERIES: LevelData = {
  name: 'The Pump Galleries',
  spawn: { x: 1.9, y: 0 },
  solids: [
    { x0: -40, x1: 0, bottom: -4, top: 30, look: 'wall' },
    // A + S1: the arrival floor and the vent hall.
    { x0: 0, x1: 0.6, bottom: -3, top: 0, look: 'stone' },
    // The arrival lift's deck at rest (the cage is drawn by the scene), over its shaft.
    { x0: 0.6, x1: 3.2, bottom: -0.3, top: 0, look: 'hidden' },
    { x0: 3.2, x1: 22.1, bottom: -3, top: 0, look: 'stone' },
    { x0: 22.1, x1: 23.5, bottom: -4, top: -3, look: 'stone' }, // the vent pit: hop it
    { x0: 23.5, x1: 40, bottom: -3, top: 0, look: 'stone' },
    // The bulkhead over the gate (the gate fills its doorway).
    { x0: 32.5, x1: 33.5, bottom: 3.4, top: 12, look: 'wall' },
    // S2: the pump trough, the far ledge.
    { x0: 40, x1: 49.7, bottom: -4, top: -3, look: 'stone' },
    { x0: 49.7, x1: 70, bottom: -3, top: 2.0, look: 'stone' },
    // S3: the press well, the dead end behind the press, the ledge above.
    { x0: 70, x1: 76.0, bottom: -4, top: -3, look: 'stone' },
    { x0: 76.0, x1: 78, bottom: -4, top: 7.9, look: 'wall' },
    { x0: 63, x1: 71.2, bottom: 4.3, top: 4.6, look: 'gantry' },
    // S4: the high gantry to the spillway and the lift.
    { x0: 62, x1: 97, bottom: 8.1, top: 8.4, oneWay: true, look: 'gantry' },
    { x0: 97, x1: 140, bottom: -4, top: 30, look: 'wall' },
  ],
  ladders: [{ x: 64.0, y0: 4.6, y1: 8.4 }],
  interactables: [
    // A crank a few steps before each iron vent shuts its steam off.
    { id: 'crank-v1', type: 'crank', x: 12.8, y: 0, side: 1, stops: 'vent-1' },
    { id: 'crank-v3', type: 'crank', x: 25.2, y: 0, side: 1, stops: 'vent-3' },
    { id: 'valve-2', type: 'valve', x: 30.6, y: 0, side: 1, opens: 'bulkhead', wear: 0.35 },
    { id: 'spill-2', type: 'lever', x: 88.6, y: 8.4, side: 1, releases: 'lamp-2', opens: 'cage-2' },
  ],
  gates: [
    { id: 'bulkhead', x0: 32.8, x1: 33.2, bottom: 0, top: 3.4, rise: 3.1, openTime: 2.6 },
    // The lift cage's door: opens with the spillway.
    { id: 'cage-2', x0: 92.4, x1: 92.6, bottom: 8.4, top: 10.7, rise: 2.2, openTime: 1.6, look: 'cage' },
  ],
  machines: [...PUMP_VENTS, ...PUMP_ROW, WELL_PUMP, WELL_PRESS],
  checkpoints: [
    { x: 1.9, y: 0 },
    { x: 18.6, y: 0 }, // past the first vent
    { x: 24.0, y: 0 }, // over the pit
    { x: 34.2, y: 0 },
    { x: 51.0, y: 2.0 },
    { x: 66.5, y: 8.4 },
  ],
  // The lamps: the first one (zone 1) far below behind; this zone's spillway lamp far off.
  lamps: [
    { id: 'lamp-1', x: -14, y: -9, z: -60, litAtStart: true },
    { id: 'lamp-2', x: 76.0, y: 5.3, z: -42 }, // seen from the lever between the well wall and the sluice pier
  ],
  // The first lever the player holds: stop them a moment before it and say so.
  hints: [{ id: 'hold-lever', x: 86.9, y: 8.4, range: 0.3, keys: ['E'], label: 'Hold until the water runs', freeze: 1.5 }],
  lifts: { arrival: { x0: 0.6, x1: 3.2, y: 0 }, departure: { x0: 92.5, x1: 95.4, y: 8.4 } },
  water: {
    keys: [
      [0, -0.55],
      [50, -0.45],
      [97, -0.3],
    ],
  },
  camera: [
    { x0: -10, x1: 12, distance: 12.5, height: 2.2, light: 0.7 },
    { x0: 12, x1: 40, distance: 14.5, height: 2.4, light: 0.85 },
    { x0: 40, x1: 62, distance: 14.5, height: 2.0, light: 0.8 },
    { x0: 62, x1: 80, y1: 6, distance: 15.5, height: 2.6, light: 0.75, climbLead: 1.2 },
    { x0: 62, x1: 120, distance: 15, height: 2.4, light: 0.85 },
  ],
  drips: [
    { x: 6.2, y: 6.5, every: 3.4 },
    { x: 44.2, y: 7.8, every: 2.8 },
    { x: 58.0, y: 7.8, every: 3.6 },
    { x: 73.9, y: 7.0, every: 3.0 },
  ],
};

/** Story props: tags a little worn, fewer tallies than below, the clock at 4:52. */
export const PUMP_STORY: ZoneStory = {
  tagWear: 0.35,
  tallyDensity: 0.7,
  clock: { x: 7.4, y: 3.1, z: -2.9 },
  tallies: [
    { x: 3.6, y: 1.1, z: -2.9, base: 14 },
    { x: 36.6, y: 1.2, z: -2.9, base: 10 },
    { x: 66.0, y: 2.9, z: -2.9, base: 6 },
  ],
  // Another runner crosses the far hall to a spillway wheel and stays: their lamp lights
  // when this zone's spillway is released.
  farRunners: [{ id: 'far-2', trigger: 60, points: [[52, 4.4, -42], [75.45, 4.4, -42]], speed: 1.5 }],
  foreground: [9.0, 19.2, 56.5, 82.5], // clear of the cranks, the valve and the pit
};
