import { Group, Mesh, Vector3, type MeshLambertMaterial, type Scene } from 'three';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Gate, Interactable, LevelData, Solid } from '../data/level';
import { Rng } from '../core/rng';
import { GeoBuilder, catwalk, gear, girder, ladder, mixHex, pipeRun, valveWheel } from '../kit';
import { brassTag } from '../props/storyProps';

/**
 * Visuals built from level data (the same data the controller collides against): solids,
 * ladders and interactable objects.
 */

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HALF_PI = Math.PI / 2;

export type SeedFn = () => number;

/** A square bar between two points (thickness and depth equal). */
const b2 = (b: GeoBuilder, a: Vector3, c: Vector3, t: number, hex: number): void => {
  b.bar(a, c, t, t, hex);
};

/** Everything the runner touches, merged into one builder. */
export function buildPlayfield(level: LevelData, seed: SeedFn): GeoBuilder {
  const b = new GeoBuilder();
  // Levers stand in a gap in the front railing, so no rail crosses their silhouette.
  const leverXs = level.interactables.filter((o) => o.type === 'lever');
  for (const s of level.solids) buildSolid(b, s, seed, leverXs.filter((o) => Math.abs(o.y - s.top) < 0.05 && o.x > s.x0 && o.x < s.x1).map((o) => o.x));
  for (const l of level.ladders) {
    b.addColored(ladder({ seed: seed(), height: l.y1 - l.y0, tone: PALETTE.dark, standoff: 0.3 }), { x: l.x, y: l.y0, z: -0.45 });
    // The pipe the ladder is fixed to.
    b.addColored(pipeRun({ seed: seed(), points: [V(l.x, -12, -0.95), V(l.x, l.y1 + 6, -0.95)], radius: 0.22, tone: PALETTE.dark, flangeEvery: 1.8, endFlanges: false }));
  }
  return b;
}

/** Half the width of the gap left in a front railing at a lever. */
const LEVER_GAP = 0.75;

function buildSolid(b: GeoBuilder, s: Solid, seed: SeedFn, leverXs: readonly number[] = []): void {
  const deck = PALETTE.mid;
  const rail = PALETTE.dark;
  const w = s.x1 - s.x0;
  const cx = (s.x0 + s.x1) / 2;
  if (s.look === 'hidden') return;
  if (s.look === 'wall') {
    // Deep enough to meet any back wall behind the playfield (no seam of fog at its edge).
    b.box(w, s.top - s.bottom, 4.6, PALETTE.dark, { x: cx, y: (s.top + s.bottom) / 2, z: -0.9 });
    b.addColored(girder({ seed: seed(), length: s.top - s.bottom, size: 0.5, tone: PALETTE.black }), {
      x: s.x0 < 0 ? s.x1 - 0.25 : s.x0 + 0.25,
      y: (s.top + s.bottom) / 2,
      z: 1.1,
      rz: HALF_PI,
    });
    return;
  }
  if (s.look === 'stone') {
    stone(b, s, seed());
    return;
  }
  if (s.look === 'ceiling') {
    // A heavy roof slab reaching toward the camera (it frames the top of the screen), with
    // ribs under it and a dark lip.
    const h = s.top - s.bottom;
    b.box(w, h, 5.2, PALETTE.dark, { x: cx, y: (s.top + s.bottom) / 2, z: 0.2 }, { under: 0.6 });
    for (let x = s.x0 + 1.2; x < s.x1 - 0.5; x += 2.6) {
      b.box(0.35, 0.3, 5.2, PALETTE.black, { x, y: s.bottom - 0.15, z: 0.2 });
    }
    b.box(w, 0.4, 0.3, PALETTE.black, { x: cx, y: s.bottom + 0.1, z: 2.7 });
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
  // Laid in runs between the lever gaps; the gap runs have no front rail.
  const cuts = [...leverXs].sort((a, c) => a - c).flatMap((x) => [Math.max(s.x0, x - LEVER_GAP), Math.min(s.x1, x + LEVER_GAP)]);
  const edges = [s.x0, ...cuts, s.x1];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i]!;
    const c = edges[i + 1]!;
    if (c - a < 0.05) continue;
    const gap = i % 2 === 1;
    b.addColored(catwalk({ seed: seed(), length: c - a, depth: 1.2, tone: deck, railTone: rail, rails: gap ? { front: false, back: rails.back } : rails }), { x: (a + c) / 2, y: s.top });
  }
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

