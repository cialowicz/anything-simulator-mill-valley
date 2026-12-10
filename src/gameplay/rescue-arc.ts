// The rescue launch's computed arc (specs/57-rescues.md#the-rescue-launch): out of the launch
// platform along its heading at the usual 30° up, curving round onto the scene's bearing, over a
// climb, and down slowing to a drop point above the rescue's landing spot. Pure: the simulation
// moves you along it.

export interface ArcPoint {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export const rescueArcRules = {
  /** The flight's time: `base` s plus `perKm` s for each km to the drop point. */
  base: 20,
  perKm: 2,
  /** Out of the platform: this many degrees up. */
  pitch: 30,
  /** How far along each end its heading holds before it curves: this share of the distance, at least `lead` m. */
  share: 0.3,
  lead: 150,
  /** The least climb over the higher end, m. */
  minClimb: 300,
  /** The drop point: `above` m over the landing spot and `short` m short of it, reached at `speed` m/s heading `angle`° down. */
  drop: { above: 300, short: 80, speed: 30, angle: 40 },
  /** Mr. Hangreen rides it to the ground: 2 m over the landing spot, at `speed` m/s heading `angle`° down, into a dive. */
  stomp: { above: 2, speed: 35, angle: 60 },
  /** How fast the timing starts, as a share of the path per share of the time. */
  startPace: 1.6,
};

const R = rescueArcRules;

/** The drop point for a landing spot: `short` m short of it on the way from `start`, `above` m over it. */
export function dropPoint(start: { x: number; z: number }, landing: { x: number; y: number; z: number }, above: number = R.drop.above, short: number = R.drop.short) {
  const dx = landing.x - start.x,
    dz = landing.z - start.z;
  const d = Math.hypot(dx, dz) || 1;
  const k = Math.min(short, d * 0.5) / d;
  return { x: landing.x - dx * k, y: landing.y + above, z: landing.z - dz * k };
}

function hermite(t: number, p0: number, p1: number, m0: number, m1: number) {
  const t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
}

function hermiteSlope(t: number, p0: number, p1: number, m0: number, m1: number) {
  const t2 = t * t;
  return (6 * t2 - 6 * t) * p0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * p1 + (3 * t2 - 2 * t) * m1;
}

/**
 * The arc from `start` (leaving along unit `heading`) to `end`, arriving at `arrive.speed` m/s
 * heading `arrive.angle`° down along the line from the start. `at(t)` gives where you are and
 * your velocity `t` s in; the flight takes `duration` s.
 */
export function rescueArc(start: { x: number; y: number; z: number }, heading: { x: number; z: number }, end: { x: number; y: number; z: number }, arrive: { speed: number; angle: number }) {
  const dx = end.x - start.x,
    dz = end.z - start.z;
  const d = Math.max(1, Math.hypot(dx, dz));
  const duration = R.base + (R.perKm * d) / 1000;
  // Across the ground: a cubic Bezier, out along the heading and in along the line to the end.
  const L = Math.max(R.lead, d * R.share);
  const ux = dx / d,
    uz = dz / d;
  const p0 = { x: start.x, z: start.z },
    p1 = { x: start.x + heading.x * L, z: start.z + heading.z * L },
    p2 = { x: end.x - ux * L, z: end.z - uz * L },
    p3 = { x: end.x, z: end.z };
  const bez = (u: number, k: 'x' | 'z') => {
    const v = 1 - u;
    return v * v * v * p0[k] + 3 * v * v * u * p1[k] + 3 * v * u * u * p2[k] + u * u * u * p3[k];
  };
  const bezSlope = (u: number, k: 'x' | 'z') => {
    const v = 1 - u;
    return 3 * v * v * (p1[k] - p0[k]) + 6 * v * u * (p2[k] - p1[k]) + 3 * u * u * (p3[k] - p2[k]);
  };
  // Up and down: a Hermite curve leaving `pitch`° up and arriving `angle`° down, with a bump
  // flat at both ends added where that alone wouldn't climb `minClimb`.
  const m0 = Math.tan((R.pitch * Math.PI) / 180) * 3 * L,
    m1 = -Math.tan((arrive.angle * Math.PI) / 180) * 3 * L;
  let bump = 0;
  const height = (u: number) => hermite(u, start.y, end.y, m0, m1) + bump * 16 * u * u * (1 - u) * (1 - u);
  // The bump's top needn't be the curve's: grow it until the curve's top is high enough.
  for (let pass = 0; pass < 8; pass++) {
    let top = -Infinity;
    for (let i = 0; i <= 64; i++) top = Math.max(top, height(i / 64));
    const short = Math.max(start.y, end.y) + R.minClimb - top;
    if (short <= 0.5) break;
    bump += short;
  }
  const heightSlope = (u: number) => hermiteSlope(u, start.y, end.y, m0, m1) + bump * 32 * u * (1 - u) * (1 - 2 * u);
  // Along the path in time: fast out, easing to the arrival speed.
  const tangentEnd = Math.hypot(bezSlope(1, 'x'), bezSlope(1, 'z'), heightSlope(1));
  const b = Math.min(1, (arrive.speed * duration) / tangentEnd),
    a = R.startPace;
  const at = (t: number): ArcPoint => {
    const s = Math.max(0, Math.min(1, t / duration));
    const u = hermite(s, 0, 1, a, b);
    const du = hermiteSlope(s, 0, 1, a, b) / duration;
    return {
      x: bez(u, 'x'),
      y: height(u),
      z: bez(u, 'z'),
      vx: bezSlope(u, 'x') * du,
      vy: heightSlope(u) * du,
      vz: bezSlope(u, 'z') * du,
    };
  };
  return { duration, at };
}

export type RescueArc = ReturnType<typeof rescueArc>;
