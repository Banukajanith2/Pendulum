import { PALETTE } from '../config/palette';
import { Rng } from '../core/rng';
import { STOPPED_CLOCK, type Tally } from '../data/story';
import { mixHex, type GeoBuilder } from '../kit';

/**
 * Story props, merged into a band's builder. Seeded variation; zone parameters (tag wear,
 * tally density) make later zones read older and thinner without new art.
 */

const HALF_PI = Math.PI / 2;
const CHALK = PALETTE.pale;

/**
 * A brass valve tag hanging on a short chain: the runner's name (a long row of stamped
 * marks) and a date (a short row). `wear` 0 = crisp, 1 = worn smooth: smaller marks,
 * some gone, plate duller. Zone 4 tags show names but no dates: pass `dates: false`.
 */
export function brassTag(b: GeoBuilder, x: number, y: number, z: number, wear: number, seed: number, dates = true): void {
  const rng = new Rng(seed);
  const w = Math.min(1, Math.max(0, wear + rng.range(-0.1, 0.1)));
  const tw = 0.17 * (1 - w * 0.08);
  const th = 0.22 * (1 - w * 0.08);
  const tilt = rng.range(-0.12, 0.12);
  b.box(0.012, 0.08, 0.012, PALETTE.light, { x, y: y + th / 2 + 0.04, z });
  const plate = mixHex(PALETTE.amber, PALETTE.light, w * 0.3);
  b.box(tw, th, 0.012, plate, { x, y, z, rz: tilt }, { bottom: 0.9 });
  const groove = mixHex(PALETTE.black, plate, 0.3 + w * 0.55);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const rows = [{ y: 0.045, count: rng.int(4, 6), h: 0.03 }];
  if (dates) rows.push({ y: -0.04, count: 3, h: 0.022 });
  for (const row of rows) {
    const widths = Array.from({ length: row.count }, () => rng.range(0.012, 0.022));
    const total = widths.reduce((a, v) => a + v, 0) + 0.008 * (row.count - 1);
    let lx = -total / 2;
    for (const wd of widths) {
      const px = lx + wd / 2;
      lx += wd + 0.008;
      if (rng.next() < w * 0.5) continue;
      b.box(wd, row.h, 0.006, groove, { x: x + px * cos - row.y * sin, y: y + px * sin + row.y * cos, z: z + 0.008, rz: tilt }, { bottom: 1, over: 1 });
    }
  }
}

/**
 * Chalk tally marks: groups of four strokes and a slash, a little uneven. The count is
 * the tally's base times the zone density, and sparse zones draw fainter, thinner chalk.
 */
export function tallies(b: GeoBuilder, t: Tally, density: number, seed: number): void {
  const rng = new Rng(seed);
  const count = Math.max(1, Math.round(t.base * density));
  const thin = density < 0.6 ? 0.7 : 1;
  const chalk = density < 0.6 ? mixHex(CHALK, PALETTE.light, 0.5) : CHALK;
  let gx = t.x;
  let gy = t.y;
  for (let i = 0; i < count; i++) {
    const k = i % 5;
    if (k === 4) {
      b.box(0.022 * thin, 0.36, 0.01, chalk, { x: gx - 0.15, y: gy + 0.11, z: t.z, rz: 1.1 + rng.range(-0.1, 0.1) }, { bottom: 1, over: 1 });
      gx += 0.18;
      if (gx - t.x > 1.6) {
        gx = t.x;
        gy -= 0.34;
      }
      continue;
    }
    b.box(0.022 * thin, 0.24 + rng.range(-0.02, 0.03), 0.01, chalk, { x: gx - 0.24 + k * 0.065, y: gy + 0.12, z: t.z, rz: rng.range(-0.08, 0.08) }, { bottom: 1, over: 1 });
    if (k === 3) gx += 0.26;
  }
}

