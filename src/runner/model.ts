import {
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { PALETTE } from '../config/palette';
import { RUNNER_IDLE as P, RUNNER_LOOK as L } from '../config/runner';
import { GeoBuilder, insideOut, mixHex } from '../kit';
import { createHalo } from '../render/glow';

/**
 * The runner: a child or young adult in an oversized rust-red work coat, belted at the
 * waist and open below it, ending above the knees; a simple rounded hood sitting back
 * from a featureless face (forehead, nose and chin in profile only); sloped shoulders and
 * oversized sleeves with folded cuffs and small hands; dark trousers with a knee line;
 * boots in proportion; a satchel of brass tags on a chest strap; the amber lantern.
 *
 * Built facing +x as a joint hierarchy (shoulder → elbow, hip → knee) so step 4 can animate
 * it procedurally. ~1.25 tall, feet at y = 0, head about a third of the height.
 */
export interface RunnerModel {
  readonly root: Group;
  /** Carries facing (rotation/mirror); everything visual hangs off this. */
  readonly body: Group;
  readonly hips: Group;
  readonly torso: Group;
  readonly head: Group;
  readonly shoulderFront: Group;
  readonly elbowFront: Group;
  readonly shoulderBack: Group;
  readonly elbowBack: Group;
  readonly hipFront: Group;
  readonly kneeFront: Group;
  readonly hipBack: Group;
  readonly kneeBack: Group;
  /** Hangs from the front hand; `poseLamp()` keeps it upright. */
  readonly lamp: Group;
  readonly lampLight: PointLight | null;
  lampWorld(out: Vector3): Vector3;
  /** +1 faces right, −1 faces left. Keeps the 3/4 turn toward the camera. */
  setFacing(dir: 1 | -1): void;
  /** Re-levels the lantern after the arm joints change. */
  poseLamp(): void;
}

export interface RunnerOptions {
  /** Pure black silhouette: every part uses `material`, the lantern doesn't glow. */
  silhouette?: boolean;
  /** Attach the lantern's PointLight (default true). Off for multi-runner dev views. */
  light?: boolean;
}

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

// Proportions (body space, feet at 0). Head ≈ 0.83..1.26, a third of the height.
const HIP_Y = 0.375;
const THIGH = 0.16;
const SHIN = 0.15;
const WAIST_Y = 0.52;
// Arms hang from below the coat's sloping shoulder line, set in toward the neck, so the
// shoulders read sloped rather than square.
const SHOULDER_Y = 0.7;
const SHOULDER_Z = 0.15;
const NECK_Y = 0.82;
const UPPER_ARM = 0.17;
const FOREARM = 0.2;
const HIP_Z = 0.062;
const DEPTH = 0.78; // front-to-back squash of the body

/** Coat above the belt: closed, sloping from the chest into the shoulders and neck. */
const COAT_UPPER: [number, number][] = [
  [0.165, 0.5],
  [0.172, 0.57],
  [0.182, 0.645],
  [0.178, 0.69],
  [0.152, 0.735],
  [0.11, 0.775],
  [0.07, 0.81],
  [0.05, 0.83],
];
/** Coat below the belt: flares out and ends above the knees. Open at the front. */
const COAT_SKIRT: [number, number][] = [
  [0.248, 0.29],
  [0.24, 0.32],
  [0.215, 0.4],
  [0.19, 0.47],
  [0.172, 0.53],
];
const SKIRT_GAP = 0.5; // half-angle of the front opening, radians

function lathe(profile: [number, number][], phiStart = 0, phiLength = Math.PI * 2, scale = 1): LatheGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r * scale, y)),
    10,
    phiStart,
    phiLength,
  );
}

