import { DirectionalLight, Fog, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, Vector3, type ShaderMaterial } from 'three';
import type { Ambience, SoundEvent } from '../audio/events';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import { GeoBuilder, chain, girder, mixHex, pipeRun } from '../kit';
import { createBackdrop } from '../render/backdrop';
import { createLightShaft } from '../render/glow';
import { RunnerAnimator } from '../runner/animator';
import { createRunnerMaterial, type RunnerMaterial } from '../runner/material';
import { createRunnerModel, type RunnerModel } from '../runner/model';

const HALF_PI = Math.PI / 2;
const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ease in and out, with a long steady middle (a heavy lift getting going, then braking). */
function rideCurve(u: number): number {
  const a = 0.22; // share of the ride spent speeding up (and braking)
  const v = 1 / (1 - a); // top speed so the area is 1
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < a) return (v * u * u) / (2 * a);
  if (u > 1 - a) return 1 - (v * (1 - u) * (1 - u)) / (2 * a);
  return v * (u - a / 2);
}

/**
 * Between zones, with no gameplay: the runner stands in a service lift's cage and rides up
 * a long shaft through the fog. The chain runs, girders pass, it brakes and clunks to a
 * stop as the screen goes dark. Implements what Game needs from a scene.
 */
export class LiftTransition {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(TUNING.camera.fov, 16 / 9, 0.1, 400);
  onSound: ((e: SoundEvent) => void) | null = null;
  /** The runner's lantern (always lit here). */
  lampLevel = 1;

  private readonly backdrop = createBackdrop(this.camera);
  private readonly cage: Mesh;
  private readonly runner: RunnerModel;
  private readonly runnerMat: RunnerMaterial;
  private readonly animator: RunnerAnimator;
  private readonly lampPos = new Vector3();
  private readonly shafts: Mesh[] = [];
  private time = 0;
  private prevTime = 0;
  private started = false;
  private stopped = false;

