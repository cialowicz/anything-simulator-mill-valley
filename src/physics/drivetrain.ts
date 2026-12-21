// Independent wheel rotation. All wheels see the same frozen chassis and
// terrain state. Only the accepted solution applies impulses or advances phase.
import type { CarSpec } from '../gameplay/vehicles';
import { clamp, V3 } from './math';
import { gravity, type RigidBody } from './rigid-body';
import type { Wheel } from './vehicle';
import {
  couplingDissipates, slipTune, solveBikeWheel, solveWheel, splitTorque,
  type Differential, type RotationInput, type RotationResult,
} from './wheel-rotation';

export interface RotationProfile {
  /** Effective inertia per wheel including reflected driveline inertia, kg m². */
  inertia: number;
  /** Share of axle torque transmitted to the sprung body as pitch. */
  reaction?: number;
  /** Ramp the pitch reaction from zero at light throttle to full under power. */
  progressiveReaction?: boolean;
  /** Extra pressure release as a lightly loaded rear tire slides on loose ground. */
  looseRearReserve?: boolean;
  /** First upshift in m/s and pull in g after shifting. Assisted cars can
   * use a shorter gear in slow bends and meter drive in fast ones. */
  upshift?: { speed: number; pull: number; cornerPull?: number; fastCornerPull?: number };
  /** Linked bike brakes ease pressure as rear lateral slip rises. */
  bikeRearReserve?: number;
  frontDiff?: Differential;
  rearDiff?: Differential;
  slide?: 'power' | 'loose';
  /** Dry pavement ESC onset in radians. Power can override normal onset
   * while cornering. Lateral speed (m/s) sets a minimum for the handbrake tune as the car slows. */
  escOnset?: { normal?: number; power?: number; slide: number; lateralSpeed?: number };
}

/** Last accepted contact. Torques in N m, tire forces in N. */
export class WheelRotation {
  u = 0;
  v = 0;
  entryRatio: number | null = null;
  ratio: number | null = null;
  peak = 0;
  fx = 0;
  fy = 0;
  dx = 0;
  dy = 0;
  requestedDrive = 0;
  drive = 0;
  transfer = 0;
  requestedBrake = 0;
  brake = 0;
  rolling = 0;
  requestedRolling = 0;
  abs = 0;
  tc = 0;
  esc = 0;
  deliveredEsc = 0;
  constructor(readonly inertia: number) {}
}

interface Demand {
  drive: number;
  brake: number;
  locked: boolean;
  grip: number;
  esc: number;
  cut: number;
  traction: boolean;
  /** Wheelspin the traction control allows, as a multiple of the usual. */
  wheelspin?: number;
}

interface Contact extends RotationInput {
  wheel: Wheel;
  state: WheelRotation;
  forward: V3;
  right: V3;
  demand: Demand;
  result?: RotationResult;
  hold: boolean;
  service: boolean;
  tread?: CarSpec['tread'];
  transfer: number;
}

function measure(w: Wheel, demand: Demand, body: RigidBody, dt: number, seed: boolean, service: boolean, tread?: CarSpec['tread']): Contact {
  const state = w.rotation!;
  const heading = body.orientation.rotate(new V3(Math.sin(w.steer), 0, -Math.cos(w.steer)));
  const forward = heading.reject(w.normal).normalize();
  const right = forward.cross(w.normal);
  const hub = body.pointVelocity(w.center);
  const u = hub.dot(forward), v = hub.dot(right) * w.sideShare, radius = w.radius;
  if (seed) w.rate = demand.locked ? 0 : u / radius;
  const limit = w.physical!.grip(demand.grip * w.surfaceGrip, w.load);
  w.physicalPeak = w.physical!.peakSlip(w.peakSlip, w.load);
  const tune = slipTune(w.surface, w.wetness, w.snow, tread);
  const speed = Math.abs(u);
  if (state.u * u < 0 || !limit || demand.locked) state.abs = state.tc = 0;
  state.u = u;
  state.v = v;
  state.entryRatio = limit > 0 ? (radius * w.rate - u) / Math.max(speed, 1) : null;
  state.peak = tune.peak;
  state.esc = demand.esc * radius;
  state.requestedBrake = demand.brake * radius;
  // At walking pace the driver can change gear before the hub reverses.
  if (state.requestedDrive * demand.drive < 0) state.tc = 0;
  state.requestedDrive = demand.drive * radius;
  state.requestedRolling = w.rollingDrag(speed) * w.load * radius * Math.min(1, speed / 0.3);
  const braking = service || demand.esc > 0;
  const hold = service && limit > 0 && !demand.drive && speed < 0.3 && Math.abs(v) < 0.3 && Math.abs(w.rate * radius) < 0.3;
  return {
    wheel: w, state, demand, tread, forward, right, u, v, radius, dt, limit, braking, hold, service, transfer: 0,
    tune, peakSlip: w.physicalPeak, dig: w.digging, rate: w.rate, inertia: state.inertia,
    wetness: w.surface === 'pavement' && !w.snow ? w.wetness : 0,
    drive: 0, brake: state.requestedBrake, rolling: state.requestedRolling,
    maxBrakeForce: braking && speed < 1 ? w.load / gravity * speed / dt : undefined,
  };
}

