// What the dynamics lab records every step (specs/67-dynamics-lab.md#channels).
import type { Car } from '../physics/car';
import type { Wheel } from '../physics/vehicle';
import type { WheelRotation } from '../physics/drivetrain';
import { gravity } from '../physics/rigid-body';
import { V3 } from '../physics/math';

export interface WheelSample {
  front: boolean;
  /** Left −1, right +1. */
  side: number;
  contact: boolean;
  surface: Wheel['surface'];
  layer: Wheel['snow'];
  wetness: number;
  locked: boolean;
  /** Angular speed in rad/s and signed tread speed in m/s. */
  rate: number;
  treadSpeed: number;
  /** Snapshot of the solver interval. Torques in N m, forces in N. */
  rotation: Readonly<WheelRotation> | null;
  load: number;
  /** Slip angle, rad: positive while the tire slides to its right (pushing the car left). */
  slip: number | null;
  peakSlip: number | null;
  longitudinal: number;
  /** Signed force along the tire's right axis on rotation-v1, magnitude on physical-v1. */
  lateral: number;
  /** Driver brake demand and resulting force in N. ESC is separate in rotation. */
  requestedBrake: number;
  deliveredBrake: number;
  lateralReserve: number;
  rise: number;
  /** Share of the available friction in use, 0 to 1. */
  use: number;
}

export interface AxleSample {
  /** Nominal and delivered axle torque, N m. */
  requestedDrive: number;
  drive: number;
  /** Coupling torque from left to right, N m. */
  transfer: number;
  /** Final left fraction of axle torque, null with no drive. */
  leftShare: number | null;
}

function axleTorque(wheels: Wheel[], front: boolean): AxleSample {
  let requestedDrive = 0, drive = 0, left = 0, transfer = 0;
  for (const w of wheels) if (w.front === front && w.rotation) {
    requestedDrive += w.rotation.requestedDrive;
    drive += w.rotation.drive;
    if (w.side < 0) left = w.rotation.drive;
    else transfer = w.rotation.transfer;
  }
  return { requestedDrive, drive, transfer, leftShare: drive ? left / drive : null };
}

function frictionUse(w: Wheel) {
  const r = w.rotation;
  if (r) return r.dx > 0 && r.dy > 0 ? Math.hypot(r.fx / r.dx, r.fy / r.dy) : 0;
  const p = w.patch;
  return p && p.limit > 0 ? Math.hypot(p.longitudinal, p.lateral) / p.limit : 0;
}

/**
 * One step of a run. Angles and rates are positive to the LEFT: yaw rate, lateral
 * acceleration, the handwheel and road-wheel angles, and sideslip β (the CG's velocity left of
 * the nose, the textbook sign). A tire's slip is positive when it pushes the car left, so in a
 * left turn the front-minus-rear slip is positive when the car understeers.
 */
export interface Sample {
  wheelModel: 'rotation-v1' | 'physical-v1';
  steeringSource: 'direct' | 'keyboard' | 'stick';
  /** Axle totals are only retained alongside individual wheel samples. */
  frontAxle?: AxleSample;
  rearAxle?: AxleSample;
  powerLimit: number;
  slideAllowance: number;
  slideReason: string;
  t: number;
  x: number;
  z: number;
  /** Forward speed, m/s. */
  speed: number;
  /** Horizontal speed (m/s) and turn rate of the path (rad/s). */
  groundSpeed: number;
  pathRate: number;
  /** Forward acceleration, g. */
  ax: number;
  /** Lateral acceleration, g, positive to the left. */
  ay: number;
  /** Yaw rate, rad/s, positive turning left. */
  yaw: number;
  /** Sideslip at the CG, rad, positive with the velocity left of the nose. */
  beta: number;
  /** The steering input after its key ramp, as a road-wheel angle (rad, positive left). */
  handwheel: number;
  /** The road-wheel angle reached (rad, positive left): after any steering help. */
  roadWheel: number;
  /** Mean slip of each axle's tires on the ground (rad). */
  slipFront: number;
  slipRear: number;
  /** Each axle's slip angle of peak grip (rad). */
  peakSlipFront: number;
  peakSlipRear: number;
  /** Mean share of the friction circle in use on each axle. */
  useFront: number;
  useRear: number;
  /** Wheels off the ground. */
  wheelsOff: number;
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  wheels: WheelSample[];
  pitch: number;
  heading: number;
  impact: number;
}

