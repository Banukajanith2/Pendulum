import { PALETTE } from './palette';

/**
 * The runner's look: colors, proportions, idle pose and lamp. Movement feel constants
 * arrive in step 4 in their own file.
 */
export const RUNNER_LOOK = {
  coat: PALETTE.rust,
  /** Folded cuffs, the rolled collar and the hood's rim show the lighter, worn lining. */
  lining: 0xc0664c,
  /** Darker rust for seams, pockets and the placket. */
  seam: 0x7a2f22,
  /** The face: a void of shadow inside the hood. */
  faceVoid: PALETTE.black,
  /** Calm eyes in the void. Unlit, so they read even in the dark. */
  eyes: PALETTE.fog,
  trousers: PALETTE.dark,
  boots: PALETTE.black,
  gloves: PALETTE.mid,
  satchel: 0x2a2f35,
  strap: PALETTE.dark,

  /** How far the figure turns toward the camera from pure side-on (radians). */
  turnToCamera: 0.45,

  lampIntensity: 2.4,
  lampRange: 4.5,
  lampDecay: 2,
  rimStrength: 0.55,
  rimPower: 2.2,

  /**
   * The hood's tail: a separate tapered tube on the head, following a Catmull-Rom curve.
   * Runner local space: +x is the facing direction, +y is up. All values are in units of
   * H (RUNNER_HEAD.height), measured from the crown (the top of the hood) at (0, 0).
   * Target path: reference/hood-target.png (the red line). It rises slightly from the
   * crown, arcs backward, then hangs down the back to about shoulder height, tip pointing
   * at the floor.
   */
  tail: {
    points: [
      [0, 0], // crown
      [-0.25, 0.1],
      [-0.45, -0.1],
      [-0.55, -0.45],
      [-0.55, -0.8], // tip
    ] as [number, number][],
    /** Radius where the tail leaves the crown; it narrows to a point at the tip. */
    /** Radius where the tail leaves the crown. Kept slim so the tail's outline hugs the
     *  path (a tube's outer edge sits one radius outside its centerline). */
    radius: 0.1,
    /** How the radius narrows: r(t) = radius·(1 − t)^taper. Below 1 stays fuller longer,
     *  so the hanging part stays visible down to shoulder height. */
    taper: 0.55,
    /**
     * A hidden filler tube along the same path pulled `pull` of the way toward the head
     * center, so the space between the dome and the tail is solid cloth (no gap under the
     * rise or behind the hanging part) while staying inside the tail's outline. Covers the
     * first `span` of the path; its radius narrows linearly to `endRadius` × radius.
     */
    filler: { pull: 0.2, radius: 0.2, span: 1.0, endRadius: 0.35 },
  },
};

/**
 * Head measurements (head-local space: origin at the neck pivot, +x facing, +y up).
 * The hood is a rounded dome from the neck ring up to the crown.
 */
export const RUNNER_HEAD = {
  /** Neck ring to crown. This is H for the tail. */
  height: 0.435,
  /** Crown height above the neck pivot. */
  crownY: 0.405,
  /** Where the crown sits along x (the dome is centered on the head axis). */
  crownX: 0,
  /** The dome's center height above the neck pivot (used to pull the tail filler in). */
  centerY: 0.2,
  /** The back of the hood at its widest: the "back plane" the tail must end behind. */
  backX: -0.215,
};

/** Idle pose (radians, rotation about z). Step 4 animates from here. */
export const RUNNER_IDLE = {
  /** Lantern held out in front, clear of the coat so the sleeve reads in silhouette. */
  armFront: 1.15,
  /** Swung slightly back so its cuff peeks out behind. */
  armBack: -0.3,
  torsoLean: -0.05,
  /** Slightly down: looking ahead at the work, not at the sky. */
  headTilt: -0.08,
  legFront: 0.16,
  legBack: -0.13,
};
