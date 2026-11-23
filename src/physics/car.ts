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
              dampingRatio: 0.35,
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
    this.brakeForce = spec.mass * gravity * 1.3;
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
      if (controls.throttle >= 0) drive = (controls.throttle * available) / drivenCount;
      else {
        // Reverse gear: gentle and limited to a walking-pace-plus 6 m/s.
        const force = Math.min(available, spec.mass * gravity * 0.3) * (this.speed < -6 ? 0 : 1);
        drive = (controls.throttle * force) / drivenCount;
      }
    }
    const bias = wheel.front ? 0.6 : 0.4;
    return {
      drive,
      brake: (controls.brake * this.brakeForce * bias) / 2,
      locked: controls.handbrake && !wheel.front,
      grip: spec.grip,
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
  }

  /** Clears motion and flood state. */
  resetState() {
    this.flooded = false;
    this.steerAngle = 0;
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  }
}
