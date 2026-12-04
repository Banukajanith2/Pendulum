import {
  BufferAttribute,
  BufferGeometry,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshLambertMaterial,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { PALETTE } from '../config/palette';
import { TUNING } from '../config/tuning';
import type { Rect } from '../data/level';
import type { CraneDef, LiftDef, PistonDef, PressDef, VentDef } from '../data/machine';
import { GeoBuilder, catwalk, gear, girder } from '../kit';
import { craneTop, liftPose, pistonTop, pressPose, ventJet } from '../machines/bodies';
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

interface PistonRig {
  kind: 'piston';
  state: MachineState;
  def: PistonDef;
  head: Group;
  ram: Mesh;
  ramBase: number;
  flywheel: Mesh | null;
}

interface VentRig {
  kind: 'vent';
  state: MachineState;
  def: VentDef;
  /** First puff instance of this vent. */
  first: number;
}

interface CraneRig {
  kind: 'crane';
  state: MachineState;
  def: CraneDef;
  load: Group;
  cable: Mesh;
  hookTop: number;
}

type Rig = PressRig | LiftRig | PistonRig | VentRig | CraneRig;

/** Steam puffs per vent jet. */
const PUFFS = 26;
/** Below this the vent only wisps (matches TUNING.machines.minJet). */
const TUNING_JET = TUNING.machines.minJet;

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
  private readonly steam: InstancedMesh;
  /** Scene time (for the steam's churn; the jet's reach is the machine's phase). */
  private t = 0;
  private readonly linkBuf: Link[] = [];
  private readonly debugLines: LineSegments;
  private readonly debugPos = new Float32Array(600 * 3);
  private debug = false;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'ZYX');
  private readonly p = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly sc = new Vector3(1, 1, 1);

  constructor(scene: Scene, material: MeshLambertMaterial, private readonly system: MachineSystem, seed: SeedFn) {
    const statics = new GeoBuilder();
    let puffs = 0;
    for (const state of system.states) {
      const def = state.def;
      if (def.kind === 'press') this.rigs.push(this.buildPress(scene, material, statics, state, def, seed));
      else if (def.kind === 'lift') this.rigs.push(this.buildLift(scene, material, statics, state, def, seed));
      else if (def.kind === 'piston') this.rigs.push(this.buildPiston(scene, material, statics, state, def, seed));
      else if (def.kind === 'crane') this.rigs.push(this.buildCrane(scene, material, statics, state, def, seed));
      else {
        this.buildVentNozzle(statics, def);
        this.rigs.push({ kind: 'vent', state, def, first: puffs });
        puffs += PUFFS;
      }
    }
    // Steam: pale, soft, lit by the scene and fogged like everything else.
    this.steam = new InstancedMesh(
      new IcosahedronGeometry(1, 2),
      new MeshLambertMaterial({ color: PALETTE.pale, emissive: PALETTE.light, emissiveIntensity: 0.35, transparent: true, opacity: 0.22, depthWrite: false }),
      Math.max(1, puffs),
    );
    this.steam.frustumCulled = false;
    this.steam.count = puffs;
    this.steam.renderOrder = 2;
    scene.add(this.steam);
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
  render(alpha: number, t = 0): void {
    this.t = t;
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
      } else if (r.kind === 'piston') {
        const top = pistonTop(r.def, phase);
        r.head.position.y = top;
        r.ram.scale.y = Math.max(0.01, top - 0.32 - r.ramBase);
        if (r.flywheel) r.flywheel.rotation.z = (-u * Math.abs(r.def.xb - r.def.xa)) / (r.def.flywheel ?? 1);
      } else if (r.kind === 'vent') {
        this.placeSteam(r, ventJet(r.def, phase));
      } else if (r.kind === 'crane') {
        const top = craneTop(r.def, phase);
        r.load.position.y = top;
        r.cable.position.y = top + 0.55;
        r.cable.scale.y = Math.max(0.01, r.hookTop - (top + 0.55));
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
    this.steam.instanceMatrix.needsUpdate = true;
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
    if (def.cage) {
      // A service cage: corner posts, a barred back and ends, a roof frame with a hoist eye.
      const H = 2.3;
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-0.58, 0.58]) d.box(0.07, H, 0.07, PALETTE.dark, { x, y: H / 2, z });
      for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.22) d.box(0.025, H, 0.025, PALETTE.dark, { x, y: H / 2, z: -0.58 });
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (let z = -0.4; z < 0.5; z += 0.25) d.box(0.025, H * 0.45, 0.025, PALETTE.dark, { x, y: H * 0.22, z });
      for (const y of [H * 0.45, H]) {
        d.box(w, 0.06, 0.06, PALETTE.mid, { y, z: 0.58 });
        d.box(w, 0.06, 0.06, PALETTE.mid, { y, z: -0.58 });
      }
      d.box(w, 0.08, 1.2, PALETTE.mid, { y: H + 0.04 });
    }
    const deck = new Group();
    deck.position.x = cx;
    deck.add(new Mesh(d.build(), material));
    scene.add(deck);

    // Counterweight: banded block hanging from its eye (sized to its solid if it has one).
    const c = new GeoBuilder();
    const cw = def.counter ? def.counter.halfWidth * 2 : 0.85;
    const ch = def.counter ? def.counter.height : 1.5;
    c.box(0.1, 0.2, 0.1, PALETTE.mid, { y: -0.1 });
    c.box(cw, ch, def.counter ? 1.0 : 0.55, PALETTE.dark, { y: -0.2 - ch / 2 }, { bottom: 0.5 });
    for (const y of [-0.2 - ch * 0.17, -0.2 - ch * 0.83]) c.box(cw + 0.05, 0.1, def.counter ? 1.05 : 0.6, PALETTE.mid, { y });
    if (def.counter) c.box(cw + 0.04, 0.05, 1.04, PALETTE.light, { y: -0.225 }); // a pale top edge: it's a step
    const counterweight = new Group();
    counterweight.position.set(wx - r, def.counterTop, wz);
    counterweight.add(new Mesh(c.build(), material));
    scene.add(counterweight);

    return { kind: 'lift', state, def, deck, counterweight, wheel };
  }

  // ------------------------------------------------------------------ piston

  private buildPiston(scene: Scene, material: MeshLambertMaterial, b: GeoBuilder, state: MachineState, def: PistonDef, seed: SeedFn): PistonRig {
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    const lowest = Math.min(def.from, def.to);
    // The cylinder: a banded barrel from the sump floor to just under the lowest head.
    const ramBase = lowest - 0.55;
    const barrelH = ramBase - def.baseY;
    if (barrelH > 0.05) {
      b.box(w * 0.86, barrelH, 0.9, PALETTE.dark, { x: cx, y: def.baseY + barrelH / 2 }, { bottom: 0.4 });
      for (let y = ramBase - 0.3; y > def.baseY; y -= 0.9) b.box(w * 0.9, 0.1, 0.96, PALETTE.mid, { x: cx, y });
      b.box(w * 0.92, 0.14, 1.0, PALETTE.mid, { x: cx, y: ramBase - 0.07 });
    }
    // Guides behind it, up to the head's highest reach.
    const highest = Math.max(def.from, def.to);
    for (const x of [def.x0 + 0.12, def.x1 - 0.12]) {
      b.box(0.1, highest + 0.4 - def.baseY, 0.1, PALETTE.black, { x, y: (highest + 0.4 + def.baseY) / 2, z: -0.62 });
    }
    // The ram: a polished column between the barrel and the head.
    const ramGeo = new GeoBuilder({ ao: { bottom: 1 } }).box(w * 0.62, 1, 0.66, PALETTE.light, { y: 0.5 }).build();
    const ram = new Mesh(ramGeo, material);
    ram.position.set(cx, ramBase, 0);
    scene.add(ram);
    // The head: a heavy cap plate with a pale strike edge and ribs.
    const h = new GeoBuilder();
    h.box(w, 0.32, 1.1, PALETTE.dark, { y: -0.16 }, { bottom: 0.6 });
    h.box(w + 0.04, 0.06, 1.14, PALETTE.light, { y: -0.03 });
    for (let i = 0; i < 3; i++) h.box(0.06, 0.24, 0.06, PALETTE.mid, { x: -w / 2 + 0.2 + (i * (w - 0.4)) / 2, y: -0.18, z: 0.56 });
    const head = new Group();
    head.position.x = cx;
    head.add(new Mesh(h.build(), material));
    scene.add(head);
    // The flywheel that drives it: turns with the runner's progress (the steps cue).
    let flywheel: Mesh | null = null;
    if (def.flywheel) {
      const r = def.flywheel;
      flywheel = new Mesh(gear({ seed: seed(), radius: r, teeth: 18, toothDepth: 0.05, thickness: 0.1, spokes: 5, tone: PALETTE.mid }), material);
      flywheel.position.set(cx, ramBase - r * 0.2, -1.1);
      scene.add(flywheel);
      b.box(0.14, ramBase - def.baseY, 0.14, PALETTE.dark, { x: cx, y: (ramBase + def.baseY) / 2 - r * 0.1, z: -1.2 });
    }
    return { kind: 'piston', state, def, head, ram, ramBase, flywheel };
  }

  // ------------------------------------------------------------------ steam vent

  private buildVentNozzle(b: GeoBuilder, def: VentDef): void {
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    const d = def.dir;
    // A grate flush with the surface, a collar and the pipe it hangs off.
    b.box(w + 0.16, 0.08, 1.0, PALETTE.black, { x: cx, y: def.y - d * 0.04 });
    for (let x = def.x0 + 0.08; x < def.x1; x += 0.14) b.box(0.04, 0.09, 0.9, PALETTE.mid, { x, y: def.y - d * 0.03 });
    b.box(w * 0.7, 0.5, 0.7, PALETTE.dark, { x: cx, y: def.y - d * 0.33 });
    b.box(0.22, 0.22, 2.2, PALETTE.dark, { x: cx, y: def.y - d * 0.45, z: -1.4 });
  }

  /** Steam puffs along the jet: they churn with time, the jet's reach is position-driven. */
  private placeSteam(r: VentRig, jet: number): void {
    const def = r.def;
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    for (let i = 0; i < PUFFS; i++) {
      const k = (i + 0.5) / PUFFS;
      // Each puff rises along the jet and loops (scene time); its size fades at the tip.
      // Each puff has its own speed and offset (golden-ratio spread): no regular beading.
      const f = (k * 0.618 * PUFFS + this.t * (0.75 + 0.5 * ((i * 0.381) % 1))) % 1;
      const along = f * jet;
      const visible = jet > TUNING_JET ? 1 : 0;
      // A tight jet at the nozzle that billows wider and thins out toward its tip.
      const size = visible * (0.16 + 0.6 * w * f) * Math.sqrt(Math.sin(Math.PI * Math.min(1, f * 1.08))) * Math.min(1, jet / 0.6);
      const sway = (Math.sin(this.t * 2.1 + i * 1.7) * 0.1 + (((i * 0.731) % 1) - 0.5) * 0.25) * f;
      this.p.set(cx + sway, def.y + def.dir * along, (i % 2 ? -0.12 : 0.12) * f);
      this.e.set(i, this.t * 0.4 + i, 0);
      this.q.setFromEuler(this.e);
      const sc = Math.max(0.001, size);
      this.steam.setMatrixAt(r.first + i, this.m.compose(this.p, this.q, this.sc.set(sc, sc * 1.15, sc)));
    }
  }

  // ------------------------------------------------------------------ crane

  private buildCrane(scene: Scene, material: MeshLambertMaterial, b: GeoBuilder, state: MachineState, def: CraneDef, seed: SeedFn): CraneRig {
    const w = def.x1 - def.x0;
    const cx = (def.x0 + def.x1) / 2;
    const { x: mx, y: jy, z: jz, mastBaseY } = def.jib;
    // Mast, jib arm out over the load, a tie back to the mast head, and the trolley.
    b.addColored(girder({ seed: seed(), length: jy + 1.4 - mastBaseY, size: 0.42, tone: PALETTE.dark }), { x: mx, y: (jy + 1.4 + mastBaseY) / 2, z: jz, rz: HALF_PI });
    const tip = cx + Math.sign(cx - mx) * 1.2;
    b.addColored(girder({ seed: seed(), length: Math.abs(tip - mx) + 0.6, size: 0.34, tone: PALETTE.mid }), { x: (tip + mx) / 2, y: jy, z: jz });
    b.bar(V(mx, jy + 1.4, jz), V(tip, jy + 0.15, jz), 0.05, 0.05, PALETTE.dark);
    b.box(0.7, 0.36, 0.7, PALETTE.dark, { x: cx, y: jy - 0.32, z: jz });
    b.cylinder(0.22, 0.22, 0.12, 12, PALETTE.mid, { x: cx, y: jy - 0.55, z: jz + 0.2, rx: HALF_PI });
    const hookTop = jy - 0.6;
    // The cable down to the hook block: scaled each frame.
    const cableGeo = new GeoBuilder({ ao: { bottom: 1 } }).box(0.05, 1, 0.05, PALETTE.black, { y: 0.5 }).build();
    const cable = new Mesh(cableGeo, material);
    cable.position.set(cx, 0, jz * 0.5);
    scene.add(cable);
    // The load: a slung bundle of plates with a spreader bar, hook block and slings.
    const l = new GeoBuilder();
    l.box(w, def.thickness, 1.2, PALETTE.mid, { y: -def.thickness / 2 }, { bottom: 0.55 });
    l.box(w + 0.04, 0.06, 1.24, PALETTE.light, { y: -0.03 });
    for (let i = 0; i < 3; i++) l.box(w * 0.98, 0.04, 1.22, PALETTE.dark, { y: -def.thickness * (0.3 + i * 0.22) });
    l.box(0.3, 0.3, 0.3, PALETTE.dark, { y: 0.55 + 0.15, z: jz * 0.5 });
    for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) l.bar(V(x, 0, -0.45), V(0, 0.55, jz * 0.5), 0.03, 0.03, PALETTE.black);
    const load = new Group();
    load.position.x = cx;
    load.add(new Mesh(l.build(), material));
    scene.add(load);
    return { kind: 'crane', state, def, load, cable, hookTop };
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
      const d = s.def;
      const y = d.kind === 'press' || d.kind === 'crane' ? d.floorY : d.kind === 'lift' ? d.low : d.kind === 'piston' ? Math.min(d.from, d.to) : d.y;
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
