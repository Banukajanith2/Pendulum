import {
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { PALETTE } from '../config/palette';
import { RUNNER_LOOK as L } from '../config/runner';
import { GeoBuilder, barMatrix, mixHex } from '../kit';
import { createHalo } from '../render/glow';

/**
 * The runner: a small figure in an oversized rust-red work coat, rounded hood with a soft
 * drooping tip, rolled collar, long sleeves with folded cuffs, dark trousers and boots,
 * a satchel of brass tags, and the amber lamp in the front hand. No face.
 *
 * Built facing +x as a hierarchy of parts with pivots at the joints, so step 4 can animate
 * it procedurally. Units: the figure is ~1.25 tall, feet at y = 0.
 */
export interface RunnerModel {
  readonly root: Group;
  /** Rotates with facing; everything visual hangs off this. */
  readonly body: Group;
  readonly hips: Group;
  readonly torso: Group;
  readonly head: Group;
  readonly armFront: Group;
  readonly armBack: Group;
  readonly legFront: Group;
  readonly legBack: Group;
  /** Hangs from the front hand; keep it upright when animating the arm. */
  readonly lamp: Group;
  readonly lampLight: PointLight;
  /** World position of the lamp bulb (updated by `lampWorld()`). */
  lampWorld(out: Vector3): Vector3;
  /** +1 faces right, −1 faces left. Keeps the 3/4 turn toward the camera. */
  setFacing(dir: 1 | -1): void;
}

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const HIP_Y = 0.42;
const SHOULDER_Y = 0.84;
const NECK_Y = 0.9;
const SHOULDER_Z = 0.165;
const HIP_Z = 0.07;

/** Lathe profile of the coat: (radius, height), hem to neck. A-line, oversized. */
const COAT_PROFILE: [number, number][] = [
  [0.27, 0.3],
  [0.275, 0.34],
  [0.245, 0.48],
  [0.215, 0.64],
  [0.2, 0.76],
  [0.185, 0.84],
  [0.14, 0.9],
  [0.08, 0.93],
];

function buildCoat(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.62, under: 0.55 } });
  const lathe = new LatheGeometry(
    COAT_PROFILE.map(([r, y]) => new Vector2(r, y)),
    9,
  );
  // Slightly flattened front-to-back, a little longer at the back.
  b.add(lathe, L.coat, { sz: 0.8 });
  // Dark inner cap so the hem never shows a see-through hole from below.
  b.cylinder(0.25, 0.25, 0.01, 9, L.hoodShadow, { y: 0.31, sz: 0.8 });

  // Placket down the front (+x), patch pockets on both hips, a back seam.
  b.bar(V(0.19, 0.84, 0), V(0.272, 0.33, 0), 0.035, 0.03, L.seam);
  for (const side of [1, -1]) {
    b.box(0.12, 0.1, 0.02, L.seam, { x: 0.06, y: 0.46, z: side * 0.2, ry: side * -0.35 }, { bottom: 0.8 });
    b.box(0.13, 0.025, 0.025, L.lining, { x: 0.06, y: 0.515, z: side * 0.205, ry: side * -0.35 }, { bottom: 1 });
  }
  b.bar(V(-0.17, 0.82, 0), V(-0.27, 0.33, 0), 0.02, 0.02, L.seam);

  // Rolled collar: a fat ring showing the lighter lining.
  b.add(new TorusGeometry(0.12, 0.052, 6, 11), L.lining, { y: NECK_Y, rx: Math.PI / 2, sz: 0.85 }, { bottom: 0.75 });

  // Satchel strap across the chest (front shoulder to back hip) and the satchel itself,
  // on the camera side so it reads. Brass tags hang from its ring.
  b.bar(V(0.08, 0.88, -0.13), V(0.15, 0.62, 0.17), 0.03, 0.035, L.strap);
  b.bar(V(0.15, 0.62, 0.17), V(-0.04, 0.5, 0.225), 0.03, 0.035, L.strap);
  b.box(0.17, 0.14, 0.065, L.satchel, { x: -0.07, y: 0.43, z: 0.235 });
  b.box(0.18, 0.07, 0.072, mixHex(L.satchel, PALETTE.mid, 0.4), { x: -0.07, y: 0.48, z: 0.239 }, { bottom: 0.9 }); // flap
  b.box(0.025, 0.03, 0.01, PALETTE.light, { x: -0.07, y: 0.45, z: 0.276 }, { bottom: 1 }); // buckle
  b.add(new TorusGeometry(0.018, 0.005, 3, 6), PALETTE.mid, { x: 0.01, y: 0.37, z: 0.255 });
  const tags = [
    { x: 0.0, rz: 0.25, y: 0.33 },
    { x: 0.025, rz: -0.1, y: 0.325 },
    { x: 0.045, rz: -0.35, y: 0.335 },
  ];
  for (const t of tags) {
    b.box(0.032, 0.045, 0.006, mixHex(PALETTE.amber, PALETTE.mid, 0.1), { x: t.x, y: t.y, z: 0.262, rz: t.rz }, { bottom: 0.85 });
  }
  return b;
}

