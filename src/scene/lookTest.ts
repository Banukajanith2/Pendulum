import {
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type ShaderMaterial,
} from 'three';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import { Rng } from '../core/rng';
import {
  GeoBuilder,
  cable,
  catwalk,
  chain,
  gear,
  girder,
  ladder,
  pipeRun,
  rockWall,
  sluiceGate,
  truss,
  valveWheel,
} from '../kit';
import { createBackdrop } from '../render/backdrop';
import { createHalo, createLightShaft } from '../render/glow';
import { createWater, type Water } from '../render/water';
import { createRunnerMaterial, type RunnerMaterial } from '../runner/material';
import { createRunnerModel, type RunnerModel } from '../runner/model';
import type { GameScene } from './types';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/** Camera framing for the side-on view. Gameplay plane is z = 0. */
const CAM = { y: 2.6, z: 16, lookDown: 0.6, fov: 35, panSpeed: 3, panLimit: 8, lag: 2.5, sway: 0.035 };

/** Where the post lamp's bulb hangs, in world space. */
const LAMP = V(0.35, 1.95, 0.05);

/** Where the runner stands on the catwalk. */
const RUNNER_X = -2.4;

/** Where the light shaft enters and how it leans. Used to place its glint on the water. */
const SHAFT = { x: 9, y: 21, z: -11, lean: -0.36, length: 34 };
const WATER_LEVEL = -5.2;

/**
 * Static look-test scene for the art style (steps 2–3). Five depth bands:
 *   foreground silhouette (z ≈ +4.5), playfield (z ≈ 0), mid-ground (z −5…−21),
 *   far machinery (z −30…−75), fog wall (backdrop at infinity).
 * A/D pans the camera so the parallax between bands can be judged.
 */
