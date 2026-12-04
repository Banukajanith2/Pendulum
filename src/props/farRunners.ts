import { Group, Mesh, type MeshLambertMaterial, type Scene } from 'three';
import { PALETTE } from '../config/palette';
import type { FarRunner } from '../data/story';
import { GeoBuilder, figureStandIn, valveWheel } from '../kit';
import { createHalo } from '../render/glow';

interface Actor {
  def: FarRunner;
  figure: Group;
  /** Path length and when it started walking (−1 = not yet). */
  length: number;
  start: number;
}

/**
 * Distant runners on far layers: each starts walking its path once the player passes its
 * trigger, and stops at the spillway wheel at the end, where it stays with its lamp.
 */
export class FarRunners {
  private readonly actors: Actor[] = [];

  constructor(scene: Scene, material: MeshLambertMaterial, defs: readonly FarRunner[]) {
    const props = new GeoBuilder({ ao: { bottom: 0.8 } });
    for (const def of defs) {
      const fb = new GeoBuilder({ ao: { bottom: 0.9 } });
      figureStandIn(fb, PALETTE.dark, 0, 0, 0);
      const figure = new Group();
      figure.add(new Mesh(fb.build(), material));
      const halo = createHalo(PALETTE.amber, 0.5, 0.9);
      halo.position.set(0.26, 0.55, 0.15);
      figure.add(halo);
      const [x0, y0, z0] = def.points[0]!;
      figure.position.set(x0, y0, z0);
      figure.visible = false;
      scene.add(figure);
      // The spillway wheel at the end of the path, on a stand.
      const [ex, ey, ez] = def.points[def.points.length - 1]!;
      props.addColored(valveWheel({ seed: 900 + this.actors.length, radius: 0.45, tone: PALETTE.mid, tag: false, spokes: 5 }), { x: ex + 0.55, y: ey + 0.9, z: ez });
      props.box(0.12, 0.9, 0.12, PALETTE.dark, { x: ex + 0.55, y: ey + 0.45, z: ez - 0.3 });
      let length = 0;
      for (let i = 1; i < def.points.length; i++) {
        const a = def.points[i - 1]!;
        const b = def.points[i]!;
        length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      }
      this.actors.push({ def, figure, length, start: -1 });
    }
    if (!props.isEmpty) scene.add(new Mesh(props.build(), material));
  }

  /** Dev (F3): start every runner now. */
  forceStart(t: number): void {
    for (const a of this.actors) a.start = t;
  }

  update(t: number, furthestX: number): void {
    for (const a of this.actors) {
      if (a.start < 0 && furthestX > a.def.trigger) a.start = t;
      if (a.start < 0) continue;
      a.figure.visible = true;
      let d = Math.min(a.length, (t - a.start) * a.def.speed);
      const walking = d < a.length;
      const pts = a.def.points;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1]!;
        const q = pts[i]!;
        const seg = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (d <= seg || i === pts.length - 1) {
          const k = seg > 0 ? Math.min(1, d / seg) : 1;
          a.figure.position.set(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k);
          a.figure.scale.x = q[0] >= p[0] ? 1 : -1;
          break;
        }
        d -= seg;
      }
      if (walking) a.figure.position.y += Math.abs(Math.sin(t * 5.2)) * 0.04;
    }
  }
}
