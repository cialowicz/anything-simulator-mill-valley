// The dynamics lab's maneuvers (specs/67-dynamics-lab.md#maneuvers). Each one places a car on its
// test ground, drives it with the lab's driver, records every step and reduces the record to
// a few figures.
import { Car } from '../physics/car';
import type { Setup } from './aids';
import { gravity } from '../physics/rigid-body';
import { V3, clamp } from '../physics/math';
import type { PhysicsWorld, Surface } from '../physics/world';
import type { CarSpec } from '../gameplay/vehicles';
import { PathFollower, SpeedHold, polyline, type Path } from './driver';
import { at, mean, pathCurvature, rms, sineWithDwell, stepResponse, understeerGradient } from './metrics';
import { Recorder, type Sample } from './telemetry';
import { facetedWorld, proving } from './worlds';

const deg = 180 / Math.PI;
/** Car and Driver's skidpad: a 300 ft circle. */
export const skidpadRadius = 45.72;
/**
 * The circle for a vehicle: the skidpad, or for one too slow to reach its grip on it (a bicycle,
 * the tractor) a circle small enough to, never under 12 m.
 */
export const circleRadius = (spec: CarSpec) => Math.max(12, Math.min(skidpadRadius, (0.9 * spec.topSpeed) ** 2 / (1.3 * spec.grip * gravity)));
/** ISO 7401 and FMVSS 126 run at 80 km/h; slower vehicles at 75% of their top speed. */
export const testSpeed = (spec: CarSpec) => Math.min(80 / 3.6, 0.75 * spec.topSpeed);

interface Rig {
  car: Car;
  world: PhysicsWorld;
  rec: Recorder;
  t: number;
  dt: number;
}

export function rig(spec: CarSpec, aids: Setup, world: PhysicsWorld, x: number, z: number, yaw: number, speed: number, dt: number, keepWheels = false): Rig {
  const car = new Car(spec);
  car.aids = aids;
  car.place(world, x, z, yaw);
  car.body.wake();
  car.driven = true;
  car.body.velocity = car.body.forward.scale(speed);
  return { car, world, rec: new Recorder(car, keepWheels), t: 0, dt };
}

export function step(r: Rig): Sample {
  r.car.step(r.dt, r.world);
  r.t += r.dt;
  return r.rec.record(r.t, r.dt);
}

/** The skidpad, centered west of the start (-R, 0), driven to the left from (0, 0) heading north. */
function circlePath(radius = skidpadRadius, sign = -1): Path {
  const pts: [number, number][] = [];
  const n = 1440;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    pts.push([sign * (radius - radius * Math.cos(a)), -radius * Math.sin(a)]);
  }
  return polyline(pts, true);
}

/** On the skidpad already turning at `speed`: steering and yaw set for the circle. */
export function onCircle(spec: CarSpec, aids: Setup, speed: number, dt: number, radius = circleRadius(spec), sign = -1) {
  const r = rig(spec, aids, proving(spec), 0, 0, 0, speed, dt);
  const angle = -sign * spec.wheelbase / radius;
  r.car.steerInput = -angle / spec.steer;
  r.car.steerAngle = -angle;
  r.car.body.angular = r.car.body.up.scale(-sign * speed / radius);
  const follower = new PathFollower(circlePath(radius, sign), (v) => clamp(0.6 * v, 6, 16), 0.015);
  return { r, follower, hold: new SpeedHold() };
}

/** Distance outside the circle of `radius` (centered at (-radius, 0)), m. */
export const radiusError = (s: Sample, radius: number) => Math.hypot(s.x + radius, s.z) - radius;

/** Drives the skidpad at a steady `g` for `seconds`. */
export function holdCircle(spec: CarSpec, aids: Setup, g: number, seconds: number, dt = 1 / 120) {
  const radius = circleRadius(spec);
  const speed = Math.sqrt(g * gravity * radius);
  const { r, follower, hold } = onCircle(spec, aids, speed, dt, radius);
  while (r.t < seconds) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: follower.steer(r.car, dt), handbrake: false };
    step(r);
  }
  return { samples: r.rec.samples, rig: r, speed, radius };
}

/**
 * Steady circle (ISO 4138, constant radius): speed rises at `rate` m/s² until the car can no
 * longer hold the circle, or reaches 95% of its top speed, or `to` g.
 */