export class LookTestScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CAM.fov, 16 / 9, 0.1, 400);

  private readonly backdrop = createBackdrop(this.camera);
  private readonly bigGear: Mesh;
  private readonly smallGear: Mesh;
  private readonly shaft: Mesh;
  private readonly water: Water;
  private readonly runner: RunnerModel;
  private readonly runnerMat: RunnerMaterial;
  private readonly runnerLampBase: number;
  private readonly lampPos = new Vector3();
  private readonly camDist: number;
  private seed = 1000;

  private time = 0;
  private prevTime = 0;
  private camX = 0;
  private prevCamX = 0;
  private camTarget = 0;

  /**
   * @param startX camera x offset at start
   * @param camDist camera distance from the playfield (default 16). Smaller values move
   *   in and aim at the runner, for character close-ups.
   */
  constructor(private readonly input: Input, startX = 0, camDist: number = CAM.z) {
    this.camX = this.prevCamX = this.camTarget = startX;
    this.camDist = camDist;
    // Values are ignored by the Pendulum fog chunks; the object just enables USE_FOG.
    this.scene.fog = new Fog(PALETTE.fog, 1, 2);
    this.scene.add(this.backdrop.mesh);

    const world = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const addBand = (b: GeoBuilder): Mesh => {
      const mesh = new Mesh(b.build(), world);
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      return mesh;
    };

    // Lights: an ambient fill, the pale shaft from above, and the runner's own lamp (added
    // with the runner below). That is the two light sources the art rules allow. Every other
    // lamp, like the post lamp, is glow only: emissive bulb and halos, no light.
    this.scene.add(new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));
    const sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft);
    sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(sun);

    this.runnerMat = createRunnerMaterial();
    this.runner = createRunnerModel(this.runnerMat.material);
    this.runner.root.position.set(RUNNER_X, 0, 0.05);
    this.runnerLampBase = this.runner.lampLight?.intensity ?? 0;
    this.scene.add(this.runner.root);

    addBand(this.buildForeground());
    addBand(this.buildPlayfield());
    addBand(this.buildMidground());
    addBand(this.buildFar());

    // Colossal gears in the haze, separate so they can turn.
    this.bigGear = new Mesh(
      gear({ seed: 51, radius: 15, teeth: 44, toothDepth: 1.1, thickness: 2.4, spokes: 6, hubRadius: 2.2, rimWidth: 1.8, tone: PALETTE.mid }),
      world,
    );
    this.bigGear.position.set(15, 5, -45);
    this.smallGear = new Mesh(
      gear({ seed: 52, radius: 7.4, teeth: 22, toothDepth: 1.0, thickness: 2.0, spokes: 5, hubRadius: 1.3, rimWidth: 1.1, tone: PALETTE.mid }),
      world,
    );
    this.smallGear.position.set(-5.5, 17.2, -47);
    this.scene.add(this.bigGear, this.smallGear);

    // The lamp: emissive bulb plus two halos (tight glow and a warm tint in the haze).
    const bulb = new Mesh(
      new CylinderGeometry(0.06, 0.09, 0.16, 6),
      new MeshBasicMaterial({ color: new Color(PALETTE.amber).multiplyScalar(5), fog: false }),
    );
    bulb.position.copy(LAMP);
    this.scene.add(bulb);
    const halo = createHalo(PALETTE.amber, 0.7, 0.9);
    halo.position.copy(LAMP).add(V(0, 0, 0.12));
    this.scene.add(halo);
    // Tints the fog warm around the lamp. Additive would vanish against the bright haze.
    const bloom = createHalo(PALETTE.amber, 3.4, 0.28, 'tint');
    bloom.position.copy(LAMP).add(V(0, 0, -0.85)); // behind the catwalk: tints the haze, not the props
    bloom.renderOrder = 1;
    this.scene.add(bloom);

    // Pale shaft from a crack high up on the right, falling down-left through the mid-ground.
    this.shaft = createLightShaft({ color: PALETTE.fog, length: SHAFT.length, topWidth: 1.2, bottomWidth: 5, intensity: 0.22 });
    this.shaft.position.set(SHAFT.x, SHAFT.y, SHAFT.z);
    this.shaft.rotation.z = SHAFT.lean;
    this.scene.add(this.shaft);

    // Rising water far below the catwalk, catching the shaft where it lands.
    this.water = createWater({ width: 90, depth: 50, x: 0, z: -18, level: WATER_LEVEL });
    const drop = (SHAFT.y - WATER_LEVEL) / Math.cos(SHAFT.lean);
    this.water.addGlint(SHAFT.x + Math.sin(SHAFT.lean) * drop, SHAFT.z, 9, PALETTE.fog, 0.55);
    this.water.addGlint(RUNNER_X + 0.6, -6.5, 5, PALETTE.amber, 0.22); // faint reflection of the runner's lamp
    this.scene.add(this.water.group);

    this.placeCamera(this.camX, 0);
  }

  update(dt: number): void {
    this.prevTime = this.time;
    this.prevCamX = this.camX;
    this.time += dt;

    this.camTarget = Math.max(-CAM.panLimit, Math.min(CAM.panLimit, this.camTarget + this.input.axisX() * CAM.panSpeed * dt));
    this.camX += (this.camTarget - this.camX) * (1 - Math.exp(-CAM.lag * dt));
  }

  render(alpha: number): number {
    const t = this.prevTime + (this.time - this.prevTime) * alpha;
    this.placeCamera(this.prevCamX + (this.camX - this.prevCamX) * alpha, t);

    this.bigGear.rotation.z = t * 0.025;
    this.smallGear.rotation.z = -t * 0.025 * (44 / 22) + 0.07;
    this.backdrop.setTime(t);
    this.water.update(t);
    (this.shaft.material as ShaderMaterial).uniforms.uTime!.value = t;
    // Barely-there flicker, never a strobe.
    if (this.runner.lampLight) {
      this.runner.lampLight.intensity = this.runnerLampBase * (1 + 0.04 * Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1));
    }
    this.runner.root.updateMatrixWorld(true);
    this.runnerMat.update(this.camera, this.runner.lampWorld(this.lampPos));
    return t;
  }

  private placeCamera(x: number, t: number): void {
    const swayY = Math.sin(t * 0.37) * CAM.sway;
    const swayX = Math.sin(t * 0.23 + 1.3) * CAM.sway * 0.6;
    // Close-ups (camDist < default) slide down to the runner's eye line and aim at them.
    const k = Math.min(1, Math.max(0, (this.camDist - 3) / (CAM.z - 3)));
    const camY = 0.9 + (CAM.y - 0.9) * k;
    const lookY = 0.65 + (CAM.y - CAM.lookDown - 0.65) * k;
    const baseX = k < 1 ? RUNNER_X + (x - RUNNER_X) * k : x;
    this.camera.position.set(baseX + swayX, camY + swayY, this.camDist);
    this.camera.lookAt(baseX + swayX * 0.5, lookY, 0);
    this.camera.updateMatrixWorld();
  }

  private nextSeed(): number {
    return this.seed++;
  }

  // ---------------------------------------------------------------- bands

  /** Near-black silhouettes that frame the screen: a column, a ceiling beam, a pipe, a chain. */
  private buildForeground(): GeoBuilder {
    const b = new GeoBuilder({ ao: { bottom: 0.8 } });
    const c = PALETTE.black;
    // Partial framing only: a column on the left, a beam that breaks off before the
    // right edge, a pipe sliver at the bottom. Never a closed rectangle.
    for (const x of [-6.0, 17, -27]) {
      b.addColored(girder({ seed: this.nextSeed(), length: 24, size: 1.1, tone: c }), { x, y: 2, z: 4.5, rz: HALF_PI });
      b.bar(V(x + 0.5, 4.4, 4.5), V(x + 2.4, 6.2, 4.5), 0.22, 0.35, c); // knee brace
    }
    b.addColored(girder({ seed: this.nextSeed(), length: 26, size: 0.8, tone: c }), { x: -12, y: 6.35, z: 4.5 });
    b.box(0.5, 0.25, 0.7, c, { x: 1.1, y: 6.0, z: 4.5, rz: -0.5 }); // torn end
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-40, -1.3, 5), V(40, -1.3, 5)], radius: 0.42, tone: c, flangeEvery: 3.1 }));
    chain(b, c, -3.4, 6.0, 4.4, 4.5); // short drop from the beam, near the column
    b.box(0.08, 0.3, 0.08, c, { x: -3.4, y: 4.3, z: 4.5, rz: 0.4 }); // hook
    return b;
  }

  /** The gameplay plane: catwalk, lamp post, ladder up a colossal pipe, valve wheel, figure. */
  private buildPlayfield(): GeoBuilder {
    const b = new GeoBuilder();
    const deck = PALETTE.mid;
    const rail = PALETTE.dark;

    b.addColored(catwalk({ seed: this.nextSeed(), length: 36, depth: 1.2, tone: deck, railTone: rail }));

    // Supports under the catwalk dropping into the dark mist, with cross bracing.
    const supports = [-15, -10.5, -6, -1.5, 3, 7.5, 12, 16.5];
    for (const x of supports) {
      b.addColored(girder({ seed: this.nextSeed(), length: 20, size: 0.34, tone: rail, rivets: false }), {
        x,
        y: -10.3,
        z: -0.35,
        rz: HALF_PI,
      });
    }
    for (let i = 0; i < supports.length - 1; i++) {
      const x0 = supports[i]!;
      const x1 = supports[i + 1]!;
      b.bar(V(x0, -0.6, -0.35), V(x1, -4.2, -0.35), 0.12, 0.12, rail);
      b.bar(V(x1, -0.6, -0.35), V(x0, -4.2, -0.35), 0.12, 0.12, rail);
      b.box(x1 - x0, 0.14, 0.14, rail, { x: (x0 + x1) / 2, y: -4.2, z: -0.35 });
    }

    // Scale anchor: a colossal riveted pipe with a human-sized ladder beside it.
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(5.7, -20, -2.4), V(5.7, 26, -2.4)], radius: 1.35, tone: PALETTE.mid, flangeEvery: 2.6, segments: 14 }));
    b.addColored(ladder({ seed: this.nextSeed(), height: 4.4, tone: rail, standoff: 0.2 }), { x: 3.75, z: -0.42 });
    b.addColored(catwalk({ seed: this.nextSeed(), length: 7.9, depth: 1.0, tone: deck, railTone: rail, rails: { front: true, back: false } }), {
      x: 7.05,
      y: 4.4,
      z: -0.75,
    });
    b.bar(V(4.4, 4.2, -1.1), V(4.4, 2.6, -1.9), 0.14, 0.14, rail); // ledge bracket into the pipe
    b.bar(V(9.5, 4.2, -1.1), V(7.0, 2.0, -2.2), 0.14, 0.14, rail);

    // Valve on a service pipe that bends into the big pipe: wheel and brass tag.
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(1.9, 0, -0.62), V(1.9, 3.25, -0.62), V(4.5, 3.25, -0.62)], radius: 0.11, tone: rail, flangeEvery: 1.6, segments: 6 }));
    b.addColored(valveWheel({ seed: this.nextSeed(), radius: 0.27, tone: PALETTE.mid, wear: 0.15 }), { x: 1.9, y: 1.35, z: -0.25 });

    // Lamp post with a bracket arm and a short chain down to the lamp housing.
    b.box(0.08, 2.5, 0.08, rail, { x: -0.25, y: 1.25, z: -0.1 });
    b.box(0.75, 0.06, 0.06, rail, { x: 0.1, y: 2.45, z: -0.1 });
    b.bar(V(-0.25, 2.1, -0.1), V(0.1, 2.45, -0.1), 0.04, 0.04, rail);
    chain(b, rail, LAMP.x, 2.42, LAMP.y + 0.14, LAMP.z - 0.1, 0.07);
    b.cylinder(0.02, 0.12, 0.08, 6, rail, { x: LAMP.x, y: LAMP.y + 0.11, z: LAMP.z }); // hood

    return b;
  }

  /** Trusses, towers, buttresses and pipe runs at mid distance. Fog lifts their value. */
  private buildMidground(): GeoBuilder {
    const b = new GeoBuilder({ ao: { bottom: 0.6 } });
    // One value step lighter than the playfield, so the bands separate before fog.
    const c = PALETTE.mid;
    const rng = new Rng(7);

    b.addColored(truss({ seed: this.nextSeed(), length: 41, height: 2.4, panel: 2.4, chord: 0.22, tone: c }), {
      x: -10,
      y: -1.5,
      z: -9,
      rz: HALF_PI,
    });
    b.addColored(truss({ seed: this.nextSeed(), length: 48, height: 3.4, panel: 3.4, chord: 0.3, tone: c, damage: 0.08 }), {
      x: 15,
      y: 2,
      z: -17,
      rz: HALF_PI,
    });
    // High bridge pushed back into the haze so it doesn't double the foreground beam.
    b.addColored(truss({ seed: this.nextSeed(), length: 27, height: 1.7, depth: 1.4, panel: 1.8, chord: 0.2, tone: c, pattern: 'warren' }), {
      x: -0.5,
      y: 15.5,
      z: -21,
    });

    // Concrete buttresses of different widths, with stepped caps.
    b.box(4.2, 44, 3, c, { x: -18, y: -2, z: -15 });
    b.box(5.2, 1.2, 3.6, c, { x: -18, y: 20.6, z: -15 });
    b.box(1.8, 36, 1.8, c, { x: 3.2, y: -4, z: -17 });
    b.box(2.6, 0.8, 2.4, c, { x: 3.2, y: 14.2, z: -17 });
    b.addColored(girder({ seed: this.nextSeed(), length: 22, size: 0.8, tone: c }), { x: -8, y: 13.6, z: -16 });
    b.bar(V(-15.9, 7, -15.5), V(-10, 13.2, -15.5), 0.45, 0.45, c);
    b.bar(V(2.3, 8, -16.5), V(-3, 13.2, -16.5), 0.4, 0.4, c);
    b.addColored(girder({ seed: this.nextSeed(), length: 36, size: 0.7, tone: c }), { x: 8.4, y: 2, z: -9, rz: HALF_PI });

    // Pipe runs behind the catwalk, one turning down into the mist.
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-40, -1.7, -5.5), V(-3.6, -1.7, -5.5), V(-3.6, -22, -5.5)], radius: 0.4, tone: c, flangeEvery: 3.3 }));
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-3.6, -1.7, -5.5), V(40, -1.7, -5.5)], radius: 0.4, tone: c, flangeEvery: 3.3 }));
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-40, -2.6, -6.2), V(40, -2.6, -6.2)], radius: 0.26, tone: c, flangeEvery: 2.8, segments: 8 }));
    b.addColored(pipeRun({ seed: this.nextSeed(), points: [V(-24, 6.5, -12), V(-12, 6.5, -12)], radius: 0.55, tone: c, flangeEvery: 2.9 }));

    // Cables slung between the structures, with a few small hanging weights.
    cable(b, c, V(-10, 18.2, -9), V(15, 24.5, -17), 4.5, 0.06, 18);
    cable(b, c, V(-18, 12, -15), V(3.2, 12.8, -17), 2.2, 0.05, 14);
    for (let i = 0; i < 4; i++) {
      const t = 0.2 + i * 0.2 + rng.range(-0.04, 0.04);
      const x = -10 + 25 * t;
      const y = 18.2 + 6.3 * t - 4.5 * 4 * t * (1 - t);
      const z = -9 - 8 * t;
      b.box(0.04, 0.9, 0.04, c, { x, y: y - 0.45, z });
      b.box(0.28, 0.35, 0.28, c, { x, y: y - 1.0, z });
    }
    return b;
  }

  /** Far machinery: gear supports, sluice gate, cavern rock, dam buttresses, a distant gantry. */
  private buildFar(): GeoBuilder {
    const b = new GeoBuilder({ ao: { bottom: 0.7 } });
    const c = PALETTE.mid;

    // A-frame legs and axle housing for the big gear (gear meshes are separate).
    b.bar(V(15, 5, -47), V(5, -30, -47), 1.6, 1.6, c);
    b.bar(V(15, 5, -47), V(25, -30, -47), 1.6, 1.6, c);
    b.cylinder(2.6, 2.6, 4, 10, c, { x: 15, y: 5, z: -46, rx: HALF_PI });
    b.bar(V(-5.5, 17.2, -49), V(-12, -30, -49), 1.1, 1.1, c);
    b.cylinder(1.5, 1.5, 3.4, 8, c, { x: -5.5, y: 17.2, z: -48, rx: HALF_PI });

    // A sluice gate half raised, set into the far wall.
    b.addColored(sluiceGate({ seed: this.nextSeed(), width: 10, height: 12, tone: c, open: 0.35 }), { x: -25, y: -8, z: -38 });

    // Cavern rock closing in at the upper left, above the dam.
    b.addColored(rockWall({ seed: this.nextSeed(), width: 40, height: 22, tone: c, relief: 2.4, detail: 0.5 }), {
      x: -42,
      y: 14,
      z: -55,
      ry: 0.35,
    });

    // The dam wall: a rhythm of enormous buttresses almost lost in the fog.
    for (let x = -75; x <= 75; x += 16) {
      b.box(6, 90, 8, c, { x, y: -15, z: -70 });
      b.box(8, 2, 9, c, { x, y: 30.5, z: -70 });
    }
    b.box(170, 70, 2, c, { x: 0, y: -10, z: -75 });

    // Distant gantry (later, other runners will walk along it).
    b.addColored(truss({ seed: this.nextSeed(), length: 32, height: 1.2, depth: 1.0, panel: 1.6, chord: 0.16, tone: c, pattern: 'warren' }), {
      x: -22,
      y: 11.5,
      z: -32,
    });
    for (let x = -36; x <= -8; x += 7) b.box(0.3, 20, 0.3, c, { x, y: 1.5, z: -32 });
    return b;
  }
}
