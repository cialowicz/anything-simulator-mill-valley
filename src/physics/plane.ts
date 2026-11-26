import type { PlaneSpec } from '../gameplay/vehicles';
import { Quat, V3, approach, clamp, degrees } from './math';
import { gravity } from './rigid-body';
import { Vehicle, Wheel } from './vehicle';
import type { PhysicsWorld } from './world';

const air = 1.225;
const water = 1000;

/** How seaplane floats behave in the water. */
export const floatRules = {
  /** Samples along each float's keel. */
  samples: 8,
  /** Share of a float's box (width × depth × length) that displaces water. */
  fullness: 0.6,
  /** Heave damping as a share of critical. */
  heaveDamping: 0.6,
  /** The drag hump peaks at this share of the stall speed, then the floats plane on the step. */
  hump: 0.4,
  /**
   * Past the hump the floats ride on their steps, just behind the center of gravity: the
   * water's support gathers there (up to this share), so the elevator can raise the nose.
   */
  onStep: 0.85,
  /** Nose down this far, the bows have dug in and the floats no longer ride on their steps. */
  bowDig: 2 * (Math.PI / 180),
  /** Where the steps are, along z in the model frame: under the center of gravity. */
  stepZ: 0,
  /** Water resistance per unit of weight the water carries: at rest-ish, at the hump, and planing. */
  resistance: { low: 0.03, hump: 0.18, planing: 0.06 },
  /** Water rudders: yaw rate at full steer (rad/s), and the speeds over which they fade out. */
  rudderRate: 0.6,
  rudderFade: [8, 16] as [number, number],
  /** Landing on the water faster than this many times the stall speed crashes. */
  tooFast: 1.9,
  /** Touching down this far nose-down digs the floats in. */
  noseDown: 5 * (Math.PI / 180),
};

export interface PlaneControls {
  /** Throttle setting 0–1. The engine follows it with some lag. */
  throttle: number;
  /** -1…1: nose down…nose up. */
  pitch: number;
  /** -1…1: roll left…roll right. */
  roll: number;
  /** -1…1: nose left…nose right. */
  yaw: number;
  /** -1…1: nose-wheel steering on the ground. */
  steer: number;
  /** 0–1 wheel brakes. */
  brake: number;
}

export class Plane extends Vehicle {
  controls: PlaneControls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
  /** Actual engine output 0–1. */
  engine = 0;
  airborne = false;
  landed = false;
  crashed = false;
  crashReason = '';
  stalled = false;
  angleOfAttack = 0;
  /** Height of the wheels above the ground under the aircraft. */
  clearance = 0;
  /** Seconds without wheel contact while above the ground. */
  private looseTime = 0;
  /** A floatplane with its floats in the water. */
  afloat = false;
  /** Why it crashes when the hull (not the gear) touches down in the air. */
  protected strikeReason = 'Hit the ground with a wing or the tail';
  /** Where a floatplane floats at rest: how deep its keels sit. */
  readonly draft: number;
  private readonly stallAngle: number;
  /** Speed where the wing at maximum lift carries the weight. */
  readonly stallSpeed: number;
  private readonly rollRate: number;

