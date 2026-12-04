import type { BufferGeometry } from 'three';
import { PALETTE } from '../config/palette';
import { Rng } from '../core/rng';
import { GeoBuilder, mixHex } from './builder';

export interface GirderOptions {
  seed: number;
  /** Length along x. */
  length: number;
  /** Section depth (flange to flange). */
  size?: number;
  tone: number;
  /** Rivets along the flange faces. Turn off for very distant or very long girders. */
  rivets?: boolean;
  /** 0 = new, 1 = old: more missing rivets and bent stiffeners. */
  wear?: number;
}

/**
 * Riveted I-beam lying along x, centered at the origin, web in the xy plane facing +z.
 * Rotate rz = π/2 for a column.
 */
export function girder(o: GirderOptions): BufferGeometry {
  const rng = new Rng(o.seed);
  const b = new GeoBuilder({ rng, jitter: 0.05 });
  const L = o.length;
  const size = o.size ?? 0.5;
  const wear = o.wear ?? 0.3;
  const tf = size * 0.16; // flange thickness
  const fw = size * 0.75; // flange width (z)
  const tw = size * 0.12; // web thickness
  const flangeY = size / 2 - tf / 2;

  // Shading carries the I-profile, since flat front faces would otherwise all match:
  // the recessed web sits in shadow, stiffeners in half shadow, rivet heads catch light.
  const webTone = mixHex(o.tone, PALETTE.black, 0.45);
  const stiffTone = mixHex(o.tone, PALETTE.black, 0.2);
  const rivetTone = mixHex(o.tone, PALETTE.light, 0.3);

  b.box(L, size - 2 * tf, tw, webTone, {}, { bottom: 0.45 });
  b.box(L, tf, fw, o.tone, { y: flangeY });
  b.box(L, tf, fw, o.tone, { y: -flangeY }, { bottom: 0.8 });
  // End plates.
  b.box(tw * 1.4, size, fw, o.tone, { x: -L / 2 + tw * 0.7 });
  b.box(tw * 1.4, size, fw, o.tone, { x: L / 2 - tw * 0.7 });

  // Stiffener plates on both sides of the web.
  const every = size * 2.6;
  const n = Math.max(1, Math.floor(L / every));
  for (let i = 1; i < n; i++) {
    const x = -L / 2 + (i * L) / n + rng.range(-0.05, 0.05) * size;
    const lean = rng.next() < wear * 0.3 ? rng.range(-0.12, 0.12) : 0;
    for (const side of [1, -1]) {
      b.box(tw * 0.7, size - 2 * tf, fw * 0.42, stiffTone, { x, z: side * (tw / 2 + fw * 0.21), rz: lean });
    }
  }

  if (o.rivets ?? true) {
    const r = size * 0.055;
    const step = size * 0.55;
    for (const y of [flangeY, -flangeY]) {
      for (let x = -L / 2 + step / 2; x < L / 2; x += step) {
        if (rng.next() < wear * 0.15) continue; // a rivet is missing
        b.box(r * 2, r * 2, r, rivetTone, { x, y, z: fw / 2 + r / 2 }, { bottom: 1 });
      }
    }
  }
  return b.build();
}
