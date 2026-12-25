// Flick handling (specs/82-driving-model.md#flick-handling): the Default driving model's cornering.
// The springs, engine, brakes and bumps stay the physical car's; its tires stop feeling sideways
// travel, and this bends the car's path and swings its nose instead. Two rules decide a corner:
//   the path bends by up to the car's grip, from the steering and from the angle the car is at;
//   the nose swings about the path like a weight on a spring: steering pushes it in, the rear tires
//   pull it back, and throttle, lifting off, braking, loose ground and the handbrake weaken that pull.
// Weight thrown the other way first adds to the push, which is the flick. Nothing holds an angle:
// too much push for too long and the car comes round.
// All that is for a car going fast enough to use up its tires. Slower, the rear wheels follow the front.
import type { Car } from './car';
import { approach, clamp, V3 } from './math';
import { gravity } from './rigid-body';

export const arcadeTune = {
  /** Cornering grip: the car's rating times this, and this share more by `fast` m/s, rising with speed squared up to `most` times that. */
  grip: 1.034,
  fastGrip: 0.4,
  fast: 35.8,
  most: 1.7,
  /** How hard steering pushes the nose in, rad/s². */
  push: 3.1,
  /** The rear tires' pull back into line, 1/s², its damping as a share of critical, and the slide past which it has no more to give, rad. */
  spring: 42,
  damping: 0.55,
  slideMost: 0.62,
  /** The share of that pull a lift or the brakes, the handbrake and loose ground each take away. */
  lift: 0.45,
  handbrake: 0.9,
  loose: 0.6,
  /** How strongly full throttle, and a flick, loosen the tail: 1 takes away 62% and 78% of the pull. */
  power: 1.05,
  flick: 1.6,
  /** The tail starts to come loose once full lock would ask for this many times the car's grip, and is all loose by the second. */
  bite: [1, 6.5],
  /** How soon the rear wheels fall in behind the front while they only follow, s. */
  follow: 0.05,
  /** How fast that gives way as the tail comes loose: higher is sooner. */
  giveWay: 4,
  /** Off the gas, the engine holds the car back by this, g. */
  engineBrake: 0.08,
  /** Wheelspin the traction control allows, as a multiple of the physical car's. */
  wheelspin: 1.5,
  /** The body leans by at most this share of what would tip it. */
  lean: 0.45,
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smoothstep = (x: number) => clamp(x, 0, 1) ** 2 * (3 - 2 * clamp(x, 0, 1));
/** Eases by `dt` toward a target with time constant `t`. */
const ease = (dt: number, t: number) => 1 - Math.exp(-dt / t);

export class ArcadeHandling {
  /** How much this has hold of the car: 0 stopped, reversing or in the air, 1 driving. */
  hold = 0;
  /** The nose's angle to the way the car is going, rad, left positive. */
  slide = 0;
  /** The part of that which is the tail stepping out, rather than the rear wheels rolling after the front. */
  private stepOut = 0;
  /** Steering as the car takes it, -1 left to 1 right. */
  steer = 0;
  /** Sideways pull, m/s², left positive. */
  side = 0;
  /** Which way the weight leans, and how much of it is still swinging across from a flick, 0-1. */
  private lean = 0;
  private fling = 0;
  /** The gas, a lift and the handbrake as the tail feels them, 0-1. */
  private gas = 0;
  private lift = 0;
  private yank = 0;
  /** The path's direction, the car's yaw rate and the nose's swing about the path, as last left. */
  private path: number | null = null;
  private yaw: number | null = null;
  private swing = 0;

  /** The keys or stick as steering: quick at any speed, a little calmer fast. */
  shape(want: number, speed: number, dt: number) {
    const crossing = want * this.steer < 0 || Math.abs(want) < Math.abs(this.steer);
    this.steer = approach(this.steer, want, dt / (crossing ? 0.07 : 0.09 + 0.13 * clamp(speed / 45, 0, 1)));
    return this.steer;
  }

  private letGo(car: Car) {
    this.hold = this.slide = this.stepOut = this.side = this.swing = 0;
    this.path = this.yaw = null;
    for (const w of car.wheels) {
      w.sideShare = 1;
      w.effort = 0;
    }
  }

  /** After the physics step: bends the path and swings the nose. */
  step(car: Car, dt: number) {
    const { spec, body, controls } = car;
    const down = car.wheels.filter((w) => w.contact);
    const hold = car.arcade && down.length >= 2 ? clamp((car.speed - 2.5) / 4, 0, 1) : 0;
    if (!hold) return this.letGo(car);
    this.hold = hold;
    for (const w of car.wheels) {
      w.sideShare = 1 - hold;
      w.effort = 0;
    }
    const tune = arcadeTune;
    const v = body.velocity,
      flat = Math.hypot(v.x, v.z);
    const travel = Math.atan2(-v.x, -v.z);
    const slide = wrap(body.yaw - travel);
    const s = -this.steer; // left positive, like the yaw
    // What the car is: which wheels drive it, its power for its weight, and how heavy it is to swing.
    const layout = spec.drive === 'front' ? -0.12 : 1;
    const punch = clamp(spec.power / spec.mass / 180, 0.25, 1.15);
    const heavy = clamp(3200 / spec.mass, 0.35, 1);
    // Loose ground gives less grip but not hopeless grip, and lets the tail move much more.
    const ground = down.reduce((a, w) => a + w.surfaceGrip, 0) / down.length;
    const grip = clamp(ground, 0.05, 1.1) ** 0.65,
      loose = clamp(1 - ground, 0, 0.85);

    // The pedals as the tail feels them.
    const gas = Math.max(0, controls.throttle);
    if (this.gas > 0.4 && gas < 0.1) this.lift = 1;
    this.gas += (gas - this.gas) * ease(dt, gas > this.gas ? 0.22 : 0.4);
    this.lift = gas > 0.1 ? approach(this.lift, 0, dt / 0.15) : this.lift * Math.exp(-dt / 0.6);
    const braking = clamp((controls.brake - 0.1) / 0.6, 0, 1);
    this.yank = approach(this.yank, controls.handbrake ? 1 : 0, dt / (controls.handbrake ? 0.08 : 0.45));

    // The weight leans the way it last went: quick to load up, slower to come across. Steering
    // against it with the gas lifted throws it; with the gas down it's only a correction.
    const loading = s * this.lean >= 0 && Math.abs(s) > Math.abs(this.lean);
    this.lean += (s - this.lean) * ease(dt, loading ? 0.2 : 0.42);
    const across = Math.abs(s) > 0.3 ? Math.sign(s) * (s - this.lean) : 0;
    const thrown = clamp((across - 0.9) / 0.55, 0, 1) * (0.12 + 0.88 * clamp(1 - gas * 1.5, 0, 1));
    this.fling = Math.max(this.fling * Math.exp(-dt / 0.55), thrown);

    const wide = clamp((Math.abs(this.stepOut) - 0.45) / 0.6, 0, 1);
    const g = gravity * spec.grip * grip * tune.grip * (1 + tune.fastGrip * Math.min(tune.most, (flat / tune.fast) ** 2)) * (1 - 0.35 * wide);
    const lock = (flat * flat * Math.tan(spec.steer)) / spec.wheelbase;
    // How far the tail can come loose. A car too slow to use up its grip on full lock rolls round a
    // corner, its rear wheels following the front. The handbrake always slides it.
    const bite = Math.max(smoothstep((lock / g - tune.bite[0]) / (tune.bite[1] - tune.bite[0])), this.yank);
    const rear = Math.max(...car.wheels.map((w) => w.rest.z));
    const out = slide + (1 - bite) * Math.atan((rear * body.angular.dot(body.up)) / flat);
    this.stepOut = out;

    // The pull that brings the tail back into line, and what weakens it.
    const quick = clamp((flat - 25) / 25, 0, 1);
    let spring = tune.spring * (1 + 0.35 * quick);
    spring *= 1 - 0.62 * clamp(tune.power * this.gas * layout * punch * heavy, -0.3, 1.35) * (1 - 0.25 * quick);
    spring *= 1 - tune.lift * Math.max(this.lift, 0.7 * braking) * heavy;
    spring *= 1 - tune.loose * loose;
    spring *= 1 - tune.handbrake * this.yank;
    spring *= 1 - 0.78 * clamp(tune.flick * this.fling * heavy, 0, 1.15);
    spring = Math.max(spring, 2);
    const damp = 2 * tune.damping * Math.sqrt(spring) + 0.8;
    const push = tune.push * heavy * (1 - 0.3 * quick) * (1 - 0.25 * loose) * (1 + tune.flick * (1.5 * thrown + 0.6 * this.fling) + 0.35 * this.yank + 0.3 * this.lift);
    const back = spring * tune.slideMost * Math.tanh(slide / tune.slideMost);

    // The path: mostly the steering, and the angle the car is already at. Big angles scrub grip away.
    const ask = clamp(0.78 * s + Math.sin(out) * 2.4 * bite, -1, 1);
    const tightest = lock * (1 + 1.5 * this.yank);
    this.side += (clamp(ask * g, -tightest, tightest) - this.side) * ease(dt, 0.09);
    const turn = this.side / flat;
    // Bend the travel by that much from where it was; anything else that pushed the car sideways is resisted up to the grip.
    const off = wrap((this.path ?? travel) + turn * dt - travel);
    const limit = ((g * 1.2 + 0.3 * gravity) * dt) / flat;
    const bend = clamp(off, -limit, limit) * hold;
    // Corners and slides cost speed; the throttle covers most of it.
    const scrub = gravity * (0.1 * Math.abs(ask) * Math.min(1, flat / 20) + 0.55 * Math.sin(Math.abs(out)) * (1 - 0.75 * this.gas)) * grip * hold;
    const kept = Math.max(0, 1 - (scrub * dt) / flat);
    const cos = Math.cos(bend) * kept,
      sin = Math.sin(bend) * kept;
    body.velocity = new V3(v.x * cos + v.z * sin, v.y, v.z * cos - v.x * sin);
    this.path = Math.atan2(-body.velocity.x, -body.velocity.z);

    // The nose about the path. A knock turns the car; the small twist of a braked or driven front wheel doesn't.
    const up = body.up,
      yaw = body.angular.dot(up);
    const knock = this.yaw === null ? yaw - turn - this.swing : yaw - this.yaw;
    const swing = this.swing + (this.yaw === null || Math.abs(knock) > 0.15 ? knock : 0);
    // Rolling, it turns at just the rate that keeps the rear axle from going sideways.
    const rolling = (-flat * Math.sin(slide)) / rear - turn;
    this.swing = swing + bite * (push * s - back - damp * swing) * dt + (1 - bite) ** tune.giveWay * (rolling - swing) * ease(dt, tune.follow);
    body.angular = body.angular.addScaled(up, (turn + this.swing - yaw) * hold);
    this.yaw = body.angular.dot(up);
    this.slide = slide;

    // What the tires show: singing as they near their grip, sliding once the tail is out.
    const work = Math.abs(this.side) / Math.max(1, g),
      angle = Math.abs(out);
    for (const w of down) {
      w.effort = clamp((work - 0.5) / 0.5, 0, 1) * hold;
      const past = angle - (w.front ? 0.16 : 0.1);
      if (past > 0 && flat > 6) {
        w.skidding = true;
        w.slide = Math.max(w.slide, flat * Math.sin(Math.min(1.4, past + 0.04)));
      }
    }
  }

  /**
   * Leans the body out of the bend, never past a share of what would tip it and less the farther
   * it has leaned already, with the swing from side to side damped: a tall car never trips.
   */
  leanBody({ spec, body, wheels }: Car) {
    const a = this.side * this.hold;
    const arm = Math.min(spec.cgHeight, (arcadeTune.lean * (spec.track / 2) * gravity) / Math.max(1, Math.abs(a)));
    let n = new V3();
    for (const w of wheels) if (w.contact) n = n.add(w.normal);
    const ahead = body.forward;
    // Positive with the right side low, as the torque about forward is.
    const lean = n.length() > 1e-6 ? Math.asin(clamp(-body.right.dot(n.normalize()), -1, 1)) : 0;
    const out = a * lean > 0 ? clamp(1 - Math.abs(lean) / 0.14, 0, 1) : 1;
    const settle = body.inertia.z * this.hold * (5 * body.angular.dot(ahead) + 30 * Math.sign(lean) * Math.max(0, Math.abs(lean) - 0.1));
    body.applyTorque(ahead.scale(arm * spec.mass * a * out - settle));
  }
}
