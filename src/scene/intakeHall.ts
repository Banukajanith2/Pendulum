import {
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type ShaderMaterial,
} from 'three';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import { Rng } from '../core/rng';
import { INTAKE_HALL, INTAKE_STORY } from '../data/intakeHall';
import { GeoBuilder, figureStandIn, girder, mixHex, pipeRun, truss } from '../kit';
import { createHalo, createLightShaft } from '../render/glow';
import { PlayScene, type DecorContext, type DecorView } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;
const CHALK = PALETTE.pale;

/**
 * Zone 1, the Intake Hall (level data and story props in src/data/intakeHall.ts). The
 * game's first zone: the default scene.
 */
export function createIntakeHall(input: Input, startX?: number): PlayScene {
  return new PlayScene(input, { level: INTAKE_HALL, decor: intakeDecor, startX, seed: 6000 });
}

/** Chalk tally marks: groups of four strokes and a slash, a little uneven. */
function tallies(b: GeoBuilder, x: number, y: number, z: number, count: number, rng: Rng): void {
  let gx = x;
  let gy = y;
  for (let i = 0; i < count; i++) {
    const k = i % 5;
    if (k === 4) {
      b.box(0.022, 0.36, 0.01, CHALK, { x: gx - 0.15, y: gy + 0.11, z, rz: 1.1 + rng.range(-0.1, 0.1) }, { bottom: 1, over: 1 });
      gx += 0.18;
      if (gx - x > 1.6) {
        gx = x;
        gy -= 0.34;
      }
      continue;
    }
    b.box(0.022, 0.24 + rng.range(-0.02, 0.03), 0.01, CHALK, { x: gx - 0.24 + k * 0.065, y: gy + 0.12, z, rz: rng.range(-0.08, 0.08) }, { bottom: 1, over: 1 });
    if (k === 3) gx += 0.26;
  }
}

