import { TUNING, type Tuning } from '../config/tuning';
import type { LevelData } from '../data/level';
import { MachineSystem } from '../machines/system';
import { RunnerController, type ControlInput, type Interaction } from '../runner/controller';
import { GateSystem } from './gates';
import { LampTrail } from './story';
import { WaterRatchet } from './water';

/** What an autosave keeps of a level: enough to resume at the last checkpoint. */
export interface WorldSnapshot {
  checkpoint: { x: number; y: number };
  furthestX: number;
  water: number | null;
  gates: string[];
  lamps: string[];
  playTime: number;
  deaths: number;
}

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
  readonly lamps: LampTrail;
  /** Forwarded from the controller after gates are handled. */
  onInteractEnd: ((i: Interaction) => void) | null = null;
  /** Seconds of play (alive or dead, not paused: the game only steps while playing). */
  time = 0;
  deaths = 0;
  /** The runner reached the zone's exit. */
  finished = false;
  /** The water when the current checkpoint was reached (chases reset to it on death). */
  private chaseMark: { checkpoint: object | null; level: number; furthest: number } = { checkpoint: null, level: 0, furthest: 0 };

  constructor(level: LevelData, tuning: Tuning = TUNING) {
    this.level = level;
    const c = (this.controller = new RunnerController(level, tuning));
    this.machines = new MachineSystem(level.machines ?? [], tuning.body.height + tuning.machines.crushMargin, c.x);
    this.gates = new GateSystem(level.gates ?? []);
    this.water = level.water ? new WaterRatchet(level.water, c.x) : null;
    c.waterY = this.water?.level ?? -Infinity;
    this.lamps = new LampTrail(level.lamps ?? []);
    c.onInteractEnd = (i) => {
      // A spillway lever only counts once held (see step); one-shots act when they finish.
      const spillway = i.obj.type === 'lever' && !!i.obj.releases;
      if (i.obj.opens && !spillway) this.gates.open(i.obj.opens);
      if (i.obj.releases && !spillway) this.lamps.light(i.obj.releases, this.time);
      this.onInteractEnd?.(i);
    };
    this.applyParts();
    this.markChase();
  }

  step(dt: number, input: ControlInput): void {
    const c = this.controller;
    const wasDead = c.mode === 'dead';
    c.waterY = this.water?.level ?? -Infinity;
    this.time += dt;
    c.update(dt, input);
    if (!wasDead && c.mode === 'dead') this.deaths++;
    if (wasDead && c.mode !== 'dead') {
      this.machines.snap(c.x); // respawned: nobody rides
      this.resetChase();
    } else this.machines.update(c.x);
    // A spillway lever: held pulled long enough, the spillway is released.
    const i = c.interaction;
    if (i?.phase === 'act' && i.obj.releases && i.obj.type === 'lever' && i.t >= c.t.interact.lever.releaseHold) {
      this.lamps.light(i.obj.releases, this.time);
      if (i.obj.opens) this.gates.open(i.obj.opens);
    }
    if (c.checkpoint !== this.chaseMark.checkpoint) this.markChase();
    this.gates.update(dt);
    this.applyParts();
    if (c.mode !== 'dead') this.water?.update(c.x, dt, c.t.water.riseSpeed, c.y);
    else if (this.water) this.water.prevLevel = this.water.level;
    const exit = this.level.exit;
    if (exit && !this.finished && c.mode !== 'dead' && Math.abs(c.x - exit.x) < 0.6 && c.y >= exit.y) this.finished = true;
  }

  private markChase(): void {
    const w = this.water;
    this.chaseMark = { checkpoint: this.controller.checkpoint, level: w?.level ?? 0, furthest: w?.furthest ?? 0 };
  }

  /** Chase zones: a retry starts with the water where it stood at the checkpoint. */
  private resetChase(): void {
    const w = this.water;
    if (!w?.chases) return;
    w.level = w.prevLevel = this.chaseMark.level;
    w.furthest = this.chaseMark.furthest;
  }

  /** Back to the last checkpoint after a death (the death screen's Retry). */
  retry(): void {
    const c = this.controller;
    c.respawn();
    this.machines.snap(c.x);
    this.applyParts();
  }

  snapshot(): WorldSnapshot {
    const c = this.controller;
    return {
      checkpoint: { x: c.checkpoint.x, y: c.checkpoint.y },
      furthestX: this.water?.furthest ?? c.x,
      water: this.water?.level ?? null,
      gates: this.gates.states.filter((g) => g.opening).map((g) => g.def.id),
      lamps: this.lamps.lit(),
      playTime: this.time,
      deaths: this.deaths,
    };
  }

  /** Resumes a save: standing at its checkpoint, with its water, gates and lamps. */
  restore(s: WorldSnapshot): void {
    const c = this.controller;
    const cp = this.level.checkpoints.find((k) => Math.abs(k.x - s.checkpoint.x) < 1e-6 && Math.abs(k.y - s.checkpoint.y) < 1e-6);
    c.checkpoint = cp ?? { ...s.checkpoint };
    for (const id of s.gates) {
      const g = this.gates.states.find((k) => k.def.id === id);
      if (g) {
        g.opening = true;
        g.t = 1;
      }
    }
    this.gates.update(0);
    this.lamps.restore(s.lamps);
    if (this.water) {
      this.water.furthest = Math.max(this.water.furthest, s.furthestX);
      if (s.water !== null) this.water.level = this.water.prevLevel = Math.max(this.water.level, s.water);
    }
    this.time = s.playTime;
    this.deaths = s.deaths;
    this.retry();
    c.prevX = c.x;
    c.prevY = c.y;
    this.markChase();
  }

  /**
   * Starts this zone carrying the climb so far (lamps lit in earlier zones, play time and
   * falls), at the zone's own start.
   */
  carryIn(s: { lamps: readonly string[]; playTime: number; deaths: number }): void {
    this.lamps.restore(s.lamps);
    this.time = s.playTime;
    this.deaths = s.deaths;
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
