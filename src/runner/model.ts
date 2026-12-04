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
  type ShaderMaterial,
} from 'three';
import { PALETTE } from '../config/palette';
import { RUNNER_IDLE as P, RUNNER_LOOK as L } from '../config/runner';
import { GeoBuilder, insideOut, mixHex } from '../kit';
import { createHalo } from '../render/glow';
import { tailControlPoints, tailFillerGeometry, tailGeometry, tailRadiusAt } from './tail';

/**
 * The runner (v4): the v1 body (oversized A-line rust-red work coat with placket, patch
 * pockets and rolled collar; long sleeves with folded cuffs; satchel of brass tags on a
 * chest strap; dark trousers and chunky boots; the amber lantern held forward) with the v3
 * head (peaked hood leaning back, a real face opening lined with shadow, two calm eyes).
 *
 * Built facing +x as a hierarchy of parts with pivots at the joints, so step 4 can animate
 * it procedurally. Feet at y = 0.
 */
export interface RunnerModel {
  readonly root: Group;
  /** Carries facing (rotation/mirror); everything visual hangs off this. */
  readonly body: Group;
  readonly hips: Group;
  readonly torso: Group;
  readonly head: Group;
  readonly armFront: Group;
  readonly armBack: Group;
  readonly legFront: Group;
  readonly legBack: Group;
  /** Knee pivots (children of the legs). Negative z rotation bends the shin back. */
  readonly kneeFront: Group;
  readonly kneeBack: Group;
  /** Hangs from the front hand; `poseLamp()` keeps it upright. */
  readonly lamp: Group;
  readonly lampLight: PointLight | null;
  lampWorld(out: Vector3): Vector3;
  /** Lantern glow 0 (out, dark glass) … 1 (lit): glass and halo. The light is the scene's. */
  setLampGlow(k: number): void;
  /** +1 faces right, −1 faces left. Keeps the 3/4 turn toward the camera. */
  setFacing(dir: 1 | -1): void;
  /**
   * Continuous facing for animated turns: f in [−1, 1] scales the mirror (passing through
   * 0 flips like a paper cut-out), and `turn` (radians) is the turn toward the camera.
   */
  setFacingBlend(f: number, turn?: number): void;
  /** Re-levels the lantern after the arm or torso rotation changes. */
  poseLamp(): void;
}

export interface RunnerOptions {
  /** Pure black silhouette: every part uses `material`, nothing glows. */
  silhouette?: boolean;
  /** Attach the lantern's PointLight (default true). Off for multi-runner dev views. */
  light?: boolean;
}

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const HIP_Y = 0.42;
const SHOULDER_Y = 0.84;
const NECK_Y = 0.9;
const SHOULDER_Z = 0.165;
const HIP_Z = 0.07;
/** Hip to knee. The sole sits 0.4225 below the hip (feet at y = 0). */
const KNEE = 0.16;

// ------------------------------------------------------------------ body (v1)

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
  // Slightly flattened front-to-back.
  b.add(lathe, L.coat, { sz: 0.8 });
  // Dark inner cap so the hem never shows a see-through hole from below.
  b.cylinder(0.25, 0.25, 0.01, 9, L.faceVoid, { y: 0.31, sz: 0.8 });

  // Placket down the front (+x), patch pockets on both hips, a back seam.
  b.bar(V(0.19, 0.84, 0), V(0.272, 0.33, 0), 0.035, 0.03, L.seam);
  for (const side of [1, -1]) {
    b.box(0.12, 0.1, 0.02, L.seam, { x: 0.06, y: 0.46, z: side * 0.2, ry: side * -0.35 }, { bottom: 0.8 });
    b.box(0.13, 0.025, 0.025, L.lining, { x: 0.06, y: 0.515, z: side * 0.205, ry: side * -0.35 }, { bottom: 1 });
  }
  b.bar(V(-0.17, 0.82, 0), V(-0.27, 0.33, 0), 0.02, 0.02, L.seam);

  // Rolled collar: a fat ring showing the lighter lining.
  b.add(new TorusGeometry(0.12, 0.052, 6, 11), L.lining, { y: NECK_Y, rx: Math.PI / 2, sz: 0.85 }, { bottom: 0.75 });

  // Satchel strap across the chest and the satchel on the camera side, with brass tags.
  b.bar(V(0.08, 0.88, -0.13), V(0.15, 0.62, 0.17), 0.03, 0.035, L.strap);
  b.bar(V(0.15, 0.62, 0.17), V(-0.04, 0.5, 0.225), 0.03, 0.035, L.strap);
  b.box(0.17, 0.14, 0.065, L.satchel, { x: -0.07, y: 0.43, z: 0.235 });
  b.box(0.18, 0.07, 0.072, mixHex(L.satchel, PALETTE.mid, 0.4), { x: -0.07, y: 0.48, z: 0.239 }, { bottom: 0.9 }); // flap
  b.box(0.025, 0.03, 0.01, PALETTE.light, { x: -0.07, y: 0.45, z: 0.276 }, { bottom: 1 }); // buckle
  b.add(new TorusGeometry(0.018, 0.005, 3, 6), PALETTE.mid, { x: 0.01, y: 0.37, z: 0.255 });
  for (const t of [
    { x: 0.0, rz: 0.25, y: 0.33 },
    { x: 0.025, rz: -0.1, y: 0.325 },
    { x: 0.045, rz: -0.35, y: 0.335 },
  ]) {
    b.box(0.032, 0.045, 0.006, mixHex(PALETTE.amber, PALETTE.mid, 0.1), { x: t.x, y: t.y, z: 0.262, rz: t.rz }, { bottom: 0.85 });
  }
  return b;
}

