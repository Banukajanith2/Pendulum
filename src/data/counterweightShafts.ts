import type { LevelData } from './level';
import type { CraneDef, LiftDef } from './machine';
import type { ZoneStory } from './story';

/**
 * Zone 3, the Counterweight Shafts: the first great vertical climb. Lifts on chains over
 * wheels, their counterweights, cranes over the drop; the camera looks up as you rise.
 * The climb doubles back on itself. Only the chase near the top is timed: the water
 * surges up the shaft and keeps climbing until you are out.
 *
 *  A  arrival (0–9.6), the service lift's cage at the bottom of the shaft
 *  S1 the lift (9.6–12.4): walk along the deck and it rises (see it)
 *     the counterweight (19–24): step onto the counterweight and walk on: it sinks, and the
 *     deck on the other side of the wheel rises. Ride DOWN to go up                  cp 25
 *  S2 the cranes: a worn valve opens the gate to the first crane's landing; a load that
 *     rises as you walk right (to 8.8), a ladder, then back left on
 *     a gantry to a load that rises as you walk left (to 15.6)                    cp 34, 30
 *  S3 the chase (from 15.6): the water surges and climbs. Up a ladder, along, then a second
 *     counterweight: ride it down toward the water to send its deck up, a ladder, out cp 18
 *  S4 the top (25): the spillway lever, a far lamp, the lift cage
 */

const lift = (o: Omit<LiftDef, 'kind' | 'ease' | 'thickness'> & { ease?: LiftDef['ease'] }): LiftDef => ({
  kind: 'lift',
  ease: 'linear',
  thickness: 0.35,
  ...o,
});

/** S1: the first lift, its range on its own deck (walk right to rise). */
export const SHAFT_LIFT: LiftDef = lift({
  id: 'lift-1',
  xa: 9.8,
  xb: 12.2,
  ease: 'smooth',
  x0: 9.6,
  x1: 12.4,
  low: 0,
  high: 3.6,
  floorY: -0.35,
  wheel: { x: 10.4, y: 7.6, z: -0.85, radius: 1.2 },
  counterTop: 6.0,
});

/**
 * A counterweight you stand on and the deck it balances, over one wheel. Its range spans
 * both: walking right, the counterweight sinks and the deck rises (by `rise`). The
 * counterweight starts flush with the ledge at `y`; the deck tops out `rise − 2.2` higher.
 */
function seesaw(id: string, wheelX: number, y: number, wheelY: number): LiftDef {
  const r = 1.2;
  const rise = 4.0;
  const cx = wheelX - r; // the counterweight hangs from the wheel's left edge
  return lift({
    id,
    xa: cx - 0.6,
    xb: wheelX + 3.0,
    x0: wheelX + 0.2,
    x1: wheelX + 3.0,
    low: y - 2.2,
    high: y - 2.2 + rise,
    floorY: -40, // over the drop: no crush gap under the deck
    wheel: { x: wheelX, y: wheelY, z: -0.85, radius: r },
    counterTop: y + 0.2,
    counter: { halfWidth: 0.6, height: 1.4 },
  });
}

export const SHAFT_SEESAW = seesaw('seesaw-1', 21.0, 3.6, 8.4);
export const CHASE_SEESAW = seesaw('seesaw-2', 32.6, 19.2, 23.2);

const crane = (o: Omit<CraneDef, 'kind' | 'ease' | 'thickness' | 'floorY'>): CraneDef => ({
  kind: 'crane',
  ease: 'smooth',
  thickness: 0.4,
  floorY: -40,
  ...o,
});

/** S2: the first load rises walking right; the second, after the switchback, walking left. */
export const SHAFT_CRANES: CraneDef[] = [
  crane({ id: 'crane-1', xa: 31.4, xb: 33.4, x0: 31.2, x1: 33.6, low: 5.4, high: 8.8, jib: { x: 36.6, y: 12.9, z: -1.7, mastBaseY: 8.8 } }),
  crane({ id: 'crane-2', xa: 21.6, xb: 19.2, x0: 19.0, x1: 21.8, low: 12.0, high: 15.6, jib: { x: 23.4, y: 17.9, z: -2.0, mastBaseY: 12.0 } }),
];

