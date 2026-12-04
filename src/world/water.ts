import type { WaterDef } from '../data/level';

/**
 * The flood ratchet, pure: the water's target level follows the furthest x the runner
 * has reached (never where they are now), so walking back never floods them. The level
 * itself climbs toward the target at a steady speed and never falls.
 */

/** Target level for the furthest x reached (keys linear, clamped at both ends). */
export function waterTarget(def: WaterDef, furthestX: number): number {
  const k = def.keys;
  if (k.length === 0) return -Infinity;
  if (furthestX <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) {
    const [x1, y1] = k[i]!;
    if (furthestX <= x1) {
      const [x0, y0] = k[i - 1]!;
      return y0 + ((y1 - y0) * (furthestX - x0)) / (x1 - x0);
    }
  }
  return k[k.length - 1]![1];
}

export class WaterRatchet {
  readonly def: WaterDef;
  furthest: number;
  level: number;
  prevLevel: number;

  constructor(def: WaterDef, x: number) {
    this.def = def;
    this.furthest = x;
    this.level = this.prevLevel = waterTarget(def, x);
  }

  update(x: number, dt: number, riseSpeed: number): void {
    this.prevLevel = this.level;
    this.furthest = Math.max(this.furthest, x);
    const target = waterTarget(this.def, this.furthest);
    if (this.level < target) this.level = Math.min(target, this.level + riseSpeed * dt);
  }
}
