import type { PerspectiveCamera, Scene } from 'three';

/** Anything main.ts can run: a fixed-step update and an interpolated render. */
export interface GameScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  update(dt: number): void;
  /** Prepares the frame and returns the interpolated scene time (for post effects). */
  render(alpha: number): number;
  /** Called when the scene becomes active or inactive (show/hide dev overlays). */
  setActive?(active: boolean): void;
  /** Screen fade to dark this frame (0 = none, 1 = black), e.g. on death. */
  fade?(): number;
  /** Dev (F3): extra lines for the stats overlay. */
  debugInfo?(): string;
  /** Dev (F3): show or hide in-world debug gizmos. */
  setDebug?(on: boolean): void;
}
