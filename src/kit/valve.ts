import { CylinderGeometry, TorusGeometry, type BufferGeometry } from 'three';
import { PALETTE } from '../config/palette';
import { Rng } from '../core/rng';
import { GeoBuilder, mixHex } from './builder';

export interface ValveOptions {
  seed: number;
  /** Rim radius. A hand-sized wheel is about 0.28. */
  radius?: number;
  tone: number;
  /** 0 = crisp new tag with deep stamped marks; 1 = worn smooth, marks nearly gone. */
  wear?: number;
  /** Spoke count. Seeded (3–5) when omitted. */
  spokes?: number;
  /** Hang a brass tag below the wheel. */
  tag?: boolean;
}

/**
 * Valve hand wheel with stem and bonnet, centered on the wheel, facing +z; the stem runs
 * back along −z into whatever it is mounted on. A brass tag hangs from the rim: its
 * stamped marks stand for a runner's name and date, worn smooth on older valves.
 */
export function valveWheel(o: ValveOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.03, ao: { bottom: 0.8 } });
  const r = o.radius ?? 0.28;
  const wear = Math.min(1, Math.max(0, o.wear ?? 0));
  const spokes = o.spokes ?? rng.int(3, 5);
  const rot = rng.range(0, Math.PI);

  b.add(new TorusGeometry(r, r * 0.12, 5, 14), o.tone);
  b.add(new CylinderGeometry(r * 0.2, r * 0.2, r * 0.3, 8), o.tone, { rx: Math.PI / 2 });
  for (let i = 0; i < spokes; i++) {
    const a = rot + (i / spokes) * Math.PI * 2;
    b.box(r * 0.1, r * 0.95, r * 0.07, o.tone, {
      x: Math.cos(a) * r * 0.5,
      y: Math.sin(a) * r * 0.5,
      rz: a - Math.PI / 2,
    });
  }
  // Spinner knob on the rim.
  const ka = rot + Math.PI / spokes;
  b.cylinder(r * 0.07, r * 0.07, r * 0.35, 6, o.tone, {
    x: Math.cos(ka) * r,
    y: Math.sin(ka) * r,
    z: r * 0.18,
    rx: Math.PI / 2,
  });
  // Stem, gland and bonnet running back into the pipe.
  b.cylinder(r * 0.07, r * 0.07, r * 1.6, 6, o.tone, { z: -r * 0.8, rx: Math.PI / 2 });
  b.cylinder(r * 0.16, r * 0.16, r * 0.22, 6, o.tone, { z: -r * 0.9, rx: Math.PI / 2 });
  b.cylinder(r * 0.32, r * 0.42, r * 0.5, 8, o.tone, { z: -r * 1.4, rx: Math.PI / 2 });

  if (o.tag ?? true) {
    const amber = PALETTE.amber;
    const tw = r * 0.55;
    const th = r * 0.72;
    const tilt = rng.range(-0.18, 0.18);
    const ty = -r - th * 0.55 - r * 0.12;
    const tz = r * 0.08;
    // Ring through the rim.
    b.add(new TorusGeometry(r * 0.08, r * 0.018, 3, 8), mixHex(amber, PALETTE.mid, 0.4), {
      y: -r - r * 0.06,
      z: tz,
    });
    // The tag plate. Worn tags are smaller and rounder (corners lost), and duller.
    const plateTone = mixHex(amber, PALETTE.light, wear * 0.25);
    b.box(tw * (1 - wear * 0.06), th * (1 - wear * 0.06), r * 0.035, plateTone, { y: ty, z: tz, rz: tilt }, { bottom: 0.9 });
    b.cylinder(r * 0.03, r * 0.03, r * 0.04, 6, PALETTE.dark, { y: ty + th * 0.36, z: tz + r * 0.02, rx: Math.PI / 2 });

    // Stamped marks: a "name" row and a shorter "date" row. Each mark is a groove.
    // Wear makes grooves shallower, closer to the plate color, and some vanish entirely.
    const groove = mixHex(PALETTE.black, plateTone, 0.25 + wear * 0.6);
    const depth = r * (0.012 - wear * 0.008);
    const rows = [
      { y: 0.08, count: rng.int(4, 7), h: 0.15 },
      { y: -0.18, count: rng.int(3, 4), h: 0.11 },
    ];
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    for (const row of rows) {
      const widths = Array.from({ length: row.count }, () => rng.range(0.05, 0.11));
      const gap = 0.035;
      const total = widths.reduce((s, w) => s + w, 0) + gap * (row.count - 1);
      let cx = -total / 2;
      for (const w of widths) {
        const lx = (cx + w / 2) * tw;
        const ly = row.y * th;
        cx += w + gap;
        if (rng.next() < wear * 0.55) continue;
        b.box(w * tw, row.h * th, depth, groove, {
          x: lx * cos - ly * sin,
          y: ty + lx * sin + ly * cos,
          z: tz + r * 0.018 + depth / 2,
          rz: tilt,
        }, { bottom: 1, over: 1 });
      }
    }
  }
  return b.build();
}
