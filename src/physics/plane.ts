import { buffetLevel, edgeShade } from '../gameplay/flight-effects';
import type { PlaneSpec } from '../gameplay/vehicles';
import { gearRules } from '../gameplay/gear';
import { flapGain, flapRules } from '../gameplay/flaps';
import { Quat, V3, approach, clamp, degrees } from './math';
import { gravity } from './rigid-body';
import { Vehicle, Wheel } from './vehicle';
import { grip, type PhysicsWorld } from './world';

const seaLevelDensity = 1.225;

// Standard atmosphere through the troposphere, then an isothermal layer.
// Height is meters above sea level. Match density on both sides of 11 km.
function densityRatio(height: number) {
  const h = Math.max(0, height);
  const lower = (1 - Math.min(h, 11000) / 44330.77) ** 4.25588;
  return h <= 11000 ? lower : lower * Math.exp(-(h - 11000) / 6341.6);
}

const beaverRatedDensity = densityRatio(1524);

// Full output relative to sea level. These curves are tuned for the game's
// loaded weights and drag (specs/05-flight.md#altitude-and-iskra-performance).
function engineOutput(style: PlaneSpec['style'], sigma: number) {
  switch (style) {
    case 'cessna':
    case 'cub':
    case 'gyro':
      // Air charge falls with density while mechanical losses remain.
      return Math.max(0, (sigma - 0.15) / 0.85);
    case 'beaver':
      // Supercharging offsets part of the loss up to 5,000 ft.
      return sigma / Math.max(sigma, beaverRatedDensity) ** 0.4;
    case 'cargo':
      return sigma ** 0.8;
    case 'iskra':
      return sigma ** 1.25;
    case 'f16':
      return sigma ** 0.95;
    default:
      return 1;
  }
}

/** Knots in a meter a second. */
const knotsPerMeterPerSecond = 1.94384;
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

/** Launching on foot: the angle you hold the wing at above your path, how much the bar changes it, and how firmly. */
export const feetRules = { launch: 9 * degrees, bar: 4 * degrees, stiffness: 40, damping: 12 };

/**
 * Steering on the ground (specs/05-flight.md#model): the nose wheel's most turn (rad) at a
 * walking pace, where it castors furthest, up to `walk` m/s, and from `taxi` m/s on, easing
 * between; the speed where that halves; the share of the gear's tip-over limit a turn may use; the
 * fastest the nose wheel swings the nose round (rad/s); and how fast (per second) the tires
 * scrub off a turn faster than that limit allows.
 */
export const groundSteerRules = { castor: 1.1, noseWheel: 0.6, walk: 2, taxi: 5, halfAt: 14, tipShare: 0.77, yawRate: 1.1, scrub: 20 };

/**
 * How hard a tricycle-geared aircraft can corner before it rolls over, m/s²: gravity times the
 * distance from the center of gravity (under the body's origin) out to the line between the
 * nose wheel and a main wheel, over the center of gravity's height.
 */
export function tipAcceleration(spec: PlaneSpec) {
  const [nose, ...mains] = spec.gear;
  let reach = Infinity;
  for (const main of mains) {
    const dx = main[0] - nose[0],
      dz = main[2] - nose[2];
    reach = Math.min(reach, Math.abs(nose[0] * dz - nose[2] * dx) / Math.hypot(dx, dz));
  }
  return (gravity * reach) / spec.cgHeight;
}

/** Near the ground, the elevator never raises the nose more than this above the horizon. */
const maxGroundAttitude = 10 * degrees;

/** How a pull on the ground lifts the airplane off (specs/05-flight.md#lift-off). */
export const liftOffRules = {
  /** It asks for the lift-off once the angle that carries the weight is under the most the ground allows, easing in over this much. */
  ease: 1.5 * degrees,
  /** How far short of the stall it keeps the wing. */
  stallMargin: 2 * degrees,
  /** The engine's output it eases in over: none at idle, so a flare held through the landing doesn't lift it off again. */
  power: [0.05, 0.2] as [number, number],
  /** Mouse aim: an aim this far above the horizon begins to mean "climb", and fully does by the second. */
  aim: [1 * degrees, 2 * degrees] as [number, number],
};

/** How the elevator and the airframe's pitch stability behave. */
export const pitchRules = {
  /** Pitch stiffness toward the trimmed angle of attack, rad/s² per radian at full authority. */
  stiffness: 14,
  /** Damping on the angle of attack's rate of change, and on the pitch rate itself. */
  damping: 5,
  rateDamping: 1,
  /** With the elevator neutral, the wing trims to this share of its maximum lift. */
  neutralLift: 0.45,
  /** Full back trims this far past the stall angle, so a held pull stalls the wing. */
  pastStall: 2 * (Math.PI / 180),
  /** Full forward trims this far below the zero-lift angle. */
  belowZero: 6 * (Math.PI / 180),
  /** Past the stall the nose drops, as if trimmed this much lower. */
  stallBreak: 3 * (Math.PI / 180),
};

/**
 * Santa's sleigh flies on the reindeer's magic (specs/48-seasons.md#the-sleigh): a lift of its own
 * along the sleigh's up, as a share of the weight, that tops the wing's lift at a centered yoke up
 * to the weight. So it flies level as slow as a walking pace, a centered yoke holds about level
 * while slow, and it's gone by 1.5 times the wing's stall speed (about 23 m/s), so it cruises as
 * the wing alone flies it.
 */
export const magicRules = {
  /** In the air it comes in by this airspeed, m/s: slowed right down, the sleigh settles gently. */
  air: 3,
  /**
   * On its runners it lifts only as the reindeer gallop for the take-off: none below `taxi` m/s or
   * half throttle, all of it by `lift` m/s at full throttle. So taxiing, it sits on its runners.
   */
  taxi: 4,
  lift: 7,
  gallop: 0.5,
  /** The slowest it's flown, m/s: the controls bite fully from 1.2 times this, as other aircraft's from their stall speed. */
  slowest: 5,
  /**
   * With the throttle closed the reindeer rein in, slowing it this much (m/s²) in the air, less as
   * the throttle opens until none from `reinBelow`, and fading out below `reinFade` m/s: idle slows
   * it to a crawl, and slow flight on a little throttle is left alone.
   */
  rein: 3,
  reinBelow: 0.1,
  reinFade: 5,
};