  constructor() {
    const T = TUNING.transition;
    this.scene.fog = new Fog(PALETTE.fog, 1, 2); // enables the Pendulum fog chunks
    this.scene.add(this.backdrop.mesh);
    this.scene.add(new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));
    const sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft * 0.85);
    sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(sun);
    const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });

    // The cage: deck, corner posts, a barred back, a roof with its hoist eye.
    const c = new GeoBuilder();
    const w = 2.0;
    const H = 2.3;
    c.box(w, 0.2, 1.4, PALETTE.mid, { y: -0.1 }, { bottom: 0.6 });
    c.box(w + 0.04, 0.05, 1.44, PALETTE.light, { y: -0.025, z: 0 });
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-0.66, 0.66]) c.box(0.07, H, 0.07, PALETTE.dark, { x, y: H / 2, z });
    for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.2) c.box(0.025, H, 0.025, PALETTE.dark, { x, y: H / 2, z: -0.66 });
    for (const y of [H * 0.45, H]) {
      c.box(w, 0.06, 0.06, PALETTE.mid, { y, z: 0.66 });
      c.box(w, 0.06, 0.06, PALETTE.mid, { y, z: -0.66 });
    }
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (let z = -0.45; z < 0.6; z += 0.3) c.box(0.025, H * 0.45, 0.025, PALETTE.dark, { x, y: H * 0.22, z });
    c.box(w, 0.08, 1.4, PALETTE.mid, { y: H + 0.04 });
    c.box(0.3, 0.3, 0.3, PALETTE.dark, { y: H + 0.25 });
    chain(c, PALETTE.light, 0, H + 26, H + 0.4, 0);
    this.cage = new Mesh(c.build(), material);
    this.scene.add(this.cage);

    // The shaft it rides: guide rails, cross girders every few metres, pipes, and the walls
    // fading into the fog. Built tall enough for the whole ride.
    const s = new GeoBuilder({ ao: { bottom: 0.6 } });
    const top = T.rise + 14;
    const wallTone = mixHex(PALETTE.dark, PALETTE.mid, 0.5);
    for (const x of [-1.25, 1.25]) s.box(0.14, top + 10, 0.14, PALETTE.black, { x, y: top / 2 - 5, z: -0.75 });
    s.box(9, top + 10, 0.5, wallTone, { x: 0, y: top / 2 - 5, z: -3.6 }, { bottom: 0.4 });
    for (let y = -4; y < top; y += 3.2) {
      s.addColored(girder({ seed: 300 + Math.round(y * 10), length: 9.5, size: 0.4, tone: PALETTE.dark }), { x: 0, y, z: -3.2 });
      s.box(9, 0.08, 0.1, PALETTE.black, { x: 0, y: y + 1.6, z: -3.3 });
    }
    s.addColored(pipeRun({ seed: 77, points: [V(-3.2, -6, -2.6), V(-3.2, top, -2.6)], radius: 0.22, tone: PALETTE.mid, flangeEvery: 2.7, endFlanges: false }));
    s.addColored(pipeRun({ seed: 78, points: [V(3.6, -6, -2.2), V(3.6, top, -2.2)], radius: 0.14, tone: PALETTE.dark, flangeEvery: 2.2, endFlanges: false }));
    // Near girders crossing in front, close to the camera: they rush past (the speed).
    // (At the sides only: never across the cage and the runner.)
    for (let y = 1, i = 0; y < top; y += 5.1, i++) {
      const side = i % 2 ? 1 : -1;
      s.addColored(girder({ seed: 500 + i, length: 5, size: 0.45, tone: PALETTE.black }), { x: side * 5.2, y, z: 3.0 });
    }
    // Far layer: the open shaft beyond, columns into the fog.
    for (let x = -24; x <= 24; x += 8) s.box(2.2, top + 40, 2.2, PALETTE.mid, { x, y: top / 2, z: -26 });
    for (let y = 0; y < top; y += 9) {
      s.addColored(girder({ seed: 700 + y, length: 50, size: 0.7, tone: PALETTE.mid }), { x: 0, y: y + 3, z: -24, rz: 0 });
      s.addColored(girder({ seed: 800 + y, length: 12, size: 0.5, tone: PALETTE.mid }), { x: -10, y: y + 7, z: -18, rz: HALF_PI });
    }
    const shaft = new Mesh(s.build(), material);
    shaft.matrixAutoUpdate = false;
    this.scene.add(shaft);
    // Pale light falling from far above.
    for (const [x, z, lean] of [
      [-4, -10, 0.2],
      [5, -14, -0.25],
    ] as const) {
      const m = createLightShaft({ color: PALETTE.fog, length: 40, topWidth: 1.2, bottomWidth: 5, intensity: 0.16 });
      m.position.set(x, top + 6, z);
      m.rotation.z = lean;
      this.scene.add(m);
      this.shafts.push(m);
    }

    this.runnerMat = createRunnerMaterial();
    this.runner = createRunnerModel(this.runnerMat.material);
    this.runner.root.position.set(-0.25, 0, 0);
    this.scene.add(this.runner.root);
    this.animator = new RunnerAnimator(this.runner);
    this.update(0);
    this.render(1);
  }

  get done(): boolean {
    return this.time >= TUNING.transition.duration;
  }

  /** The cage's height for a time. */
  private rideY(t: number): number {
    const T = TUNING.transition;
    const ride = T.duration - 0.6; // still for a beat after the clunk
    return T.rise * rideCurve((t - 0.4) / (ride - 0.4));
  }

  update(dt: number): void {
    this.prevTime = this.time;
    this.time += dt;
    const T = TUNING.transition;
    if (!this.started && this.time > 0.4) {
      this.started = true;
      this.onSound?.({ type: 'liftStart' });
    }
    if (!this.stopped && this.time > T.duration - 0.6) {
      this.stopped = true;
      this.onSound?.({ type: 'liftStop' });
    }
    this.animator.update(dt, {
      mode: 'ground',
      interact: null,
      vx: 0,
      vy: 0,
      dx: 0,
      facing: 1,
      landImpact: 0,
      landTime: 99,
      climbDistance: 0,
      deathTime: 0,
      crushed: false,
    });
  }

  render(alpha: number): number {
    const t = this.prevTime + (this.time - this.prevTime) * alpha;
    const y = this.rideY(t);
    this.cage.position.y = y;
    this.runner.root.position.y = y;
    this.animator.apply(alpha);
    // The camera rides along, a little behind the cage's motion, slightly from below.
    const lag = this.rideY(t - 0.25);
    this.camera.position.set(1.3, lag + 1.5, 8.2);
    this.camera.lookAt(0, lag + 1.9, 0);
    this.camera.updateMatrixWorld();
    for (const m of this.shafts) (m.material as ShaderMaterial).uniforms.uTime!.value = t;
    this.backdrop.setTime(t);
    this.runner.setLampGlow(this.lampLevel);
    this.runner.root.updateMatrixWorld(true);
    this.runnerMat.update(this.camera, this.runner.lampWorld(this.lampPos));
    return t;
  }

  fade(): number {
    const T = TUNING.transition;
    const t = this.time;
    return Math.max(1 - smoothstep(0, T.fadeIn, t), smoothstep(T.duration - T.fadeOut, T.duration, t));
  }

  ambience(): Ambience {
    const T = TUNING.transition;
    const ride = T.duration - 0.6;
    const u = (this.time - 0.4) / (ride - 0.4);
    const speed = u > 0 && u < 1 ? (this.rideY(this.time + 0.05) - this.rideY(this.time - 0.05)) / 0.1 / (T.rise / ride) : 0;
    return { x: 0, enclosed: 0.55, machine: 0, depth: 0, lift: Math.min(1, speed) };
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material as unknown;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const x of list) (x as { dispose?: () => void }).dispose?.();
    });
  }
}
