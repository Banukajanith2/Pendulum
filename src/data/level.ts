/**
 * Level data types. Levels are plain data (no Three.js), shared by collision and by the
 * scene that builds visuals from them. The gameplay plane is z = 0; x is along the level,
 * y is up. Kept import-free so tests can use it.
 */

import type { MachineDef } from './machine';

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
   * (keeps the space under it clear), 'block' is a machine housing, 'wall' a bulkhead.
   */
  look?: 'catwalk' | 'gantry' | 'block' | 'wall';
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
}
