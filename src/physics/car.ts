import type { CarSpec } from '../gameplay/vehicles';
import { Quat, V3, approach, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { bodyCircles } from './body-circles';
export { bodyCircles } from './body-circles';
import { Trailer } from './trailer';
import { Vehicle, Wheel } from './vehicle';
import { bellyDrag, type PhysicsWorld } from './world';
import { trackRules } from '../gameplay/turrets';
import { MtbTrickController, mtbRules } from '../gameplay/mtb';

export interface CarControls {
  /** 0–1 accelerator; negative values drive in reverse. */
  throttle: number;
  /** 0–1 brake pedal. */
  brake: number;
  /** AI controllers already choose the pedal force for their maneuver. */
  directBrake?: boolean;
  /** -1 (full left) to 1 (full right). */
  steer: number;
  handbrake: boolean;
  /**
   * Steering from the touch stick: a share of the hardest steady turn the tires hold at this
   * speed, not of full lock (specs/30-touch-controls.md#steering-by-speed).
   */
  byStick?: boolean;
}

export const stickSteering = {
  /** The front tires' slip added to the turn's geometric angle, as a share of their peak slip (a car's 8° gives 1.4°). */
  slip: 0.18,
};

/**
 * Grip at speed (specs/04-driving-physics.md#grip-at-speed): the cornering rating holds up to
 * `from` m/s and rises evenly by `most` of itself by `to`. At a fixed rating a car's turn rate
 * falls with speed (g / speed), and steering felt as if it faded on the highway.
 */
export const speedGrip = { from: 12, to: 30, most: 0.12 };

/** How hard a vehicle corners at full steering at `speed`, m/s, in g: its rating, more at speed, never past 85% of its grip. A tank's tracks keep theirs. */
export function ratingAt(spec: CarSpec, speed: number) {
  if (spec.tracks) return spec.cornering;
  const rise = clamp((Math.abs(speed) - speedGrip.from) / (speedGrip.to - speedGrip.from), 0, 1) * speedGrip.most;
  return Math.max(spec.cornering, Math.min(spec.cornering * (1 + rise), 0.85 * spec.grip));
}

/**
 * The front wheels' angle that full stick asks for at `speed`, m/s: the angle for a steady turn
 * at the cornering rating at that speed (wheelbase × sideways acceleration / speed²), plus a
 * little for the tires' slip (`peakSlip`, rad), and never past full lock. Slow, it's full lock.
 */
export function stickLock(spec: CarSpec, speed: number, peakSlip: number) {
  const v = Math.max(Math.abs(speed), 1);
  return Math.min(spec.steer, (spec.wheelbase * ratingAt(spec, speed) * gravity) / (v * v) + stickSteering.slip * peakSlip);
}

/** How much more the rear tires grip than the fronts, by default (all-wheel drive). */
export const rearGrip = 1.1;

/**
 * How each drivetrain feels. Front drive understeers a little: its rear tires grip a touch
 * more, and on the throttle the front tires, pulling as well as steering, let the nose run
 * wide. Rear drive oversteers a little: on the throttle the push from behind tightens the
 * line, and stability control lets it rotate a bit more. All-wheel drive is neutral, and with
 * four driven wheels it grips better on loose ground and climbs what the others can't. The
 * shares scale with how hard the engine pulls (see `pull`), so they fade at speed.
 */
export const drivetrains = {
  front: { rearGrip: 1.14, onPower: -0.14, leeway: 0, loose: 1 },
  all: { rearGrip, onPower: 0, leeway: 0, loose: 1.15 },
  rear: { rearGrip, onPower: 0.08, leeway: 0.2, loose: 1 },
} as const satisfies Record<CarSpec['drive'], { rearGrip: number; onPower: number; leeway: number; loose: number }>;

/** Reverse gear: its top speed (m/s, about 20 mph) and its pull, as a share of the car's weight. */
export const reverse = { top: 9, pull: 0.4 };

/** Loose ground, where cars slide: dirt, grass, sand and mud. */
/** Chains: they cap a car at 50 km/h. */
export const chainRules = { top: 50 / 3.6 };
/** A snowmobile off the snow: no faster than `bare` m/s, grinding (drag per m/s of speed, per kg). */
export const snowmobileRules = { bare: 6, grind: 0.6 };

const loose = (surface: string) => surface !== 'pavement' && surface !== 'water';
/** Loose under a tire: off the pavement, or in snow or slush (not on ice), where all-wheel drive and knobby tires help. */
const looseUnder = (w: Wheel) => loose(w.surface) || (w.snow !== null && w.snow.condition !== 'ice');

/**
 * A powerful rear-drive car (over 90 W/kg): its traction control lets full throttle take grip
 * from cornering, so flooring it in a slow corner kicks the tail out.
 */
export const powerSlides = (spec: CarSpec) => !spec.bike && spec.drive === 'rear' && spec.power / spec.mass > 90;

export const aeroLoad = (speed: number) => Math.min(1.6, 0.2 * (speed * 0.036) ** 2);
export const tireHeat = (heat: number, work: number, dt: number) => clamp(heat + dt * (3 * work - 1) / 90, 0, 1);

export class Car extends Vehicle {
  heat = 0;

  private get compound() {
    return this.spec.formula ? 0.88 + 0.12 * this.heat : 1;
  }

  controls: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Engine health: 1 is full power, 0 a dead engine. */
  power = 1;
  /** Current front-wheel angle in radians (positive is right). */
  steerAngle = 0;
  /** The steering keys, eased in and out: -1 (full left) to 1 (full right). */
  steerInput = 0;
  /** Turning in hard: briefly lets the front tires past their grip (0 to 1). */
  private bite = 0;
  /** A deliberate low-speed power slide. Keep the entry and exit thresholds
   * apart so a single bend cannot chatter in and out of traction control. */
  private powerSlide = false;
  /** Smoothed front-tire grip for the steering (see `frontGrip`). */
  private frontShare: number;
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
  /** Share of the front tires' grip the steering asks for (0 straight, about 1 at the limit). */
  private cornering = 0;
  /** Cooldown remaining before the next mountain-bike bunny hop (s). */
  private hopCooldown = 0;
  /** The last step's length (s) and world, for the balance after it. */
  private stepDt = 1 / 120;
  private stepWorld: PhysicsWorld | null = null;
  /** Airborne trick controller for mountain bikes (specs/52-autumn.md#downhill-mountain-biking). */
  readonly tricks: MtbTrickController | null;

  readonly trailer?: Trailer;

  override place(world: PhysicsWorld, x: number, z: number, yaw: number, fromY = 1e4) {
    super.place(world, x, z, yaw, fromY);
    this.trailer?.place(world);
  }

  override footprint() {
    const circles = super.footprint();
    if (this.trailer) circles.push(...this.trailer.footprint());
    return circles;
  }

  constructor(readonly spec: CarSpec) {
    const inertiaBox = RigidBody.box(spec.mass, spec.width, spec.height * 0.6, spec.length);
    super(spec.mass, inertiaBox.inertia, spec.cgHeight);
    if (spec.style === 'transporter') this.trailer = new Trailer(this);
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
              pavementSlip: spec.style === 'sport' ? 4 * (Math.PI / 180) : undefined,
            },
            spec.cgHeight,
          ),
        );
      }
    // Model frame: the front bumper is frontOverhang ahead of the front axle.
    const nose = frontZ - spec.frontOverhang,
      tail = nose + spec.length;
    if (spec.formula) for (const wheel of this.wheels) wheel.patch = { slip: 0, longitudinal: 0, lateral: 0, limit: 0 };
    const w = spec.width / 2;
    for (const x of [-w, w])
      for (const z of [nose, tail])
        for (const y of [spec.clearance, spec.height]) this.hull.push(new V3(x * 0.95, y, z * 0.97));
    this.hull.push(new V3(0, spec.height, (nose + tail) / 2));
    for (const c of bodyCircles(spec.length, spec.width, !spec.bike, spec.tracks)) this.circles.push({ ...c, z: nose + c.z });
    this.bottom = spec.clearance;
    this.top = spec.height;
    // Steady-state aerodynamic drag: for mountain bikes, lower drag lets gravity carry descents
    // up to ~22 m/s while pedaling still caps at `spec.topSpeed` (11 m/s) on flat ground.
    this.drag = spec.style === 'mountainBike' ? 0.55 : spec.power / spec.topSpeed ** 3;
    this.tricks = spec.style === 'mountainBike' ? new MtbTrickController() : null;
    // A snowmobile's skis and track grip like snow tires and float on powder (specs/48-seasons.md#snowmobiles).
    if (spec.style === 'snowmobile') {
      this.tires = 'snow';
      this.floatsOnSnow = true;
    }
    // The snowplow runs on snow tires (specs/48-seasons.md#the-snowplow).
    if (spec.style === 'plow') this.tires = 'snow';
    // Bikes brake only as hard as they can without lifting the rear wheel. A mountain bike's
    // trail disc brakes go as far as they can on a 30° slope with the trail-hugging push holding
    // it down: the brakes pull at the wheels' centers, (cgHeight − wheelRadius) under the center
    // of gravity, with a 10% margin (specs/52-autumn.md#r3--the-downhill-feel).
    const stoppie = (0.75 * spec.mass * gravity * (spec.wheelbase / 2 + spec.cgBehind)) / spec.cgHeight;
    const trailStoppie =
      (0.9 * spec.mass * gravity * (Math.cos(mtbRules.stoppieSlope) + mtbRules.downforce) * (spec.wheelbase / 2 + spec.cgBehind)) /
      (spec.cgHeight - spec.wheelRadius);
    this.brakeForce =
      spec.style === 'mountainBike'
        ? Math.min(spec.mass * gravity * 1.15, trailStoppie)
        : spec.bike
          ? Math.min(spec.mass * gravity * 1.3, stoppie)
          : spec.mass * gravity * 1.3;
    this.wheelieLimit = (0.8 * spec.mass * gravity * (spec.wheelbase / 2 - spec.cgBehind)) / spec.cgHeight;
    this.frontShare = spec.grip;
  }

  /** A snowmobile with none of its runners on snow or ice: scraping over bare ground. */
  private scraping() {
    if (!this.floatsOnSnow) return false;
    const down = this.wheels.filter((w) => w.contact);
    return down.length > 0 && !down.some((w) => w.snow !== null || w.surface === 'ice');
  }

  protected wheelInput(wheel: Wheel) {
    const { spec, controls } = this;
    const driven = spec.drive === 'all' || (spec.drive === 'front') === wheel.front;
    const drivenCount = spec.drive === 'all' ? 4 : 2;
    let drive = 0;
    if (driven && !this.flooded) {
      const speed = Math.abs(this.speed);
      // Power-limited force, generous at low speed so heavy cars still climb.
      const available = this.available(speed);
      // Bikes: traction control holds the drive below what would lift the front wheel. On a
      // motorcycle it also keeps enough weight on the front in a turn to steer, as a rider
      // eases the throttle. (Pedals never get near lifting it.)
      const ease = spec.bike === 'motorcycle' ? clamp((1 - 0.9 * this.cornering) / 0.8, 0.1, 1) : 1;
      const limit = spec.bike ? this.wheelieLimit * ease : Infinity;
      // Chains slap above 50 km/h: the engine won't push on past it (specs/48-seasons.md#snow-tires-and-chains).
      // A snowmobile off the snow scrapes along no faster than 6 m/s.
      const chained = (this.tires === 'chains' && speed > chainRules.top) || (this.scraping() && speed > snowmobileRules.bare) ? 0 : 1;
      if (controls.throttle >= 0) drive = (controls.throttle * Math.min(available, limit) * chained) / drivenCount;
      else {
        // Reverse gear: gentler than first, easing off over the last 1.5 m/s to its top speed.
        const ease = clamp(((this.trailer ? 4 : reverse.top) + this.speed) / 1.5, 0, 1);
        const force = Math.min(available, spec.mass * gravity * (this.trailer ? 0.16 : reverse.pull)) * ease;
        drive = (controls.throttle * force) / drivenCount;
      }
    }
    const bias = spec.formula ? (wheel.front ? 0.48 : 0.52) : wheel.front ? 0.6 : 0.4;
    // Trail braking. At full steering ease the pedal progressively, keeping
    // enough grip to tighten the turn as the car slows. No change to a stop
    // in a straight line or to the handbrake.
    const trail = !spec.formula && !controls.directBrake && powerSlides(spec) && !controls.handbrake && this.speed > 0 && !looseUnder(wheel)
      ? 1 - (spec.style === 'sport' ? 0.48 : 0.4) * Math.min(this.cornering, Math.abs(this.steerInput)) * clamp((this.speed - 3) / 6, 0, 1) : 1;
    const offroad = this.offroad(wheel);
    return {
      drive,
      brake: (controls.brake * this.brakeForce * (spec.formula ? 1.22 * (1 + aeroLoad(this.speed)) : 1) * trail * bias) / 2,
      locked: controls.handbrake && !wheel.front,
      // The rear tires grip a little more than the fronts, so at the limit the nose runs wide
      // (understeer) rather than the tail stepping out: the stable setup of real cars. How much
      // more depends on the drivetrain.
      // A tracked hull's tracks scrub sideways while it turns.
      grip: spec.grip * this.compound * offroad * (wheel.front ? 1 : spec.bike ? rearGrip : this.feel.rearGrip) * (spec.tracks && Math.abs(this.steerInput) > 0.05 ? trackRules.scrub : 1),
      // Powerful rear-drive cars can spin their rear tires, on pavement; loose ground is
      // slippery enough already.
      traction: !this.powerSlide || looseUnder(wheel),
    };
  }

  /** Hops a rolling mountain bike off the ground (specs/52-autumn.md#downhill-mountain-biking). */
  bunnyHop(): boolean {
    if (this.spec.style !== 'mountainBike' || this.hopCooldown > 0) return false;
    if (!this.wheels.some((w) => w.contact) || this.speed < mtbRules.bunnyHopMinSpeed) return false;
    this.hopCooldown = mtbRules.bunnyHopCooldown;
    this.body.wake();
    this.body.velocity = this.body.velocity.add(new V3(0, mtbRules.bunnyHopSpeed, 0));
    return true;
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    if (this.hopCooldown > 0) this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    this.stepDt = dt;
    this.stepWorld = world;
    const { spec, controls, body } = this;
    // The keys turn the wheel in over about 0.12 s when slow, easing to 0.36 s at 30 m/s (a bike
    // 0.14 s to 0.41 s), so a tap at speed is a small correction; it comes back to center in 60%
    // of that. `quick` makes every vehicle's steering 10% more responsive than it first was.
    const speed = Math.abs(this.speed);
    // Respond to turn-in while the pedal is already down. The normal key
    // ramp otherwise spends much of a short braking zone going straight.
    const braking = powerSlides(spec) && !controls.handbrake ? clamp((controls.brake - 0.02) / 0.98, 0, 1) : 0;
    if (spec.formula) {
      body.applyForce(body.up.scale(-aeroLoad(speed) * spec.mass * gravity));
      // Drive is limited to the powered axle and, at speed, engine power.
      // Braking and cornering have all four contact patches available.
      let lateral = 0, drive = 0, braking = 0, grip = 0, rear = 0;
      for (const w of this.wheels) if (w.contact && w.patch) {
        const f = w.patch;
        lateral += f.lateral;
        grip += f.limit;
        braking += Math.max(0, -f.longitudinal);
        if (!w.front) {
          rear += f.limit;
          drive += Math.max(0, f.longitudinal);
        }
      }
      const available = Math.min(rear, this.available(speed));
      const work = speed > 0.3 && grip ? Math.hypot(lateral / grip, braking / grip, available > 0 ? drive / available : 0) : 0;
      this.heat = tireHeat(this.heat, Math.min(1, work), dt);
    }
    const trailBrake = spec.style === 'sport' && this.wheels.every(w => w.surface === 'pavement' && !w.snow)
      ? braking * clamp((this.speed - 3) / 6, 0, 1) : 0;
    const quick = spec.style === 'mountainBike' ? 1.45 : 1.1 + 1.8 * trailBrake;
    const turnIn = (spec.bike ? 0.15 + 0.3 * clamp(speed / 30, 0, 1) : 0.13 + 0.27 * clamp(speed / 30, 0, 1)) / quick;
    const back = Math.sign(controls.steer) !== Math.sign(this.steerInput) || Math.abs(controls.steer) < Math.abs(this.steerInput);
    const before = Math.abs(this.steerInput);
    this.steerInput = approach(this.steerInput, controls.steer, dt / (back ? turnIn * 0.6 : turnIn));
    // The bite of turning in: up while the wheel goes in, fading over about 0.6 s once it stops.
    this.bite = Math.abs(this.steerInput) > before + 1e-6 ? Math.min(1, this.bite + dt / 0.15) : Math.max(0, this.bite - dt / 0.6);
    if (powerSlides(spec) && !spec.formula) {
      // Keep enough rear grip to follow the steering even when the gas key is
      // fully down. Only a tight turn punched from low speed breaks it loose.
      const lock = Math.abs(this.steerInput);
      this.powerSlide = this.powerSlide
        ? speed < 18 && lock > 0.6 && controls.throttle > 0.7
        : speed < 12 && lock > 0.85 && controls.throttle > 0.9;
    }
    if (spec.tracks) this.turnTracks();
    // The stick normally asks for a steady turn. Leave room for the same
    // turn-in as the keys when the stick is pulled hard diagonally back.
    const peakSlip = this.wheels[0].peakSlip;
    const lock = controls.byStick && !spec.tracks
      ? Math.min(spec.steer, stickLock(spec, speed, peakSlip) + 2 * trailBrake * peakSlip * Math.abs(controls.steer))
      : spec.steer;
    let target = this.steerInput * lock;
    // Rolling forward, the front wheels turn only so far past the way the front of the car is
    // actually going: by the tires' slip for a turn at the car's rating (or all they can give,
    // on a slippery surface). So full steering corners at the rating at any speed, never skids
    // the front tires, and steers into a slide by itself.
    const assist = clamp((this.speed - 1) / 2, 0, 1);
    let slip = 0,
      track = 0;
    if (assist > 0) {
      const front = this.wheels.filter((w) => w.front);
      const axle = front.reduce((sum, w) => sum.add(w.rest), new V3()).scale(1 / front.length);
      const v = body.pointVelocity(body.toWorld(axle));
      track = Math.atan2(v.dot(body.right), v.dot(body.forward));
      const grip = this.frontGrip(dt);
      const peak = front[0].peakSlip;
      // On loose ground a car's front tires run past their grip at full lock: it slides wide,
      // scrabbling, and grips again as soon as you ease off.
      const sliding = !spec.bike && !this.trailer && front.some((w) => w.contact && looseUnder(w));
      // On the throttle, front drive runs a little wide and rear drive tucks in a little.
      const pull = this.pull() * (powerSlides(spec) && !this.powerSlide ? 0.25 : 1);
      const power = pull * this.feel.onPower;
      const rated = this.rating(speed);
      const ratedSlip = peak * Math.min(0.85, rated / grip) * (1 + power);
      // Braking at steered wheels pulls against the turn. Restore part
      // of that lost side force without asking the tire to pass its peak.
      const steady = Math.min(peak, ratedSlip * (1 + 0.16 * braking + 0.26 * trailBrake));
      slip = sliding ? peak * 1.8 : steady;
      // A car's front tires squeal once pushed 15% past what a steady turn at its rating needs:
      // turning in hard, or sliding.
      if (!spec.bike) for (const w of front) w.squealAt = assist >= 1 ? Math.min(steady * 1.15, peak * 1.6) : peak * 1.6;
      // Turning in hard, a car's front tires bite past their grip for a moment (a squeal and a
      // little slide), easing back to the rating over about half a second as you hold the turn.
      const bite = spec.bike || spec.formula || this.trailer ? 0 : this.bite * Math.abs(this.steerInput);
      slip += (peak * 1.15 - slip) * bite;
      const held = clamp(target, track - slip, track + slip);
      target = clamp(target + (held - target) * assist, -spec.steer, spec.steer);
      // Stability control: never turning faster than the rating (or the ground, if less)
      // allows at this speed, plus 10%. Turning faster means the rear is stepping out, so the
      // steering backs off in step. Positive yaw turns left, where the steering is negative.
      // It allows more on loose ground, and while a powerful rear-drive car is floored.
      const rating = Math.min(rated, 0.85 * grip);
      const leeway =
        (sliding ? 1.25 : this.powerSlide ? 1.6 : 1.1) + 0.1 * bite + pull * this.feel.leeway;
      const most = ((rating * gravity) / Math.max(this.speed, 3)) * leeway;
      const yaw = body.angular.dot(body.up);
      const over = Math.abs(yaw) - most;
      if (over > 0) target = clamp(target + Math.sign(yaw) * ((spec.wheelbase * over) / Math.max(this.speed, 3)) * 2 * assist, -spec.steer, spec.steer);
    }
    // The hitch must turn on a wider circle than the trailer wheelbase.
    // Otherwise sustained full lock folds the combination even going forward.
    if (this.trailer && this.speed >= 0) {
      const lock = Math.atan(spec.wheelbase / 12.7);
      target = clamp(target, -lock, lock);
    }
    if (this.trailer && this.speed < 0 && target * this.trailer.angle < 0)
      target *= clamp((1.28 - Math.abs(this.trailer.angle)) / 0.35, 0, 1);
    this.steerAngle = approach(this.steerAngle, target, (spec.bike ? 6 : 7) * quick * dt);
    // How much of the front tires' grip the steering asks for (0 to 1). A motorcycle rider eases
    // the throttle for a turn at once, and rolls it back on over about two thirds of a second.
    const asking = assist > 0 ? Math.min(1, (Math.abs(this.steerAngle - track) / this.wheels[0].peakSlip) * assist) : 0;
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
    // Mountain bike downhill trail stability (specs/52-autumn.md#r3--the-downhill-feel): a
    // trail-hugging push into the ground, along its normal, when rolling or braking on it (not
    // hopping), so small creases don't kick the tires airborne and the brakes can bite without
    // the push speeding it downhill; a drag past 18 m/s, so gravity tops out about 22 m/s; and
    // light yaw damping riding straight, fading out as the steering comes in.
    if (spec.style === 'mountainBike' && this.wheels.some((w) => w.contact)) {
      if (this.hopCooldown <= 0 && (speed > 3 || controls.brake > 0)) {
        let n = new V3();
        for (const w of this.wheels) if (w.contact) n = n.add(w.normal);
        body.applyForce(n.normalize().scale(-spec.mass * gravity * mtbRules.downforce));
      }
      const over = clamp((v.length() - mtbRules.dragFrom) / (mtbRules.dragFull - mtbRules.dragFrom), 0, 1);
      if (over > 0) body.applyForce(v.normalize().scale(-spec.mass * gravity * mtbRules.dragMost * over));
      const straight = 1 - Math.abs(controls.steer) / 0.1;
      if (straight > 0 && speed > 4) {
        const yawRate = body.angular.dot(body.up);
        body.applyLocalTorque(new V3(0, -body.inertia.y * yawRate * 3.5 * straight, 0));
      }
      // The rider keeps it tracking: over the 5 m terrain's facets on a steep slope the tires
      // barely load, and a nose knocked off line would swing on, so the heading is drawn onto the
      // way it's going (its slip, rad) and its turning onto the path's.
      if (this.speed > 4) {
        const slip = Math.atan2(v.dot(body.right), Math.max(1, v.dot(body.forward)));
        const yawRate = body.angular.dot(body.up);
        body.applyLocalTorque(new V3(0, -body.inertia.y * (mtbRules.track.slip * slip + mtbRules.track.rate * (yawRate - this.pathRate)), 0));
      }
    }
    // Water: deep water floods the engine and drags the car.
    const depth = world.waterLevel - Math.min(...this.wheels.map((w) => w.groundY));
    const wet = clamp((depth - 0.2) / 0.6, 0, 1);
    if (wet > 0) body.applyForce(v.scale(-spec.mass * 1.5 * wet));
    // On the bottom, or sunk whichever way up it lies (on its side or roof no wheel touches).
    if ((depth > 0.7 && this.wheels.some((w) => w.contact)) || body.position.y < world.waterLevel - 0.7) this.flooded = true;
    // Snow deeper than the car is high drags on its belly (specs/48-seasons.md#grip): a low car bogs down.
    const snow = Math.max(0, ...this.wheels.map((w) => (w.contact && w.snow ? w.snow.depth : 0)));
    const flat = Math.hypot(v.x, v.z);
    // A snowmobile on bare ground grinds along on its skis and track.
    if (this.scraping() && flat > 0.05) body.applyForce(new V3(-v.x, 0, -v.z).scale(spec.mass * snowmobileRules.grind));
    if (snow > spec.clearance && flat > 0.05 && !this.floatsOnSnow) {
      const pull = (spec.mass * gravity * bellyDrag(snow, spec.clearance) * Math.min(1, flat / 3)) / flat;
      body.applyForce(new V3(-v.x * pull, 0, -v.z * pull));
    }
  }

  /**
   * Parked with the brakes on, all its wheels down, on a slope no steeper than its tires grip:
   * every wheel is braked, so they hold up to their friction (on ice, a hill still slides).
   */
  protected override braced() {
    const { controls, spec } = this;
    if (this.driven || !controls.handbrake || controls.brake <= 0 || !this.wheels.every((w) => w.contact)) return false;
    let n = new V3();
    for (const w of this.wheels) n = n.add(w.normal);
    n = n.normalize();
    const grade = Math.hypot(n.x, n.z) / Math.max(n.y, 1e-3);
    return this.wheels.every((w) => grade < spec.grip * w.surfaceGrip);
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
  protected override afterIntegrate(dt: number) {
    if (this.trailer && this.stepWorld) this.trailer.follow(this.stepWorld, dt);
    const { spec, body } = this;
    if (!spec.bike) return;
    let ground = new V3();
    for (const w of this.wheels) if (w.contact) ground = ground.add(w.normal);
    if (ground.length() < 1e-6) {
      // Mountain bikes stay predictable over jumps instead of catapulting skyward or twirling
      // off ramp lips (tricks are drawn by MtbTrickController): the rotation dies away by
      // exp(-4·dt), the nose eases toward the flight path (up and down, and side to side) at up
      // to 3 rad/s, and in the last
      // second before it comes down, toward the slope it'll land on (within 4°), as a rider sets
      // up a landing; and the bike rolls back upright (specs/52-autumn.md#r3--the-downhill-feel).
      if (spec.style === 'mountainBike') {
        const dt = this.stepDt;
        if (body.velocity.y > 6.5) body.velocity = new V3(body.velocity.x, 6.5, body.velocity.z);
        let w = body.angular.scale(Math.exp(-mtbRules.airSpin * dt));
        const v = body.velocity,
          flat = Math.hypot(v.x, v.z);
        if (flat > 2) {
          const path = Math.atan2(v.y, flat),
            have = Math.asin(clamp(body.forward.y, -1, 1));
          let want = path,
            near = 0;
          const world = this.stepWorld;
          if (world) {
            const p = body.position,
              dx = v.x / flat,
              dz = v.z / flat;
            const below = world.ground(p.x, p.z, p.y).y,
              ahead = world.ground(p.x + dx * 2, p.z + dz * 2, p.y).y;
            const slope = Math.atan2(ahead - below, 2);
            const height = p.y - spec.cgHeight - below;
            // Closing on the ground (falling faster than it falls away): all the way by 0.5 s from landing.
            const closing = flat * Math.tan(slope) - v.y;
            near = closing > 0.1 ? clamp((1 - Math.max(0, height) / closing) / 0.4, 0, 1) : 0;
            const margin = (4 * Math.PI) / 180;
            want = path + (clamp(path, slope - margin, slope + margin) - path) * near;
          }
          // Positive about the right-hand axis lifts the nose.
          const right = body.right;
          const pitchRate = w.dot(right);
          // The flight path itself bends down at g·cos(path) / speed: follow that, and close the gap.
          const bend = ((-gravity * Math.cos(path)) / Math.max(v.length(), 1)) * (1 - near);
          const toward = clamp(bend + (want - have) * 6, -mtbRules.noseRate, mtbRules.noseRate);
          w = w.addScaled(right, (toward - pitchRate) * (1 - Math.exp(-8 * dt)));
          // And turns with it: the heading eases onto the way it's flying, so it lands rolling straight.
          const fwd = body.forward;
          const turn = Math.atan2(fwd.x * v.z - fwd.z * v.x, fwd.x * v.x + fwd.z * v.z);
          // Positive about up turns the nose left (toward -x when facing -z), so a path to the right is a negative turn.
          const yawRate = w.y;
          const swing = clamp(-turn * 6, -mtbRules.noseRate, mtbRules.noseRate);
          w = new V3(w.x, yawRate + (swing - yawRate) * (1 - Math.exp(-8 * dt)), w.z);
        }
        body.angular = new V3(clamp(w.x, -1.8, 1.8), clamp(w.y, -2.5, 2.5), clamp(w.z, -1.8, 1.8));
        const f = body.forward;
        const roll = Math.asin(clamp(body.right.dot(new V3(0, 1, 0)), -1, 1));
        body.orientation = Quat.axisAngle(f, roll * (1 - Math.exp(-18 * dt))).multiply(body.orientation).normalize();
      }
      return;
    }
    if (spec.style === 'mountainBike') {
      if (body.velocity.y > 6.5) body.velocity = new V3(body.velocity.x, 6.5, body.velocity.z);
      // Over a lip at speed the suspension bottoms out on the front wheel first: pitching up no
      // faster than a rider rolls over it, it leaves the lip nose-up, not flipping.
      const pitch = body.angular.dot(body.right);
      const most = mtbRules.lipPitch;
      if (Math.abs(pitch) > most) body.angular = body.angular.addScaled(body.right, clamp(pitch, -most, most) - pitch);
    }
    const riding = clamp((Math.abs(this.speed) - 1) / 3, 0, 1);
    const upright = ground.normalize().scale(1 - riding).add(new V3(0, riding, 0)).normalize();
    // Positive rotation about forward lowers the right side, undoing roll (right side up).
    const f = body.forward;
    const roll = Math.asin(clamp(body.right.dot(upright), -1, 1));
    body.orientation = Quat.axisAngle(f, roll).multiply(body.orientation).normalize();
    body.angular = body.angular.addScaled(f, -body.angular.dot(f));
  }

  /**
   * A tracked hull has no steered wheels: A and D set the rate its nose swings at (A always
   * left), quickest standing still, where it pivots in place, and gentler at speed. Driving
   * one track ahead of the other is modeled as a torque toward that rate while it's on the ground.
   */
  private turnTracks() {
    const { body } = this;
    if (!this.wheels.some((w) => w.contact) || this.flooded) return;
    const speed = Math.abs(this.speed);
    const most = trackRules.pivot + (trackRules.atSpeed - trackRules.pivot) * clamp(speed / trackRules.speedForSlowest, 0, 1);
    const want = -this.steerInput * most * this.power;
    const rate = body.angular.dot(body.up);
    body.applyLocalTorque(new V3(0, body.inertia.y * (want - rate) * trackRules.gain, 0));
  }

  /**
   * How hard the steering lets it corner, in g: its rating at this speed, or on a trail (its
   * front tire on loose ground) a mountain bike's trail rating, plus the tan of the ground's bank
   * where it leans into the turn (specs/52-autumn.md#r3--the-downhill-feel).
   */
  private rating(speed: number) {
    const { spec } = this;
    const rated = ratingAt(spec, speed);
    if (spec.formula) return rated * this.compound * (1 + aeroLoad(speed));
    if (spec.trailCornering === undefined) return rated;
    const front = this.wheels.filter((w) => w.front && w.contact);
    if (!front.length || !front.every(looseUnder)) return rated;
    let n = new V3();
    for (const w of this.wheels) if (w.contact) n = n.add(w.normal);
    n = n.normalize();
    // Steering right (positive), the ground leaning right leans into the turn.
    const into = Math.sign(this.steerInput) * n.dot(this.body.right);
    const bank = Math.min(Math.max(0, into) / Math.max(0.5, Math.sqrt(1 - into * into)), Math.tan((35 * Math.PI) / 180));
    return Math.max(rated, spec.trailCornering) + bank;
  }

  /** Knobby (or slick) tires change grip off the pavement, and all-wheel drive helps there. */
  private offroad(wheel: Wheel) {
    if (!looseUnder(wheel)) return 1;
    const base = this.spec.offroadGrip ?? 1;
    const trail = this.spec.style === 'mountainBike' ? 1.35 : 1;
    return base * trail * (this.spec.bike ? 1 : this.feel.loose);
  }

  /**
   * The engine's full drive force at a speed, N: its power, held to the car's launch limit
   * going straight. The limit lifts as the steering turns in, gone at full lock, so the
   * powerful cars still kick their tails out in a slow corner (specs/04-driving-physics.md#launch).
   */
  private available(speed: number) {
    const { spec } = this;
    // Mountain bike pedaling still caps at ~11 m/s on flat ground, while downhill gravity coasts faster.
    if (spec.style === 'mountainBike' && speed > spec.topSpeed - 0.5) {
      const fade = clamp((spec.topSpeed + 0.3 - speed) / 0.8, 0, 1);
      if (fade <= 0) return 0;
      return ((spec.power * this.power) / Math.max(speed, 4)) * fade;
    }
    const force = (spec.power * this.power) / Math.max(speed, 4);
    if (spec.launch === undefined) return force;
    // A turn mustn't release the tractor's torque limit. Reserve a little
    // extra pull for steep grades without making it lunge on the flat.
    if (this.trailer) return Math.min(force, (spec.launch + clamp(this.body.forward.y, 0, 0.12)) * spec.mass * gravity);
    const straight = 1 - Math.abs(this.steerInput);
    return straight <= 0 ? force : Math.min(force, (spec.launch * spec.mass * gravity) / straight);
  }

  /**
   * How hard the engine pulls, as a share of half the car's grip (0 to 1): full throttle at
   * low speed asks a lot of the driven tires, at high speed (where power runs out) little.
   * Bikes and reverse gear: 0.
   */
  private pull() {
    const { spec, controls } = this;
    if (spec.bike || controls.throttle <= 0) return 0;
    const available = this.available(Math.abs(this.speed));
    return controls.throttle * Math.min(1, available / (0.5 * spec.mass * gravity * spec.grip));
  }

  /** How this car's drivetrain feels (see `drivetrains`). */
  private get feel() {
    return drivetrains[this.spec.drive];
  }

  /**
   * The front tires' grip for the whole car, as a friction coefficient: on the ground under
   * them, scaled by the share of their resting weight they carry now (less when accelerating,
   * more when braking), smoothed over about 0.2 s so bumps don't flutter the steering.
   */
  private frontGrip(dt: number) {
    let grip = 0,
      rest = 0;
    for (const w of this.wheels)
      if (w.front) {
        rest += w.stiffness * w.preload;
        if (w.contact) grip += w.surfaceGrip * this.offroad(w) * w.load;
      }
    const now = this.spec.grip * this.compound * clamp(grip / Math.max(rest, 1e-6), 0.25, this.spec.formula ? 3 : 1.5);
    if (this.wheels.some((w) => w.front && w.contact)) this.frontShare += (now - this.frontShare) * (1 - Math.exp(-dt * 5));
    return this.frontShare;
  }

  /** Clears motion and flood state. */
  resetState() {
    this.flooded = false;
    this.steerAngle = 0;
    this.pathRate = 0;
    this.lastTrack = null;
    this.steerInput = 0;
    this.bite = 0;
    this.powerSlide = false;
    this.frontShare = this.spec.grip;
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  }
}