/** The station clock, stopped at THE minute (same in every zone). Faces the camera. */
function clock(b: GeoBuilder, x: number, y: number, z: number, hour: number, minute: number): void {
  const r = 0.32;
  b.cylinder(r + 0.05, r + 0.05, 0.08, 20, PALETTE.dark, { x, y, z, rx: HALF_PI });
  b.cylinder(r, r, 0.09, 20, PALETTE.pale, { x, y, z: z + 0.01, rx: HALF_PI }, { bottom: 0.85 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.box(0.018, i % 3 ? 0.04 : 0.07, 0.01, PALETTE.dark, { x: x + Math.sin(a) * r * 0.82, y: y + Math.cos(a) * r * 0.82, z: z + 0.06, rz: -a }, { bottom: 1, over: 1 });
  }
  const hand = (angle: number, len: number, w: number): void => {
    b.box(w, len, 0.012, PALETTE.black, { x: x + Math.sin(angle) * len * 0.42, y: y + Math.cos(angle) * len * 0.42, z: z + 0.07, rz: -angle }, { bottom: 1, over: 1 });
  };
  hand(((hour % 12) + minute / 60) / 12 * Math.PI * 2, r * 0.55, 0.035);
  hand((minute / 60) * Math.PI * 2, r * 0.82, 0.022);
  // A bracket into the wall above it.
  b.box(0.08, 0.3, 0.08, PALETTE.dark, { x, y: y + r + 0.18, z: z - 0.05 });
}

/** A lamp glowing on its own (no light source): emissive bulb, a tight halo, a warm tint. */
function lampGlow(parent: Group, x: number, y: number, z: number, size = 1): void {
  const bulb = new Mesh(
    new CylinderGeometry(0.05 * size, 0.075 * size, 0.13 * size, 6),
    new MeshBasicMaterial({ color: new Color(PALETTE.amber).multiplyScalar(5), fog: false }),
  );
  bulb.position.set(x, y, z);
  parent.add(bulb);
  const halo = createHalo(PALETTE.amber, 0.6 * size, 0.9);
  halo.position.set(x, y, z + 0.12);
  parent.add(halo);
  const tint = createHalo(PALETTE.amber, 2.8 * size, 0.26, 'tint');
  tint.position.set(x, y, z - 0.6);
  tint.renderOrder = 1;
  parent.add(tint);
}

function intakeDecor({ scene, material, seed }: DecorContext): (t: number, view: DecorView) => void {
  const rng = new Rng(seed());
  const S = INTAKE_STORY;
  const near = new GeoBuilder({ ao: { bottom: 0.55 } });
  const far = new GeoBuilder({ ao: { bottom: 0.6 } });
  const wallTone = mixHex(PALETTE.dark, PALETTE.mid, 0.45);

  // ---- S1/S2 entry tunnel: piers with recessed bays between them; some bays are barred
  // vents onto a pale void beyond (the only daylight down here), the rest are panelled.
  const bayTone = mixHex(PALETTE.dark, PALETTE.mid, 0.2);
  const vents = new Set([3, 5]); // bays clear of the clock and the tallies
  for (let i = 0, x = 0.4; x < 34; x += 5.6, i++) {
    near.box(0.7, 4.2, 0.6, PALETTE.mid, { x, y: 1.0, z: -1.95 }, { bottom: 0.4 });
    near.box(0.9, 0.25, 0.8, PALETTE.dark, { x, y: 2.95, z: -1.9 });
    near.box(0.85, 0.2, 0.75, PALETTE.dark, { x, y: 0.2, z: -1.9 });
    const bx = x + 2.8;
    if (bx > 34) break;
    if (vents.has(i)) {
      // Sill and lintel; bars across a gap through to the pale beyond.
      near.box(4.9, 1.4, 0.4, bayTone, { x: bx, y: 0.2, z: -2.4 }, { bottom: 0.5 });
      near.box(4.9, 0.9, 0.4, bayTone, { x: bx, y: 2.65, z: -2.4 });
      for (let vx = bx - 2.3; vx <= bx + 2.31; vx += 0.28) near.box(0.05, 1.3, 0.05, PALETTE.black, { x: vx, y: 1.55, z: -2.25 });
      near.box(4.9, 0.08, 0.08, PALETTE.black, { x: bx, y: 2.18, z: -2.25 });
    } else {
      near.box(4.9, 4.2, 0.4, bayTone, { x: bx, y: 1.0, z: -2.45 }, { bottom: 0.45 });
      // Two panels per bay, a cable tray across, a tide line where the water stood.
      for (const px of [bx - 1.2, bx + 1.2]) near.box(2.1, 1.5, 0.05, wallTone, { x: px, y: 1.55, z: -2.22 }, { bottom: 0.6 });
      near.box(4.9, 0.08, 0.18, PALETTE.dark, { x: bx, y: 2.5, z: -2.15 });
      near.box(4.9, 0.4, 0.02, mixHex(bayTone, PALETTE.black, 0.4), { x: bx, y: 0.55, z: -2.24 }, { bottom: 1, over: 1 });
    }
  }
  near.addColored(pipeRun({ seed: seed(), points: [V(-1, 2.82, -0.6), V(34.5, 2.82, -0.6)], radius: 0.13, tone: PALETTE.dark, flangeEvery: 2.3, endFlanges: false }));
  near.addColored(pipeRun({ seed: seed(), points: [V(-1, 2.45, -1.7), V(20, 2.45, -1.7), V(20, -1, -1.7)], radius: 0.2, tone: PALETTE.mid, flangeEvery: 2.8, endFlanges: false }));
  clock(near, S.clock.x, S.clock.y, -2.08, S.clock.hour, S.clock.minute);

  // ---- S3 gallery: open toward a far hall; the demonstration press behind a grate.
  near.box(38, 3.4, 0.5, wallTone, { x: 53, y: -1.3, z: -6.2 }, { bottom: 0.5 });
  for (let x = 35; x < 73; x += 6.2) {
    near.addColored(girder({ seed: seed(), length: 14, size: 0.5, tone: PALETTE.dark }), { x, y: 3.5, z: -6.0, rz: HALF_PI });
  }
  near.addColored(girder({ seed: seed(), length: 40, size: 0.55, tone: PALETTE.dark }), { x: 53, y: 8.2, z: -1.2 });
  near.addColored(pipeRun({ seed: seed(), points: [V(34, 5.6, -0.6), V(72, 5.6, -0.6)], radius: 0.16, tone: PALETTE.dark, flangeEvery: 2.6, endFlanges: false }));
  // The machine floor behind a fence: one continuous grate along the whole lower floor,
  // from the gantry's end to the chamber wall, with posts, rails and a lintel. Open to
  // the fog behind, so the demonstration press works there as a dark silhouette
  // (scenery, unreachable).
  const fx0 = 57.6;
  const fx1 = 72.0;
  const fcx = (fx0 + fx1) / 2;
  const fw = fx1 - fx0;
  near.box(fw, 0.5, 2.3, PALETTE.dark, { x: fcx, y: 4.15, z: -3.15 }, { under: 0.6 });
  for (let x = fx0 + 0.12; x <= fx1 - 0.1; x += 0.34) near.box(0.03, 3.5, 0.03, PALETTE.dark, { x, y: 1.75, z: -2.2 });
  for (let x = fx0; x <= fx1 + 0.01; x += 2.4) near.box(0.12, 3.9, 0.12, PALETTE.black, { x, y: 1.95, z: -2.2 });
  for (const y of [0.35, 3.55]) near.box(fw, 0.08, 0.08, PALETTE.black, { x: fcx, y, z: -2.2 });
  // Closing the ends: a pier where the gantry ends, and into the chamber's back wall.
  for (const x of [fx0 - 0.2, fx1 + 0.2]) near.box(0.4, 4.9, 2.2, PALETTE.dark, { x, y: 1.75, z: -3.15 });

  // The far hall: a long gantry where another runner crosses, a door at its end.
  far.addColored(truss({ seed: seed(), length: 40, height: 1.2, depth: 1.0, panel: 1.4, chord: 0.16, tone: PALETTE.mid, pattern: 'warren' }), { x: 54, y: S.farRunner.y - 0.65, z: S.farRunner.z });
  far.box(1.6, 3.2, 0.6, PALETTE.dark, { x: S.farRunner.x1 + 0.9, y: S.farRunner.y + 1.0, z: S.farRunner.z - 0.5 });
  for (const [x, z, w] of [
    [40, -18, 2.6],
    [58, -22, 3.0],
    [70, -16, 2.4],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: 40, height: w, panel: w, chord: 0.24, tone: PALETTE.mid }), { x, y: 6, z, rz: HALF_PI });
  }

  // ---- S4 press chamber: a tall riveted back wall, a roof high above.
  // Dark riveted plates in panels, with a heavier column every few panels.
  near.box(22, 10, 0.5, PALETTE.dark, { x: 82.5, y: 3.5, z: -3.0 }, { bottom: 0.5 });
  for (let x = 72.5; x < 93; x += 2.4) near.box(0.14, 10, 0.14, PALETTE.black, { x, y: 3.5, z: -2.7 });
  for (let y = -0.5; y < 8.5; y += 2.2) near.box(22, 0.12, 0.14, PALETTE.black, { x: 82.5, y, z: -2.7 });
  for (const x of [75.0, 82.2, 89.4]) near.box(0.6, 10, 0.5, wallTone, { x, y: 3.5, z: -2.5 }, { bottom: 0.4 });
  near.box(22, 1.2, 5, PALETTE.dark, { x: 82.5, y: 9.6, z: 0 }, { under: 0.6 });
  near.addColored(pipeRun({ seed: seed(), points: [V(72, 7.4, -1.6), V(91.5, 7.4, -1.6), V(91.5, 4.8, -1.6)], radius: 0.22, tone: PALETTE.mid, flangeEvery: 2.4, endFlanges: true }));

  // ---- S5 upper route: the lamp ledge at a spillway lever, the exit shaft.
  const L = S.lamp;
  near.box(0.1, 1.9, 0.1, PALETTE.dark, { x: L.x, y: L.y + 0.95, z: -0.55 });
  near.box(0.5, 0.06, 0.06, PALETTE.dark, { x: L.x + 0.22, y: L.y + 1.86, z: -0.55 });
  // A hanging lantern: rod from the arm, cap, four thin corner posts around the bulb, base.
  const lx = L.x + 0.45;
  const lz = -0.45;
  near.box(0.015, 0.2, 0.015, PALETTE.light, { x: lx, y: L.y + 1.76, z: -0.5 });
  near.box(0.15, 0.035, 0.15, PALETTE.dark, { x: lx, y: L.y + 1.645, z: lz });
  near.box(0.07, 0.03, 0.07, PALETTE.dark, { x: lx, y: L.y + 1.675, z: lz });
  near.box(0.13, 0.03, 0.13, PALETTE.dark, { x: lx, y: L.y + 1.4, z: lz });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    near.box(0.014, 0.23, 0.014, PALETTE.dark, { x: lx + dx * 0.058, y: L.y + 1.52, z: lz + dz * 0.058 });
  }
  // The spillway lever beside it: a housing with a long handle, a bracket for a hand.
  near.box(0.4, 0.9, 0.4, PALETTE.dark, { x: L.x + 1.3, y: L.y + 0.45, z: -0.6 });
  // The handle pivots at the top centre of the housing, leaning back toward the lamp.
  const pivotX = L.x + 1.3;
  const pivotY = L.y + 0.9;
  const lean = 0.35;
  const len = 0.9;
  const along = (d: number): { x: number; y: number } => ({ x: pivotX - Math.sin(lean) * d, y: pivotY + Math.cos(lean) * d });
  near.cylinder(0.07, 0.07, 0.46, 10, PALETTE.mid, { x: pivotX, y: pivotY, z: -0.6, rx: HALF_PI });
  near.box(0.07, len, 0.07, PALETTE.light, { ...along(len / 2), z: -0.6, rz: lean });
  near.box(0.24, 0.06, 0.12, PALETTE.light, { ...along(len), z: -0.6, rz: lean });
  near.box(5, 12, 0.5, wallTone, { x: 118, y: 9, z: -2.4 }, { bottom: 0.5 });
  near.box(6, 1.4, 5, PALETTE.black, { x: 116.5, y: 13.2, z: 0 });
  for (const [x, z, w] of [
    [96, -12, 2.8],
    [108, -15, 3.2],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: 42, height: w, panel: w, chord: 0.24, tone: PALETTE.mid }), { x, y: 6, z, rz: HALF_PI });
  }

  // ---- Chalk tallies on the walls nearest each spot.
  for (const [x, y, count] of S.tallies) {
    const z = x < 34 ? -2.08 : x < 72 ? -5.92 : -2.72;
    tallies(near, x, y, z + 0.02, count, rng);
  }

  // ---- Foreground: near-black pillars close to the camera.
  for (const x of S.foreground) near.box(0.9, 16, 0.9, PALETTE.black, { x, y: 3, z: 3.8 }, { bottom: 1, over: 1 });

  // ---- Far layer: pillars and the far wall for depth.
  for (let x = -40; x <= 160; x += 15) far.box(6, 90, 8, PALETTE.mid, { x, y: -15, z: -70 });
  far.box(240, 70, 2, PALETTE.mid, { x: 60, y: -10, z: -75 });

  for (const b of [near, far]) {
    const mesh = new Mesh(b.build(), material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }

  // Lamps (glow only): the first lit lamp at the spillway lever.
  const glow = new Group();
  lampGlow(glow, L.x + 0.45, L.y + 1.52, -0.45);
  scene.add(glow);

  // Light shafts from cracks high above the gallery and the chamber.
  const shafts = [
    { x: 50, y: 16, z: -9, lean: -0.25, len: 22 },
    { x: 86, y: 18, z: -6, lean: -0.3, len: 22 },
  ].map((s) => {
    const m = createLightShaft({ color: PALETTE.fog, length: s.len, topWidth: 1.0, bottomWidth: 4.2, intensity: 0.2 });
    m.position.set(s.x, s.y, s.z);
    m.rotation.z = s.lean;
    scene.add(m);
    return m;
  });

  // The far runner: a dark small figure with a lamp, crossing once, then gone.
  const F = S.farRunner;
  const figure = new Group();
  const fb = new GeoBuilder({ ao: { bottom: 0.9 } });
  figureStandIn(fb, PALETTE.dark, 0, 0, 0);
  figure.add(new Mesh(fb.build(), material));
  lampGlow(figure, 0.26, 0.55, 0.1, 0.8);
  figure.position.set(F.x0, F.y, F.z);
  figure.visible = false;
  scene.add(figure);
  let crossStart = -1;

  return (t, view) => {
    for (const m of shafts) (m.material as ShaderMaterial).uniforms.uTime!.value = t;
    if (crossStart < 0 && view.furthestX > F.trigger) crossStart = t;
    if (crossStart >= 0) {
      const k = (t - crossStart) / F.duration;
      figure.visible = k < 1;
      if (k < 1) {
        figure.position.x = F.x0 + (F.x1 - F.x0) * k;
        figure.position.y = F.y + Math.abs(Math.sin(t * 5.2)) * 0.04;
      }
    }
  };
}
