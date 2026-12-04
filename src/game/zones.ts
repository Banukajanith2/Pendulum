import type { LevelData } from '../data/level';
import { COUNTERWEIGHT_SHAFTS } from '../data/counterweightShafts';
import { INTAKE_HALL } from '../data/intakeHall';
import { PUMP_GALLERIES } from '../data/pumpGalleries';
import type { ControlInput } from '../runner/controller';
import { createCounterweightShafts } from '../scene/counterweightShafts';
import { createIntakeHall } from '../scene/intakeHall';
import type { PlayScene } from '../scene/play';
import { createPumpGalleries } from '../scene/pumpGalleries';
import { ZONE_IDS, type ZoneId } from './progress';

/** A playable zone: its level data (names, checkpoints) and how to build its scene. */
export interface Zone {
  id: ZoneId;
  level: LevelData;
  create(input: ControlInput, opts?: { startX?: number }): PlayScene;
}

const BUILDERS: Record<ZoneId, Omit<Zone, 'id'>> = {
  intake: { level: INTAKE_HALL, create: (input, opts) => createIntakeHall(input, opts) },
  pumps: { level: PUMP_GALLERIES, create: (input, opts) => createPumpGalleries(input, opts) },
  shafts: { level: COUNTERWEIGHT_SHAFTS, create: (input, opts) => createCounterweightShafts(input, opts) },
};

/** The climb, bottom to top (the order of ZONE_IDS). */
export const ZONES: readonly Zone[] = ZONE_IDS.map((id) => ({ id, ...BUILDERS[id] }));