/**
 * The most load each airframe is built to carry, g (specs/05-flight.md#model): in the air the
 * elevator never trims the wing to more lift than that, so a full pull at speed reaches the
 * limit and no more. Slower, the wing stalls first.
 */
export const loadLimits: Record<PlaneSpec['style'], number> = {
  cessna: 3.8,
  cub: 3.8,
  beaver: 3.8,
  iskra: 6.5,
  f16: 9,
  cargo: 3,
  glider: 4,
  gyro: 3.5,
  sleigh: 4,
  md500: 3.5,
  apache: 3.5,
};
export const loadLimit = (spec: PlaneSpec) => loadLimits[spec.style];

// Fraction of the load limit where the elevator response changes, its strength
// at the limit, and how much of a full Arcade pull commands load (spec 05).
const lightPull = { onset: 0.85, strength: 0.5, arcade: 0.5, easeClimb: true };
export const pullResponse: Partial<Record<PlaneSpec['style'], typeof lightPull>> = {
  iskra: { onset: 0.7, strength: 1, arcade: 1, easeClimb: false },
  f16: { onset: 0.7, strength: 0.85, arcade: 1, easeClimb: false },
  cessna: lightPull,
  cub: lightPull,
  beaver: lightPull,
};

/**
 * Pushed, the airframe carries this share of its g limit the other way: about -3.6 g for the
 * F-16 and -1.5 g for the Cessna (specs/05-flight.md#g-limit).
 */
export const negativeLoadShare = 0.4;

/** How the stall warning shows (specs/05-flight.md#stall-warning). */
export const stallRules = {
  /**
   * The warning stays on this long, s, after the last stalled step. At the stall edge a held
   * pull bobs the nose in and out of the stall about 13 times a second, by design, and the
   * prompt and the HUD's colour strobed with it.
   */
  hold: 0.5,
};

/** The stall warning's hold left after a step: restarted by a stalled step, else counting down. */
export const holdStallWarning = (left: number, stalled: boolean, dt: number) => (stalled ? stallRules.hold : Math.max(0, left - dt));

/** Lateral feel: rates (rad/s) per unit of lift share × aileron, sideslip, and yaw rate. */
export interface Handling {
  /** Nose yaw away from the roll per unit of aileron, at full lift. */
  adverseYaw: number;
  /** Roll rate away from a sideslip, per radian of sideslip. */
  dihedral: number;
  /** Roll rate into a turn, per unit of yaw rate, at full lift. */
  overbank: number;
  /**
   * Roll back toward level per unit of bank (sine), scaled by a level turn's rate and lift at
   * this speed. Overbanking overcomes it past the bank whose cosine is `overbank / spiral`.
   */
  spiral: number;
}

export const defaultHandling: Handling = { adverseYaw: 0, dihedral: 0, overbank: 0, spiral: 0 };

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
  /**
   * Differential braking, -1…1: toward -1 only the left main wheel brakes, toward 1 only the
   * right, and the nose wheel lets go, so it pivots round the braked wheel. 0 or missing: both.
   */
  brakeSide?: number;
}

/** A crashed aircraft: the share of its speed and spin it keeps, and the air's drag on it (per second at 10 m/s and up). */
export const wreckRules = { keep: 0.3, drag: 0.08 };

/**
 * The wheel brakes at full pedal, as shares of the weight: the two main wheels together, and the
 * nose wheel. The tires give the brakes only the grip that steering leaves (src/physics/vehicle.ts),
 * so the nose wheel's never costs steering. Hard braking pitches the weight onto the nose wheel,
 * so its share does much of the stopping: 33–42 m from 25 m/s (specs/05-flight.md#model). Before,
 * the nose had 0.15 (47–55 m), and before that only the mains braked, at 0.45 (about 68 m).
 */
export const wheelBrakes = { mains: 0.6, nose: 0.4 };

export class Plane extends Vehicle {
  controls: PlaneControls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
  /** Actual engine output 0–1. */
  engine = 0;
  canopyGone = false;
  afterburner = false;
  burner = 0;
  normalG = 1;
  buffet = 0;
  shade = 0;
  forwardFlow = false;

  get flightEffects() {
    return !this.spec.feet && !this.spec.gyro && !this.spec.rotor;
  }

  get thrustShare() {
    return this.engine * (this.spec.style === 'f16' ? 0.75 + 0.25 * this.burner : 1);
  }

  clearBurner() {
    this.afterburner = false;
    this.burner = 0;
  }

  private clearLoad() {
    this.normalG = 1;
    this.buffet = this.shade = 0;
    this.forwardFlow = false;
  }

