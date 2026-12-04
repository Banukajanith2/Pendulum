import { DoubleSide, Group, Mesh, MeshLambertMaterial, PlaneGeometry, type BufferGeometry, type Scene } from 'three';
import { PALETTE } from '../config/palette';
import { GeoBuilder, chain, mixHex } from '../kit';

/**
 * Props shared by the zones: the service lift cage the runner arrives in and leaves by
 * (and its shaft), riveted plate walls, and the spillway sluice in a back wall that lifts (and lets the
 * water go) when its spillway is released.
 */

/**
 * A service lift cage (its own geometry, centred on x = 0, floor at y = 0), moved by the
 * scene as the lift rides: deck, corner posts, a barred back and roof, the hoist chain
 * running far up out of sight. The front stays open so the runner reads inside; the
 * landing's door, if any, is the level's `cage` gate.
 */
export function cageGeometry(width: number): BufferGeometry {
  const b = new GeoBuilder();
  const w = width;
  const H = 2.4;
  b.box(w, 0.25, 1.5, PALETTE.mid, { y: -0.125 }, { bottom: 0.6 });
  b.box(w + 0.04, 0.05, 1.54, PALETTE.light, { y: -0.02 });
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-0.72, 0.72]) b.box(0.08, H, 0.08, PALETTE.dark, { x, y: H / 2, z });
  for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.2) b.box(0.025, H, 0.025, PALETTE.dark, { x, y: H / 2, z: -0.72 });
  for (const y of [H * 0.45, H]) b.box(w, 0.06, 0.06, PALETTE.mid, { y, z: -0.72 });
  b.box(w, 0.06, 0.06, PALETTE.mid, { y: H, z: 0.72 });
  b.box(w, 0.1, 1.5, PALETTE.mid, { y: H + 0.05 });
  b.box(0.3, 0.3, 0.3, PALETTE.dark, { y: H + 0.25 });
  chain(b, PALETTE.light, 0, H + 30, H + 0.4, 0);
  // Under the deck: the frame and a hanging weight bar (seen as it rises out of the shaft).
  for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) b.box(0.08, 0.5, 1.3, PALETTE.dark, { x, y: -0.5 });
  return b.build();
}

/**
 * The lift's shaft at a landing (static): guide rails from below the landing up out of
 * sight, and the dark shaft void below the landing that the cage rises out of.
 */
export function liftShaft(b: GeoBuilder, x0: number, x1: number, floorY: number, top: number): void {
  const cx = (x0 + x1) / 2;
  for (const x of [x0 - 0.12, x1 + 0.12]) b.box(0.12, top - floorY + 8, 0.12, PALETTE.black, { x, y: (top + floorY - 8) / 2, z: -0.6 });
  // The shaft's dark back and sides below the landing (behind the cage, never in front).
  b.box(x1 - x0 + 0.6, 7, 0.3, PALETTE.black, { x: cx, y: floorY - 3.8, z: -1.0 }, { bottom: 1, over: 1 });
  for (const x of [x0 - 0.25, x1 + 0.25]) b.box(0.2, 7, 1.8, PALETTE.black, { x, y: floorY - 3.8, z: -0.1 }, { bottom: 1, over: 1 });
  b.box(x1 - x0 + 0.6, 0.12, 0.2, PALETTE.light, { x: cx, y: floorY - 0.06, z: 0.85 }); // the landing's lip
}

/** A riveted plate wall: plates, dark seams, heavier pilasters every `pilaster` units. */
export function rivetedWall(b: GeoBuilder, x0: number, x1: number, y0: number, y1: number, z: number, tone: number, pilaster = 7.2): void {
  const w = x1 - x0;
  const h = y1 - y0;
  b.box(w, h, 0.5, tone, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z - 0.25 }, { bottom: 0.6 });
  for (let x = x0 + 1.2; x < x1; x += 2.4) b.box(0.1, h, 0.12, PALETTE.dark, { x, y: (y0 + y1) / 2, z: z + 0.04 });
  for (let y = y0 + 1.1; y < y1; y += 2.2) b.box(w, 0.1, 0.12, PALETTE.dark, { x: (x0 + x1) / 2, y, z: z + 0.04 });
  for (let x = x0 + pilaster / 2; x < x1; x += pilaster) b.box(0.7, h, 0.5, mixHex(tone, PALETTE.mid, 0.5), { x, y: (y0 + y1) / 2, z: z + 0.25 }, { bottom: 0.5 });
}

/**
 * A spillway sluice in a back wall: a heavy leaf in a frame, closed until its lamp lights.
 * Then it lifts over a few seconds and a pale sheet of water pours from under it, down
 * into the fog. `update(age)` takes the seconds since release (−1: not yet).
 */
export function spillwaySluice(
  scene: Scene,
  material: MeshLambertMaterial,
  b: GeoBuilder,
  o: { x: number; y: number; z: number; width: number; height: number; fall: number },
): (age: number, t: number) => void {
  const { x, y, z, width: w, height: h } = o;
  // The frame: posts, a lintel with the hoist housing, a sill.
  for (const dx of [-w / 2 - 0.3, w / 2 + 0.3]) b.box(0.6, h * 2 + 1.2, 0.9, PALETTE.mid, { x: x + dx, y: y + h, z }, { bottom: 0.5 });
  b.box(w + 1.2, 0.8, 1.0, PALETTE.mid, { x, y: y + h * 2 + 0.6, z });
  b.box(w * 0.4, 0.9, 1.1, PALETTE.dark, { x, y: y + h * 2 + 1.4, z });
  b.box(w + 1.2, 0.3, 1.1, PALETTE.dark, { x, y: y - 0.15, z: z + 0.1 });
  b.box(w, h * 2, 0.2, PALETTE.black, { x, y: y + h, z: z - 0.45 }); // the dark opening behind the leaf
  const leaf = new GeoBuilder({ ao: { bottom: 0.6 } });
  leaf.box(w, h, 0.5, mixHex(PALETTE.dark, PALETTE.mid, 0.6), { y: h / 2 });
  for (let yy = 0.3; yy < h; yy += 0.55) leaf.box(w + 0.06, 0.1, 0.56, PALETTE.dark, { y: yy });
  for (let xx = -w / 2 + 0.5; xx < w / 2; xx += 1.0) leaf.box(0.12, h, 0.58, PALETTE.dark, { x: xx, y: h / 2 });
  leaf.box(w + 0.08, 0.12, 0.6, PALETTE.light, { y: 0.06 });
  const group = new Group();
  group.position.set(x, y, z);
  group.add(new Mesh(leaf.build(), material));
  scene.add(group);
  // The water: a pale sheet falling from the sill into the fog below, revealed as the
  // leaf lifts.
  const sheetMat = new MeshLambertMaterial({ color: PALETTE.pale, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide });
  const sheet = new Mesh(new PlaneGeometry(w * 0.92, o.fall, 1, 1), sheetMat);
  sheet.position.set(x, y - o.fall / 2, z + 0.35);
  scene.add(sheet);
  return (age, t) => {
    const k = age < 0 ? 0 : age === Infinity ? 1 : Math.min(1, age / 3.2);
    const lift = k * k * (3 - 2 * k);
    group.position.y = y + lift * h * 0.92;
    sheetMat.opacity = 0.5 * lift * (0.9 + 0.1 * Math.sin(t * 9.0));
  };
}
