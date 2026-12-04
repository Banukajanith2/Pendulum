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
}

/** A solid axis-aligned rectangle. `top` is the walkable surface. */
export interface Solid extends Rect {
  /** One-way: only blocks from above (ledges a ladder passes through). */
  oneWay?: boolean;
  /**
   * How the scene draws it: 'catwalk' stands on columns, 'gantry' hangs from rods above
   * (keeps the space under it clear), 'block' is a machine housing, 'wall' a bulkhead,
   * 'stone' a wet masonry floor or ledge, 'ceiling' a tunnel roof (frames the screen).
   */
  look?: 'catwalk' | 'gantry' | 'block' | 'wall' | 'stone' | 'ceiling';
}

/**
 * A gate that blocks the way until an interactable opens it (its `opens`). Closed it is
 * this rect; opening lifts it by `rise` over `openTime` seconds. It stays open.
 */
export interface Gate extends Rect {
  id: string;
  rise: number;
  openTime: number;
}

/**
 * Flood water. The level is a ratchet: it follows the furthest x the runner has reached
 * (keys [x, level], linear between them), so backing up never floods the runner.
 */
export interface WaterDef {
  keys: readonly (readonly [number, number])[];
}

/** Camera framing over a stretch of the level: tighter in tunnels, wider in halls. */
export interface CameraZone {
  x0: number;
  x1: number;
  distance: number;
  height: number;
  /** Ambient and shaft light multiplier (tunnels are darker; the lamp carries them). */
  light?: number;
}

/** A pipe that drips into the water (x, and the height the drops fall from). */
export interface Drip {
  x: number;
  y: number;
  /** Seconds between drops (each drop jitters around it). */
  every: number;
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
  /** A spillway lamp this object lights once used (a released spillway). */
  releases?: string;
  /** Valves: tag wear, 0 = crisp new brass, 1 = worn smooth. */
  wear?: number;
}

export interface Checkpoint {
  x: number;
  y: number;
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
  /** Climbing to (x, y) ends the zone. */
  exit?: { x: number; y: number };
  /** Control prompts shown the first time each control is needed (the tutorial). */
  hints?: Hint[];
}