export function steadyCircle(spec: CarSpec, aids: Setup, options: { to?: number; rate?: number; dt?: number } = {}) {
  const dt = options.dt ?? 1 / 120,
    rate = options.rate ?? 0.15;
  const radius = circleRadius(spec);
  const start = Math.sqrt(0.04 * gravity * radius);
  const { r, follower, hold } = onCircle(spec, aids, start, dt, radius);
  const window = Math.round(0.5 / dt);
  let best = 0,
    bestAt = -1,
    sum = 0;
  const top = 0.95 * spec.topSpeed;
  let end: 'lost' | 'top speed' | 'target' | 'time' | 'power' = 'time';
  for (;;) {
    const target = Math.min(top, start + rate * Math.max(0, r.t - 2));
    r.car.controls = { ...hold.update(r.car.speed, target, dt), steer: follower.steer(r.car, dt), handbrake: false };
    const s = step(r);
    const n = r.rec.samples.length;
    sum += s.ay;
    if (n > window) sum -= r.rec.samples[n - 1 - window].ay;
    const err = Math.abs(radiusError(s, radius));
    if (n >= window && err < 1.5 && sum / window > best) {
      best = sum / window;
      bestAt = n - 1 - (window >> 1);
    }
    if (r.t > 3 && (err > 3 || Math.abs(s.beta) > 20 / deg)) {
      end = 'lost';
      break;
    }
    if (options.to !== undefined && n >= window && sum / window > options.to) {
      end = 'target';
      break;
    }
    if (r.car.speed >= top - 0.05) {
      end = 'top speed';
      break;
    }
    if (r.t > 200) {
      // Still on the circle, but slower than asked: the engine can't push it round any faster.
      if (target - r.car.speed > 1) end = 'power';
      break;
    }
  }
  const samples = r.rec.samples;
  // How hard each axle works at the limit (slip over its peak slip), averaged over the window.
  const around = (i: number) => samples.slice(Math.max(0, i - (window >> 1)), i + (window >> 1));
  const atLimit = bestAt >= 0 ? around(bestAt) : [];
  const front = mean(atLimit.map((s) => s.slipFront / s.peakSlipFront));
  const rear = mean(atLimit.map((s) => s.slipRear / s.peakSlipRear));
  // A wheel off the ground in the last second: tipping, not sliding.
  const lifting = samples.slice(-Math.round(1 / dt)).some((s) => s.wheelsOff > 0);
  // What ended it: top speed, a wheel lifting, an axle sliding (front, rear or both), or the
  // steering aid holding the car below both axles' grip ('aid').
  const limitAxle =
    end === 'top speed' || end === 'power' ? end : lifting ? 'wheel lift' : front < 0.9 && rear < 0.9 ? 'aid' : front > rear + 0.05 ? 'front' : rear > front + 0.05 ? 'rear' : 'both';
  const near = samples.filter((s) => s.ay > 0.88 * best && s.ay < 0.92 * best);
  const fit = understeerGradient(samples, spec.wheelbase, { from: 0.05, to: Math.min(0.4, 0.6 * best) });
  return {
    samples,
    skidpad: best,
    radius,
    end,
    limitAxle,
    frontAtLimit: front,
    rearAtLimit: rear,
    slipFront90: deg * mean(near.map((s) => s.slipFront)),
    slipRear90: deg * mean(near.map((s) => s.slipRear)),
    betaAtLimit: -deg * mean(atLimit.map((s) => s.beta)),
    gradient: fit.slip,
    steeringGradient: fit.steering,
    sideslipGradient: fit.sideslip,
  };
}

/** Straight ahead at `speed` on the vehicle's proving ground, heading north. */
function straight(spec: CarSpec, aids: Setup, speed: number, dt: number) {
  const r = rig(spec, aids, proving(spec), 0, 0, 0, speed, dt);
  const follower = new PathFollower(polyline([[0, 10], [0, -2000]]), (v) => Math.max(6, 0.8 * v));
  return { r, follower, hold: new SpeedHold() };
}

