import { DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Ambience, SoundEvent, Surface } from '../audio/events';
import type { Interactable, LevelData, LiftStop } from '../data/level';
import { cageGeometry } from '../props/zoneProps';
import type { ZoneStory } from '../data/story';
import { HintTracker } from '../game/hints';
import { FarRunners } from '../props/farRunners';
import { LampTrailView } from '../props/lampTrail';
import { INTERACTIONS } from '../interact/defs';
import { xForPhase } from '../machines/phase';
import type { MachineSystem } from '../machines/system';
import { createBackdrop } from '../render/backdrop';
import { createFloodWater, type FloodWater } from '../render/floodWater';
import { RunnerAnimator } from '../runner/animator';
import type { ControlInput, RunnerController } from '../runner/controller';
import { createRunnerMaterial, type RunnerMaterial } from '../runner/material';
import { createRunnerModel, type RunnerModel } from '../runner/model';
import { World } from '../world/world';
import { Drips } from './drips';
import { buildGates, buildInteractables, buildPlayfield, type ObjectPart, type SeedFn } from './levelVisuals';
import { MachineRig } from './machines';
import type { GameScene } from './types';

/** What a room adds around its level: background structures, and their animation. */
export interface DecorContext {
  scene: Scene;
  material: MeshLambertMaterial;
  seed: SeedFn;
}
/** What decor may react to each frame (e.g. a far figure triggered by progress). */
export interface DecorView {
  runnerX: number;
  runnerY: number;
  furthestX: number;
  /** Seconds since a lamp lit (its spillway released): −1 not yet, ∞ lit before. */
  lampAge(id: string): number;
}
export type Decor = (ctx: DecorContext) => ((t: number, view: DecorView) => void) | void;

/**
 * Menu mode: the world runs live (water, drips, shafts, far runners) with no input, the
 * runner stands at (runnerX, runnerY) facing `facing`, and the camera holds a framing.
 */
export interface Cinematic {
  camX: number;
  camY: number;
  distance: number;
  runnerX: number;
  runnerY: number;
  facing: 1 | -1;
}

export interface PlaySceneOptions {
  level: LevelData;
  story?: ZoneStory;
  decor?: Decor;
  cinematic?: Cinematic;
  /** Dev: runner start x (standing on the ground there). */
  startX?: number;
  /** First seed for the procedural pieces (keeps a room's look stable). */
  seed?: number;
}

/** No input (a freeze tip is holding the runner). */
const STILL: ControlInput = { held: () => false, pressed: () => false };

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A playable room: the runner, its controller and follow camera in a level built from
 * data, with interactable objects, gates, position-driven machines and flood water. The
 * simulation is a `World` (pure); this adds visuals built from the same level data.
 *
 * Keys: A/D move, Shift run, Space jump, W/S climb (W also jumps away from ladders),
 * E use the nearest object, K (dev) kill the runner.
 */
