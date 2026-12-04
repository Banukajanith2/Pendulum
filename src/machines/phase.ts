import type { Ease, MachineBase, VentCycle } from '../data/machine';

/**
 * The core mechanic, pure: phase(x) = ease(clamp((x − xa) / (xb − xa), 0, 1)).
 * No state, no time: the same x always gives the same phase.
 */

const clamp01 = (v: number): number => (v <= 0 ? 0 : v > 1 ? 1 : v); // <= 0 also turns −0 into 0

/** Monotone cubic (Fritsch–Carlson) through sorted keyframes [u, value]. */
function monotone(keys: readonly (readonly [number, number])[], u: number): number {
  const n = keys.length;
  if (n === 0) return u;
  if (u <= keys[0]![0]) return keys[0]![1];
  if (u >= keys[n - 1]![0]) return keys[n - 1]![1];
  if (n === 2) {
    const [u0, v0] = keys[0]!;
    const [u1, v1] = keys[1]!;
    return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0);
  }
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1]![1] - keys[i]![1]) / (keys[i + 1]![0] - keys[i]![0]));
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2);
  m.push(d[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i]!;
      m[i + 1] = t * b * d[i]!;
    }
  }
  let k = 0;
  while (u > keys[k + 1]![0]) k++;
  const [u0, v0] = keys[k]!;
  const [u1, v1] = keys[k + 1]!;
  const h = u1 - u0;
  const t = (u - u0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * m[k]! + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * m[k + 1]!;
}

/** Applies an easing curve to u in [0, 1]. */
export function ease(curve: Ease, u: number): number {
  const t = clamp01(u);
  if (typeof curve !== 'string') return monotone(curve, t);
  switch (curve) {
    case 'linear':
      return t;
    case 'smooth':
      return t * t * (3 - 2 * t);
    case 'smoother':
      return t * t * t * (t * (t * 6 - 15) + 10);
    case 'in':
      return t * t;
    case 'out':
      return 1 - (1 - t) * (1 - t);
  }
}

/** Raw progress through the scrub range, clamped to [0, 1]. */
export function progressAt(m: MachineBase, x: number): number {
  return clamp01((x - m.xa) / (m.xb - m.xa));
}

/** The machine's phase with the runner at x. */
export function phaseAt(m: MachineBase, x: number): number {
  return ease(m.ease, progressAt(m, x));
}

/**
 * The runner x that gives a phase (the smallest u reaching it), for tests, dev tools and
 * scripted screenshots. Assumes a non-decreasing curve.
 */
export function xForPhase(m: MachineBase, phase: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (ease(m.ease, mid) < phase) lo = mid;
    else hi = mid;
  }
  return m.xa + hi * (m.xb - m.xa);
}

/**
 * A timed vent's phase at world time t: 1 while on, 0 while off, smoothstep ramps of
 * `ramp` s at each switch (the ramps sit inside the on time). Pure: same t, same phase.
 */
export function cyclePhase(c: VentCycle, t: number): number {
  const period = c.on + c.off;
  const k = ((((t + (c.offset ?? 0)) % period) + period) % period);
  if (k >= c.on) return 0;
  const r = Math.min(c.ramp, c.on / 2);
  const v = k < r ? k / r : k > c.on - r ? (c.on - k) / r : 1;
  return v * v * (3 - 2 * v);
}
