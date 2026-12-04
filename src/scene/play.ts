import { DirectionalLight, Fog, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Input } from '../core/input';
import type { Interactable, LevelData } from '../data/level';
import { INTERACTIONS } from '../interact/defs';
import { xForPhase } from '../machines/phase';
import { MachineSystem } from '../machines/system';
import { createBackdrop } from '../render/backdrop';
import { RunnerAnimator } from '../runner/animator';
import { RunnerController } from '../runner/controller';
import { createRunnerMaterial, type RunnerMaterial } from '../runner/material';
import { createRunnerModel, type RunnerModel } from '../runner/model';
import { buildInteractables, buildPlayfield, type ObjectPart, type SeedFn } from './levelVisuals';
import { MachineRig } from './machines';
import type { GameScene } from './types';

/** What a room adds around its level: background structures, and their animation. */
export interface DecorContext {
  scene: Scene;
  material: MeshLambertMaterial;
  seed: SeedFn;
}
export type Decor = (ctx: DecorContext) => ((t: number) => void) | void;

export interface PlaySceneOptions {
  level: LevelData;
  decor?: Decor;
  /** Dev: runner start x (standing on the ground there). */
  startX?: number;
  /** First seed for the procedural pieces (keeps a room's look stable). */
  seed?: number;
}

/**
 * A playable room: the runner, its controller and follow camera in a level built from
 * data, with interactable objects and position-driven machines. Visuals come from the
 * same level data the controller collides against.
 *
 * Keys: A/D move, Shift run, Space jump, W/S climb (W also jumps away from ladders),
 * E use the nearest object, K (dev) kill the runner.
 */
