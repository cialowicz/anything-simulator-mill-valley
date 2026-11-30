// The reference chirp the game measures each browser's MP3 start delay on (see encoded.ts).
// No imports, so scripts/encode-sounds.mjs can use it too.

/** The reference chirp: 0.1 s rising from 300 Hz to 3 kHz, eased in and out. */
const chirp = { seconds: 0.1, from: 300, to: 3000 };

/** The calibration file for a sample rate: the chirp from its very first sample, then quiet. */
export const calibrationFile = (rate: number) => `calibrate-${rate}.mp3`;

/** The chirp at `rate`, from t = 0. */
export function calibrationSamples(rate: number) {
  const n = Math.round(chirp.seconds * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const phase = 2 * Math.PI * (chirp.from * t + ((chirp.to - chirp.from) * t * t) / (2 * chirp.seconds));
    out[i] = 0.8 * Math.sin(Math.PI * (i / n)) ** 2 * Math.sin(phase);
  }
  return out;
}
