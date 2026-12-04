import { Mesh, Vector3, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import { COUNTERWEIGHT_SHAFTS, SHAFT_STORY } from '../data/counterweightShafts';
import { GeoBuilder, girder, ladder, mixHex, pipeRun, truss } from '../kit';
import { stoppedClock, tallies } from '../props/storyProps';
import { liftShaft, rivetedWall, spillwaySluice } from '../props/zoneProps';
import { createLightShaft } from '../render/glow';
import type { ControlInput } from '../runner/controller';
import { PlayScene, type DecorContext, type DecorView } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/** Zone 3, the Counterweight Shafts (level data and story props in src/data/counterweightShafts.ts). */
export function createCounterweightShafts(input: ControlInput, opts: { startX?: number } = {}): PlayScene {
  return new PlayScene(input, { level: COUNTERWEIGHT_SHAFTS, story: SHAFT_STORY, decor: shaftDecor, seed: 9000, ...opts });
}

function shaftDecor({ scene, material, seed }: DecorContext): (t: number, view: DecorView) => void {
  const S = SHAFT_STORY;
  const near = new GeoBuilder({ ao: { bottom: 0.55 } });
  const far = new GeoBuilder({ ao: { bottom: 0.6 } });
  const wallTone = mixHex(PALETTE.dark, PALETTE.mid, 0.5);

  // ---- The shaft's back wall, the whole height of the climb, with ring girders.
  rivetedWall(near, 0, 52, -3, 34, -3.2, wallTone, 8.4);
  for (let y = 4; y < 34; y += 7.5) near.addColored(girder({ seed: seed(), length: 53, size: 0.5, tone: PALETTE.dark }), { x: 26, y, z: -2.6 });
  // Service ladders and cable trays up the wall (scenery: out of reach behind the plane).
  near.addColored(ladder({ seed: seed(), height: 30, width: 0.5, tone: PALETTE.dark, cage: false }), { x: 6.6, y: 2, z: -2.7 });
  near.addColored(pipeRun({ seed: seed(), points: [V(44.5, -3, -2.3), V(44.5, 31, -2.3)], radius: 0.3, tone: PALETTE.mid, flangeEvery: 2.6, endFlanges: false }));
  near.addColored(pipeRun({ seed: seed(), points: [V(2.6, 8, -2.4), V(10, 8, -2.4), V(10, 30, -2.4)], radius: 0.18, tone: PALETTE.dark, flangeEvery: 2.2, endFlanges: false }));
  if (S.clock) stoppedClock(near, S.clock.x, S.clock.y, S.clock.z);

  // ---- A: the service lift at the bottom of the shaft.
  liftShaft(near, 0.6, 3.2, 0, 12);
  near.box(3.4, 30, 0.4, PALETTE.black, { x: 1.9, y: 27, z: -1.2 });

  // ---- Ledges: brackets under the stone ledges so they read as hung off the wall.
  for (const [x, y] of [
    [13, 14.8],
    [17, 14.8],
    [36.5, 20.4],
    [40.5, 20.4],
  ] as const) {
    near.bar(V(x, y - 1.6, -1.6), V(x + 0.9, y, -1.2), 0.18, 0.18, PALETTE.dark);
  }
  // The crane landing's doorway: posts and a header around its barred gate.
  {
    const g = COUNTERWEIGHT_SHAFTS.gates!.find((k) => k.id === 'crane-gate')!;
    const cx = (g.x0 + g.x1) / 2;
    for (const z of [-0.78, 0.78]) for (const x of [g.x0 - 0.12, g.x1 + 0.12]) near.box(0.14, 6.2, 0.14, PALETTE.dark, { x, y: g.bottom + 3.1, z });
    near.box(g.x1 - g.x0 + 0.5, 0.3, 1.8, PALETTE.mid, { x: cx, y: g.top + g.rise + 0.25, z: 0 }, { bottom: 0.6 });
  }
  // A tallies plate on the first ledge, the valve on the crane landing.
  S.tallies.forEach((t, i) => tallies(near, t, S.tallyDensity, 9100 + i));

  // ---- S4: the top. The spillway's sluice behind its lever; the lift out.
  const sluice = spillwaySluice(scene, material, near, { x: 46.0, y: 26.2, z: -2.75, width: 3.2, height: 2.0, fall: 30 });
  liftShaft(near, 49.5, 52.0, 25.0, 40);
  near.box(2.6, 12, 0.4, PALETTE.black, { x: 50.75, y: 34, z: -1.2 });
  near.box(26, 1.4, 4.4, PALETTE.dark, { x: 40, y: 33.4, z: -0.4 }, { under: 0.6 });

  // ---- The cavern beyond the shaft: tiers of galleries dropping away into the dark,
  // great columns, truss bridges, and the far runner's gantry to its spillway.
  for (let x = -30; x <= 90; x += 12) far.box(3, 140, 3, PALETTE.mid, { x, y: 0, z: -34 });
  for (let y = -24; y <= 40; y += 9) {
    far.addColored(girder({ seed: seed(), length: 130, size: 0.8, tone: PALETTE.mid }), { x: 26, y, z: -33 });
  }
  for (const [x, y, z, len] of [
    [8, 6, -22, 30],
    [36, -6, -26, 40],
    [20, 24, -24, 36],
  ] as const) {
    far.addColored(truss({ seed: seed(), length: len, height: 1.8, depth: 1.4, panel: 2.0, chord: 0.22, tone: PALETTE.mid }), { x, y, z });
  }
  const fr = S.farRunners[0]!;
  const [fx0, fy, fz] = fr.points[0]!;
  const fx1 = fr.points[1]![0];
  far.addColored(truss({ seed: seed(), length: fx1 - fx0 + 4, height: 1.2, depth: 1.0, panel: 1.4, chord: 0.16, tone: PALETTE.mid, pattern: 'warren' }), { x: (fx0 + fx1) / 2 + 1, y: fy - 0.65, z: fz });
  far.box(4, 5, 1.5, PALETTE.mid, { x: fx1 + 2.6, y: fy + 1.6, z: fz - 1.5 });
  far.box(2.4, 3.2, 0.4, PALETTE.dark, { x: fx1 + 2.6, y: fy + 1.2, z: fz - 0.7 });
  for (let x = -40; x <= 100; x += 15) far.box(6, 160, 8, PALETTE.mid, { x, y: 0, z: -74 });
  far.box(240, 160, 2, PALETTE.mid, { x: 30, y: 0, z: -82 });

  // ---- Foreground: near-black girders rising past the camera.
  for (const x of S.foreground) near.addColored(girder({ seed: seed(), length: 60, size: 0.8, tone: PALETTE.black }), { x, y: 20, z: 3.6, rz: HALF_PI });

  for (const b of [near, far]) {
    const mesh = new Mesh(b.build(), material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }

  const shafts = [
    { x: 14, y: 44, z: -12, lean: 0.12, len: 44 },
    { x: 38, y: 46, z: -18, lean: -0.15, len: 50 },
  ].map((s) => {
    const m = createLightShaft({ color: PALETTE.fog, length: s.len, topWidth: 1.4, bottomWidth: 6, intensity: 0.17 });
    m.position.set(s.x, s.y, s.z);
    m.rotation.z = s.lean;
    scene.add(m);
    return m;
  });

  return (t, view) => {
    for (const m of shafts) (m.material as ShaderMaterial).uniforms.uTime!.value = t;
    sluice(view.lampAge('lamp-3'), t);
  };
}

