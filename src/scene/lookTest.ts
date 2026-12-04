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
  PointLight,
  Scene,
  TorusGeometry,
  Vector3,
  type ShaderMaterial,
} from 'three';
import { LIGHTS } from '../config/look';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import { Rng } from '../core/rng';
import { GeoBuilder } from '../kit/builder';
import {
  cable,
  catwalk,
  chain,
  figureStandIn,
  gearGeometry,
  girder,
  ladder,
  pipe,
  trussSpan,
  trussTower,
} from '../kit/parts';
import { createBackdrop } from '../render/backdrop';
import { createHalo, createLightShaft } from '../render/glow';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Camera framing for the side-on view. Gameplay plane is z = 0. */
const CAM = { y: 2.6, z: 16, lookDown: 0.6, fov: 35, panSpeed: 3, panLimit: 8, lag: 2.5, sway: 0.035 };

/** Where the lamp bulb hangs, in world space. */
const LAMP = V(0.35, 1.95, 0.05);

/**
 * Static look-test scene for the art style (step 2). Five depth bands:
 *   foreground silhouette (z ≈ +4.5), playfield (z ≈ 0), mid-ground (z −5…−17),
 *   far machinery (z −30…−70), fog wall (backdrop at infinity).
 * A/D pans the camera so the parallax between bands can be judged.
 */
