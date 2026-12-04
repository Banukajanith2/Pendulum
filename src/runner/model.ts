import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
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
import { RUNNER_IDLE as P, RUNNER_LOOK as L } from '../config/runner';
import { GeoBuilder, insideOut, mixHex } from '../kit';
import { createHalo } from '../render/glow';

/**
 * The runner (v3): a small figure in a rust-red peaked hood and a large cape that opens at
 * the front over a short zipped jacket; the face is a void of shadow with two calm pale
 * eyes; a belt of tools (wrench, pouch, ring of brass valve tags); dark legs and boots;
 * the amber lantern in the front hand.
 *
 * Built facing +x as a joint hierarchy (shoulder → elbow, hip → knee, plus a cape pivot at
 * the shoulders) so step 4 can animate it procedurally. ~1.33 tall to the hood's peak,
 * feet at y = 0, head about a third of the height.
 */
export interface RunnerModel {
  readonly root: Group;
  /** Carries facing (rotation/mirror); everything visual hangs off this. */
  readonly body: Group;
  readonly hips: Group;
  readonly torso: Group;
  readonly head: Group;
  /** The cape, pivoting at the shoulders (sway it in step 4). */
  readonly cape: Group;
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
  /** Pure black silhouette: every part uses `material`, nothing glows. */
  silhouette?: boolean;
  /** Attach the lantern's PointLight (default true). Off for multi-runner dev views. */
  light?: boolean;
}

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

// Proportions (body space, feet at 0).
const HIP_Y = 0.375;
const THIGH = 0.16;
const SHIN = 0.15;
const WAIST_Y = 0.5;
const SHOULDER_Y = 0.7;
const SHOULDER_Z = 0.13;
const NECK_Y = 0.8;
const UPPER_ARM = 0.17;
const FOREARM = 0.2;
const HIP_Z = 0.058;
const DEPTH = 0.8; // front-to-back squash of the torso

function lathe(profile: [number, number][], segments = 10, phiStart = 0, phiLength = Math.PI * 2): LatheGeometry {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments, phiStart, phiLength);
}

/** Moves every vertex through `fn(x, y, z) → [x, y, z]` and recomputes normals. */
function warp(geo: BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// ------------------------------------------------------------------ jacket and belt

/** Short zipped jacket under the cape: chest to hips, with a stand-up collar. */
const JACKET: [number, number][] = [
  [0.172, 0.34],
  [0.176, 0.4],
  [0.168, 0.5],
  [0.172, 0.58],
  [0.172, 0.64],
  [0.15, 0.7],
  [0.11, 0.75],
  [0.07, 0.79],
  [0.05, 0.81],
];

function buildJacket(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.65, under: 0.55 } });
  b.add(lathe(JACKET), L.coat, { sz: DEPTH });
  b.bar(V(0.172, 0.35, 0), V(0.155, 0.76, 0), 0.016, 0.03, L.seam); // zipper line
  b.cylinder(0.175, 0.175, 0.024, 10, L.seam, { y: 0.345, sz: DEPTH }); // hem band
  b.add(new TorusGeometry(0.075, 0.032, 5, 10), L.lining, { y: NECK_Y - 0.01, rx: Math.PI / 2, sz: 0.9 }, { bottom: 0.75 });

  // Belt and buckle.
  b.cylinder(0.177, 0.177, 0.042, 10, L.belt, { y: WAIST_Y, sz: DEPTH }, { bottom: 0.85 });
  b.box(0.026, 0.048, 0.05, PALETTE.light, { x: 0.172, y: WAIST_Y }, { bottom: 1 });
  // Belt tools, at the front where the cape's opening shows them:
  // a small wrench, a pouch, and a ring of brass valve tags.
  b.box(0.018, 0.11, 0.01, L.tools, { x: 0.15, y: WAIST_Y - 0.07, z: -0.07, rz: 0.12 });
  b.add(new TorusGeometry(0.02, 0.007, 3, 7), L.tools, { x: 0.157, y: WAIST_Y - 0.13, z: -0.07, ry: Math.PI / 2 }, { bottom: 1 });
  b.box(0.06, 0.055, 0.045, mixHex(L.belt, PALETTE.mid, 0.3), { x: 0.13, y: WAIST_Y - 0.045, z: 0.095, ry: -0.5 });
  b.box(0.064, 0.02, 0.05, mixHex(L.belt, PALETTE.mid, 0.5), { x: 0.13, y: WAIST_Y - 0.015, z: 0.095, ry: -0.5 }, { bottom: 1 });
  b.add(new TorusGeometry(0.017, 0.004, 3, 6), PALETTE.mid, { x: 0.177, y: WAIST_Y - 0.04, z: 0.03, ry: Math.PI / 2 });
  for (const t of [
    { dz: -0.012, rz: 0.2, dy: 0.0 },
    { dz: 0.0, rz: -0.05, dy: -0.006 },
    { dz: 0.012, rz: -0.3, dy: 0.002 },
  ]) {
    b.box(0.005, 0.036, 0.024, mixHex(PALETTE.amber, PALETTE.mid, 0.1), {
      x: 0.18,
      y: WAIST_Y - 0.08 + t.dy,
      z: 0.03 + t.dz,
      rx: t.rz,
    }, { bottom: 0.85 });
  }
  return b;
}