/** Records a car's channels after each step. Turns on its tires' contact-patch reports. */
export class Recorder {
  readonly samples: Sample[] = [];
  private last: V3;
  constructor(
    private readonly car: Car,
    /** Keep the per-wheel samples (heavier): off by default. */
    private readonly keepWheels = false,
  ) {
    for (const w of car.wheels) w.patch ??= { slip: 0, longitudinal: 0, lateral: 0, limit: 0 };
    this.last = car.body.velocity.clone();
  }

  /** Call after `car.step(dt, world)`. */
  record(t: number, dt: number): Sample {
    const { car } = this;
    const b = car.body;
    const v = b.velocity;
    const a = v.sub(this.last).scale(1 / dt);
    this.last = v.clone();
    const fwd = b.forward,
      right = b.right;
    const axle = (front: boolean) => {
      let slip = 0,
        use = 0,
        n = 0;
      for (const w of car.wheels)
        if (w.front === front && w.contact && w.patch) {
          slip += w.patch.slip;
          use += frictionUse(w);
          n++;
        }
      return n ? { slip: slip / n, use: use / n } : { slip: 0, use: 0 };
    };
    const f = axle(true),
      r = axle(false);
    const rotating = !!car.wheels[0].rotation;
    const { playerKeys, player, byStick } = car.controls;
    const s: Sample = {
      wheelModel: rotating ? 'rotation-v1' : 'physical-v1',
      steeringSource: playerKeys ? 'keyboard' : player || byStick ? 'stick' : 'direct',
      frontAxle: this.keepWheels && rotating ? axleTorque(car.wheels, true) : undefined,
      rearAxle: this.keepWheels && rotating ? axleTorque(car.wheels, false) : undefined,
      powerLimit: car.powerLimit,
      slideAllowance: car.slideAllowance,
      slideReason: car.slideReason,
      t,
      x: b.position.x,
      z: b.position.z,
      speed: v.dot(fwd),
      groundSpeed: Math.hypot(v.x, v.z),
      pathRate: car.pathRate,
      ax: a.dot(fwd) / gravity,
      ay: -a.dot(right) / gravity,
      yaw: b.angular.dot(b.up),
      beta: Math.atan2(-v.dot(right), Math.max(Math.abs(v.dot(fwd)), 0.1)),
      handwheel: -car.steerInput * car.spec.steer,
      roadWheel: -car.steerAngle,
      slipFront: f.slip,
      slipRear: r.slip,
      peakSlipFront: car.axlePeak(true),
      peakSlipRear: car.axlePeak(false),
      useFront: f.use,
      useRear: r.use,
      wheelsOff: car.wheels.filter((w) => !w.contact).length,
      throttle: car.controls.throttle,
      brake: car.controls.brake,
      steer: -car.controls.steer,
      handbrake: car.controls.handbrake,
      pitch: Math.asin(fwd.y),
      heading: Math.atan2(-v.x, -v.z),
      impact: car.impact,
      wheels: this.keepWheels
        ? car.wheels.map((w) => {
            const p = w.load > 0 ? w.patch : undefined;
            const v = w.rotation;
            const remaining = v && v.dx > 0
              ? v.dy * Math.sqrt(Math.max(0, 1 - (v.fx / v.dx) ** 2))
              : p ? Math.sqrt(Math.max(0, p.limit ** 2 - p.longitudinal ** 2)) : 0;
            return {
              front: w.front,
              side: w.side,
              contact: w.contact,
              surface: w.surface,
              layer: w.snow && { ...w.snow },
              wetness: w.wetness,
              locked: car.controls.handbrake && !w.front,
              rate: w.rate,
              treadSpeed: w.radius * w.rate,
              rotation: v ? { ...v } : null,
              load: w.load,
              rise: w.rise,
              slip: p?.slip ?? null,
              peakSlip: p ? (w.physical ? w.physicalPeak : w.peakSlip) : null,
              longitudinal: p?.longitudinal ?? 0,
              lateral: v?.fy ?? p?.lateral ?? 0,
              requestedBrake: w.patch?.requestedBrake ?? 0,
              deliveredBrake: p?.deliveredBrake ?? 0,
              lateralReserve: remaining,
              use: frictionUse(w),
            };
          })
        : [],
    };
    this.samples.push(s);
    return s;
  }
}
