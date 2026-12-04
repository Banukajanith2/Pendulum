import { InstancedMesh, Matrix4, type MeshLambertMaterial, type Scene } from 'three';
import { PALETTE } from '../config/palette';
import { Rng } from '../core/rng';
import type { Drip } from '../data/level';
import { GeoBuilder } from '../kit';
import type { FloodWater } from '../render/floodWater';

const GRAVITY = 11;

interface Emitter {
  def: Drip;
  next: number;
  /** Time the current drop left the pipe (−1 = none falling), and where along it. */
  start: number;
  x: number;
}

/**
 * Pipes dripping into the flood: one drop at a time per emitter, from a random spot along
 * its stretch of pipe at a random interval, falling under gravity and ringing the water. Visual only (render time), seeded so it repeats.
 */
export class Drips {
  private readonly emitters: Emitter[];
  private readonly mesh: InstancedMesh;
  private readonly rng = new Rng(77);
  private readonly m = new Matrix4();
  /** A drop hit the water near the camera (for its sound). */
  onDrip: ((x: number) => void) | null = null;

  constructor(scene: Scene, material: MeshLambertMaterial, defs: readonly Drip[], private readonly water: FloodWater) {
    this.emitters = defs.map((def) => ({ def, next: this.rng.range(0.3, 1.2) * def.every, start: -1, x: def.x }));
    const b = new GeoBuilder({ ao: { bottom: 1 } });
    b.box(0.025, 0.07, 0.025, PALETTE.pale);
    this.mesh = new InstancedMesh(b.build(), material, defs.length);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  render(t: number, waterY: number, cameraX: number): void {
    let n = 0;
    for (const e of this.emitters) {
      if (e.start < 0 && t >= e.next) {
        e.start = t;
        const span = e.def.span ?? 0;
        e.x = e.def.x + (span ? this.rng.range(-span / 2, span / 2) : 0);
      }
      if (e.start < 0) continue;
      const age = t - e.start;
      const y = e.def.y - 0.5 * GRAVITY * age * age;
      if (y <= waterY) {
        if (Math.abs(e.x - cameraX) < 22) {
          this.water.ripple(e.x, -0.6, 0.022);
          this.onDrip?.(e.x);
        }
        e.start = -1;
        e.next = t + e.def.every * this.rng.range(0.6, 1.4);
        continue;
      }
      // Stretched with speed, like a falling drop.
      const stretch = 1 + Math.min(2.5, GRAVITY * age * 0.25);
      this.m.makeScale(1, stretch, 1).setPosition(e.x, y, -0.6);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