// Predict the shaft torque at peak slip before the controller has a usable
// observation. The lateral velocity and local grip can change in a single tick.
function peakTorque(c: Contact, braking: boolean) {
  const angle = Math.atan2(c.v, Math.max(1, Math.abs(c.u)));
  const cross = (braking ? 0.65 : 0.45) * angle / c.peakSlip;
  return c.radius * c.limit * (braking ? 1 + c.dig : 1) / Math.sqrt(1 + cross * cross);
}

function regulate(cut: number, slip: number, high: number, low: number, reduce: number, restore: number, dt: number) {
  return clamp(cut + (slip > high ? dt / reduce : slip < low ? -dt / restore : 0), 0, 1);
}

function abs(c: Contact, profile: RotationProfile) {
  const { state, brake } = c;
  if (!c.braking || !brake || c.demand.locked || !c.limit || Math.abs(c.u) < 1) {
    state.abs = 0;
    return;
  }
  const use = -Math.sign(c.u) * state.entryRatio! / state.peak;
  const feedback = regulate(state.abs, use, 1.05, 0.8, 0.04, 0.12, c.dt);
  const prediction = 1 - Math.max(0, 0.98 * peakTorque(c, true) - c.rolling) / brake;
  state.abs = Math.max(prediction, feedback) * Math.min(1, (Math.abs(c.u) - 1) / 2);
  c.brake *= 1 - state.abs;
  // On a loose descent keep the tires steerable as material piles up.
  // Bleed service pressure in proportion to lateral slip. Leave a
  // stability-only request and the idle pedal alone.
  if (c.dig && c.service) {
    const use = Math.atan2(c.v, Math.max(Math.abs(c.u), 1)) / c.peakSlip;
    // Leave space for rear lateral force on a downhill bend. The fronts can
    // continue to do most of the slowing, even on a front-heavy road car.
    const cross = profile.looseRearReserve ? (c.wheel.front ? 0.65 : 2.5)
      : c.tread === 'street' ? 0.85 : c.tread === 'performance' ? 0.9 : 0.65;
    c.brake /= Math.hypot(1, cross * use);
  }
}

function reserve(c: Contact) {
  const w = c.wheel;
  if (w.front || w.snow || w.surface === 'pavement' || !w.wetness) return 1;
  const slip = Math.atan2(c.v, Math.max(1, Math.abs(c.u)));
  return 1 - 0.8 * w.wetness * Math.min(1, 1.5 * Math.abs(slip) / c.peakSlip);
}

function traction(a: Contact, b: Contact, slide: number) {
  const { requestedDrive } = a.state;
  if (!requestedDrive || !a.demand.traction || a.demand.locked || !(a.limit || b.limit)) return 0;
  const direction = Math.sign(requestedDrive);
  const use = (c: Contact) => direction * (c.state.entryRatio ?? 0) / c.state.peak;
  const slip = Math.max(use(a), use(b));
  const spin = a.demand.wheelspin ?? 1;
  const feedback = regulate(Math.max(a.state.tc, b.state.tc), slip,
    (1.05 + 0.55 * slide) * spin, (0.85 + 0.45 * slide) * spin, 0.06, 0.25, a.dt);
  const grip = (peakTorque(a, false) * reserve(a) + peakTorque(b, false) * reserve(b)) / 2;
  // Drive torque must overcome the rolling and idle torques before the
  // patch can push. On sand these can consume half the axle's grip.
  const resistance = (a.brake + b.brake + a.rolling + b.rolling) / 2;
  const prediction = 1 - ((0.97 + slide * 0.15) * spin * grip + resistance) / Math.abs(requestedDrive);
  return Math.max(prediction, feedback);
}

