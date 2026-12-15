import type { Simulation } from '../src/gameplay/simulation';

// Node 24 loads this file directly. Playwright also serializes submittedTriangles into the page.
export function submittedTriangles(
  primitive: { type: number; count: number },
  instances = 1,
  commands?: { getPrimitiveCount?: (type: number, instanced: boolean) => number },
) {
  // PlayCanvas PRIMITIVE_TRIANGLES, TRISTRIP and TRIFAN. Exclude lines and points.
  const { type, count } = primitive;
  if (type !== 4 && type !== 5 && type !== 6) return 0;
  // The release build can omit the multi-draw counter. Don't silently undercount.
  if (commands) return commands.getPrimitiveCount?.(type, instances > 0) ?? NaN;
  return instances * (type === 4 ? Math.floor(count / 3) : Math.max(0, count - 2));
}

/** Only intervals between completed PlayCanvas frames belong to the sample.
 * Keep every interval, even when the browser clock rounds two readings together. */
export function frameIntervals(ends: readonly number[]) {
  return ends.slice(1).map((end, i) => {
    const ms = end - ends[i];
    if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid frame-end clock');
    return ms;
  });
}

export function distribution(samples: number[]) {
  const sorted = samples.filter(Number.isFinite).sort((a, b) => a - b);
  const percentile = (q: number) => sorted.length ? Math.round(sorted[Math.floor(q * sorted.length)] * 1000) / 1000 : null;
  return { count: sorted.length, p50: percentile(0.5), p95: percentile(0.95) };
}

export function gpuTimes(readings: [number, number | null][]) {
  // The profiler returns the last asynchronous query result until a newer one arrives.
  const seen = new Set<number>();
  const times: number[] = [];
  for (const [version, ms] of readings) {
    if (version >= 0 && ms !== null && Number.isFinite(ms) && ms > 0 && !seen.has(version)) {
      seen.add(version);
      times.push(ms);
    }
  }
  return times;
}

// A dark clear color with the HUD on top can look like a successful run to Playwright.
export function hasScene(rgba: number[]) {
  return rgba.some((value, i) => i % 4 !== 3 && Math.abs(value - rgba[i % 4]) > 3);
}

// The preset requested on the command line can differ from what the device actually ran.
export function frameLimit(requested: string, actual: string | undefined) {
  if (requested !== actual) throw new Error('Requested and recorded graphics presets differ');
  if (actual === 'ultra') return 10;
  if (actual === 'low' || actual === 'medium' || actual === 'high') return 6;
  throw new Error('Unknown graphics preset');
}

// Use the game's airborne start. Moving a parked plane along its own up
// axis also launched it with the cross slope beneath the wheels.
export function launchFlight(game: Simulation) {
  const { x: town, z } = game.layout.start;
  const x = town - 3000;
  const y = game.world.ground(x, z, 1e4).y + 300;
  if (!game.startFlight('plane', { x, y, z, yaw: -Math.PI / 2, speed: 55, throttle: 0.8 })) {
    throw new Error('Cannot start performance flight');
  }
  const p = game.plane!;
  // Earlier game revisions inherited the hillside tilt even at altitude
  // and ignored the starting throttle. Give both builds the same pose.
  Object.assign(p.body.orientation, { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 });
  p.engine = p.controls.throttle = 0.8;
}

type FlightEnd = { mode: string; airborne: boolean; x: number; y: number; z: number };

// A real flight can veer off course or finish on the ground. Allow a second
// of travel at the benchmark's initial 55 m/s between any two end positions.
export function matchingFlights(ends: (FlightEnd | undefined)[]) {
  return ends.length > 0 && ends.every(a => a?.mode === 'plane' && a.airborne && [a.x, a.y, a.z].every(Number.isFinite) &&
    ends.every(b => b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= 55));
}

/** The median paired change for one metric, one scene and one device (spec 62). */
export function pairedChange(reference: number[], candidate: number[], limit: number) {
  if (reference.length !== 3 || candidate.length !== 3 || ![...reference, ...candidate].every(v => Number.isFinite(v) && v > 0)) {
    throw new Error('Need three positive baseline and candidate measurements');
  }
  const ratios = candidate.map((value, i) => value / reference[i]).sort((a, b) => a - b);
  const spread = Math.max(...reference) / Math.min(...reference);
  const allowed = 1 + limit / 100;
  const status = spread > allowed ? 'unverified' : ratios[1] > allowed ? 'over' : 'within';
  const percent = (ratio: number) => Math.round((ratio - 1) * 10000) / 100;
  return { reference, candidate, changePct: percent(ratios[1]), spreadPct: percent(spread), limit, status };
}

// Controlled pose replay for inspection after timing. Keep the chase in place.
export function rexClipPose(t: number) {
  if (t < 1) return { state: 'watch', speed: 0, since: t, distance: 0 };
  if (t < 3) return { state: 'roar', speed: 0, since: t - 1, distance: 0 };
  return { state: 'chase', speed: 20, since: t - 3, distance: (t - 3) * 4.025 * 88 / 120 };
}

/** One ten-second pass from the bridge into the valley, then back along the same path. */
export function watershedCamera(seconds: number) {
  // Anchor the middle of the curve on the 5:27 pm comparison camera.
  const t = 1 - Math.abs((seconds % 20) - 10) / 5;
  const x = -7835 - 154 * t + 60 * t * t;
  const y = 158 + 45 * t * t + 14 * t;
  const z = -3550 + 118 * t + 80 * t * t;
  const yaw = 0.275 + 0.89 * t + 0.225 * t * t;
  return {
    position: [x, y, z],
    target: [x - 425 * Math.cos(yaw), y + 12 - 96 * t * t, z + 425 * Math.sin(yaw)],
  };
}

// The fixed warmup can expire while Ultra is still assembling the island.
export function watershedReady({ left, far }: {
  left: number;
  far: { enabled: boolean; progress: Record<string, { done: number; of: number }> };
}) {
  return left === 0 && (!far.enabled || Object.values(far.progress).every(({ done, of }) => done === of));
}
