import type { LevelData } from '../src/data/level';
import type { ControlAction, ControlInput } from '../src/runner/controller';
import { World } from '../src/world/world';

/**
 * Scripted play for level tests: a route is a list of moves, each holding some keys
 * (pressing the ones in `press` on its first step) until a condition holds or a time
 * runs out. Deterministic: the same route always plays the same way.
 */

export const DT = 1 / 60;

export class FakeInput implements ControlInput {
  heldSet = new Set<ControlAction>();
  pressedSet = new Set<ControlAction>();
  held(a: ControlAction): boolean {
    return this.heldSet.has(a);
  }
  pressed(a: ControlAction): boolean {
    return this.pressedSet.has(a);
  }
}

export interface Move {
  hold?: ControlAction[];
  press?: ControlAction[];
  /** Stop once this holds (checked after each step). */
  until?: (w: World) => boolean;
  /** Seconds before giving up (or exactly this long with no `until`). */
  for?: number;
  /** A label for failure messages. */
  name?: string;
}

export interface RouteResult {
  ok: boolean;
  /** Which move failed (timed out or the runner died), and why. */
  failed?: string;
  world: World;
}

export function play(level: LevelData | World, start: { x: number; y?: number } | null, moves: Move[]): RouteResult {
  const w = level instanceof World ? level : new World(level);
  if (start) w.teleport(start.x, start.y);
  const input = new FakeInput();
  for (const [i, m] of moves.entries()) {
    input.heldSet = new Set([...(m.hold ?? []), ...(m.press ?? [])]);
    input.pressedSet = new Set(m.press ?? []);
    const steps = Math.round((m.for ?? (m.until ? 10 : 0.5)) / DT);
    let done = !m.until;
    for (let k = 0; k < steps; k++) {
      w.step(DT, input);
      input.pressedSet.clear();
      if (w.controller.mode === 'dead') {
        const c = w.controller;
        return { ok: false, failed: `${m.name ?? `move ${i}`}: died (${c.deathCause}) at x ${c.x.toFixed(2)} y ${c.y.toFixed(2)}`, world: w };
      }
      if (m.until?.(w)) {
        done = true;
        break;
      }
    }
    if (!done) {
      const c = w.controller;
      return { ok: false, failed: `${m.name ?? `move ${i}`}: timed out at x ${c.x.toFixed(2)} y ${c.y.toFixed(2)} (${c.mode})`, world: w };
    }
  }
  return { ok: true, world: w };
}

/** Runner position helpers for `until`. */
export const at = {
  xAbove: (x: number) => (w: World) => w.controller.x > x,
  xBelow: (x: number) => (w: World) => w.controller.x < x,
  standing: (w: World) => w.controller.mode === 'ground',
  landedAbove: (y: number) => (w: World) => w.controller.mode === 'ground' && w.controller.y > y - 1e-3,
  on: (id: string) => (w: World) => w.controller.mode === 'ground' && w.controller.riding === id,
};
