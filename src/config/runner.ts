import { PALETTE } from './palette';

/**
 * The runner's look: colors, proportions, idle pose and lamp. Movement feel constants
 * arrive in step 4 in their own file.
 */
export const RUNNER_LOOK = {
  coat: PALETTE.rust,
  /** Cape lining, cuffs and collar: the lighter, worn inside of the cloth. */
  lining: 0xc0664c,
  /** Darker rust for seams, the zipper line and the hood's inner shadow side. */
  seam: 0x7a2f22,
  /** The face: a void of shadow inside the hood. */
  faceVoid: PALETTE.black,
  /** Calm eyes in the void. Unlit, so they read even in the dark. */
  eyes: PALETTE.fog,
  gloves: PALETTE.dark,
  trousers: 0x121519,
  boots: PALETTE.black,
  belt: 0x2a2f35,
  tools: PALETTE.mid,

  /** Total height in world units, hood peak included. Head is about a third of it. */
  height: 1.33,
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
  /** Lantern arm: forward out of the cape's front opening, lantern clear of the body. */
  frontShoulder: { z: 0.9, x: -0.1 },
  frontElbow: 0.28,
  /** The other arm rests under the cape. */
  backShoulder: { z: 0.12, x: 0.05 },
  backElbow: 0.25,
  torsoLean: -0.04,
  /** Slightly down: looking ahead at the work, not at the sky. */
  headTilt: -0.08,
  hipFront: 0.14,
  hipBack: -0.12,
  kneeFront: -0.06,
  kneeBack: 0.1,
};
