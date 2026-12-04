import type { WorldSnapshot } from '../world/world';

/**
 * Autosaves: the five newest, newest first. No manual saves. Each slot is a world
 * snapshot plus what the Load screen shows. Storage is injected (localStorage in the
 * game, a map in tests) and every read is defensive: a broken or old entry is dropped,
 * never trusted.
 */

export const MAX_AUTOSAVES = 5;
const KEY = 'pendulum.autosaves.v1';

export interface SaveSlot {
  /** Zone id (the scene that loads it) and its display name. */
  zone: string;
  zoneName: string;
  /** 1-based checkpoint number within the zone (0 = the start), for the slot label. */
  checkpointIndex: number;
  /** The zone was finished (saved at its exit). */
  complete: boolean;
  savedAt: number;
  world: WorldSnapshot;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function valid(s: unknown): s is SaveSlot {
  if (!s || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  const w = o.world as Record<string, unknown> | undefined;
  const cp = w?.checkpoint as Record<string, unknown> | undefined;
  return (
    typeof o.zone === 'string' &&
    typeof o.zoneName === 'string' &&
    isNum(o.checkpointIndex) &&
    typeof o.complete === 'boolean' &&
    isNum(o.savedAt) &&
    !!w &&
    !!cp &&
    isNum(cp.x) &&
    isNum(cp.y) &&
    isNum(w.furthestX) &&
    (w.water === null || isNum(w.water)) &&
    isStrArr(w.gates) &&
    isStrArr(w.lamps) &&
    (w.stopped === undefined || isStrArr(w.stopped)) &&
    isNum(w.playTime) &&
    isNum(w.deaths)
  );
}

export class AutoSaves {
  private readonly store: KeyValueStore | null;

  constructor(store: KeyValueStore | null) {
    this.store = store;
  }

  /** Newest first, at most five, only valid entries. */
  list(): SaveSlot[] {
    try {
      const raw = this.store?.getItem(KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(valid).slice(0, MAX_AUTOSAVES) : [];
    } catch {
      return [];
    }
  }

  latest(): SaveSlot | null {
    return this.list()[0] ?? null;
  }

  /** Adds a save as the newest; the oldest beyond five is dropped. */
  push(slot: SaveSlot): void {
    const next = [slot, ...this.list()].slice(0, MAX_AUTOSAVES);
    try {
      this.store?.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the game goes on without saving.
    }
  }

  clear(): void {
    try {
      this.store?.removeItem(KEY);
    } catch {
      // ignore
    }
  }
}
