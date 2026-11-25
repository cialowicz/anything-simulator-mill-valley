import type { CarSpec } from '../gameplay/vehicles';
import { Quat, V3, approach, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { Vehicle, Wheel } from './vehicle';
import { grip as surfaceGrip, type PhysicsWorld } from './world';

export interface CarControls {
  /** 0–1 accelerator; negative values drive in reverse. */
  throttle: number;
  /** 0–1 brake pedal. */
  brake: number;
  /** -1 (full left) to 1 (full right). */
  steer: number;
  handbrake: boolean;
}

/** How much more the rear tires grip than the fronts. */
export const rearGrip = 1.1;

export class Car extends Vehicle {
  controls: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Engine health: 1 is full power, 0 a dead engine. */
  power = 1;
  /** Current front-wheel angle in radians (positive is right). */
  steerAngle = 0;
  flooded = false;
  private readonly drag: number;
  private readonly brakeForce: number;
  /** Most drive force before a bike would pop a wheelie: weight × (rear axle to CG) / CG height. */
  private readonly wheelieLimit: number;
  /**
   * How fast the direction of travel turns, rad/s, positive to the left like the yaw rate. In a
   * steady turn it matches the yaw rate; it differs while the nose swings relative to the path.
   * A bike leans by this (the sideways acceleration), not by where its nose points.
   */
  pathRate = 0;
  private lastTrack: number | null = null;
  /** Smoothed front-tire grip for the steering limit (see `frontGrip`). */
  private frontShare: number;
  /** Share of the front tires' grip the steering asks for (0 straight, about 1 at the limit). */
  private cornering = 0;

  constructor(readonly spec: CarSpec) {
    const inertiaBox = RigidBody.box(spec.mass, spec.width, spec.height * 0.6, spec.length);
    super(spec.mass, inertiaBox.inertia, spec.cgHeight);
    const frontZ = -spec.wheelbase / 2 - spec.cgBehind,
      rearZ = spec.wheelbase / 2 - spec.cgBehind;
    const frontShare = rearZ / (rearZ - frontZ);
    for (const front of [true, false])
      for (const side of [-1, 1]) {
        const share = front ? frontShare : 1 - frontShare;
        this.wheels.push(
          new Wheel(
            {
              position: new V3((side * spec.track) / 2, spec.wheelRadius, front ? frontZ : rearZ),
              radius: spec.wheelRadius,
              travel: spec.travel,
              load: (spec.mass * gravity * share) / 2,
              springHz: spec.springHz,
              dampingRatio: spec.damping,
              front,
              // Motorcycle tires corner mostly by leaning (camber), so they build their grip at
              // half the slip angle of a car's: the bike crabs less through a turn and its nose
              // has less to swing back by after it.
              peakSlip: spec.bike === 'motorcycle' ? 4 * (Math.PI / 180) : undefined,
            },
            spec.cgHeight,
          ),
        );
      }
    // Model frame: the front bumper is frontOverhang ahead of the front axle.
    const nose = frontZ - spec.frontOverhang,
      tail = nose + spec.length;
    const w = spec.width / 2;
    for (const x of [-w, w])
      for (const z of [nose, tail])
        for (const y of [spec.clearance, spec.height]) this.hull.push(new V3(x * 0.95, y, z * 0.97));
    this.hull.push(new V3(0, spec.height, (nose + tail) / 2));
    const count = Math.max(2, Math.ceil(spec.length / spec.width) + 1);
    const radius = w;
    for (let i = 0; i < count; i++) {
      const z = nose + radius + ((tail - nose - 2 * radius) * i) / (count - 1);
      this.circles.push({ x: 0, z, radius });
    }
    this.bottom = spec.clearance;
    this.top = spec.height;
    this.drag = spec.power / spec.topSpeed ** 3;
    // Bikes brake only as hard as they can without lifting the rear wheel.
    const stoppie = (0.75 * spec.mass * gravity * (spec.wheelbase / 2 + spec.cgBehind)) / spec.cgHeight;
    this.brakeForce = spec.bike ? Math.min(spec.mass * gravity * 1.3, stoppie) : spec.mass * gravity * 1.3;
    this.wheelieLimit = (0.8 * spec.mass * gravity * (spec.wheelbase / 2 - spec.cgBehind)) / spec.cgHeight;
    this.frontShare = spec.grip;
  }

  protected wheelInput(wheel: Wheel) {
    const { spec, controls } = this;
    const driven = spec.drive === 'all' || (spec.drive === 'front') === wheel.front;
    const drivenCount = spec.drive === 'all' ? 4 : 2;
    let drive = 0;
    if (driven && !this.flooded) {
      const speed = Math.abs(this.speed);
      // Power-limited force, generous at low speed so heavy cars still climb.
      const available = (spec.power * this.power) / Math.max(speed, 4);
      // Bikes: traction control holds the drive below what would lift the front wheel. On a
      // motorcycle it also keeps enough weight on the front in a turn to steer, as a rider
      // eases the throttle. (Pedals never get near lifting it.)
      const ease = spec.bike === 'motorcycle' ? clamp((1 - 0.9 * this.cornering) / 0.8, 0.1, 1) : 1;
      const limit = spec.bike ? this.wheelieLimit * ease : Infinity;
      if (controls.throttle >= 0) drive = (controls.throttle * Math.min(available, limit)) / drivenCount;
      else {
        // Reverse gear: gentle and limited to a walking-pace-plus 6 m/s.
        const force = Math.min(available, spec.mass * gravity * 0.3) * (this.speed < -6 ? 0 : 1);
        drive = (controls.throttle * force) / drivenCount;
      }
    }
    const bias = wheel.front ? 0.6 : 0.4;
    const offroad = this.offroad(wheel);
    return {
      drive,
      brake: (controls.brake * this.brakeForce * bias) / 2,
      locked: controls.handbrake && !wheel.front,
      // The rear tires grip a little more than the fronts, so at the limit the nose runs wide
      // (understeer) rather than the tail stepping out: the stable setup of real cars.
      grip: spec.grip * offroad * (wheel.front ? 1 : rearGrip),
    };
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    const { spec, controls, body } = this;
    // Speed-sensitive steering that eases in and out. At speed, the wheels turn only as far
    // as the tires can follow: the angle for a turn at 90% of the grip limit, and 10% more for
    // the front tires' slip. Turning them further only slides the front tires (and swings the
    // car back and forth as they catch), like a driver sawing at the wheel.
    const speed = Math.abs(this.speed);
    const holdable = Math.atan((spec.wheelbase * 0.9 * this.frontGrip(dt) * gravity) / Math.max(speed, 1) ** 2) * 1.1;
    const target = controls.steer * Math.min(spec.steer * (1 / (1 + (speed / 22) ** 2)), holdable);
    const straightening = Math.sign(target) !== Math.sign(this.steerAngle) || target === 0;
    // A bike has to lean into a turn before it can take it: its bars turn in over about a
    // third of a second to the most its tires can hold, at any speed.
    const rate = straightening ? 4 : spec.bike ? Math.min(2.2, holdable * 3) : 2.2;
    this.steerAngle = approach(this.steerAngle, target, rate * dt);
    // Rolled back at once for a turn, and back on gently over about two thirds of a second after it.
    const asking = Math.min(1, Math.abs(this.steerAngle) / Math.max(holdable, 1e-3));
    this.cornering = Math.max(asking, approach(this.cornering, asking, 1.5 * dt));
    // Ackermann steering: each front wheel points square to a line from one turning center
    // beside the rear axle, so the inside wheel turns further and neither scrubs sideways.
    const t = Math.tan(this.steerAngle);
    for (const w of this.wheels) w.steer = w.front ? Math.atan((spec.wheelbase * t) / (spec.wheelbase - w.rest.x * t)) : 0;
    // Aerodynamic drag.
    const v = body.velocity;
    if (Math.hypot(v.x, v.z) > 1) {
      const track = Math.atan2(-v.x, -v.z);
      if (this.lastTrack !== null) {
        const turn = Math.atan2(Math.sin(track - this.lastTrack), Math.cos(track - this.lastTrack));
        this.pathRate += (turn / dt - this.pathRate) * (1 - Math.exp(-dt * 30));
      }
      this.lastTrack = track;
    } else {
      this.lastTrack = null;
      this.pathRate = 0;
    }
    body.applyForce(v.scale(-this.drag * v.length()));
    // Water: deep water floods the engine and drags the car.
    const depth = world.waterLevel - Math.min(...this.wheels.map((w) => w.groundY));
    const wet = clamp((depth - 0.2) / 0.6, 0, 1);
    if (wet > 0) body.applyForce(v.scale(-spec.mass * 1.5 * wet));
    if (depth > 0.7 && this.wheels.some((w) => w.contact)) this.flooded = true;
  }

  /**
   * Two-wheelers balance: while a wheel touches the ground the body is turned upright about
   * its length after every step, with no rate of roll left over, and the drawn bike leans
   * instead. Riding, upright means vertical. Stopped, it means square to the ground under the
   * wheels, as a parked bike rests (or a rider puts a foot down) across a slope; on level
   * ground the two are the same. (A spring let the tall body roll out in a turn and swing
   * back after it, sweeping the tires sideways and wagging the bike's heading; one stiff
   * enough to stop that was unstable. Holding it vertical when stopped left it teetering on
   * its uphill wheels across a steep slope, creeping and never still enough to sleep.)
   */
  protected afterIntegrate() {
    const { spec, body } = this;
    if (!spec.bike) return;
    let ground = new V3();
    for (const w of this.wheels) if (w.contact) ground = ground.add(w.normal);
    if (ground.length() < 1e-6) return;
    const riding = clamp((Math.abs(this.speed) - 1) / 3, 0, 1);
    const upright = ground.normalize().scale(1 - riding).add(new V3(0, riding, 0)).normalize();
    // Positive rotation about forward lowers the right side, undoing roll (right side up).
    const f = body.forward;
    const roll = Math.asin(clamp(body.right.dot(upright), -1, 1));
    body.orientation = Quat.axisAngle(f, roll).multiply(body.orientation).normalize();
    body.angular = body.angular.addScaled(f, -body.angular.dot(f));
  }

  /** Knobby (or slick) tires change grip off the pavement. */
  private offroad(wheel: Wheel) {
    return wheel.surface !== 'pavement' && wheel.surface !== 'water' ? (this.spec.offroadGrip ?? 1) : 1;
  }

  /**
   * The front tires' grip, as a friction coefficient for the whole car: their grip on the
   * ground under them, scaled by how much of their resting weight they carry now (less when
   * accelerating hard, more when braking), smoothed over about 0.2 s so bumps don't flutter it.
   */
  private frontGrip(dt: number) {
    let grip = 0,
      rest = 0;
    for (const w of this.wheels)
      if (w.front) {
        const resting = w.stiffness * w.preload;
        rest += resting;
        grip += w.contact ? surfaceGrip[w.surface] * this.offroad(w) * w.load : 0;
      }
    const now = this.spec.grip * clamp(grip / Math.max(rest, 1e-6), 0.25, 1.5);
    if (this.wheels.some((w) => w.front && w.contact)) this.frontShare += (now - this.frontShare) * (1 - Math.exp(-dt * 5));
    return this.frontShare;
  }

  /** Clears motion and flood state. */
  resetState() {
    this.flooded = false;
    this.steerAngle = 0;
    this.pathRate = 0;
    this.lastTrack = null;
    this.frontShare = this.spec.grip;
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  }
}
