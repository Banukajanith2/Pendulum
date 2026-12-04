import { BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, PlaneGeometry, Vector3 } from 'three';
import { Rng } from '../core/rng';
import { fbm3, valueNoise3 } from './noise';

/**
 * Paints flat-shaded rock: crevices (low displacement) dark, ledges (faces pointing up)
 * catch light, overhangs dark. `cavity` is per-vertex in [0, 1], 0 = deepest.
 */
function paintRock(geo: BufferGeometry, tone: number, cavity: number[], rng: Rng): void {
  geo.computeVertexNormals(); // non-indexed → flat face normals
  const nrm = geo.attributes.normal!;
  const base = new Color(tone);
  const out = new Float32Array(cavity.length * 3);
  const c = new Color();
  const n = new Vector3();
  // One small tone shift per face, so the facets read individually.
  for (let f = 0; f < cavity.length; f += 3) {
    const faceTint = 1 + rng.range(-0.06, 0.06);
    for (let k = 0; k < 3; k++) {
      const i = f + k;
      n.fromBufferAttribute(nrm, i);
      let ao = 0.35 + 0.8 * cavity[i]!;
      ao *= n.y > 0 ? 1 + 0.25 * n.y : 1 + 0.45 * n.y;
      c.copy(base).multiplyScalar(ao * faceTint);
      out[i * 3] = c.r;
      out[i * 3 + 1] = c.g;
      out[i * 3 + 2] = c.b;
    }
  }
  geo.setAttribute('color', new Float32BufferAttribute(out, 3));
}

export interface RockWallOptions {
  seed: number;
  width: number;
  height: number;
  tone: number;
  /** How far the surface bulges toward the camera. */
  relief?: number;
  /** Vertices per unit. Low values read as big facets. */
  detail?: number;
}

/**
 * Faceted cavern wall in the xy plane facing +z, bottom center at the origin.
 * Noise displacement plus faint horizontal strata; flat shaded.
 */
export function rockWall(o: RockWallOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const noise = valueNoise3(o.seed);
  const relief = o.relief ?? 1.1;
  const detail = o.detail ?? 1.3;
  const ws = Math.max(2, Math.round(o.width * detail));
  const hs = Math.max(2, Math.round(o.height * detail));
  const plane = new PlaneGeometry(o.width, o.height, ws, hs);
  plane.translate(0, o.height / 2, 0);

  const pos = plane.attributes.position!;
  const cell = o.width / ws;
  const halfW = o.width / 2;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i);
    const y0 = pos.getY(i);
    let x = x0;
    let y = y0;
    const edge = Math.abs(x0) > halfW - 1e-3 || y0 < 1e-3 || y0 > o.height - 1e-3;
    if (!edge) {
      x += noise(x0 * 3.1, y0 * 3.1, 11) * 0.35 * cell;
      y += noise(x0 * 3.1, y0 * 3.1, 37) * 0.35 * cell;
    }
    // Break the rectangle: a jagged top edge and ragged sides, strongest at the border.
    const ny = y0 / o.height;
    const nx = Math.abs(x0) / halfW;
    y += fbm3(noise, x0 * 0.22, 0, 91, 3) * o.height * 0.22 * ny * ny;
    x += fbm3(noise, 0, y0 * 0.3, 73, 3) * o.width * 0.07 * nx * nx;
    // Stepped strata ledges plus large bulges and smaller facets.
    const strata = Math.round(y * 1.1 + noise(x * 0.2, 0, 5) * 1.5) / 1.1 - y;
    const z =
      fbm3(noise, x * 0.18, y * 0.18, 0.5, 2) * relief * 1.2 +
      fbm3(noise, x * 0.55, y * 0.55, 3.5, 3) * relief * 0.55 +
      strata * relief * 0.45;
    pos.setXYZ(i, x, y, z);
  }
  const geo = plane.toNonIndexed();
  plane.dispose();
  geo.deleteAttribute('uv');

  const p = geo.attributes.position!;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let i = 0; i < p.count; i++) {
    zMin = Math.min(zMin, p.getZ(i));
    zMax = Math.max(zMax, p.getZ(i));
  }
  const cavity = Array.from({ length: p.count }, (_, i) => (p.getZ(i) - zMin) / Math.max(zMax - zMin, 1e-4));
  paintRock(geo, o.tone, cavity, rng);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface BoulderOptions {
  seed: number;
  radius: number;
  tone: number;
  /** Vertical squash, < 1 for slabs that sit flat. */
  squash?: number;
}

/** Faceted boulder centered at the origin, resting roughly on y = −radius × squash. */
export function boulder(o: BoulderOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const noise = valueNoise3(o.seed);
  const squash = o.squash ?? 0.75;
  const geo = new IcosahedronGeometry(o.radius, 1); // already non-indexed
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position!;
  const v = new Vector3();
  const amounts: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const d = 1 + fbm3(noise, v.x * 1.6, v.y * 1.6, v.z * 1.6, 3) * 0.45;
    amounts.push(d);
    v.multiplyScalar(o.radius * d);
    v.y *= squash;
    if (v.y < -o.radius * squash * 0.75) v.y = -o.radius * squash * 0.75; // flat bottom
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const lo = Math.min(...amounts);
  const hi = Math.max(...amounts);
  const cavity = amounts.map((a, i) => {
    const h = (pos.getY(i) / (o.radius * squash) + 1) / 2; // 0 bottom, 1 top
    return Math.min(1, ((a - lo) / Math.max(hi - lo, 1e-4)) * 0.6 + h * 0.4);
  });
  paintRock(geo, o.tone, cavity, rng);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