  private senseLoad(dt: number, force: V3, alpha: number, forward: number) {
    if (!this.airborne || !this.flightEffects) return;
    const g = force.dot(this.body.up) / (this.spec.mass * gravity);
    this.normalG += (g - this.normalG) * -Math.expm1(-dt / 0.1);
    const target = edgeShade(this.normalG);
    this.shade = approach(this.shade, target, dt * 0.6 / (target > this.shade ? 0.35 : 0.5));
    this.forwardFlow = forward > 1;
    const jet = this.spec.style === 'iskra' || this.spec.style === 'f16';
    const level = this.forwardFlow ? buffetLevel(alpha / this.stallAngle, this.normalG / loadLimit(this.spec), this.engine, jet) : 0;
    this.buffet = approach(this.buffet, level, dt / (level > this.buffet ? 0.08 : 0.3));
  }
  airborne = false;
  landed = false;
  crashed = false;
  crashReason = '';
  stalled = false;
  /** A gyrocopter past its rotor's best angle: no stall, but its warning sounds. */
  tooSlow = false;
  /** How long the stall warning stays on yet, s (`holdStallWarning`). */
  stallHold = 0;
  angleOfAttack = 0;
  /**
   * How fast the air moves where the aircraft is, m/s: still unless a flight challenge sets
   * a wind, thermals or ridge lift (specs/43-flight-challenges.md#air-that-moves). The wing
   * flies through the air, not over the ground.
   */
  air = new V3();
  /** Height of the wheels above the ground under the aircraft. */
  clearance = 0;
  /** Seconds without wheel contact while above the ground. */
  private looseTime = 0;
  /** A floatplane with its floats in the water. */
  afloat = false;
  /** Retractable gear's position: 1 down and locked, 0 up. Fixed gear is always 1. */
  gear = 1;
  /** Whether the gear is going (or gone) down. */
  gearDown = true;
  /** How far down the flaps are, 0 up to 1 full (specs/05-flight.md#flaps). */
  flaps = 0;
  /** The flap notch they're at or going to. */
  flapNotch = 0;
  /** Flown too fast with them down, the flaps are stuck where they are (specs/05-flight.md#flaps). */
  flapsJammed = false;
  /** Whether the game has told the pilot they jammed. */
  flapJamTold = false;
  /** How long it's been flying more than the margin past the flaps' limit speed, s. */
  private flapStrain = 0;
  /** The wing's lift at zero angle of attack and at the stall, with the flaps as they are. */
  private liftZeroNow: number;
  private maxLiftNow: number;
  /** Why it crashes when the hull (not the gear) touches down in the air. */
  protected strikeReason = 'Hit the ground with a wing or the tail';
  /** Where a floatplane floats at rest: how deep its keels sit. */
  readonly draft: number;
  /** The angle of attack where the wing stalls, with the flaps as they are. */
  protected stallAngle: number;
  /**
   * How much of its lift the wing gives: 1, except a gyrocopter's rotor, which lifts with the
   * square of how fast it's turning (src/physics/gyro.ts).
   */
  protected liftShare = 1;
  /** Indicated speed where the wing at maximum lift carries the weight. */
  readonly stallSpeed: number;
  /** The speed the controls' authority in the air is reckoned from: the stall speed, or the sleigh's slowest flying. */
  private readonly controlSpeed: number;
  private readonly rollRate: number;
  private readonly handling: Handling;
  /** The sideways acceleration a turn on the wheels may use: a share of the tip-over limit, m/s². */
  readonly groundTurnLimit: number;
  /** From the nose wheel back to the main wheels' axle, m. */
  private readonly wheelbase: number;
  private lastAlpha: number | null = null;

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
    this.liftZeroNow = spec.liftZero;
    this.maxLiftNow = spec.maxLift;
    this.stallAngle = (spec.maxLift - spec.liftZero) / spec.liftSlope;
    this.stallSpeed = Math.sqrt((2 * spec.mass * gravity) / (seaLevelDensity * spec.wingArea * spec.maxLift));
    this.controlSpeed = spec.gyro?.magic ? magicRules.slowest : this.stallSpeed;
    this.rollRate = spec.rollRate ?? 1.2;
    this.handling = { ...defaultHandling, ...spec.handling };
    this.wheelbase = Math.abs(spec.gear[1][2] - spec.gear[0][2]);
    this.groundTurnLimit = groundSteerRules.tipShare * tipAcceleration(spec);
    const f = spec.floats;
    this.draft = f ? Math.min(f.depth, spec.mass / (water * floatRules.fullness * 2 * f.width * (f.back - f.front))) : 0;
  }

  /**
   * G: start the gear up or down, or turn it around while it moves. It stays down on the
   * ground (a switch on the legs senses the weight), and fixed gear never moves.
   */
  toggleGear(): 'fixed' | 'ground' | 'up' | 'down' {
    if (!this.spec.retract) return 'fixed';
    if (this.gearDown && this.onGround) return 'ground';
    this.gearDown = !this.gearDown;
    return this.gearDown ? 'down' : 'up';
  }

  /**
   * F: lower the flaps a notch, or from the last notch bring them all the way up. They travel
   * there at their own pace. Gives the notch they're going to, or 'none' without flaps.
   */
  cycleFlaps(): number | 'none' | 'jammed' {
    const f = this.spec.flaps;
    if (!f) return 'none';
    if (this.flapsJammed) return 'jammed';
    this.flapNotch = (this.flapNotch + 1) % f.notches.length;
    return this.flapNotch;
  }

  /** Flaps at a notch at once: parked, reset, or a test. */
  setFlaps(notch: number) {
    const f = this.spec.flaps;
    this.flapNotch = f ? clamp(Math.round(notch), 0, f.notches.length - 1) : 0;
    this.flaps = f ? f.notches[this.flapNotch].share : 0;
    this.shapeWing();
  }

  /**
   * The fastest the flaps may fly as they are, knots (the airspeed indicator's): the limit of the
   * notch they're at, or of the next one down once they've left a notch. None with them up.
   */
  get flapLimit() {
    const f = this.spec.flaps;
    if (!f || this.flaps <= 1e-6) return Infinity;
    const notch = f.notches.find((n) => n.share > 0 && n.share >= this.flaps - 1e-6) ?? f.notches[f.notches.length - 1];
    return notch.limit ?? Infinity;
  }

  /** Flying faster than the flaps' limit speed: the HUD's warning. */
  get flapOverspeed() {
    return !this.flapsJammed && this.indicatedAirspeed * knotsPerMeterPerSecond > this.flapLimit;
  }

  /** More than the margin past the limit for long enough, the flaps jam; on their way up, they're being saved. */
  private strainFlaps(dt: number) {
    const f = this.spec.flaps;
    if (this.flapsJammed || !f) return;
    const over = this.indicatedAirspeed * knotsPerMeterPerSecond - this.flapLimit;
    const raising = f.notches[this.flapNotch].share < this.flaps;
    this.flapStrain = over <= flapRules.damageMargin ? 0 : raising ? this.flapStrain : this.flapStrain + dt;
    if (this.flapStrain >= flapRules.damageAfter) this.flapsJammed = true;
  }

  /** Moves the flaps toward their notch, at a full travel's pace. */
  private moveFlaps(dt: number) {
    const f = this.spec.flaps;
    if (!f || this.flapsJammed) return;
    const target = f.notches[this.flapNotch].share;
    if (this.flaps === target) return;
    this.flaps = approach(this.flaps, target, dt / f.time);
    this.shapeWing();
  }

  /**
   * The wing's lift with the flaps as they are: they add to its most lift, early in their travel,
   * and a little more at every angle of attack, so it stalls a little sooner.
   */
  private shapeWing() {
    const { spec } = this;
    const added = (spec.flaps?.lift ?? 0) * flapGain(this.flaps).lift;
    this.maxLiftNow = spec.maxLift + added;
    this.liftZeroNow = spec.liftZero + added * flapRules.zeroShare;
    this.stallAngle = (this.maxLiftNow - this.liftZeroNow) / spec.liftSlope;
  }

  /** The angle of attack where the wing stalls, with the flaps as they are. */
  get criticalAngle() {
    return this.stallAngle;
  }

  /** The indicated stall speed with the flaps as they are (`stallSpeed` is the clean wing's). */
  get flapStallSpeed() {
    return Math.sqrt((2 * this.spec.mass * gravity) / (seaLevelDensity * this.spec.wingArea * this.maxLiftNow));
  }

  /** The angle of attack where the wing gives a lift coefficient, below the stall. */
  angleFor(lift: number) {
    return (lift - this.liftZeroNow) / this.spec.liftSlope;
  }

  /**
   * The parasitic drag coefficient now: the airframe's, the gear's while it hangs out
   * (specs/05-flight.md#retractable-gear), the flaps' late in their travel
   * (specs/05-flight.md#flaps), and a propeller windmilling as its engine spools down
   * (specs/05-flight.md#propellers-at-idle).
   */
  parasiticDrag() {
    const { spec } = this;
    let drag = spec.retract ? spec.dragZero * (1 - gearRules.dragCut) * (1 + gearRules.down * this.gear) : spec.dragZero;
    if (spec.flaps) drag += spec.flaps.drag * flapGain(this.flaps).drag;
    if (spec.idleDrag) drag += spec.idleDrag * (1 - clamp(this.engine, 0, 1));
    return drag;
  }

  /** Moves the gear toward where it's going; only gear down and locked touches the ground. */
  private moveGear(dt: number) {
    const time = this.spec.retract;
    if (!time) return;
    this.gear = approach(this.gear, this.gearDown ? 1 : 0, dt / time);
    const stowed = this.gear < 1;
    for (const w of this.wheels) w.stowed = stowed;
    this.strikeReason = stowed ? 'Belly-landed with the gear up' : 'Hit the ground with a wing or the tail';
  }

  /** True airspeed in m/s, relative to the moving air. */
  get airspeed() {
    return this.body.velocity.sub(this.air).length();
  }

  /** Standard atmosphere for every aircraft except the magic sleigh. */
  get densityRatio() {
    return this.spec.gyro?.magic ? 1 : densityRatio(this.body.position.y);
  }

  /** Equivalent airspeed approximates indicated speed, ignoring compressibility. */
  get indicatedAirspeed() {
    return this.airspeed * Math.sqrt(this.densityRatio);
  }

  get airDensity() {
    return seaLevelDensity * this.densityRatio;
  }

  /** Dynamic pressure in Pa at a true airspeed in m/s. */
  dynamicPressure(speed: number) {
    return 0.5 * this.airDensity * speed * speed;
  }

  /** Full thrust in newtons at this altitude and forward speed through the air. */
  availableThrust(forwardSpeed: number) {
    const { style, thrust, thrustFade } = this.spec;
    return thrust * engineOutput(style, this.densityRatio) * Math.max(0, 1 - forwardSpeed / thrustFade);
  }

  /** The HUD's stall warning: on while stalled and for `stallRules.hold` after, so it doesn't strobe. */
  get stallWarning() {
    return this.stallHold > 0;
  }

  /** On its wheels, skids or floats, on the ground or the water. */
  get onGround() {
    return this.afloat || this.wheels.some((w) => w.contact);
  }

  protected override resting() {
    return this.onGround;
  }

  /** Sets the airplane down at rest: a floatplane over deep enough water floats at its draft. */
  override place(world: PhysicsWorld, x: number, z: number, yaw: number, fromY = 1e4) {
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
      w.settle(b);
    }
    this.afloat = true;
  }

  /**
   * Floats in the water: buoyancy from how deep each keel sample sits, heave damping, water
   * resistance that rises to a hump and eases off as the floats plane, a keel that stops them
   * sliding sideways, and water rudders for steering at taxi speeds.
   */
  private floatForces(world: PhysicsWorld, dt: number) {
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
        // The keel: water resists sliding sideways, more so the deeper it sits; at most what
        // stops this sample's share of the slide in one step (as a boat's keel), or a fast
        // slide is thrown back the other way.
        const resist = water * ds * (sunk + 0.1) * (2 + 2 * Math.abs(across)) * Math.abs(across);
        const keel = -Math.sign(across) * Math.min(resist, (b.mass * Math.abs(across)) / dt / (2 * n));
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
    const { liftSlope } = this.spec;
    const liftZero = this.liftZeroNow,
      maxLift = this.maxLiftNow;
    const negativeStall = -(maxLift * 0.8 + liftZero) / liftSlope;
    if (alpha > this.stallAngle) return Math.max(maxLift * 0.45, maxLift - (alpha - this.stallAngle) * 3);
    if (alpha < negativeStall) return Math.min(-maxLift * 0.35, -maxLift * 0.8 + (negativeStall - alpha) * 3);
    return liftZero + liftSlope * alpha;
  }

  protected wheelInput(wheel: Wheel, index: number) {
    const speed = Math.abs(this.speed);
    // A wreck's wheels don't roll it along: bent and dragging, they scrape it to a stop.
    if (this.crashed) {
      wheel.steer = 0;
      return { drive: 0, brake: (this.spec.mass * gravity * 0.6) / this.wheels.length, locked: speed > 0.3, grip: 0.6 };
    }
    // On foot (the hang glider): W runs, up to a run, A and D turn you, and S stops you.
    const feet = this.spec.feet;
    if (feet) {
      const share = (this.spec.mass * gravity) / this.wheels.length;
      wheel.steer = index === 0 ? this.controls.steer * 0.5 : 0;
      // Standing (braking, slow) you dig your heels in hard enough not to creep down a slope.
      return { drive: 0, brake: this.controls.brake * share * (speed < 3 ? 3 : 0.6), locked: false, grip: 1 };
    }
    // Skids and floats slide on the ground, and hold still when stopped.
    if (this.spec.pads)
      return { drive: 0, brake: (this.spec.mass * gravity * 0.5) / this.wheels.length, locked: speed > 0.3, grip: 0.5 };
    wheel.steer = index === 0 ? this.noseWheelAngle(speed) : 0;
    // Braking one side harder pivots it round that wheel.
    const side = clamp(this.controls.brakeSide ?? 0, -1, 1);
    const share = index === 0 ? wheelBrakes.nose * (1 - Math.abs(side)) : (wheelBrakes.mains / 2) * clamp(1 + side * Math.sign(this.spec.gear[index][0]), 0, 1);
    return {
      drive: 0,
      brake: this.controls.brake * this.spec.mass * gravity * share,
      locked: false,
      grip: 0.9,
    };
  }

  /**
   * How much the rudder bites at `speed` m/s, 0–1: its authority, which grows with dynamic
   * pressure to full at 1.2 times the stall speed (see `applyForces`).
   */
  rudderBite(speed: number) {
    return Math.min(1, this.densityRatio * (speed / (this.stallSpeed * 1.2)) ** 2);
  }

  /**
   * The nose wheel's angle for the steering: furthest at a walking pace, less as the speed grows,
   * and never so far that the turn would corner harder than the gear can stand
   * (specs/05-flight.md#model).
   */
  private noseWheelAngle(speed: number) {
    const r = groundSteerRules;
    // On soft or slippery ground a sharply turned nose wheel plows instead of rolling: it castors
    // past `noseWheel` only on firm ground (full on dry pavement, none on grass).
    const firm = clamp((this.wheels[0].surfaceGrip - grip.grass) / (grip.pavement - grip.grass), 0, 1);
    const castor = r.noseWheel + (r.castor - r.noseWheel) * firm;
    const lock = castor + (r.noseWheel - castor) * clamp((speed - r.walk) / (r.taxi - r.walk), 0, 1);
    const angle = this.controls.steer * lock * (1 / (1 + (speed / r.halfAt) ** 2));
    // As the rudder bites, the nose wheel hands it its share of what the gear can stand.
    const most = Math.min(
      Math.atan((this.groundTurnLimit * (1 - this.rudderBite(speed)) * this.wheelbase) / Math.max(speed * speed, 1e-6)),
      Math.atan((r.yawRate * this.wheelbase) / Math.max(speed, 1e-6)),
    );
    return clamp(angle, -most, most);
  }

  /**
   * The share of the weight the reindeer's magic lifts at `speed` m/s through the air (see
   * `magicRules`): none but in Santa's sleigh, and on its runners only as the reindeer run.
   */
  magicShare(speed: number, onGround = this.onGround, engine = this.engine) {
    if (!this.spec.gyro?.magic) return 0;
    const r = magicRules;
    const ramp = onGround ? clamp((engine - r.gallop) / (1 - r.gallop), 0, 1) * clamp((speed - r.taxi) / (r.lift - r.taxi), 0, 1) : clamp(speed / r.air, 0, 1);
    return ramp * Math.max(0, 1 - pitchRules.neutralLift * (speed / this.stallSpeed) ** 2);
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    if (this.crashed) return this.wreckForces(world, dt);
    const { spec, body, controls } = this;
    if (spec.floats) this.floatForces(world, dt);
    this.engine = approach(this.engine, controls.throttle, (spec.style === 'iskra' || spec.style === 'f16' ? 0.4 : 1.5) * dt);
    // The airflow: the aircraft's velocity through the moving air.
    const v = body.velocity.sub(this.air);
    const speed = v.length();
    const local = body.orientation.unrotate(v);
    const forwardSpeed = -local.z;
    // Running on foot: your legs push you (and the glider) along, up to a run.
    if (spec.feet && this.onGround && controls.throttle > 0 && this.speed < spec.feet.run) {
      const along = body.forward;
      body.applyForce(new V3(along.x, 0, along.z).normalize().scale(spec.mass * 3.5 * controls.throttle));
    }
    // Thrust along the nose.
    if (spec.style === 'f16') {
      if (controls.throttle < 1) this.afterburner = false;
      const lit = this.afterburner && this.engine >= 1;
      this.burner = approach(this.burner, lit ? 1 : 0, dt / (lit ? 0.4 : 0.2));
    }
    const thrust = this.thrustShare * this.availableThrust(forwardSpeed);
    body.applyForce(body.forward.scale(thrust));
    const q = this.dynamicPressure(speed);
    let alpha = 0,
      beta = 0;
    if (speed > 1) {
      alpha = Math.atan2(-local.y, -local.z);
      beta = Math.atan2(local.x, -local.z);
      const flow = v.scale(1 / speed);
      const lift = this.liftCoefficient(alpha) * this.liftShare;
      const liftDir = body.right.cross(flow).normalize();
      // Past the critical angle a wing's drag jumps as it stalls; a rotor's grows steadily instead.
      const past = alpha > this.stallAngle ? (spec.gyro ? 0.8 * (alpha - this.stallAngle) : 0.15) : 0;
      const drag = this.parasiticDrag() + spec.induced * lift * lift + past;
      const aerodynamic = liftDir
        .scale(q * spec.wingArea * lift)
        .addScaled(flow, -q * spec.wingArea * drag)
        .addScaled(body.right, -q * spec.wingArea * 0.6 * beta);
      body.applyForce(aerodynamic);
      // Thrust along the nose contributes no normal force.
      this.senseLoad(dt, aerodynamic, alpha, forwardSpeed);
    } else if (this.airborne) {
      this.senseLoad(dt, new V3(), 0, 0);
    }
    const magic = this.magicShare(speed);
    if (magic > 0) body.applyForce(body.up.scale(magic * spec.mass * gravity));
    // The reindeer reining in, against the airflow, as the throttle closes.
    if (spec.gyro?.magic && !this.onGround && speed > 0.1) {
      const rein = magicRules.rein * clamp(1 - this.engine / magicRules.reinBelow, 0, 1) * Math.min(1, speed / magicRules.reinFade);
      if (rein > 0) body.applyForce(v.scale((-rein * spec.mass) / speed));
    }
    this.angleOfAttack = alpha;
    // A gyrocopter's rotor never stalls: past its best angle it only sinks and drags more, and
    // its warning sounds there (specs/05-flight.md#cockpit-warnings).
    const pastBest = speed > 3 && !this.onGround && alpha > this.stallAngle;
    this.stalled = !spec.gyro && pastBest;
    this.tooSlow = Boolean(spec.gyro) && pastBest;
    const cl = speed > 1 ? this.liftCoefficient(alpha) * this.liftShare : 0;
    // Control and stability moments, written as the rotation rates they settle toward. Their
    // authority grows with dynamic pressure, so the controls are soft slow and crisp at cruise.
    // On the wheels it's the stall speed's, so the sleigh steers on its runners as before.
    const reference = 0.5 * seaLevelDensity * ((this.onGround ? this.stallSpeed : this.controlSpeed) * 1.2) ** 2;
    const authority = clamp(q / reference, 0, 1.3);
    const rates = body.orientation.unrotate(body.angular);
    const h = this.handling;
    const aileron = clamp(controls.roll, -1, 1);
    // Pitch: the elevator sets the angle of attack the tail trims the wing to. Static stability
    // pulls toward it and damping steadies it, so a neutral yoke holds an angle of attack, not
    // an attitude: bank and the nose drops, unless you pull.
    // Taken the short way round: sliding tail-first, the angle crosses ±π.
    const alphaRate = this.lastAlpha === null ? 0 : Math.atan2(Math.sin(alpha - this.lastAlpha), Math.cos(alpha - this.lastAlpha)) / dt;
    this.lastAlpha = speed > 3 ? alpha : null;
    let target = this.pitchTarget(controls.pitch);
    // Tail-strike protection: near the ground the wing never trims to an angle of attack that
    // would raise the nose more than 10° above the horizon, however hard the pull.
    if (this.onGround || this.clearance < 3) target = Math.min(target, maxGroundAttitude - (speed > 3 ? Math.asin(clamp(v.y / speed, -1, 1)) : 0));
    let pullShare = 0;
    // The airframe's g limit: never trimmed to more lift than it's built to carry.
    if (!this.onGround && q > 0 && this.liftShare > 0) {
      const most = ((loadLimit(spec) - magic) * spec.mass * gravity) / (q * spec.wingArea * this.liftShare);
      target = Math.min(target, this.angleFor(most));
      // And pushed, never more than its share of that the other way.
      const least = ((-negativeLoadShare * loadLimit(spec) - magic) * spec.mass * gravity) / (q * spec.wingArea * this.liftShare);
      target = Math.max(target, this.angleFor(least));
      // Near the load limit, stiffen the elevator response and ease
      // off pitch-rate damping. Otherwise it fights the turn and the jet loses
      // speed before reaching the commanded load. Keep angle-of-attack damping.
      const response = pullResponse[spec.style];
      if (response) {
        const fraction = this.liftCoefficient(target) / most;
        pullShare = response.strength * clamp((fraction - response.onset) / (1 - response.onset), 0, 1);
      }
    }
    let pitchAccel =
      authority * pitchRules.stiffness * (1 + 0.4 * pullShare) * (target - alpha) -
      Math.sqrt(authority) * (pitchRules.damping * alphaRate + pitchRules.rateDamping * (1 - pullShare) * rates.x) -
      (this.stalled ? authority * pitchRules.stiffness * ((alpha - this.stallAngle) * 0.5 + pitchRules.stallBreak) : 0);
    // Running on your feet you hold the wing's nose up at the launch angle above the way you're
    // going (more or less with the bar), so it lifts you once you're fast enough.
    if (spec.feet && this.onGround) {
      const ground = body.velocity;
      const pace = ground.length();
      const attitude = Math.asin(clamp(body.forward.y, -1, 1));
      const path = pace > 1.5 ? Math.asin(clamp(ground.y / pace, -1, 1)) : attitude - feetRules.launch;
      const want = path + feetRules.launch + clamp(controls.pitch, -1, 1) * feetRules.bar;
      pitchAccel = feetRules.stiffness * (want - attitude) - feetRules.damping * rates.x;
    }
    const share = cl / spec.maxLift;
    // A banked wing slips toward its low side, and the dihedral rolls it back: scaled by the
    // turn rate and wing loading of a level turn at this speed, so the bank where the
    // outer-wing overbanking overcomes it is the same at any speed.
    const level = speed > 5 && q > 0 ? (gravity / speed) * ((spec.mass * gravity) / (q * spec.wingArea * spec.maxLift)) : 0;
    // The autopilot's gentle yaw (up to 0.4) turns at 0.35 rad/s per unit; full rudder asks for
    // 0.7 rad/s. On the wheels it gets the turn the nose wheel leaves over, which grows as the
    // rudder bites (the nose wheel hands it its share): together they never ask for a faster turn
    // than the gear can stand at this speed. And the yaw settles toward both together, so the
    // tail doesn't damp out the nose wheel's turn on the take-off roll.
    let rudder = controls.yaw * 0.35 + Math.sign(controls.yaw) * Math.max(0, Math.abs(controls.yaw) - 0.4) * 0.58;
    if (this.onGround && !spec.pads && !spec.feet) {
      const along = Math.max(Math.abs(this.speed), 1);
      const most = this.groundTurnLimit / along;
      const wheel = (along * Math.tan(this.noseWheelAngle(along))) / this.wheelbase;
      rudder = clamp(rudder, -most - wheel, most - wheel) + wheel;
    }
    const desired = new V3(
      0,
      // The weathervane always pushes back, so a held rudder settles into a steady skid of about
      // 16°, as on a real airplane. Adverse yaw: the down aileron's extra drag pulls the nose
      // away from the roll, more the harder the wing is working.
      -rudder -
        beta * 2.5 +
        h.adverseYaw * share * aileron,
      // Roll: the ailerons, the dihedral rolling the wings away from a sideslip, and the outer
      // wing in a turn flying faster than the inner one, rolling the bank steeper.
      -aileron * this.rollRate * (this.stalled ? 0.4 : 1) +
        h.dihedral * beta +
        h.overbank * share * rates.y -
        h.spiral * body.right.y * level,
    );
    const gain = 3 * authority;
    const inertia = body.inertia;
    // On the wheels, past the fastest turn the gear can stand the tires scrub the extra off,
    // whatever swung it there (specs/05-flight.md#model).
    let scrub = 0;
    if (this.onGround && !spec.pads && !spec.feet) {
      const most = this.groundTurnLimit / Math.max(Math.abs(this.speed), 1);
      scrub = -Math.sign(rates.y) * Math.max(0, Math.abs(rates.y) - most) * groundSteerRules.scrub;
    }
    body.applyLocalTorque(
      new V3(
        inertia.x * pitchAccel,
        inertia.y * ((desired.y - rates.y) * gain + scrub),
        inertia.z * (desired.z - rates.z) * gain,
      ),
    );
    // Standing on your feet, you hold the wings level.
    if (spec.feet && this.onGround) body.applyLocalTorque(new V3(0, 0, inertia.z * (-4 * body.right.y - rates.z) * 6));
  }

  /** The angle of attack the elevator trims the wing to, for a pitch input from -1 to 1. */
  pitchTarget(input: number) {
    const { liftSlope } = this.spec;
    const liftZero = this.liftZeroNow,
      maxLift = this.maxLiftNow;
    const u = clamp(input, -1, 1);
    const neutral = (pitchRules.neutralLift * maxLift - liftZero) / liftSlope;
    if (u >= 0) return neutral + u * (this.stallAngle + pitchRules.pastStall - neutral);
    return neutral + u * (neutral - (-liftZero / liftSlope - pitchRules.belowZero));
  }

  /** The pitch input that trims the wing to an angle of attack (the inverse of `pitchTarget`). */
  pitchFor(alpha: number) {
    const { liftSlope } = this.spec;
    const liftZero = this.liftZeroNow,
      maxLift = this.maxLiftNow;
    const neutral = (pitchRules.neutralLift * maxLift - liftZero) / liftSlope;
    const u =
      alpha >= neutral
        ? (alpha - neutral) / (this.stallAngle + pitchRules.pastStall - neutral)
        : (alpha - neutral) / (neutral - (-liftZero / liftSlope - pitchRules.belowZero));
    return clamp(u, -1, 1);
  }

  /**
   * The pitch input on the ground for a pilot asking to climb with `load` times the weight, over
   * `pitch`, what the yoke or the aim asks by itself (specs/05-flight.md#lift-off): once the wing
   * can carry the weight within the tail-strike limit, the angle that climbs, up to that limit. `meant` (0–1) fades it out.
   */
  liftOffPitch(pitch: number, load: number, meant = 1) {
    const speed = this.airspeed;
    if (!this.onGround || this.spec.feet || speed < 3 || this.liftShare < 0.1) return pitch;
    const r = liftOffRules;
    const q = this.dynamicPressure(speed);
    const magic = this.magicShare(speed);
    const angle = (g: number) => this.angleFor(((g - magic) * this.spec.mass * gravity) / (q * this.spec.wingArea * this.liftShare));
    const most = Math.min(maxGroundAttitude, this.stallAngle - r.stallMargin);
    const [idle, full] = r.power;
    const ready = clamp((most - angle(1)) / r.ease, 0, 1) * clamp((this.engine - idle) / (full - idle), 0, 1) * meant;
    const alpha = Math.min(angle(load), most);
    return pitch + Math.max(0, this.pitchFor(alpha) - pitch) * ready;
  }

  override step(dt: number, world: PhysicsWorld) {
    // A wreck: no engine or wings, but still a body that falls, tumbles, scrapes to a stop and
    // can be pushed (specs/05-flight.md#take-off-landing-and-crashes).
    if (this.crashed) return super.step(dt, world);
    const sink = -this.body.velocity.y;
    const wasAirborne = this.airborne;
    this.moveGear(dt);
    this.moveFlaps(dt);
    super.step(dt, world);
    this.strainFlaps(dt);
    this.stallHold = holdStallWarning(this.stallHold, this.stalled || this.tooSlow, dt);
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
      this.clearLoad();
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
    this.stallHold = 0;
    this.crashReason = reason;
    this.airborne = false;
    this.engine = 0;
    this.clearBurner();
    this.clearLoad();
    // The crash itself takes most of its speed and spin; what's left carries the wreck on.
    this.body.velocity = this.body.velocity.scale(wreckRules.keep);
    this.body.angular = this.body.angular.scale(wreckRules.keep);
    this.body.wake();
  }

  /** A wreck's only forces: the air's drag on it, and floats still floating. */
  protected wreckForces(world?: PhysicsWorld, dt = 1 / 120) {
    const b = this.body;
    if (this.spec.floats && world) this.floatForces(world, dt);
    const v = b.velocity;
    b.applyForce(v.scale(-wreckRules.drag * b.mass * Math.min(1, v.length() / 10)));
  }

  resetState() {
    this.canopyGone = false;
    this.crashed = false;
    this.crashReason = '';
    this.airborne = false;
    this.landed = false;
    this.stalled = false;
    this.tooSlow = false;
    this.stallHold = 0;
    this.afloat = false;
    this.engine = 0;
    this.clearBurner();
    this.clearLoad();
    this.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
    this.lowerGear();
    this.flapsJammed = false;
    this.flapJamTold = false;
    this.flapStrain = 0;
    this.setFlaps(0);
  }

  /** Gear down and locked at once: parked, reset or towed back. */
  lowerGear() {
    this.gear = 1;
    this.gearDown = true;
    for (const w of this.wheels) w.stowed = false;
    if (this.spec.retract) this.strikeReason = 'Hit the ground with a wing or the tail';
  }
}

