import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../core/rng';

export interface AO {
  /** Brightness at the lowest point of the part (top is 1). */
  bottom?: number;
  /** Multiplier for faces pointing straight down. */
  under?: number;
  /** Multiplier for faces pointing straight up. */
  over?: number;
}

export const DEFAULT_AO: Required<AO> = { bottom: 0.55, under: 0.5, over: 1.12 };

const tmpColor = new Color();
const tmpNormal = new Vector3();

/**
 * Bakes a cheap ambient-occlusion approximation into vertex colors:
 * darker toward the bottom of the part and on faces pointing down.
 */
export function paintAO(geo: BufferGeometry, color: Color, ao: Required<AO>): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const height = Math.max(box.max.y - box.min.y, 1e-4);
  const pos = geo.attributes.position!;
  const nrm = geo.attributes.normal!;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const h = (pos.getY(i) - box.min.y) / height;
    let k = ao.bottom + (1 - ao.bottom) * Math.sqrt(h);
    tmpNormal.fromBufferAttribute(nrm, i);
    k *= tmpNormal.y < 0 ? 1 + (ao.under - 1) * -tmpNormal.y : 1 + (ao.over - 1) * tmpNormal.y;
    tmpColor.copy(color).multiplyScalar(k);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

/** Position, rotation (radians) and scale. Everything is optional. */
export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Uniform scale, multiplied with sx/sy/sz. */
  s?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _s = new Vector3();
const _p = new Vector3();

export function placeMatrix(at: Place, out: Matrix4 = _m): Matrix4 {
  _e.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  _q.setFromEuler(_e);
  _p.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  const s = at.s ?? 1;
  _s.set(s * (at.sx ?? 1), s * (at.sy ?? 1), s * (at.sz ?? 1));
  return out.compose(_p, _q, _s);
}

export interface BuilderOptions {
  /** AO defaults for every part added with a flat color. */
  ao?: AO;
  /** Seeded source for tone jitter. Without it, there is no jitter. */
  rng?: Rng;
  /** Each part's brightness varies by up to ± this fraction (e.g. 0.05). */
  jitter?: number;
}

/**
 * Collects low-poly parts and merges them into one geometry with position, normal and
 * color attributes, so a whole piece (or a whole depth band) costs a single draw call.
 */
export class GeoBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly color = new Color();

  constructor(private readonly opts: BuilderOptions = {}) {}

  /** Adds a part painted with one palette color plus baked AO. The source is not modified. */
  add(source: BufferGeometry, hex: number, at: Place | Matrix4 = {}, ao?: AO): this {
    const g = this.prepare(source, ['position', 'normal']);
    g.applyMatrix4(at instanceof Matrix4 ? at : placeMatrix(at));
    this.color.setHex(hex);
    const { rng, jitter } = this.opts;
    if (rng && jitter) this.color.multiplyScalar(1 + rng.range(-jitter, jitter));
    paintAO(g, this.color, { ...DEFAULT_AO, ...this.opts.ao, ...ao });
    this.parts.push(g);
    return this;
  }

  /** Adds a finished kit piece, keeping its own vertex colors. */
  addColored(source: BufferGeometry, at: Place | Matrix4 = {}): this {
    if (!source.attributes.color) throw new Error('addColored: geometry has no color attribute');
    const g = this.prepare(source, ['position', 'normal', 'color']);
    g.applyMatrix4(at instanceof Matrix4 ? at : placeMatrix(at));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, hex: number, at: Place = {}, ao?: AO): this {
    return this.add(new BoxGeometry(w, h, d), hex, at, ao);
  }

  cylinder(rTop: number, rBottom: number, h: number, segments: number, hex: number, at: Place = {}, ao?: AO): this {
    return this.add(new CylinderGeometry(rTop, rBottom, h, segments, 1), hex, at, ao);
  }

  /** A rectangular bar from a to b. `depth` is its size along the axis most facing the camera. */
  bar(a: Vector3, b: Vector3, thickness: number, depth: number, hex: number, ao?: AO): this {
    return this.add(new BoxGeometry(thickness, 1, depth), hex, barMatrix(a, b), ao);
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('GeoBuilder: merge failed (mismatched attributes)');
    for (const g of this.parts) g.dispose();
    this.parts.length = 0;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  private prepare(source: BufferGeometry, keep: string[]): BufferGeometry {
    const g = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  }
}

/** Matrix that turns a unit-length, y-aligned part into a bar from a to b. */
export function barMatrix(a: Vector3, b: Vector3): Matrix4 {
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  const rot = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.divideScalar(len || 1));
  return new Matrix4().compose(mid, rot, new Vector3(1, len, 1));
}

/**
 * Returns a non-indexed copy whose triangles face the other way (winding reversed,
 * normals negated). Use for the inside of open shells, like a coat seen through its
 * front opening, so back-face culling doesn't leave a see-through hole.
 */
export function insideOut(source: BufferGeometry): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  for (const name of ['position', 'normal'] as const) {
    const a = g.attributes[name]!;
    for (let i = 0; i < a.count; i += 3) {
      const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1);
      a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
      a.setXYZ(i + 2, x, y, z);
    }
  }
  const n = g.attributes.normal!;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

/** Mixes two palette colors and returns a hex (for shades like engraved marks). */
export function mixHex(a: number, b: number, t: number): number {
  return new Color(a).lerp(new Color(b), t).getHex();
}
