import type { LampSlot } from '../data/story';

/**
 * The lamp trail, pure: which spillway lamps are lit, and when (world time) each one
 * lit, so the scene can play its ignition flicker. Lit lamps stay lit (saved).
 */
export class LampTrail {
  readonly slots: readonly LampSlot[];
  /** Lamp id → time it lit (−∞ for lamps lit before the player got there). */
  readonly litAt = new Map<string, number>();

  constructor(slots: readonly LampSlot[]) {
    this.slots = slots;
    for (const s of slots) if (s.litAtStart) this.litAt.set(s.id, -Infinity);
  }

  isLit(id: string): boolean {
    return this.litAt.has(id);
  }

  /** Lights a lamp (a spillway was released) at time `t`. Already lit: no change. */
  light(id: string, t: number): void {
    if (!this.litAt.has(id) && this.slots.some((s) => s.id === id)) this.litAt.set(id, t);
  }

  /** Dev: unlight everything except the lamps lit at the start. */
  reset(): void {
    this.litAt.clear();
    for (const s of this.slots) if (s.litAtStart) this.litAt.set(s.id, -Infinity);
  }

  lit(): string[] {
    return [...this.litAt.keys()];
  }

  /** Restores saved lamps (already burning: no ignition). */
  restore(ids: readonly string[]): void {
    for (const id of ids) if (this.slots.some((s) => s.id === id)) this.litAt.set(id, -Infinity);
  }
}
