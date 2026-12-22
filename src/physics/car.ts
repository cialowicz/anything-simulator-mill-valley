import { treads, type CarSpec } from '../gameplay/vehicles';
import { Quat, V3, approach, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { bodyCircles } from './body-circles';
export { bodyCircles } from './body-circles';
import { ArcadeHandling, arcadeTune } from './arcade';
import { Drivetrain } from './drivetrain';
import { SlideWindow } from './slide';
import { Trailer } from './trailer';
import { PhysicalTire, Vehicle, Wheel, physicalTires } from './vehicle';
import { bellyDrag, rollingDrag, type PhysicsWorld } from './world';
import { trackRules } from '../gameplay/turrets';
import { MtbTrickController, mtbRules } from '../gameplay/mtb';

/** Footprint from the nose back. The Formula car has wide rear slicks and
 * a narrower rear wing, so each gets its own corners. */
export function carCircles(spec: CarSpec) {
  const circles = bodyCircles(spec.length, spec.width, !spec.bike, spec.tracks);
  if (spec.formula) {
    for (const c of circles) if (c.x !== 0 && c.z > spec.length / 2) c.x = Math.sign(c.x) * 0.35;
    const radius = (spec.width - spec.track) / 2;
    const z = spec.frontOverhang + spec.wheelbase + spec.wheelRadius - radius;
    for (const side of [-1, 1]) circles.push({ x: side * spec.track / 2, z, radius });
  }
  return circles;
}

/** Residual brake pedal in the player's normal driving controls. */
export const minimumBrake = 0.02;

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
  /** A human driver, including a replay of the player's controls. */
  player?: boolean;
  /** Keyboard steering (WASD or arrows). Direct commands keep full travel. */
  playerKeys?: boolean;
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

/** Wider rear bike tires and the rear support on the tracked hull. */
export const rearGrip = 1.1;

/** Reverse gear: its top speed (m/s, about 20 mph) and its pull, as a share of the car's weight. */
export const reverse = { top: 9, pull: 0.4 };

/** Chains: they cap a car at 50 km/h. */
export const chainRules = { top: 50 / 3.6 };
/** A snowmobile off the snow: no faster than `bare` m/s, grinding (drag per m/s of speed, per kg). */
export const snowmobileRules = { bare: 6, grind: 0.6 };

/** A winter layer takes precedence over the surface beneath it. Ice gets no off-road bonus. */
const looseUnder = (w: Wheel) => w.snow ? w.snow.condition !== 'ice'
  : w.surface !== 'pavement' && w.surface !== 'water' && w.surface !== 'ice';

/**
 * A powerful rear-drive car (over 90 W/kg): its traction control lets full throttle take grip
 * from cornering, so flooring it in a slow corner kicks the tail out.
 */
export const powerSlides = (spec: CarSpec) => !spec.bike && spec.drive === 'rear' && (spec.basePower ?? spec.power) / spec.mass > 90;

/**
 * Driver aids, enabled by default. The dynamics lab turns them off to measure the car beneath
 * them (specs/67-dynamics-lab.md#aids).
 */
export interface Aids {
  /** Limit steering slip while preserving the direction of driver input. */
  steering: boolean;
  /** Reduce power and brake the outside front wheel during a spin. */
  stability: boolean;
  /** The engine gets only the grip cornering leaves (a motorcycle rider also eases the throttle in a turn). */
  traction: boolean;
  /** The powerful rear-drive cars ease the brakes as steering load rises, and steer quicker under braking. */
  trailBraking: boolean;
  /** The mountain bike's trail push, straight-line yaw damping and heading pull. */
  mtbTrail: boolean;
}
export const defaultAids = (enabled = true): Aids => ({
  steering: enabled, stability: enabled, traction: enabled, trailBraking: enabled, mtbTrail: enabled,
});

/** Physical handling's light aids (specs/67-dynamics-lab.md#light-aids). */
export const lightAids = {
  /** Stability control steps in past this share of the grip's turn rate: a spin starting. */
  spin: 1.15,
  /** For a tall vehicle, past this share of the turn rate that would tip it. */
  tip: 0.9,
  /** Start leaving the front some reserve when the rear reaches this fraction of peak slip. */
  rearOnset: 0.9,
  rearReserve: 0.45,
  /** Shed one peak slip per unit of fractional yaw overshoot at this speed (m/s). */
  yawSpeed: 24,
  maxYawGain: 3,
  /** Sideslip threshold, capped at the tire's nominal peak. Full cut `cutSlide` radians later. */
  slide: (8 * Math.PI) / 180,
  cutSlide: (6 * Math.PI) / 180,
  /** Excess yaw for full intervention once sideslip reaches the threshold. */
  cutOver: 0.2,
  /** As much again, it brakes the outside front wheel with up to this share of the car's weight. */
  brake: 0.4,
};

/** Physical handling's inertia: a dynamic index of 0.9 for yaw and 0.8 for pitch (specs/67-dynamics-lab.md#inertia). */
export const physicalInertia = { yaw: 0.9, pitch: 0.8 };

// Default AWD shift in front share under power and launch force in multiples of body weight.
const physicalAwd = { frontBias: 0.06, launch: 0.8 };

export const aeroLoad = (speed: number) => Math.min(1.6, 0.2 * (speed * 0.036) ** 2);
export const tireHeat = (heat: number, work: number, dt: number) => clamp(heat + dt * (3 * work - 1) / 90, 0, 1);

export class Car extends Vehicle {
  heat = 0;

  // Signed lateral acceleration in g, filtered to distinguish a sustained bend
  // from a short change of direction. See the sports car calibration in spec 68.
  private lateralLoad = 0;
  private uphillPull = 0;

  private get compound() {
    const sustained = this.spec.physical?.sustainedGrip;
    if (sustained !== undefined && !this.arcade) {
      const blend = clamp((Math.abs(this.lateralLoad) - 0.8) / 0.25, 0, 1);
      return 1 + (sustained / this.spec.grip - 1) * blend;
    }
    return this.spec.formula ? 0.88 + 0.12 * this.heat : 1;
  }

  controls: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Driver aids (see `Aids`), set independently of the tire model. */
  aids: Aids = defaultAids();
  /** How it corners with a player at the wheel: on its tires, or by flick handling where it takes it (specs/82-driving-model.md). */
  handling: 'realistic' | 'arcade' = 'realistic';
  private readonly flick = new ArcadeHandling();
  /** Whether flick handling suits it: four wheels, no trailer, and no handling of its own. */
  get takesArcade() {
    const { spec } = this;
    return !spec.bike && !spec.tracks && !spec.formula && !this.trailer && spec.style !== 'snowmobile';
  }
  /** On flick handling now: only with a player driving. */
  get arcade() {
    return this.handling === 'arcade' && !!this.controls.player && this.takesArcade;
  }
  /** Engine health: 1 is full power, 0 a dead engine. */
  power = 1;
  /** Current front-wheel angle in radians (positive is right). */
  steerAngle = 0;
  /** The steering keys, eased in and out: -1 (full left) to 1 (full right). */
  steerInput = 0;
  /** Physical handling's stability control: the share of the engine's drive it takes away (0 to 1). */
  private engineCut = 0;
  /** And how hard it brakes the outside front wheel (0 to 1), on which side (1 right, -1 left). */
  private escBrake = 0;
  private escSide = 1;
  /** Steering into a loaded rear axle, blended across a key release or reversal. */
  private powerTurn = 0;
  /** Extra torque reduction as a power slide ends on centered steering. */
  private recoveryCut = 0;
  /** Smoothed front-tire grip for the steering (see `frontGrip`). */
  private frontShare: number;
  flooded = false;
  private readonly drag: number;
  private readonly governor?: { drag: number; cutWatts: number };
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
  private readonly drivetrain?: Drivetrain;
  private readonly slide = new SlideWindow();

  get slideAllowance() { return this.slide.amount; }
  get slideReason() { return this.slide.reason; }

  /** Reconstruct individual speeds once, after the final pose, steering and velocity are set. */
  seedWheelRates() {
    this.drivetrain?.reset();
    this.clearDriverAids();
  }

  /** A new driver inherits the moving wheels, never the last pedal intervention. */
  clearDriverAids() {
    for (const w of this.wheels) if (w.rotation) w.rotation.tc = w.rotation.abs = 0;
    this.slide.reset();
    this.engineCut = this.escBrake = this.recoveryCut = this.powerTurn = 0;
  }

  override step(dt: number, world: PhysicsWorld) {
    if (this.impact) this.slide.cancel('impact');
    super.step(dt, world);
  }

  protected override applyWheelForces(dt: number) {
    if (!this.drivetrain) return super.applyWheelForces(dt);
    // A rolling start can set the rack after placement, before the first steering update.
    if (this.drivetrain.needsSeed) this.alignFrontWheels();
    this.slide.update(this, dt, this.frontShare, lightAids.tip * this.spec.track / (2 * this.spec.cgHeight));
    // Contact and controls are current here. Drop a previous steering
    // allowance before it can change gearing or TC on a new surface.
    if ((this.powerTurn || this.recoveryCut) && !this.canSteerOnPower()) this.powerTurn = this.recoveryCut = 0;
    const allowance = this.drivetrain.profile.slide === 'power' ? Math.max(this.slide.amount, 0.25 * this.powerTurn) : 0;
    // The AWD center bias and the rear-engine car's driveline reaction
    // build under power. Leave gentle speed corrections close to static balance.
    const progressive = this.spec.drive === 'all' || this.drivetrain.profile.progressiveReaction;
    const bias = progressive ? clamp((this.controls.throttle - 0.25) / 0.75, 0, 1) ** 2 : 1;
    // Keep the longitudinal load transfer at the contact patches. In a
    // fast bend ease the extra axle wind-up that unloads the front on W.
    const reaction = bias * (1 - 0.85 * this.fastCorner);
    this.drivetrain.step(this.body, dt, w => this.wheelInput(w), this.controls.brake > 0.020001, this.powerLimit, allowance, reaction);
  }

  override place(world: PhysicsWorld, x: number, z: number, yaw: number, fromY = 1e4) {
    super.place(world, x, z, yaw, fromY);
    this.seedWheelRates();
    this.lateralLoad = 0;
    this.uphillPull = 0;
    this.trailer?.place(world);
  }

  override footprint() {
    const circles = super.footprint();
    if (this.trailer) circles.push(...this.trailer.footprint());
    return circles;
  }

  constructor(readonly spec: CarSpec) {
    const box = RigidBody.box(spec.mass, spec.width, spec.height * 0.6, spec.length).inertia;
    const ab = (spec.wheelbase / 2 + spec.cgBehind) * (spec.wheelbase / 2 - spec.cgBehind);
    const inertia = spec.tracks ? box : new V3(physicalInertia.pitch * spec.mass * ab, physicalInertia.yaw * spec.mass * ab, box.z);
    super(spec.mass, inertia, spec.cgHeight);
    if (spec.style === 'transporter') this.trailer = new Trailer(this);
    const frontZ = -spec.wheelbase / 2 - spec.cgBehind,
      rearZ = spec.wheelbase / 2 - spec.cgBehind;
    const frontShare = rearZ / (rearZ - frontZ);
    const nominal = (spec.mass * gravity) / 4;
    const terrain = spec.tread && treads[spec.tread];
    // For linked bike brakes reserve rear load even on a steep descent.
    const lift = spec.bike ? Math.min(1.15, 0.82 * ((spec.wheelbase / 2 + spec.cgBehind) / (spec.cgHeight - spec.wheelRadius))) : 0;
    for (const front of [true, false])
      for (const side of [-1, 1]) {
        const linked = spec.bike ? lift * (front ? 1 : 0.8) : undefined;
        const tread = spec.bike ? side * spec.wheelWidth / 4 : undefined;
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
            spec.tracks ? null : new PhysicalTire(nominal, front ? physicalTires.compliance : 1, linked, tread, terrain),
          ),
        );
      }
    if (spec.physical?.rotation) this.drivetrain = new Drivetrain(this.wheels, spec.physical.rotation, spec.topSpeed, spec.tread);
    // Model frame: the front bumper is frontOverhang ahead of the front axle.
    const nose = frontZ - spec.frontOverhang,
      tail = nose + spec.length;
    if (spec.formula) for (const wheel of this.wheels) wheel.patch = { slip: 0, longitudinal: 0, lateral: 0, limit: 0 };
    const w = spec.width / 2;
    for (const x of [-w, w])
      for (const z of [nose, tail])
        for (const y of [spec.clearance, spec.height]) this.hull.push(new V3(x * 0.95, y, z * 0.97));
    this.hull.push(new V3(0, spec.height, (nose + tail) / 2));
    for (const c of carCircles(spec)) this.circles.push({ ...c, z: nose + c.z });
    this.bottom = spec.clearance;
    this.top = spec.height;
    // Steady-state aerodynamic drag: for mountain bikes, lower drag lets gravity carry descents
    // up to ~22 m/s while pedaling still caps at `spec.topSpeed` (11 m/s) on flat ground.
    this.drag = spec.style === 'mountainBike' ? 0.55 : (spec.basePower ?? spec.power) / spec.topSpeed ** 3;
    if (spec.physical?.governed) {
      // At rated speed the engine must also overcome rolling resistance and
      // the small standing brake demand. Share the remaining power between
      // air drag and the governor so the last few mph are reachable.
      const roadLoad = spec.mass * gravity * (rollingDrag.pavement + minimumBrake * spec.physical.brakes);
      const spare = Math.max(0, (spec.basePower ?? spec.power) - roadLoad * spec.topSpeed);
      const cutWatts = spare * (spec.physical.governed === true ? 0.5 : spec.physical.governed);
      this.governor = { drag: (spare - cutWatts) / spec.topSpeed ** 3, cutWatts };
    }
    this.tricks = spec.style === 'mountainBike' ? new MtbTrickController() : null;
    // A snowmobile's skis and track grip like snow tires and float on powder (specs/48-seasons.md#snowmobiles).
    if (spec.style === 'snowmobile') {
      this.tires = 'snow';
      this.floatsOnSnow = true;
    }
    // The snowplow runs on snow tires (specs/48-seasons.md#the-snowplow).
    if (spec.style === 'plow') this.tires = 'snow';
    this.brakeForce = (spec.physical?.brakes ?? 1.3) * spec.mass * gravity;
    this.wheelieLimit = (0.8 * spec.mass * gravity * (spec.wheelbase / 2 - spec.cgBehind)) / spec.cgHeight;
    this.frontShare = spec.grip;
  }

  /** A snowmobile with none of its runners on snow or ice: scraping over bare ground. */
  private scraping() {
    if (!this.floatsOnSnow) return false;
    const down = this.wheels.filter((w) => w.contact);
    return down.length > 0 && !down.some((w) => w.snow !== null || w.surface === 'ice');
  }

  /** Reserve tire grip for turn-in under heavy braking. Keep the full pedal on
   * straights and at high speed, and leave light braking and direct inputs alone. */
  private trailAssist() {
    if (this.arcade) return 0;
    const { controls, spec } = this;
    // In a settled bend allow trail braking at a slightly higher speed.
    // An abrupt steer-and-stop from the same speed still gets full pressure.
    const end = this.drivetrain ? 30 + 4 * clamp((Math.abs(this.lateralLoad) - 0.6) / 0.2, 0, 1) : 30;
    if (!this.aids.trailBraking || controls.brake <= 0.5 || !controls.steer || controls.handbrake ||
        controls.directBrake || spec.formula || !powerSlides(spec) || this.speed <= 3 || this.speed >= end ||
        !this.wheels.every(w => w.surface === 'pavement' && !w.snow)) return 0;
    return (2 * controls.brake - 1) * controls.steer ** 2 * Math.min(1, (this.speed - 3) / 6, (end - this.speed) / 9);
  }

  protected wheelInput(wheel: Wheel) {
    const { spec, controls } = this;
    // Wheel forces run before the next steering update. Drop any pending intervention immediately.
    const stability = !spec.tracks && this.aids.stability && !controls.handbrake && this.speed > 1;
    const driven = spec.drive === 'all' || (spec.drive === 'front') === wheel.front;
    let drive = 0;
    if (driven && !this.flooded) {
      const speed = Math.abs(this.speed);
      // A slide reduces forward speed. Using that alone gives the engine more and more
      // thrust as the car turns sideways, enough to sustain a spin.
      let available = this.available(spec.tracks ? speed : this.body.velocity.length());
      // A small stick movement should meter the launch, even when first gear
      // can saturate the tires. Blend back to full engine force at the rim.
      if (!spec.tracks && controls.byStick && controls.throttle > 0 && controls.throttle < 1) {
        const excess = Math.max(0, available - spec.mass * gravity);
        available -= excess * (1 - controls.throttle);
      }
      // Bikes: traction control holds the drive below what would lift the front wheel. On a
      // motorcycle it also keeps enough weight on the front in a turn to steer, as a rider
      // eases the throttle. (Pedals never get near lifting it.)
      // Leave enough drive to pull through a tight turn from rest. Restore
      // the usual cornering reserve once the rider is moving.
      const minimum = 0.1 + 0.16 * clamp((9 - speed) / 4, 0, 1);
      // A dirt rider needs part of the throttle just to hold position uphill.
      // Keep the same wheelie and traction limits as on level ground.
      const holding = spec.style === 'dirtBike' ? this.uphillPull * spec.mass * gravity / this.wheelieLimit : 0;
      const ease = spec.bike === 'motorcycle' && this.aids.traction
        ? clamp((1 - 0.9 * (this.cornering - holding)) / 0.8, minimum, 1) : 1;
      // The mountain bike's force acts at the hub, like its trail brakes.
      const limit = spec.style === 'mountainBike'
        ? this.wheelieLimit * spec.cgHeight / (spec.cgHeight - spec.wheelRadius)
        : spec.bike ? this.wheelieLimit * ease : Infinity;
      // Chains slap above 50 km/h: the engine won't push on past it (specs/48-seasons.md#snow-tires-and-chains).
      // A snowmobile off the snow scrapes along no faster than 6 m/s.
      const chained = (this.tires === 'chains' && speed > chainRules.top) || (this.scraping() && speed > snowmobileRules.bare) ? 0 : 1;
      // Split by static load near cruise. The usual forward bias protects rear grip.
      // The wagon sends more of its stronger launch to the loaded rear axle.
      let share = spec.drive === 'all' ? 0.25 : 0.5;
      if (!spec.tracks && spec.drive === 'all') {
        const bias = spec.physical?.frontBias ?? physicalAwd.frontBias;
        const front = clamp((spec.wheelbase / 2 - spec.cgBehind) / spec.wheelbase + bias * Math.max(0, controls.throttle) ** 2, 0, 1);
        share = (wheel.front ? front : 1 - front) / 2;
      }
      if (this.arcade && controls.throttle === 0 && !controls.handbrake && this.speed > 4) {
        // Off the gas in gear, the engine holds the driven wheels back.
        drive = -arcadeTune.engineBrake * spec.mass * gravity * share * Math.min(1, (this.speed - 4) / 4);
      } else if (controls.throttle >= 0) drive = controls.throttle * Math.min(available, limit) * chained * (stability && !this.drivetrain ? 1 - this.engineCut : 1) * share;
      else {
        // Reverse gear: gentler than first, easing off over the last 1.5 m/s to its top speed.
        const ease = clamp(((this.trailer ? 4 : reverse.top) + this.speed) / 1.5, 0, 1);
        const force = Math.min(available, spec.mass * gravity * (this.trailer ? 0.16 : reverse.pull)) * ease;
        drive = controls.throttle * force * share;
      }
    }
    // Meter service pressure separately from lateral grip and from the ABS
    // and stability interventions. The tire still limits the force on each wheel.
    const calibration = spec.physical;
    const frontBrake = calibration?.frontBrake ?? (spec.formula ? 0.48 : 0.6);
    const bias = wheel.front ? frontBrake : 1 - frontBrake;
    // Trail braking. At full steering ease the pedal progressively, keeping
    // enough grip to tighten the turn as the car slows. No change to a stop
    // in a straight line or to the handbrake.
    // Independent rotation keeps more brake force during steering. Ease
    // each axle a little further to leave the front room to turn in.
    const reserve = this.drivetrain ? (wheel.front ? 0.28 : 0.26) : 0.312;
    const release = calibration ? Math.max(0, 1 - reserve / (calibration.brakes * bias)) : wheel.front ? 0.6 : 0.4;
    const trail = 1 - release * this.trailAssist();
    const offroad = this.offroad(wheel);
    // Physical stability control brakes the outside front wheel to stop a spin.
    // The relaxed slide thresholds still need enough outside brake
    // authority to arrest a fast spin once intervention begins.
    const esc = stability && wheel.front && wheel.side === this.escSide
      ? this.escBrake * spec.mass * gravity * lightAids.brake * (1 + 0.75 * this.slide.amount) : 0;
    return {
      drive, esc, cut: stability && drive > 0 ? Math.max(this.engineCut, this.recoveryCut) : 0,
      brake: spec.bike ? controls.brake : esc + (controls.brake * this.brakeForce * (spec.formula ? 1.22 * (1 + aeroLoad(this.speed)) : 1) * trail * bias) / 2,
      locked: controls.handbrake && !wheel.front,
      // Cars balance through load transfer. Tracks scrub sideways while turning.
      grip: spec.grip * this.compound * offroad * (!wheel.front && (spec.bike || spec.tracks) ? rearGrip : 1)
        * (spec.tracks && Math.abs(this.steerInput) > 0.05 ? trackRules.scrub : 1),
      traction: this.aids.traction,
      wheelspin: this.arcade ? arcadeTune.wheelspin : 1,
    };
  }

  /** Mean peak slip of the tires touching down on this axle, in radians.
   * Nominal slip includes the surface under each tire, before load and compliance. */
  axlePeak(front: boolean, kind: 'loaded' | 'nominal' = 'loaded') {
    let peak = 0, count = 0;
    for (const w of this.wheels) if (w.front === front && w.contact) {
      peak += kind === 'loaded' && w.physical ? w.physicalPeak : w.peakSlip;
      count++;
    }
    if (count) return peak / count;
    const first = front ? 0 : 2;
    return (this.wheels[first].peakSlip + this.wheels[first + 1].peakSlip) / 2;
  }

  /** Travel direction at the axle center, measured to the right of the nose. */
  private axleTrack(front: boolean) {
    const { body } = this;
    const { y, z } = this.wheels[front ? 0 : 2].rest;
    const v = body.pointVelocity(body.toWorld(new V3(0, y, z)));
    return Math.atan2(v.dot(body.right), v.dot(body.forward));
  }

  private assistedCorner() {
    const { controls, aids } = this;
    return controls.player && !!this.drivetrain && !this.spec.bike
      && aids.steering && aids.stability && aids.traction && !controls.handbrake && !this.slide.amount
      && this.wheels.every(w => w.contact && w.load > 0 && w.surface === 'pavement' && !w.wetness && !w.snow);
  }

  private canSteerOnPower() {
    return this.assistedCorner() && this.controls.brake <= minimumBrake && this.speed > 8 && this.speed < 46;
  }

  /** The fast part of the assisted turn, blended in over 63–76 mph. */
  private get fastCorner() {
    return this.powerTurn && this.powerTurn * clamp((this.speed - 28) / 6, 0, 1);
  }

  /** Reserve front grip using driver demand before the rack unwinds. */
  private updatePowerTurn(rearSlip: number, dt: number) {
    if (this.arcade || !this.canSteerOnPower()) {
      this.powerTurn = this.recoveryCut = 0;
      return 0;
    }
    const { spec, controls } = this;
    const tune = spec.physical?.cornerAssist;
    // A driven front axle spends grip on acceleration before the rear
    // reaches peak slip. Start reserving drive earlier in those cars.
    const turn = clamp(-controls.steer * rearSlip / (spec.drive === 'rear' ? 1 : 0.75), 0, 1);
    const speed = clamp(Math.min(this.speed - (tune?.start ?? 18), 46 - this.speed) / 6, 0, 1);
    const pause = !controls.steer && controls.throttle > 0;
    this.powerTurn = approach(this.powerTurn, turn * speed * (tune?.strength ?? 1), dt / (pause ? 0.3 : 0.125));

    // Let spinning rear tires hook up on W alone. Ease the torque down
    // and bring ESC in earlier while the driver returns to center.
    if (tune?.recovery) {
      const center = clamp((0.1 - Math.abs(controls.steer)) / 0.08, 0, 1);
      const recovery = controls.throttle > 0 ? 0.9 * center * clamp((Math.abs(rearSlip) - 0.25) / 0.65, 0, 1) : 0;
      this.recoveryCut = approach(this.recoveryCut, recovery, dt * 5);
    }
    return this.powerTurn * Math.max(0, controls.throttle);
  }

  /** Physical steering and stability control (specs/67-dynamics-lab.md#light-aids). */
  private lightAids(request: number, track: number, assist: number, dt: number) {
    const { spec, body } = this;
    const peak = this.axlePeak(true);
    const grip = this.aids.stability ? this.frontGrip(dt) : this.frontShare;
    const rearTrack = this.axleTrack(false);
    const rearSlip = this.aids.steering ? rearTrack / this.axlePeak(false) : 0;
    const tune = spec.physical?.rotation?.escOnset;
    const onset = tune && this.wheels.every(w => w.surface === 'pavement' && !w.wetness && !w.snow) ? tune : undefined;
    const throttleAssist = this.updatePowerTurn(rearSlip, dt);
    let target = request;
    if (this.aids.steering) {
      // Ease off as the rear starts sliding out of this turn. Leave the driver free to
      // steer into the slide. Using front slip alone can keep winding up an oversteer.
      const rearUse = -Math.sign(request) * rearSlip;
      // In a tight powered bend allow the tail to rotate before easing
      // steering. Keep the full reserve in a lift or at highway speed.
      const power = spec.physical?.rotation?.slide === 'power'
        ? Math.max(0, this.controls.throttle) * clamp((22 - this.speed) / 6, 0, 1) : 0;
      const reserve = (lightAids.rearReserve - 0.27 * power) * (1 - throttleAssist)
        * (1 - 0.5 * this.slide.amount) * clamp(rearUse - lightAids.rearOnset, 0, 1);
      // With steering help, leave grip for changes in lean. The mountain
      // bike's existing trail aid accounts for the bank in its rating.
      let available = 1 - reserve;
      if (spec.bike === 'motorcycle') {
        // The motorcycle tire already peaks at half the slip angle. Stay
        // just inside it without cutting away useful lock at trail speeds.
        available = Math.min(available, 0.95);
      } else if (spec.bike) {
        const rated = this.aids.mtbTrail ? this.rating(this.speed) : ratingAt(spec, this.speed);
        available = Math.min(available, 0.85, rated / grip);
      }
      const slip = peak * available;
      target += (clamp(request, track - slip, track + slip) - request) * assist;
    }
    let cut = 0;
    if (this.aids.stability) {
      const most = Math.min((lightAids.spin + 0.2 * this.slide.amount) * grip, spec.bike ? Infinity : (lightAids.tip * spec.track) / (2 * spec.cgHeight));
      const allowed = (most * gravity) / Math.max(this.speed, 3);
      const yaw = body.angular.dot(body.up);
      const excess = Math.max(0, Math.abs(yaw) / allowed - 1);
      // Scale the correction by tire slip. A wheelbase / speed correction vanishes
      // just when a brief yaw spike at highway speed would trip the brakes.
      // Let slower lane changes rotate. The geometric steering angle for a given g
      // falls with speed squared, so progressively increase the correction with it.
      const gain = Math.min(lightAids.maxYawGain, (this.speed / lightAids.yawSpeed) ** 2);
      target += Math.sign(yaw) * peak * excess * gain * assist;

      // Yaw builds before sideslip on turn-in. Only cut power and brake in proportion
      // to the actual slide, even when the initial yaw rate is high.
      // Even with perfect rolling, the CG travels across the nose toward
      // the inside of a tight bend. Only count that motion if the rear axle
      // is sliding inward too. Keep the full signal when the tail steps out.
      const across = body.velocity.dot(body.right);
      const beta = Math.atan2(across, Math.max(this.speed, 3));
      const slide = across * yaw < 0 ? clamp(Math.sign(across) * rearTrack, 0, Math.abs(beta)) : Math.abs(beta);
      const normal = onset?.normal ?? Math.min(lightAids.slide, this.axlePeak(false, 'nominal'));
      // At lower speeds the same angle represents less sideways motion.
      // Allow a little more rotation while the driver gets back on power.
      const deliberate = this.slide.amount && onset?.lateralSpeed
        ? clamp(Math.atan2(onset.lateralSpeed, this.speed), onset.slide, 12 * Math.PI / 180)
        : onset?.slide ?? 10 * Math.PI / 180;
      const threshold = normal * (1 - 0.72 * this.recoveryCut)
        + throttleAssist * ((onset?.power ?? normal) - normal) + this.slide.amount * (deliberate - normal);
      const range = lightAids.cutSlide + this.slide.amount * 4 * Math.PI / 180;
      const severity = clamp(slide / threshold, 0, 1);
      const yawCut = clamp(excess / lightAids.cutOver, 0, 1) * severity;
      // Yaw minus the turn rate of the path is the rate of change of sideslip.
      // Look 150 ms ahead under power to catch the tail gently and ease off
      // as it comes back. Bound the prediction during quick steering reversals.
      const bound = 2 * Math.PI / 180;
      const trend = throttleAssist * severity * clamp(0.15 * Math.sign(across) * (yaw - this.pathRate), -bound, bound);
      cut = Math.max(yawCut, clamp((slide + trend - threshold) / range, 0, 1)) * assist;
      // With no yaw yet, brake on the side the car is sliding toward.
      this.escSide = Math.sign(yaw || across);
    }
    this.escBrake = spec.bike ? 0 : cut;
    this.engineCut = Math.max(cut, approach(this.engineCut, cut, 3 * dt));
    // The aids can unwind the driver's steering as far as center. Only the driver can reverse it.
    return clamp(target, Math.min(0, request), Math.max(0, request));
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

  /** Shape driver input, apply steering and stability assistance, then move the rack. */
  private updateSteering(speed: number, dt: number) {
    if (this.arcade) return this.arcadeSteering(speed, dt);
    const { spec, controls } = this;
    const keyboard = controls.playerKeys && spec.physical?.rotation && !spec.bike && !spec.tracks && spec.style !== 'snowmobile';
    const byStick = controls.byStick && !keyboard;
    const trailBrake = this.trailAssist();
    const quick = spec.style === 'mountainBike' ? 1.45 : 1.1 + (this.drivetrain ? 4 : 3) * trailBrake;
    // Get useful steering within a short key press or large stick movement.
    // Keep small analog corrections, parking and highway taps precise.
    const demand = keyboard ? 1 : clamp((Math.abs(controls.steer) - 0.65) / 0.35, 0, 1);
    const road = demand && this.assistedCorner()
      ? demand * (spec.physical?.cornerAssist?.strength ?? 1) * clamp(Math.min(speed - 12, 44 - speed) / 6, 0, 1) : 0;
    // Front-driven cars need quicker initial steering under power.
    // Braking already loads the fronts, so ease that boost on the pedal.
    const gain = spec.drive === 'rear' ? 0.7 + 0.4 * controls.brake : 2.5 - 1.75 * controls.brake;
    const response = (spec.physical?.turnIn ?? 1) * (1 + road * gain);
    const turnIn = (spec.bike ? 0.15 + 0.3 * clamp(speed / 30, 0, 1) : 0.13 + 0.27 * clamp(speed / 30, 0, 1)) / (quick * response);
    const back = Math.sign(controls.steer) !== Math.sign(this.steerInput) || Math.abs(controls.steer) < Math.abs(this.steerInput);
    // On release or reversal, unwind from the angle the wheels actually reached.
    // Space gives keys and stick mechanical lock. Reusing the old input ramp
    // then would turn the wheels farther in the direction just released.
    if (!spec.tracks && back && (controls.handbrake || keyboard || (this.aids.steering && !byStick))) {
      const active = this.steerAngle / spec.steer;
      if (Math.abs(controls.steer) < Math.abs(active) || controls.steer * this.steerInput <= 0) this.steerInput = active;
    }
    const before = Math.abs(this.steerInput);
    if (!spec.tracks && before > 0 && this.steerInput * controls.steer <= 0) {
      // Release and reversal unwind independently of turn-in. Reach center before
      // applying the opposite input so a quick correction can't kick past zero.
      const returnRate = (12 + speed / 8) * quick / 1.1;
      // A few degrees of lock can otherwise disappear in one tick. Only
      // slow the release between powered taps in an established bend.
      // Keep small corrections and countersteer immediate.
      const ease = keyboard && !this.recoveryCut && !controls.steer && controls.throttle > 0 ? Math.max(0, 2 * this.powerTurn - 1) : 0;
      this.steerInput = approach(this.steerInput, 0, returnRate * dt / (1 + returnRate * 5 * ease));
    } else {
      let travel = dt / (back ? turnIn * 0.6 : turnIn);
      if (!spec.tracks && !byStick && !controls.handbrake && Math.abs(controls.steer) === 1) {
        // A small angle asks for lateral acceleration proportional to speed².
        // Soften taps above 20 m/s, blending back to normal by 18% of lock.
        // The range limit below only affects a longer hold.
        const reduction = clamp(1 - (20 / Math.max(speed, 1)) ** 2, 0, 0.86);
        travel = dt * (1 - reduction * clamp(1 - (before / 0.18) ** 2, 0, 1)) / turnIn;
      }
      this.steerInput = approach(this.steerInput, controls.steer, travel);
    }
    if (spec.tracks) this.turnTracks();
    // Leave the stick precise around center. Near its edge, give the physical aid
    // enough travel to reach peak grip even beyond the nominal cornering rating.
    const peakSlip = this.axlePeak(true, 'nominal');
    const manual = controls.handbrake;
    let lock = spec.steer;
    if (byStick && !spec.tracks && !manual) {
      const extra = this.aids.steering ? peakSlip * Math.max(this.steerInput ** 4, trailBrake * controls.steer ** 4) : 2 * trailBrake * peakSlip * Math.abs(controls.steer);
      lock = Math.min(lock, stickLock(spec, speed, peakSlip) + extra);
    }
    let target = this.steerInput * lock;
    const assist = clamp((this.speed - 1) / 2, 0, 1);
    const track = assist > 0 ? this.axleTrack(true) : 0;
    if (keyboard && !manual && this.speed > 5) {
      // A held key asks for the rated turn plus tire slip. Tight bends need
      // more travel. At speed use a smaller allowance to avoid front scrub.
      const arc = Math.atan(spec.wheelbase * ratingAt(spec, speed) * gravity / (speed * speed));
      // Steering assistance already limits front slip using the actual axle
      // motion. Give it enough rack travel to turn in before yaw builds.
      const rawRear = !this.aids.steering && spec.drive === 'rear';
      // The short, rear-heavy Maluch needs less extra lock and reaches
      // its road range sooner. It already rotates readily on lift.
      const shortRear = rawRear && spec.wheelbase < 2;
      let extra = 0.75 + (spec.drive === 'rear' ? 0 : 0.2 * road);
      if (rawRear) extra = shortRear ? 0.04 : 0.16 + 0.59 * clamp((24 - speed) / 9, 0, 1);
      // A yawing front hub can already be travelling into the bend when
      // the rear hasn't followed. With raw rear drive only grant extra
      // countersteer travel in a direction shared by both axles.
      const sign = Math.sign(target);
      let correction = sign * track;
      if (rawRear && correction > 0) correction = Math.min(correction, sign * this.axleTrack(false));
      const limit = Math.min(lock, arc + peakSlip * extra + Math.max(0, correction));
      const range = lock + (limit - lock) * Math.min(1, (speed - 5) / (shortRear ? 5 : 10));
      target = clamp(target, -range, range);
    }
    if (manual || !assist || !this.aids.stability) this.engineCut = this.escBrake = this.recoveryCut = this.powerTurn = 0;
    if (!spec.tracks && assist > 0 && !manual) target = this.lightAids(target, track, assist, dt);
    // The hitch must turn on a wider circle than the trailer wheelbase.
    // Otherwise sustained full lock folds the combination even going forward.
    if (this.trailer && this.speed >= 0) {
      const lock = Math.atan(spec.wheelbase / 12.7);
      target = clamp(target, -lock, lock);
    }
    if (this.trailer && this.speed < 0 && target * this.trailer.angle < 0)
      target *= clamp((1.28 - Math.abs(this.trailer.angle)) / 0.35, 0, 1);
    // Let the rack follow the faster return, up to 50% quicker at 60 m/s.
    const returning = !spec.tracks && Math.abs(target) < Math.abs(this.steerAngle);
    const wheelRate = (spec.bike ? 6 : 7) * quick * (returning ? 1 + Math.min(0.5, speed / 120) : 1);
    this.steerAngle = approach(this.steerAngle, target, wheelRate * dt);
    // How much of the front tires' grip the steering asks for (0 to 1). A motorcycle rider eases
    // the throttle for a turn at once, and rolls it back on over about two thirds of a second.
    const asking = assist > 0 ? Math.min(1, (Math.abs(this.steerAngle - track) / peakSlip) * assist) : 0;
    this.cornering = Math.max(asking, approach(this.cornering, asking, 1.5 * dt));
    this.alignFrontWheels();
  }

  /** Flick handling's front wheels: lock at a crawl; at speed the way the car is going, and a few degrees more. */
  private arcadeSteering(speed: number, dt: number) {
    const { spec, controls, flick } = this;
    this.steerInput = flick.shape(clamp(controls.steer, -1, 1), speed, dt);
    this.engineCut = this.escBrake = this.recoveryCut = this.powerTurn = this.cornering = 0;
    const travel = flick.hold > 0 ? this.axleTrack(true) : 0;
    const angle = this.steerInput * (spec.steer * (1 - flick.hold) + 0.12 * flick.hold) + travel * flick.hold;
    this.steerAngle = approach(this.steerAngle, clamp(angle, -spec.steer, spec.steer), 9 * dt);
    this.alignFrontWheels();
  }

  /** Ackermann steering. Both front wheels turn around the same point on the rear axle line. */
  private alignFrontWheels() {
    const { spec } = this;
    const t = Math.tan(this.steerAngle);
    for (const w of this.wheels) w.steer = w.front ? Math.atan((spec.wheelbase * t) / (spec.wheelbase - w.rest.x * t)) : 0;
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    if (this.hopCooldown > 0) this.hopCooldown = Math.max(0, this.hopCooldown - dt);
    this.stepDt = dt;
    this.stepWorld = world;
    const { spec, controls, body } = this;
    const speed = Math.abs(this.speed);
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
    this.updateSteering(speed, dt);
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
    // A low first gear can carry a slow vehicle up a hill without giving
    // it the same acceleration on the flat. Sample the road, not body pitch.
    const climb = spec.physical?.climb ?? 0.4;
    const launch = spec.physical?.launch ?? climb;
    if ((launch < climb || spec.style === 'dirtBike')) {
      const f = body.forward;
      let slope = 0, contacts = 0;
      for (const w of this.wheels) if (w.contact) {
        slope -= f.x * w.normal.x + f.z * w.normal.z;
        contacts++;
      }
      const grade = contacts ? slope / contacts : 0;
      this.uphillPull = spec.style === 'dirtBike'
        ? clamp(grade / Math.max(0.1, Math.hypot(f.x, f.z)), 0, 1)
        : clamp(grade, 0, climb - launch);
    }
    if (spec.physical?.sustainedGrip !== undefined) {
      const paved = this.wheels.every(w => w.contact && w.surface === 'pavement' && !w.snow);
      const demand = paved ? clamp(this.pathRate * speed / gravity, -spec.grip, spec.grip) : 0;
      // A fast entry can already have spent two seconds on the brakes.
      // Let the transient grip last through turn-in before settling to
      // the same sustained tire limit. Actual wheel loads still act now.
      const transient = spec.physical.cornerAssist?.transient ?? (spec.drive === 'rear' ? 4 : 0.5);
      const response = 1.2 + transient * this.fastCorner;
      this.lateralLoad += (demand - this.lateralLoad) * (1 - Math.exp(-dt / response));
    }
    const drag = this.governor ? this.governor.drag : this.drag;
    body.applyForce(v.scale(-drag * v.length()));
    if (this.flick.hold > 0) this.flick.leanBody(this);
    if (!spec.tracks && speed > 25 && !this.flick.hold) {
      // Approximate lateral air resistance half a wheelbase behind the CG.
      // Opposing the local sideways velocity damps both slip and yaw without
      // steering the wheels. Fade in from 25 to 40 m/s and include wing load.
      const tail = body.toWorld(new V3(0, 0, spec.wheelbase / 2));
      const across = body.pointVelocity(tail).dot(body.right);
      const area = spec.height * spec.length * (spec.formula ? 1 + 2 * aeroLoad(speed) : 1);
      const sideDrag = 0.65 * area * speed * Math.min(1, (speed - 25) / 15);
      body.applyForce(body.right.scale(-sideDrag * across), tail);
    }
    // Mountain bike downhill trail stability (specs/52-autumn.md#r3--the-downhill-feel): a
    // trail-hugging push into the ground, along its normal, when rolling or braking on it (not
    // hopping), so small creases don't kick the tires airborne and the brakes can bite without
    // the push speeding it downhill; a drag past 18 m/s, so gravity tops out about 22 m/s; and
    // light yaw damping riding straight, fading out as the steering comes in.
    if (spec.style === 'mountainBike' && this.aids.mtbTrail && this.wheels.some((w) => w.contact)) {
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
    if (this.arcade || this.flick.hold) this.flick.step(this, dt);
    const { spec, body } = this;
    if (!spec.bike) return;
    // Absorb rotation from a single-wheel impact until both tires carry load.
    // This passive damping has no target heading. The MTB has its own flight model below.
    if (spec.style !== 'mountainBike' &&
        (!this.wheels.some(w => w.front && w.load > 0) || !this.wheels.some(w => !w.front && w.load > 0))) {
      body.angular = body.angular.scale(Math.exp(-mtbRules.airSpin * dt));
    }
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
    return base * trail * (this.spec.tracks ? 1.15 : 1);
  }

  /** Total available shaft power across both axles, W. */
  get powerLimit() {
    return this.flooded ? 0 : this.wattsAt(this.body.velocity.length()) * this.power;
  }

  private wattsAt(speed: number) {
    const { spec } = this;
    // Keep the coast-down drag and top speed. Taper the additional power
    // through the last tenth of the speed range as the engine runs out of revs.
    const base = spec.basePower ?? spec.power;
    const boost = clamp(10 * (1 - speed / spec.topSpeed), 0, 1);
    let watts = base + (spec.power - base) * boost;
    // Reduce drive over the last 5% of rated speed. Coasting and downhill
    // overspeed are still governed by the forces acting on the vehicle.
    if (this.governor) {
      const reduction = Math.max(0, (speed / spec.topSpeed - 0.95) / 0.05);
      watts = Math.max(0, watts - this.governor.cutWatts * reduction);
    }
    return watts;
  }

  /** Full drive force in newtons, limited by power, gearing and engine health. */
  private available(speed: number) {
    const { spec } = this;
    const watts = this.wattsAt(speed);
    // Mountain bike pedaling still caps at ~11 m/s on flat ground, while downhill gravity coasts faster.
    if (spec.style === 'mountainBike' && speed > spec.topSpeed - 0.5) {
      const fade = clamp((spec.topSpeed + 0.3 - speed) / 0.8, 0, 1);
      if (fade <= 0) return 0;
      return ((watts * this.power) / Math.max(speed, 4)) * fade;
    }
    // A smaller climbing gear trades speed for pedal force at walking pace.
    const first = spec.style === 'mountainBike' ? 3 : 4;
    const force = (watts * this.power) / Math.max(speed, first);
    const launch = spec.physical?.launch ?? (spec.drive === 'all' && !spec.tracks ? physicalAwd.launch : undefined);
    if (launch === undefined) return force;
    // A turn mustn't release the tractor's torque limit. Reserve a little
    // extra pull for steep grades without making it lunge on the flat.
    if (this.trailer) return Math.min(force, (launch + clamp(this.body.forward.y, 0, 0.12)) * spec.mass * gravity);
    // Cold racing slicks need a gentler launch. Recover the full rating as they warm.
    const warm = spec.physical?.warmLaunch;
    const pull = warm === undefined ? launch + this.uphillPull : launch + (warm - launch) * this.heat;
    if (this.arcade) return Math.min(force, pull * spec.mass * gravity);
    const shift = this.drivetrain?.profile.upshift;
    const shifted = shift ? clamp((speed - shift.speed) / 2, 0, 1) : 0;
    if (this.powerTurn && shift?.cornerPull !== undefined) {
      // A single high-speed pull limit still lets a slightly faster entry
      // accelerate out of the turn. Meter more drive as the car slows.
      const fast = shift.fastCornerPull ?? shift.cornerPull;
      const corner = shift.cornerPull + (fast - shift.cornerPull) * clamp((this.speed - 28) / 11, 0, 1);
      const next = shift.pull + (corner - shift.pull) * this.powerTurn;
      return Math.min(force, (pull + (next - pull) * shifted) * spec.mass * gravity);
    }
    const geared = shift ? pull + (shift.pull - pull) * shifted : pull;
    const straight = Math.min(force, geared * spec.mass * gravity);
    if (!this.powerTurn) return straight;
    // Meter excess thrust against the pull actually available. This also
    // works on a single ratio and never adds power to a slower car.
    const front = spec.drive === 'front';
    const slow = front ? 0.25 : 0.5;
    const fast = front ? 0.28 : 0.35;
    const limit = slow + (fast - slow) * clamp((this.speed - 22) / 14, 0, 1);
    return straight + (Math.min(straight, limit * spec.mass * gravity) - straight) * this.powerTurn;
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
    this.seedWheelRates();
    this.flooded = false;
    this.steerAngle = 0;
    if (this.drivetrain) this.alignFrontWheels();
    this.pathRate = 0;
    this.lastTrack = null;
    this.lateralLoad = 0;
    this.uphillPull = 0;
    this.steerInput = 0;
    this.engineCut = 0;
    this.escBrake = 0;
    this.frontShare = this.spec.grip;
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  }
}