export class LookTestScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CAM.fov, 16 / 9, 0.1, 400);

  private readonly backdrop = createBackdrop(this.camera);
  private readonly bigGear: Mesh;
  private readonly smallGear: Mesh;
  private readonly lampLight: PointLight;
  private readonly shaft: Mesh;

  private time = 0;
  private prevTime = 0;
  private camX = 0;
  private prevCamX = 0;
  private camTarget = 0;

  constructor(private readonly input: Input) {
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

    // Lights: an ambient fill, the pale shaft from above, and the amber lamp. That is the
    // two light sources the art rules allow, plus ambient.
    this.scene.add(new HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));
    const sun = new DirectionalLight(LIGHTS.shaftColor, LIGHTS.shaft);
    sun.position.set(0.34, 0.94, 0.25).multiplyScalar(30);
    this.scene.add(sun);
    this.lampLight = new PointLight(LIGHTS.lampColor, LIGHTS.lamp, LIGHTS.lampRange, LIGHTS.lampDecay);
    this.lampLight.position.copy(LAMP).add(V(0, -0.15, 0.25));
    this.scene.add(this.lampLight);

    addBand(this.buildForeground());
    addBand(this.buildPlayfield());
    addBand(this.buildMidground());
    addBand(this.buildFar());

    // Colossal gears in the haze, separate so they can turn.
    this.bigGear = new Mesh(
      gearGeometry({ radius: 15, teeth: 44, toothDepth: 1.1, thickness: 2.4, spokes: 6, hubRadius: 2.2, rimWidth: 1.8 }),
      world,
    );
    this.bigGear.position.set(15, 5, -45);
    this.smallGear = new Mesh(
      gearGeometry({ radius: 7.4, teeth: 22, toothDepth: 1.0, thickness: 2.0, spokes: 5, hubRadius: 1.3, rimWidth: 1.1 }),
      world,
    );
    this.smallGear.position.set(-5.5, 17.2, -47);
    for (const g of [this.bigGear, this.smallGear]) {
      const colors = new GeoBuilder({ bottom: 0.75 }).add(g.geometry, PALETTE.mid).build();
      g.geometry.dispose();
      g.geometry = colors;
      this.scene.add(g);
    }

    // The lamp: emissive bulb plus two halos (tight glow and a wide bloom in the haze).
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
    this.shaft = createLightShaft({ color: PALETTE.fog, length: 34, topWidth: 1.2, bottomWidth: 5, intensity: 0.22 });
    this.shaft.position.set(9, 21, -11);
    this.shaft.rotation.z = -0.36;
    this.scene.add(this.shaft);

    this.placeCamera(0, 0);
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
    (this.shaft.material as ShaderMaterial).uniforms.uTime!.value = t;
    // Barely-there flicker, never a strobe.
    this.lampLight.intensity = LIGHTS.lamp * (1 + 0.04 * Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1));
    return t;
  }

  private placeCamera(x: number, t: number): void {
    const swayY = Math.sin(t * 0.37) * CAM.sway;
    const swayX = Math.sin(t * 0.23 + 1.3) * CAM.sway * 0.6;
    this.camera.position.set(x + swayX, CAM.y + swayY, CAM.z);
    this.camera.lookAt(x + swayX * 0.5, CAM.y - CAM.lookDown, 0);
    this.camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- bands

  /** Near-black silhouettes that frame the screen: a column, a ceiling beam, a pipe, a chain. */
  private buildForeground(): GeoBuilder {
    const b = new GeoBuilder({ bottom: 0.8 });
    const c = PALETTE.black;
    // Partial framing only: a column on the left, a beam that breaks off before the
    // right edge, a pipe sliver at the bottom. Never a closed rectangle.
    for (const x of [-6.0, 17, -27]) {
      girder(b, c, x, 2, 4.5, 24, 1.1, true);
      b.bar(V(x + 0.5, 4.4, 4.5), V(x + 2.4, 6.2, 4.5), 0.22, 0.35, c); // knee brace
    }
    girder(b, c, -12, 6.35, 4.5, 26, 0.8, false); // ends near x = 1
    b.box(0.5, 0.25, 0.7, c, { x: 1.1, y: 6.0, z: 4.5, rz: -0.5 }); // torn end
    pipe(b, c, V(-40, -1.3, 5), V(40, -1.3, 5), 0.42, 3.1, 10);
    chain(b, c, -3.4, 6.0, 4.4, 4.5); // short drop from the beam, near the column
    b.box(0.08, 0.3, 0.08, c, { x: -3.4, y: 4.3, z: 4.5, rz: 0.4 }); // hook
    return b;
  }

  /** The gameplay plane: catwalk, lamp post, ladder up a colossal pipe, valve wheel, figure. */
  private buildPlayfield(): GeoBuilder {
    const b = new GeoBuilder();
    const deck = PALETTE.mid;
    const rail = PALETTE.dark;

    catwalk(b, deck, rail, -18, 18, 0, 0, 1.2);

    // Supports under the catwalk dropping into the dark mist, with cross bracing.
    const supports = [-15, -10.5, -6, -1.5, 3, 7.5, 12, 16.5];
    for (const x of supports) girder(b, rail, x, -10.3, -0.35, 20, 0.34, true);
    for (let i = 0; i < supports.length - 1; i++) {
      const x0 = supports[i]!;
      const x1 = supports[i + 1]!;
      b.bar(V(x0, -0.6, -0.35), V(x1, -4.2, -0.35), 0.12, 0.12, rail);
      b.bar(V(x1, -0.6, -0.35), V(x0, -4.2, -0.35), 0.12, 0.12, rail);
      b.box(x1 - x0, 0.14, 0.14, rail, { x: (x0 + x1) / 2, y: -4.2, z: -0.35 });
    }

    // Scale anchor: a colossal riveted pipe with a human-sized ladder beside it.
    pipe(b, PALETTE.mid, V(5.7, -20, -2.4), V(5.7, 26, -2.4), 1.35, 2.6, 14);
    ladder(b, rail, 3.75, 0, 4.4, -0.42);
    catwalk(b, deck, rail, 3.1, 11, 4.4, -0.75, 1.0, { front: true, back: false });
    b.bar(V(4.4, 4.2, -1.1), V(4.4, 2.6, -1.9), 0.14, 0.14, rail); // ledge bracket into the pipe
    b.bar(V(9.5, 4.2, -1.1), V(7.0, 2.0, -2.2), 0.14, 0.14, rail);

    // Valve on a service pipe: wheel and brass tag (amber is allowed on tags).
    pipe(b, rail, V(1.9, 0, -0.5), V(1.9, 3.25, -0.5), 0.11, 1.6, 6);
    pipe(b, rail, V(1.9, 3.25, -0.5), V(4.5, 3.25, -0.5), 0.11, 1.4, 6);
    b.add(new TorusGeometry(0.27, 0.035, 4, 10), PALETTE.mid, { x: 1.9, y: 1.35, z: -0.33 });
    for (let i = 0; i < 3; i++) {
      b.box(0.5, 0.035, 0.035, PALETTE.mid, { x: 1.9, y: 1.35, z: -0.33, rz: (i * Math.PI) / 3 + 0.2 });
    }
    b.box(0.09, 0.12, 0.02, PALETTE.amber, { x: 2.05, y: 1.02, z: -0.3, rz: 0.12 }, { bottom: 1 });

    // Lamp post with a bracket arm and a short chain down to the lamp housing.
    b.box(0.08, 2.5, 0.08, rail, { x: -0.25, y: 1.25, z: -0.1 });
    b.box(0.75, 0.06, 0.06, rail, { x: 0.1, y: 2.45, z: -0.1 });
    b.bar(V(-0.25, 2.1, -0.1), V(0.1, 2.45, -0.1), 0.04, 0.04, rail);
    chain(b, rail, LAMP.x, 2.42, LAMP.y + 0.14, LAMP.z - 0.1, 0.07);
    b.cylinder(0.02, 0.12, 0.08, 6, rail, { x: LAMP.x, y: LAMP.y + 0.11, z: LAMP.z }); // hood

    figureStandIn(b, PALETTE.black, -1.15, 0, 0.05);
    return b;
  }

  /** Trusses, towers, buttresses and pipe runs at mid distance. Dark values; fog lifts them. */
  private buildMidground(): GeoBuilder {
    const b = new GeoBuilder({ bottom: 0.6 });
    // One value step lighter than the playfield, so the bands separate before fog.
    const c = PALETTE.mid;
    const rng = new Rng(7);

    trussTower(b, c, -10, -22, 19, -9, 2.4, 2.4, 0.22);
    trussTower(b, c, 15, -22, 26, -17, 3.4, 3.4, 0.3);
    // High bridge pushed back into the haze so it doesn't double the foreground beam.
    trussSpan(b, c, -14, 13, 15.5, -21, 1.7, 1.8, 0.2);

    // Concrete buttresses of different widths, with stepped caps.
    b.box(4.2, 44, 3, c, { x: -18, y: -2, z: -15 });
    b.box(5.2, 1.2, 3.6, c, { x: -18, y: 20.6, z: -15 });
    b.box(1.8, 36, 1.8, c, { x: 3.2, y: -4, z: -17 });
    b.box(2.6, 0.8, 2.4, c, { x: 3.2, y: 14.2, z: -17 });
    girder(b, c, -8, 13.6, -16, 22, 0.8, false);
    b.bar(V(-15.9, 7, -15.5), V(-10, 13.2, -15.5), 0.45, 0.45, c);
    b.bar(V(2.3, 8, -16.5), V(-3, 13.2, -16.5), 0.4, 0.4, c);
    girder(b, c, 8.4, 2, -9, 36, 0.7, true);

    // Pipe runs behind the catwalk, one turning down into the mist.
    pipe(b, c, V(-40, -1.7, -5.5), V(40, -1.7, -5.5), 0.4, 3.3, 10);
    pipe(b, c, V(-40, -2.6, -6.2), V(40, -2.6, -6.2), 0.26, 2.8, 8);
    pipe(b, c, V(-3.6, -22, -5.5), V(-3.6, -1.7, -5.5), 0.4, 3.0, 10);
    pipe(b, c, V(-24, 6.5, -12), V(-12, 6.5, -12), 0.55, 2.9, 10);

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

  /** Far machinery: gear supports, sluice gate, dam buttresses, a distant gantry. */
  private buildFar(): GeoBuilder {
    const b = new GeoBuilder({ bottom: 0.7 });
    const c = PALETTE.mid;

    // A-frame legs and axle housing for the big gear (gear meshes are separate).
    b.bar(V(15, 5, -47), V(5, -30, -47), 1.6, 1.6, c);
    b.bar(V(15, 5, -47), V(25, -30, -47), 1.6, 1.6, c);
    b.cylinder(2.6, 2.6, 4, 10, c, { x: 15, y: 5, z: -46, rx: Math.PI / 2 });
    b.bar(V(-5.5, 17.2, -49), V(-12, -30, -49), 1.1, 1.1, c);
    b.cylinder(1.5, 1.5, 3.4, 8, c, { x: -5.5, y: 17.2, z: -48, rx: Math.PI / 2 });

    // Sluice gate frame with horizontal ribs.
    const gx = -25;
    b.box(1.2, 30, 1.2, c, { x: gx - 5.5, y: 0, z: -38 });
    b.box(1.2, 30, 1.2, c, { x: gx + 5.5, y: 0, z: -38 });
    b.box(12.4, 1.4, 1.4, c, { x: gx, y: 15, z: -38 });
    b.box(10, 16, 0.5, c, { x: gx, y: 1, z: -38.6 });
    for (let y = -6; y <= 8; y += 1.75) b.box(10.2, 0.3, 0.6, c, { x: gx, y, z: -38.2 });

    // The dam wall: a rhythm of enormous buttresses almost lost in the fog.
    for (let x = -75; x <= 75; x += 16) {
      b.box(6, 90, 8, c, { x, y: -15, z: -70 });
      b.box(8, 2, 9, c, { x, y: 30.5, z: -70 });
    }
    b.box(170, 70, 2, c, { x: 0, y: -10, z: -75 });

    // Distant gantry (later, other runners will walk along it).
    trussSpan(b, c, -38, -6, 11.5, -32, 1.2, 1.6, 0.16);
    for (let x = -36; x <= -8; x += 7) b.box(0.3, 20, 0.3, c, { x, y: 1.5, z: -32 });
    return b;
  }
}
