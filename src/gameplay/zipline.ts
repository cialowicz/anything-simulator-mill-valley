// Riding a zip line (specs/55-muir-woods.md#riding): a cable sagging between two posts, a rider
// hanging under a trolley on it, pulled along by gravity against the trolley's rolling resistance
// and the air, tucking to go faster and braking to slow, stalling short and pulling in hand over
// hand; the arrival at the far post graded by speed; par and the timed run's score. Pure: the
// course is laid out in src/world/canopy-line.ts and ridden by the simulation.
import { medalFor } from './challenges';
import type { Medal } from './activities';

const gravity = 9.81;
const degrees = Math.PI / 180;

/** Rolling resistance, as a share of the weight on the cable. */
const rolling = 0.005;
/** The pull along a straight 10° cable less rolling, m/s²: what drag balances at the settling speeds. */
const tenDegrees = gravity * (Math.sin(10 * degrees) - rolling * Math.cos(10 * degrees));

export const ziplineRules = {
  /** The simulation's step for riding, s (longer steps are split). */
  dt: 1 / 60,
  /** How much a cable sags below the straight line at its middle, as a share of its span. */
  sag: 0.04,
  /** Feet below the cable, m: your hands up on the trolley's strap. */
  hang: 2.2,
  /** Cable above a deck at its posts, m. */
  post: 2.6,
  /** How quickly the tuck's pose follows W, per s. */
  tuckRate: 9,
  /** The spring brake block stops you this far short of the far post, m. */
  block: 1,
  /** The red flag marks this last stretch, m: the braking zone. */
  flag: 15,
  /** Drag factors (per m), upright and tucked: settling at 16 and 21 m/s on a straight 10° cable. */
  drag: { upright: tenDegrees / 16 ** 2, tucked: tenDegrees / 21 ** 2 },
  /** Braking, m/s² at full. */
  brake: 4,
  /**
   * Below `below` m/s a slow roll is damped (per s), so a stalled rider settles; rolling resistance
   * fades out below `free` m/s (a trolley has no static friction to hold you off the bottom).
   */
  settle: { below: 2, rate: 0.14, free: 0.5 },
  /** Pulling yourself in hand over hand, m/s, once stalled; you can start below `pullFrom` m/s. */
  pull: 1.2,
  pullFrom: 1.5,
  /** Twisting on the strap: as far as, rad, how fast, rad/s, and easing back with no key, rad/s. */
  twist: 60 * degrees,
  twistRate: 1.5,
  untwist: 0.3,
  /** Arrivals: smooth up to `smooth` m/s, bumpy up to `bumpy`, a slam past it; knocked flat with `damage` past `flat`. */
  arrival: { smooth: 4, bumpy: 8, flat: 14, damage: 20, stagger: 2 },
  /** Clipping on within this of a line's post on its deck, m. */
  clip: 2,
  /** The timed run: points for arrivals and time, per arrival, and seconds a deck adds to par. */
  score: { arrivals: 60, time: 40, bumpy: 8 / 15, deck: 6 },
};

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** A cable between two post tops, sampled by distance along it. */
export interface Cable {
  from: Point3;
  to: Point3;
  /** Its length along the curve, m. */
  length: number;
  /** The point `d` m along it. */
  at(d: number): Point3;
  /** Its rise per meter along it at `d` (negative going down). */
  slope(d: number): number;
  /** The unit direction along it at `d`. */
  tangent(d: number): Point3;
  /** How far along its lowest point is, m. */
  lowest(): number;
}

/** A cable from post top `from` to post top `to`, sagging `sag` of its span at the middle. */
export function lineCable(from: Point3, to: Point3, sag = ziplineRules.sag): Cable {
  const span = Math.hypot(to.x - from.x, to.z - from.z);
  const dip = sag * span;
  const point = (t: number): Point3 => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t - 4 * dip * t * (1 - t),
    z: from.z + (to.z - from.z) * t,
  });
  // Distance along the curve at each of `n` steps of t.
  const n = 256;
  const along = new Float64Array(n + 1);
  let last = point(0);
  for (let i = 1; i <= n; i++) {
    const p = point(i / n);
    along[i] = along[i - 1] + Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
    last = p;
  }
  const length = along[n];
  /** t at distance d along. */
  const tAt = (d: number) => {
    const s = Math.max(0, Math.min(length, d));
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (along[mid] <= s) lo = mid;
      else hi = mid;
    }
    const piece = along[hi] - along[lo] || 1;
    return (lo + (s - along[lo]) / piece) / n;
  };
  const tangent = (d: number): Point3 => {
    const t = tAt(d);
    const dx = to.x - from.x,
      dz = to.z - from.z,
      dy = to.y - from.y - 4 * dip * (1 - 2 * t);
    const l = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / l, y: dy / l, z: dz / l };
  };
  return {
    from,
    to,
    length,
    at: (d) => point(tAt(d)),
    slope: (d) => tangent(d).y,
    tangent,
    lowest() {
      // y(t) is a parabola: its least is where its slope is zero, if that's on the cable.
      const t = dip > 0 ? Math.max(0, Math.min(1, 0.5 + (to.y - from.y) / (8 * dip))) : to.y < from.y ? 1 : 0;
      return along[Math.round(t * n)] + (t * n - Math.round(t * n)) * (length / n);
    },
  };
}