/** The mouse-aim autopilot's limits. */
export const autopilotRules = {
  /** Degrees of bank per degree the aim is to the side of the flight path. */
  bankPerDegree: 2,
  /** The steepest bank it rolls to, by style; 45° unless listed. */
  maxBank: { cargo: 40 * degrees, iskra: 60 * degrees } as Partial<Record<PlaneSpec['style'], number>>,
  /** How fast the flight path turns toward the aim's height, per second. */
  climbGain: 0.6,
  /** The most lift it pulls, as a load factor. */
  maxLoad: 2,
  /** It never trims the wing past this share of the stall angle. */
  stallMargin: 0.9,
  /**
   * On the ground it steers toward where the nose will point this many seconds on at the rate
   * it's turning, so the nose wheel straightens before the nose swings past the aim.
   */
  groundLead: 0.6,
};

/**
 * Mouse-aim autopilot: turns a world-space aim direction into control inputs. In the air it
 * banks by how far the aim is to the side of the flight path, pulls the lift that climbs or
 * dives toward the aim's height (more in a bank, to hold it), and works the rudder to keep
 * the turn coordinated, rolling the wings level as the airplane comes onto the aim's heading.
 * On the ground it steers the nose wheel toward the aim, easing off as the nose swings onto
 * it (see `groundLead`); the tail-strike protection in the
 * pitch model keeps the nose down however high the aim is.
 */
