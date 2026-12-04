import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type MeshLambertMaterial, type Scene, type ShaderMaterial } from 'three';
import { PALETTE } from '../config/palette';
import type { LampSlot } from '../data/story';
import { GeoBuilder } from '../kit';
import { createHalo } from '../render/glow';
import type { LampTrail } from '../world/story';
import { lanternFrame } from './storyProps';

interface LampView {
  slot: LampSlot;
  bulb: MeshBasicMaterial;
  halo: ShaderMaterial;
  tint: ShaderMaterial;
  haloBase: number;
  tintBase: number;
}

const AMBER = new Color(PALETTE.amber);
const DARK = new Color(PALETTE.dark);

/**
 * Brightness of a lamp `age` seconds after it lit: a few uneven catches and a swell up
 * to a steady glow, then a faint living flicker (deterministic in t).
 */
export function lampLevel(age: number, t: number): number {
  const steady = 1 + 0.05 * Math.sin(t * 6.1) * Math.sin(t * 2.3 + 1.7);
  if (age >= 1.4) return steady;
  if (age < 0) return 0;
  const catches = age < 0.5 ? (Math.sin(age * 60) > 0.2 ? 0.55 : 0.08) : 0;
  const swell = Math.min(1, Math.max(0, (age - 0.35) / 1.0));
  return Math.max(catches, swell * swell * (3 - 2 * swell)) * steady;
}

/**
 * The lamp trail's visuals: each slot is glow only (emissive bulb, tight halo, warm tint
 * in the haze; never a light source). Near lamps hang in a lantern frame at their
 * spillway; far lamps are points of light in the background.
 */
export class LampTrailView {
  private readonly lamps: LampView[] = [];

  constructor(scene: Scene, material: MeshLambertMaterial, private readonly trail: LampTrail) {
    const frames = new GeoBuilder();
    for (const slot of trail.slots) {
      const size = slot.near ? 1 : 2.2;
      const bulbMat = new MeshBasicMaterial({ color: DARK.clone(), fog: !slot.near });
      const bulb = new Mesh(new CylinderGeometry(0.05 * size, 0.075 * size, 0.13 * size, 6), bulbMat);
      bulb.position.set(slot.x, slot.y, slot.z);
      const group = new Group();
      group.add(bulb);
      const halo = createHalo(PALETTE.amber, 0.6 * size, 0.9);
      halo.position.set(slot.x, slot.y, slot.z + 0.12);
      const tint = createHalo(PALETTE.amber, 2.8 * size, 0.26, 'tint');
      tint.position.set(slot.x, slot.y, slot.z - 0.6);
      tint.renderOrder = 1;
      group.add(halo, tint);
      scene.add(group);
      if (slot.near) lanternFrame(frames, slot.x, slot.y, slot.z);
      this.lamps.push({ slot, bulb: bulbMat, halo: halo.material as ShaderMaterial, tint: tint.material as ShaderMaterial, haloBase: 0.9, tintBase: 0.26 });
    }
    if (!frames.isEmpty) scene.add(new Mesh(frames.build(), material));
    this.render(0);
  }

  render(t: number): void {
    for (const l of this.lamps) {
      const at = this.trail.litAt.get(l.slot.id);
      const k = at === undefined ? 0 : lampLevel(t - at, t);
      l.bulb.color.copy(DARK).lerp(AMBER.clone().multiplyScalar(5), Math.min(1, k));
      l.halo.uniforms.uIntensity!.value = l.haloBase * k;
      l.tint.uniforms.uIntensity!.value = l.tintBase * k;
    }
  }
}
