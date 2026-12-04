import {
  BufferAttribute,
  BufferGeometry,
  Euler,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type MeshLambertMaterial,
  type Scene,
} from 'three';
import { PALETTE } from '../config/palette';
import type { Rect } from '../data/level';
import type { LiftDef, PressDef } from '../data/machine';
import { GeoBuilder, catwalk, gear, girder } from '../kit';
import { liftPose, pressPose } from '../machines/bodies';
import { hoistPath, linksAlong, loopPath, type Link, type P2 } from '../machines/chain';
import type { MachineState, MachineSystem } from '../machines/system';
import type { SeedFn } from './levelVisuals';

/**
 * Visuals for position-driven machines, built from the same definitions the collision
 * uses, and posed every frame from the interpolated phase. The chains are the diegetic
 * cue: the press's drive chain moves one unit per unit the runner walks in its range,
 * and the lift's hoist chain runs over its wheel as the deck rises.
 */

const HALF_PI = Math.PI / 2;
const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const LINK_SPACING = 0.15;
const MAX_LINKS = 700;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

interface Sprocket {
  mesh: Mesh;
  radius: number;
}

interface PressRig {
  kind: 'press';
  state: MachineState;
  def: PressDef;
  head: Group;
  rods: Mesh[];
  rodTop: number;
  loops: { path: P2[]; z: number }[];
  sprockets: Sprocket[];
}

interface LiftRig {
  kind: 'lift';
  state: MachineState;
  def: LiftDef;
  deck: Group;
  counterweight: Group;
  wheel: Mesh;
}

type Rig = PressRig | LiftRig;

/** One chain link: an open rectangular ring, long axis along y. */
function linkGeometry(): BufferGeometry {
  const b = new GeoBuilder({ ao: { bottom: 0.8 } });
  const L = 0.19;
  const W = 0.085;
  const t = 0.024;
  b.box(t, L, t, PALETTE.light, { x: -W / 2 + t / 2 });
  b.box(t, L, t, PALETTE.light, { x: W / 2 - t / 2 });
  b.box(W, t, t, PALETTE.light, { y: L / 2 - t / 2 });
  b.box(W, t, t, PALETTE.light, { y: -L / 2 + t / 2 });
  return b.build();
}

