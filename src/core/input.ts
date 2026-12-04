import type { ControlAction } from '../runner/controller';

export type Action = ControlAction;

/**
 * Bindings. W / Up is "up": it climbs when a ladder is in reach and jumps otherwise (the
 * controller decides). Space always jumps. Shift runs.
 */
const BINDINGS: Record<string, Action> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  Space: 'jump',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  KeyE: 'interact',
};

/**
 * Keyboard input sampled once per fixed step.
 *
 * Key events arrive between steps; `tick()` (called at the start of each fixed update)
 * latches them, so `pressed()` is true for exactly one fixed step per press, even if
 * the key went down and up between two steps. Holding two keys bound to the same action
 * (A and Left) and releasing one keeps the action held.
 */
export class Input {
  private readonly downCodes = new Set<string>();
  private readonly pendingPress = new Set<Action>();
  private readonly pendingRelease = new Set<Action>();
  private pressedThisTick = new Set<Action>();
  private releasedThisTick = new Set<Action>();

  constructor(private readonly target: Window = window) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  /** Call once at the start of every fixed update. */
  tick(): void {
    this.pressedThisTick = new Set(this.pendingPress);
    this.releasedThisTick = new Set(this.pendingRelease);
    this.pendingPress.clear();
    this.pendingRelease.clear();
  }

  held(action: Action): boolean {
    for (const code of this.downCodes) if (BINDINGS[code] === action) return true;
    return false;
  }

  pressed(action: Action): boolean {
    return this.pressedThisTick.has(action);
  }

  released(action: Action): boolean {
    return this.releasedThisTick.has(action);
  }

  /** -1, 0 or 1. Opposite keys cancel out. */
  axisX(): number {
    return (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const action = BINDINGS[e.code];
    if (!action) return;
    e.preventDefault(); // stop Space and arrows from scrolling the page
    if (e.repeat || this.downCodes.has(e.code)) return;
    const wasHeld = this.held(action);
    this.downCodes.add(e.code);
    if (!wasHeld) this.pendingPress.add(action);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const action = BINDINGS[e.code];
    if (!action) return;
    e.preventDefault();
    if (!this.downCodes.delete(e.code)) return;
    if (!this.held(action)) this.pendingRelease.add(action);
  };

  private onBlur = (): void => {
    for (const code of this.downCodes) {
      const action = BINDINGS[code];
      if (action) this.pendingRelease.add(action);
    }
    this.downCodes.clear();
  };
}