function buildHood(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.6 } });
  // Rounded hood, a little taller than wide, flattened at the face.
  b.add(new IcosahedronGeometry(0.19, 1), L.coat, { y: 0.16, sx: 0.92, sy: 1.0, sz: 0.88 });
  // The soft drooping tip: the hood's signature outline. It starts at the crown and
  // only ever falls, so it reads as soft cloth hanging down the back, not a horn.
  const tip = [V(-0.05, 0.31, 0), V(-0.19, 0.29, 0), V(-0.29, 0.21, 0), V(-0.33, 0.1, 0)];
  const radii = [0.085, 0.07, 0.054, 0.04];
  for (let i = 0; i < tip.length - 1; i++) {
    b.add(new CylinderGeometry(radii[i + 1], radii[i], 1, 6, 1), L.coat, barMatrix(tip[i]!, tip[i + 1]!));
    b.add(new IcosahedronGeometry(radii[i + 1]!, 0), L.coat, { x: tip[i + 1]!.x, y: tip[i + 1]!.y });
  }
  // Face opening: a soft oval of shadow, recessed, with a cloth brim overhanging it.
  // No features. Darker rust around the black reads as the inside of the hood.
  b.add(new IcosahedronGeometry(0.11, 1), mixHex(L.coat, PALETTE.black, 0.7), { x: 0.128, y: 0.135, sx: 0.5, sy: 1.12, sz: 1.0 }, { bottom: 1, over: 1 });
  b.add(new IcosahedronGeometry(0.085, 1), L.hoodShadow, { x: 0.15, y: 0.125, sx: 0.4, sy: 1.1, sz: 0.95 }, { bottom: 1, over: 1 });
  b.add(new TorusGeometry(0.11, 0.028, 4, 12), L.coat, { x: 0.155, y: 0.14, ry: Math.PI / 2, sy: 1.15 }, { bottom: 0.85 });
  b.add(new IcosahedronGeometry(0.05, 0), L.coat, { x: 0.14, y: 0.255, sx: 1.0, sy: 0.4, sz: 1.9 }); // low brim
  return b;
}

/** A sleeve hanging from the shoulder pivot: puffy top, bell toward the folded cuff, glove. */
function buildArm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  // Oversized: wider than the reference's realistic arm, belling out to a big folded cuff.
  b.add(new IcosahedronGeometry(0.09, 1), L.coat, { y: -0.01 });
  b.cylinder(0.072, 0.105, 0.36, 7, L.coat, { y: -0.19 });
  b.cylinder(0.122, 0.116, 0.085, 7, L.lining, { y: -0.38 }, { bottom: 0.8 }); // folded cuff
  b.add(new IcosahedronGeometry(0.042, 0), L.gloves, { y: -0.44 }); // small hand peeking out
  return b;
}

function buildLeg(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  b.cylinder(0.055, 0.052, 0.3, 6, L.trousers, { y: -0.16 });
  b.cylinder(0.062, 0.062, 0.035, 6, mixHex(L.trousers, PALETTE.mid, 0.4), { y: -0.29 }); // rolled hem
  // Chunky boot with a rounded toe pointing +x.
  b.box(0.17, 0.1, 0.11, L.boots, { x: 0.025, y: -0.37 });
  b.add(new IcosahedronGeometry(0.06, 0), L.boots, { x: 0.1, y: -0.375, sy: 0.8 });
  b.box(0.19, 0.025, 0.12, mixHex(L.boots, PALETTE.mid, 0.5), { x: 0.035, y: -0.41 }); // sole
  return b;
}

