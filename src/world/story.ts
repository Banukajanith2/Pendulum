import type { LampSlot } from '../data/story';

/**
 * The lamp trail, pure: which spillway lamps are lit, and when (world time) each one
 * lit, so the scene can play its ignition flicker. Lit lamps stay lit (saved).
 */
export class LampTrail {
  readonly slots: readonly LampSlot[];
  /** Lamp id → time it lit (−∞ for lamps lit before the player got there). */
  readonly litAt = new Map<string, number>();
  /** Lamps lit in earlier zones (not slots here): kept so saves carry the whole trail. */
  private readonly carried = new Set<string>();

  constructor(slots: readonly LampSlot[]) {
    this.slots = slots;
    for (const s of slots) if (s.litAtStart) this.litAt.set(s.id, -Infinity);
  }

  isLit(id: string): boolean {
    return this.litAt.has(id) || this.carried.has(id);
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

  /** Every lit lamp of the whole climb (this zone's and the ones carried in). */
  lit(): string[] {
    return [...new Set([...this.carried, ...this.litAt.keys()])];
  }

  /** Restores saved lamps (already burning: no ignition); others are carried along. */
  restore(ids: readonly string[]): void {
    for (const id of ids) {
      if (this.slots.some((s) => s.id === id)) this.litAt.set(id, -Infinity);
      else this.carried.add(id);
    }
  }
}