  constructor(readonly spec: PlaneSpec) {
    super(
      spec.mass,
      new V3(
        spec.mass * (spec.length * 0.16) ** 2,
        spec.mass * ((spec.length * 0.16) ** 2 + (spec.wingspan * 0.11) ** 2),
        spec.mass * (spec.wingspan * 0.11) ** 2,
      ),
      spec.cgHeight,
    );
    const [nose, left] = spec.gear;
    const noseShare = left[2] / (left[2] - nose[2]);
    spec.gear.forEach((g, i) => {
      const share = spec.pads ? 1 / spec.gear.length : i === 0 ? noseShare : (1 - noseShare) / 2;
      this.wheels.push(
        new Wheel(
          {
            position: new V3(g[0], spec.wheelRadius, g[2]),
            radius: spec.wheelRadius,
            // Skid shoes and float keels are stiff; wheels ride on oleo struts.
            travel: spec.pads ? 0.05 : 0.14,
            load: spec.mass * gravity * share,
            springHz: spec.pads ? 3 : 2.2,
            dampingRatio: spec.pads ? 0.7 : 0.55,
            front: !spec.pads && i === 0,
          },
          spec.cgHeight,
        ),
      );
    });
    const noseZ = spec.propeller && !spec.propellers ? spec.propeller[2] - 0.15 : -spec.length / 2;
    const tailZ = noseZ + spec.length;
    const tailBottom = spec.cgHeight * 1.05;
    this.hull = [
      new V3(0, spec.cgHeight * 0.75, noseZ),
      new V3(0, spec.height, tailZ - 0.4),
      new V3(0, tailBottom, tailZ - 0.2),
      new V3(-spec.wingspan / 2, spec.wingHeight, 0.2),
      new V3(spec.wingspan / 2, spec.wingHeight, 0.2),
      new V3(0, spec.cgHeight * 0.45, noseZ * 0.4),
      new V3(0, spec.cgHeight * 0.55, tailZ * 0.4),
    ];
    if (spec.fuselageRadius) {
      // A big airplane: circles along the whole fuselage, and wings solid only at wing height
      // (down to the engine nacelles), so cars pass beneath them.
      const radius = spec.fuselageRadius;
      const count = Math.ceil((spec.length - 2 * radius) / radius) + 1;
      for (let i = 0; i < count; i++) {
        const z = noseZ + radius + ((spec.length - 2 * radius) * i) / (count - 1);
        // Behind a cargo hold's ramp, the fuselage is the tail boom overhead: cars drive under it.
        const boom = spec.hold && z - radius * 0.5 > spec.hold.back;
        this.circles.push(boom ? { x: 0, z, radius, y0: 3.3, y1: spec.height } : { x: 0, z, radius });
      }
      for (const side of [-1, 1])
        for (let x = radius + 1.2; x < spec.wingspan / 2; x += 2.4)
          this.circles.push({ x: side * x, z: -1, radius: 1.4, y0: spec.wingHeight - 1.8, y1: spec.wingHeight + 0.6 });
    } else {
      const radius = Math.min(1.1, spec.length / 7);
      for (let i = 0; i < 4; i++)
        this.circles.push({ x: 0, z: noseZ + radius + ((spec.length - 2 * radius) * i) / 3, radius });
      for (const side of [-1, 1])
        for (const reach of [0.3, 0.6, 0.85])
          this.circles.push({ x: (side * spec.wingspan * reach) / 2, z: 0.2, radius: 0.9 });
    }
    this.bottom = 0.3;
    this.top = spec.height;
    this.stallAngle = (spec.maxLift - spec.liftZero) / spec.liftSlope;
    this.stallSpeed = Math.sqrt((2 * spec.mass * gravity) / (air * spec.wingArea * spec.maxLift));
    this.rollRate = spec.rollRate ?? (spec.style === 'a37' ? 2.0 : 1.2);
    const f = spec.floats;
    this.draft = f ? Math.min(f.depth, spec.mass / (water * floatRules.fullness * 2 * f.width * (f.back - f.front))) : 0;
  }

  get airspeed() {
    return this.body.velocity.length();
  }

  /** On its wheels, skids or floats, on the ground or the water. */
  get onGround() {
    return this.afloat || this.wheels.some((w) => w.contact);
  }

  protected resting() {
    return this.onGround;
  }

  /** Sets the airplane down at rest: a floatplane over deep enough water floats at its draft. */
  place(world: PhysicsWorld, x: number, z: number, yaw: number, fromY = 1e4) {
    super.place(world, x, z, yaw, fromY);
    const f = this.spec.floats;
    this.afloat = false;
    if (!f || world.ground(x, z, fromY).y > world.waterLevel - this.draft - 0.1) return;
    const b = this.body;
    b.orientation = Quat.fromYawPitchRoll(yaw);
    b.position = new V3(x, world.waterLevel - this.draft + this.cgHeight, z);
    for (const w of this.wheels) {
      w.contact = false;
      w.load = 0;
      w.center = b.toWorld(w.rest);
    }
    this.afloat = true;
  }

