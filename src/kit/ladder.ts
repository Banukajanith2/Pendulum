import { TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';

export interface LadderOptions {
  seed: number;
  height: number;
  width?: number;
  tone: number;
  /** Distance from the ladder to the wall behind it (−z). */
  standoff?: number;
  /** Safety cage hoops for tall ladders. */
  cage?: boolean;
  /** 0..1: chance of a missing or bent rung. */
  wear?: number;
}

/**
 * Fixed ladder with its bottom center at the origin, rails along y, facing +z.
 * Rails extend past the top and bend back to the wall as grab handles; standoff
 * brackets fix it to the wall every ~1.5 units; optional cage hoops.
 */
export function ladder(o: LadderOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.04, ao: { bottom: 0.8 } });
  const H = o.height;
  const w = o.width ?? 0.5;
  const so = o.standoff ?? 0.18;
  const wear = o.wear ?? 0.2;
  const rail = 0.06;
  const ext = 0.9;
  const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

  for (const sx of [-w / 2, w / 2]) {
    b.box(rail, H + ext, rail * 0.8, o.tone, { x: sx, y: (H + ext) / 2 });
    // Grab extension: bend back to the wall at the top.
    b.bar(V(sx, H + ext, 0), V(sx, H + ext - 0.15, -so), rail, rail * 0.8, o.tone);
    // Standoff brackets with a wall plate.
    for (let y = 0.6; y < H + ext - 0.3; y += 1.5) {
      b.box(rail * 0.7, rail * 0.7, so, o.tone, { x: sx, y, z: -so / 2 });
      b.box(0.14, 0.18, 0.02, o.tone, { x: sx, y, z: -so }, { bottom: 1 });
    }
  }
  for (let y = 0.3; y <= H + 0.01; y += 0.3) {
    const roll = rng.next();
    if (roll < wear * 0.12) continue; // missing rung
    const bent = roll > 1 - wear * 0.15 ? rng.range(-0.06, 0.06) : 0;
    b.box(w, 0.035, 0.035, o.tone, { y: y + bent * 0.3, rz: bent });
  }

  if (o.cage) {
    const R = w * 0.75;
    const start = 2.2;
    const hoops: number[] = [];
    for (let y = start; y <= H + ext - 0.2; y += 0.9) hoops.push(y);
    for (const y of hoops) {
      // Half hoop in front of the ladder, open toward the wall.
      // Torus arc 0..π lies in xy (upper half); rx = π/2 swings it into +z.
      b.add(new TorusGeometry(R, 0.022, 3, 10, Math.PI), o.tone, { y, z: so * 0.2 - 0.05, rx: Math.PI / 2 });
    }
    const top = hoops[hoops.length - 1] ?? start;
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * (k + 0.5) / 5;
      const x = Math.cos(a) * R;
      const z = Math.sin(a) * R + so * 0.2 - 0.05;
      b.box(0.035, top - start, 0.035, o.tone, { x, y: (start + top) / 2, z });
    }
  }
  return b.build();
}