/** The station clock, stopped at THE minute (STOPPED_CLOCK), identical in every zone. */
export function stoppedClock(b: GeoBuilder, x: number, y: number, z: number): void {
  const { hour, minute } = STOPPED_CLOCK;
  const r = 0.32;
  b.cylinder(r + 0.05, r + 0.05, 0.08, 20, PALETTE.dark, { x, y, z, rx: HALF_PI });
  b.cylinder(r, r, 0.09, 20, PALETTE.pale, { x, y, z: z + 0.01, rx: HALF_PI }, { bottom: 0.85 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.box(0.018, i % 3 ? 0.04 : 0.07, 0.01, PALETTE.dark, { x: x + Math.sin(a) * r * 0.82, y: y + Math.cos(a) * r * 0.82, z: z + 0.06, rz: -a }, { bottom: 1, over: 1 });
  }
  const hand = (angle: number, len: number, w: number): void => {
    b.box(w, len, 0.012, PALETTE.black, { x: x + Math.sin(angle) * len * 0.42, y: y + Math.cos(angle) * len * 0.42, z: z + 0.07, rz: -angle }, { bottom: 1, over: 1 });
  };
  hand((((hour % 12) + minute / 60) / 12) * Math.PI * 2, r * 0.55, 0.035);
  hand((minute / 60) * Math.PI * 2, r * 0.82, 0.022);
  b.box(0.08, 0.3, 0.08, PALETTE.dark, { x, y: y + r + 0.18, z: z - 0.05 });
}

/**
 * A spillway lever station: a housing with a long handle pivoting at its top centre (a
 * bracket for a hand on the grip), and a post with an arm to hang a lamp from. `ground`
 * is the floor height; the lamp hangs at (x + 0.45, ground + 1.52).
 */
export function spillwayStation(b: GeoBuilder, x: number, ground: number, z: number): void {
  b.box(0.1, 1.9, 0.1, PALETTE.dark, { x, y: ground + 0.95, z: z - 0.1 });
  b.box(0.5, 0.06, 0.06, PALETTE.dark, { x: x + 0.22, y: ground + 1.86, z: z - 0.1 });
  b.box(0.015, 0.2, 0.015, PALETTE.light, { x: x + 0.45, y: ground + 1.76, z: z - 0.05 });
  const pivotX = x + 1.3;
  const pivotY = ground + 0.9;
  const lean = 0.35;
  const len = 0.9;
  const along = (d: number): { x: number; y: number } => ({ x: pivotX - Math.sin(lean) * d, y: pivotY + Math.cos(lean) * d });
  b.box(0.4, 0.9, 0.4, PALETTE.dark, { x: pivotX, y: ground + 0.45, z: z - 0.15 });
  b.cylinder(0.07, 0.07, 0.46, 10, PALETTE.mid, { x: pivotX, y: pivotY, z: z - 0.15, rx: HALF_PI });
  b.box(0.07, len, 0.07, PALETTE.light, { ...along(len / 2), z: z - 0.15, rz: lean });
  b.box(0.24, 0.06, 0.12, PALETTE.light, { ...along(len), z: z - 0.15, rz: lean });
}

/** A hanging lantern frame (cap, four corner posts, base) around a bulb at (x, y, z). */
export function lanternFrame(b: GeoBuilder, x: number, y: number, z: number, scale = 1): void {
  const s = scale;
  b.box(0.15 * s, 0.035 * s, 0.15 * s, PALETTE.dark, { x, y: y + 0.125 * s, z });
  b.box(0.07 * s, 0.03 * s, 0.07 * s, PALETTE.dark, { x, y: y + 0.155 * s, z });
  b.box(0.13 * s, 0.03 * s, 0.13 * s, PALETTE.dark, { x, y: y - 0.12 * s, z });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    b.box(0.014 * s, 0.23 * s, 0.014 * s, PALETTE.dark, { x: x + dx * 0.058 * s, y, z: z + dz * 0.058 * s });
  }
}
