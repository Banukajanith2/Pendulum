import type { BufferGeometry } from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './builder';
import { gear } from './gear';
import { girder } from './girder';
import { valveWheel } from './valve';

export interface SluiceOptions {
  seed: number;
  /** Clear opening width. */
  width: number;
  /** Gate leaf height. */
  height: number;
  tone: number;
  /** 0 = closed (leaf on the sill), 1 = fully raised. */
  open?: number;
}

/**
 * Vertical-lift sluice gate, origin at the center of the sill, facing +z.
 * Two I-beam guides, a ribbed gate leaf with a rack on one side, a headbeam carrying a
 * hoist gear and hand wheel.
 */
export function sluiceGate(o: SluiceOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.05 });
  const W = o.width;
  const H = o.height;
  const open = Math.min(1, Math.max(0, o.open ?? 0));
  const frameH = H * 2.05;
  const gs = Math.max(0.35, W * 0.1); // guide size

  // Guides and headbeam.
  for (const side of [-1, 1]) {
    b.addColored(girder({ seed: o.seed + side, length: frameH, size: gs, tone: o.tone, wear: 0.5 }), {
      x: side * (W / 2 + gs / 2),
      y: frameH / 2,
      rz: Math.PI / 2,
    });
  }
  b.addColored(girder({ seed: o.seed + 7, length: W + gs * 3, size: gs * 1.3, tone: o.tone, wear: 0.5 }), {
    y: frameH + gs * 0.65,
  });
  b.box(W + gs * 2.4, gs * 0.6, gs * 1.4, o.tone, { y: -gs * 0.3 }); // sill

  // Gate leaf: skin plate, horizontal ribs, vertical stiffeners.
  const lift = open * (frameH - H - gs * 0.5);
  const leafY = lift + H / 2;
  b.box(W - 0.05, H, gs * 0.2, o.tone, { y: leafY, z: -gs * 0.15 });
  const ribs = rng.int(5, 7);
  for (let i = 0; i <= ribs; i++) {
    const y = lift + (i / ribs) * H;
    b.box(W - 0.05, H * 0.035, gs * 0.45, o.tone, { y: Math.min(Math.max(y, lift + H * 0.02), lift + H * 0.98) });
  }
  for (const fx of [-0.33, 0, 0.33]) b.box(gs * 0.12, H, gs * 0.35, o.tone, { x: fx * W, y: leafY });

  // Rack: a toothed bar rising from the leaf up through the headbeam.
  const rackX = W * 0.28;
  const rackTop = frameH + gs * 1.8;
  const rackLen = rackTop - (lift + H);
  b.box(gs * 0.18, rackLen, gs * 0.18, o.tone, { x: rackX, y: lift + H + rackLen / 2, z: gs * 0.3 });
  for (let y = lift + H + 0.06; y < rackTop; y += 0.12) {
    b.box(gs * 0.12, 0.05, gs * 0.16, o.tone, { x: rackX + gs * 0.14, y, z: gs * 0.3 }, { bottom: 1 });
  }

  // Hoist on the headbeam: gearbox, gear meshing with the rack, a hand wheel.
  const hy = frameH + gs * 1.6;
  b.box(gs * 2.2, gs * 1.4, gs * 1.2, o.tone, { x: rackX + gs * 1.2, y: hy, z: 0 });
  const gr = gs * 0.85;
  b.addColored(gear({ seed: o.seed + 11, radius: gr, tone: o.tone, thickness: gs * 0.25, spokes: 4 }), {
    x: rackX + gs * 0.14 + gr,
    y: hy,
    z: gs * 0.75,
  });
  b.addColored(valveWheel({ seed: o.seed + 13, radius: gs * 0.7, tone: o.tone, tag: false }), {
    x: rackX + gs * 2.6,
    y: hy + gs * 0.2,
    z: gs * 0.2,
    ry: Math.PI / 2,
  });
  return b.build();
}