export class MachineRig {
  private readonly rigs: Rig[] = [];
  private readonly links: InstancedMesh;
  private readonly linkBuf: Link[] = [];
  private readonly debugLines: LineSegments;
  private readonly debugPos = new Float32Array(600 * 3);
  private debug = false;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'ZYX');
  private readonly p = new Vector3();
  private readonly one = new Vector3(1, 1, 1);

  constructor(scene: Scene, material: MeshLambertMaterial, private readonly system: MachineSystem, seed: SeedFn) {
    const statics = new GeoBuilder();
    for (const state of system.states) {
      const def = state.def;
      this.rigs.push(def.kind === 'press' ? this.buildPress(scene, material, statics, state, def, seed) : this.buildLift(scene, material, statics, state, def, seed));
    }
    if (!statics.isEmpty) {
      const mesh = new Mesh(statics.build(), material);
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    this.links = new InstancedMesh(linkGeometry(), material, MAX_LINKS);
    this.links.frustumCulled = false; // instances span the room; the base sphere doesn't
    this.links.count = 0;
    scene.add(this.links);

    const g = new BufferGeometry();
    // BufferAttribute keeps this array (Float32BufferAttribute would copy it).
    g.setAttribute('position', new BufferAttribute(this.debugPos, 3));
    this.debugLines = new LineSegments(g, new LineBasicMaterial({ color: PALETTE.fog, depthTest: false, transparent: true, fog: false }));
    this.debugLines.frustumCulled = false;
    this.debugLines.renderOrder = 10;
    this.debugLines.visible = false;
    scene.add(this.debugLines);
  }

  setDebug(on: boolean): void {
    this.debug = on;
    this.debugLines.visible = on;
  }

  /** Poses everything from the phase interpolated between the last two fixed steps. */
  render(alpha: number): void {
    let n = 0;
    for (const r of this.rigs) {
      const s = r.state;
      const phase = lerp(s.prevPhase, s.phase, alpha);
      const u = lerp(s.prevU, s.u, alpha);
      if (r.kind === 'press') {
        const { headBottom } = pressPose(r.def, phase);
        r.head.position.y = headBottom;
        const headTop = headBottom + r.def.headHeight;
        for (const rod of r.rods) rod.scale.y = Math.max(0.01, r.rodTop - headTop);
        // The drive chain walks with the runner: one unit of chain per unit of x.
        const offset = u * Math.abs(r.def.xb - r.def.xa);
        for (const sp of r.sprockets) sp.mesh.rotation.z = -offset / sp.radius;
        for (const loop of r.loops) n = this.placeLinks(loop.path, true, offset, loop.z, n);
      } else {
        const pose = liftPose(r.def, phase);
        r.deck.position.y = pose.deckTop;
        r.counterweight.position.y = pose.counterTop;
        const rise = pose.deckTop - r.def.low;
        r.wheel.rotation.z = rise / r.def.wheel.radius;
        n = this.placeLinks(hoistPath(pose.deckTop + 0.3, r.def.wheel, pose.counterTop), false, 0, r.def.wheel.z, n);
      }
    }
    this.links.count = n;
    this.links.instanceMatrix.needsUpdate = true;
    if (this.debug) this.updateDebug();
  }

  /** F3 readout: each machine's range, progress and phase. */
  debugText(): string {
    const rows = this.system.states.map((s) => {
      const bar = '#'.repeat(Math.round(s.phase * 10)).padEnd(10, '.');
      const range = `${s.def.xa.toFixed(1)}→${s.def.xb.toFixed(1)}`;
      return `${s.def.id.padEnd(6)} ${range.padEnd(11)} u ${s.u.toFixed(2)}  phase ${s.phase.toFixed(2)} [${bar}]`;
    });
    return ['machines', ...rows].join('\n');
  }

  // ------------------------------------------------------------------ chains

  private placeLinks(path: P2[], closed: boolean, offset: number, z: number, start: number): number {
    const count = linksAlong(path, closed, LINK_SPACING, offset, this.linkBuf);
    let n = start;
    for (let i = 0; i < count && n < MAX_LINKS; i++, n++) {
      const l = this.linkBuf[i]!;
      // Long axis along the chain; every other link turned a quarter about its own axis.
      this.e.set(0, (l.n & 1) * HALF_PI, l.angle - HALF_PI, 'ZYX');
      this.q.setFromEuler(this.e);
      this.p.set(l.x, l.y, z);
      this.links.setMatrixAt(n, this.m.compose(this.p, this.q, this.one));
    }
    return n;
  }

  // ------------------------------------------------------------------ press

  private buildPress(scene: Scene, material: MeshLambertMaterial, b: GeoBuilder, state: MachineState, def: PressDef, seed: SeedFn): PressRig {
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    const z = def.z ?? 0;
    // Rams sit behind the head's middle, so a runner riding the head passes in front of them.
    const ramZ = z - 0.3;
    // Beam the rams hang from, bolted under the gantry.
    b.box(w + 0.6, 0.6, 1.0, PALETTE.mid, { x: cx, y: def.housingY + 0.3, z }, { bottom: 0.5 });
    b.box(w + 0.7, 0.08, 1.1, PALETTE.dark, { x: cx, y: def.housingY + 0.04, z });
    // Guide columns either side of the head, behind the walking plane.
    for (const x of [def.x0 - 0.18, def.x1 + 0.18]) {
      b.addColored(girder({ seed: seed(), length: def.housingY - def.floorY, size: 0.26, tone: PALETTE.dark }), {
        x,
        y: (def.housingY + def.floorY) / 2,
        z: z - 0.5,
        rz: HALF_PI,
      });
    }
    // Ram barrels (static) and rods (stretch from the barrels to the head).
    const ramX = [def.x0 + 0.38, def.x1 - 0.38];
    const barrel = 0.5;
    for (const x of ramX) {
      b.cylinder(0.17, 0.17, barrel, 10, PALETTE.light, { x, y: def.housingY - barrel / 2, z: ramZ }, { bottom: 0.7 });
      b.cylinder(0.2, 0.2, 0.06, 10, PALETTE.mid, { x, y: def.housingY - barrel, z: ramZ });
    }
    const rodTop = def.housingY - barrel;
    const rodGeo = new GeoBuilder({ ao: { bottom: 1 } }).cylinder(0.075, 0.075, 1, 8, PALETTE.pale, { y: -0.5 }).build();
    const rods = ramX.map((x) => {
      const rod = new Mesh(rodGeo, material);
      rod.position.set(x, rodTop, ramZ);
      scene.add(rod);
      return rod;
    });

    // The head: a heavy block with ribs, a pale strike plate and lugs for the rams.
    const h = new GeoBuilder();
    const H = def.headHeight;
    h.box(w, H - 0.1, 1.1, PALETTE.dark, { y: 0.1 + (H - 0.1) / 2 }, { bottom: 0.6 });
    h.box(w + 0.06, 0.1, 1.16, PALETTE.light, { y: 0.05 }, { bottom: 0.8 });
    for (let i = 0; i <= 4; i++) h.box(0.06, H - 0.14, 0.06, PALETTE.mid, { x: -w / 2 + 0.12 + (i * (w - 0.24)) / 4, y: 0.1 + (H - 0.14) / 2, z: 0.56 });
    for (const x of ramX) h.box(0.3, 0.1, 0.3, PALETTE.mid, { x: x - cx, y: H + 0.05, z: -0.3 });
    const head = new Group();
    head.position.set(cx, 0, z);
    head.add(new Mesh(h.build(), material));
    scene.add(head);

    // Drive: sprockets on stands, a gearbox into the beam, and the loops of chain.
    const sprockets: Sprocket[] = [];
    const seen = new Set<string>();
    for (const d of def.drive) {
      for (const c of [d.a, d.b]) {
        const key = `${c[0]},${c[1]},${d.z}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const mesh = new Mesh(gear({ seed: seed(), radius: d.radius + 0.04, teeth: 9, thickness: 0.06, spokes: 0, tone: PALETTE.mid }), material);
        mesh.position.set(c[0], c[1], d.z);
        scene.add(mesh);
        sprockets.push({ mesh, radius: d.radius });
        b.cylinder(0.035, 0.035, 0.4, 6, PALETTE.dark, { x: c[0], y: c[1], z: d.z - 0.2, rx: HALF_PI });
      }
    }
    const loops = def.drive.map((d) => ({ path: loopPath({ x: d.a[0], y: d.a[1] }, { x: d.b[0], y: d.b[1] }, d.radius), z: d.z }));
    const first = def.drive[0];
    const last = def.drive[def.drive.length - 1];
    if (first) {
      // Bearing stand for the first sprocket, on the floor.
      b.box(0.16, first.a[1] - def.floorY, 0.16, PALETTE.dark, { x: first.a[0], y: (first.a[1] + def.floorY) / 2, z: first.z - 0.32 });
    }
    if (last) {
      // Gearbox at the top sprocket, with a shaft into the beam.
      const [gx, gy] = last.b;
      b.box(0.5, 0.5, 0.5, PALETTE.dark, { x: gx, y: gy, z: last.z - 0.35 });
      const toward = gx > def.x1 ? def.x1 + 0.3 : def.x0 - 0.3;
      b.bar(V(gx, gy, last.z - 0.35), V(toward, gy, last.z - 0.35), 0.09, 0.09, PALETTE.mid);
    }
    return { kind: 'press', state, def, head, rods, rodTop, loops, sprockets };
  }

  // ------------------------------------------------------------------ lift

  private buildLift(scene: Scene, material: MeshLambertMaterial, b: GeoBuilder, state: MachineState, def: LiftDef, seed: SeedFn): LiftRig {
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    const { x: wx, y: wy, z: wz, radius: r } = def.wheel;
    const top = wy + r + 0.5;

    // Guide posts at the deck's ends and a head beam carrying the wheel's axle.
    for (const x of [def.x0 - 0.14, def.x1 + 0.14]) {
      b.addColored(girder({ seed: seed(), length: top - def.floorY + 0.4, size: 0.26, tone: PALETTE.dark }), {
        x,
        y: (top + def.floorY - 0.4) / 2,
        z: -0.78,
        rz: HALF_PI,
      });
    }
    b.addColored(girder({ seed: seed(), length: def.x1 - (wx - r) + 1.2, size: 0.34, tone: PALETTE.dark }), {
      x: (def.x1 + wx - r) / 2,
      y: top,
      z: wz - 0.25,
    });
    b.box(0.22, top - wy, 0.16, PALETTE.dark, { x: wx, y: (top + wy) / 2, z: wz - 0.2 });
    b.cylinder(0.12, 0.12, 0.5, 10, PALETTE.mid, { x: wx, y: wy, z: wz - 0.05, rx: HALF_PI });
    // Rail the counterweight runs on.
    b.box(0.08, wy - def.floorY, 0.08, PALETTE.dark, { x: wx - r, y: (wy + def.floorY) / 2, z: wz - 0.42 });

    const wheel = new Mesh(gear({ seed: seed(), radius: r, teeth: 40, toothDepth: 0.05, thickness: 0.12, spokes: 6, tone: PALETTE.mid }), material);
    wheel.position.set(wx, wy, wz);
    scene.add(wheel);

    // Deck: open grating with a frame under it and a bracket to the chain at the back.
    const d = new GeoBuilder();
    d.addColored(catwalk({ seed: seed(), length: w, depth: 1.2, tone: PALETTE.mid, railTone: PALETTE.dark, rails: { front: false, back: false } }), {});
    // Pale front edge: even flush with the floor, the deck reads as its own platform.
    for (const z of [-0.55, 0.55]) d.box(w, def.thickness - 0.05, 0.08, z > 0 ? PALETTE.light : PALETTE.dark, { y: -0.05 - (def.thickness - 0.05) / 2, z });
    for (let i = 0; i <= 4; i++) d.box(0.08, def.thickness - 0.05, 1.1, PALETTE.dark, { x: -w / 2 + 0.1 + (i * (w - 0.2)) / 4, y: -0.05 - (def.thickness - 0.05) / 2 });
    const ax = wx + r - cx;
    d.box(0.1, 0.42, 0.1, PALETTE.dark, { x: ax, y: 0.16, z: -0.62 });
    d.box(0.1, 0.1, wz + 0.68, PALETTE.dark, { x: ax, y: 0.32, z: (wz - 0.62) / 2 });
    const deck = new Group();
    deck.position.x = cx;
    deck.add(new Mesh(d.build(), material));
    scene.add(deck);

    // Counterweight: banded block hanging from its eye.
    const c = new GeoBuilder();
    c.box(0.1, 0.2, 0.1, PALETTE.mid, { y: -0.1 });
    c.box(0.85, 1.5, 0.55, PALETTE.dark, { y: -0.2 - 0.75 }, { bottom: 0.5 });
    for (const y of [-0.45, -1.45]) c.box(0.9, 0.1, 0.6, PALETTE.mid, { y });
    const counterweight = new Group();
    counterweight.position.set(wx - r, def.counterTop, wz);
    counterweight.add(new Mesh(c.build(), material));
    scene.add(counterweight);

    return { kind: 'lift', state, def, deck, counterweight, wheel };
  }

  // ------------------------------------------------------------------ debug

  /** F3 gizmos: scrub ranges, moving solids and (crossed) hazard zones. */
  private updateDebug(): void {
    const pos = this.debugPos;
    let i = 0;
    const seg = (x0: number, y0: number, x1: number, y1: number): void => {
      if (i + 6 > pos.length) return;
      pos[i++] = x0;
      pos[i++] = y0;
      pos[i++] = 0.7;
      pos[i++] = x1;
      pos[i++] = y1;
      pos[i++] = 0.7;
    };
    const rect = (r: Rect, cross: boolean): void => {
      seg(r.x0, r.bottom, r.x1, r.bottom);
      seg(r.x1, r.bottom, r.x1, r.top);
      seg(r.x1, r.top, r.x0, r.top);
      seg(r.x0, r.top, r.x0, r.bottom);
      if (cross) {
        seg(r.x0, r.bottom, r.x1, r.top);
        seg(r.x0, r.top, r.x1, r.bottom);
      }
    };
    for (const s of this.system.states) {
      const y = s.def.kind === 'press' ? s.def.floorY : s.def.low;
      seg(s.def.xa, y + 0.02, s.def.xb, y + 0.02);
      seg(s.def.xa, y, s.def.xa, y + 0.5);
      seg(s.def.xb, y, s.def.xb, y + 0.5);
      // The runner's progress marker along the range.
      const xu = s.def.xa + s.u * (s.def.xb - s.def.xa);
      seg(xu, y, xu, y + 0.25);
    }
    for (const m of this.system.movers) rect(m, false);
    for (const h of this.system.hazards) rect(h, true);
    pos.fill(0, i);
    const g = this.debugLines.geometry;
    g.attributes.position!.needsUpdate = true;
    g.setDrawRange(0, i / 3);
  }
}