// At walking pace support gravity along the road and damp the remaining
// hub motion. Check grip per patch and brake torque per physical wheel.
function staticContact(c: Contact): RotationResult | undefined {
  const { wheel: w, forward, right, u, v, limit, radius, dt } = c;
  if (!limit) {
    // Even the unloaded half of a bike wheel contributes shaft inertia.
    return { fx: 0, fy: 0, brake: c.inertia * c.rate / dt, rolling: 0, dx: 0, dy: 0, slip: 0, ratio: null, rate: 0 };
  }
  const normal = Math.max(0.2, w.normal.y);
  const stop = w.load / (gravity * Math.max(0.04, dt));
  const fx = w.load * forward.y / normal - u * stop;
  const fy = w.load * right.y / normal - v * stop;
  const brake = c.inertia * c.rate / dt - radius * fx;
  if (fx * fx + fy * fy > limit * limit) return;
  return { fx, fy, brake, rolling: 0, dx: limit, dy: limit, slip: Math.atan2(v, 1), ratio: -u, rate: 0 };
}

function solve(c: Contact): RotationResult {
  if (c.demand.locked) {
    const dx = c.limit * (1 + c.dig);
    const factor = -0.85 * dx / Math.max(0.5, Math.hypot(c.u, c.v));
    const speed = Math.max(1, Math.abs(c.u));
    return {
      fx: c.u * factor, fy: c.v * factor, dx, dy: dx, rate: 0, slip: Math.atan2(c.v, speed),
      ratio: dx ? -c.u / speed : null, rolling: 0, brake: c.inertia * c.rate / c.dt - c.radius * c.u * factor,
    };
  }
  if (c.hold) {
    const stopped = staticContact(c);
    if (stopped && Math.abs(stopped.brake) <= c.brake) return stopped;
  }
  return solveWheel(c);
}

function apply(body: RigidBody, c: Contact, reaction: number) {
  const { state, wheel: w, demand, radius } = c;
  const out = c.result!;
  const { fx, fy, dx, dy, ratio, brake, rolling, rate, slip } = out;
  state.fx = fx;
  state.fy = fy;
  state.dx = dx;
  state.dy = dy;
  state.ratio = ratio;
  state.drive = c.drive;
  state.transfer = c.transfer;
  state.brake = brake;
  state.rolling = rolling;
  w.rate = rate;
  w.spin = (w.spin + (demand.locked ? 0 : (c.rate + rate) * 0.5 * c.dt)) % (2 * Math.PI);
  if (dx > 0) {
    const spin = Math.abs(rate * radius - c.u);
    const speed = Math.hypot(c.u, c.v);
    w.slide = demand.locked ? speed : Math.max(spin, Math.abs(c.v));
    w.skidding = demand.locked ? speed > 2 :
      (Math.abs(slip) > 1.05 * w.physicalPeak && speed > 3) || (Math.abs(ratio!) > state.peak && spin >= 3);
  }
  const request = demand.brake - demand.esc;
  const linked = w.physical?.linkedBrake !== undefined;
  const opposing = c.u * fx < 0 && !demand.locked ? Math.min(Math.abs(fx), Math.abs(brake) / radius) : 0;
  state.deliveredEsc = demand.brake ? opposing * demand.esc / demand.brake : 0;
  if (w.patch) {
    w.patch.slip = slip;
    w.patch.limit = Math.max(dx, dy);
    w.patch.longitudinal = fx;
    w.patch.lateral = Math.abs(fy);
    w.patch.requestedBrake = request;
    // A bike has no separate outside-wheel ESC contribution.
    w.patch.deliveredBrake = linked ? Math.min(request, opposing) : demand.brake ? opposing * request / demand.brake : 0;
  }
  // Axle wind-up pitches the body back under power. The suspension takes
  // the remainder. Keep this independent of service-brake pitch.
  if (c.drive && reaction && w.load) body.applyTorque(c.right.scale(reaction * c.drive));
  if (w.brakeDrop && opposing) body.applyTorque(c.right.scale(w.brakeDrop * Math.sign(fx) * opposing));
  // The rider braces low and rearward under braking, as on the original
  // linked brakes. Offset part of the pitch moment at each contact.
  if (linked && fx < 0 && c.u > 0) body.applyLocalTorque(new V3(0.55 * fx * w.rest.y, 0, 0));
  if (w.load) body.applyForce(w.normal.scale(w.load).addScaled(c.forward, fx).addScaled(c.right, fy), w.center);
}

