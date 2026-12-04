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
