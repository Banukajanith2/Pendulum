/** Lamp brightness curves over time, pure (tested): ignition, and ignition with a sound. */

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
 * A lamp igniting in step with a sound: while the sound plays, each burst of it is a
 * flash (brightness follows its loudness); after its last strong burst the lamp swells
 * to the steady glow. `values` is the sound's envelope (0..1 per `step` seconds).
 */
export function lampLevelFromSound(age: number, t: number, values: ArrayLike<number>, step: number): number {
  if (age < 0) return 0;
  const steady = 1 + 0.05 * Math.sin(t * 6.1) * Math.sin(t * 2.3 + 1.7);
  let last = 0;
  for (let k = 0; k < values.length; k++) if (values[k]! > 0.3) last = (k + 1) * step;
  const k = Math.floor(age / step);
  const burst = k < values.length ? Math.min(1, Math.pow(values[k]!, 0.6) * 1.1) : 0;
  const swell = Math.min(1, Math.max(0, (age - last + 0.15) / 0.6));
  return Math.max(burst, swell * swell * (3 - 2 * swell)) * steady;
}

