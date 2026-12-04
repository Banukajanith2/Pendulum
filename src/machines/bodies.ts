import type { Rect, Solid } from '../data/level';
import { TUNING } from '../config/tuning';
import type { CraneDef, LiftDef, MachineDef, PistonDef, PressDef, VentDef } from '../data/machine';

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

export function pistonTop(m: PistonDef, phase: number): number {
  return m.from + (m.to - m.from) * phase;
}

/** The jet's reach from the nozzle (0 = off). */
export function ventJet(m: VentDef, phase: number): number {
  return m.length * phase;
}

export function craneTop(m: CraneDef, phase: number): number {
  return m.low + (m.high - m.low) * phase;
}

/** Where a lift's counterweight block sits (centre x) and its top, for a phase. */
export function counterRect(m: LiftDef, phase: number): Rect | null {
  if (!m.counter) return null;
  const cx = m.wheel.x - m.wheel.radius;
  const top = liftPose(m, phase).counterTop - 0.2; // under its eye and shackle
  return { x0: cx - m.counter.halfWidth, x1: cx + m.counter.halfWidth, bottom: top - m.counter.height, top };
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
  if (m.kind === 'piston') {
    return { solids: [{ x0: m.x0, x1: m.x1, bottom: m.baseY, top: pistonTop(m, phase) }], hazards: [] };
  }
  if (m.kind === 'vent') {
    const jet = ventJet(m, phase);
    if (jet < TUNING.machines.minJet) return { solids: [], hazards: [] };
    // A little narrower than the grate: grazing its edge is not a death.
    const x0 = m.x0 + 0.08;
    const x1 = m.x1 - 0.08;
    return { solids: [], hazards: [m.dir > 0 ? { x0, x1, bottom: m.y, top: m.y + jet, cause: 'steam' } : { x0, x1, bottom: m.y - jet, top: m.y, cause: 'steam' }] };
  }
  if (m.kind === 'crane') {
    const top = craneTop(m, phase);
    const bottom = top - m.thickness;
    return { solids: [{ x0: m.x0, x1: m.x1, bottom, top }], hazards: crushZone(m.x0, m.x1, m.floorY, bottom, crushHeight) };
  }
  const { deckTop } = liftPose(m, phase);
  const bottom = deckTop - m.thickness;
  const solids: Solid[] = [{ x0: m.x0, x1: m.x1, bottom, top: deckTop }];
  const c = counterRect(m, phase);
  if (c) solids.push(c);
  return { solids, hazards: crushZone(m.x0, m.x1, m.floorY, bottom, crushHeight) };
}