function buildLampBody(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  const dark = PALETTE.dark;
  b.add(new TorusGeometry(0.03, 0.007, 3, 8), dark, { y: 0.0 }); // bail handle
  b.cylinder(0.012, 0.06, 0.045, 6, dark, { y: -0.045 }); // hood cap
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(0.01, 0.085, 0.01, dark, { x: Math.cos(a) * 0.045, y: -0.11, z: Math.sin(a) * 0.045 });
  }
  b.cylinder(0.055, 0.05, 0.02, 6, dark, { y: -0.16 }); // base
  return b;
}

/** Builds the runner. The material is shared by all cloth/leather parts (see runner/material). */
export function createRunnerModel(material: Material): RunnerModel {
  const root = new Group();
  root.name = 'runner';
  const body = new Group();
  root.add(body);

  const part = (b: GeoBuilder): Mesh => {
    const m = new Mesh(b.build(), material);
    m.castShadow = false;
    return m;
  };

  const hips = new Group();
  hips.position.y = HIP_Y;
  body.add(hips);

  const legFront = new Group();
  legFront.position.set(0, 0, HIP_Z);
  legFront.add(part(buildLeg()));
  const legBack = new Group();
  legBack.position.set(0, 0, -HIP_Z);
  legBack.add(part(buildLeg()));
  hips.add(legFront, legBack);

  // The torso pivots at the hips; the coat geometry is authored in body space, so offset it.
  const torso = new Group();
  torso.position.y = HIP_Y;
  body.add(torso);
  const coat = part(buildCoat());
  coat.position.y = -HIP_Y;
  torso.add(coat);

  const head = new Group();
  head.position.y = NECK_Y - HIP_Y;
  head.add(part(buildHood()));
  torso.add(head);

  const armFront = new Group();
  armFront.position.set(0.01, SHOULDER_Y - HIP_Y, SHOULDER_Z);
  armFront.add(part(buildArm()));
  const armBack = new Group();
  armBack.position.set(0.01, SHOULDER_Y - HIP_Y, -SHOULDER_Z);
  armBack.add(part(buildArm()));
  torso.add(armFront, armBack);

  // The lamp hangs from the front hand.
  const lamp = new Group();
  lamp.position.y = -0.46;
  armFront.add(lamp);
  lamp.add(part(buildLampBody()));
  const glass = new Mesh(
    new CylinderGeometry(0.036, 0.04, 0.075, 6),
    new MeshBasicMaterial({ color: new Color(PALETTE.amber).multiplyScalar(4), fog: false }),
  );
  glass.position.y = -0.11;
  lamp.add(glass);
  const halo = createHalo(PALETTE.amber, 0.32, 0.8);
  halo.position.set(0, -0.11, 0.06);
  lamp.add(halo);
  const lampLight = new PointLight(PALETTE.amber, L.lampIntensity, L.lampRange, L.lampDecay);
  // Offset toward the camera so it pools on the catwalk and rims the coat instead of
  // blowing out the sleeve it hangs beside.
  lampLight.position.set(0.2, -0.12, 0.25);
  lamp.add(lampLight);

  // Idle pose: the lamp held out in front, clear of the coat so the sleeve reads in
  // silhouette; the back arm swung slightly back so its cuff peeks out behind; a small
  // stance so both legs show.
  armFront.rotation.z = 1.15;
  lamp.rotation.z = -1.15; // keep the lamp hanging upright
  armBack.rotation.z = -0.3;
  torso.rotation.z = -0.05;
  head.rotation.z = 0.08;
  legFront.rotation.z = 0.16;
  legBack.rotation.z = -0.13;

  let facing: 1 | -1 = 1;
  const applyFacing = (): void => {
    // Side-on, turned toward the camera so the hood opening and satchel read. Facing left
    // mirrors across x instead of turning around, so the camera side stays the camera side.
    body.scale.x = facing;
    body.rotation.y = -L.turnToCamera * facing;
  };
  applyFacing();

  return {
    root,
    body,
    hips,
    torso,
    head,
    armFront,
    armBack,
    legFront,
    legBack,
    lamp,
    lampLight,
    lampWorld(out) {
      return glass.getWorldPosition(out);
    },
    setFacing(dir) {
      facing = dir;
      applyFacing();
    },
  };
}
