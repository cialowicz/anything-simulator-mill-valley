import type { PlaneSpec } from '../gameplay/vehicles';
import { V3, approach, clamp, degrees } from './math';
import { gravity } from './rigid-body';
import { Vehicle, Wheel } from './vehicle';
import type { PhysicsWorld } from './world';

const air = 1.225;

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
    const [nose, left, right] = spec.gear;
    const noseShare = left[2] / (left[2] - nose[2]);
    spec.gear.forEach((g, i) => {
      const share = i === 0 ? noseShare : (1 - noseShare) / 2;
      this.wheels.push(
        new Wheel(
          {
            position: new V3(g[0], spec.wheelRadius, g[2]),
            radius: spec.wheelRadius,
            travel: 0.14,
            load: spec.mass * gravity * share,
            springHz: 2.2,
            dampingRatio: 0.55,
            front: i === 0,
          },
          spec.cgHeight,
        ),
      );
    });
    void right;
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
  }

  get airspeed() {
    return this.body.velocity.length();
  }

  get onGround() {
    return this.wheels.some((w) => w.contact);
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
    wheel.steer = index === 0 ? this.controls.steer * 0.6 * (1 / (1 + (speed / 14) ** 2)) : 0;
    return {
      drive: 0,
      brake: index === 0 ? 0 : (this.controls.brake * this.spec.mass * gravity * 0.45) / 2,
      locked: false,
      grip: 0.9,
    };
  }

  protected applyForces(dt: number) {
    const { spec, body, controls } = this;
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
    this.clearance = b.position.y - this.cgHeight - ground.y;
    if (wasAirborne && this.hullContact) return this.crash('Hit the ground with a wing or the tail');
    if (this.hullContact && this.impact > 1.5) return this.crash('Crashed into the ground');
    if (this.impact > 3 && !this.hullContact) return this.crash('Crashed into a building');
    // Hitting the water fast is a crash; slower, the airplane floats a while, then sinks.
    if (ground.y < world.waterLevel && b.position.y - this.cgHeight < world.waterLevel + 0.3) {
      if (b.velocity.length() > 20) return this.crash('Crashed into the water');
      this.airborne = false;
    }
    if (wasAirborne && wheelsDown) {
      if (sink > 4) return this.crash('Landed too hard');
      if (bank > 15 * degrees) return this.crash('Landed with the wings tilted');
      if (this.hullContact) return this.crash('Touched down on the wrong part');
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
