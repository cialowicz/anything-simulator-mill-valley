// How loud a recording sounds, and how to even out a set of variants (specs/10-sound.md#recorded-sounds).
// Peaks alone don't say: leveled to the same peak, one shell burst sounded 12 dB louder than its
// sibling. The masters stay peak-leveled; the encoder writes down each variant's gain, and the game
// applies it as it cuts the sound out (src/audio/encoded.ts).

/** The furthest (dB) a variant's gain may move it. */
export const mostGain = 12;

/** A sound's loudness in dB: the RMS of its loudest 100 ms (all of it, if shorter). */
export function loudness(samples, rate) {
  const w = Math.max(1, Math.min(samples.length, Math.round(0.1 * rate)));
  let sum = 0,
    best = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
    if (i >= w) sum -= samples[i - w] * samples[i - w];
    if (sum > best) best = sum;
  }
  return 10 * Math.log10(Math.max(best, 1e-20) / w);
}

/** The median of some numbers. */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The gain for each of a set's variants that brings it to the set's median loudness, by at most `mostGain` dB. */
export function evenOut(variants) {
  const levels = variants.map((v) => loudness(v.samples, v.rate));
  const target = median(levels);
  return levels.map((l) => 10 ** (Math.max(-mostGain, Math.min(mostGain, target - l)) / 20));
}
