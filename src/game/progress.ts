import type { SaveSlot } from './saves';

/**
 * The climb through the zones, pure: which zone a save resumes, and what the next zone
 * starts with. Zones are identified by id (saves keep the id); the order is the climb.
 */

/** The built zones, bottom to top. Saves name these ids. */
export const ZONE_IDS = ['intake', 'pumps', 'shafts'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

/** What the climb so far carries into the next zone. */
export interface Carry {
  lamps: string[];
  playTime: number;
  deaths: number;
}

export type Resume =
  /** Play zone `index`; `restore` = resume the save's checkpoint, else start the zone with `carry`. */
  | { kind: 'zone'; index: number; restore: boolean; carry: Carry | null }
  /** The save was made at the end of the last built zone: the chapter's end. */
  | { kind: 'ending' };

export function zoneIndex(id: string, ids: readonly string[] = ZONE_IDS): number {
  return ids.indexOf(id);
}

/**
 * What loading a save starts. A save inside a zone resumes at its checkpoint; one made at a
 * zone's end starts the next zone with the climb carried over (or the ending after the
 * last). An unknown zone (an old or foreign save) starts the first zone afresh.
 */
export function resumeTarget(slot: SaveSlot, ids: readonly string[] = ZONE_IDS): Resume {
  const i = zoneIndex(slot.zone, ids);
  if (i < 0) return { kind: 'zone', index: 0, restore: false, carry: null };
  if (!slot.complete) return { kind: 'zone', index: i, restore: true, carry: null };
  if (i + 1 >= ids.length) return { kind: 'ending' };
  const w = slot.world;
  return { kind: 'zone', index: i + 1, restore: false, carry: { lamps: [...w.lamps], playTime: w.playTime, deaths: w.deaths } };
}

/** The Load screen's line for where a save stands. */
export function slotWhere(slot: SaveSlot, ids: readonly string[] = ZONE_IDS): string {
  if (slot.complete) return zoneIndex(slot.zone, ids) + 1 >= ids.length ? 'Chapter complete' : 'At the lift';
  return slot.checkpointIndex === 0 ? 'The beginning' : `Checkpoint ${slot.checkpointIndex}`;
}
