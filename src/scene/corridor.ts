import {
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type ShaderMaterial,
} from 'three';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Input } from '../core/input';
import type { Interactable, LevelData, Solid } from '../data/level';
import { TEST_CORRIDOR } from '../data/testCorridor';
import { GeoBuilder, catwalk, gear, girder, ladder, pipeRun, truss, valveWheel } from '../kit';
import { INTERACTIONS } from '../interact/defs';
import { createBackdrop } from '../render/backdrop';
import { createLightShaft } from '../render/glow';
import { RunnerAnimator } from '../runner/animator';
import { RunnerController } from '../runner/controller';
import { createRunnerMaterial, type RunnerMaterial } from '../runner/material';
import { createRunnerModel, type RunnerModel } from '../runner/model';
import type { GameScene } from './types';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;


/**
 * Step 4 test corridor: the playable runner in a short level of platforms, gaps, a step,
 * a ladder to a one-way ledge, a crank, a valve and a lever. Visuals are built from the same level data
 * the controller collides against.
 *
 * Keys: A/D move, Shift run, Space jump, W/S climb (W also jumps away from ladders),
 * E use the nearest object (lever, valve, crank), K (dev) kill the runner.
 */
export class CorridorScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(TUNING.camera.fov, 16 / 9, 0.1, 400);

  private readonly level: LevelData;
  /** Public for dev tooling (scenario screenshots read and place the runner). */
  readonly controller: RunnerController;
  private readonly runner: RunnerModel;
  private readonly runnerMat: RunnerMaterial;
  private readonly animator: RunnerAnimator;
  private readonly backdrop = createBackdrop(this.camera);
  private readonly shaft: Mesh;
  private readonly bigGear: Mesh;
  /**
   * Interactable objects: the moving part(s) and the animated value (fixed step), its
   * previous value for interpolation, and `base` (where a one-shot left it).
   */
  private readonly objects: {
    obj: Interactable;
    parts: { group: Group; scale: number }[];
    value: number;
    prev: number;
    base: number;
  }[] = [];
  private readonly lampPos = new Vector3();
  private readonly lampBase: number;
  private seed = 4000;
  private killRequested = false;

  // Camera state (fixed step) and its previous value for interpolation.
  private cam = { x: 0, y: 0, lead: 0, anchorY: 0 };
  private prevCam = { x: 0, y: 0 };
  private time = 0;
  private prevTime = 0;

  constructor(private readonly input: Input, startX?: number) {
    this.level = TEST_CORRIDOR;
    this.controller = new RunnerController(this.level);
    if (startX !== undefined) {
      this.controller.x = this.controller.prevX = startX;
      this.controller.y = this.controller.prevY = this.groundAt(startX);
    }

    this.scene.fog = new Fog(PALETTE.fog, 1, 2); // enables the Pendulum fog chunks
    this.scene.add(this.backdrop.mesh);
    this.scene.add(new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));
    const sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft);
    sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(sun);

    const world = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const addBand = (b: GeoBuilder): void => {
      const mesh = new Mesh(b.build(), world);
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    };
    addBand(this.buildPlayfield());
    addBand(this.buildBackground());
    this.buildInteractables(world);

    this.bigGear = new Mesh(gear({ seed: 61, radius: 12, teeth: 36, thickness: 2, spokes: 6, tone: PALETTE.mid }), world);
    this.bigGear.position.set(18, 7, -42);
    this.scene.add(this.bigGear);

    this.shaft = createLightShaft({ color: PALETTE.fog, length: 30, topWidth: 1.2, bottomWidth: 4.5, intensity: 0.2 });
    this.shaft.position.set(16, 19, -12);
    this.shaft.rotation.z = -0.3;
    this.scene.add(this.shaft);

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
      if (e.code === 'KeyK' && !e.repeat) this.killRequested = true;
    });
    this.snapCamera();
  }

  update(dt: number): void {
    const c = this.controller;
    this.prevTime = this.time;
    this.time += dt;
    if (this.killRequested) {
      c.die();
      this.killRequested = false;
    }
    const wasDead = c.mode === 'dead';
    c.update(dt, this.input);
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
    });
    this.updateCamera(dt);
  }

  render(alpha: number): number {
    const c = this.controller;
    const t = this.prevTime + (this.time - this.prevTime) * alpha;
    this.runner.root.position.set(c.prevX + (c.x - c.prevX) * alpha, c.prevY + (c.y - c.prevY) * alpha, 0);
    this.animator.apply(alpha);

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

    this.bigGear.rotation.z = t * 0.03;
    this.backdrop.setTime(t);
    (this.shaft.material as ShaderMaterial).uniforms.uTime!.value = t;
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

  /** Dev: place the runner standing at (x, y) and snap the camera there. */
  teleport(x: number, y: number): void {
    const c = this.controller;
    c.respawn();
    c.x = c.prevX = x;
    c.y = c.prevY = y;
    this.snapCamera();
  }

  private snapCamera(): void {
    const c = this.controller;
    this.cam = { x: c.x, y: c.y + TUNING.camera.height, lead: 0, anchorY: c.y };
    this.prevCam = { x: this.cam.x, y: this.cam.y };
  }

  private groundAt(x: number): number {
    let best = this.level.spawn.y;
    let found = false;
    for (const s of this.level.solids) {
      if (s.oneWay || x < s.x0 || x > s.x1 || s.look === 'wall') continue;
      if (!found || s.top < best) best = s.top;
      found = true;
    }
    return best;
  }

  // ------------------------------------------------------------------ visuals

  private nextSeed(): number {
    return this.seed++;
  }

  /** Everything the runner touches, built from the level data. */
  private buildPlayfield(): GeoBuilder {
    const b = new GeoBuilder();
    const deck = PALETTE.mid;
    const rail = PALETTE.dark;
    for (const s of this.level.solids) this.buildSolid(b, s, deck, rail);
    for (const l of this.level.ladders) {
      b.addColored(ladder({ seed: this.nextSeed(), height: l.y1 - l.y0, tone: rail, standoff: 0.3 }), { x: l.x, y: l.y0, z: -0.45 });
      // The pipe the ladder is fixed to.
      b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(l.x, -12, -0.95), V(l.x, l.y1 + 6, -0.95)], radius: 0.22, tone: rail, flangeEvery: 1.8, endFlanges: false }));
    }
    return b;
  }

  private buildSolid(b: GeoBuilder, s: Solid, deck: number, rail: number): void {
    const w = s.x1 - s.x0;
    const cx = (s.x0 + s.x1) / 2;
    if (s.look === 'wall') {
      b.box(w, s.top - s.bottom, 3, PALETTE.dark, { x: cx, y: (s.top + s.bottom) / 2, z: -0.4 });
      b.addColored(girder({ seed: this.nextSeed(), length: s.top - s.bottom, size: 0.5, tone: PALETTE.black }), {
        x: s.x0 < 0 ? s.x1 - 0.25 : s.x0 + 0.25,
        y: (s.top + s.bottom) / 2,
        z: 1.1,
        rz: HALF_PI,
      });
      return;
    }
    if (s.look === 'block') {
      // A riveted machine housing to step up onto, with a catwalk deck on top.
      const h = s.top - (s.bottom - 6);
      b.box(w, h, 1.3, PALETTE.mid, { x: cx, y: s.top - h / 2, z: -0.05 }, { bottom: 0.4 });
      for (const x of [s.x0 + 0.15, s.x1 - 0.15]) {
        b.addColored(girder({ seed: this.nextSeed(), length: h, size: 0.3, tone: rail }), { x, y: s.top - h / 2, z: 0.62, rz: HALF_PI });
      }
      b.box(w + 0.1, 0.08, 1.3, deck, { x: cx, y: s.top - 0.04 });
      return;
    }
    // Catwalk: deck on top, rails, and support columns dropping into the mist.
    const rails = { front: true, back: !s.oneWay };
    b.addColored(catwalk({ seed: this.nextSeed(), length: w, depth: 1.2, tone: deck, railTone: rail, rails }), { x: cx, y: s.top });
    const supports = Math.max(2, Math.round(w / 4.5) + 1);
    for (let i = 0; i < supports; i++) {
      const x = s.x0 + 0.3 + (i * (w - 0.6)) / (supports - 1);
      b.addColored(girder({ seed: this.nextSeed(), length: 16, size: 0.3, tone: rail, rivets: false }), {
        x,
        y: s.top - 8.3,
        z: -0.35,
        rz: HALF_PI,
      });
    }
  }

  /** Mid-ground and far structures for depth (no collision). */
  private buildBackground(): GeoBuilder {
    const b = new GeoBuilder({ ao: { bottom: 0.6 } });
    const c = PALETTE.mid;
    for (const [x, z, w] of [
      [-4, -10, 2.4],
      [9, -14, 3],
      [21, -11, 2.6],
      [33, -15, 3.2],
    ] as const) {
      b.addColored(truss({ seed: this.nextSeed(), length: 44, height: w, panel: w, chord: 0.24, tone: c }), { x, y: 2, z, rz: HALF_PI });
    }
    b.addColored(truss({ seed: this.nextSeed(), length: 42, height: 1.6, depth: 1.2, panel: 1.8, chord: 0.2, tone: c, pattern: 'warren' }), { x: 14, y: 13, z: -20 });
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-12, -1.6, -5.5), V(40, -1.6, -5.5)], radius: 0.4, tone: c, flangeEvery: 3.3, endFlanges: false }));
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-12, 7, -8), V(12, 7, -8), V(12, -12, -8)], radius: 0.5, tone: c, flangeEvery: 3, endFlanges: false }));
    for (let x = -60; x <= 80; x += 16) b.box(6, 90, 8, c, { x, y: -15, z: -70 });
    b.box(170, 70, 2, c, { x: 10, y: -10, z: -75 });
    return b;
  }

  /** Static base + moving parts for each interactable, from its type's tuning. */
  private buildInteractables(material: MeshLambertMaterial): void {
    const I = TUNING.interact;
    for (const o of this.level.interactables) {
      const base = new GeoBuilder();
      const parts: { group: Group; scale: number }[] = [];
      // A moving part pivoting at (px, py, pz) in world space, mirrored for side −1 so its
      // geometry (built for a runner on the left) faces whoever uses it.
      const part = (b: GeoBuilder, px: number, py: number, pz: number, scale = 1): void => {
        const g = new Group();
        g.position.set(px, py, pz);
        g.scale.x = o.side;
        g.add(new Mesh(b.build(), material));
        this.scene.add(g);
        parts.push({ group: g, scale });
      };
      const { x, y } = o;

      if (o.type === 'lever') {
        base.box(0.3, I.lever.pivotY, 0.3, PALETTE.dark, { x, y: y + I.lever.pivotY / 2, z: -0.3 });
        base.box(0.4, 0.06, 0.4, PALETTE.mid, { x, y: y + 0.03, z: -0.3 });
        const h = new GeoBuilder();
        h.box(0.06, I.lever.gripHeight, 0.06, PALETTE.light, { y: I.lever.gripHeight / 2 });
        h.box(0.07, 0.07, 0.24, PALETTE.light, { y: I.lever.gripHeight });
        part(h, x, y + I.lever.pivotY, -0.3);
      } else if (o.type === 'valve') {
        // Supply pipe up from the deck into a wall pipe; the wheel faces the camera.
        const cy = y + I.valve.centerY;
        base.addColored(pipeRun({ seed: this.nextSeed(), points: [V(x, y - 0.3, -0.55), V(x, cy, -0.55), V(x, cy, -1.6)], radius: 0.12, tone: PALETTE.dark, flangeEvery: 0.6, segments: 8 }));
        const w = new GeoBuilder();
        w.addColored(valveWheel({ seed: this.nextSeed(), radius: I.valve.radius, tone: PALETTE.light, tag: false, spokes: 4 }));
        part(w, x, cy, -0.12);
      } else {
        // Gearbox with a crank on its face, driving a gear mounted behind it.
        const ay = y + I.crank.axleY;
        base.box(0.32, ay - y + 0.18, 0.34, PALETTE.dark, { x, y: (ay + 0.18 + y) / 2, z: -0.3 });
        base.box(0.4, 0.05, 0.42, PALETTE.mid, { x, y: ay + 0.2, z: -0.3 });
        base.cylinder(0.06, 0.06, 0.5, 8, PALETTE.mid, { x, y: ay, z: -0.3, rx: HALF_PI });
        const arm = new GeoBuilder();
        arm.box(I.crank.armLength + 0.05, 0.045, 0.04, PALETTE.light, { x: -I.crank.armLength / 2 });
        arm.cylinder(0.025, 0.025, 0.14, 6, PALETTE.light, { x: -I.crank.armLength, z: 0.07, rx: HALF_PI });
        part(arm, x, ay, -0.08);
        const gearX = x + o.side * 0.05;
        const gy = ay + 0.62;
        base.box(0.12, gy - ay, 0.12, PALETTE.dark, { x: gearX, y: (ay + gy) / 2, z: -0.65 });
        const gr = new GeoBuilder();
        gr.addColored(gear({ seed: this.nextSeed(), radius: 0.45, tone: PALETTE.mid, thickness: 0.08, spokes: 5 }));
        part(gr, gearX, gy, -0.6, -I.crank.gearRatio);
      }
      this.scene.add(new Mesh(base.build(), material));
      this.objects.push({ obj: o, parts, value: 0, prev: 0, base: 0 });
    }
  }
}