/** One step-steer run: a straight cruise, then the handwheel to `h` (share of full lock, left) at 2 s. */
function stepRun(spec: CarSpec, aids: Setup, h: number, dt: number) {
  const speed = testSpeed(spec);
  const { r, follower, hold } = straight(spec, aids, speed, dt);
  let pedals = { throttle: 0, brake: 0 };
  while (r.t < 2) {
    pedals = hold.update(r.car.speed, speed, dt);
    r.car.controls = { ...pedals, steer: follower.steer(r.car, dt), handbrake: false };
    step(r);
  }
  // Throttle held where it was (ISO 7401).
  r.car.controls = { throttle: pedals.throttle, brake: 0, steer: -h, handbrake: false };
  while (r.t < 6) step(r);
  return r.rec.samples;
}

/**
 * Step steer (ISO 7401): the handwheel steps to the angle that gives `target` g in the steady
 * turn after it (found in three runs), with the throttle held.
 */
export function stepSteer(spec: CarSpec, aids: Setup, target: number, dt = 1 / 120) {
  const speed = testSpeed(spec);
  let h = clamp(((spec.wheelbase * target * gravity) / (speed * speed)) * 1.3 / spec.steer, 0.01, 1);
  let samples: Sample[] = [];
  let ay = 0;
  for (let i = 0; i < 4; i++) {
    samples = stepRun(spec, aids, h, dt);
    ay = mean(samples.filter((s) => s.t > 5).map((s) => s.ay));
    if (i === 3) break;
    h = ay > 0.01 ? clamp((h * target) / ay, 0.005, 1) : Math.min(1, h * 2);
  }
  const ts = samples.map((s) => s.t);
  const road = stepResponse(ts, samples.map((s) => s.roadWheel), samples.map((s) => s.yaw), 2);
  const late = samples.filter((s) => s.t > 5);
  return {
    samples,
    handwheel: h,
    speed,
    ay,
    yawGain: road.gain,
    responseTime: road.responseTime,
    overshoot: road.overshoot,
    keyDelay: road.inputDelay,
    fromKey: road.inputDelay + road.responseTime,
    beta: -deg * mean(late.map((s) => s.beta)),
    /** Yaw rate, deg/s, per degree of handwheel (as a road-wheel angle). */
    sensitivity: road.steady / (h * spec.steer),
  };
}

/**
 * Sine with dwell (FMVSS 126): coasting from the test speed, a 0.7 Hz sine of amplitude `h`
 * (share of full lock), left first, held 0.5 s at its second peak.
 */
export function sineDwell(spec: CarSpec, aids: Setup, h: number, dt = 1 / 120) {
  const speed = testSpeed(spec);
  const { r, follower, hold } = straight(spec, aids, speed, dt);
  while (r.t < 2) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: follower.steer(r.car, dt), handbrake: false };
    step(r);
  }
  const t0 = r.t,
    x0 = r.car.body.position.x;
  const f = 0.7,
    period = 1 / f,
    a = Math.min(1, h);
  const end = t0 + period + 0.5;
  const wheel = (tau: number) =>
    tau < 0.75 * period ? a * Math.sin(2 * Math.PI * f * tau) : tau < 0.75 * period + 0.5 ? -a : tau < period + 0.5 ? a * Math.sin(2 * Math.PI * f * (tau - 0.5)) : 0;
  while (r.t < end + 2) {
    r.car.controls = { throttle: 0, brake: 0, steer: -wheel(r.t - t0), handbrake: false };
    step(r);
  }
  const samples = r.rec.samples.filter((s) => s.t >= t0);
  const ts = samples.map((s) => s.t);
  const yaw = samples.map((s) => s.yaw);
  const sd = sineWithDwell(ts, yaw, end);
  // Left of a car heading north is west (-x).
  const displacement = -(at(ts, samples.map((s) => s.x), t0 + 1.07) - x0);
  const maxBeta = deg * Math.max(...samples.map((s) => Math.abs(s.beta)));
  return { samples, t0, end, amplitude: a, ratio1: sd.ratio1, ratio175: sd.ratio175, displacement, maxBeta };
}

/** Holding full steering at `speed` for 4 s: the cornering the steering gives a player holding the key, g. */
export function fullLock(spec: CarSpec, aids: Setup, speed: number, dt = 1 / 120) {
  const { r, hold } = straight(spec, aids, speed, dt);
  while (r.t < 5) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: r.t > 1 ? -1 : 0, handbrake: false };
    step(r);
  }
  return mean(r.rec.samples.filter((s) => s.t > 4).map((s) => s.ay));
}

export type TurnChange = 'liftOff' | 'powerOn' | 'brakeLight' | 'brakeFull';

