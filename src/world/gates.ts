import type { Gate, MovingSolid } from '../data/level';

interface GateState {
  def: Gate;
  /** Opening progress 0..1 (time-driven once opened; it never closes). */
  t: number;
  opening: boolean;
  prevLift: number;
  lift: number;
}

const smooth = (x: number): number => x * x * (3 - 2 * x);

/** Gates as moving solids: closed until opened, then they lift away and stay open. */
export class GateSystem {
  readonly states: GateState[];
  movers: MovingSolid[] = [];

  constructor(defs: readonly Gate[]) {
    this.states = defs.map((def) => ({ def, t: 0, opening: false, prevLift: 0, lift: 0 }));
    this.update(0);
  }

  open(id: string): void {
    const s = this.states.find((g) => g.def.id === id);
    if (s) s.opening = true;
  }

  isOpen(id: string): boolean {
    return this.states.some((g) => g.def.id === id && g.opening);
  }

  update(dt: number): void {
    this.movers.length = 0;
    for (const s of this.states) {
      s.prevLift = s.lift;
      if (s.opening) s.t = Math.min(1, s.t + dt / s.def.openTime);
      s.lift = s.def.rise * smooth(s.t);
      const d = s.def;
      this.movers.push({ x0: d.x0, x1: d.x1, bottom: d.bottom + s.lift, top: d.top + s.lift, dx: 0, dy: s.lift - s.prevLift, machine: d.id });
    }
  }
}