  /**
   * Floats in the water: buoyancy from how deep each keel sample sits, heave damping, water
   * resistance that rises to a hump and eases off as the floats plane, a keel that stops them
   * sliding sideways, and water rudders for steering at taxi speeds.
   */
  private floatForces(world: PhysicsWorld) {
    const f = this.spec.floats!;
    const b = this.body;
    const r = floatRules;
    const n = r.samples;
    const length = f.back - f.front;
    const ds = length / n;
    const stiffness = water * gravity * f.width * r.fullness * ds;
    const totalStiffness = stiffness * n * 2;
    const heave = (r.heaveDamping * 2 * Math.sqrt(totalStiffness * b.mass)) / (2 * n);
    const hump = r.hump * this.stallSpeed;
    // Nose down, the bows dig in and the support spreads forward again, raising the nose.
    const attitude = Math.asin(clamp(b.forward.y, -1, 1));
    const planing = r.onStep * clamp((Math.abs(this.speed) - hump) / hump, 0, 1) * clamp(1 + attitude / r.bowDig, 0, 1);
    let wet = false;
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const at = this.toWorld(new V3(side * f.x, 0, f.front + (i + 0.5) * ds));
        if (world.ground(at.x, at.z, at.y + 0.3).y > world.waterLevel - 0.05) continue;
        const sunk = clamp(world.waterLevel - at.y, 0, f.depth);
        if (sunk <= 0) continue;
        wet = true;
        const lift = stiffness * sunk;
        const v = b.pointVelocity(at);
        // On the step, the support acts nearer the step (see `onStep`).
        const z = f.front + (i + 0.5) * ds;
        const lever = 1 - planing;
        const push = lever < 1 ? this.toWorld(new V3(side * f.x, 0, r.stepZ + (z - r.stepZ) * lever)) : at;
        const along = v.dot(b.forward),
          across = v.dot(b.right);
        const pace = Math.abs(along) / hump;
        const mu =
          pace < 1 ? r.resistance.low + (r.resistance.hump - r.resistance.low) * pace : r.resistance.planing + (r.resistance.hump - r.resistance.planing) * Math.exp(-(pace - 1) * 1.5);
        const drag = -Math.sign(along) * lift * mu * Math.min(1, Math.abs(along) / 0.5);
        // The keel: water resists sliding sideways, more so the deeper it sits.
        const keel = -across * water * ds * (sunk + 0.1) * (2 + 2 * Math.abs(across));
        b.applyForce(new V3(0, lift - heave * v.y, 0), push);
        // The water's drag acts on the floats' bottoms, but its resultant passes higher, about
        // halfway up to the center of gravity, so it tips the nose down only a little.
        const resultant = this.toWorld(new V3(side * f.x, this.cgHeight * 0.5, z));
        b.applyForce(new V3().addScaled(b.forward, drag).addScaled(b.right, keel), resultant);
      }
    this.afloat = wet;
    if (!wet) return;
    // Water rudders: a yaw rate from the steering, fading out as the airplane speeds up.
    const speed = Math.abs(this.speed);
    const [fade0, fade1] = r.rudderFade;
    const authority = Math.min(1, 0.35 + speed / 4) * (1 - clamp((speed - fade0) / (fade1 - fade0), 0, 1));
    const rate = b.orientation.unrotate(b.angular).y;
    const target = -this.controls.steer * r.rudderRate * authority;
    if (authority > 0) b.applyLocalTorque(new V3(0, b.inertia.y * (target - rate) * 15 * authority, 0));
  }

  /** Lift coefficient for an angle of attack, with a stall past the critical angle. */
  liftCoefficient(alpha: number) {
    const { liftZero, liftSlope, maxLift } = this.spec;
    const negativeStall = -(maxLift * 0.8 + liftZero) / liftSlope;
    if (alpha > this.stallAngle) return Math.max(maxLift * 0.45, maxLift - (alpha - this.stallAngle) * 3);
    if (alpha < negativeStall) return Math.min(-maxLift * 0.35, -maxLift * 0.8 + (negativeStall - alpha) * 3);
    return liftZero + liftSlope * alpha;
  }

  protected wheelInput(wheel: Wheel, index: number) {
    const speed = Math.abs(this.speed);
    // Skids and floats slide on the ground, and hold still when stopped.
    if (this.spec.pads)
      return { drive: 0, brake: (this.spec.mass * gravity * 0.5) / this.wheels.length, locked: speed > 0.3, grip: 0.5 };
    wheel.steer = index === 0 ? this.controls.steer * 0.6 * (1 / (1 + (speed / 14) ** 2)) : 0;
    return {
      drive: 0,
      brake: index === 0 ? 0 : (this.controls.brake * this.spec.mass * gravity * 0.45) / 2,
      locked: false,
      grip: 0.9,
    };
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    const { spec, body, controls } = this;
    if (spec.floats) this.floatForces(world);
    this.engine = approach(this.engine, controls.throttle, (spec.style === 'a37' ? 0.4 : 1.5) * dt);
    const v = body.velocity;
    const speed = v.length();
    const local = body.orientation.unrotate(v);
    const forwardSpeed = -local.z;
    // Thrust along the nose.
    const thrust = this.engine * spec.thrust * Math.max(0, 1 - forwardSpeed / spec.thrustFade);
    body.applyForce(body.forward.scale(thrust));
    const q = 0.5 * air * speed * speed;
    let alpha = 0,
      beta = 0;
    if (speed > 1) {
      alpha = Math.atan2(-local.y, -local.z);
      beta = Math.atan2(local.x, -local.z);
      const flow = v.scale(1 / speed);
      const lift = this.liftCoefficient(alpha);
      const liftDir = body.right.cross(flow).normalize();
      const drag = spec.dragZero + spec.induced * lift * lift + (alpha > this.stallAngle ? 0.15 : 0);
      body.applyForce(
        liftDir
          .scale(q * spec.wingArea * lift)
          .addScaled(flow, -q * spec.wingArea * drag)
          .addScaled(body.right, -q * spec.wingArea * 0.6 * beta),
      );
    }
    this.angleOfAttack = alpha;
    this.stalled = speed > 3 && !this.onGround && alpha > this.stallAngle;
    // Rate-command controls: authority grows with dynamic pressure.
    const reference = 0.5 * air * (this.stallSpeed * 1.2) ** 2;
    const authority = clamp(q / reference, 0, 1.3);
    const rates = body.orientation.unrotate(body.angular);
    const desired = new V3(
      controls.pitch * 0.75 - (this.stalled ? (alpha - this.stallAngle) * 5 + 0.3 : 0),
      // The autopilot's gentle yaw (up to 0.4) turns at 0.35 rad/s per unit; full rudder asks for
      // 0.7 rad/s. The weathervane always pushes back, so a held rudder settles into a steady
      // skid of about 16°, as on a real airplane, rather than swinging the nose ever further.
      -(controls.yaw * 0.35 + Math.sign(controls.yaw) * Math.max(0, Math.abs(controls.yaw) - 0.4) * 0.58) - beta * 2.5,
      -controls.roll * this.rollRate * (this.stalled ? 0.4 : 1),
    );
    const gain = 3 * authority;
    const inertia = body.inertia;
    body.applyLocalTorque(
      new V3(
        inertia.x * (desired.x - rates.x) * gain * 1.8,
        inertia.y * (desired.y - rates.y) * gain,
        inertia.z * (desired.z - rates.z) * gain,
      ),
    );
  }

  step(dt: number, world: PhysicsWorld) {
    if (this.crashed) return;
    const sink = -this.body.velocity.y;
    const wasAirborne = this.airborne;
    super.step(dt, world);
    const b = this.body;
    const ground = world.ground(b.position.x, b.position.z, b.position.y);
    const bank = Math.abs(Math.asin(clamp(b.right.y, -1, 1)));
    const wheelsDown = this.onGround;
    const floats = Boolean(this.spec.floats);
    // A floatplane's height is measured from the water when it's over the water.
    this.clearance = b.position.y - this.cgHeight - (floats ? Math.max(ground.y, world.waterLevel) : ground.y);
    if (wasAirborne && this.hullContact) return this.crash(this.strikeReason);
    if (this.hullContact && this.impact > 1.5) return this.crash('Crashed into the ground');
    if (this.impact > 3 && !this.hullContact) return this.crash('Crashed into a building');
    if (floats) {
      // A wingtip, the nose or the tail in the water at speed cartwheels it.
      if (this.wet && b.velocity.length() > 8) return this.crash('Caught a wing in the water');
    } else if (ground.y < world.waterLevel && b.position.y - this.cgHeight < world.waterLevel + 0.3) {
      // Hitting the water fast is a crash; slower, the airplane floats a while, then sinks.
      if (b.velocity.length() > 20) return this.crash('Crashed into the water');
      this.airborne = false;
    }
    if (wasAirborne && wheelsDown) {
      if (sink > 4) return this.crash('Landed too hard');
      if (bank > 15 * degrees) return this.crash('Landed with the wings tilted');
      if (this.hullContact) return this.crash('Touched down on the wrong part');
      if (this.afloat && b.velocity.length() > floatRules.tooFast * this.stallSpeed) return this.crash('Hit the water too fast');
      if (this.afloat && Math.asin(clamp(b.forward.y, -1, 1)) < -floatRules.noseDown) return this.crash('Dug the floats in');
      this.airborne = false;
      this.landed = true;
      this.looseTime = 0;
    }
    if (!wheelsDown && b.position.y - this.cgHeight - ground.y > 0.4) this.looseTime += dt;
    else this.looseTime = 0;
    if (!this.airborne && this.looseTime > 0.25) {
      this.airborne = true;
      this.landed = false;
    }
  }

  crash(reason: string) {
    this.crashed = true;
    this.crashReason = reason;
    this.airborne = false;
    this.body.velocity = new V3();
    this.body.angular = new V3();
    this.body.sleeping = true;
  }

  resetState() {
    this.crashed = false;
    this.crashReason = '';
    this.airborne = false;
    this.landed = false;
    this.stalled = false;
    this.afloat = false;
    this.engine = 0;
    this.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
  }
}