export const COUNTERWEIGHT_SHAFTS: LevelData = {
  name: 'The Counterweight Shafts',
  spawn: { x: 1.9, y: 0 },
  solids: [
    { x0: -40, x1: 0, bottom: -4, top: 60, look: 'wall' },
    // A + S1: the shaft floor, the lift's recess, the first ledge.
    { x0: 0, x1: 0.6, bottom: -3, top: 0, look: 'stone' },
    // The arrival lift's deck at rest (the cage is drawn by the scene), over its shaft.
    { x0: 0.6, x1: 3.2, bottom: -0.3, top: 0, look: 'hidden' },
    { x0: 3.2, x1: 9.6, bottom: -3, top: 0, look: 'stone' },
    { x0: 9.6, x1: 12.4, bottom: -0.65, top: -0.35, look: 'block' },
    { x0: 12.4, x1: 19.0, bottom: -3, top: 3.6, look: 'stone' },
    // The drop under the counterweights and cranes.
    { x0: 19.0, x1: 24.2, bottom: -4, top: -3, look: 'stone' },
    { x0: 24.2, x1: 31.0, bottom: -3, top: 5.4, look: 'stone' },
    { x0: 31.0, x1: 33.8, bottom: -4, top: -3, look: 'stone' },
    { x0: 33.8, x1: 38.4, bottom: -3, top: 8.8, look: 'stone' },
    // S2: the gantry back left, and the ledge the second crane reaches.
    { x0: 22.0, x1: 38.4, bottom: 11.7, top: 12.0, oneWay: true, look: 'gantry' },
    { x0: 11.0, x1: 18.8, bottom: 14.8, top: 15.6, look: 'stone' },
    // S3: the chase.
    { x0: 11.0, x1: 30.6, bottom: 18.9, top: 19.2, oneWay: true, look: 'gantry' },
    { x0: 35.8, x1: 42.4, bottom: 20.4, top: 21.0, look: 'stone' },
    // S4: the top.
    { x0: 30.0, x1: 52.0, bottom: 24.7, top: 25.0, oneWay: true, look: 'gantry' },
    { x0: 38.4, x1: 41.0, bottom: -3, top: 8.8, look: 'stone' },
    { x0: 52.0, x1: 90.0, bottom: -4, top: 60, look: 'wall' },
  ],
  ladders: [
    { x: 37.6, y0: 8.8, y1: 12.0 },
    { x: 12.4, y0: 15.6, y1: 19.2 },
    { x: 41.4, y0: 21.0, y1: 25.0 },
  ],
  interactables: [
    // The worn valve opens the barred gate onto the first crane's landing.
    { id: 'valve-3', type: 'valve', x: 27.6, y: 5.4, side: 1, opens: 'crane-gate', wear: 0.6 },
    { id: 'spill-3', type: 'lever', x: 46.2, y: 25.0, side: 1, releases: 'lamp-3', opens: 'cage-3' },
  ],
  gates: [
    // Too tall to jump: the crane is reached only through it.
    { id: 'crane-gate', x0: 30.3, x1: 30.8, bottom: 5.4, top: 8.2, rise: 2.7, openTime: 2.2, look: 'cage' },
    { id: 'cage-3', x0: 49.4, x1: 49.6, bottom: 25.0, top: 27.3, rise: 2.2, openTime: 1.6, look: 'cage' },
  ],
  machines: [SHAFT_LIFT, SHAFT_SEESAW, ...SHAFT_CRANES, CHASE_SEESAW],
  checkpoints: [
    { x: 1.9, y: 0 },
    { x: 25.0, y: 5.4 },
    { x: 34.2, y: 8.8 },
    // The switchback: these are reached walking left.
    { x: 30.0, y: 12.0, dir: -1, reach: 4 },
    { x: 18.6, y: 15.6, dir: -1, reach: 3 },
    { x: 41.4, y: 25.0 },
  ],
  lamps: [
    // The lamps lit so far, far below in the dark of the shaft.
    { id: 'lamp-1', x: 4, y: -30, z: -78, litAtStart: true },
    { id: 'lamp-2', x: 30, y: -16, z: -64 },
    { id: 'lamp-3', x: 58.6, y: 16.3, z: -40 },
  ],
  lifts: { arrival: { x0: 0.6, x1: 3.2, y: 0 }, departure: { x0: 49.5, x1: 52.0, y: 25.0 } },
  water: {
    // Low until the first ledge (the floor's checkpoint must stay dry), then up the shaft.
    keys: [
      [0, -0.6],
      [25, -0.3],
      [31, 1.0],
      [38, 2.6],
    ],
    // The chase: from the high ledge on, the water surges up the shaft and keeps coming.
    creep: [{ x0: 8, x1: 52, y0: 15.0, rate: 0.55, upTo: 23.5, surge: { to: 12.6, rate: 2.2 } }],
  },
  camera: [
    { x0: -10, x1: 60, y1: 2.5, distance: 13.5, height: 2.4, light: 0.6, climbLead: 0.8 },
    { x0: -10, x1: 60, y0: 2.5, y1: 7.5, distance: 14.5, height: 2.6, light: 0.65, climbLead: 1.4 },
    { x0: -10, x1: 60, y0: 7.5, y1: 14, distance: 15, height: 2.6, light: 0.7, climbLead: 1.6 },
    // The chase: framed low, so the water coming up the shaft stays in view.
    { x0: -10, x1: 60, y0: 14, y1: 24, distance: 16, height: 0.9, light: 0.75 },
    { x0: -10, x1: 60, y0: 24, distance: 15, height: 2.2, light: 0.85 },
  ],
  drips: [
    { x: 5.0, y: 9.0, every: 3.0 },
    { x: 16.5, y: 11.0, every: 2.6 },
    { x: 27.5, y: 11.0, every: 3.4 },
  ],
};

/** Tags worn smoother, the tallies thinner, the clock at 4:52 on the shaft wall. */
export const SHAFT_STORY: ZoneStory = {
  tagWear: 0.6,
  tallyDensity: 0.45,
  clock: { x: 15.6, y: 6.6, z: -2.9 },
  tallies: [
    { x: 4.2, y: 1.3, z: -2.9, base: 9 },
    { x: 27.0, y: 6.9, z: -2.9, base: 6 },
    { x: 15.0, y: 16.9, z: -2.9, base: 3 },
  ],
  farRunners: [{ id: 'far-3', trigger: 34, points: [[40, 15.4, -40], [58.05, 15.4, -40]], speed: 1.3 }],
  foreground: [7.5, 13.6, 54], // clear of the valves, gates, the spillway lever and the lift
};
