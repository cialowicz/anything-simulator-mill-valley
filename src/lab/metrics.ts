// Handling metrics computed from recorded channels (specs/67-dynamics-lab.md#maneuvers).
import type { Sample } from './telemetry';

const deg = 180 / Math.PI;

/** Signed change in travel direction per metre, independent of body yaw and deceleration. */
export function pathCurvature(samples: Pick<Sample, 'x' | 'z' | 'heading'>[]) {
  let angle = 0,
    distance = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    const delta = b.heading - a.heading;
    angle += Math.atan2(Math.sin(delta), Math.cos(delta));
    distance += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return distance > 1e-6 ? angle / distance : null;
}

export function linearFit(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 2) return { slope: NaN, intercept: NaN, r2: NaN };
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    syy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
    sxx += xs[i] * xs[i];
    sxy += xs[i] * ys[i];
    syy += ys[i] * ys[i];
  }
  const cxx = sxx - (sx * sx) / n,
    cxy = sxy - (sx * sy) / n,
    cyy = syy - (sy * sy) / n;
  const slope = cxy / cxx;
  return { slope, intercept: (sy - slope * sx) / n, r2: cyy > 0 ? (cxy * cxy) / (cxx * cyy) : 1 };
}

/** The value of `ys` at `t`, linearly between samples (held at the ends). */
export function at(ts: number[], ys: number[], t: number) {
  if (t <= ts[0]) return ys[0];
  for (let i = 1; i < ts.length; i++)
    if (ts[i] >= t) {
      const f = (t - ts[i - 1]) / (ts[i] - ts[i - 1] || 1);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * f;
    }
  return ys[ys.length - 1];
}

/** The first time after `from` that `ys` crosses `level` (rising past it), interpolated; NaN if never. */
export function crossing(ts: number[], ys: number[], level: number, from = -Infinity) {
  for (let i = 1; i < ts.length; i++) {
    if (ts[i] < from) continue;
    if (ys[i - 1] < level && ys[i] >= level) return ts[i - 1] + ((level - ys[i - 1]) / (ys[i] - ys[i - 1])) * (ts[i] - ts[i - 1]);
  }
  return NaN;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export const rms = (xs: number[]) => (xs.length ? Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length) : NaN);

/**
 * Understeer gradient in degrees per g, two ways, over steady-state samples whose lateral g lies
 * between `from` and `to` (either turn direction):
 * - `slip`: front-minus-rear tire slip against lateral g;
 * - `steering`: the road-wheel angle beyond the geometric (atan of wheelbase × path curvature) against g.
 * Also the sideslip gradient, degrees of tail-out sideslip per g.
 */
export function understeerGradient(samples: Sample[], wheelbase: number, range: { from: number; to: number }) {
  const ay: number[] = [],
    slip: number[] = [],
    steer: number[] = [],
    beta: number[] = [];
  for (const s of samples) {
    const g = Math.abs(s.ay);
    if (g < range.from || g > range.to || s.speed < 1) continue;
    const sign = Math.sign(s.ay);
    ay.push(g);
    slip.push(deg * sign * (s.slipFront - s.slipRear));
    steer.push(deg * (sign * s.roadWheel - Math.atan((wheelbase * Math.abs(s.yaw)) / s.speed)));
    beta.push(-deg * sign * s.beta);
  }
  const fs = linearFit(ay, slip),
    ft = linearFit(ay, steer),
    fb = linearFit(ay, beta);
  return { slip: fs.slope, steering: ft.slope, sideslip: fb.slope, r2: fs.r2, n: ay.length };
}

/**
 * A step response: `input` steps at `start`, `output` follows. Both settle over the last second.
 * Response time is from the input's 50% to the output's first 90%; overshoot is the output's
 * peak past its steady value, as a share of it; gain is steady output over steady input.
 */
export function stepResponse(ts: number[], input: number[], output: number[], start: number) {
  const end = ts[ts.length - 1];
  const last = (ys: number[]) => mean(ys.filter((_, i) => ts[i] >= end - 1));
  const inSteady = last(input),
    outSteady = last(output);
  const si = Math.sign(inSteady) || 1,
    so = Math.sign(outSteady) || 1;
  const inN = input.map((v) => (v * si) / Math.abs(inSteady || 1));
  const outN = output.map((v) => (v * so) / Math.abs(outSteady || 1));
  const t50 = crossing(ts, inN, 0.5, start);
  const t90 = crossing(ts, outN, 0.9, start);
  const peak = Math.max(...outN.filter((_, i) => ts[i] >= start));
  return {
    steady: outSteady,
    gain: outSteady / (inSteady || NaN),
    inputDelay: t50 - start,
    responseTime: t90 - t50,
    overshoot: Math.max(0, peak - 1),
  };
}

/**
 * Sine with dwell (FMVSS 126): the yaw rate 1.0 s and 1.75 s after the steering ends, as shares
 * of the peak yaw rate of the second (dwell) lobe, the opposite way to the first.
 */
export function sineWithDwell(ts: number[], yaw: number[], end: number) {
  const most = Math.max(...yaw.map(Math.abs));
  const first = yaw.find((y) => Math.abs(y) > 0.05 * most) ?? 0;
  const second = -Math.sign(first);
  let peak = 0;
  for (let i = 0; i < ts.length; i++) if (ts[i] <= end + 1.75 && yaw[i] * second > peak * second) peak = yaw[i];
  return { peak, ratio1: at(ts, yaw, end + 1) / (peak || NaN), ratio175: at(ts, yaw, end + 1.75) / (peak || NaN) };
}