function buildCoat(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.65, under: 0.55 } });
  b.add(lathe(COAT_UPPER), L.coat, { sz: DEPTH });
  // Skirt with a front opening centered on +x (lathe +x is at phi = π/2), plus its
  // lining turned inside out so the opening shows cloth, not a hole.
  const phiStart = Math.PI / 2 + SKIRT_GAP;
  const phiLength = Math.PI * 2 - SKIRT_GAP * 2;
  b.add(lathe(COAT_SKIRT, phiStart, phiLength), L.coat, { sz: DEPTH });
  b.add(insideOut(lathe(COAT_SKIRT, phiStart, phiLength, 0.97)), L.lining, { sz: DEPTH }, { bottom: 0.5 });
  // Front edges of the opening: thick facings so the coat reads as open cloth.
  for (const side of [1, -1]) {
    const a = Math.PI / 2 + side * SKIRT_GAP;
    const top = V(Math.sin(a) * 0.172, 0.52, Math.cos(a) * 0.172 * DEPTH);
    const hem = V(Math.sin(a) * 0.248, 0.29, Math.cos(a) * 0.248 * DEPTH);
    b.bar(top, hem, 0.03, 0.03, L.seam);
  }
  // Pockets on the skirt sides.
  for (const side of [1, -1]) {
    b.box(0.1, 0.085, 0.02, L.seam, { x: 0.02, y: 0.4, z: side * 0.205 * DEPTH + side * 0.02, ry: side * -0.2 }, { bottom: 0.8 });
  }

  // Belt and buckle mark the waist.
  b.cylinder(0.176, 0.176, 0.045, 10, L.belt, { y: WAIST_Y, sz: DEPTH }, { bottom: 0.85 });
  b.box(0.03, 0.05, 0.05, PALETTE.light, { x: 0.172, y: WAIST_Y }, { bottom: 1 });

  // Rolled collar.
  b.add(new TorusGeometry(0.085, 0.036, 5, 10), L.lining, { y: NECK_Y - 0.005, rx: Math.PI / 2, sz: 0.9 }, { bottom: 0.75 });

  // Satchel strap: far shoulder, across the chest, down to the satchel at the near hip.
  b.bar(V(0.02, 0.8, -0.11), V(0.155, 0.64, 0.0), 0.03, 0.03, L.strap);
  b.bar(V(0.155, 0.64, 0.0), V(0.1, 0.47, 0.17), 0.03, 0.03, L.strap);
  b.bar(V(0.1, 0.47, 0.17), V(0.0, 0.43, 0.215), 0.03, 0.03, L.strap);
  // Satchel on the near hip, over the coat, with a flap and brass tags on a ring.
  b.box(0.15, 0.12, 0.06, L.satchel, { x: -0.04, y: 0.38, z: 0.225 });
  b.box(0.16, 0.06, 0.066, mixHex(L.satchel, PALETTE.mid, 0.4), { x: -0.04, y: 0.425, z: 0.229 }, { bottom: 0.9 });
  b.box(0.022, 0.026, 0.01, PALETTE.light, { x: -0.04, y: 0.405, z: 0.263 }, { bottom: 1 });
  b.add(new TorusGeometry(0.015, 0.004, 3, 6), PALETTE.mid, { x: 0.03, y: 0.325, z: 0.245 });
  for (const t of [
    { x: 0.02, rz: 0.25, y: 0.29 },
    { x: 0.035, rz: -0.1, y: 0.285 },
    { x: 0.05, rz: -0.35, y: 0.293 },
  ]) {
    b.box(0.026, 0.038, 0.005, mixHex(PALETTE.amber, PALETTE.mid, 0.1), { x: t.x, y: t.y, z: 0.25, rz: t.rz }, { bottom: 0.85 });
  }
  return b;
}

/**
 * Head and hood, relative to the neck pivot. The face is a visible skin-toned area with
 * no features; only its profile (forehead, nose bump, chin) shapes the silhouette.
 */
function buildHead(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75 } });
  const cy = 0.2; // head center above the neck
  // Face and skull.
  b.add(new IcosahedronGeometry(0.148, 2), L.skin, { x: 0.025, y: cy, sx: 0.92, sy: 1.04, sz: 0.88 }, { bottom: 0.8, over: 1.05 });
  // Nose and chin carry no AO at all: they shape the profile but must never cast a
  // shadow that reads as a mouth or eyes from the front.
  const flat = { bottom: 1, under: 1, over: 1 };
  b.add(new IcosahedronGeometry(0.019, 1), L.skin, { x: 0.156, y: cy - 0.015, sx: 1.0, sy: 1.25, sz: 0.85 }, flat); // nose
  b.add(new IcosahedronGeometry(0.036, 1), L.skin, { x: 0.092, y: cy - 0.11, sx: 1.0, sy: 0.8, sz: 1.2 }, flat); // chin

  // Hood: the back half of a rounded shell sitting behind the face, its open edge framed
  // by a soft rolled fold. The inside is a second, inside-out shell in a darker shade, so
  // the opening shows cloth in shadow, never a see-through gap.
  const shell = new SphereGeometry(0.2, 12, 9, -Math.PI / 2, Math.PI); // x ≤ 0 half
  const hood = { x: -0.005, y: cy + 0.02, sy: 1.06, sz: 0.97 };
  b.add(shell, L.coat, hood);
  b.add(insideOut(shell), mixHex(L.seam, PALETTE.black, 0.35), { ...hood, s: 0.97 }, { bottom: 1, under: 1, over: 1 });
  b.add(new TorusGeometry(0.19, 0.028, 5, 16), mixHex(L.coat, L.seam, 0.3), { x: 0.0, y: cy + 0.02, ry: Math.PI / 2, sy: 1.06, sx: 0.97 }, { bottom: 0.75 });
  // Hood drape falling to the shoulders at the back of the neck.
  b.add(new IcosahedronGeometry(0.13, 1), L.coat, { x: -0.06, y: 0.04, sx: 1.0, sy: 0.6, sz: 1.25 });
  return b;
}