/** What you're doing on the line: tucking (0–1), braking (0–1), twisting (−1 left … 1 right). */
export interface RideInput {
  tuck: number;
  brake: number;
  twist: number;
}

/** A rider on a line. */
export interface Ride {
  /** How far along, m, and how fast, m/s (negative rolling back). */
  d: number;
  v: number;
  /** Turned on the strap, rad (positive right), and swung front to back, rad (positive feet forward), with its rate. */
  twist: number;
  swing: number;
  swingRate: number;
  /** Stopped short or rolling back: W pulls you in. */
  stalled: boolean;
  /** Pulling yourself in hand over hand. */
  pulling: boolean;
  /** How far you're tucked, 0–1, easing toward W's push: the knees come up as it does. */
  tuck: number;
  /** At the far post's block, and how fast you hit it, m/s. */
  arrived: boolean;
  arrival: number | null;
}

export const newRide = (d = 0.5): Ride => ({ d, v: 0, twist: 0, swing: 0, swingRate: 0, stalled: false, pulling: false, tuck: 0, arrived: false, arrival: null });

/** One step of riding `cable`: split into steps no longer than `most` s (the rules' `dt`). */
export function rideStep(r: Ride, cable: Cable, input: RideInput, dt: number, most = ziplineRules.dt) {
  const steps = Math.max(1, Math.ceil(dt / most - 1e-9));
  for (let i = 0; i < steps && !r.arrived; i++) step(r, cable, input, dt / steps);
  // The pose follows the tuck in about a tenth of a second, and not while pulling in hand over hand.
  const want = r.pulling ? 0 : Math.max(0, Math.min(1, input.tuck));
  r.tuck += (want - r.tuck) * (1 - Math.exp(-dt * ziplineRules.tuckRate));
}

function step(r: Ride, cable: Cable, input: RideInput, dt: number) {
  const z = ziplineRules;
  const end = cable.length - z.block;
  const sin = cable.slope(r.d);
  const cos = Math.sqrt(Math.max(0, 1 - sin * sin));
  const pull = -gravity * sin;
  const before = r.v;
  // Stopped short or rolling back where gravity won't carry you on: hand over hand with W.
  // Stalled stays stalled while you pull yourself in.
  r.stalled = (r.v < 0.3 || (r.stalled && r.v <= z.pull + 1e-9)) && pull <= rolling * gravity * cos + 1e-6 && r.d > 1;
  r.pulling = r.stalled && input.tuck > 0.5 && Math.abs(r.v) < z.pullFrom;
  if (r.pulling) r.v = z.pull;
  else {
    const k = z.drag.upright + (z.drag.tucked - z.drag.upright) * Math.max(0, Math.min(1, input.tuck));
    let a = pull - k * r.v * Math.abs(r.v);
    if (Math.abs(r.v) < z.settle.below) a -= z.settle.rate * r.v;
    // Rolling resistance opposes the motion, fading out as you slow.
    a -= rolling * gravity * cos * Math.max(-1, Math.min(1, r.v / z.settle.free));
    // The brake opposes it too, and can hold you still but never push you back.
    const brake = z.brake * Math.max(0, Math.min(1, input.brake));
    const next = r.v + a * dt;
    if (brake && r.v === 0 && Math.abs(a) <= brake) r.v = 0;
    else {
      const dir = Math.sign(r.v || a);
      const slowed = next - dir * brake * dt;
      r.v = brake && Math.sign(slowed) !== dir ? 0 : slowed;
    }
  }
  r.d += r.v * dt;
  if (r.d < 0.5) {
    r.d = 0.5;
    r.v = Math.max(0, r.v);
  }
  // Twisting on the strap, easing back when you let go of the keys.
  const t = Math.max(-1, Math.min(1, input.twist));
  if (t) r.twist = Math.max(-z.twist, Math.min(z.twist, r.twist + t * z.twistRate * dt));
  else r.twist -= Math.sign(r.twist) * Math.min(Math.abs(r.twist), z.untwist * dt);
  // Swinging front to back with the speeding up and slowing: a damped pendulum about the trolley.
  const accel = (r.v - before) / dt;
  const w = Math.sqrt(gravity / z.hang);
  r.swingRate += (-w * w * r.swing - 2 * 0.25 * w * r.swingRate - accel / z.hang) * dt;
  r.swing = Math.max(-0.6, Math.min(0.6, r.swing + r.swingRate * dt));
  if (r.d >= end) {
    r.d = end;
    r.arrived = true;
    r.arrival = Math.max(0, r.v);
    r.v = 0;
  }
}

