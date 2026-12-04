import { PALETTE } from './palette';

/**
 * Tuning values for the atmosphere. Everything that sets the mood lives here
 * so it can be adjusted by eye without touching shader code.
 */

/** Distance fog: nothing until `start`, then exponential toward the fog color. */
export const FOG = {
  start: 11,
  density: 0.048,
  /** Height fog: below this world y, mist thickens toward the (dark) low fog color. */
  heightTop: -0.6,
  heightDensity: 0.2,
  /**
   * Above the height-fog line, fog never takes a color darker than the gradient at this
   * slope: looking DOWN from a high gantry, walls and machines should fade to the same
   * light haze as from the floor. Only the depths below the line fog dark.
   */
  minSlopeAbove: -0.15,
};

/**
 * Fog and backdrop color as a function of the view ray's slope (tan of elevation).
 * The camera sees roughly -0.35 (bottom of screen) to +0.28 (top). Objects fade into
 * exactly the backdrop color behind them because both use this same function.
 * Must be sorted by slope.
 */
export const FOG_GRADIENT: readonly { slope: number; color: number }[] = [
  { slope: -0.34, color: PALETTE.black },
  { slope: -0.24, color: PALETTE.dark },
  { slope: -0.15, color: PALETTE.light },
  { slope: -0.07, color: PALETTE.pale },
  { slope: 0.0, color: PALETTE.fog },
  { slope: 0.1, color: PALETTE.fog },
  { slope: 0.22, color: PALETTE.pale },
  { slope: 0.34, color: PALETTE.light },
];

/** Low-frequency haze drifting across the backdrop (multiplier amplitude). */
export const HAZE = {
  amount: 0.05,
  scale: 2.2,
  drift: 0.006,
};

/** Final post pass. */
export const GRADE = {
  /** 0 = leave greys alone, 1 = snap every grey to the palette ramp tint. */
  strength: 0.7,
  /** Warmth (sRGB red minus blue) above which a pixel keeps its own color (amber light). */
  keepWarmLow: 0.0,
  keepWarmHigh: 0.08,
  /** Gentle S-curve. 0 = none. */
  contrast: 0.12,
  vignette: 0.55,
  vignetteInner: 0.25,
  vignetteOuter: 1.05,
  grain: 0.045,
};

export const LIGHTS = {
  ambientSky: PALETTE.pale,
  ambientGround: PALETTE.black,
  ambient: 1.1,
  shaftColor: PALETTE.fog,
  shaft: 1.6,
  // The only amber light source is the runner's lamp (see config/runner.ts).
  // World lamps are glow only: emissive bulb plus halos.
};