/**
 * Wet masonry: a slab of big blocks with mortar seams, a pale worn edge on top. Floors
 * (thick, or sunk to their bottom) run deep into the tunnel; short blocks standing on the
 * floor are narrower so they read as objects.
 */
function stone(b: GeoBuilder, s: Solid, seed: number): void {
  const rng = new Rng(seed);
  const w = s.x1 - s.x0;
  const h = s.top - s.bottom;
  const cx = (s.x0 + s.x1) / 2;
  const object = h < 1.3 && s.bottom > -0.5;
  const depth = object ? 1.4 : 4.4;
  const z = object ? -0.1 : -0.3;
  const tone = object ? PALETTE.mid : mixHex(PALETTE.mid, PALETTE.dark, 0.35);
  b.box(w, h, depth, tone, { x: cx, y: (s.top + s.bottom) / 2, z }, { bottom: 0.35, over: 1.05 });
  // Worn top edge, catching a little light.
  b.box(w + 0.04, 0.06, 0.1, PALETTE.light, { x: cx, y: s.top - 0.03, z: z + depth / 2 - 0.04 });
  // Block courses on the front face: a horizontal seam every ~0.6, staggered joints.
  const face = z + depth / 2 + 0.005;
  const seam = mixHex(tone, PALETTE.black, 0.55);
  let row = 0;
  for (let y = s.top - 0.55; y > Math.max(s.bottom, -1.6); y -= 0.55, row++) {
    b.box(w, 0.035, 0.02, seam, { x: cx, y, z: face }, { bottom: 1, over: 1 });
    const course = row % 2 ? 0.55 : 0;
    for (let x = s.x0 + 0.4 + course + rng.range(0, 0.3); x < s.x1 - 0.2; x += 1.1 + rng.range(-0.2, 0.25)) {
      b.box(0.035, 0.55, 0.02, seam, { x, y: y + 0.275, z: face }, { bottom: 1, over: 1 });
    }
  }
}