/** Upper sleeve, from the shoulder pivot down to the elbow. */
function buildUpperArm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75 } });
  b.add(new IcosahedronGeometry(0.058, 1), L.coat, { y: -0.01, sx: 1.0, sy: 0.9 });
  b.cylinder(0.058, 0.076, UPPER_ARM, 7, L.coat, { y: -UPPER_ARM / 2 });
  b.add(new IcosahedronGeometry(0.077, 1), L.coat, { y: -UPPER_ARM }); // elbow, so the bend stays closed
  return b;
}

/** Forearm sleeve from the elbow: bells out to a big folded cuff, a small hand peeks out. */
function buildForearm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  b.cylinder(0.077, 0.095, FOREARM - 0.05, 7, L.coat, { y: -(FOREARM - 0.05) / 2 });
  b.cylinder(0.104, 0.1, 0.055, 7, L.lining, { y: -(FOREARM - 0.035) }, { bottom: 0.8 }); // cuff
  b.add(new IcosahedronGeometry(0.036, 1), L.skin, { y: -FOREARM - 0.01, sx: 1.0, sy: 1.2, sz: 0.85 }); // hand
  b.add(new IcosahedronGeometry(0.014, 0), L.skin, { x: 0.025, y: -FOREARM + 0.005 }); // thumb
  return b;
}

function buildThigh(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  b.cylinder(0.056, 0.05, THIGH, 7, L.trousers, { y: -THIGH / 2 });
  return b;
}

/** Shin from the knee pivot: knee line, trouser hem, boot. */
function buildShin(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75 } });
  b.cylinder(0.054, 0.054, 0.022, 7, mixHex(L.trousers, PALETTE.black, 0.5), {}); // knee line
  b.cylinder(0.05, 0.046, SHIN - 0.02, 7, L.trousers, { y: -(SHIN - 0.02) / 2 - 0.01 });
  b.cylinder(0.054, 0.054, 0.025, 7, mixHex(L.trousers, PALETTE.mid, 0.35), { y: -SHIN + 0.02 }); // rolled hem
  // Boot in proportion: ankle height, short toe.
  const boot = L.boots;
  b.cylinder(0.05, 0.052, 0.05, 7, boot, { y: -SHIN - 0.015 });
  b.box(0.12, 0.045, 0.078, boot, { x: 0.02, y: -SHIN - 0.04 });
  b.add(new IcosahedronGeometry(0.04, 1), boot, { x: 0.068, y: -SHIN - 0.04, sy: 0.6, sz: 0.95 });
  b.box(0.13, 0.016, 0.084, mixHex(boot, PALETTE.mid, 0.5), { x: 0.022, y: -SHIN - 0.0545 });
  return b;
}

function buildLampBody(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  const dark = PALETTE.dark;
  b.add(new TorusGeometry(0.026, 0.006, 3, 8), dark); // bail handle
  b.cylinder(0.01, 0.05, 0.04, 6, dark, { y: -0.04 }); // cap
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(0.009, 0.075, 0.009, dark, { x: Math.cos(a) * 0.038, y: -0.098, z: Math.sin(a) * 0.038 });
  }
  b.cylinder(0.046, 0.042, 0.018, 6, dark, { y: -0.142 }); // base
  return b;
}

