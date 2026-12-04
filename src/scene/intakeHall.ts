import { Mesh, Vector3, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import type { ControlInput } from '../runner/controller';
import { INTAKE_HALL, INTAKE_STORY } from '../data/intakeHall';
import { GeoBuilder, girder, mixHex, pipeRun, truss } from '../kit';
import { spillwayStation, stoppedClock, tallies } from '../props/storyProps';
import { liftShaft } from '../props/zoneProps';
import { createLightShaft } from '../render/glow';
import { PlayScene, type Cinematic, type DecorContext } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/**
 * Zone 1, the Intake Hall (level data and story props in src/data/intakeHall.ts). The
 * game's first zone: the default scene.
 */
export function createIntakeHall(input: ControlInput, opts: { startX?: number; cinematic?: Cinematic } = {}): PlayScene {
  return new PlayScene(input, { level: INTAKE_HALL, story: INTAKE_STORY, decor: intakeDecor, seed: 6000, ...opts });
}

function intakeDecor({ scene, material, seed }: DecorContext): (t: number) => void {
  const S = INTAKE_STORY;
  const near = new GeoBuilder({ ao: { bottom: 0.55 } });
  const far = new GeoBuilder({ ao: { bottom: 0.6 } });
  const wallTone = mixHex(PALETTE.dark, PALETTE.mid, 0.45);

  // ---- The way in: a doorway in the end wall's face (x = 0) and its barred gate standing
  // open into the tunnel, so the runner has clearly just come through it.
  {
    const doorZ0 = -1.35; // the doorway spans z −1.35 … −0.15 in the wall face
    const doorW = 1.2;
    const doorH = 2.2;
    const midZ = doorZ0 + doorW / 2;
    near.box(0.06, doorH, doorW, PALETTE.black, { x: 0.02, y: doorH / 2, z: midZ }, { bottom: 1, over: 1 });
    // Frame: two jambs and a heavy lintel standing out of the wall face.
    for (const z of [doorZ0 - 0.08, doorZ0 + doorW + 0.08]) near.box(0.18, doorH + 0.1, 0.16, PALETTE.mid, { x: 0.09, y: (doorH + 0.1) / 2, z });
    near.box(0.22, 0.22, doorW + 0.32, PALETTE.mid, { x: 0.11, y: doorH + 0.11, z: midZ });
    near.box(0.24, 0.05, doorW + 0.36, PALETTE.dark, { x: 0.12, y: doorH + 0.24, z: midZ });
    // The gate leaf, built in its own frame (hinge at the origin, leaf along +x), then
    // swung open about its hinge at the doorway's front edge.
    const leaf = new GeoBuilder({ ao: { bottom: 0.7 } });
    const lw = doorW - 0.06;
    const lh = doorH - 0.08;
    leaf.box(lw, 0.06, 0.05, PALETTE.mid, { x: lw / 2, y: 0.06 });
    leaf.box(lw, 0.06, 0.05, PALETTE.mid, { x: lw / 2, y: lh - 0.03 });
    leaf.box(lw, 0.05, 0.05, PALETTE.mid, { x: lw / 2, y: lh * 0.45 });
    for (const x of [0.03, lw - 0.03]) leaf.box(0.06, lh, 0.05, PALETTE.mid, { x, y: lh / 2 });
    for (let x = 0.17; x < lw - 0.08; x += 0.14) leaf.box(0.025, lh - 0.1, 0.025, PALETTE.dark, { x, y: lh / 2 });
    leaf.box(0.05, 0.16, 0.08, PALETTE.light, { x: lw - 0.09, y: lh * 0.5 }); // the latch
    for (const y of [0.3, lh - 0.3]) leaf.cylinder(0.035, 0.035, 0.14, 6, PALETTE.dark, { x: 0.0, y }); // hinges
    near.addColored(leaf.build(), { x: 0.05, y: 0.02, z: doorZ0 + doorW, ry: 0.4 });
  }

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
  if (S.clock) stoppedClock(near, S.clock.x, S.clock.y, S.clock.z);

  // ---- S3 gallery: open toward a far hall, a fence along the lower floor.
  near.box(38, 3.4, 0.5, wallTone, { x: 53, y: -1.3, z: -6.2 }, { bottom: 0.5 });
  for (let x = 35; x < 73; x += 6.2) {
    near.addColored(girder({ seed: seed(), length: 14, size: 0.5, tone: PALETTE.dark }), { x, y: 3.5, z: -6.0, rz: HALF_PI });
  }
  near.addColored(girder({ seed: seed(), length: 40, size: 0.55, tone: PALETTE.dark }), { x: 53, y: 8.2, z: -1.2 });
  near.addColored(pipeRun({ seed: seed(), points: [V(34, 5.6, -0.6), V(72, 5.6, -0.6)], radius: 0.16, tone: PALETTE.dark, flangeEvery: 2.6, endFlanges: false }));
  // A fence along the whole lower floor, from the gantry's end to the chamber wall: bars,
  // posts and two rails, open to the fog behind.
  const fx0 = 57.6;
  const fx1 = 72.0;
  const fcx = (fx0 + fx1) / 2;
  const fw = fx1 - fx0;
  for (let x = fx0 + 0.12; x <= fx1 - 0.1; x += 0.34) near.box(0.03, 3.5, 0.03, PALETTE.dark, { x, y: 1.75, z: -2.2 });
  for (let x = fx0; x <= fx1 + 0.01; x += 2.4) near.box(0.12, 3.9, 0.12, PALETTE.black, { x, y: 1.95, z: -2.2 });
  for (const y of [0.35, 3.55]) near.box(fw, 0.08, 0.08, PALETTE.black, { x: fcx, y, z: -2.2 });

  // The far hall: a long gantry where another runner crosses, a door at its end.
  const [gx0, gy, gz] = S.farRunners[0]!.points[0]!;
  const gx1 = S.farRunners[0]!.points[1]![0];
  far.addColored(truss({ seed: seed(), length: gx1 - gx0 + 4, height: 1.2, depth: 1.0, panel: 1.4, chord: 0.16, tone: PALETTE.mid, pattern: 'warren' }), { x: (gx0 + gx1) / 2 + 1, y: gy - 0.65, z: gz });
  for (const [x, z, w] of [
    [40, -18, 2.6],
    [58, -22, 3.0],
    [70, -16, 2.4],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: 40, height: w, panel: w, chord: 0.24, tone: PALETTE.mid }), { x, y: 6, z, rz: HALF_PI });
  }

  // ---- S4 press chamber: a tall riveted back wall, a roof high above.
  // Riveted plates in panels with dark seams and a heavier column every few panels. The
  // plates stay mid-dark: seen from the gantry the fog below eye level is dark, so a
  // near-black wall would vanish into it (it only looked grey from the floor).
  near.box(22, 10, 0.5, wallTone, { x: 82.5, y: 3.5, z: -3.0 }, { bottom: 0.7 });
  for (let x = 72.5; x < 93; x += 2.4) near.box(0.14, 10, 0.14, PALETTE.dark, { x, y: 3.5, z: -2.7 });
  for (let y = -0.5; y < 8.5; y += 2.2) near.box(22, 0.12, 0.14, PALETTE.dark, { x: 82.5, y, z: -2.7 });
  for (const x of [75.0, 82.2, 89.4]) near.box(0.6, 10, 0.5, PALETTE.mid, { x, y: 3.5, z: -2.5 }, { bottom: 0.55 });
  near.box(22, 1.2, 5, PALETTE.dark, { x: 82.5, y: 9.6, z: 0 }, { under: 0.6 });
  near.addColored(pipeRun({ seed: seed(), points: [V(72, 7.4, -1.6), V(91.5, 7.4, -1.6), V(91.5, 4.8, -1.6)], radius: 0.22, tone: PALETTE.mid, flangeEvery: 2.4, endFlanges: true }));

  // ---- S5 upper route: the lamp ledge at a spillway lever, the lift shaft.
  // The first lamp's spillway: its lever station (the lamp itself is the lamp trail's).
  const first = INTAKE_HALL.lamps![0]!;
  spillwayStation(near, first.x - 0.45, first.y - 1.52, first.z);
  near.box(5, 12, 0.5, wallTone, { x: 118, y: 9, z: -2.4 }, { bottom: 0.5 });
  near.box(6, 1.4, 5, PALETTE.black, { x: 112.6, y: 13.2, z: 0 });
  // The lift up: its shaft rises into the dark above the end of the ledge.
  const out = INTAKE_HALL.lifts!.departure!;
  liftShaft(near, out.x0, out.x1, out.y, 26);
  near.box(out.x1 - out.x0 + 0.6, 16, 0.4, PALETTE.black, { x: (out.x0 + out.x1) / 2, y: 15, z: -1.2 });
  for (const [x, z, w] of [
    [96, -12, 2.8],
    [108, -15, 3.2],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: 42, height: w, panel: w, chord: 0.24, tone: PALETTE.mid }), { x, y: 6, z, rz: HALF_PI });
  }

  // ---- Chalk tallies on the walls nearest each spot.
  S.tallies.forEach((t, i) => tallies(near, t, S.tallyDensity, 7100 + i));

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

  return (t) => {
    for (const m of shafts) (m.material as ShaderMaterial).uniforms.uTime!.value = t;
  };
}
