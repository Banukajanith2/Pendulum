import { TUNING, type Tuning } from '../config/tuning';
import type { LevelData } from '../data/level';
import { MachineSystem } from '../machines/system';
import { RunnerController, type ControlInput, type Interaction } from '../runner/controller';
import { GateSystem } from './gates';
import { WaterRatchet } from './water';

/**
 * Everything in a level that simulates, stepped in one fixed order:
 *   runner (moves, collides with last step's parts, wades/drowns in last step's water)
 *   → machines posed from the runner's new x → gates → runner rides/is pushed/crushed
 *   → water ratchet follows the furthest x.
 * Pure (no Three.js), so tests run whole levels.
 */
export class World {
  readonly level: LevelData;
  readonly controller: RunnerController;
  readonly machines: MachineSystem;
  readonly gates: GateSystem;
  readonly water: WaterRatchet | null;
  /** Forwarded from the controller after gates are handled. */
  onInteractEnd: ((i: Interaction) => void) | null = null;

  constructor(level: LevelData, tuning: Tuning = TUNING) {
    this.level = level;
    const c = (this.controller = new RunnerController(level, tuning));
    this.machines = new MachineSystem(level.machines ?? [], tuning.body.height + tuning.machines.crushMargin, c.x);
    this.gates = new GateSystem(level.gates ?? []);
    this.water = level.water ? new WaterRatchet(level.water, c.x) : null;
    c.waterY = this.water?.level ?? -Infinity;
    c.onInteractEnd = (i) => {
      if (i.obj.opens) this.gates.open(i.obj.opens);
      this.onInteractEnd?.(i);
    };
    this.applyParts();
  }

  step(dt: number, input: ControlInput): void {
    const c = this.controller;
    const wasDead = c.mode === 'dead';
    c.waterY = this.water?.level ?? -Infinity;
    c.update(dt, input);
    if (wasDead && c.mode !== 'dead') this.machines.snap(c.x); // respawned: nobody rides
    else this.machines.update(c.x);
    this.gates.update(dt);
    this.applyParts();
    if (c.mode !== 'dead') this.water?.update(c.x, dt, c.t.water.riseSpeed);
    else if (this.water) this.water.prevLevel = this.water.level;
  }

  /** Dev/tests: stand the runner at x (on the highest ground there, or at y). */
  teleport(x: number, y?: number): void {
    const c = this.controller;
    c.respawn();
    c.x = c.prevX = x;
    this.machines.snap(x);
    c.y = c.prevY = y ?? this.groundAt(x);
    this.applyParts();
  }

  /** The highest walkable top under x (static ground and moving parts; not one-way, walls, ceilings). */
  groundAt(x: number): number {
    let best = -Infinity;
    for (const s of [...this.level.solids, ...this.machines.movers, ...this.gates.movers]) {
      if (s.oneWay || x < s.x0 || x > s.x1 || s.look === 'wall' || s.look === 'ceiling') continue;
      best = Math.max(best, s.top);
    }
    return best === -Infinity ? this.level.spawn.y : best;
  }

  private applyParts(): void {
    const movers = this.gates.movers.length ? [...this.machines.movers, ...this.gates.movers] : this.machines.movers;
    this.controller.applyMachines(movers, this.machines.hazards);
  }
}