/**
 * On the skidpad at `g`, the steering frozen, one change to the pedals: lift off (ISO 9816),
 * floor it, or brake at 0.4 or full pedal (ISO 7975). Results 1 s after the change.
 */
export function turnChange(spec: CarSpec, aids: Setup, g: number, change: TurnChange, dt = 1 / 120) {
  const radius = circleRadius(spec);
  const top = 0.85 * spec.topSpeed;
  const g0 = Math.min(g, (top * top) / (gravity * radius));
  const speed = Math.sqrt(g0 * gravity * radius);
  const { r, follower, hold } = onCircle(spec, aids, speed, dt, radius);
  while (r.t < 7) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: follower.steer(r.car, dt), handbrake: false };
    step(r);
  }
  const tc = r.t;
  const before = r.rec.samples.filter((s) => s.t > tc - 0.5);
  // Was it holding the circle when the pedals changed?
  const settled = r.rec.samples.filter((s) => s.t > tc - 2).every((s) => Math.abs(radiusError(s, radius)) < 0.5);
  const balance = (s: Sample) => deg * (s.slipFront - s.slipRear);
  const yaw0 = mean(before.map((s) => s.yaw)),
    balance0 = mean(before.map(balance)),
    beta0 = mean(before.map((s) => s.beta)),
    ay0 = mean(before.map((s) => s.ay)),
    v0 = mean(before.map((s) => s.speed));
  const steer = r.car.controls.steer;
  const pedals = { liftOff: { throttle: 0, brake: 0 }, powerOn: { throttle: 1, brake: 0 }, brakeLight: { throttle: 0, brake: 0.4 }, brakeFull: { throttle: 0, brake: 1 } }[change];
  r.car.controls = { ...pedals, steer, handbrake: false };
  while (r.t < tc + 1.5) step(r);
  const after = r.rec.samples.filter((s) => s.t > tc + 0.95 && s.t < tc + 1.05);
  const during = r.rec.samples.filter((s) => s.t > tc && s.t <= tc + 1);
  const entryCurve = pathCurvature(before);
  const exitCurve = pathCurvature(after);
  const yaw1 = mean(after.map((s) => s.yaw)),
    balance1 = mean(after.map(balance)),
    beta1 = mean(after.map((s) => s.beta)),
    ay1 = mean(after.map((s) => s.ay)),
    v1 = mean(after.map((s) => s.speed));
  return {
    samples: r.rec.samples.filter((s) => s.t > tc - 1),
    g: g0,
    settled,
    yawRatio: yaw1 / yaw0,
    /** Change in front-minus-rear slip, degrees (positive: more understeer), and in lateral g. */
    balanceChange: balance1 - balance0,
    ayChange: ay1 - ay0,
    /** Change in tail-out sideslip, degrees. */
    betaChange: -deg * (beta1 - beta0),
    // Preserve the original body-frame estimate for historical comparisons.
    pathCurvatureRatio: entryCurve && exitCurve !== null ? exitCurve / entryCurve : null,
    exitSpeed: v1,
    curvatureRatio: ay1 / (v1 * v1) / (ay0 / (v0 * v0)),
    ax: mean(during.map((s) => s.ax)),
    maxBeta: deg * Math.max(...during.map((s) => Math.abs(s.beta))),
  };
}

/** The ISO 3888-2 lanes for a vehicle `width` wide: [start, end, right edge, left edge], y to the left. */
export function elkLanes(width: number): [number, number, number, number][] {
  const w1 = 1.1 * width + 0.25,
    w3 = width + 1,
    w5 = Math.max(3, 1.3 * width + 0.25);
  return [
    [0, 12, -w1 / 2, w1 / 2],
    [25.5, 36.5, w1 / 2 + 1, w1 / 2 + 1 + w3],
    [49, 61, -w1 / 2, -w1 / 2 + w5],
  ];
}