export class PlayScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(TUNING.camera.fov, 16 / 9, 0.1, 400);

  private readonly level: LevelData;
  /** Public for dev tooling (scenario screenshots read and place the runner). */
  readonly world: World;
  readonly controller: RunnerController;
  readonly machines: MachineSystem;
  private readonly rig: MachineRig | null = null;
  private readonly gateGroups: Group[];
  private readonly water: FloodWater | null = null;
  private readonly drips: Drips | null = null;
  private readonly runner: RunnerModel;
  private readonly runnerMat: RunnerMaterial;
  private readonly animator: RunnerAnimator;
  private readonly backdrop = createBackdrop(this.camera);
  private readonly ambient: HemisphereLight;
  private readonly sun: DirectionalLight;
  private readonly decorUpdate: ((t: number, view: DecorView) => void) | null;
  private readonly lampTrail: LampTrailView | null = null;
  private readonly farRunners: FarRunners | null = null;
  private readonly cinematic: Cinematic | null;
  readonly hints: HintTracker;
  /** Settings and the title sequence drive these. */
  hintsEnabled = true;
  swayScale = 1;
  /** The runner's lantern, 0 (out) … 1 (lit): the opening ignites it. */
  lampLevel = 1;
  /** Sound events (footsteps by surface, ladders, drips, valves, gates, machines...). */
  onSound: ((e: SoundEvent) => void) | null = null;
  private stepDistance = 0;
  private rungDistance = 0;
  private machineSpeed = 0;
  private chainSpeed = 0;
  private steamLevel = 0;
  private sinceSurge = 99;
  /** Seconds each machine has stood still (its start sound needs a rest first). */
  private readonly machineStill = new Map<string, number>();
  private wasActing = false;
  private readonly gatesOpening = new Set<string>();
  private readonly litLamps = new Set<string>();
  /**
   * Interactable objects: the moving part(s) and the animated value (fixed step), its
   * previous value for interpolation, and `base` (where a one-shot left it).
   */
  private readonly objects: { obj: Interactable; parts: ObjectPart[]; value: number; prev: number; base: number }[] = [];
  private readonly lampPos = new Vector3();
  /** The lift cages at this level's landings (moved while a ride runs). */
  private readonly cages: { stop: LiftStop; mesh: Mesh }[] = [];
  private wasRiding: 'arrive' | 'depart' | null = null;
  private readonly lampBase: number;
  private seed: number;
  private killRequested = false;
  private active = false;

  // Camera state (fixed step) and its previous value for interpolation; the framing
  // (distance, height) eases between camera zones.
  private cam = { x: 0, y: 0, lead: 0, anchorY: 0, distance: TUNING.camera.distance, height: TUNING.camera.height, light: 1, climb: 0 };
  private prevCam = { x: 0, y: 0, distance: TUNING.camera.distance, light: 1 };
  private time = 0;
  private prevTime = 0;
  // Water ripples from the runner, and the death / respawn fade.
  private wadeDistance = 0;
  private idleRipple = 0;
  private wasInAir = false;
  private sinceRespawn = 99;

  constructor(private readonly input: ControlInput, opts: PlaySceneOptions) {
    this.level = opts.level;
    this.seed = opts.seed ?? 4000;
    const seed = (): number => this.seed++;
    this.world = new World(this.level);
    this.controller = this.world.controller;
    this.machines = this.world.machines;
    this.hints = new HintTracker(this.level.hints ?? []);
    this.cinematic = opts.cinematic ?? null;
    for (const id of this.world.lamps.lit()) this.litLamps.add(id);
    if (opts.startX !== undefined) this.teleport(opts.startX);
    if (this.cinematic) {
      this.teleport(this.cinematic.runnerX, this.cinematic.runnerY);
      this.controller.facing = this.cinematic.facing;
    }

    this.scene.fog = new Fog(PALETTE.fog, 1, 2); // enables the Pendulum fog chunks
    this.scene.add(this.backdrop.mesh);
    this.ambient = new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient);
    this.scene.add(this.ambient);
    this.sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft);
    this.sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(this.sun);

    const world = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const field = buildPlayfield(this.level, seed);
    this.gateGroups = buildGates(this.scene, world, this.level.gates ?? [], field);
    const playfield = new Mesh(field.build(), world);
    playfield.matrixAutoUpdate = false;
    this.scene.add(playfield);
    this.decorUpdate = opts.decor?.({ scene: this.scene, material: world, seed }) ?? null;
    buildInteractables(this.scene, world, this.level.interactables, seed).forEach((parts, i) => {
      this.objects.push({ obj: this.level.interactables[i]!, parts, value: 0, prev: 0, base: 0 });
    });
    if (this.machines.states.length) this.rig = new MachineRig(this.scene, world, this.machines, seed);
    if (this.world.water) {
      this.water = createFloodWater(this.world.water.level);
      this.scene.add(this.water.mesh);
      if (this.level.drips?.length) {
        this.drips = new Drips(this.scene, world, this.level.drips, this.water);
        this.drips.onDrip = (x) => this.onSound?.({ type: 'drip', x });
      }
    }
    for (const stop of [this.level.lifts?.arrival, this.level.lifts?.departure]) {
      if (!stop) continue;
      const mesh = new Mesh(cageGeometry(stop.x1 - stop.x0), world);
      mesh.position.set((stop.x0 + stop.x1) / 2, stop.y, 0);
      this.scene.add(mesh);
      this.cages.push({ stop, mesh });
    }
    if (this.world.lamps.slots.length) this.lampTrail = new LampTrailView(this.scene, world, this.world.lamps);
    if (opts.story?.farRunners.length) this.farRunners = new FarRunners(this.scene, world, opts.story.farRunners);

    this.runnerMat = createRunnerMaterial();
    this.runner = createRunnerModel(this.runnerMat.material);
    this.lampBase = this.runner.lampLight?.intensity ?? 0;
    this.scene.add(this.runner.root);
    this.animator = new RunnerAnimator(this.runner);
    // One-shots leave the object where they finished (a turned valve stays turned).
    this.world.onInteractEnd = (i) => {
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

  /** F3 lines: the runner's state, the water and each machine's phase. */
  debugInfo(): string {
    const c = this.controller;
    const w = this.world.water;
    const lines = [
      `runner   x ${c.x.toFixed(2)}  y ${c.y.toFixed(2)}  ${c.mode}${c.riding ? `  riding ${c.riding}` : ''}${c.mode === 'dead' ? `  (${c.deathCause})` : ''}`,
    ];
    if (w) lines.push(`water    ${w.level.toFixed(3)}  furthest x ${w.furthest.toFixed(1)}`);
    if (this.rig) lines.push(this.rig.debugText());
    return lines.join('\n');
  }

  /** Death: a beat of the death pose, fade to dark, respawn in the dark, fade back in. */
  fade(): number {
    const c = this.controller;
    const D = TUNING.death;
    if (c.mode === 'dead') return smoothstep(D.fadeOutStart, D.fadeOutEnd, c.deathTime);
    return 1 - smoothstep(0, D.fadeIn, this.sinceRespawn);
  }

  update(dt: number): void {
    const c = this.controller;
    this.prevTime = this.time;
    this.time += dt;
    this.sinceRespawn += dt;
    if (this.killRequested) {
      c.die('debug');
      this.killRequested = false;
    }
    const wasDead = c.mode === 'dead';
    const wasY = c.y;
    const wasAir = c.mode === 'air';
    const phases = this.machines.states.map((m) => m.phase);
    // A freeze tip holds the runner still while it is read.
    this.world.step(dt, this.hints.holding > 0 ? STILL : this.input);
    if (wasDead && c.mode !== 'dead') {
      this.snapCamera(); // respawned, in the dark
      this.sinceRespawn = 0;
      this.onSound?.({ type: 'respawn' });
    }
    if (!wasDead && c.mode === 'dead') this.onSound?.({ type: 'death', cause: c.deathCause, x: c.x });
    this.updateRipples(dt, wasDead, wasY);
    this.updateSounds(dt, wasAir, phases);
    this.hints.update(c.x, c.y, (a) => this.input.pressed(a), dt, this.hintsEnabled && !this.cinematic);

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

  /** Which surface the feet are on: water (or deeper wading), metal decks, or stone. */
  footSurface(): Surface {
    const c = this.controller;
    const level = this.world.water?.level;
    if (level !== undefined && level - c.y > 0.02) return level - c.y > TUNING.water.wadeDepth ? 'wade' : 'water';
    if (c.riding) return 'metal';
    const hw = TUNING.body.halfWidth;
    for (const s of this.level.solids) {
      if (c.x + hw < s.x0 || c.x - hw > s.x1 || Math.abs(c.y - s.top) > 0.05) continue;
      return s.look === 'stone' || s.look === 'wall' || s.look === undefined ? 'stone' : 'metal';
    }
    return 'stone';
  }

  /** Footsteps, rungs, landings, valves, gates, machines, lamps: events for the engine. */
  private updateSounds(dt: number, wasAir: boolean, phases: number[]): void {
    const c = this.controller;
    const emit = this.onSound;
    // Machines: how fast any real machine moves; its sound the moment it starts moving
    // after standing still (walking on keeps it moving: no repeats until it rests).
    let speed = 0;
    let chain = 0;
    let steam = 0;
    this.machines.states.forEach((m, i) => {
      const d = m.def;
      if (d.inert) return;
      const mx = (d.x0 + d.x1) / 2;
      const rate = Math.abs(m.phase - phases[i]!) / dt;
      if (d.kind === 'vent') {
        // Hiss: how much of the jet is blowing, by how close it is.
        steam = Math.max(steam, m.phase / (1 + Math.abs(mx - c.x) / 4));
        return;
      }
      if (d.kind === 'lift' || d.kind === 'crane') {
        chain = Math.max(chain, rate);
        return;
      }
      const moving = rate > 1e-6 / dt;
      speed = Math.max(speed, rate);
      const still = this.machineStill.get(d.id) ?? 99;
      if (moving && still >= TUNING.machines.soundRest) emit?.({ type: 'thud', x: mx });
      this.machineStill.set(d.id, moving ? 0 : still + dt);
    });
    this.machineSpeed += (speed - this.machineSpeed) * Math.min(1, dt * 10);
    this.chainSpeed += (chain - this.chainSpeed) * Math.min(1, dt * 8);
    this.steamLevel += (steam - this.steamLevel) * Math.min(1, dt * 12);
    // Gates starting to open, lamps lighting.
    for (const g of this.world.gates.states) {
      if (g.opening && !this.gatesOpening.has(g.def.id)) {
        this.gatesOpening.add(g.def.id);
        if (g.t < 1) emit?.({ type: 'gate', duration: g.def.openTime, x: (g.def.x0 + g.def.x1) / 2 });
      }
    }
    for (const id of this.world.lamps.lit()) {
      if (this.litLamps.has(id)) continue;
      this.litLamps.add(id);
      const slot = this.world.lamps.slots.find((k) => k.id === id);
      emit?.({ type: 'lamp', x: slot?.x ?? c.x });
      // A far spillway: the water rushes away in the distance first.
      if (slot && !slot.near) emit?.({ type: 'rush', x: slot.x });
    }
    // The lift: a clank as it sets off, a clunk as it arrives at its landing.
    const ride = this.world.ride?.kind ?? null;
    if (ride && ride !== this.wasRiding) emit?.({ type: 'liftStart' });
    if (this.wasRiding === 'arrive' && !ride) emit?.({ type: 'liftStop' });
    this.wasRiding = ride;
    // The water surging (a chase starting): a roar from below, at most every few seconds.
    const wl = this.world.water;
    this.sinceSurge += dt;
    if (wl && (wl.level - wl.prevLevel) / dt > 1 && this.sinceSurge > 6) {
      this.sinceSurge = 0;
      emit?.({ type: 'rush', x: c.x });
    }
    if (!emit) return;
    // Interactions: the object's sound as its animation starts.
    const acting = c.interaction?.phase === 'act';
    if (acting && !this.wasActing) {
      const i = c.interaction!;
      if (i.obj.type === 'lever') emit({ type: 'lever', x: i.obj.x });
      else emit({ type: 'valve', duration: INTERACTIONS[i.obj.type].duration, x: i.obj.x });
    }
    this.wasActing = acting;
    if (c.mode === 'dead') return;
    if (wasAir && c.grounded) emit({ type: 'land', surface: this.footSurface(), impact: c.landImpact, x: c.x });
    // Footsteps: one per half stride.
    const moved = Math.abs(c.x - c.prevX);
    if (c.grounded && moved > 1e-4) {
      this.stepDistance += moved;
      const run = Math.abs(c.vx) > TUNING.move.walkSpeed + 0.3;
      const stride = (run ? TUNING.anim.runStride : TUNING.anim.walkStride) / 2;
      if (this.stepDistance >= stride) {
        this.stepDistance = 0;
        emit({ type: 'step', surface: this.footSurface(), run, x: c.x });
      }
    }
    // Ladders: a rung every 0.36 climbed.
    if (c.mode === 'climb') {
      this.rungDistance += Math.abs(c.y - c.prevY);
      if (this.rungDistance >= 0.36) {
        this.rungDistance = 0;
        emit({ type: 'rung', x: c.x });
      }
    }
  }

  /** Continuous sound state, read every frame. */
  ambience(): Ambience {
    const c = this.controller;
    const level = this.world.water?.level;
    return {
      x: this.camera.position.x,
      enclosed: Math.min(1, Math.max(0, (13.5 - this.cam.distance) / 3)),
      machine: this.machineSpeed,
      depth: level === undefined ? 0 : Math.max(0, level - c.y),
      steam: this.steamLevel,
      lift: Math.min(1, this.chainSpeed * 1.5 + Math.abs(this.controller.vy) * (this.world.ride ? 0.4 : 0)),
    };
  }

  /** Where a hint sits on screen (0..1, y down), or null when it isn't showing. */
  hintScreen(id: string): { x: number; y: number; alpha: number } | null {
    const h = this.hints.hints.find((k) => k.id === id);
    const alpha = this.hints.alpha.get(id) ?? 0;
    if (!h || alpha <= 0.001) return null;
    const p = new Vector3(h.x, h.y + 1.95, 0).project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, alpha };
  }

  /** The runner's lantern on screen (0..1 from the bottom left), for the title's spot. */
  lampScreen(): { x: number; y: number } {
    const p = this.lampPos.clone().project(this.camera);
    return { x: (p.x + 1) / 2, y: (p.y + 1) / 2 };
  }

  /** Dev (F3): start the far runners now. */
  startFarRunners(): void {
    this.farRunners?.forceStart(this.time);
  }

  /** Frees GPU memory when the scene is thrown away (a new game, back to the menu). */
  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material as unknown;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const x of list) (x as { dispose?: () => void }).dispose?.();
    });
  }

  /** Rings on the water: steps while wading, a calm ring now and then, landings, splashes. */
  private updateRipples(dt: number, wasDead: boolean, wasY: number): void {
    const water = this.water;
    const level = this.world.water?.level;
    if (!water || level === undefined) return;
    const c = this.controller;
    const depth = level - c.y;
    const inWater = depth > 0 && c.mode !== 'climb';
    if (c.mode === 'dead') {
      // Fell in: one splash where the water closed over the runner.
      if (!wasDead && c.deathCause === 'drown') water.ripple(c.x, 0, 0.14);
      return;
    }
    if (!inWater) {
      this.wasInAir = c.mode === 'air';
      return;
    }
    const strength = 0.018 + 0.03 * Math.min(1, depth / 0.6);
    if (this.wasInAir && c.mode !== 'air') water.ripple(c.x, 0.05, 0.04 + 0.05 * c.landImpact);
    if (c.mode === 'air' && wasY >= level && c.y < level) water.ripple(c.x, 0, 0.08); // dropped in
    this.wasInAir = c.mode === 'air';
    const moved = Math.abs(c.x - c.prevX);
    if (moved > 1e-4) {
      this.wadeDistance += moved;
      this.idleRipple = 0;
      if (this.wadeDistance > 0.42) {
        this.wadeDistance = 0;
        water.ripple(c.x + c.facing * 0.12, 0.08, strength);
      }
    } else {
      this.idleRipple += dt;
      if (this.idleRipple > 1.7) {
        this.idleRipple = 0;
        water.ripple(c.x, 0.05, strength * 0.45);
      }
    }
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
    this.rig?.render(alpha, t);
    const ride = this.world.ride;
    for (const cg of this.cages) {
      const off = ride && ride.stop === cg.stop ? ride.prevOffset + (ride.offset - ride.prevOffset) * alpha : 0;
      cg.mesh.position.y = cg.stop.y + off;
    }
    this.world.gates.states.forEach((g, i) => {
      this.gateGroups[i]!.position.y = g.def.bottom + g.prevLift + (g.lift - g.prevLift) * alpha;
    });

    const cx = this.prevCam.x + (this.cam.x - this.prevCam.x) * alpha;
    const cy = this.prevCam.y + (this.cam.y - this.prevCam.y) * alpha;
    const dist = this.prevCam.distance + (this.cam.distance - this.prevCam.distance) * alpha;
    const C = TUNING.camera;
    const swayX = Math.sin(t * C.swaySpeed * 0.63 + 1.3) * C.sway * 0.6 * this.swayScale;
    const swayY = Math.sin(t * C.swaySpeed) * C.sway * this.swayScale;
    this.camera.position.set(cx + swayX, cy + swayY, dist);
    const light = this.prevCam.light + (this.cam.light - this.prevCam.light) * alpha;
    this.ambient.intensity = LIGHTS.ambient * light;
    this.sun.intensity = LIGHTS.shaft * light;
    this.camera.lookAt(cx + swayX * 0.5, cy - C.lookDown, 0);
    this.camera.updateMatrixWorld();

    // Facing-frame rotation v shows mirrored for objects used from the right (side −1).
    for (const o of this.objects) {
      const v = o.prev + (o.value - o.prev) * alpha;
      for (const part of o.parts) part.group.rotation.z = v * part.scale * o.obj.side;
    }

    const w = this.world.water;
    if (this.water && w) {
      this.water.setLevel(w.prevLevel + (w.level - w.prevLevel) * alpha);
      this.water.update(t, cx);
      this.water.setReflect(0.03 + 0.4 * light ** 4); // a dark roof mirrors dark
      this.drips?.render(t, w.level, cx);
    }
    const furthestX = w?.furthest ?? c.x;
    const lamps = this.world.lamps;
    this.decorUpdate?.(t, {
      runnerX: this.runner.root.position.x,
      runnerY: this.runner.root.position.y,
      furthestX,
      lampAge: (id) => {
        const at = lamps.litAt.get(id);
        return at === undefined ? (lamps.isLit(id) ? Infinity : -1) : this.world.time - at;
      },
    });
    this.farRunners?.update(t, furthestX);
    this.lampTrail?.render(t);
    this.backdrop.setTime(t);
    if (this.runner.lampLight) {
      this.runner.lampLight.intensity = this.lampBase * this.lampLevel * (1 + 0.04 * Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1));
    }
    this.runner.setLampGlow(this.lampLevel);
    this.runner.root.updateMatrixWorld(true);
    this.runnerMat.update(this.camera, this.runner.lampWorld(this.lampPos));
    this.water?.setLamp(this.lampPos.x, this.lampPos.y, this.lampPos.z);
    return t;
  }

  // ------------------------------------------------------------------ camera

  /** The framing for the runner's x: its camera zone, or the default. */
  private zoneFraming(): { distance: number; height: number; light: number; climbLead: number } {
    const { x, y } = this.controller;
    const z = this.level.camera?.find((k) => x >= k.x0 && x < k.x1 && y >= (k.y0 ?? -Infinity) && y < (k.y1 ?? Infinity));
    return {
      distance: z?.distance ?? TUNING.camera.distance,
      height: z?.height ?? TUNING.camera.height,
      light: z?.light ?? 1,
      climbLead: z?.climbLead ?? 0,
    };
  }

  private updateCamera(dt: number): void {
    const C = TUNING.camera;
    const c = this.controller;
    this.prevCam = { x: this.cam.x, y: this.cam.y, distance: this.cam.distance, light: this.cam.light };
    if (this.cinematic) return;
    const zone = this.zoneFraming();
    const k = 1 - Math.exp(-C.zoneLag * dt);
    this.cam.distance += (zone.distance - this.cam.distance) * k;
    this.cam.light += (zone.light - this.cam.light) * k;
    this.cam.height += (zone.height - this.cam.height) * k;
    // Lead in the facing direction, eased, and only while moving or climbing out.
    const moving = Math.abs(c.vx) > 0.2;
    const leadTarget = moving ? c.facing * C.lookAhead : this.cam.lead * 0.98;
    this.cam.lead += (leadTarget - this.cam.lead) * (1 - Math.exp(-C.lookAheadLag * dt));
    // Vertical dead zone: the anchor only follows once the feet leave the zone, and
    // always settles on the ground height once standing.
    const footY = this.framedY();
    if (footY > this.cam.anchorY + C.deadZoneY) this.cam.anchorY = footY - C.deadZoneY;
    else if (footY < this.cam.anchorY - C.deadZoneY) this.cam.anchorY = footY + C.deadZoneY;
    if (c.grounded || c.mode === 'climb') this.cam.anchorY += (footY - this.cam.anchorY) * (1 - Math.exp(-2 * dt));
    // Climbs: look further up while going up (a ladder, a rising platform, a jump).
    const rising = (c.mode === 'climb' && c.vy > 0) || c.platformVy > 0.05 || (c.mode === 'air' && c.vy > 0);
    const climbTarget = zone.climbLead * (rising ? 1 : 0.55);
    this.cam.climb += (climbTarget - this.cam.climb) * (1 - Math.exp(-C.climbLeadLag * dt));
    const tx = c.x + this.cam.lead;
    const ty = this.cam.anchorY + this.cam.height + this.cam.climb;
    this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-C.lagX * dt));
    this.cam.y += (ty - this.cam.y) * (1 - Math.exp(-C.lagY * dt));
  }

  /**
   * Dev: place the runner standing at (x, y) and snap the camera there. Without y, it
   * stands on the highest walkable surface at x (machines posed for that x first).
   */
  teleport(x: number, y?: number): void {
    this.world.teleport(x, y);
    this.snapCamera();
  }

  /** After restoring a save: camera on the runner, and fade in like a respawn. */
  afterRestore(): void {
    for (const id of this.world.lamps.lit()) this.litLamps.add(id); // already burning: no sound
    this.snapCamera();
    this.sinceRespawn = 0;
  }

  /** Dev: the runner x that puts machine `id` at `phase` (for scripted screenshots). */
  xForPhase(id: string, phase: number): number {
    const s = this.machines.states.find((m) => m.def.id === id);
    if (!s) throw new Error(`no machine ${id}`);
    return xForPhase(s.def, phase);
  }

  /** The height the camera frames: the runner's feet, or the landing a lift is arriving at. */
  private framedY(): number {
    const r = this.world.ride;
    return r?.kind === 'arrive' ? r.stop.y : this.controller.y;
  }

  private snapCamera(): void {
    const c = this.controller;
    const footY = this.framedY();
    const zone = this.zoneFraming();
    const k = this.cinematic;
    if (k) {
      this.cam = { x: k.camX, y: k.camY, lead: 0, anchorY: c.y, distance: k.distance, height: zone.height, light: zone.light, climb: 0 };
      this.prevCam = { x: k.camX, y: k.camY, distance: k.distance, light: zone.light };
      return;
    }
    const climb = zone.climbLead * 0.55;
    this.cam = { x: c.x, y: footY + zone.height + climb, lead: 0, anchorY: footY, distance: zone.distance, height: zone.height, light: zone.light, climb };
    this.prevCam = { x: this.cam.x, y: this.cam.y, distance: zone.distance, light: zone.light };
  }
}
