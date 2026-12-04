import { Mesh, Vector3, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import { PUMP_GALLERIES, PUMP_STORY } from '../data/pumpGalleries';
import { GeoBuilder, gear, girder, mixHex, pipeRun, truss } from '../kit';
import { spillwayStation, stoppedClock, tallies } from '../props/storyProps';
import { rivetedWall, serviceCage, spillwaySluice } from '../props/zoneProps';
import { createLightShaft } from '../render/glow';
import type { ControlInput } from '../runner/controller';
import { PlayScene, type DecorContext, type DecorView } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/** Zone 2, the Pump Galleries (level data and story props in src/data/pumpGalleries.ts). */
export function createPumpGalleries(input: ControlInput, opts: { startX?: number } = {}): PlayScene {
  return new PlayScene(input, { level: PUMP_GALLERIES, story: PUMP_STORY, decor: pumpDecor, seed: 8000, ...opts });
}

function pumpDecor({ scene, material, seed }: DecorContext): (t: number, view: DecorView) => void {
  const S = PUMP_STORY;
  const near = new GeoBuilder({ ao: { bottom: 0.55 } });
  const far = new GeoBuilder({ ao: { bottom: 0.6 } });
  const wallTone = mixHex(PALETTE.dark, PALETTE.mid, 0.45);

  // ---- A: the service lift we came down in, its shaft rising into the roof.
  serviceCage(near, 0.6, 3.2, 0, 13);
  near.box(3.4, 14, 0.4, PALETTE.black, { x: 1.9, y: 13.5, z: -1.2 });
  near.box(10.5, 1.0, 4.2, PALETTE.dark, { x: 8.4, y: 7.4, z: -0.4 }, { under: 0.6 });

  // ---- S1: the vent hall. A riveted back wall, the steam manifold feeding the vents,
  // roof girders framing the top.
  rivetedWall(near, 0, 40, -1, 10, -3.0, wallTone);
  near.addColored(pipeRun({ seed: seed(), points: [V(12, 0.35, -2.5), V(31, 0.35, -2.5)], radius: 0.24, tone: PALETTE.mid, flangeEvery: 2.4, endFlanges: true }));
  for (const v of PUMP_GALLERIES.machines!.filter((m) => m.kind === 'vent')) {
    const x = (v.x0 + v.x1) / 2;
    near.addColored(pipeRun({ seed: seed(), points: [V(x, 8.5, -2.6), V(x, 0.35, -2.6)], radius: 0.12, tone: PALETTE.dark, flangeEvery: 2.0, endFlanges: false }));
  }
  for (let x = 12; x < 40; x += 6.6) near.addColored(girder({ seed: seed(), length: 8, size: 0.5, tone: PALETTE.dark }), { x, y: 6.4, z: -2.4, rz: HALF_PI });
  near.addColored(girder({ seed: seed(), length: 30, size: 0.55, tone: PALETTE.dark }), { x: 25, y: 7.8, z: -1.0 });
  if (S.clock) stoppedClock(near, S.clock.x, S.clock.y, S.clock.z);

  // ---- S2: the pump hall opens up. The back wall stops at a parapet; past it a long
  // drop to the far galleries, and the colossal gear in the haze.
  near.box(22, 1.6, 0.6, wallTone, { x: 51, y: -0.2, z: -3.0 }, { bottom: 0.6 });
  near.box(22, 0.12, 0.7, PALETTE.dark, { x: 51, y: 0.62, z: -3.0 });
  for (let x = 40.5; x <= 62; x += 3.6) near.box(0.4, 3.6, 0.4, PALETTE.mid, { x, y: 1.0, z: -3.0 }, { bottom: 0.5 });
  near.addColored(pipeRun({ seed: seed(), points: [V(39.5, -0.9, -1.25), V(50.5, -0.9, -1.25)], radius: 0.26, tone: PALETTE.mid, flangeEvery: 1.2, endFlanges: true }));
  near.addColored(girder({ seed: seed(), length: 26, size: 0.6, tone: PALETTE.dark }), { x: 51, y: 8.6, z: -1.6 });
  for (const x of [40.2, 62]) near.addColored(girder({ seed: seed(), length: 13, size: 0.6, tone: PALETTE.dark }), { x, y: 3.5, z: -3.4, rz: HALF_PI });
  // Far galleries: tiers of pump housings and girders, fading into the fog.
  for (let x = 30; x < 80; x += 5.5) {
    far.cylinder(1.3, 1.3, 9, 10, PALETTE.mid, { x, y: -3.5, z: -18 }, { bottom: 0.5 });
    far.box(3.2, 0.5, 3.2, PALETTE.mid, { x, y: 1.2, z: -18 });
    far.cylinder(0.35, 0.35, 5, 8, PALETTE.light, { x, y: 3.9, z: -18 });
    far.box(2.4, 0.8, 2.4, PALETTE.mid, { x, y: 6.6, z: -18 });
  }
  far.addColored(truss({ seed: seed(), length: 60, height: 1.6, depth: 1.4, panel: 1.8, chord: 0.2, tone: PALETTE.mid }), { x: 55, y: 9.5, z: -18 });
  for (const [x, z, w] of [
    [36, -26, 2.8],
    [66, -30, 3.2],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: 46, height: w, panel: w, chord: 0.26, tone: PALETTE.mid }), { x, y: 8, z, rz: HALF_PI });
  }
  const colossal = new Mesh(gear({ seed: seed(), radius: 15, teeth: 64, toothDepth: 0.9, thickness: 1.6, spokes: 8, tone: PALETTE.mid }), material);
  colossal.position.set(52, 5, -48);
  scene.add(colossal);
  const second = new Mesh(gear({ seed: seed(), radius: 6.4, teeth: 28, toothDepth: 0.9, thickness: 1.4, spokes: 5, tone: PALETTE.mid }), material);
  second.position.set(52 + 15 + 6.4 - 0.6, 15.5, -48.5);
  scene.add(second);

  // ---- S3 + S4: the press well and the high gantry, a tall back wall.
  // Tall over the well; low past it, so the gantry looks out over the far hall (the far
  // spillway and its lamp), with a tall pier holding the sluice.
  rivetedWall(near, 62, 80, -1, 16, -3.2, wallTone);
  rivetedWall(near, 80, 97, -1, 7.4, -3.2, wallTone, 8.5);
  rivetedWall(near, 86.0, 90.8, 7.4, 16, -3.2, wallTone, 4.8);
  near.addColored(pipeRun({ seed: seed(), points: [V(62, 6.6, -2.4), V(79, 6.6, -2.4), V(79, 12.5, -2.4), V(86, 12.5, -2.4)], radius: 0.3, tone: PALETTE.mid, flangeEvery: 2.6, endFlanges: false }));
  near.addColored(pipeRun({ seed: seed(), points: [V(69.5, -3, -1.6), V(69.5, 1.6, -1.6), V(66, 1.6, -1.6)], radius: 0.2, tone: PALETTE.dark, flangeEvery: 1.8, endFlanges: true }));
  near.box(16, 1.2, 4.4, PALETTE.dark, { x: 72, y: 11.2, z: -0.6 }, { under: 0.6 });
  // The spillway: its lever on the gantry, and the sluice in the wall behind it.
  spillwayStation(near, 87.3, 8.4, -1.2);
  const sluice = spillwaySluice(scene, material, near, { x: 88.4, y: 9.6, z: -2.75, width: 3.4, height: 2.2, fall: 16 });
  // The lift out, its door the level's cage gate.
  serviceCage(near, 92.5, 95.4, 8.4, 24);
  near.box(3.6, 10, 0.4, PALETTE.black, { x: 93.95, y: 18.2, z: -1.2 });

  // ---- The far runner's gantry and the far spillway where it stops.
  const fr = S.farRunners[0]!;
  const [fx0, fy, fz] = fr.points[0]!;
  const fx1 = fr.points[1]![0];
  far.addColored(truss({ seed: seed(), length: fx1 - fx0 + 4, height: 1.2, depth: 1.0, panel: 1.4, chord: 0.16, tone: PALETTE.mid, pattern: 'warren' }), { x: (fx0 + fx1) / 2 + 1, y: fy - 0.65, z: fz });
  far.box(4, 5, 1.5, PALETTE.mid, { x: fx1 + 2.6, y: fy + 1.6, z: fz - 1.5 });
  far.box(2.4, 3.2, 0.4, PALETTE.dark, { x: fx1 + 2.6, y: fy + 1.2, z: fz - 0.7 });

  // ---- Chalk tallies, foreground pillars, the far layer.
  S.tallies.forEach((t, i) => tallies(near, t, S.tallyDensity, 8100 + i));
  for (const x of S.foreground) near.box(0.9, 18, 0.9, PALETTE.black, { x, y: 4, z: 3.8 }, { bottom: 1, over: 1 });
  for (let x = -40; x <= 140; x += 15) far.box(6, 90, 8, PALETTE.mid, { x, y: -15, z: -72 });
  far.box(240, 70, 2, PALETTE.mid, { x: 60, y: -10, z: -78 });

  for (const b of [near, far]) {
    const mesh = new Mesh(b.build(), material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }

  const shafts = [
    { x: 49, y: 22, z: -14, lean: -0.22, len: 30 },
    { x: 86, y: 22, z: -7, lean: -0.3, len: 24 },
    { x: 20, y: 16, z: -6, lean: -0.25, len: 18 },
  ].map((s) => {
    const m = createLightShaft({ color: PALETTE.fog, length: s.len, topWidth: 1.2, bottomWidth: 5, intensity: 0.18 });
    m.position.set(s.x, s.y, s.z);
    m.rotation.z = s.lean;
    scene.add(m);
    return m;
  });

  return (t, view) => {
    for (const m of shafts) (m.material as ShaderMaterial).uniforms.uTime!.value = t;
    // The great gear turns with the runner's progress, like every machine here.
    colossal.rotation.z = -view.runnerX * 0.006;
    second.rotation.z = (view.runnerX * 0.006 * 15) / 6.4 + 0.1;
    sluice(view.lampAge('lamp-2'), t);
  };
}