class Axle {
  torque = 0;
  constructor(readonly left: Contact, readonly right: Contact, readonly kind: Differential, top: number, slide: number) {
    const { demand, state } = left;
    const cut = traction(left, right, slide);
    left.state.tc = right.state.tc = cut;
    if (demand.locked) return;
    const tread = Math.max(Math.abs(left.rate), Math.abs(right.rate)) * left.radius;
    const guard = clamp((1.35 - tread / top) * 10, 0, 1);
    this.torque = 2 * state.requestedDrive * (1 - Math.max(cut, demand.cut)) * guard;
  }

  /** Return positive shaft power before differential losses. */
  solve(scale: number) {
    const a = this.left, b = this.right, torque = this.torque * scale;
    const split = splitTorque(this.kind, torque, a.rate, b.rate, a.inertia, b.inertia, a.dt);
    a.drive = split.left;
    b.drive = split.right;
    a.transfer = -split.transfer;
    b.transfer = split.transfer;
    a.result = solve(a);
    b.result = solve(b);
    if (!couplingDissipates(split.transfer, a.rate - b.rate, a.result.rate - b.result.rate)) {
      a.drive = b.drive = torque / 2;
      a.transfer = b.transfer = 0;
      a.result = solve(a);
      b.result = solve(b);
    }
    return (Math.max(0, torque * (a.rate + a.result.rate)) + Math.max(0, torque * (b.rate + b.result.rate))) / 4;
  }
}

/** One physical bike wheel. Each sample carries its own road reaction and
 * half the shaft inertia. The rider has one brake and one slip observation. */
class BikeWheel {
  torque = 0;

  constructor(readonly a: Contact, readonly b: Contact, top: number, seed: boolean, rearReserve: number) {
    const load = a.wheel.load + b.wheel.load;
    const share = load ? a.wheel.load / load : 0.5;
    const mean = (x: number, y: number) => share * x + (1 - share) * y;
    if (seed) {
      a.rate = b.rate = mean(a.rate, b.rate);
      for (const c of [a, b]) c.state.entryRatio = c.limit ? (c.radius * c.rate - c.u) / Math.max(Math.abs(c.u), 1) : null;
    }
    // The pedal requests pressure in proportion to tire load. When the
    // whole wheel is in the air it can still be slowed mechanically.
    for (const c of [a, b]) {
      const tire = c.wheel.physical!;
      c.demand.brake *= tire.linkedBrake! * (load ? c.wheel.load : tire.nominal);
      c.brake = c.state.requestedBrake = c.radius * c.demand.brake;
    }

    const speed = mean(a.u, b.u);
    const ratio = mean((a.state.entryRatio ?? 0) / a.state.peak, (b.state.entryRatio ?? 0) / b.state.peak);
    const brake = a.brake + b.brake;
    const rolling = a.rolling + b.rolling;
    let release = 0;
    if (brake && a.service && load && !a.demand.locked && Math.abs(speed) > 1) {
      const use = -Math.sign(speed) * ratio;
      const feedback = regulate(Math.max(a.state.abs, b.state.abs), use, 1.05, 0.8, 0.04, 0.12, a.dt);
      const available = 0.92 * (peakTorque(a, true) + peakTorque(b, true));
      const prediction = 1 - Math.max(0, available - rolling) / brake;
      // A lightly loaded rear wheel needs room to follow the front
      // through a turn on the brakes, particularly on steep trails.
      const slip = (c: Contact) => Math.atan2(c.v, Math.max(1, Math.abs(c.u))) / c.peakSlip;
      const reserve = a.wheel.front ? 0.65 : rearReserve;
      const turn = 1 - 1 / Math.hypot(1, reserve * mean(slip(a), slip(b)));
      release = Math.max(turn, feedback, prediction) * Math.min(1, (Math.abs(speed) - 1) / 2);
    }
    a.state.abs = b.state.abs = release;
    a.brake *= 1 - release;
    b.brake *= 1 - release;

    const drive = a.state.requestedDrive + b.state.requestedDrive;
    let tc = 0;
    if (drive && a.demand.traction && !a.demand.locked && load) {
      const feedback = regulate(Math.max(a.state.tc, b.state.tc), Math.sign(drive) * ratio, 1.05, 0.85, 0.06, 0.25, a.dt);
      const available = 0.97 * (peakTorque(a, false) + peakTorque(b, false));
      tc = Math.max(feedback, 1 - (available + rolling + a.brake + b.brake) / Math.abs(drive));
    }
    a.state.tc = b.state.tc = tc;
    const guard = clamp((1.35 - Math.abs(a.rate) * a.radius / top) * 10, 0, 1);
    if (!a.demand.locked) this.torque = drive * (1 - Math.max(tc, a.demand.cut)) * guard;
  }

