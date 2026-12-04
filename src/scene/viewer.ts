import {
  Color,
  DirectionalLight,
  HemisphereLight,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';
import { PALETTE } from '../config/palette';
import { createRunnerMaterial } from '../runner/material';
import { createRunnerModel } from '../runner/model';
import type { GameScene } from './types';

/** Gameplay screen height of the runner relative to the close-up rows (see `CAM`). */
const GAMEPLAY_SCALE = 0.44;

const VIEWS = [
  { name: 'side', ry: 0 },
  { name: 'front', ry: -Math.PI / 2 },
  { name: 'three-quarter', ry: -Math.PI / 4 },
] as const;

const CAM = { y: 0.75, z: 7, fov: 42 };

/**
 * Character viewer (press V). Three rows on a plain pale background:
 *   1. close range, shaded: side, front, three-quarter
 *   2. close range, pure black silhouettes of the same
 *   3. gameplay size (as tall on screen as in the look test at camera distance 16):
 *      shaded ×3 then silhouettes ×3
 * The silhouette rows are the test: they must read as a person at a glance.
 */
export class ViewerScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CAM.fov, 16 / 9, 0.1, 100);
  private readonly labels = document.createElement('div');
  private readonly labelItems: { el: HTMLDivElement; at: Vector3 }[] = [];
  private time = 0;
  private prevTime = 0;

  /**
   * @param layout 'grid' (default): the three angles at two sizes. 'sides': pure side-on,
   *   facing right and facing left (mirrored), large, shaded above and silhouettes below.
   */
  constructor(layout: 'grid' | 'sides' = 'grid') {
    this.scene.background = new Color(PALETTE.fog);
    this.scene.add(new HemisphereLight(PALETTE.fog, PALETTE.mid, 2.6));
    const key = new DirectionalLight(PALETTE.fog, 2.6);
    key.position.set(3, 5, 6);
    this.scene.add(key);

    const shaded = createRunnerMaterial().material;
    const black = new MeshBasicMaterial({ color: 0x000000, fog: false });

    const place = (silhouette: boolean, ry: number, x: number, y: number, s: number, facing: 1 | -1 = 1): void => {
      const r = createRunnerModel(silhouette ? black : shaded, { silhouette, light: false });
      r.body.scale.x = facing; // mirror exactly as setFacing does, but with no turn to camera
      r.body.rotation.y = ry;
      r.root.position.set(x, y, 0);
      r.root.scale.setScalar(s);
      this.scene.add(r.root);
    };

    this.camera.position.set(0, CAM.y, CAM.z);
    this.camera.lookAt(0, CAM.y, 0);
    this.camera.updateMatrixWorld();

    if (layout === 'sides') {
      place(false, 0, -1.6, 1.3, 1.25, 1);
      place(false, 0, 1.6, 1.3, 1.25, -1);
      place(true, 0, -1.6, -0.75, 1.25, 1);
      place(true, 0, 1.6, -0.75, 1.25, -1);
      this.label('facing right (side-on)', new Vector3(-1.6, 3.2, 0));
      this.label('facing left (side-on)', new Vector3(1.6, 3.2, 0));
      Object.assign(this.labels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', display: 'none' });
      document.body.appendChild(this.labels);
      return;
    }

    VIEWS.forEach((v, i) => {
      const x = (i - 1) * 2.3;
      place(false, v.ry, x, 1.6, 1);
      place(true, v.ry, x, 0.0, 1);
      this.label(`${v.name}`, new Vector3(x, 3.15, 0));
    });
    VIEWS.forEach((v, i) => {
      place(false, v.ry, -3.1 + i * 0.95, -1.6, GAMEPLAY_SCALE);
      place(true, v.ry, 0.6 + i * 0.95, -1.6, GAMEPLAY_SCALE);
    });
    this.label('close, shaded', new Vector3(-4.2, 2.2, 0));
    this.label('close, silhouette', new Vector3(-4.2, 0.6, 0));
    this.label('gameplay size: shaded | silhouette', new Vector3(-0.6, -1.8, 0));

    Object.assign(this.labels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', display: 'none' });
    document.body.appendChild(this.labels);
  }

  setActive(active: boolean): void {
    this.labels.style.display = active ? 'block' : 'none';
  }

  update(dt: number): void {
    this.prevTime = this.time;
    this.time += dt;
  }

  render(alpha: number): number {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const p = new Vector3();
    for (const it of this.labelItems) {
      p.copy(it.at).project(this.camera);
      it.el.style.left = `${((p.x + 1) / 2) * w}px`;
      it.el.style.top = `${((1 - p.y) / 2) * h}px`;
    }
    return this.prevTime + (this.time - this.prevTime) * alpha;
  }

  private label(text: string, at: Vector3): void {
    const el = document.createElement('div');
    el.textContent = text;
    Object.assign(el.style, {
      position: 'absolute',
      transform: 'translate(-50%, -50%)',
      font: '12px/1.3 ui-monospace, Consolas, monospace',
      color: '#1a1e23',
      whiteSpace: 'nowrap',
    });
    this.labels.appendChild(el);
    this.labelItems.push({ el, at });
  }
}