// ------------------------------------------------------------------ cape

/** Cape profile, relative to the cape pivot at shoulder height. Flares to a knee-level hem. */
const CAPE: [number, number][] = [
  [0.44, -0.47],
  [0.4, -0.4],
  [0.33, -0.27],
  [0.27, -0.14],
  [0.225, -0.03],
  [0.2, 0.03],
  [0.15, 0.08],
  [0.09, 0.11],
];
const CAPE_GAP = 0.62; // half-angle of the front opening (radians)

/**
 * Shapes the cape: a wavy hem, front edges turning outward, and a little extra billow
 * behind. Lathe angle phi: +x (front) is π/2, −x (back) is 3π/2.
 */
function shapeCape(geo: LatheGeometry): BufferGeometry {
  return warp(geo, (x, y, z) => {
    const r = Math.hypot(x, z);
    let phi = Math.atan2(x, z);
    if (phi < 0) phi += Math.PI * 2;
    const low = Math.min(1, Math.max(0, (-0.05 - y) / 0.42)); // 0 at the shoulders, 1 at the hem
    const fromFront = Math.abs(((phi - Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const edge = Math.max(0, 1 - (fromFront - CAPE_GAP) / 0.55); // 1 at the opening's edge
    const back = Math.max(0, -Math.sin(phi));
    const rr = r * (1 + low * (0.14 * back + 0.05 * Math.sin(phi * 3 + 0.7))) + low * edge * 0.06;
    const yy = y + low * low * (0.035 * Math.sin(phi * 4 + 1.2) + edge * 0.05);
    const k = rr / Math.max(r, 1e-5);
    return [x * k, yy, z * k];
  });
}

function buildCape(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.6, under: 0.6 } });
  const start = Math.PI / 2 + CAPE_GAP;
  const length = Math.PI * 2 - CAPE_GAP * 2;
  const outer = shapeCape(lathe(CAPE, 18, start, length));
  b.add(outer, L.coat, { sz: 0.92 });
  const inner = outer.clone();
  inner.scale(0.965, 1, 0.965);
  b.add(insideOut(inner), mixHex(L.lining, L.seam, 0.35), { sz: 0.92 }, { bottom: 0.55 });
  // Seam lines down the back, like the reference's stitched panels.
  for (const a of [Math.PI * 1.25, Math.PI * 1.75]) {
    b.bar(V(Math.sin(a) * 0.205, 0.02, Math.cos(a) * 0.205 * 0.92), V(Math.sin(a) * 0.43, -0.44, Math.cos(a) * 0.43 * 0.92), 0.012, 0.012, L.seam);
  }
  return b;
}

// ------------------------------------------------------------------ head

/** Peaked hood profile, relative to the neck pivot: from the neck up to the soft point. */
const HOOD: [number, number][] = [
  [0.12, -0.03],
  [0.19, 0.04],
  [0.215, 0.14],
  [0.21, 0.22],
  [0.18, 0.31],
  [0.13, 0.39],
  [0.07, 0.46],
  [0.02, 0.51],
  [0.0, 0.53],
];

/** The face opening, as an ellipse on the hood's front (yz plane, x > 0). */
const FACE = { y: 0.15, ry: 0.145, rz: 0.118 };

/** Removes the triangles whose centroid passes `inside` (non-indexed result). */
function cutHole(source: BufferGeometry, inside: (x: number, y: number, z: number) => boolean): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  const pos = g.attributes.position!;
  const keep: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    if (inside(cx, cy, cz)) continue;
    for (let k = 0; k < 9; k++) keep.push(pos.array[i * 3 + k]!);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(keep, 3));
  out.computeVertexNormals();
  return out;
}

/**
 * Head: the peaked hood (its point leans back) with a real opening cut in its front, lined
 * inside with black so the face is a deep void, and a rolled edge around the opening.
 * Eyes are added separately (unlit material) and float inside the void.
 */
function buildHood(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  const shaped = warp(lathe(HOOD, 16), (x, y, z) => {
    const lean = Math.max(0, y - 0.22);
    return [x - lean * lean * 1.1, y, z];
  });
  const inOpening = (x: number, y: number, z: number): boolean =>
    // Front cap only, so from the side the hood keeps a clean outline instead of a ring.
    x > 0.13 && ((y - FACE.y) / FACE.ry) ** 2 + (z / FACE.rz) ** 2 < 1;
  const shell = cutHole(shaped, inOpening);
  b.add(shell, L.coat, { sz: 0.95 });
  // The void: the same shell, slightly smaller and turned inside out, in black. Seen
  // through the opening it reads as deep shadow, and the silhouette stays solid.
  const inner = shell.clone();
  inner.scale(0.95, 0.97, 0.95);
  b.add(insideOut(inner), L.faceVoid, { sz: 0.95 }, { bottom: 1, under: 1, over: 1 });
  // Rolled edge framing the opening, a touch heavier at the top like a soft brim.
  b.add(new TorusGeometry(0.128, 0.018, 5, 18), mixHex(L.coat, L.lining, 0.2), {
    x: 0.168,
    y: FACE.y,
    ry: Math.PI / 2,
    sy: FACE.ry / 0.128,
    sx: FACE.rz / 0.128,
  }, { bottom: 0.75 });
  b.add(new IcosahedronGeometry(0.055, 1), L.coat, { x: 0.155, y: FACE.y + FACE.ry + 0.005, sx: 0.8, sy: 0.38, sz: 1.6 }, { bottom: 0.8 });
  return b;
}