  solve(scale: number) {
    const { a, b } = this;
    if (a.demand.locked) {
      a.result = solve(a);
      b.result = solve(b);
      return 0;
    }
    const torque = this.torque * scale;
    a.drive = b.drive = torque / 2;
    if ((a.limit || b.limit) && (a.hold || !a.limit) && (b.hold || !b.limit)) {
      const x = staticContact(a), y = staticContact(b);
      const available = a.brake + b.brake;
      if (x && y && available && Math.abs(x.brake + y.brake) <= available) {
        const pressure = (x.brake + y.brake) / available;
        x.brake = a.brake ? a.brake * pressure : 0;
        y.brake = b.brake ? b.brake * pressure : 0;
        a.result = x;
        b.result = y;
        return 0;
      }
    }
    [a.result, b.result] = solveBikeWheel(a, b);
    return Math.max(0, torque * (a.rate + a.result.rate) / 2);
  }
}

export class Drivetrain {
  private seed = true;
  private readonly wheels: Wheel[];
  private readonly bike: boolean;

  get needsSeed() { return this.seed; }

  constructor(wheels: Wheel[], readonly profile: RotationProfile, readonly top: number, readonly tread?: CarSpec['tread']) {
    // Store a canonical axle order even if the vehicle's traversal order changes.
    this.wheels = [...wheels].sort((a, b) => Number(b.front) - Number(a.front) || a.side - b.side);
    this.bike = this.wheels[0].physical?.linkedBrake !== undefined;
    this.reset();
  }

  reset() {
    this.seed = true;
    for (const w of this.wheels) {
      w.rate = w.spin = w.slide = 0;
      w.skidding = false;
      if (w.patch) {
        w.patch.longitudinal = w.patch.lateral = w.patch.limit = w.patch.slip = 0;
        w.patch.deliveredBrake = w.patch.requestedBrake = 0;
      }
      // Each half of a bike tire accounts for half the wheel's inertia.
      w.rotation = new WheelRotation(this.bike ? this.profile.inertia / 2 : this.profile.inertia);
    }
  }

  step(body: RigidBody, dt: number, input: (w: Wheel) => Demand, service: boolean, watts: number, slide: number, bias: number) {
    const contacts = this.wheels.map(w => measure(w, input(w), body, dt, this.seed, service, this.tread));
    const seed = this.seed;
    this.seed = false;
    let front: Axle | BikeWheel, rear: Axle | BikeWheel;
    if (this.bike) {
      const reserve = this.profile.bikeRearReserve ?? 1.5;
      front = new BikeWheel(contacts[0], contacts[1], this.top, seed, reserve);
      rear = new BikeWheel(contacts[2], contacts[3], this.top, seed, reserve);
    } else {
      for (const c of contacts) abs(c, this.profile);
      front = new Axle(contacts[0], contacts[1], this.profile.frontDiff ?? 'open', this.top, 0);
      rear = new Axle(contacts[2], contacts[3], this.profile.rearDiff ?? 'open', this.top, slide);
    }
    // Only rescale driven axles. Never redistribute an unused share, including
    // the missing rear share while an AWD car has its parking brake set.
    let power = front.solve(1) + rear.solve(1);
    if (power > watts) {
      let scale = watts / power;
      for (let i = 0; i < 2; i++) {
        power = (front.torque ? front.solve(scale) : 0) + (rear.torque ? rear.solve(scale) : 0);
        if (power <= watts + 1e-6) break;
        scale *= watts / power;
      }
      if (power > watts + 1e-6) {
        if (front.torque) front.solve(0);
        if (rear.torque) rear.solve(0);
      }
    }
    for (const c of contacts) apply(body, c, (this.profile.reaction ?? 0) * bias);
  }
}