/** One run of the lane change at `kmh`, the driver's path easing `ease` metres into each lane. */
export function laneChangeRun(spec: CarSpec, aids: Setup, kmh: number, ease: number, reach: number, dt = 1 / 120) {
  const lanes = elkLanes(spec.width);
  const mid = (l: [number, number, number, number]) => (l[2] + l[3]) / 2;
  const y1 = mid(lanes[0]),
    y3 = mid(lanes[1]),
    y5 = mid(lanes[2]);
  const jerk = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u));
  const a1 = 12 - ease,
    b1 = 25.5 + ease,
    a2 = 36.5 - ease,
    b2 = 49 + ease;
  const y = (s: number) =>
    s < a1 ? y1 : s < b1 ? y1 + (y3 - y1) * jerk((s - a1) / (b1 - a1)) : s < a2 ? y3 : y3 + (y5 - y3) * jerk((s - a2) / (b2 - a2));
  const pts: [number, number][] = [];
  for (let s = -80; s <= 160; s += 0.25) pts.push([-y(s), -s]);
  const speed = kmh / 3.6;
  const r = rig(spec, aids, proving(spec), 0, 60, 0, speed, dt);
  const follower = new PathFollower(polyline(pts), (v) => Math.max(4, reach * v));
  const hold = new SpeedHold();
  const frontZ = -spec.wheelbase / 2 - spec.cgBehind;
  const nose = frontZ - spec.frontOverhang,
    tail = nose + spec.length;
  const corners = [new V3(-spec.width / 2, 0.3, nose), new V3(spec.width / 2, 0.3, nose), new V3(-spec.width / 2, 0.3, tail), new V3(spec.width / 2, 0.3, tail)];
  let margin = Infinity;
  let maxBeta = 0;
  while (r.t < 20) {
    const s = -r.car.body.position.z;
    const pedals = s < 0 ? hold.update(r.car.speed, speed, dt) : { throttle: 0, brake: 0 };
    r.car.controls = { ...pedals, steer: follower.steer(r.car, dt), handbrake: false };
    const sample = step(r);
    if (s > 0) maxBeta = Math.max(maxBeta, Math.abs(sample.beta));
    for (const c of corners) {
      const p = r.car.toWorld(c);
      const cs = -p.z,
        cy = -p.x;
      for (const l of lanes) if (cs >= l[0] && cs <= l[1]) margin = Math.min(margin, cy - l[2], l[3] - cy);
    }
    if (s > 70 || r.car.speed < 2) break;
  }
  const pass = margin >= 0 && maxBeta * deg < 25 && -r.car.body.position.z > 70;
  return { pass, margin, maxBeta: deg * maxBeta, samples: r.rec.samples };
}

/**
 * ISO 3888-2 (the "elk test"): the fastest clean pass, km/h, rising 4 km/h at a time from 40, then
 * 2 km/h past the last pass. The driver tries a few lines and lookaheads at each speed.
 */
export function laneChange(spec: CarSpec, aids: Setup, dt = 1 / 120) {
  const top = Math.min(130, 0.9 * spec.topSpeed * 3.6);
  const drivers = [-1, 1, 3].flatMap((ease) => [0.3, 0.45, 0.6].map((reach) => ({ ease, reach })));
  const tryAt = (kmh: number) => {
    for (const d of drivers) if (laneChangeRun(spec, aids, kmh, d.ease, d.reach, dt).pass) return d;
    return null;
  };
  let best = 0;
  let driver: { ease: number; reach: number } | null = null;
  for (let kmh = 30; kmh <= top; kmh += 4) {
    const d = tryAt(kmh);
    if (!d) break;
    best = kmh;
    driver = d;
  }
  if (best > 0 && best + 2 <= top) {
    const d = tryAt(best + 2);
    if (d) {
      best += 2;
      driver = d;
    }
  }
  return { kmh: best, driver };
}

export interface Hill {
  grade: number;
  surface: Surface;
  faceted: boolean;
  /** Heading off the fall line, degrees. */
  across?: number;
}

function hillRig(spec: CarSpec, aids: Setup, hill: Hill, speed: number, dt: number) {
  const world = hill.faceted
    ? facetedWorld({ slope: hill.grade, amplitude: 0.35, surface: hill.surface, spec, seed: 7 })
    : proving(spec, { slope: hill.grade, surface: hill.surface });
  // Downhill is +z (south): heading π, turned `across` off the fall line.
  const yaw = Math.PI - ((hill.across ?? 0) * Math.PI) / 180;
  const r = rig(spec, aids, world, 0, 0, yaw, speed, dt);
  const f = r.car.body.forward;
  const flat = Math.hypot(f.x, f.z);
  const line = polyline([
    [-(f.x / flat) * 10, -(f.z / flat) * 10],
    [(f.x / flat) * 600, (f.z / flat) * 600],
  ]);
  return { r, follower: new PathFollower(line, (v) => Math.max(5, 0.7 * v)) };
}