const maxGroundAttitude = 11 * degrees;

/**
 * Mouse-aim autopilot: turns a world-space aim direction into control inputs. The airplane
 * banks toward an aim that is well off the nose, pulls the nose onto it, and levels the
 * wings as the nose arrives. On the ground it steers the nose wheel toward the aim and
 * limits the nose-up attitude so the tail never strikes the runway.
 */
export function mouseAim(plane: Plane, aim: V3) {
  const b = plane.body;
  const local = b.orientation.unrotate(aim.normalize());
  const off = Math.acos(clamp(-local.z, -1, 1));
  const elevation = Math.atan2(local.y, -local.z);
  const sideways = Math.atan2(local.x, -local.z);
  let pitch = clamp(elevation * 3, -1, 1);
  // Tail-strike protection on the ground and just above it.
  if (plane.onGround || plane.clearance < 3) {
    const attitude = Math.asin(clamp(b.forward.y, -1, 1));
    pitch = Math.min(pitch, clamp((maxGroundAttitude - attitude) * 4, -1, 1));
  }
  if (plane.onGround) {
    return { pitch, roll: clamp(b.right.y * 3, -1, 1), yaw: clamp(sideways * 2, -1, 1) * 0.4, steer: clamp(sideways * 2.5, -1, 1) };
  }
  // Whether to bank at all is judged by how far the aim is from where the airplane is going
  // (its flight path), not from where its nose points: a skid on its own, with the aim on the
  // path, keeps the wings level instead of rolling toward the aim beside the nose. Which way
  // and how hard to roll stays in the airplane's own frame, so the roll eases off by itself as
  // the bank brings the aim overhead.
  let offPath = off;
  const speed = b.velocity.length();
  if (speed > 5) offPath = Math.acos(clamp(aim.normalize().dot(b.velocity.scale(1 / speed)), -1, 1));
  const aggressive = clamp(local.x * 5, -1, 1);
  const level = clamp(b.right.y * 3, -1, 1);
  const t = clamp(offPath / (12 * degrees), 0, 1);
  return {
    pitch,
    roll: level + (aggressive - level) * t,
    yaw: clamp(sideways * 2, -1, 1) * 0.4,
    steer: 0,
  };
}
