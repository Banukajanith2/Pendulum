import type { Hint } from '../data/story';

/**
 * Control prompts (the tutorial): a prompt shows while the runner is near its spot and
 * goes away for good once the player does its action there. Pure; the UI draws it.
 */
export class HintTracker {
  readonly hints: readonly Hint[];
  readonly done = new Set<string>();
  /** Fade level per hint (0..1), eased toward shown/hidden. */
  readonly alpha = new Map<string, number>();
  /** Seconds a freeze tip still holds the runner (0 = free to move). */
  holding = 0;
  private holdId: string | null = null;

  constructor(hints: readonly Hint[]) {
    this.hints = hints;
  }

  /** `did(action)`: whether the player pressed that action this step. */
  update(x: number, y: number, did: (action: NonNullable<Hint['action']>) => boolean, dt: number, enabled: boolean): void {
    if (this.holding > 0) {
      this.holding = Math.max(0, this.holding - dt);
      if (this.holding === 0 && this.holdId) this.done.add(this.holdId);
    }
    for (const h of this.hints) {
      const near = Math.abs(x - h.x) < h.range && Math.abs(y - h.y) < 1.5;
      if (h.freeze && enabled && near && !this.done.has(h.id) && this.holdId !== h.id) {
        this.holdId = h.id;
        this.holding = h.freeze;
      }
      if (near && h.action && did(h.action)) this.done.add(h.id);
      const show = enabled && !this.done.has(h.id) && (h.freeze ? this.holdId === h.id && this.holding > 0 : near);
      const a = this.alpha.get(h.id) ?? 0;
      this.alpha.set(h.id, show ? Math.min(1, a + dt * 3) : Math.max(0, a - dt * 2));
    }
  }
}
