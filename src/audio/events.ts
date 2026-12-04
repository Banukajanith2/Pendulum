/** What the scene tells the sound engine. Positions are world x (panned by the engine). */
export type Surface = 'water' | 'wade' | 'metal' | 'stone';

export type SoundEvent =
  | { type: 'step'; surface: Surface; run: boolean; x: number }
  | { type: 'land'; surface: Surface; impact: number; x: number }
  | { type: 'rung'; x: number }
  | { type: 'splash'; x: number; big: boolean }
  | { type: 'drip'; x: number }
  | { type: 'valve'; duration: number; x: number }
  | { type: 'lever'; x: number }
  | { type: 'gate'; duration: number; x: number }
  | { type: 'thud'; x: number }
  | { type: 'lamp'; x: number }
  | { type: 'death'; cause: string; x: number }
  | { type: 'respawn' };

/** Continuous state the engine shapes its beds from, every frame. */
export interface Ambience {
  /** Where the listener is (camera x). */
  x: number;
  /** 0 = open hall, 1 = tight tunnel (more echo, darker room tone). */
  enclosed: number;
  /** How fast any machine is moving (phase per second, 0 = still). */
  machine: number;
  /** Runner's depth in water (0 = dry). */
  depth: number;
}