// The synthetic hill line starts 10 m behind the rig. A real trail starts at the rig.
function hillFigures(samples: Sample[], follower: PathFollower, offsets: number[], dt: number, start = 10) {
  const moving = samples.filter((s) => Math.abs(s.speed) > 2);
  return {
    maxBeta: deg * Math.max(0, ...moving.map((s) => Math.abs(s.beta))),
    rmsBeta: deg * rms(moving.map((s) => s.beta)),
    maxYaw: deg * Math.max(0, ...moving.map((s) => Math.abs(s.yaw))),
    rmsYaw: deg * rms(moving.map((s) => s.yaw)),
    drift: Math.max(0, ...offsets.map(Math.abs)),
    /** Wheel-seconds off the ground, per wheel. */
    airTime: (samples.reduce((sum, s) => sum + s.wheelsOff, 0) * dt) / 4,
    distance: follower.along - start,
  };
}

/** Braking fully straight down (or across) a hill from 12 m/s, the driver keeping to the line. */
export function downhillBrake(spec: CarSpec, aids: Setup, hill: Hill, dt = 1 / 120) {
  const { r, follower } = hillRig(spec, aids, hill, 12, dt);
  const offsets: number[] = [];
  let still = 0, minUp = 1;
  while (r.t < 12 && still < 0.5) {
    r.car.controls = { throttle: 0, brake: 1, steer: follower.steer(r.car, dt), handbrake: false };
    const s = step(r);
    offsets.push(follower.offset);
    minUp = Math.min(minUp, r.car.body.up.y);
    const speed = spec.bike ? r.car.body.velocity.length() : Math.abs(s.speed);
    still = speed < 0.3 ? still + dt : 0;
  }
  return { ...hillFigures(r.rec.samples, follower, offsets, dt), minUp, stopped: still >= 0.5, samples: r.rec.samples };
}

/** Riding down a hill holding `speed` on the brakes for `seconds`, the driver keeping to the line. */
export function downhillHold(spec: CarSpec, aids: Setup, hill: Hill, speed = 10, seconds = 8, dt = 1 / 120) {
  const { r, follower } = hillRig(spec, aids, hill, speed, dt);
  const hold = new SpeedHold(0.6, 0.6);
  const offsets: number[] = [];
  while (r.t < seconds) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: follower.steer(r.car, dt), handbrake: false };
    step(r);
    offsets.push(follower.offset);
  }
  return { ...hillFigures(r.rec.samples, follower, offsets, dt), samples: r.rec.samples };
}

/**
 * Down a real trail: the driver follows `points` holding `speed` on the brakes and throttle.
 * Results: how far it slid (sideslip), how fast it swung, how far it strayed off the line, how
 * long its wheels were off the ground, and whether it got to the bottom.
 */
export function trailRun(spec: CarSpec, aids: Setup, world: PhysicsWorld, points: [number, number][], speed: number, dt = 1 / 120, coast = false) {
  const [x0, z0] = points[0],
    [x1, z1] = points[Math.min(3, points.length - 1)];
  const r = rig(spec, aids, world, x0, z0, Math.atan2(-(x1 - x0), -(z1 - z0)), speed, dt, !!spec.bike);
  const path = polyline(points);
  const follower = new PathFollower(path, (v) => Math.max(4, 0.6 * v));
  const hold = new SpeedHold(0.6, 0.6);
  const offsets: number[] = [];
  let sliding = 0;
  while (r.t < (path.length / speed) * 2.5 && follower.along < path.length - 3) {
    r.car.controls = { ...hold.update(r.car.speed, speed, dt), steer: follower.steer(r.car, dt), handbrake: false };
    if (coast) r.car.controls.brake = 0;
    const s = step(r);
    offsets.push(follower.offset);
    if (Math.abs(s.speed) > 2 && Math.abs(s.beta) > 5 / deg) sliding += dt;
    if (Math.abs(follower.offset) > 6) break;
  }
  return {
    ...hillFigures(r.rec.samples, follower, offsets, dt, 0),
    /** Seconds with the tail more than 5° out of line. */
    sliding,
    elapsed: r.t,
    meanSpeed: mean(r.rec.samples.map(s => s.speed)),
    progress: follower.along / r.t,
    finished: follower.along >= path.length - 3,
    samples: r.rec.samples,
  };
}