export class PlayScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(TUNING.camera.fov, 16 / 9, 0.1, 400);

  private readonly level: LevelData;
  /** Public for dev tooling (scenario screenshots read and place the runner). */
  readonly controller: RunnerController;
  readonly machines: MachineSystem;
  private readonly rig: MachineRig | null = null;
  private readonly runner: RunnerModel;
  private readonly runnerMat: RunnerMaterial;
  private readonly animator: RunnerAnimator;
  private readonly backdrop = createBackdrop(this.camera);
  private readonly decorUpdate: ((t: number) => void) | null;
  /**
   * Interactable objects: the moving part(s) and the animated value (fixed step), its
   * previous value for interpolation, and `base` (where a one-shot left it).
   */
  private readonly objects: { obj: Interactable; parts: ObjectPart[]; value: number; prev: number; base: number }[] = [];
  private readonly lampPos = new Vector3();
  private readonly lampBase: number;
  private seed: number;
  private killRequested = false;
  private active = false;

  // Camera state (fixed step) and its previous value for interpolation.
  private cam = { x: 0, y: 0, lead: 0, anchorY: 0 };
  private prevCam = { x: 0, y: 0 };
  private time = 0;
  private prevTime = 0;

  constructor(private readonly input: Input, opts: PlaySceneOptions) {
    this.level = opts.level;
    this.seed = opts.seed ?? 4000;
    const seed = (): number => this.seed++;
    this.controller = new RunnerController(this.level);
    const crush = TUNING.body.height + TUNING.machines.crushMargin;
    this.machines = new MachineSystem(this.level.machines ?? [], crush, this.controller.x);
    this.controller.applyMachines(this.machines.movers, this.machines.hazards);
    if (opts.startX !== undefined) this.teleport(opts.startX);

    this.scene.fog = new Fog(PALETTE.fog, 1, 2); // enables the Pendulum fog chunks
    this.scene.add(this.backdrop.mesh);
    this.scene.add(new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));
    const sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft);
    sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(sun);

    const world = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const playfield = new Mesh(buildPlayfield(this.level, seed).build(), world);
    playfield.matrixAutoUpdate = false;
    this.scene.add(playfield);
    this.decorUpdate = opts.decor?.({ scene: this.scene, material: world, seed }) ?? null;
    buildInteractables(this.scene, world, this.level.interactables, seed).forEach((parts, i) => {
      this.objects.push({ obj: this.level.interactables[i]!, parts, value: 0, prev: 0, base: 0 });
    });
    if (this.machines.states.length) this.rig = new MachineRig(this.scene, world, this.machines, seed);

    this.runnerMat = createRunnerMaterial();
    this.runner = createRunnerModel(this.runnerMat.material);
    this.lampBase = this.runner.lampLight?.intensity ?? 0;
    this.scene.add(this.runner.root);
    this.animator = new RunnerAnimator(this.runner);
    // One-shots leave the object where they finished (a turned valve stays turned).
    this.controller.onInteractEnd = (i) => {
      const o = this.objects.find((x) => x.obj === i.obj);
      const def = INTERACTIONS[i.obj.type];
      if (o && !def.hold) o.base += def.value(def.duration);
    };

    window.addEventListener('keydown', (e) => {
      if (this.active && e.code === 'KeyK' && !e.repeat) this.killRequested = true;
    });
    this.snapCamera();
  }

  setActive(active: boolean): void {
    this.active = active;
  }

  setDebug(on: boolean): void {
    this.rig?.setDebug(on);
  }

  /** F3 lines: the runner's state and each machine's phase. */
  debugInfo(): string {
    const c = this.controller;
    const runner = `runner   x ${c.x.toFixed(2)}  y ${c.y.toFixed(2)}  ${c.mode}${c.riding ? `  riding ${c.riding}` : ''}${c.mode === 'dead' ? `  (${c.deathCause})` : ''}`;
    return this.rig ? `${runner}\n${this.rig.debugText()}` : runner;
  }

  update(dt: number): void {
    const c = this.controller;
    this.prevTime = this.time;
    this.time += dt;
    if (this.killRequested) {
      c.die('debug');
      this.killRequested = false;
    }
    const wasDead = c.mode === 'dead';
    this.machines.step(c, dt, this.input);
    if (wasDead && c.mode !== 'dead') this.snapCamera(); // respawned

    // Objects: follow their animation while used; held ones relax when let go.
    const act = c.interaction?.phase === 'act' ? c.interaction : null;
    for (const o of this.objects) {
      o.prev = o.value;
      const def = INTERACTIONS[o.obj.type];
      if (act && act.obj === o.obj) o.value = o.base + def.value(act.t);
      else if (def.hold) o.value += (o.base - o.value) * (1 - Math.exp(-6 * dt));
      else o.value = o.base;
    }

    this.animator.update(dt, {
      // Walking to an object's anchor uses the normal walk.
      mode: c.mode === 'interact' && !act ? 'ground' : c.mode,
      interact: act ? { type: act.obj.type, t: act.t } : null,
      vx: c.vx,
      vy: c.vy,
      dx: c.x - c.prevX,
      facing: c.facing,
      landImpact: c.landImpact,
      landTime: c.landTime,
      climbDistance: c.climbDistance,
      deathTime: c.deathTime,
      crushed: c.mode === 'dead' && c.deathCause === 'crush',
    });
    this.updateCamera(dt);
  }

  render(alpha: number): number {
    const c = this.controller;
    const t = this.prevTime + (this.time - this.prevTime) * alpha;
    this.runner.root.position.set(c.prevX + (c.x - c.prevX) * alpha, c.prevY + (c.y - c.prevY) * alpha, 0);
    // Crushed: flatten to fit under what came down (volume kept by widening).
    let squash = 1;
    if (c.mode === 'dead' && c.deathCause === 'crush') {
      const M = TUNING.machines;
      const fit = Math.min(1, Math.max(0.25, (c.crushTop - c.y) / M.crushVisualHeight));
      const k = Math.min(1, (c.deathTime + alpha / 60) / M.crushSquashTime);
      squash = 1 + (fit - 1) * k;
    }
    this.runner.root.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.animator.apply(alpha);
    this.rig?.render(alpha);

    const cx = this.prevCam.x + (this.cam.x - this.prevCam.x) * alpha;
    const cy = this.prevCam.y + (this.cam.y - this.prevCam.y) * alpha;
    const C = TUNING.camera;
    const swayX = Math.sin(t * C.swaySpeed * 0.63 + 1.3) * C.sway * 0.6;
    const swayY = Math.sin(t * C.swaySpeed) * C.sway;
    this.camera.position.set(cx + swayX, cy + swayY, C.distance);
    this.camera.lookAt(cx + swayX * 0.5, cy - C.lookDown, 0);
    this.camera.updateMatrixWorld();

    // Facing-frame rotation v shows mirrored for objects used from the right (side −1).
    for (const o of this.objects) {
      const v = o.prev + (o.value - o.prev) * alpha;
      for (const part of o.parts) part.group.rotation.z = v * part.scale * o.obj.side;
    }

    this.decorUpdate?.(t);
    this.backdrop.setTime(t);
    if (this.runner.lampLight) {
      this.runner.lampLight.intensity = this.lampBase * (1 + 0.04 * Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1));
    }
    this.runner.root.updateMatrixWorld(true);
    this.runnerMat.update(this.camera, this.runner.lampWorld(this.lampPos));
    return t;
  }

  // ------------------------------------------------------------------ camera

  private updateCamera(dt: number): void {
    const C = TUNING.camera;
    const c = this.controller;
    this.prevCam = { x: this.cam.x, y: this.cam.y };
    // Lead in the facing direction, eased, and only while moving or climbing out.
    const moving = Math.abs(c.vx) > 0.2;
    const leadTarget = moving ? c.facing * C.lookAhead : this.cam.lead * 0.98;
    this.cam.lead += (leadTarget - this.cam.lead) * (1 - Math.exp(-C.lookAheadLag * dt));
    // Vertical dead zone: the anchor only follows once the feet leave the zone, and
    // always settles on the ground height once standing.
    if (c.y > this.cam.anchorY + C.deadZoneY) this.cam.anchorY = c.y - C.deadZoneY;
    else if (c.y < this.cam.anchorY - C.deadZoneY) this.cam.anchorY = c.y + C.deadZoneY;
    if (c.grounded || c.mode === 'climb') this.cam.anchorY += (c.y - this.cam.anchorY) * (1 - Math.exp(-2 * dt));
    const tx = c.x + this.cam.lead;
    const ty = this.cam.anchorY + C.height;
    this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-C.lagX * dt));
    this.cam.y += (ty - this.cam.y) * (1 - Math.exp(-C.lagY * dt));
  }

  /**
   * Dev: place the runner standing at (x, y) and snap the camera there. Without y, it
   * stands on the highest walkable surface at x (machines posed for that x first).
   */
  teleport(x: number, y?: number): void {
    const c = this.controller;
    c.respawn();
    c.x = c.prevX = x;
    this.machines.snap(x);
    c.y = c.prevY = y ?? this.groundAt(x);
    c.applyMachines(this.machines.movers, this.machines.hazards);
    this.snapCamera();
  }

  /** Dev: the runner x that puts machine `id` at `phase` (for scripted screenshots). */
  xForPhase(id: string, phase: number): number {
    const s = this.machines.states.find((m) => m.def.id === id);
    if (!s) throw new Error(`no machine ${id}`);
    return xForPhase(s.def, phase);
  }

  private snapCamera(): void {
    const c = this.controller;
    this.cam = { x: c.x, y: c.y + TUNING.camera.height, lead: 0, anchorY: c.y };
    this.prevCam = { x: this.cam.x, y: this.cam.y };
  }

  /** The highest walkable top under x (static ground and machine parts, not one-way ledges or walls). */
  private groundAt(x: number): number {
    let best = -Infinity;
    for (const s of [...this.level.solids, ...this.machines.movers]) {
      if (s.oneWay || x < s.x0 || x > s.x1 || s.look === 'wall') continue;
      best = Math.max(best, s.top);
    }
    return best === -Infinity ? this.level.spawn.y : best;
  }
}
