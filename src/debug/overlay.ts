import type { WebGLRenderer } from 'three';

/**
 * Dev-only stats overlay, toggled with F3. This is the only place text may appear.
 * Call `afterRender()` right after renderer.render() so the counts are for this frame.
 */
export class DebugOverlay {
  private readonly el: HTMLDivElement;
  private visible = false;
  private frames = 0;
  private windowStart = performance.now();
  private fps = 0;
  private frameMs = 0;
  /** Extra lines appended below the stats (the active scene's debug info). */
  info: (() => string) | null = null;
  /** Called when F3 toggles the overlay. */
  onToggle: ((visible: boolean) => void) | null = null;

  constructor(private readonly renderer: WebGLRenderer) {
    this.el = document.createElement('div');
    Object.assign(this.el.style, {
      position: 'fixed',
      top: '8px',
      left: '8px',
      padding: '6px 8px',
      font: '12px/1.4 ui-monospace, Consolas, monospace',
      color: '#d4d9dc',
      background: 'rgba(11, 13, 16, 0.75)',
      whiteSpace: 'pre',
      pointerEvents: 'none',
      display: 'none',
      zIndex: '10',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(this.el);
    window.addEventListener('keydown', this.onKeyDown);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  afterRender(frameDt: number): void {
    this.frames++;
    const now = performance.now();
    const elapsed = now - this.windowStart;
    if (elapsed >= 500) {
      this.fps = (this.frames * 1000) / elapsed;
      this.frameMs = elapsed / this.frames;
      this.frames = 0;
      this.windowStart = now;
    }
    if (!this.visible) return;

    const { calls, triangles } = this.renderer.info.render;
    const { geometries, textures } = this.renderer.info.memory;
    this.el.textContent =
      `fps        ${this.fps.toFixed(0)}\n` +
      `frame ms   ${this.frameMs.toFixed(2)} (last ${(frameDt * 1000).toFixed(1)})\n` +
      `draw calls ${calls}\n` +
      `triangles  ${triangles}\n` +
      `geo / tex  ${geometries} / ${textures}\n` +
      `px ratio   ${this.renderer.getPixelRatio()}`;
    const extra = this.info?.();
    if (extra) this.el.textContent += `

${extra}`;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.el.remove();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code !== 'F3') return;
    e.preventDefault(); // F3 is "find" in most browsers
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
    this.onToggle?.(this.visible);
  };
}
