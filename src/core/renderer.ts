import { PerspectiveCamera, WebGLRenderer } from 'three';
import { MAX_PIXEL_RATIO } from '../config/timing';

export function createRenderer(): WebGLRenderer {
  const renderer = new WebGLRenderer({
    // The scene renders into a multisampled target in PostFX; the canvas itself
    // only receives the full-screen post pass, so canvas MSAA would be wasted.
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Draw-call counts span several render() calls per frame; main.ts resets once per frame.
  renderer.info.autoReset = false;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

/**
 * Keeps the renderer, camera and any extra targets matched to the window.
 * Returns an unsubscribe function.
 */
export function bindResize(
  renderer: WebGLRenderer,
  cameras: readonly PerspectiveCamera[],
  onResize?: (width: number, height: number, pixelRatio: number) => void,
): () => void {
  const handle = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    for (const camera of cameras) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    onResize?.(w, h, pr);
  };
  window.addEventListener('resize', handle);
  handle();
  return () => window.removeEventListener('resize', handle);
}
