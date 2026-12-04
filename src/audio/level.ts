/**
 * Loudness levelling for sound files, pure (tested). Different recordings come in at
 * different volumes; each is brought to the same loudness when it loads.
 */

/** Every file is levelled to this loudness (RMS over its audible part) when it loads. */
export const TARGET_RMS = 0.15;

/**
 * The gain that brings a recording to TARGET_RMS: loudness is measured only where the
 * sound is (samples above a tenth of its peak), so a short sound in a long silent file
 * is not boosted too much; the result never pushes the peak past 0.95.
 */
export function levelGain(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]!));
  if (peak < 1e-5) return 1;
  const gate = peak * 0.1;
  let sum = 0;
  let n = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i]!;
      if (Math.abs(v) < gate) continue;
      sum += v * v;
      n++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return Math.min(TARGET_RMS / rms, 0.95 / peak, 10);
}


/** A sound's loudness over time, from its first audible sample (for syncing visuals). */
export interface Envelope {
  /** Seconds of leading silence skipped (start playback here). */
  onset: number;
  /** Seconds per value. */
  step: number;
  /** Loudness per step, 0..1 (1 = the loudest step). */
  values: Float32Array;
}

export function envelopeOf(channels: readonly Float32Array[], sampleRate: number, step = 0.02): Envelope {
  const n = channels[0]?.length ?? 0;
  const mono = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) mono[i]! += ch[i]! / channels.length;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]!));
  let start = 0;
  while (start < n && Math.abs(mono[start]!) < peak * 0.05) start++;
  const win = Math.max(1, Math.round(sampleRate * step));
  const count = Math.max(1, Math.ceil((n - start) / win));
  const values = new Float32Array(count);
  let top = 0;
  for (let k = 0; k < count; k++) {
    let s = 0;
    const a = start + k * win;
    const b = Math.min(n, a + win);
    for (let i = a; i < b; i++) s += mono[i]! * mono[i]!;
    values[k] = Math.sqrt(s / Math.max(1, b - a));
    top = Math.max(top, values[k]!);
  }
  if (top > 0) for (let k = 0; k < count; k++) values[k]! /= top;
  return { onset: start / sampleRate, step, values };
}
