/**
 * Level data types. Levels are plain data (no Three.js), shared by collision and by the
 * scene that builds visuals from them. The gameplay plane is z = 0; x is along the level,
 * y is up. Kept import-free so tests can use it.
 */

/** A solid axis-aligned rectangle. `top` is the walkable surface. */
export interface Solid {
  x0: number;
  x1: number;
  bottom: number;
  top: number;
  /** One-way: only blocks from above (ledges a ladder passes through). */
  oneWay?: boolean;
  /** How the scene draws it. */
  look?: 'catwalk' | 'block' | 'wall';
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
}
