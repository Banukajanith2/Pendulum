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

export interface AO {
  /** Brightness at the lowest point of the piece (top is 1). */
  bottom?: number;
  /** Multiplier for faces pointing straight down. */
  under?: number;
  /** Multiplier for faces pointing straight up. */
  over?: number;
}

const DEFAULT_AO: Required<AO> = { bottom: 0.55, under: 0.5, over: 1.12 };

const tmpColor = new Color();
const tmpNormal = new Vector3();

/**
 * Bakes a cheap ambient-occlusion approximation into vertex colors:
 * darker toward the bottom of the piece and on faces pointing down.
 */
function paint(geo: BufferGeometry, color: Color, ao: Required<AO>): void {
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

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const s = new Vector3(1, 1, 1);
const p = new Vector3();

function placeMatrix(at: Place): Matrix4 {
  e.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  q.setFromEuler(e);
  p.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  return m.compose(p, q, s);
}

/**
 * Collects low-poly pieces, each with its own color and baked AO, and merges them
 * into one geometry so a whole depth band costs a single draw call.
 */
export class GeoBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly color = new Color();

  constructor(private readonly ao: AO = {}) {}

  /** Adds a geometry. The source is cloned, so it can be reused. */
  add(source: BufferGeometry, hex: number, at: Place | Matrix4 = {}, ao?: AO): this {
    const g = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(at instanceof Matrix4 ? at : placeMatrix(at));
    paint(g, this.color.setHex(hex), { ...DEFAULT_AO, ...this.ao, ...ao });
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, hex: number, at: Place = {}, ao?: AO): this {
    return this.add(new BoxGeometry(w, h, d), hex, at, ao);
  }

  cylinder(rTop: number, rBottom: number, h: number, segments: number, hex: number, at: Place = {}, ao?: AO): this {
    return this.add(new CylinderGeometry(rTop, rBottom, h, segments, 1), hex, at, ao);
  }

  /** A rectangular bar from a to b (in the xy plane unless the points differ in z). */
  bar(a: Vector3, b: Vector3, thickness: number, depth: number, hex: number, ao?: AO): this {
    const dir = new Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
    const rot = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
    const mat = new Matrix4().compose(mid, rot, new Vector3(1, 1, 1));
    return this.add(new BoxGeometry(thickness, len, depth), hex, mat, ao);
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('GeoBuilder: merge failed (mismatched attributes)');
    for (const g of this.parts) g.dispose();
    this.parts.length = 0;
    merged.computeBoundingSphere();
    return merged;
  }
}
