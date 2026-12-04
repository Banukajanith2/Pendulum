import { PALETTE } from './palette';

/**
 * The runner's look: colors, proportions, idle pose and lamp. Movement feel constants
 * arrive in step 4 in their own file.
 */
export const RUNNER_LOOK = {
  coat: PALETTE.rust,
  /** Folded cuffs, collar and the inside of the open coat show the lighter, worn lining. */
  lining: 0xc0664c,
  /** Darker rust for seams, pockets and the hood rim's shadow side. */
  seam: 0x7a2f22,
  skin: PALETTE.skin,
  trousers: PALETTE.dark,
  boots: PALETTE.black,
  belt: 0x2a2f35,
  satchel: 0x2a2f35,
  strap: PALETTE.dark,

  /** Total height in world units. The head (with hood) is about a third of it. */
  height: 1.25,
  /** How far the figure turns toward the camera from pure side-on (radians). */
  turnToCamera: 0.45,

  lampIntensity: 2.4,
  lampRange: 4.5,
  lampDecay: 2,
  rimStrength: 0.55,
  rimPower: 2.2,
};

/** Idle pose joint angles (radians). Step 4 animates from here. */
export const RUNNER_IDLE = {
  /** Lantern arm: forward and slightly bent, lantern clear of the coat. */
  /** x < 0 angles the arm out from the body, so from the front it reads as an arm. */
  frontShoulder: { z: 0.9, x: -0.28 },
  frontElbow: 0.28,
  /** Strap arm: forearm across the body so the hand grips the strap just above the belt. */
  backShoulder: { z: 0.08, x: -0.3 },
  backElbow: 1.2,
  torsoLean: -0.04,
  /** Slightly down: looking ahead at the work, not at the sky. */
  headTilt: -0.12,
  hipFront: 0.14,
  hipBack: -0.12,
  kneeFront: -0.06,
  kneeBack: 0.1,
};