/** A sleeve hanging from the shoulder pivot: puffy top, bell toward the folded cuff, glove. */
function buildArm(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  b.add(new IcosahedronGeometry(0.09, 1), L.coat, { y: -0.01 });
  b.cylinder(0.072, 0.105, 0.36, 7, L.coat, { y: -0.19 });
  b.cylinder(0.122, 0.116, 0.085, 7, L.lining, { y: -0.38 }, { bottom: 0.8 }); // folded cuff
  b.add(new IcosahedronGeometry(0.042, 0), L.gloves, { y: -0.44 }); // small hand peeking out
  return b;
}

/** Upper leg, from the hip pivot down to the knee (same look as the v1 single leg). */
function buildThigh(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  b.cylinder(0.055, 0.0535, KNEE + 0.01, 6, L.trousers, { y: -(KNEE + 0.01) / 2 });
  return b;
}

/** Lower leg from the knee pivot: trouser, rolled hem, chunky boot with the toe at +x. */
function buildShin(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  b.add(new IcosahedronGeometry(0.054, 1), L.trousers, { sy: 0.9 }); // knee, keeps the bend closed
  b.cylinder(0.0535, 0.052, 0.15, 6, L.trousers, { y: -0.075 });
  b.cylinder(0.062, 0.062, 0.035, 6, mixHex(L.trousers, PALETTE.mid, 0.4), { y: -0.29 + KNEE }); // rolled hem
  b.box(0.17, 0.1, 0.11, L.boots, { x: 0.025, y: -0.37 + KNEE });
  b.add(new IcosahedronGeometry(0.06, 0), L.boots, { x: 0.1, y: -0.375 + KNEE, sy: 0.8 });
  b.box(0.19, 0.025, 0.12, mixHex(L.boots, PALETTE.mid, 0.5), { x: 0.035, y: -0.41 + KNEE }); // sole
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

// ------------------------------------------------------------------ head (v3)

/** Rounded hood profile, relative to the neck pivot: from the neck up over the dome. */
const HOOD: [number, number][] = [
  [0.12, -0.03],
  [0.165, 0.0],
  [0.19, 0.04],
  [0.207, 0.09],
  [0.215, 0.14],
  [0.213, 0.19],
  [0.205, 0.24],
  [0.188, 0.29],
  [0.16, 0.335],
  [0.12, 0.37],
  [0.07, 0.395],
  [0.0, 0.405],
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
 * Rounded hood dome with a real opening cut in its front cap, lined inside with black so
 * the face reads as deep shadow, and a rolled edge around the opening. The tail is a
 * separate mesh (see buildTail and runner/tail.ts).
 */
function buildHood(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.7 } });
  const shaped = new LatheGeometry(HOOD.map(([r, y]) => new Vector2(r, y)), 20);
  // Front cap only, so from the side the hood keeps a clean outline.
  const inOpening = (x: number, y: number, z: number): boolean =>
    x > 0.13 && ((y - FACE.y) / FACE.ry) ** 2 + (z / FACE.rz) ** 2 < 1;
  const shell = cutHole(shaped, inOpening);
  b.add(shell, L.coat, { sz: 0.95 });
  const inner = shell.clone();
  inner.scale(0.95, 0.97, 0.95);
  b.add(insideOut(inner), L.faceVoid, { sz: 0.95 }, { bottom: 1, under: 1, over: 1 });
  // Shadow plug filling the head behind the eyes: the face reads as pure shadow, and the
  // tail's filler (which passes through the inside of the hood) never shows through the
  // face opening. Its front sits just behind the eyes (x 0.14).
  b.add(new IcosahedronGeometry(1, 2), L.faceVoid, { x: 0, y: 0.165, sx: 0.12, sy: 0.195, sz: 0.18 }, { bottom: 1, under: 1, over: 1 });
  // Rolled edge framing the opening, with a soft brim at the top.
  b.add(new TorusGeometry(0.128, 0.027, 6, 18), mixHex(L.coat, L.lining, 0.25), {
    x: 0.175,
    y: FACE.y,
    ry: Math.PI / 2,
    sy: FACE.ry / 0.128,
    sx: FACE.rz / 0.128,
  }, { bottom: 0.75 });
  b.add(new IcosahedronGeometry(0.055, 1), L.coat, { x: 0.155, y: FACE.y + FACE.ry + 0.005, sx: 0.8, sy: 0.38, sz: 1.6 }, { bottom: 0.8 });
  return b;
}

/**
 * The hood's tail: a tapered tube along the curve in config (RUNNER_LOOK.tail). It starts
 * inside the dome at the back and hangs down into a point behind the head.
 */
