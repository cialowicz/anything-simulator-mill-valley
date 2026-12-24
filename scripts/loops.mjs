// Cutting a recording into a loop that wraps with no click, dip or swell (specs/10-sound.md#recorded-sounds).
//
// Crossfading a stretch's end into its start at whatever point it was cut has the two out of step:
// a steady drone partly cancels itself there, once a loop (the C-130's sank by 7 dB). So the length
// is moved to where the end lines up best with the start, and the fade is leveled by how alike they are.

/** How alike `x` is, from -1 to 1, over `n` samples from `a` and from `b`. */
function alike(x, a, b, n) {
  let ab = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < n; i++) {
    const p = x[a + i],
      q = x[b + i];
    ab += p * q;
    aa += p * p;
    bb += q * q;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/**
 * Where to wrap a loop starting at `from`, near `length` samples long and no more than `slack`
 * shorter: the length whose next `fade` samples are most like the loop's first ones.
 */
export function bestLength(x, from, length, slack, fade) {
  let best = { length, like: -Infinity };
  for (let n = length; n >= length - slack; n--) {
    const like = alike(x, from, from + n, fade);
    if (like > best.like) best = { length: n, like };
  }
  return best;
}

/** `x` looped from `from` for `length` samples, what follows its end faded into its start over `fade` at an even level. */
export function splice(x, from, length, fade) {
  const out = x.slice(from, from + length);
  const like = alike(x, from, from + length, fade);
  for (let i = 0; i < fade; i++) {
    const w = (i / fade) * (Math.PI / 2),
      a = Math.sin(w),
      b = Math.cos(w);
    // Two sounds this alike add up to this much; divided out, the fade neither dips nor swells.
    const level = Math.sqrt(Math.max(0.1, 1 + 2 * a * b * like));
    out[i] = (x[from + i] * a + x[from + length + i] * b) / level;
  }
  return out;
}

/** Levels a loop's peak to -1 dBFS, in place. */
export function levelPeak(x) {
  const k = 10 ** (-1 / 20) / x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

/**
 * How far, dB, a loop's level strays through its wrap from the range it keeps elsewhere: below
 * (`dip`) and above (`swell`), in tenths of a second, the wrap being the `around` s either side of it.
 */
export function wrap(x, rate, around = 0.35) {
  const n = x.length,
    w = Math.round(0.1 * rate),
    hop = Math.round(0.025 * rate);
  const seam = [],
    rest = [];
  for (let at = 0; at < n; at += hop) {
    let e = 0;
    for (let i = 0; i < w; i++) e += x[(at + i) % n] ** 2;
    const middle = (at + w / 2) % n;
    (Math.min(middle, n - middle) < around * rate ? seam : rest).push(10 * Math.log10(e / w + 1e-12));
  }
  return { dip: Math.max(0, Math.min(...rest) - Math.min(...seam)), swell: Math.max(0, Math.max(...seam) - Math.max(...rest)) };
}
