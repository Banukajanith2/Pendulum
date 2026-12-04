import { Mesh, Vector3, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import { MACHINE_ROOM } from '../data/machineRoom';
import { GeoBuilder, chain, gear, girder, pipeRun, truss } from '../kit';
import { createLightShaft } from '../render/glow';
import { PlayScene, type DecorContext } from './play';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

/**
 * Step 5 machine test room: a counterweight lift and a hydraulic press, both driven by the
 * runner's x (level data in src/data/machineRoom.ts). M toggles it in dev builds.
 */
export function createMachineRoom(input: Input, startX?: number): PlayScene {
  return new PlayScene(input, { level: MACHINE_ROOM, decor: machineRoomDecor, startX, seed: 5000 });
}

/** A tall machine hall: far trusses and pillars, hanging chains, a huge far wheel, a light shaft. */
function machineRoomDecor({ scene, material, seed }: DecorContext): (t: number) => void {
  const b = new GeoBuilder({ ao: { bottom: 0.6 } });
  const c = PALETTE.mid;
  // Mid-ground: vertical trusses and a back bulkhead behind the lower floor.
  for (const [x, z, w] of [
    [-3, -9, 2.4],
    [12.5, -12, 3],
    [24, -10, 2.6],
    [36, -15, 3.2],
  ] as const) {
    b.addColored(truss({ seed: seed(), length: 46, height: w, panel: w, chord: 0.24, tone: c }), { x, y: 4, z, rz: HALF_PI });
  }
  b.addColored(truss({ seed: seed(), length: 44, height: 1.6, depth: 1.2, panel: 1.8, chord: 0.2, tone: c, pattern: 'warren' }), { x: 13, y: 14, z: -18 });
  // Ceiling girders the gantry hangers and the lift head beam disappear into.
  b.addColored(girder({ seed: seed(), length: 34, size: 0.6, tone: PALETTE.dark }), { x: 13, y: 16, z: 0 });
  b.addColored(pipeRun({ seed: seed(), points: [V(-12, -1.4, -5), V(40, -1.4, -5)], radius: 0.4, tone: c, flangeEvery: 3.3, endFlanges: false }));
  b.addColored(pipeRun({ seed: seed(), points: [V(30, 9, -7), V(16, 9, -7), V(16, -12, -7)], radius: 0.5, tone: c, flangeEvery: 3, endFlanges: false }));
  // Idle chains hanging in the mid-ground: the hall is full of hoists.
  for (const [x, top, bottom, z] of [
    [2.5, 14, 6.2, -4],
    [14.2, 14, 8.5, -6],
    [20.5, 14, 5.4, -5],
  ] as const) {
    chain(b, PALETTE.light, x, top, bottom, z, 0.2);
    b.box(0.5, 0.7, 0.4, PALETTE.dark, { x, y: bottom - 0.35, z });
  }
  for (let x = -60; x <= 80; x += 16) b.box(6, 90, 8, c, { x, y: -15, z: -70 });
  b.box(170, 70, 2, c, { x: 10, y: -10, z: -75 });
  const band = new Mesh(b.build(), material);
  band.matrixAutoUpdate = false;
  scene.add(band);

  // A colossal far wheel echoes the lift's pulley (scale contrast).
  const bigWheel = new Mesh(gear({ seed: 71, radius: 14, teeth: 48, thickness: 2, spokes: 8, tone: PALETTE.mid }), material);
  bigWheel.position.set(6, 10, -46);
  scene.add(bigWheel);

  const shaft = createLightShaft({ color: PALETTE.fog, length: 32, topWidth: 1.2, bottomWidth: 5, intensity: 0.2 });
  shaft.position.set(14, 20, -12);
  shaft.rotation.z = -0.28;
  scene.add(shaft);

  return (t) => {
    bigWheel.rotation.z = -t * 0.02;
    (shaft.material as ShaderMaterial).uniforms.uTime!.value = t;
  };
}