/** Sluice gates across the way: a ribbed steel leaf in guides; the leaf rises when opened. */
export function buildGates(scene: Scene, material: MeshLambertMaterial, gates: readonly Gate[], b: GeoBuilder): Group[] {
  return gates.map((g) => {
    const h = g.top - g.bottom;
    const cx = (g.x0 + g.x1) / 2;
    const w = g.x1 - g.x0;
    // Guides either side of the leaf, from the floor into the roof.
    if (g.look !== 'cage') for (const dx of [-w / 2 - 0.12, w / 2 + 0.12]) b.box(0.14, h + g.rise + 0.4, 0.3, PALETTE.dark, { x: cx + dx, y: g.bottom + (h + g.rise) / 2, z: -0.95 });
    const leaf = new GeoBuilder();
    if (g.look === 'cage') {
      // A barred gate: rails top, middle and bottom across the walkway's depth, bars across
      // it, and a grille on its faces so it reads from the side camera, not just its edge.
      for (const y of [0.05, h * 0.5, h - 0.05]) leaf.box(w + 0.04, 0.07, 1.3, PALETTE.mid, { y });
      for (let z = -0.6; z <= 0.61; z += 0.15) leaf.box(0.04, h, 0.03, PALETTE.dark, { y: h / 2, z });
      for (const z of [-0.64, 0.64]) {
        for (let x = -w / 2 + 0.03; x <= w / 2 - 0.02; x += 0.1) leaf.box(0.03, h, 0.03, PALETTE.dark, { x, y: h / 2, z });
        for (const y of [h * 0.25, h * 0.75]) leaf.box(w, 0.04, 0.03, PALETTE.mid, { y, z });
      }
    } else {
      leaf.box(w, h, 2.4, PALETTE.mid, { y: h / 2, z: -0.1 }, { bottom: 0.5 });
      for (let y = 0.35; y < h; y += 0.6) leaf.box(w + 0.08, 0.1, 2.44, PALETTE.dark, { y, z: -0.1 });
      leaf.box(w + 0.1, 0.12, 2.5, PALETTE.light, { y: 0.06, z: -0.1 });
    }
    const group = new Group();
    group.position.set(cx, g.bottom, 0);
    group.add(new Mesh(leaf.build(), material));
    scene.add(group);
    return group;
  });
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
      // A shape you can read across a room, like a valve's wheel: a heavy pedestal, a pale
      // notched quadrant (the arc the lever travels) standing up behind it, a pivot boss,
      // and a long arm with a pale T-grip that catches the lantern. Pivot and grip keep the
      // tuned heights, so the pull animation still meets the grip.
      const py = y + I.lever.pivotY;
      base.box(0.44, I.lever.pivotY, 0.42, PALETTE.dark, { x, y: y + I.lever.pivotY / 2, z: -0.3 }, { bottom: 0.5 });
      base.box(0.56, 0.08, 0.52, PALETTE.mid, { x, y: y + 0.04, z: -0.3 });
      base.box(0.5, 0.06, 0.46, PALETTE.mid, { x, y: py - 0.03, z: -0.3 });
      const R = I.lever.gripHeight + 0.14;
      const span = 1.25; // radians either side of upright
      const segs = 9;
      for (let k = 0; k < segs; k++) {
        const a0 = -span + (2 * span * k) / segs;
        const a1 = -span + (2 * span * (k + 1)) / segs;
        const p0 = V(x - Math.sin(a0) * R, py + Math.cos(a0) * R, -0.56);
        const p1 = V(x - Math.sin(a1) * R, py + Math.cos(a1) * R, -0.56);
        b2(base, p0, p1, 0.07, PALETTE.pale);
        // Notches: the ratchet teeth the pawl clicks over.
        const am = (a0 + a1) / 2;
        b2(base, V(x - Math.sin(am) * R, py + Math.cos(am) * R, -0.55), V(x - Math.sin(am) * (R - 0.12), py + Math.cos(am) * (R - 0.12), -0.55), 0.035, PALETTE.light);
      }
      // Spokes from the pivot to the arc: a fan plate.
      for (const a of [-span, -span / 2, 0, span / 2, span]) b2(base, V(x, py, -0.56), V(x - Math.sin(a) * R, py + Math.cos(a) * R, -0.56), 0.04, PALETTE.mid);
      base.cylinder(0.11, 0.11, 0.5, 12, PALETTE.light, { x, y: py, z: -0.32, rx: HALF_PI });
      const h = new GeoBuilder();
      h.box(0.085, I.lever.gripHeight, 0.085, PALETTE.light, { y: I.lever.gripHeight / 2 });
      h.box(0.1, 0.1, 0.36, PALETTE.pale, { y: I.lever.gripHeight });
      h.box(0.14, 0.05, 0.14, PALETTE.dark, { y: 0.12 });
      part(h, x, py, -0.3);
    } else if (o.type === 'valve') {
      // Supply pipe up from the deck into a wall pipe; the wheel faces the camera.
      const cy = y + I.valve.centerY;
      base.addColored(pipeRun({ seed: seed(), points: [V(x, y - 0.3, -0.55), V(x, cy, -0.55), V(x, cy, -1.6)], radius: 0.12, tone: PALETTE.dark, flangeEvery: 0.6, segments: 8 }));
      const w = new GeoBuilder();
      w.addColored(valveWheel({ seed: seed(), radius: I.valve.radius, tone: PALETTE.light, tag: false, spokes: 4 }));
      part(w, x, cy, -0.12);
      // The brass tag hangs from the supply pipe under the wheel (it doesn't spin with it).
      if (o.wear !== undefined) brassTag(base, x + 0.02, cy - I.valve.radius - 0.2, -0.38, o.wear, seed());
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
