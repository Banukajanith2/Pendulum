/**
 * Level data types. Levels are plain data (no Three.js), shared by collision and by the
 * scene that builds visuals from them. The gameplay plane is z = 0; x is along the level,
 * y is up. Kept import-free so tests can use it.
 */

import type { MachineDef } from './machine';
import type { Hint, LampSlot } from './story';

/** An axis-aligned rectangle on the gameplay plane. */
export interface Rect {
  x0: number;
  x1: number;
  bottom: number;
  top: number;
  /** A hazard's death cause other than a crush (e.g. 'steam': no squash). */
  cause?: string;
}

/** A solid axis-aligned rectangle. `top` is the walkable surface. */
export interface Solid extends Rect {
  /** One-way: only blocks from above (ledges a ladder passes through). */
  oneWay?: boolean;
  /**
   * How the scene draws it: 'catwalk' stands on columns, 'gantry' hangs from rods above
   * (keeps the space under it clear), 'block' is a machine housing, 'wall' a bulkhead,
   * 'stone' a wet masonry floor or ledge, 'ceiling' a tunnel roof (frames the screen),
 * 'hidden' not drawn (something else stands there, e.g. a lift cage's deck).
   */
  look?: 'catwalk' | 'gantry' | 'block' | 'wall' | 'stone' | 'ceiling' | 'hidden';
}

/**
 * A gate that blocks the way until an interactable opens it (its `opens`). Closed it is
 * this rect; opening lifts it by `rise` over `openTime` seconds. It stays open.
 */
export interface Gate extends Rect {
  id: string;
  rise: number;
  openTime: number;
  /** 'sluice' (default): a deep slab; 'cage': a lift cage's barred door. */
  look?: 'sluice' | 'cage';
}

/**
 * Flood water. The level is a ratchet: it follows the furthest x the runner has reached
 * (keys [x, level], linear between them), so backing up never floods the runner.
 */
export interface WaterDef {
  keys: readonly (readonly [number, number])[];
  /**
   * Chase sections: while the runner is inside [x0, x1] (and below `upTo`, if set) the
   * water also climbs with time at `rate` (units/s), on top of the ratchet. Dying in a
   * chase puts the water back where it was at the last checkpoint.
   */
  creep?: readonly WaterCreep[];
}

export interface WaterCreep {
  x0: number;
  x1: number;
  /** Only while the runner is at least this high (climbs pass over the same x twice). */
  y0?: number;
  rate: number;
  /** The creep stops once the water reaches this height. */
  upTo?: number;
  /** The chase opens with the water surging up the shaft to `to` at `rate` (units/s). */
  surge?: { to: number; rate: number };
}

/** Camera framing over a stretch of the level: tighter in tunnels, wider in halls. */
export interface CameraZone {
  x0: number;
  x1: number;
  /** Optional height band (zones over the same x at different heights: a climb). */
  y0?: number;
  y1?: number;
  distance: number;
  height: number;
  /** Ambient and shaft light multiplier (tunnels are darker; the lamp carries them). */
  light?: number;
  /** Climbs: extra upward look-ahead while the runner climbs or rides upward. */
  climbLead?: number;
}

/** A pipe that drips into the water (x, and the height the drops fall from: the pipe's underside). */
export interface Drip {
  x: number;
  y: number;
  /** Seconds between drops (each drop jitters around it). */
  every: number;
  /** Each drop falls from a random x within ±span/2 of x (a leaky stretch of pipe). */
  span?: number;
}

/** A machine's solid part this fixed step, with how far it moved since the last one. */
export interface MovingSolid extends Solid {
  dx: number;
  dy: number;
  /** The machine it belongs to (for debug readouts). */
  machine: string;
}

export interface Ladder {
  x: number;
  /** Bottom and top of the climbable section (top = the surface you step onto). */
  y0: number;
  y1: number;
}

export type InteractType = 'lever' | 'valve' | 'crank';

/**
 * Something the runner operates with E. Each type has one authored animation, played
 * from one side: `side` is the direction the runner faces while using it (+1 = the
 * runner stands to its left, facing right).
 */
export interface Interactable {
  id: string;
  type: InteractType;
  x: number;
  /** Floor height it stands on. */
  y: number;
  side: 1 | -1;
  /** A gate this object opens once used (one-shots open it when they finish). */
  opens?: string;
  /** A steam vent (machine id) this object shuts off once used. */
  stops?: string;
  /** A spillway lamp this object lights once used (a released spillway). */
  releases?: string;
  /** Valves: tag wear, 0 = crisp new brass, 1 = worn smooth. */
  wear?: number;
}

/**
 * Checkpoints are reached in list order: a later one counts once the runner stands (or
 * climbs) at about its height and has passed its x going `dir` (default +1, rightward),
 * within `reach` of it (default: anywhere past it). Climbs that double back use dir −1.
 */
/** A lift cage at a landing: its deck spans x0–x1, its floor at y. */
export interface LiftStop {
  x0: number;
  x1: number;
  y: number;
}

export interface Checkpoint {
  x: number;
  y: number;
  dir?: 1 | -1;
  reach?: number;
}

export interface LevelData {
  spawn: Checkpoint;
  solids: Solid[];
  ladders: Ladder[];
  interactables: Interactable[];
  checkpoints: Checkpoint[];
  /** Position-driven machines (see src/machines/). */
  machines?: MachineDef[];
  gates?: Gate[];
  water?: WaterDef;
  camera?: CameraZone[];
  drips?: Drip[];
  /** The zone's name (menus, save slots). */
  name?: string;
  /** Spillway lamps: the lamp trail (lit state persists and is saved). */
  lamps?: LampSlot[];
  /** Climbing to (x, y) ends the zone (levels without a departure lift). */
  exit?: { x: number; y: number };
  /**
   * The service lift: the cage the zone opens in (it rises into place when you arrive from
   * the zone below), and the cage at its end: stepping in carries the runner up and out.
   */
  lifts?: { arrival?: LiftStop; departure?: LiftStop };
  /** Control prompts shown the first time each control is needed (the tutorial). */
  hints?: Hint[];
}
