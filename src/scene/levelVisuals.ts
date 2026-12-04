import { Group, Mesh, Vector3, type MeshLambertMaterial, type Scene } from 'three';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Interactable, LevelData, Solid } from '../data/level';
import { GeoBuilder, catwalk, gear, girder, ladder, pipeRun, valveWheel } from '../kit';

/**
 * Visuals built from level data (the same data the controller collides against): solids,
 * ladders and interactable objects.
 */

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

export type SeedFn = () => number;

/** Everything the runner touches, merged into one builder. */
export function buildPlayfield(level: LevelData, seed: SeedFn): GeoBuilder {
  const b = new GeoBuilder();
  for (const s of level.solids) buildSolid(b, s, seed);
  for (const l of level.ladders) {
    b.addColored(ladder({ seed: seed(), height: l.y1 - l.y0, tone: PALETTE.dark, standoff: 0.3 }), { x: l.x, y: l.y0, z: -0.45 });
    // The pipe the ladder is fixed to.
    b.addColored(pipeRun({ seed: seed(), points: [V(l.x, -12, -0.95), V(l.x, l.y1 + 6, -0.95)], radius: 0.22, tone: PALETTE.dark, flangeEvery: 1.8, endFlanges: false }));
  }
  return b;
}

function buildSolid(b: GeoBuilder, s: Solid, seed: SeedFn): void {
  const deck = PALETTE.mid;
  const rail = PALETTE.dark;
  const w = s.x1 - s.x0;
  const cx = (s.x0 + s.x1) / 2;
  if (s.look === 'wall') {
    b.box(w, s.top - s.bottom, 3, PALETTE.dark, { x: cx, y: (s.top + s.bottom) / 2, z: -0.4 });
    b.addColored(girder({ seed: seed(), length: s.top - s.bottom, size: 0.5, tone: PALETTE.black }), {
      x: s.x0 < 0 ? s.x1 - 0.25 : s.x0 + 0.25,
      y: (s.top + s.bottom) / 2,
      z: 1.1,
      rz: HALF_PI,
    });
    return;
  }
  if (s.look === 'block') {
    // A riveted machine housing to step up onto, with a catwalk deck on top.
    const h = s.top - (s.bottom - 6);
    b.box(w, h, 1.3, PALETTE.mid, { x: cx, y: s.top - h / 2, z: -0.05 }, { bottom: 0.4 });
    for (const x of [s.x0 + 0.15, s.x1 - 0.15]) {
      b.addColored(girder({ seed: seed(), length: h, size: 0.3, tone: rail }), { x, y: s.top - h / 2, z: 0.62, rz: HALF_PI });
    }
    b.box(w + 0.1, 0.08, 1.3, deck, { x: cx, y: s.top - 0.04 });
    return;
  }
  const rails = { front: true, back: !s.oneWay };
  b.addColored(catwalk({ seed: seed(), length: w, depth: 1.2, tone: deck, railTone: rail, rails }), { x: cx, y: s.top });
  if (s.look === 'gantry') {
    // Hung from the dark above by rod pairs, so the space under it stays clear.
    const hangers = Math.max(2, Math.round(w / 3.5) + 1);
    for (let i = 0; i < hangers; i++) {
      const x = s.x0 + 0.3 + (i * (w - 0.6)) / (hangers - 1);
      for (const z of [-0.62, 0.62]) b.bar(V(x, s.bottom, z), V(x, s.top + 12, z), 0.05, 0.05, rail);
      b.box(0.12, 0.12, 1.4, rail, { x, y: s.bottom - 0.02 });
    }
    return;
  }
  // Catwalk: support columns dropping into the mist.
  const supports = Math.max(2, Math.round(w / 4.5) + 1);
  for (let i = 0; i < supports; i++) {
    const x = s.x0 + 0.3 + (i * (w - 0.6)) / (supports - 1);
    b.addColored(girder({ seed: seed(), length: 16, size: 0.3, tone: rail, rivets: false }), {
      x,
      y: s.top - 8.3,
      z: -0.35,
      rz: HALF_PI,
    });
  }
}

