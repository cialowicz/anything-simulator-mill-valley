// How loud a recording sounds (specs/10-sound.md#loudness). Peaks alone don't say: leveled to the
// same peak, one shell burst sounded 12 dB louder than its sibling. Nor does plain energy: a crash
// that was mostly sub-bass measured as loud as the others and sounded 9 dB quieter. So the loudness
// is measured as broadcasters do (ITU-R BS.1770): weighted as the ear hears, over the loudest
// 400 ms. The masters stay peak-leveled; the encoder writes down each one's loudness, and the game
// brings it to the loudness its sound plays at as it cuts it out (src/audio/encoded.ts).

/** The furthest (dB) any recording may sit from the loudness its sound plays at: past it, look at the recording. */
export const mostGain = 12;

/** A biquad filter run over `x`: [b0, b1, b2, a1, a2], a0 being 1. */
function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/**
 * The ear's weighting (BS.1770's "K"), at any rate: a shelf 4 dB up above about 1.5 kHz, where the
 * head lets more in, then a high-pass at 38 Hz for how little deep rumble counts.
 */
export function kWeighted(samples, rate) {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate);
  const vh = 10 ** (3.999843853973347 / 20),
    vb = vh ** 0.4996667741545416,
    q = 0.7071752369554196;
  let a0 = 1 + k / q + k * k;
  const shelf = [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
  k = Math.tan((Math.PI * 38.13547087602444) / rate);
  const q2 = 0.5003270373238773;
  a0 = 1 + k / q2 + k * k;
  const high = [1 / a0, -2 / a0, 1 / a0, (2 * (k * k - 1)) / a0, (1 - k / q2 + k * k) / a0];
  return biquad(biquad(samples, shelf), high);
}

/**
 * A sound's loudness in LUFS: its weighted energy over its loudest 400 ms (BS.1770's "momentary"
 * loudness, at its most). A sound shorter than that counts as followed by silence, so a tenth of a
 * second of a tone reads 6 dB under the tone held, as short sounds do sound quieter.
 */
export function loudness(samples, rate) {
  const k = kWeighted(samples, rate);
  const w = Math.round(0.4 * rate);
  let sum = 0,
    best = 0;
  for (let i = 0; i < k.length; i++) {
    sum += k[i] * k[i];
    if (i >= w) sum -= k[i - w] * k[i - w];
    if (sum > best) best = sum;
  }
  return -0.691 + 10 * Math.log10(Math.max(best, 1e-20) / w);
}

/** The median of some numbers. */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
}
