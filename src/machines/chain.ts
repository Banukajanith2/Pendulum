/**
 * Chain paths for the diegetic cue: links placed along a polyline at fixed spacing, slid
 * by an offset. Pure 2D math (x, y on a plane of constant z); the scene instances the links.
 */

export interface P2 {
  x: number;
  y: number;
}

export interface Link {
  x: number;
  y: number;
  /** Direction of the chain at the link (radians, atan2). */
  angle: number;
  /** The link's identity along the chain (stable as the chain moves): alternate links turn 90°. */
  n: number;
}

function arc(out: P2[], cx: number, cy: number, r: number, from: number, to: number, segments: number): void {
  for (let i = 1; i < segments; i++) {
    const a = from + ((to - from) * i) / segments;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
}

/**
 * A closed loop around two equal sprockets at a and b. Going forward along the path, the
 * run on the left of a→b moves from a toward b (for a horizontal a→b to the right, the top
 * run moves right), so the loop turns clockwise.
 */
export function loopPath(a: P2, b: P2, r: number, arcSegments = 8): P2[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const up = Math.atan2(ny, nx);
  const out: P2[] = [{ x: a.x + nx * r, y: a.y + ny * r }, { x: b.x + nx * r, y: b.y + ny * r }];
  arc(out, b.x, b.y, r, up, up - Math.PI, arcSegments);
  out.push({ x: b.x - nx * r, y: b.y - ny * r }, { x: a.x - nx * r, y: a.y - ny * r });
  arc(out, a.x, a.y, r, up - Math.PI, up - 2 * Math.PI, arcSegments);
  return out;
}

/**
 * An open hoist chain: from the deck's attach point straight up to the wheel's right edge,
 * over the top of the wheel, and down its left edge to the counterweight.
 */
export function hoistPath(attachY: number, wheel: { x: number; y: number; radius: number }, counterTop: number, arcSegments = 12): P2[] {
  const { x, y, radius: r } = wheel;
  const out: P2[] = [{ x: x + r, y: attachY }, { x: x + r, y }];
  arc(out, x, y, r, 0, Math.PI, arcSegments);
  out.push({ x: x - r, y }, { x: x - r, y: counterTop });
  return out;
}

export function pathLength(points: readonly P2[], closed: boolean): number {
  let total = 0;
  const n = points.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = points[i]!;
    const q = points[(i + 1) % n]!;
    total += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return total;
}

/**
 * Places links along a path. Open: links at s = offset + k·spacing from the start, while on
 * the path. Closed: the spacing is stretched slightly so a whole number of links fits the
 * loop, and s wraps (an offset of one loop length gives the same links). Writes into `out`
 * (reused, no allocation once warm) and returns the count.
 */
export function linksAlong(points: readonly P2[], closed: boolean, spacing: number, offset: number, out: Link[]): number {
  const n = points.length;
  const segs = closed ? n : n - 1;
  const total = pathLength(points, closed);
  if (total <= 0 || segs < 1) return 0;
  const count = closed ? Math.max(1, Math.round(total / spacing)) : Math.floor((total - offset) / spacing) + 1;
  const step = closed ? total / count : spacing;
  let seg = 0;
  let segStart = 0;
  let written = 0;
  // Visit links in increasing s, so the segment cursor only moves forward.
  const base = closed ? ((offset % step) + step) % step : offset;
  // Links that wrapped past the seam keep their identity (so their turn doesn't pop).
  const shift = closed ? Math.floor(offset / step) : 0;
  for (let k = 0; k < count; k++) {
    const s = base + k * step;
    if (s < 0 || s > total + 1e-9) continue;
    for (;;) {
      const p = points[seg]!;
      const q = points[(seg + 1) % n]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (s <= segStart + len || seg === segs - 1) {
        const t = len > 0 ? Math.min(1, (s - segStart) / len) : 0;
        const link = out[written] ?? (out[written] = { x: 0, y: 0, angle: 0, n: 0 });
        link.x = p.x + (q.x - p.x) * t;
        link.y = p.y + (q.y - p.y) * t;
        link.angle = Math.atan2(q.y - p.y, q.x - p.x);
        link.n = k - shift;
        written++;
        break;
      }
      segStart += len;
      seg++;
    }
  }
  return written;
}
