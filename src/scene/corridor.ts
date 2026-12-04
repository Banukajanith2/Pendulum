import { Mesh, Vector3, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import { TEST_CORRIDOR } from '../data/testCorridor';
import { GeoBuilder, gear, pipeRun, truss } from '../kit';
import { createLightShaft } from '../render/glow';
import { PlayScene, type DecorContext } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/**
 * Step 4 test corridor: platforms, gaps, a step, a ladder to a one-way ledge, a crank, a
 * valve and a lever (level data in src/data/testCorridor.ts).
 */
export function createCorridor(input: Input, startX?: number): PlayScene {
  return new PlayScene(input, { level: TEST_CORRIDOR, decor: corridorDecor, startX });
}

/** Mid-ground and far structures for depth (no collision), a far gear and a light shaft. */
function corridorDecor({ scene, material, seed }: DecorContext): (t: number) => void {
  const b = new GeoBuilder({ ao: { bottom: 0.6 } });
  const c = PALETTE.mid;
  for (const [x, z, w] of [
    [-4, -10, 2.4],
    [9, -14, 3],
    [21, -11, 2.6],
    [33, -15, 3.2],
  ] as const) {
    b.addColored(truss({ seed: seed(), length: 44, height: w, panel: w, chord: 0.24, tone: c }), { x, y: 2, z, rz: HALF_PI });
  }
  b.addColored(truss({ seed: seed(), length: 42, height: 1.6, depth: 1.2, panel: 1.8, chord: 0.2, tone: c, pattern: 'warren' }), { x: 14, y: 13, z: -20 });
  b.addColored(pipeRun({ seed: seed(), points: [V(-12, -1.6, -5.5), V(40, -1.6, -5.5)], radius: 0.4, tone: c, flangeEvery: 3.3, endFlanges: false }));
  b.addColored(pipeRun({ seed: seed(), points: [V(-12, 7, -8), V(12, 7, -8), V(12, -12, -8)], radius: 0.5, tone: c, flangeEvery: 3, endFlanges: false }));
  for (let x = -60; x <= 80; x += 16) b.box(6, 90, 8, c, { x, y: -15, z: -70 });
  b.box(170, 70, 2, c, { x: 10, y: -10, z: -75 });
  const band = new Mesh(b.build(), material);
  band.matrixAutoUpdate = false;
  scene.add(band);

  const bigGear = new Mesh(gear({ seed: 61, radius: 12, teeth: 36, thickness: 2, spokes: 6, tone: PALETTE.mid }), material);
  bigGear.position.set(18, 7, -42);
  scene.add(bigGear);

  const shaft = createLightShaft({ color: PALETTE.fog, length: 30, topWidth: 1.2, bottomWidth: 4.5, intensity: 0.2 });
  shaft.position.set(16, 19, -12);
  shaft.rotation.z = -0.3;
  scene.add(shaft);

  return (t) => {
    bigGear.rotation.z = t * 0.03;
    (shaft.material as ShaderMaterial).uniforms.uTime!.value = t;
  };
}
