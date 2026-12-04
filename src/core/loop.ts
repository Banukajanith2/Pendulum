import { FIXED_DT, MAX_FRAME_TIME, MAX_STEPS_PER_FRAME } from '../config/timing';

export interface LoopCallbacks {
  /** Advance the simulation by exactly FIXED_DT seconds. */
  update(dt: number): void;
  /** Draw. `alpha` in [0, 1) is how far we are between the last two fixed steps. */
  render(alpha: number, frameDt: number): void;
}

/**
 * Fixed-timestep loop with render interpolation.
 * Stops requesting frames while the tab is hidden and resumes cleanly
 * (no catch-up burst) when it becomes visible again.
 */
export class GameLoop {
  private accumulator = 0;
  private lastTime = 0;
  private rafId = 0;
  private running = false;

  constructor(private readonly callbacks: LoopCallbacks) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  get isRunning(): boolean {
    return this.running;
  }

  dispose(): void {
    this.stop();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private onVisibility = (): void => {
    if (document.hidden) this.stop();
    else this.start();
  };

  private frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);

    const frameDt = Math.min((now - this.lastTime) / 1000, MAX_FRAME_TIME);
    this.lastTime = now;
    this.accumulator += frameDt;

    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      this.callbacks.update(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    // If we hit the step cap, drop the backlog rather than carrying it forward.
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator %= FIXED_DT;

    this.callbacks.render(this.accumulator / FIXED_DT, frameDt);
  };
}
