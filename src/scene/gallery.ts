import {
  BoxGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { PALETTE } from '../config/palette';
import type { Input } from '../core/input';
import {
  GeoBuilder,
  boulder,
  catwalk,
  gear,
  girder,
  instanced,
  ladder,
  pipeRun,
  rockWall,
  sluiceGate,
  truss,
  valveWheel,
  type Place,
} from '../kit';
import { createBackdrop } from '../render/backdrop';
import type { GameScene } from './types';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

interface Exhibit {
  name: string;
  /** Width of this exhibit's slot along x. */
  width: number;
  build(material: MeshLambertMaterial): Object3D;
}

/** Wraps a geometry in a mesh at a placement. */
function mesh(geo: BufferGeometry, material: MeshLambertMaterial, at: Place = {}): Mesh {
  const m = new Mesh(geo, material);
  m.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  m.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  m.scale.setScalar(at.s ?? 1);
  return m;
}

function group(...children: Object3D[]): Group {
  const g = new Group();
  g.add(...children);
  return g;
}

const TONE = PALETTE.mid;
const DARK = PALETTE.dark;

/** Every kit piece, left to right. Each builds around its own slot center (x = 0). */
const EXHIBITS: Exhibit[] = [
  {
    name: 'girder (beam + column)',
    width: 6,
    build: (m) =>
      group(
        mesh(girder({ seed: 1, length: 4, size: 0.5, tone: TONE }), m, { x: -0.6, y: 2.4 }),
        mesh(girder({ seed: 2, length: 3.6, size: 0.45, tone: TONE, wear: 0.9 }), m, { x: 1.9, y: 1.8, rz: HALF_PI }),
      ),
  },
  {
    name: 'truss (x tower, warren, pratt)',
    width: 9,
    build: (m) =>
      group(
        mesh(truss({ seed: 3, length: 4.4, height: 1.1, tone: TONE }), m, { x: -3.2, y: 2.2, rz: HALF_PI }),
        mesh(truss({ seed: 4, length: 5.2, height: 0.9, depth: 0.7, panel: 0.9, tone: TONE, pattern: 'warren' }), m, { x: 0.9, y: 3.3 }),
        mesh(truss({ seed: 5, length: 5.2, height: 0.9, depth: 0.7, panel: 0.9, tone: TONE, pattern: 'pratt', damage: 0.15 }), m, { x: 0.9, y: 1.4 }),
      ),
  },
  {
    name: 'catwalk ×3 (instanced)',
    width: 10,
    build: (m) =>
      group(
        instanced(catwalk({ seed: 6, length: 3, tone: TONE, railTone: DARK, ends: 'start' }), m, [
          { x: -3, y: 0.8 },
          { x: 0, y: 0.8 },
          { x: 3, y: 0.8 },
        ]),
        // Closing post at the far end of the run.
        mesh(
          new GeoBuilder().box(0.05, 1.05, 0.05, DARK, { z: 0.57 }).box(0.05, 1.05, 0.05, DARK, { z: -0.57 }).build(),
          m,
          { x: 4.5, y: 1.3 },
        ),
      ),
  },
  {
    name: 'pipe run (elbows, flanges)',
    width: 7,
    build: (m) =>
      group(
        mesh(pipeRun({ seed: 7, points: [V(-2.8, 0.4, 0), V(0.4, 0.4, 0), V(0.4, 3.4, 0), V(2.8, 3.4, 0)], radius: 0.3, tone: TONE, flangeEvery: 1.4 }), m),
        mesh(pipeRun({ seed: 8, points: [V(-2.8, 2.4, -0.8), V(-1.4, 2.4, -0.8), V(-1.4, 4.2, -0.8)], radius: 0.14, tone: DARK, flangeEvery: 0.9, segments: 6 }), m),
      ),
  },
  {
    name: 'valve + tag (wear 0, 0.5, 1)',
    width: 5,
    build: (m) =>
      group(
        mesh(valveWheel({ seed: 9, tone: TONE, wear: 0 }), m, { x: -1.4, y: 2.2, s: 2 }),
        mesh(valveWheel({ seed: 10, tone: TONE, wear: 0.5 }), m, { x: 0, y: 2.2, s: 2 }),
        mesh(valveWheel({ seed: 11, tone: TONE, wear: 1 }), m, { x: 1.4, y: 2.2, s: 2 }),
      ),
  },
  {
    name: 'sluice gate (open 0.4)',
    width: 7,
    build: (m) => mesh(sluiceGate({ seed: 12, width: 3.4, height: 2.4, tone: TONE, open: 0.4 }), m),
  },
  {
    name: 'gears (r 0.6, 1.2, 2.0)',
    width: 9,
    build: (m) =>
      group(
        mesh(gear({ seed: 13, radius: 0.6, tone: TONE }), m, { x: -3.2, y: 0.75 }),
        mesh(gear({ seed: 14, radius: 1.2, tone: TONE }), m, { x: -1.0, y: 1.35 }),
        mesh(gear({ seed: 15, radius: 2.0, tone: TONE, spokes: 6 }), m, { x: 2.3, y: 2.15 }),
      ),
  },
  {
    name: 'ladders (plain, caged)',
    width: 4,
    build: (m) =>
      group(
        mesh(ladder({ seed: 16, height: 3.6, tone: DARK }), m, { x: -1 }),
        mesh(ladder({ seed: 17, height: 5.2, tone: DARK, cage: true, wear: 0.8 }), m, { x: 1 }),
      ),
  },
  {
    name: 'rock wall + boulders (instanced)',
    width: 9,
    build: (m) =>
      group(
        mesh(rockWall({ seed: 18, width: 8, height: 5, tone: TONE }), m, { z: -1.2 }),
        instanced(boulder({ seed: 19, radius: 0.6, tone: TONE }), m, [
          { x: -2.6, y: 0.35, ry: 0.3 },
          { x: -1.2, y: 0.25, ry: 2.1, s: 0.7 },
          { x: 1.6, y: 0.42, ry: 4.0, s: 1.25 },
          { x: 3.0, y: 0.2, ry: 1.1, s: 0.55 },
        ]),
      ),
  },
];

const CAM = { y: 3.4, z: 11, side: 3.5, lookY: 1.7, panSpeed: 9, lag: 4 };

/**
 * Dev gallery of the procedural kit (press G). A/D pans along the row, T toggles a slow
 * turntable. Names are dev-only labels; the game itself never shows text.
 */
export class GalleryScene implements GameScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 16 / 9, 0.1, 400);

  private readonly backdrop = createBackdrop(this.camera);
  private readonly items: { obj: Object3D; x: number; label: HTMLDivElement }[] = [];
  private readonly labels = document.createElement('div');
  private readonly minX: number;
  private readonly maxX: number;
  private turntable = false;
  private spin = 0;
  private prevSpin = 0;
  private time = 0;
  private prevTime = 0;
  private camX: number;
  private prevCamX: number;
  private camTarget: number;

  constructor(private readonly input: Input, startX = 0) {
    this.scene.fog = new Fog(PALETTE.fog, 1, 2); // enables USE_FOG for the Pendulum fog chunks
    this.scene.add(this.backdrop.mesh);
    // Inspection lighting: much brighter than the game, from the camera side, so
    // shape and baked AO are visible instead of silhouettes.
    this.scene.add(new HemisphereLight(PALETTE.fog, PALETTE.mid, 3.2));
    const sun = new DirectionalLight(PALETTE.fog, 4.5);
    sun.position.set(5, 9, 10);
    this.scene.add(sun);

    const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const floorMat = new MeshLambertMaterial({ color: PALETTE.dark, flatShading: true });

    let x = 0;
    Object.assign(this.labels.style, { position: 'fixed', inset: '0', pointerEvents: 'none', display: 'none' });
    document.body.appendChild(this.labels);
    for (const ex of EXHIBITS) {
      const cx = x + ex.width / 2;
      const obj = ex.build(material);
      obj.position.x += cx;
      this.scene.add(obj);
      const label = document.createElement('div');
      label.textContent = ex.name;
      Object.assign(label.style, {
        position: 'absolute',
        transform: 'translate(-50%, 0)',
        font: '12px/1.3 ui-monospace, Consolas, monospace',
        color: '#d4d9dc',
        background: 'rgba(11,13,16,0.6)',
        padding: '2px 6px',
        whiteSpace: 'nowrap',
      });
      this.labels.appendChild(label);
      this.items.push({ obj, x: cx, label });
      x += ex.width;
    }
    // A plain slab under the whole row.
    const floor = new Mesh(new BoxGeometry(x + 20, 0.2, 6), floorMat);
    floor.position.set(x / 2, -0.1, 0);
    this.scene.add(floor);
    this.minX = this.items[0]!.x;
    this.maxX = this.items[this.items.length - 1]!.x;
    this.camX = this.prevCamX = this.camTarget = Math.min(this.maxX, Math.max(this.minX, this.minX + startX));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyT' && this.labels.style.display !== 'none') this.turntable = !this.turntable;
    });
    this.placeCamera(this.camX);
  }

  setActive(active: boolean): void {
    this.labels.style.display = active ? 'block' : 'none';
  }

  update(dt: number): void {
    this.prevTime = this.time;
    this.prevCamX = this.camX;
    this.prevSpin = this.spin;
    this.time += dt;
    if (this.turntable) this.spin += dt * 0.4;
    this.camTarget = Math.min(this.maxX, Math.max(this.minX, this.camTarget + this.input.axisX() * CAM.panSpeed * dt));
    this.camX += (this.camTarget - this.camX) * (1 - Math.exp(-CAM.lag * dt));
  }

  render(alpha: number): number {
    const t = this.prevTime + (this.time - this.prevTime) * alpha;
    const spin = this.prevSpin + (this.spin - this.prevSpin) * alpha;
    this.placeCamera(this.prevCamX + (this.camX - this.prevCamX) * alpha);
    for (const it of this.items) it.obj.rotation.y = spin;
    this.backdrop.setTime(t);
    this.updateLabels();
    return t;
  }

  private placeCamera(x: number): void {
    this.camera.position.set(x + CAM.side, CAM.y, CAM.z);
    this.camera.lookAt(x, CAM.lookY, 0);
    this.camera.updateMatrixWorld();
  }

  private readonly tmp = new Vector3();
  private updateLabels(): void {
    if (this.labels.style.display === 'none') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const it of this.items) {
      this.tmp.set(it.x, -0.25, 1.5).project(this.camera);
      const visible = this.tmp.z < 1 && Math.abs(this.tmp.x) < 1.1;
      it.label.style.display = visible ? 'block' : 'none';
      it.label.style.left = `${((this.tmp.x + 1) / 2) * w}px`;
      it.label.style.top = `${((1 - this.tmp.y) / 2) * h}px`;
    }
  }
}
