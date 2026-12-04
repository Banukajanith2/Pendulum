import type { MovingSolid, Rect } from '../data/level';
import type { MachineDef } from '../data/machine';
import type { ControlInput, RunnerController } from '../runner/controller';
import { machineBodies, type MachineBodies } from './bodies';
import { phaseAt as rangePhase, progressAt as rangeProgress } from './phase';

/** Ambient steam stands at full blow; every other machine follows the runner's x. */
const steady = (def: MachineDef): boolean => def.kind === 'vent' && !!def.ambient;
const phaseAt = (def: MachineDef, x: number): number => (steady(def) ? 1 : rangePhase(def, x));
const progressAt = (def: MachineDef, x: number): number => (steady(def) ? 1 : rangeProgress(def, x));

export interface MachineState {
  def: MachineDef;
  /** Raw progress through the scrub range (drives the steps-driven chain). */
  u: number;
  phase: number;
  /** Last fixed step's values, for render interpolation. */
  prevU: number;
  prevPhase: number;
  bodies: MachineBodies;
}

/**
 * Runs a level's machines from the runner's x. Each fixed step, after the runner moves,
 * `update(x)` recomputes every phase, and the solid parts' motion since the last step
 * (dx, dy) becomes their velocity: the controller carries a runner standing on them.
 * Deterministic and reversible: no state but the last step's bodies (for the motion).
 */
export class MachineSystem {
  readonly states: MachineState[];
  /** Solid parts this step with their motion, and the lethal zones. */
  movers: MovingSolid[] = [];
  hazards: Rect[] = [];
  readonly crushHeight: number;

  constructor(defs: readonly MachineDef[], crushHeight: number, x: number) {
    this.crushHeight = crushHeight;
    this.states = defs.map((def) => {
      const phase = phaseAt(def, x);
      const u = progressAt(def, x);
      const bodies = def.inert ? { solids: [], hazards: [] } : machineBodies(def, phase, crushHeight);
      return { def, u, phase, prevU: u, prevPhase: phase, bodies };
    });
    this.snap(x);
  }

  /** Poses every machine for the runner at x; parts move from where they were. */
  update(x: number): void {
    this.movers.length = 0;
    this.hazards.length = 0;
    for (const s of this.states) {
      s.prevU = s.u;
      s.prevPhase = s.phase;
      s.u = progressAt(s.def, x);
      s.phase = phaseAt(s.def, x);
      const before = s.bodies;
      s.bodies = s.def.inert ? { solids: [], hazards: [] } : machineBodies(s.def, s.phase, this.crushHeight);
      s.bodies.solids.forEach((b, i) => {
        const p = before.solids[i]!;
        this.movers.push({ ...b, dx: b.x0 - p.x0, dy: b.top - p.top, machine: s.def.id });
      });
      this.hazards.push(...s.bodies.hazards);
    }
  }

  /** Poses every machine for x with no motion (start, respawn, teleport). */
  snap(x: number): void {
    this.update(x);
    for (const s of this.states) {
      s.prevU = s.u;
      s.prevPhase = s.phase;
    }
    for (const m of this.movers) m.dx = m.dy = 0;
  }

  /** One fixed step of runner + machines, in the order the game uses. */
  step(c: RunnerController, dt: number, input: ControlInput): void {
    const wasDead = c.mode === 'dead';
    c.update(dt, input);
    if (wasDead && c.mode !== 'dead') this.snap(c.x); // respawned: machines jump, nobody rides
    else this.update(c.x);
    c.applyMachines(this.movers, this.hazards);
  }
}