/** Your velocity, m/s, riding (the trolley's along the cable): what you keep letting go. */
export function riderVelocity(cable: Cable, r: Ride): Point3 {
  const t = cable.tangent(r.d);
  return { x: t.x * r.v, y: t.y * r.v, z: t.z * r.v };
}

export type ArrivalGrade = 'smooth' | 'bumpy' | 'slam';

/** What happened on a zip line, for the timed run: clipping on, arriving, letting go, or taking a ladder. */
export type ZipEvent =
  | { kind: 'clip'; line: number }
  | { kind: 'arrive'; line: number; speed: number; grade: ArrivalGrade }
  | { kind: 'drop'; line: number }
  | { kind: 'ladder'; deck: number; down: boolean };

/** How an arrival at `speed` m/s goes: its grade, and the damage and tumble of a hard one. */
export function arrivalGrade(speed: number): { grade: ArrivalGrade; damage: number; flat: boolean } {
  const a = ziplineRules.arrival;
  const flat = speed > a.flat;
  return { grade: speed <= a.smooth ? 'smooth' : speed <= a.bumpy ? 'bumpy' : 'slam', damage: flat ? a.damage : 0, flat };
}

/** Rides `cable` from its start with `choose` picking the input along it: the arrival speed and the time, or null if it never gets there. */
function rideThrough(cable: Cable, choose: (r: Ride) => RideInput, limit = 300) {
  const r = newRide();
  let t = 0;
  while (!r.arrived && t < limit) {
    rideStep(r, cable, choose(r), ziplineRules.dt);
    t += ziplineRules.dt;
  }
  return r.arrived ? { arrival: r.arrival!, time: t } : null;
}

/**
 * The arrival speed riding `cable` upright with no braking, or null if you'd stop short. A longer
 * step `dt` than the ride's is quicker and a little off (for a first look).
 */
export function handsOff(cable: Cable, dt = ziplineRules.dt): number | null {
  const idle = { tuck: 0, brake: 0, twist: 0 };
  const r = newRide();
  let t = 0;
  while (!r.arrived && t < 300) {
    rideStep(r, cable, idle, dt, dt);
    t += dt;
    if (r.stalled) return null;
  }
  return r.arrived ? r.arrival : null;
}

/** How par rides: tucked until `brakeAt`, then braking down to just under 4 m/s and coasting, pulling in if stopped short. */
export function parInput(r: Ride, brakeAt: number): RideInput {
  if (r.d < brakeAt || r.stalled) return { tuck: 1, brake: 0, twist: 0 };
  return { tuck: 0, brake: r.v > ziplineRules.arrival.smooth * 0.9 ? 1 : 0, twist: 0 };
}

/**
 * Par for a line (specs/55-muir-woods.md#free-ride-and-the-timed-run): ridden tucked until the
 * latest point that still allows braking in at 4 m/s, then braking (pulling in if that stops you
 * short): where the braking starts, m along, and the time, s.
 */
export function linePar(cable: Cable): { brakeAt: number; time: number } {
  const smooth = ziplineRules.arrival.smooth;
  const run = (brakeAt: number) => rideThrough(cable, (r) => parInput(r, brakeAt));
  const fits = (brakeAt: number) => {
    const done = run(brakeAt);
    return !!done && done.arrival <= smooth;
  };
  let lo = 0,
    hi = cable.length;
  if (fits(hi)) lo = hi;
  else
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
  return { brakeAt: lo, time: run(lo)?.time ?? 300 };
}

export interface CanopyScore {
  arrivals: number;
  time: number;
  total: number;
  medal: Medal | null;
}

/**
 * The timed run's score: arrivals (60, shared evenly over the `lines`, a bumpy one scoring `bumpy`
 * of its share) and time (40, full at par, none at twice par), and its medal.
 */
export function canopyScore(grades: readonly ArrivalGrade[], time: number, par: number, lines = grades.length): CanopyScore {
  const s = ziplineRules.score;
  const share = s.arrivals / Math.max(1, lines);
  const arrivals = grades.reduce((sum, g) => sum + (g === 'smooth' ? share : g === 'bumpy' ? share * s.bumpy : 0), 0);
  const timed = s.time * Math.max(0, Math.min(1, 2 - time / par));
  const total = Math.round(arrivals + timed);
  return { arrivals: Math.round(arrivals * 10) / 10, time: Math.round(timed * 10) / 10, total, medal: medalFor(total) };
}
