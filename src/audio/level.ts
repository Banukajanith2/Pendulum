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

