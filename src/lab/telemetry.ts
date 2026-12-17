// What the dynamics lab records every step (specs/67-dynamics-lab.md#channels).
import type { Car } from '../physics/car';
import { gravity } from '../physics/rigid-body';
import { V3 } from '../physics/math';

export interface WheelSample {
  front: boolean;
  contact: boolean;
  load: number;
  /** Slip angle, rad: positive while the tire slides to its right (pushing the car left). */
  slip: number | null;
  longitudinal: number;
  lateral: number;
  requestedBrake: number;
  deliveredBrake: number;
  lateralReserve: number;
  rise: number;
  /** Share of the friction circle in use, 0 to 1. */
  use: number;
}

/**
 * One step of a run. Angles and rates are positive to the LEFT: yaw rate, lateral
 * acceleration, the handwheel and road-wheel angles, and sideslip β (the CG's velocity left of
 * the nose, the textbook sign). A tire's slip is positive when it pushes the car left, so in a
 * left turn the front-minus-rear slip is positive when the car understeers.
 */
export interface Sample {
  t: number;
  x: number;
  z: number;
  /** Forward speed, m/s. */
  speed: number;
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
          use += w.patch.limit > 0 ? Math.hypot(w.patch.longitudinal, w.patch.lateral) / w.patch.limit : 0;
          n++;
        }
      return n ? { slip: slip / n, use: use / n } : { slip: 0, use: 0 };
    };
    const f = axle(true),
      r = axle(false);
    const s: Sample = {
      t,
      x: b.position.x,
      z: b.position.z,
      speed: v.dot(fwd),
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
      pitch: Math.asin(fwd.y),
      heading: Math.atan2(-v.x, -v.z),
      impact: car.impact,
      wheels: this.keepWheels
        ? car.wheels.map((w) => {
            const p = w.load > 0 ? w.patch : undefined;
            const remaining = p ? Math.sqrt(Math.max(0, p.limit ** 2 - p.longitudinal ** 2)) : 0;
            return {
              front: w.front,
              contact: w.contact,
              load: w.load,
              rise: w.rise,
              slip: p?.slip ?? null,
              longitudinal: p?.longitudinal ?? 0,
              lateral: p?.lateral ?? 0,
              requestedBrake: w.patch?.requestedBrake ?? 0,
              deliveredBrake: p?.deliveredBrake ?? 0,
              lateralReserve: remaining,
              use: p && p.limit > 0 ? Math.hypot(p.longitudinal, p.lateral) / p.limit : 0,
            };
          })
        : [],
    };
    this.samples.push(s);
    return s;
  }
}