function buildTail(): GeoBuilder {
  const b = new GeoBuilder({ ao: { bottom: 0.75, under: 0.7 } });
  b.add(tailGeometry(), L.coat);
  const filler = tailFillerGeometry();
  if (filler) b.add(filler, L.coat);
  // Soft cap over the tube's open start (it begins inside the dome, so this stays hidden).
  const start = tailControlPoints()[0]!;
  b.add(new IcosahedronGeometry(tailRadiusAt(0), 1), L.coat, { x: start.x, y: start.y });
  return b;
}

/** Two calm eyes floating in the shadow: soft ovals, outer corners tilted gently down. */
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

// ------------------------------------------------------------------ assembly

export function createRunnerModel(material: Material, opts: RunnerOptions = {}): RunnerModel {
  const silhouette = opts.silhouette ?? false;
  const root = new Group();
  root.name = 'runner';
  const body = new Group();
  root.add(body);

  const part = (b: GeoBuilder, mat: Material = material): Mesh => new Mesh(b.build(), mat);
  const group = (parent: Group, x: number, y: number, z: number, ...children: Mesh[]): Group => {
    const g = new Group();
    g.position.set(x, y, z);
    if (children.length) g.add(...children);
    parent.add(g);
    return g;
  };

  const hips = group(body, 0, HIP_Y, 0);
  const legFront = group(hips, 0, 0, HIP_Z, part(buildThigh()));
  const kneeFront = group(legFront, 0, -KNEE, 0, part(buildShin()));
  const legBack = group(hips, 0, 0, -HIP_Z, part(buildThigh()));
  const kneeBack = group(legBack, 0, -KNEE, 0, part(buildShin()));

  // The torso pivots at the hips; the coat geometry is authored in body space.
  const torso = group(body, 0, HIP_Y, 0);
  const coat = part(buildCoat());
  coat.position.y = -HIP_Y;
  torso.add(coat);

  const eyeMat = silhouette ? material : new MeshBasicMaterial({ color: L.eyes });
  // The tail is its own mesh inside the head group, so it moves and mirrors with the head.
  const head = group(torso, 0, NECK_Y - HIP_Y, 0, part(buildHood()), part(buildTail()), part(buildEyes(), eyeMat));

  const armFront = group(torso, 0.01, SHOULDER_Y - HIP_Y, SHOULDER_Z, part(buildArm()));
  const armBack = group(torso, 0.01, SHOULDER_Y - HIP_Y, -SHOULDER_Z, part(buildArm()));

  // The lantern hangs from the front hand.
  const lamp = group(armFront, 0, -0.46, 0, part(buildLampBody()));
  const glass = new Mesh(
    new CylinderGeometry(0.036, 0.04, 0.075, 6),
    silhouette ? material : new MeshBasicMaterial({ color: new Color(PALETTE.amber).multiplyScalar(4), fog: false }),
  );
  glass.position.y = -0.11;
  lamp.add(glass);
  let lampLight: PointLight | null = null;
  let haloMat: ShaderMaterial | null = null;
  if (!silhouette) {
    const halo = createHalo(PALETTE.amber, 0.32, 0.8);
    haloMat = halo.material as ShaderMaterial;
    halo.position.set(0, -0.11, 0.06);
    lamp.add(halo);
    if (opts.light ?? true) {
      lampLight = new PointLight(PALETTE.amber, L.lampIntensity, L.lampRange, L.lampDecay);
      // Offset toward the camera so it pools on the catwalk and rims the coat instead of
      // blowing out the sleeve it hangs beside.
      lampLight.position.set(0.2, -0.12, 0.25);
      lamp.add(lampLight);
    }
  }

  // Idle pose: lantern held out in front, back arm swung slightly back, small stance.
  armFront.rotation.z = P.armFront;
  armBack.rotation.z = P.armBack;
  torso.rotation.z = P.torsoLean;
  head.rotation.z = P.headTilt;
  legFront.rotation.z = P.legFront;
  legBack.rotation.z = P.legBack;

  const poseLamp = (): void => {
    lamp.rotation.z = -(torso.rotation.z + armFront.rotation.z);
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
    armFront,
    armBack,
    legFront,
    legBack,
    kneeFront,
    kneeBack,
    lamp,
    lampLight,
    lampWorld(out) {
      return glass.getWorldPosition(out);
    },
    setLampGlow(k) {
      const m = glass.material;
      if (m instanceof MeshBasicMaterial) m.color.setHex(PALETTE.dark).lerp(new Color(PALETTE.amber).multiplyScalar(4), Math.min(1, Math.max(0, k)));
      if (haloMat) haloMat.uniforms.uIntensity!.value = 0.8 * k;
    },
    setFacing(dir) {
      facing = dir;
      applyFacing();
    },
    setFacingBlend(f, turn = L.turnToCamera) {
      body.scale.x = Math.abs(f) < 0.02 ? 0.02 * Math.sign(f || 1) : f;
      body.rotation.y = -turn * Math.sign(f || 1);
    },
    poseLamp,
  };
}
