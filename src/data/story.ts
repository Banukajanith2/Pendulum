/**
 * Story data: the environmental storytelling props and systems, as plain data. Shared by
 * the simulation (lamps are saved state), the scenes (props) and tests.
 */

/** THE minute: every station clock in every zone is stopped here. */
export const STOPPED_CLOCK = { hour: 4, minute: 52 } as const;

/**
 * A spillway lamp. When its spillway is released it lights (with a soft warm flicker)
 * and stays lit. `litAtStart`: already lit when the player arrives (the first one).
 * `near`: hangs at the spillway on the playfield (a lantern prop); otherwise it is a
 * point of light in the far background.
 */
export interface LampSlot {
  id: string;
  x: number;
  y: number;
  z: number;
  litAtStart?: boolean;
  near?: boolean;
}

/**
 * A distant runner on a far layer: starts walking once the player gets past `trigger`
 * (furthest x), follows the points, and stays at the spillway wheel at the end.
 */
export interface FarRunner {
  id: string;
  trigger: number;
  points: readonly (readonly [number, number, number])[];
  /** Walking speed (units/s). */
  speed: number;
}

/** A chalk tally on a wall: `base` marks, scaled by the zone's tally density. */
export interface Tally {
  x: number;
  y: number;
  z: number;
  base: number;
}

/**
 * A control prompt: shown near (x, y) until the player does `action` there. A `freeze`
 * tip instead stops the runner for that many seconds the first time they get near,
 * shows its text (no keys) meanwhile, and is then done for good.
 */
export interface Hint {
  id: string;
  x: number;
  y: number;
  /** How close (x) the runner must be for it to show. */
  range: number;
  keys: readonly string[];
  label: string;
  action?: 'left' | 'right' | 'up' | 'down' | 'jump' | 'run' | 'interact';
  freeze?: number;
}

/** Per-zone storytelling: how worn the tags are, how many shifts were survived here. */
export interface ZoneStory {
  /** Valve tag wear, 0 = crisp brass, 1 = worn smooth (later zones). */
  tagWear: number;
  /** Multiplier on tally counts (they thin out toward the top). */
  tallyDensity: number;
  clock?: { x: number; y: number; z: number };
  tallies: Tally[];
  farRunners: FarRunner[];
  /** Near-black foreground pillars (x). */
  foreground: readonly number[];
}