/** An interactable's moving part: a group pivoting in world space, turned by `scale` × value. */
export interface ObjectPart {
  group: Group;
  scale: number;
}

/**
 * Static base + moving parts for each interactable, from its type's tuning. Moving parts
 * are mirrored for side −1 so their geometry (built for a runner on the left) faces
 * whoever uses it.
 */
export function buildInteractables(scene: Scene, material: MeshLambertMaterial, items: readonly Interactable[], seed: SeedFn): ObjectPart[][] {
  const I = TUNING.interact;
  return items.map((o) => {
    const base = new GeoBuilder();
    const parts: ObjectPart[] = [];
    const part = (b: GeoBuilder, px: number, py: number, pz: number, scale = 1): void => {
      const g = new Group();
      g.position.set(px, py, pz);
      g.scale.x = o.side;
      g.add(new Mesh(b.build(), material));
      scene.add(g);
      parts.push({ group: g, scale });
    };
    const { x, y } = o;

    if (o.type === 'lever') {
      base.box(0.3, I.lever.pivotY, 0.3, PALETTE.dark, { x, y: y + I.lever.pivotY / 2, z: -0.3 });
      base.box(0.4, 0.06, 0.4, PALETTE.mid, { x, y: y + 0.03, z: -0.3 });
      const h = new GeoBuilder();
      h.box(0.06, I.lever.gripHeight, 0.06, PALETTE.light, { y: I.lever.gripHeight / 2 });
      h.box(0.07, 0.07, 0.24, PALETTE.light, { y: I.lever.gripHeight });
      part(h, x, y + I.lever.pivotY, -0.3);
    } else if (o.type === 'valve') {
      // Supply pipe up from the deck into a wall pipe; the wheel faces the camera.
      const cy = y + I.valve.centerY;
      base.addColored(pipeRun({ seed: seed(), points: [V(x, y - 0.3, -0.55), V(x, cy, -0.55), V(x, cy, -1.6)], radius: 0.12, tone: PALETTE.dark, flangeEvery: 0.6, segments: 8 }));
      const w = new GeoBuilder();
      w.addColored(valveWheel({ seed: seed(), radius: I.valve.radius, tone: PALETTE.light, tag: false, spokes: 4 }));
      part(w, x, cy, -0.12);
    } else {
      // Gearbox with a crank on its face, driving a gear mounted behind it.
      const ay = y + I.crank.axleY;
      base.box(0.32, ay - y + 0.18, 0.34, PALETTE.dark, { x, y: (ay + 0.18 + y) / 2, z: -0.3 });
      base.box(0.4, 0.05, 0.42, PALETTE.mid, { x, y: ay + 0.2, z: -0.3 });
      base.cylinder(0.06, 0.06, 0.5, 8, PALETTE.mid, { x, y: ay, z: -0.3, rx: HALF_PI });
      const arm = new GeoBuilder();
      arm.box(I.crank.armLength + 0.05, 0.045, 0.04, PALETTE.light, { x: -I.crank.armLength / 2 });
      arm.cylinder(0.025, 0.025, 0.14, 6, PALETTE.light, { x: -I.crank.armLength, z: 0.07, rx: HALF_PI });
      part(arm, x, ay, -0.08);
      const gearX = x + o.side * 0.05;
      const gy = ay + 0.62;
      base.box(0.12, gy - ay, 0.12, PALETTE.dark, { x: gearX, y: (ay + gy) / 2, z: -0.65 });
      const gr = new GeoBuilder();
      gr.addColored(gear({ seed: seed(), radius: 0.45, tone: PALETTE.mid, thickness: 0.08, spokes: 5 }));
      part(gr, gearX, gy, -0.6, -I.crank.gearRatio);
    }
    scene.add(new Mesh(base.build(), material));
    return parts;
  });
}
