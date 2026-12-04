// Fixed simulation rate. All game logic advances in steps of FIXED_DT.
export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;

// A long frame (debugger pause, GC spike) is clamped to this before stepping,
// so the simulation never tries to catch up on seconds of lost time.
export const MAX_FRAME_TIME = 0.25;

// Hard cap on fixed steps per rendered frame, to avoid a spiral of death.
export const MAX_STEPS_PER_FRAME = 8;

export const MAX_PIXEL_RATIO = 2;
