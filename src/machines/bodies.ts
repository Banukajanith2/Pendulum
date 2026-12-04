import type { Rect, Solid } from '../data/level';
import type { LiftDef, MachineDef, PressDef } from '../data/machine';

/**
 * Pose functions of phase and the collision bodies they produce. Pure: the same phase
 * always gives the same pose, solids and hazards.
 */

export interface PressPose {
  /** Head bottom. */
  headBottom: number;
}

export interface LiftPose {
  deckTop: number;
  /** Counterweight top (where its chain ends). */
  counterTop: number;
}

export function pressPose(m: PressDef, phase: number): PressPose {
  return { headBottom: m.raised + (m.lowered - m.raised) * phase };
}

export function liftPose(m: LiftDef, phase: number): LiftPose {
  const rise = (m.high - m.low) * phase;
  return { deckTop: m.low + rise, counterTop: m.counterTop - rise };
}

export interface MachineBodies {
  /** Solid parts (stand on them, bump into them). Same count and order for every phase. */
  solids: Solid[];
  /** Lethal zones: overlapping one kills the runner. */
  hazards: Rect[];
}

/**
 * The crush zone between a moving part's underside and the floor below it: lethal only
 * once the gap is too low to stand in (`crushHeight` = body height + margin).
 */
function crushZone(x0: number, x1: number, floorY: number, underside: number, crushHeight: number): Rect[] {
  const gap = underside - floorY;
  return gap > 0 && gap < crushHeight ? [{ x0, x1, bottom: floorY, top: underside }] : [];
}

export function machineBodies(m: MachineDef, phase: number, crushHeight: number): MachineBodies {
  if (m.kind === 'press') {
    const { headBottom } = pressPose(m, phase);
    return {
      solids: [{ x0: m.x0, x1: m.x1, bottom: headBottom, top: headBottom + m.headHeight }],
      hazards: crushZone(m.x0, m.x1, m.floorY, headBottom, crushHeight),
    };
  }
  const { deckTop } = liftPose(m, phase);
  const bottom = deckTop - m.thickness;
  return {
    solids: [{ x0: m.x0, x1: m.x1, bottom, top: deckTop }],
    hazards: crushZone(m.x0, m.x1, m.floorY, bottom, crushHeight),
  };
}