export function mouseAim(plane: Plane, aim: V3) {
  const b = plane.body;
  const dir = aim.normalize();
  const local = b.orientation.unrotate(dir);
  const sideways = Math.atan2(local.x, -local.z);
  const level = clamp(b.right.y * 3, -1, 1);
  // On the ground: trim the wing to the aim's angle above the horizon, so the airplane lifts
  // off once that wing carries it.
  if (plane.onGround) {
    // Turning right, the yaw rate is negative and the aim's angle to the right shrinks.
    const ahead = sideways + b.angular.y * autopilotRules.groundLead;
    // An aim above the horizon asks for the climb it would in the air.
    const up = Math.asin(clamp(dir.y, -1, 1));
    const [from, by] = liftOffRules.aim;
    const load = Math.min(1 + (Math.max(0, up) * autopilotRules.climbGain * plane.airspeed) / gravity, autopilotRules.maxLoad);
    const pitch = plane.liftOffPitch(plane.pitchFor(up), load, clamp((up - from) / (by - from), 0, 1));
    return { pitch, roll: level, yaw: clamp(ahead * 2, -1, 1) * 0.4, steer: clamp(ahead * 2.5, -1, 1) };
  }
  const spec = plane.spec;
  // Through the air, which a flight challenge's wind and thermals can move.
  const v = b.velocity.sub(plane.air);
  const speed = Math.max(v.length(), 1);
  const path = v.scale(1 / speed);
  // Pitch: the lift that turns the flight path toward the aim's height in a couple of
  // seconds, plus what holds the height in the bank.
  const climb = Math.asin(clamp(path.y, -1, 1));
  const want = Math.asin(clamp(dir.y, -1, 1));
  const upright = Math.max(b.up.y, 1 / autopilotRules.maxLoad);
  const load = clamp((Math.cos(climb) + ((want - climb) * autopilotRules.climbGain * speed) / gravity) / upright, -1, autopilotRules.maxLoad);
  const q = plane.dynamicPressure(speed);
  // What the sleigh's magic doesn't carry, the wing has to.
  const lift = ((load - plane.magicShare(speed)) * spec.mass * gravity) / (q * spec.wingArea);
  const alpha = Math.min((lift - spec.liftZero) / spec.liftSlope, ((spec.maxLift - spec.liftZero) / spec.liftSlope) * autopilotRules.stallMargin);
  // Roll: bank toward the aim's side of the flight path, level as it comes onto the heading.
  const track = Math.atan2(-path.x, -path.z);
  const heading = Math.hypot(dir.x, dir.z) > 0.05 ? Math.atan2(-dir.x, -dir.z) : track;
  const off = Math.atan2(Math.sin(track - heading), Math.cos(track - heading));
  const most = autopilotRules.maxBank[spec.style] ?? 45 * degrees;
  const bank = clamp(off * autopilotRules.bankPerDegree, -most, most);
  const banked = Math.atan2(-b.right.y, b.up.y);
  const rollRate = -b.orientation.unrotate(b.angular).z;
  // The short way round: banked 170° one way, 45° the other is 145° on, not 215° back.
  const roll = clamp(Math.atan2(Math.sin(bank - banked), Math.cos(bank - banked)) * 2.5 - rollRate * 0.4, -1, 1);
  // Rudder: keep the slip ball centered.
  const slip = Math.atan2(b.orientation.unrotate(v).x, -b.orientation.unrotate(v).z);
  return { pitch: plane.pitchFor(alpha), roll, yaw: clamp(slip * 4, -0.4, 0.4), steer: 0 };
}
