import { PALETTE } from './palette';

/**
 * The runner's look: colors, proportions and lamp. Feel/tuning constants for movement
 * arrive in step 4 in their own file.
 */
export const RUNNER_LOOK = {
  coat: PALETTE.rust,
  /** Folded cuffs and the rolled collar show the coat's lighter, worn lining. */
  lining: 0xc0664c,
  /** Darker rust for seams, pockets and the placket. */
  seam: 0x7a2f22,
  trousers: PALETTE.dark,
  boots: PALETTE.black,
  gloves: PALETTE.mid,
  satchel: 0x2a2f35,
  strap: PALETTE.dark,
  /** The shadow inside the hood. No face, ever. */
  hoodShadow: PALETTE.black,

  /** Total height in world units (hood tip excluded). About 3.5 heads. */
  height: 1.25,
  /** How far the figure turns toward the camera from pure side-on (radians). */
  turnToCamera: 0.45,

  lampIntensity: 2.4,
  lampRange: 4.5,
  lampDecay: 2,
  rimStrength: 0.55,
  rimPower: 2.2,
};