/** Two calm eyes: soft, wide-set ovals with a gentle downward tilt at the outer corners. */
function buildEyes(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 1, under: 1, over: 1 } });
  for (const side of [1, -1]) {
    b.add(new IcosahedronGeometry(0.024, 1), L.eyes, {
      x: 0.14,
      y: 0.14,
      z: side * 0.047,
      sx: 0.35,
      sy: 0.62,
      sz: 1.05,
      rx: side * 0.18,
    });
  }
  return b;
}

// ------------------------------------------------------------------ limbs

function buildUpperArm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75 } });
  b.add(new IcosahedronGeometry(0.058, 1), L.coat, { y: -0.01, sy: 0.9 });
  b.cylinder(0.056, 0.066, UPPER_ARM, 7, L.coat, { y: -UPPER_ARM / 2 });
  b.add(new IcosahedronGeometry(0.066, 1), L.coat, { y: -UPPER_ARM });
  return b;
}

/** Forearm from the elbow: sleeve, folded cuff, small gloved hand. */
function buildForearm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  b.cylinder(0.066, 0.078, FOREARM - 0.05, 7, L.coat, { y: -(FOREARM - 0.05) / 2 });
  b.cylinder(0.086, 0.082, 0.05, 7, L.lining, { y: -(FOREARM - 0.035) }, { bottom: 0.8 });
  b.add(new IcosahedronGeometry(0.034, 1), L.gloves, { y: -FOREARM - 0.01, sy: 1.2, sz: 0.85 });
  b.add(new IcosahedronGeometry(0.013, 0), L.gloves, { x: 0.024, y: -FOREARM + 0.005 });
  return b;
}

function buildThigh(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  b.cylinder(0.05, 0.045, THIGH, 7, L.trousers, { y: -THIGH / 2 });
  return b;
}

function buildShin(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75 } });
  b.cylinder(0.048, 0.048, 0.02, 7, mixHex(L.trousers, PALETTE.mid, 0.25), {}); // knee line
  b.cylinder(0.045, 0.042, SHIN - 0.02, 7, L.trousers, { y: -(SHIN - 0.02) / 2 - 0.01 });
  const boot = L.boots;
  b.cylinder(0.048, 0.05, 0.055, 7, boot, { y: -SHIN - 0.01 });
  b.box(0.115, 0.045, 0.075, boot, { x: 0.02, y: -SHIN - 0.04 });
  b.add(new IcosahedronGeometry(0.038, 1), boot, { x: 0.066, y: -SHIN - 0.04, sy: 0.6, sz: 0.95 });
  b.box(0.125, 0.016, 0.08, mixHex(boot, PALETTE.mid, 0.4), { x: 0.022, y: -SHIN - 0.0545 });
  return b;
}

function buildLampBody(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  const dark = PALETTE.dark;
  b.add(new TorusGeometry(0.026, 0.006, 3, 8), dark);
  b.cylinder(0.01, 0.05, 0.04, 6, dark, { y: -0.04 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(0.009, 0.075, 0.009, dark, { x: Math.cos(a) * 0.038, y: -0.098, z: Math.sin(a) * 0.038 });
  }
  b.cylinder(0.046, 0.042, 0.018, 6, dark, { y: -0.142 });
  return b;
}

// ------------------------------------------------------------------ assembly

export function createRunnerModel(material: Material, opts: RunnerOptions = {}): RunnerModel {
  const silhouette = opts.silhouette ?? false;
  const root = new Group();
  root.name = 'runner';
  const body = new Group();
  root.add(body);

  const mesh = (b: GeoBuilder, mat: Material = material): Mesh => new Mesh(b.build(), mat);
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

  // Torso pivots at the hips; the jacket is authored in body space.
  const torso = joint(body, 0, HIP_Y, 0);
  const jacket = mesh(buildJacket());
  jacket.position.y = -HIP_Y;
  torso.add(jacket);

  const cape = joint(torso, -0.01, SHOULDER_Y + 0.02 - HIP_Y, 0, mesh(buildCape()));

  const eyeMat = silhouette ? material : new MeshBasicMaterial({ color: L.eyes });
  const head = joint(torso, 0, NECK_Y - HIP_Y, 0, mesh(buildHood()), mesh(buildEyes(), eyeMat));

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
    lamp.rotation.z = -(torso.rotation.z + shoulderFront.rotation.z + elbowFront.rotation.z);
  };
  poseLamp();

  let facing: 1 | -1 = 1;
  const applyFacing = (): void => {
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
    cape,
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
