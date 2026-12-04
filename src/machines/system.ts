import type { MovingSolid, Rect } from '../data/level';
import type { MachineDef } from '../data/machine';
import type { ControlInput, RunnerController } from '../runner/controller';
import { machineBodies, type MachineBodies } from './bodies';
import { TUNING } from '../config/tuning';
import { cyclePhase, phaseAt as rangePhase, progressAt as rangeProgress } from './phase';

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
  /** World time (s), for timed vents and vents dying down; set before each update. */
  time = 0;
  /** Vents shut off (by their crank): id → time it was shut (−∞: already off on load). */
  readonly stopped = new Map<string, number>();

  constructor(defs: readonly MachineDef[], crushHeight: number, x: number) {
    this.crushHeight = crushHeight;
    this.states = defs.map((def) => {
      const phase = this.phaseAt(def, x);
      const u = this.progressAt(def, x);
      const bodies = def.inert ? { solids: [], hazards: [] } : machineBodies(def, phase, crushHeight);
      return { def, u, phase, prevU: u, prevPhase: phase, bodies };
    });
    this.snap(x);
  }

  /** Shuts a vent off for good (it dies down over TUNING.machines.ventShutTime). */
  stop(id: string, time: number): void {
    if (!this.stopped.has(id)) this.stopped.set(id, time);
  }

  /** A machine's phase with the runner at x: most follow x; vents may run steady or on a
   *  timer instead, and die down once shut. */
  phaseAt(def: MachineDef, x: number): number {
    if (def.kind !== 'vent') return rangePhase(def, x);
    let p = def.steady ? 1 : def.cycle ? cyclePhase(def.cycle, this.time) : rangePhase(def, x);
    const shut = this.stopped.get(def.id);
    if (shut !== undefined) {
      const k = Math.min(1, Math.max(0, (this.time - shut) / TUNING.machines.ventShutTime));
      p *= 1 - k * k * (3 - 2 * k);
    }
    return p;
  }

  private progressAt(def: MachineDef, x: number): number {
    return def.kind === 'vent' && (def.steady || def.cycle) ? 1 : rangeProgress(def, x);
  }

  /** Poses every machine for the runner at x; parts move from where they were. */
  update(x: number): void {
    this.movers.length = 0;
    this.hazards.length = 0;
    for (const s of this.states) {
      s.prevU = s.u;
      s.prevPhase = s.phase;
      s.u = this.progressAt(s.def, x);
      s.phase = this.phaseAt(s.def, x);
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
