/**
 * Machine definitions: plain data, no Three.js, so collision, tests and visuals share them.
 *
 * Every machine is position-driven: with the runner at x, its raw progress is
 *   u = clamp((x − xa) / (xb − xa), 0, 1)
 * and its phase is the authored easing curve applied to u. The machine's pose, solids and
 * hazards are pure functions of phase. Walking back rewinds it; nothing accumulates.
 */

/** Named easing curves. */
export type EaseName = 'linear' | 'smooth' | 'smoother' | 'in' | 'out';

/**
 * An authored easing curve: a named curve, or keyframes [u, phase] sorted by u, joined by a
 * monotone cubic (no overshoot, so increasing keys give an increasing curve).
 */
export type Ease = EaseName | readonly (readonly [number, number])[];

export interface MachineBase {
  id: string;
  /** Scrub range: phase 0 with the runner at xa, 1 at xb. xb < xa is driven walking left. */
  xa: number;
  xb: number;
  ease: Ease;
  /** Scenery only: it moves with the runner but has no solids or hazards (a demonstration). */
  inert?: boolean;
}

/** A closed drive chain around two sprockets (centres a and b), the steps-driven cue. */
export interface DriveLoop {
  a: readonly [number, number];
  b: readonly [number, number];
  z: number;
  radius: number;
}

/**
 * Hydraulic press: a heavy head on two rams, between `raised` and `lowered` (head bottom
 * at phase 0 and 1). The head is solid; the gap under it is lethal once it is too low to
 * stand in. Its drive chain moves one unit per unit the runner walks in the range.
 */
export interface PressDef extends MachineBase {
  kind: 'press';
  /** Head span in x and its height. `raised`/`lowered` are the head bottom at phase 0 / 1
   *  (a press may rise with phase: then `lowered` > `raised`). */
  x0: number;
  x1: number;
  headHeight: number;
  raised: number;
  lowered: number;
  /** Floor under the head (the crush zone is between it and the head). */
  floorY: number;
  /** Visual depth of the whole press (0 = on the gameplay plane; behind it for scenery). */
  z?: number;
  /** Underside of the beam the rams hang from (visual). */
  housingY: number;
  drive: DriveLoop[];
}

/**
 * Counterweight lift: a deck between `low` and `high` (deck top at phase 0 and 1), hung by
 * a chain over a pulley wheel to a counterweight that falls as the deck rises. The deck
 * chain hangs from the wheel's right edge, the counterweight from its left edge.
 */
export interface LiftDef extends MachineBase {
  kind: 'lift';
  x0: number;
  x1: number;
  thickness: number;
  low: number;
  high: number;
  /** Floor under the deck (the crush zone is between it and the deck). */
  floorY: number;
  /** Pulley wheel centre and radius, in the x-y plane at depth z. */
  wheel: { x: number; y: number; z: number; radius: number };
  /** Counterweight top at phase 0 (it falls by the deck's rise). */
  counterTop: number;
}

export type MachineDef = PressDef | LiftDef;