export function createRunnerModel(material: Material, opts: RunnerOptions = {}): RunnerModel {
  const silhouette = opts.silhouette ?? false;
  const root = new Group();
  root.name = 'runner';
  const body = new Group();
  root.add(body);

  const mesh = (b: GeoBuilder): Mesh => new Mesh(b.build(), material);
  const joint = (parent: Group, x: number, y: number, z: number, ...children: Mesh[]): Group => {
    const g = new Group();
    g.position.set(x, y, z);
    if (children.length) g.add(...children);
    parent.add(g);
    return g;
  };

  // Legs: hip → knee.
  const hips = joint(body, 0, HIP_Y, 0);
  const hipFront = joint(hips, 0, 0, HIP_Z, mesh(buildThigh()));
  const kneeFront = joint(hipFront, 0, -THIGH, 0, mesh(buildShin()));
  const hipBack = joint(hips, 0, 0, -HIP_Z, mesh(buildThigh()));
  const kneeBack = joint(hipBack, 0, -THIGH, 0, mesh(buildShin()));

  // Torso pivots at the hips; the coat is authored in body space.
  const torso = joint(body, 0, HIP_Y, 0);
  const coat = mesh(buildCoat());
  coat.position.y = -HIP_Y;
  torso.add(coat);
  const head = joint(torso, 0, NECK_Y - HIP_Y, 0, mesh(buildHead()));

  // Arms: shoulder → elbow.
  const shoulderFront = joint(torso, 0.0, SHOULDER_Y - HIP_Y, SHOULDER_Z, mesh(buildUpperArm()));
  const elbowFront = joint(shoulderFront, 0, -UPPER_ARM, 0, mesh(buildForearm()));
  const shoulderBack = joint(torso, 0.0, SHOULDER_Y - HIP_Y, -SHOULDER_Z, mesh(buildUpperArm()));
  const elbowBack = joint(shoulderBack, 0, -UPPER_ARM, 0, mesh(buildForearm()));

  // The lantern hangs from the front hand.
  const lamp = joint(elbowFront, 0, -FOREARM - 0.035, 0, mesh(buildLampBody()));
  const glass = new Mesh(
    new CylinderGeometry(0.03, 0.033, 0.064, 6),
    silhouette ? material : new MeshBasicMaterial({ color: new Color(PALETTE.amber).multiplyScalar(4), fog: false }),
  );
  glass.position.y = -0.098;
  lamp.add(glass);
  let lampLight: PointLight | null = null;
  if (!silhouette) {
    const halo = createHalo(PALETTE.amber, 0.28, 0.8);
    halo.position.set(0, -0.098, 0.05);
    lamp.add(halo);
    if (opts.light ?? true) {
      lampLight = new PointLight(PALETTE.amber, L.lampIntensity, L.lampRange, L.lampDecay);
      // Offset toward the camera so it pools on the ground and rims the coat instead
      // of blowing out the sleeve beside it.
      lampLight.position.set(0.18, -0.1, 0.22);
      lamp.add(lampLight);
    }
  }

  // Idle pose.
  shoulderFront.rotation.set(P.frontShoulder.x, 0, P.frontShoulder.z);
  elbowFront.rotation.z = P.frontElbow;
  shoulderBack.rotation.set(P.backShoulder.x, 0, P.backShoulder.z);
  elbowBack.rotation.z = P.backElbow;
  torso.rotation.z = P.torsoLean;
  head.rotation.z = P.headTilt;
  hipFront.rotation.z = P.hipFront;
  hipBack.rotation.z = P.hipBack;
  kneeFront.rotation.z = P.kneeFront;
  kneeBack.rotation.z = P.kneeBack;

  const poseLamp = (): void => {
    // Undo the arm chain's tilt so the lantern hangs plumb (z rotations only; small x
    // rotations on the shoulder are ignored, which is fine for a swinging lantern).
    lamp.rotation.z = -(torso.rotation.z + shoulderFront.rotation.z + elbowFront.rotation.z);
  };
  poseLamp();

  let facing: 1 | -1 = 1;
  const applyFacing = (): void => {
    // Mirror rather than turn around, so the camera side (satchel, lantern) stays near.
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
    shoulderFront,
    elbowFront,
    shoulderBack,
    elbowBack,
    hipFront,
    kneeFront,
    hipBack,
    kneeBack,
    lamp,
    lampLight,
    lampWorld(out) {
      return glass.getWorldPosition(out);
    },
    setFacing(dir) {
      facing = dir;
      applyFacing();
    },
    poseLamp,
  };
}
