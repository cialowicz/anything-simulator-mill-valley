import type { CarSpec } from '../gameplay/vehicles';
import { V3, approach, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { Vehicle, Wheel } from './vehicle';
import type { PhysicsWorld } from './world';

export interface CarControls {
  /** 0–1 accelerator; negative values drive in reverse. */
  throttle: number;
  /** 0–1 brake pedal. */
  brake: number;
  /** -1 (full left) to 1 (full right). */
  steer: number;
  handbrake: boolean;
}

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
      // Bikes: traction control holds the drive below what would lift the front wheel.
      const limit = spec.bike ? this.wheelieLimit : Infinity;
      if (controls.throttle >= 0) drive = (controls.throttle * Math.min(available, limit)) / drivenCount;
      else {
        // Reverse gear: gentle and limited to a walking-pace-plus 6 m/s.
        const force = Math.min(available, spec.mass * gravity * 0.3) * (this.speed < -6 ? 0 : 1);
        drive = (controls.throttle * force) / drivenCount;
      }
    }
    const bias = wheel.front ? 0.6 : 0.4;
    // Knobby (or slick) tires change grip off the pavement.
    const offroad = wheel.surface !== 'pavement' && wheel.surface !== 'water' ? (spec.offroadGrip ?? 1) : 1;
    return {
      drive,
      brake: (controls.brake * this.brakeForce * bias) / 2,
      locked: controls.handbrake && !wheel.front,
      grip: spec.grip * offroad,
    };
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    const { spec, controls, body } = this;
    // Speed-sensitive steering that eases in and out.
    const speed = Math.abs(this.speed);
    const target = controls.steer * spec.steer * (1 / (1 + (speed / 22) ** 2));
    const rate = Math.sign(target) !== Math.sign(this.steerAngle) || target === 0 ? 4 : 2.2;
    this.steerAngle = approach(this.steerAngle, target, rate * dt);
    for (const w of this.wheels) w.steer = w.front ? this.steerAngle : 0;
    // Aerodynamic drag.
    const v = body.velocity;
    body.applyForce(v.scale(-this.drag * v.length()));
    // Water: deep water floods the engine and drags the car.
    const depth = world.waterLevel - Math.min(...this.wheels.map((w) => w.groundY));
    const wet = clamp((depth - 0.2) / 0.6, 0, 1);
    if (wet > 0) body.applyForce(v.scale(-spec.mass * 1.5 * wet));
    if (depth > 0.7 && this.wheels.some((w) => w.contact)) this.flooded = true;
    // Two-wheelers balance: a strong spring and damper hold the body upright about its
    // length while any wheel touches the ground. The drawn bike leans instead.
    if (spec.bike && this.wheels.some((w) => w.contact)) {
      // Positive rotation about forward lowers the right side, so roll (right side up) is
      // undone by a positive torque, and its rate of change is -ω·forward.
      const roll = Math.asin(clamp(body.right.y, -1, 1));
      const f = body.forward;
      const rollRate = -body.angular.dot(f);
      const inertia = spec.mass * spec.cgHeight * spec.cgHeight;
      body.applyTorque(f.scale((roll * 80 + rollRate * 16) * inertia));
    }
  }

  /** Clears motion and flood state. */
  resetState() {
    this.flooded = false;
    this.steerAngle = 0;
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  }
}
