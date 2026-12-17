// Controlled riding exercises and axle diagnostics for spec 68.
import type { CarSpec } from '../gameplay/vehicles';
import { Quat, V3 } from '../physics/math';
import { flatWorld } from '../physics/world';
import type { Setup } from './aids';
import { PathFollower, SpeedHold, polyline } from './driver';
import { rig, step } from './maneuvers';
import type { Sample } from './telemetry';

const deg = 180 / Math.PI;
const degrees = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle)) * deg;

function axle(s: Sample, front: boolean) {
  const wheels = s.wheels.filter((w) => w.front === front);
  const load = wheels.reduce((sum, w) => sum + w.load, 0);
  return {
    load,
    slip: load ? (deg * wheels.reduce((sum, w) => sum + w.load * (w.slip ?? 0), 0)) / load : null,
    requested: wheels.reduce((sum, w) => sum + w.requestedBrake, 0),
    delivered: wheels.reduce((sum, w) => sum + w.deliveredBrake, 0),
    reserve: wheels.reduce((sum, w) => sum + w.lateralReserve, 0),
    rise: Math.max(...wheels.map((w) => w.rise)),
  };
}

function snapshot(s: Sample) {
  return {
    t: s.t,
    speed: s.speed,
    pitch: s.pitch * deg,
    yawRate: s.yaw * deg,
    brake: s.brake,
    throttle: s.throttle,
    heading: s.heading * deg,
    slip: s.beta * deg,
    impact: s.impact,
    front: axle(s, true),
    rear: axle(s, false),
  };
}

/** Conditions at slide onset and during the preceding half second. */
export function slideTrace(samples: Sample[]) {
  const i = samples.findIndex((s) => Math.abs(s.speed) > 2 && Math.abs(s.beta) * deg > 5);
  if (i < 0) return null;
  const s = samples[i],
    dt = samples[0].t;
  const recent = samples.slice(Math.max(0, i - Math.round(0.5 / dt) + 1), i + 1);
  const air = (front: boolean) => dt * recent.filter((a) => !axle(a, front).load).length;
  recent.reverse();
  const braking = recent.find((a) => a.brake > 0.02);
  return {
    onset: snapshot(s),
    frontAir: air(true),
    rearAir: air(false),
    impactTime: recent.find((a) => a.impact > 0)?.t ?? null,
    braking: braking ? snapshot(braking) : null,
  };
}

export function landing(spec: CarSpec, mode: Setup, pitch: number) {
  const r = rig(spec, mode, flatWorld({ surface: 'dirt' }), 0, 0, 0, 10, 1 / 120, true);
  const b = r.car.body;
  b.orientation = Quat.fromYawPitchRoll(0, pitch / deg);
  const low = Math.min(...r.car.wheels.map((w) => b.toWorld(w.rest.addScaled(new V3(0, 1, 0), -w.preload)).y - w.radius));
  b.position.y += 0.15 - low;
  b.velocity = new V3(0, -1, -10);
  let front = Infinity,
    rear = Infinity,
    relaunch = false;
  const contacts = [];
  let yaw = 0;
  while (r.t < Math.min(front, rear) + 1 && r.t < 2) {
    const s = step(r);
    yaw += s.yaw * deg * r.dt;
    const f = axle(s, true).load,
      back = axle(s, false).load;
    if ((f && !isFinite(front)) || (back && !isFinite(rear))) contacts.push(snapshot(s));
    if (f) front = Math.min(front, r.t);
    if (back) rear = Math.min(rear, r.t);
    if (r.t > Math.max(front, rear) && s.wheelsOff === 4) relaunch = true;
  }
  const end = r.rec.samples.at(-1)!;
  return {
    pitch,
    front,
    rear,
    contacts,
    relaunch,
    yaw,
    heading: end.heading * deg,
    speed: end.speed,
    recovery: snapshot(end),
    peakRise: [true, false].map((f) => Math.max(...r.rec.samples.map((s) => axle(s, f).rise))),
  };
}

export function rideBends(spec: CarSpec, mode: Setup, kind: 'linked' | 'power' | 'coast', sign = 1) {
  const linked = kind === 'linked',
    speed = linked ? 8 : 5;
  const points: [number, number][] = [[0, 0]];
  let angle = 0,
    x = 0,
    z = 0;
  function segment(length: number, turn = 0) {
    const n = Math.ceil(length / 0.2);
    for (let i = 0; i < n; i++) {
      angle += turn / (2 * n);
      x += (Math.sin(angle) * length) / n;
      z += (Math.cos(angle) * length) / n;
      points.push([x, z]);
      angle += turn / (2 * n);
    }
  }
  const arc = linked ? (18 * Math.PI) / 4 : (7 * Math.PI) / 2;
  segment(arc, sign * (linked ? Math.PI / 4 : Math.PI / 2));
  if (linked) {
    segment(4);
    segment(arc, (-sign * Math.PI) / 4);
  }
  const straight = linked ? 2 * arc + 4 : arc;
  segment(35);
  const follower = new PathFollower(polyline(points)),
    hold = new SpeedHold(0.6, 0.6);
  const r = rig(spec, mode, flatWorld({ surface: 'dirt', slope: linked ? 0.1 : 0 }), 0, 0, Math.PI, speed, 1 / 120, true);
  let exit = Infinity,
    drift = 0,
    exitSlip = 0,
    firstTurn = 0,
    peakSlip = 0,
    lastSlide = 0,
    minSpeed = speed;
  const events = [];
  while (r.t < 12) {
    const steer = follower.steer(r.car, r.dt);
    if (follower.along >= straight) exit = Math.min(exit, r.t);
    const pedals = hold.update(r.car.speed, speed, r.dt);
    if (linked && r.t < 0.3) {
      pedals.throttle = 0;
      pedals.brake = Math.max(0.25, pedals.brake);
    }
    if (!linked && follower.along >= (arc * 5) / 6) {
      pedals.throttle = kind === 'power' ? 0.5 : 0;
      pedals.brake = 0;
    }
    r.car.controls = { ...pedals, steer, handbrake: false };
    const s = step(r);
    if (follower.along <= arc) firstTurn = degrees(s.heading - Math.PI);
    const slip = Math.abs(s.beta) * deg;
    drift = Math.max(drift, Math.abs(follower.offset));
    minSpeed = Math.min(minSpeed, s.speed);
    peakSlip = Math.max(peakSlip, slip);
    if (slip >= 5) lastSlide = r.t;
    if (!events.length || (events.length === 1 && follower.along >= arc / 2) || (events.length === 2 && isFinite(exit))) {
      events.push(snapshot(s));
    }
    if (linked ? follower.along >= straight + 10 : r.t - exit >= 1) exitSlip = Math.max(exitSlip, slip);
    if (linked ? follower.along >= straight + 15 : r.t - exit >= 1) break;
  }
  const end = r.rec.samples.at(-1)!;
  events.push(snapshot(end));
  return {
    kind,
    sign,
    finished: r.t < 12,
    firstTurn,
    secondTurn: degrees(end.heading - Math.PI) - firstTurn,
    drift,
    exitSlip,
    minSpeed,
    speed: end.speed,
    peakSlip,
    recovery: Math.max(0, lastSlide - exit),
    events,
  };
}
