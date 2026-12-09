// The recordings ship as MP3 (specs/10-sound.md#recorded-sounds). An MP3 decodes a little late
// and a little long: the codec's start delay (1105 samples in Chromium and Firefox, 576 in
// WebKit) and padding at the end, which browsers leave in. So the encoder writes down each
// sound's own length (and, for a loop, how much of its own end it was given in front, so its
// seam sits in sound, not silence), and the game measures the delay once, on a short chirp
// encoded the same way, and cuts every sound out of what it decodes.
import manifest from './encoded.json' with { type: 'json' };
import { calibrationSamples } from './chirp';

export { calibrationFile, calibrationSamples } from './chirp';

/**
 * A sound as encoded: its length in samples at its own rate, the lead-in before it, and its
 * master's loudness in LUFS (scripts/loudness.mjs).
 */
export interface Encoded {
  length: number;
  pad: number;
  loudness?: number;
}

/** What `scripts/encode-sounds.mjs` wrote: each file's length, lead-in and loudness. */
export const encoded: Record<string, Encoded> = manifest.files;

/**
 * The gain that brings a recording from its own loudness to `plays`, the loudness its sound plays
 * at (specs/10-sound.md#loudness); 1 for a file not measured or a sound with none.
 */
export function gainOf(file: string, plays: number | undefined) {
  const measured = encoded[file]?.loudness;
  return plays === undefined || measured === undefined ? 1 : 10 ** ((plays - measured) / 20);
}

/** How late (s) the chirp comes out of `decoded` (decoded at `rate`): the codec's start delay. */
export function measureDelay(decoded: Float32Array, rate: number, most = 0.15) {
  const ref = calibrationSamples(rate);
  const lags = Math.min(Math.round(most * rate), decoded.length - ref.length);
  const score = (lag: number) => {
    let s = 0;
    for (let i = 0; i < ref.length; i++) s += ref[i] * decoded[lag + i];
    return s;
  };
  let best = 0,
    top = -Infinity;
  for (let lag = 0; lag <= lags; lag++) {
    const s = score(lag);
    if (s > top) {
      top = s;
      best = lag;
    }
  }
  // Between samples: the peak of a parabola through the best lag and its neighbors.
  if (best > 0 && best < lags) {
    const a = score(best - 1),
      c = score(best + 1);
    const bend = a - 2 * top + c;
    if (bend < 0) return (best + (0.5 * (a - c)) / bend) / rate;
  }
  return best / rate;
}

/** Where a sound sits in what the browser decoded at `outRate`, given the measured `delay` (s). */
export function trimRange(sound: Encoded, rate: number, outRate: number, delay: number) {
  return { start: Math.round((delay + sound.pad / rate) * outRate), length: Math.round((sound.length / rate) * outRate) };
}
