import { TUNING } from '../config/tuning';
import type { InteractType } from '../data/level';

/**
 * Interaction animations. Each object type has ONE authored animation, defined in the
 * runner's facing frame: the runner's feet at the origin, facing +x, the object's base at
 * (+standOff, 0). Because the runner always uses an object from its own side and anchor,
 * the same animation plays no matter where the runner started. Pure data and math, so it
 * is testable and shared by the controller (timing), the animator (poses) and the scene
 * (moving the object).
 */

/** A hand target relative to the runner's feet, in the facing frame. */
export interface Grip {
  dx: number;
  dy: number;
}

export interface InteractPose {
  torso: number;
  head: number;
  bodyY: number;
  legFront: number;
  legBack: number;
  kneeFront: number;
  kneeBack: number;
  /** Lantern-hand target, and the other hand's (null = rests at the side). */
  front: Grip;
  back: Grip | null;
}

export interface InteractDef {
  /** Distance from the object's base to where the runner stands. */
  standOff: number;
  /** Held until released (lever), or a one-shot that ends by itself. */
  hold: boolean;
  /** One-shot length (s). For held interactions, the time to reach the held state. */
  duration: number;
  /**
   * The object's animated value at clip time t (s), in the facing frame: the lever's
   * tilt toward the runner, or the wheel/crank rotation (positive = counterclockwise as
   * seen with the runner on the left).
   */
  value(t: number): number;
  /** The runner's pose at clip time t. */
  pose(t: number): InteractPose;
}

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

const LEVER = TUNING.interact.lever;
const VALVE = TUNING.interact.valve;
const CRANK = TUNING.interact.crank;

/** Lever: lean back and pull the handle toward you, then hold it there. */
const lever: InteractDef = {
  standOff: LEVER.standOff,
  hold: true,
  duration: LEVER.pullTime,
  value: (t) => LEVER.pull * smooth(t / LEVER.pullTime),
  pose(t) {
    const k = smooth(t / LEVER.pullTime);
    const angle = this.value(t);
    // The handle tilts toward the runner (−x in the facing frame).
    const grip = {
      dx: LEVER.standOff - Math.sin(angle) * LEVER.gripHeight,
      dy: LEVER.pivotY + Math.cos(angle) * LEVER.gripHeight,
    };
    const brace = 0.03 * Math.sin(t * 2.2) * k;
    return {
      // Reach forward for the upright handle, then lean back as it comes toward you.
      torso: -0.14 + 0.34 * k + brace,
      head: 0.05,
      bodyY: -0.03 * k,
      legFront: 0.2 + 0.18 * k,
      legBack: -0.12 - 0.18 * k,
      kneeFront: -0.08,
      kneeBack: -0.15 - 0.1 * k,
      front: grip,
      back: { dx: grip.dx, dy: grip.dy - 0.03 },
    };
  },
};

/** Valve wheel: both hands on the near rim, turning it hand over hand for a full turn. */
const valve: InteractDef = {
  standOff: VALVE.standOff,
  hold: false,
  duration: VALVE.duration,
  value: (t) => VALVE.turns * Math.PI * 2 * smooth(t / VALVE.duration),
  pose(t) {
    const rot = this.value(t);
    // Hands ride the rim through `regrip` radians, then let go and grab again.
    const ride = rot % VALVE.regrip;
    const cx = VALVE.standOff;
    const cy = VALVE.centerY;
    const rim = (a: number): Grip => ({ dx: cx + Math.cos(a) * VALVE.radius, dy: cy + Math.sin(a) * VALVE.radius });
    // The near side of the wheel faces the runner (angle π); the turn pulls the top toward them.
    const front = rim(Math.PI - 0.75 + ride);
    const back = rim(Math.PI + 0.35 + ride);
    const effort = Math.sin(ride / VALVE.regrip * Math.PI);
    return {
      torso: -0.06 + 0.07 * effort,
      head: -0.06,
      bodyY: -0.02 - 0.015 * effort,
      legFront: 0.22,
      legBack: -0.18,
      kneeFront: -0.15,
      kneeBack: -0.2,
      front,
      back,
    };
  },
};

/** Gear crank: one hand turns the crank handle in circles, the lantern hand steadies the box. */
const crank: InteractDef = {
  standOff: CRANK.standOff,
  hold: false,
  duration: CRANK.duration,
  value(t) {
    // Ease in and out of the turning so it doesn't start or stop dead.
    const u = t / CRANK.duration;
    const ramp = 0.15;
    const speed = 1 / (1 - ramp);
    let p: number;
    if (u < ramp) p = (speed * u * u) / (2 * ramp);
    else if (u > 1 - ramp) p = 1 - (speed * (1 - u) * (1 - u)) / (2 * ramp);
    else p = speed * (u - ramp / 2);
    return CRANK.turns * Math.PI * 2 * Math.min(1, Math.max(0, p));
  },
  pose(t) {
    const a = this.value(t);
    // The handle circles the axle; the crank arm starts pointing at the runner (angle π).
    const handle: Grip = {
      dx: CRANK.standOff + Math.cos(Math.PI + a) * CRANK.armLength,
      dy: CRANK.axleY + Math.sin(Math.PI + a) * CRANK.armLength,
    };
    const push = Math.cos(Math.PI + a); // −1 handle near the runner, +1 far
    return {
      // Lean into the far half of each turn.
      torso: -0.1 - 0.08 * push,
      head: -0.12,
      bodyY: -0.04,
      legFront: 0.25 + 0.05 * push,
      legBack: -0.2,
      kneeFront: -0.25,
      kneeBack: -0.25,
      // The crank hand is the back arm; the lantern hand rests on the gearbox top.
      back: handle,
      front: { dx: CRANK.standOff - 0.1, dy: CRANK.axleY + 0.24 },
    };
  },
};

export const INTERACTIONS: Record<InteractType, InteractDef> = { lever, valve, crank };
