import { TUNING, type Tuning } from '../config/tuning';
import type { Checkpoint, Interactable, Ladder, LevelData, MovingSolid, Rect, Solid } from '../data/level';
import { INTERACTIONS } from '../interact/defs';

/** The subset of input the controller reads. The real Input class satisfies it. */
export type ControlAction = 'left' | 'right' | 'up' | 'down' | 'jump' | 'run' | 'interact';
export interface ControlInput {
  held(a: ControlAction): boolean;
  pressed(a: ControlAction): boolean;
}

export type Mode = 'ground' | 'air' | 'climb' | 'interact' | 'dead';

/** An interaction in progress: walking to the anchor, then playing the object's animation. */
export interface Interaction {
  obj: Interactable;
  phase: 'approach' | 'act';
  /** Clip time (s) since the animation started. */
  t: number;
}

const EPS = 1e-4;

function approach(v: number, target: number, step: number): number {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

/**
 * Kinematic platformer controller on the z = 0 plane. Position (x, y) is the middle of the
 * feet. Fixed-step only: call `update(dt)` at 60 Hz. No physics engine: velocities are
 * integrated directly and resolved against axis-aligned solids, one axis at a time, in
 * small substeps.
 *
 * Feel: coyote time, jump buffering, variable jump height (release to cut), heavier
 * gravity on the way down and a fall-speed cap, so arcs are quick and weighty, not floaty.
 */
export class RunnerController {
  readonly level: LevelData;
  readonly t: Tuning;

  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  prevX = 0;
  prevY = 0;
  facing: 1 | -1 = 1;
  mode: Mode = 'ground';

  /** Seconds left in which a jump still counts as "from the ground". */
  coyote = 0;
  /** Seconds left in which a buffered jump press is still waiting to fire. */
  buffer = 0;
  /** Which button started the current jump (its release cuts the jump short). */
  jumpButton: 'jump' | 'up' | null = null;
  /** Landing squash: strength 0..1 of the last landing, and seconds since it. */
  landImpact = 0;
  landTime = 99;
  /** Total distance climbed (drives the climb cycle). */
  climbDistance = 0;
  ladder: Ladder | null = null;
  interaction: Interaction | null = null;
  /** Called when an interaction finishes (one-shot done, or a held one released). */
  onInteractEnd: ((i: Interaction) => void) | null = null;
  deathTime = 0;
  /** What killed the runner last ('fall', 'crush', 'debug'), for dev readouts. */
  deathCause = '';
  /** On a crush: the underside of what crushed the runner (for the squash). */
  crushTop = Infinity;
  checkpoint: Checkpoint;
  /**
   * Everything the runner collides with this step: the level's static solids plus the
   * machines' moving parts (see `applyMachines`).
   */
  private colliders: readonly Solid[];
  /** The moving part the runner rode this step (null when not riding), and its velocity. */
  riding: string | null = null;
  platformVy = 0;
  /** Flood water surface height (set by the scene each step; −∞ = no water). */
  waterY = -Infinity;
  private lastDt = 1 / 60;

  /** Gravity and jump speed derived from the tuned height and time to apex. */
  readonly gravity: number;
  readonly jumpSpeed: number;

  constructor(level: LevelData, tuning: Tuning = TUNING) {
    this.level = level;
    this.t = tuning;
    const { height, timeToApex } = tuning.jump;
    this.gravity = (2 * height) / (timeToApex * timeToApex);
    this.jumpSpeed = (2 * height) / timeToApex;
    this.checkpoint = level.spawn;
    this.colliders = level.solids;
    this.respawn();
  }

  get grounded(): boolean {
    return this.mode === 'ground' || this.mode === 'interact';
  }

  respawn(): void {
    this.x = this.prevX = this.checkpoint.x;
    this.y = this.prevY = this.checkpoint.y;
    this.vx = this.vy = 0;
    this.mode = 'ground';
    this.facing = 1;
    this.coyote = this.buffer = 0;
    this.jumpButton = null;
    this.ladder = null;
    this.interaction = null;
    this.landTime = 99;
    this.deathTime = 0;
    this.riding = null;
    this.platformVy = 0;
    this.crushTop = Infinity;
  }

  /** Kills the runner (falls, crushes, debug). */
  die(cause = 'debug'): void {
    if (this.mode === 'dead') return;
    this.mode = 'dead';
    this.deathCause = cause;
    this.deathTime = 0;
    this.vx = 0;
    this.vy = 0;
    this.riding = null;
    this.platformVy = 0;
  }

  private crush(top: number): void {
    this.die('crush');
    this.crushTop = top;
  }

  /**
   * Call once per fixed step, right after `update()` and after the machines were posed
   * from the runner's new x. `movers` are the machines' solid parts with their motion
   * since the last step; `hazards` are lethal zones.
   *  1. Carry: standing on a part where it was, the runner moves with it.
   *  2. The parts become colliders for the next step.
   *  3. Overlapping a hazard kills (crush).
   *  4. A part that moved into the runner pushes it out; with no room to go, it crushes.
   */
  applyMachines(movers: readonly MovingSolid[], hazards: readonly Rect[]): void {
    const hw = this.t.body.halfWidth;
    this.riding = null;
    this.platformVy = 0;
    if (this.mode === 'ground' || this.mode === 'interact') {
      for (const m of movers) {
        const prevTop = m.top - m.dy;
        const onIt =
          Math.abs(this.y - prevTop) < this.t.machines.carryTolerance &&
          this.x + hw > m.x0 - m.dx + EPS &&
          this.x - hw < m.x1 - m.dx - EPS;
        if (!onIt) continue;
        this.x += m.dx;
        this.y = m.top;
        this.riding = m.machine;
        this.platformVy = m.dy / this.lastDt;
        break;
      }
    }
    this.colliders = movers.length ? [...this.level.solids, ...movers] : this.level.solids;
    if (this.mode === 'dead') return;

    for (const h of hazards) {
      if (this.overlaps(h, this.x, this.y)) return h.cause ? this.die(h.cause) : this.crush(h.top);
    }
    for (const m of movers) {
      if (m.oneWay || !this.overlaps(m, this.x, this.y)) continue;
      // Push out the shortest way, then check there was room.
      const up = m.top - this.y;
      const down = this.y + this.t.body.height - m.bottom;
      const left = this.x + hw - m.x0;
      const right = m.x1 - (this.x - hw);
      const least = Math.min(up, down, left, right);
      if (least === up) {
        this.y = m.top;
        if (this.vy < 0) this.vy = 0;
      } else if (least === down) {
        this.y = m.bottom - this.t.body.height;
        if (this.vy > 0) this.vy = 0;
      } else if (least === left) this.x = m.x0 - hw;
      else this.x = m.x1 + hw;
      for (const s of this.colliders) {
        if (s !== m && !s.oneWay && this.overlaps(s, this.x, this.y)) return this.crush(m.bottom);
      }
    }
  }

  update(dt: number, input: ControlInput): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.lastDt = dt;
    this.landTime += dt;

    if (this.mode === 'dead') {
      this.deathTime += dt;
      if (this.deathTime >= this.t.death.collapseTime) this.respawn();
      return;
    }

    const axis = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
    const nearLadder = this.findLadder();
    // W / Up climbs when a ladder is in reach, otherwise it jumps (like Space).
    const upJumps = input.pressed('up') && !(nearLadder && this.y < nearLadder.y1 - 0.2);
    if (input.pressed('jump') || upJumps) {
      this.buffer = this.t.jump.bufferTime;
      this.jumpButton = input.pressed('jump') ? 'jump' : 'up';
    } else {
      this.buffer = Math.max(0, this.buffer - dt);
    }

    if (this.mode === 'interact') {
      this.updateInteract(dt, input, axis);
      return;
    }
    if (this.mode === 'climb') {
      this.updateClimb(dt, input);
      return;
    }

    // Grab a ladder: Up from below or beside it, Down from standing on its top.
    if (nearLadder) {
      const fromBelow = input.held('up') && this.y < nearLadder.y1 - 0.2 && this.y >= nearLadder.y0 - 0.05;
      const fromTop = input.held('down') && this.grounded && Math.abs(this.y - nearLadder.y1) < 0.05;
      if (fromBelow || fromTop) {
        this.mode = 'climb';
        this.ladder = nearLadder;
        this.vx = this.vy = 0;
        this.buffer = 0;
        return;
      }
    }

    // E near an object: walk to its anchor, then play its animation.
    if (input.pressed('interact') && this.grounded) {
      let best: Interactable | null = null;
      for (const o of this.level.interactables) {
        if (Math.abs(o.y - this.y) > 0.1 || Math.abs(o.x - this.x) > this.t.interact.range) continue;
        if (!best || Math.abs(o.x - this.x) < Math.abs(best.x - this.x)) best = o;
      }
      if (best) {
        this.mode = 'interact';
        this.interaction = { obj: best, phase: 'approach', t: 0 };
        this.vy = 0;
        return;
      }
    }

    this.updateMove(dt, input, axis);
  }

  // ------------------------------------------------------------------ modes

  private updateMove(dt: number, input: ControlInput, axis: number): void {
    const m = this.t.move;
    const wasGrounded = this.grounded;
    const wading = this.waterY - this.y > this.t.water.wadeDepth;
    const top = (input.held('run') ? m.runSpeed : m.walkSpeed) * axis * (wading ? this.t.water.wadeFactor : 1);
    let accel: number;
    if (wasGrounded) {
      if (axis === 0) accel = m.groundDecel;
      else if (this.vx !== 0 && Math.sign(this.vx) !== axis) accel = m.turnAccel;
      else accel = m.groundAccel;
    } else {
      accel = axis === 0 ? m.airDecel : m.airAccel;
    }
    this.vx = approach(this.vx, top, accel * dt);
    if (axis !== 0) this.facing = axis as 1 | -1;

    // Coyote time and buffered jumps.
    this.coyote = wasGrounded ? this.t.jump.coyoteTime : Math.max(0, this.coyote - dt);
    if (this.buffer > 0 && this.coyote > 0) {
      this.vy = this.jumpSpeed + Math.max(0, this.platformVy) * this.t.machines.jumpInherit;
      this.mode = 'air';
      this.coyote = 0;
      this.buffer = 0;
    }

    // Gravity: heavier falling, and heavier still rising once the button is released.
    let g = this.gravity;
    if (this.vy < 0) g *= this.t.jump.fallGravity;
    else if (this.vy > 0 && !(this.jumpButton && input.held(this.jumpButton))) g *= this.t.jump.releaseGravity;
    this.vy = Math.max(this.vy - g * dt, -this.t.jump.maxFallSpeed);

    const vyBefore = this.vy;
    const landed = this.moveAndCollide(this.vx * dt, this.vy * dt);
    const supported = landed || (this.vy <= 0 && this.supportBelow());
    if (supported) {
      if (!wasGrounded) {
        this.landImpact = Math.min(1, Math.max(0, -vyBefore / this.t.land.hardFallSpeed));
        this.landTime = 0;
        this.jumpButton = null;
      }
      this.mode = 'ground';
      if (this.vy < 0) this.vy = 0;
    } else {
      this.mode = 'air';
    }

    if (this.mode === 'ground') this.updateCheckpoint();
    if (this.y < this.t.death.fallY) this.die('fall');
    else if (this.waterY - this.y > this.t.water.drownDepth) this.die('drown');
  }

  /**
   * The latest checkpoint (in list order) passed while standing or climbing at about its
   * height: past its x in its direction, and within its reach.
   */
  private updateCheckpoint(): void {
    const list = this.level.checkpoints;
    for (let i = list.length - 1; i > list.indexOf(this.checkpoint); i--) {
      const c = list[i]!;
      const past = (this.x - c.x) * (c.dir ?? 1) >= -EPS;
      if (past && Math.abs(this.x - c.x) <= (c.reach ?? Infinity) && Math.abs(this.y - c.y) < 0.6) {
        this.checkpoint = c;
        return;
      }
    }
  }

  private updateClimb(dt: number, input: ControlInput): void {
    const ladder = this.ladder!;
    const L = this.t.ladder;
    this.x += (ladder.x - this.x) * (1 - Math.exp(-L.snap * dt));
    if (input.pressed('jump')) {
      // Jump off: a small hop away, in the held direction or the facing one.
      const axis = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
      if (axis !== 0) this.facing = axis as 1 | -1;
      this.mode = 'air';
      this.ladder = null;
      this.vy = this.jumpSpeed * 0.55;
      this.vx = this.facing * L.jumpOffSpeed;
      this.jumpButton = 'jump';
      this.buffer = 0;
      return;
    }
    this.updateCheckpoint();
    const dir = (input.held('up') ? 1 : 0) - (input.held('down') ? 1 : 0);
    this.vy = dir * L.climbSpeed;
    const before = this.y;
    this.y += this.vy * dt;
    if (this.y >= ladder.y1) {
      // Step off the top onto the ledge.
      this.y = ladder.y1;
      if (dir > 0) this.leaveLadder();
    } else if (this.y <= ladder.y0) {
      this.y = ladder.y0;
      if (dir < 0) this.leaveLadder();
    }
    this.climbDistance += Math.abs(this.y - before);
  }

  private leaveLadder(): void {
    this.mode = 'ground';
    this.ladder = null;
    this.vy = 0;
    this.landTime = 99;
  }

  /** Where the runner stands to use an object: its `side`, at the type's stand-off. */
  static anchorX(o: Interactable): number {
    return o.x - o.side * INTERACTIONS[o.type].standOff;
  }

  private updateInteract(dt: number, input: ControlInput, axis: number): void {
    const i = this.interaction!;
    const def = INTERACTIONS[i.obj.type];
    if (i.phase === 'approach') {
      // Walk (through the object if needed) to the anchor, then face the object.
      const anchor = RunnerController.anchorX(i.obj);
      const step = this.t.interact.approachSpeed * dt;
      const d = anchor - this.x;
      if (input.pressed('interact') || this.buffer > 0) return this.endInteract(false);
      if (Math.abs(d) <= step) {
        this.x = anchor;
        this.vx = 0;
        this.facing = i.obj.side;
        i.phase = 'act';
        i.t = 0;
      } else {
        this.facing = d > 0 ? 1 : -1;
        this.vx = this.facing * this.t.interact.approachSpeed;
        this.x += this.facing * step;
      }
      return;
    }
    this.vx = 0;
    i.t += dt;
    if (def.hold) {
      // Held: let go on their own after a beat, or sooner with E, a jump or walking away.
      const away = axis !== 0 && axis !== i.obj.side;
      const done = i.t >= this.t.interact.lever.autoRelease; // lets go on their own
      if (input.pressed('interact') || this.buffer > 0 || away || done) this.endInteract(true);
    } else if (i.t >= def.duration) {
      this.endInteract(true);
    }
  }

  private endInteract(completed: boolean): void {
    const i = this.interaction;
    this.mode = 'ground';
    this.interaction = null;
    this.buffer = 0;
    if (i && completed) this.onInteractEnd?.(i);
  }

  // ------------------------------------------------------------------ collision

  private findLadder(): Ladder | null {
    for (const l of this.level.ladders) {
      if (Math.abs(l.x - this.x) < this.t.ladder.grabRange && this.y >= l.y0 - 0.05 && this.y <= l.y1 + 0.05) return l;
    }
    return null;
  }

  private overlaps(s: Rect, x: number, y: number): boolean {
    const hw = this.t.body.halfWidth;
    return x + hw > s.x0 + EPS && x - hw < s.x1 - EPS && y + this.t.body.height > s.bottom + EPS && y < s.top - EPS;
  }

  /** Moves by (dx, dy) in substeps, X then Y each step. Returns true if it landed. */
  private moveAndCollide(dx: number, dy: number): boolean {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / this.t.body.maxStep));
    let landed = false;
    for (let i = 0; i < steps; i++) {
      this.stepX(dx / steps);
      if (this.stepY(dy / steps)) landed = true;
    }
    return landed;
  }

  private stepX(d: number): void {
    if (d === 0) return;
    this.x += d;
    const hw = this.t.body.halfWidth;
    for (const s of this.colliders) {
      if (s.oneWay || !this.overlaps(s, this.x, this.y)) continue;
      this.x = d > 0 ? s.x0 - hw : s.x1 + hw;
      this.vx = 0;
    }
  }

  private stepY(d: number): boolean {
    if (d === 0) return false;
    const fromY = this.y;
    this.y += d;
    let landed = false;
    for (const s of this.colliders) {
      if (!this.overlaps(s, this.x, this.y)) continue;
      if (s.oneWay) {
        // Only from above: falling, and the feet were at or above the top before the step.
        if (d < 0 && fromY >= s.top - EPS) {
          this.y = s.top;
          this.vy = 0;
          landed = true;
        }
        continue;
      }
      if (d < 0) {
        this.y = s.top;
        landed = true;
      } else {
        this.y = s.bottom - this.t.body.height; // bonk
      }
      this.vy = 0;
    }
    return landed;
  }

  /** Is there ground right under the feet (for walking off nothing vs standing still)? */
  private supportBelow(): boolean {
    const hw = this.t.body.halfWidth;
    return this.colliders.some(
      (s) => this.x + hw > s.x0 + EPS && this.x - hw < s.x1 - EPS && Math.abs(this.y - s.top) < 0.02,
    );
  }
}
