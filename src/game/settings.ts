import type { KeyValueStore } from './saves';

/** Player settings, remembered between visits. Every value is clamped on load. */
export interface Settings {
  /** 0–1. */
  volume: number;
  /** −1 (darker) … 1 (brighter); 0 is the authored look. */
  brightness: number;
  /** Control prompts at the first place each control is needed. */
  hints: boolean;
  /** The camera's faint idle sway. */
  sway: boolean;
}

export const DEFAULT_SETTINGS: Settings = { volume: 0.7, brightness: 0, hints: true, sway: true };
const KEY = 'pendulum.settings.v1';

const clamp = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

export function sanitizeSettings(raw: unknown): Settings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    volume: clamp(o.volume, 0, 1, d.volume),
    brightness: clamp(o.brightness, -1, 1, d.brightness),
    hints: bool(o.hints, d.hints),
    sway: bool(o.sway, d.sway),
  };
}

export function loadSettings(store: KeyValueStore | null): Settings {
  try {
    const raw = store?.getItem(KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(store: KeyValueStore | null, s: Settings): void {
  try {
    store?.setItem(KEY, JSON.stringify(sanitizeSettings(s)));
  } catch {
    // ignore: settings just won't persist
  }
}
