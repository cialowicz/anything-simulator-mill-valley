// Physical and visual specifications for every vehicle type. Physics and the low-poly
// models both read these numbers, so a model always matches the body that simulates it.
//
// Model frame: meters, +x right, +y up, -z forward (the nose points along -z). The origin
// is on the ground directly below the center of gravity while the vehicle rests on level
// ground with its suspension settled.
import type { Color, Vec3 } from '../world/lowpoly';
import type { Posture } from './animation';
import type { RotationProfile } from '../physics/drivetrain';
import type { Handling } from '../physics/plane';
import type { FlapSpec } from './flaps';
import { metersPerMile } from './units';

const mph = metersPerMile / 3600;

export type CarStyle =
  | 'maluch'
  | 'compact'
  | 'coupe'
  | 'hatchback'
  | 'minivan'
  | 'offroad'
  | 'pickup'
  | 'sedan'
  | 'sport'
  | 'suv'
  | 'wagon'
  | 'police'
  | 'rs6'
  | 'rstron'
  | 'grpb'
  | 'wrc'
  | 'nightcar'
  | 'webcar'
  | 'humvee'
  | 'tank'
  | 'fireEngine'
  | 'wildland'
  | 'bus'
  | 'schoolBus'
  | 'transporter'
  | 'snowmobile'
  | 'plow'
  | 'tractor'
  | BikeStyle;

/** Two-wheelers: bicycles, then motorcycles. */
export const bikeStyles = ['bmx', 'roadBike', 'mountainBike', 'scooter', 'dirtBike', 'sportBike', 'cruiser'] as const;
export type BikeStyle = (typeof bikeStyles)[number];

// Bare-ground tread multipliers on top of the surface, weather and existing
// all-terrain rating. Slicks still need enough pull to leave a gravel bed.
export const treads = {
  slick: { dirt: 0.42, grass: 0.31, sand: 0.31, mud: 0.31 },
  performance: { dirt: 0.49, grass: 0.41, sand: 0.4, mud: 0.4 },
  touring: { dirt: 0.68, grass: 0.59, sand: 0.53, mud: 0.5 },
  street: { dirt: 0.82, grass: 0.72, sand: 0.65, mud: 0.6 },
  roadBike: { dirt: 1, grass: 1, sand: 0.87, mud: 0.8 },
  crossover: { dirt: 0.94, grass: 0.87, sand: 0.79, mud: 0.75 },
  trail: { dirt: 1.23, grass: 1.28, sand: 1.4, mud: 1.35 },
  knobby: { dirt: 1, grass: 1.05, sand: 1.15, mud: 1.1 },
};

export interface CarSpec {
  formula?: boolean;
  kind: 'car';
  style: CarStyle;
  name: string;
  paint: Color;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  track: number;
  wheelRadius: number;
  wheelWidth: number;
  /** Front bumper to front axle. */
  frontOverhang: number;
  /** Ground to the underside of the body at rest. */
  clearance: number;
  mass: number;
  /** Peak engine power in watts. */
  power: number;
  /** Power at rated speed, after the extra launch and passing power tapers off. */
  basePower?: number;
  /** Road-test calibration (spec 68). */
  physical?: {
    /** Full service brake demand and optional launch limit, in multiples of weight. */
    brakes: number;
    /** Independent wheel speeds and axle coupling (spec 81). */
    rotation?: RotationProfile;
    launch?: number;
    /** Formula launch limit on warm slicks, in multiples of weight. */
    warmLaunch?: number;
    /** Maximum first-gear push on a climb, in multiples of weight. */
    climb?: number;
    /**
     * Ease off the engine near the rated road speed: heavy vehicles, and cars whose maker limits
     * them. A number is the share of spare power it takes (half unless set): less pulls harder up to it.
     */
    governed?: boolean | number;
    /** Rack response multiplier while steering into a bend. */
    turnIn?: number;
    /** Dry-road tuning. Standard assistance starts metering drive at 18 m/s. */
    cornerAssist?: {
      strength?: number;
      start?: number;
      /** Extra seconds before sustained grip takes over in a fast turn. */
      transient?: number;
      /** Help a rear-drive car regain grip when the driver straightens on power. */
      recovery?: boolean;
    };
    /** Fraction of service brake force sent to the front axle. */
    frontBrake: number;
    /** AWD shift from static front load share at full throttle, negative toward the rear. */
    frontBias?: number;
    /** Tire coefficient after sustained high lateral load on pavement. */
    sustainedGrip?: number;
  };
  drive: 'front' | 'rear' | 'all';
  /** Center of gravity height above the ground at rest. */
  cgHeight: number;
  /** Center of gravity distance behind the midpoint of the axles (negative is forward). */
  cgBehind: number;
  /** Suspension natural frequency in hertz: lower is softer. */
  springHz: number;
  /** Suspension travel from rest to full compression, meters. */
  travel: number;
  /** Shock absorber damping as a share of critical damping: higher settles bumps faster. */
  damping: number;
  /** Tire friction coefficient on dry pavement. */
  grip: number;
  /** How hard it corners at full steering on dry pavement, in g: the steering holds it there. */
  cornering: number;
  /**
   * The speed in m/s where air drag alone would take all the engine's power. Rolling resistance
   * keeps a car 4 to 6 mph under it on the flat, unless it's `governed`, which reaches it
   * (specs/68-vehicle-calibration.md#top-speeds-against-the-real-cars).
   */
  topSpeed: number;
  /** Maximum front-wheel steering angle in radians. */
  steer: number;
  /** Driver's eye in the model frame. The US drives on the right, so the driver sits left. */
  eye: Vec3;
  /** Two-wheelers: drawn on two wheels and kept upright. */
  bike?: 'bicycle' | 'motorcycle';
  /** Grip multiplier on dirt, gravel, grass and mud, for knobby tires (1 by default). */
  offroadGrip?: number;
  /** Physical tire response to exposed terrain, independent of the winter tire choice. */
  tread?: keyof typeof treads;
  /**
   * Cornering rating on dirt, leaves and grass, in g, when it's more than the usual one: a
   * mountain bike's knobby tires hold a trail's turns harder (specs/52-autumn.md#r3--the-downhill-feel).
   */
  trailCornering?: number;
  /** Seats, the driver's included: how many players can ride in it together. */
  seats: number;
  /** Open-topped, the driver seated in plain view at its model's `seat` (the Webcar). */
  open?: boolean;
  /**
   * Steers its tracks instead of its wheels: A and D turn the hull, pivoting in place when
   * stopped ([military vehicles](../../specs/39-military-vehicles.md)).
   */
  tracks?: boolean;
  /** Drives over smaller vehicles and knocks trees down (the tank; specs/39-military-vehicles.md#crushing-things). */
  crushes?: boolean;
  /** A weapon on a turret that swings to where you look. */
  turret?: TurretSpec;
  /** Flashing lights and a siren on L, like the police cruiser's (the fire engine's). */
  lightBar?: boolean;
}

/** A turret and its gun ([military vehicles](../../specs/39-military-vehicles.md#the-turret)). */
export interface TurretSpec {
  weapon: 'lmg' | 'cannon' | 'chaingun' | 'water' | 'howitzer';
  /** Where the turret turns about the hull's up axis, model frame. */
  ring: Vec3;
  /** Where the gun pivots up and down, in the turret's frame (from the ring). */
  gun: Vec3;
  /** From the gun's pivot forward to its muzzle, m. */
  barrel: number;
  /** How fast the turret and gun turn, rad/s. */
  slew: number;
  /** The gun's lowest and highest angle from the hull, radians. */
  elevation: [number, number];
  /** How far either side of its middle the turret can turn, radians (all the way round unless set). */
  yawLimit?: number;
  /** Where that middle is, radians to the left of the nose (straight ahead unless set): the AC-130's gun points out its left side. */
  yawCenter?: number;
  /** What turns it, heard as it slews: hydraulics or an electric drive (turned by hand unless set). */
  motor?: 'hydraulic' | 'electric';
  /**
   * The seat that mans it (the Sea Pickle's, beside the helm): in co-op a friend riding there aims
   * and fires it, and the driver doesn't (specs/49-the-tide-things.md#dees-boat).
   */
  gunner?: number;
  /**
   * The commander's eye in the open hatch, in the turret's frame (from the ring): the driver's
   * first-person view sits here and turns with the turret (specs/58-seat-view.md#where-the-eye-sits).
   */
  hatch?: Vec3;
}

/**
 * The driver's eye in the model frame with the turret turned `turretYaw` (radians, positive
 * left): the spec's eye, or with a commander's hatch, the hatch swung round the ring.
 */
export function seatEye(spec: VehicleSpec, turretYaw = 0): Vec3 {
  const t = spec.kind === 'car' ? spec.turret : undefined;
  if (!t?.hatch) return spec.eye;
  const [hx, hy, hz] = t.hatch;
  const c = Math.cos(turretYaw),
    s = Math.sin(turretYaw);
  // A turn about +y by `turretYaw`: x' = x cos + z sin, z' = −x sin + z cos.
  return [t.ring[0] + hx * c + hz * s, t.ring[1] + hy, t.ring[2] - hx * s + hz * c];
}

export interface PlaneSpec {
  kind: 'plane';
  style: 'cessna' | 'iskra' | 'cargo' | 'cub' | 'beaver' | 'md500' | 'apache' | 'f16' | 'glider' | 'gyro' | 'sleigh';
  name: string;
  paint: Color;
  trim: Color;
  length: number;
  wingspan: number;
  height: number;
  mass: number;
  wingArea: number;
  /** Static thrust in newtons at full throttle. */
  thrust: number;
  /** Speed at which thrust falls to zero (propellers) or a large number (jets). */
  thrustFade: number;
  liftSlope: number;
  liftZero: number;
  maxLift: number;
  dragZero: number;
  induced: number;
  /** Height of the wing above the ground at rest (high wing on the Cessna, low on the jet). */
  wingHeight: number;
  /**
   * Contact points at rest. Wheels: the nose gear first, then the left and right mains. With
   * `pads`, the points are skid shoes or the floats' keels, which slide instead of rolling.
   */
  gear: Vec3[];
  pads?: boolean;
  /**
   * Launched and landed on foot (the hang glider): the contact points are the pilot's feet,
   * the front one first, and on the ground W runs, up to `run` m/s
   * ([flight challenges](../../specs/43-flight-challenges.md#the-hang-glider)).
   */
  feet?: { run: number };
  /**
   * Floats for landing on water: one each side at ±x, from `front` to `back` along z, `width`
   * wide and `depth` deep, their keels at the model's ground (y = 0).
   */
  floats?: { x: number; front: number; back: number; width: number; depth: number };
  /** Seats one behind the other on the centerline, as in a Super Cub. */
  tandem?: boolean;
  /**
   * A helicopter's rotors: the main rotor's hub, radius and blades (it turns about y), and the
   * tail rotor's (it turns about x). A helicopter's `wingspan` is its main rotor's diameter and
   * its `wingHeight` the rotor's height.
   */
  rotor?: { hub: Vec3; radius: number; blades: number; tail: { hub: Vec3; radius: number; blades: number } };
  /**
   * A gyrocopter's free rotor (src/physics/gyro.ts): its hub, radius and blades. It turns about
   * y, spun by the airflow rather than the engine, and is the wing: `wingArea` is its disc
   * ([flight challenges](../../specs/43-flight-challenges.md#the-gyrocopter)). `tail` is where
   * its keel tube ends, at the fin, along z.
   */
  gyro?: { hub: Vec3; radius: number; blades: number; tail: number; magic?: boolean };
  wheelRadius: number;
  cgHeight: number;
  /** Propeller hub for single-engine propeller aircraft. */
  propeller?: Vec3;
  /** Propeller hubs for multi-engine aircraft. */
  propellers?: Vec3[];
  /** Fuselage half-width for collisions, when it's wider than a light airplane's. */
  fuselageRadius?: number;
  /** Fastest roll, rad/s (1.2 unless set). */
  rollRate?: number;
  /** Adverse yaw, dihedral and overbanking ([flight spec](../../specs/05-flight.md)). */
  handling?: Handling;
  /** The cargo hold: floor height, front and back (ramp hinge) along z, and inside width. */
  hold?: { floor: number; front: number; back: number; width: number };
  /** The rear ramp: hinged at the hold's back edge, `length` long, reaching the ground when down. */
  ramp?: { length: number };
  /** A paint scheme beyond paint and trim: the Cal Fire tanker's red fin, stripes and lettering. */
  livery?: 'calfire';
  /**
   * Fire retardant, dropped from the belly while U is held, without end
   * ([cargo plane](../../specs/27-cargo-plane.md#retardant)): a burst every `rate` s from
   * `belly` (model frame), slowing by `drag` per second across the ground and falling no faster
   * than `fall` m/s, coating `radius` m where it lands.
   */
  retardant?: { rate: number; belly: Vec3; drag: number; fall: number; radius: number };
  /** Jet exhaust nozzles for jets. */
  exhausts?: Vec3[];
  /** Retractable gear: seconds to raise or lower it ([flight spec](../../specs/05-flight.md#retractable-gear)). */
  retract?: number;
  /** Flaps, lowered a notch at a time with F ([flight spec](../../specs/05-flight.md#flaps)). */
  flaps?: FlapSpec;
  /**
   * A propeller windmilling at idle: parasitic drag added as the engine spools down, all of it
   * at idle and none at full power ([flight spec](../../specs/05-flight.md#propellers-at-idle)).
   */
  idleDrag?: number;
  /** A gunship's gun in a turret that swings to where you look ([military vehicles](../../specs/39-military-vehicles.md)). */
  gun?: TurretSpec;
  /** Rocket pods that fire straight along the nose, in turn, model frame. */
  rocketPods?: Vec3[];
  /**
   * A fighter's weapons ([military vehicles](../../specs/39-military-vehicles.md#the-f-16)): its
   * gun's muzzle, firing along the nose, and the missile rails it fires from in turn (each
   * missile's nose), model frame.
   */
  fighter?: { gun: Vec3; rails: Vec3[] };
  /** A cannon in the nose, by its muzzle, firing along it ([the Iskra's](../../specs/39-military-vehicles.md#the-ts-11-iskras-cannon-and-rockets)), model frame. */
  cannon?: Vec3;
  eye: Vec3;
  /** Seats, the pilot's included: how many players can fly in it together. */
  seats: number;
  /**
   * Position lights: the right wingtip's (the left one mirrors it), the white tail light,
   * the red anti-collision beacons, and how far behind the tip lights the white strobes sit.
   * `reach` is how far out the tip lights are when they aren't at the wingtips (a helicopter's
   * stabilizer); otherwise they're at half the wingspan.
   */
  nav?: { tip: Vec3; tail: Vec3; beacons: Vec3[]; strobeBehind: number; reach?: number };
  /** The chase camera: meters back from the center of gravity, and how high as a share of that (14.5 m and 0.2 unless set). */
  chase?: { range: number; rise: number };
}

/**
 * A boat ([watercraft](../../specs/40-watercraft.md)). Model frame as for cars, but the origin
 * is on the bottom of the hull directly below the center of gravity, and the keel, skeg or
 * outboard leg reach `keel` below it. The hull runs from `bow` to `stern` along z (see
 * `hullShape`), so its support at rest sits under the center of gravity.
 */
export interface BoatSpec {
  kind: 'boat';
  style: 'runabout' | 'speedboat' | 'jetski' | 'sloop' | 'yacht';
  name: string;
  paint: Color;
  trim: Color;
  /** Overall length and beam, m. */
  length: number;
  width: number;
  /** Hull bottom to the top of the tallest part (windshield, mast or radar arch), m. */
  height: number;
  /** Hull bottom to the gunwale, m: the water comes aboard past it. */
  depth: number;
  /** Hull bottom to the waterline at rest, m. */
  draft: number;
  /** How far the keel, skeg or drive reaches below the hull's bottom, m. */
  keel: number;
  mass: number;
  /** The engine's power, W (the sailboat's outboard's, for a sailboat). */
  power: number;
  /** Flat out on calm water, m/s (the hull speed, for a sailboat). */
  topSpeed: number;
  /** A planing hull rises onto the water past its hump; a displacement hull stays in it. */
  planing: boolean;
  drive: 'outboard' | 'sterndrive' | 'jet' | 'shafts' | 'sail';
  /** The tightest turn, m, and the hardest it corners at speed, in g. */
  turnRadius: number;
  cornering: number;
  /** The most it banks into a turn, radians (planing hulls). */
  bank: number;
  /** A planing hull's running trim on the plane, bow up, radians. */
  runningTrim?: number;
  /** How hard the hull resists sliding sideways (1 for a typical hull). */
  grip: number;
  cgHeight: number;
  /** A keel's ballast: the extra righting arm, m, it gives as the boat heels. */
  ballast?: number;
  /**
   * A sloop's rig: the mast's foot along z, its top's height, the boom's length and height,
   * the sail area (m²), the center of effort's height, and the outboard's power (W).
   */
  sail?: { mast: number; top: number; boom: number; boomHeight: number; area: number; effort: number };
  eye: Vec3;
  /** Seats, the skipper's included. */
  seats: number;
  /** Seats one behind the other on the centerline, astride (a jet ski). */
  tandem?: boolean;
  /** The chase camera: meters back, and how high as a share of that. */
  chase?: { range: number; rise: number };
  /** A gun on the deck that swings to where you look (the Sea Pickle's, specs/49-the-tide-things.md#dees-boat). */
  turret?: TurretSpec;
}

export type BoatStyle = BoatSpec['style'];
const boatStyles: readonly BoatStyle[] = ['runabout', 'speedboat', 'jetski', 'sloop', 'yacht'];

export type VehicleSpec = CarSpec | PlaneSpec | BoatSpec;

/** The weapon on a turret that swings to where you look: a car's or a gunship's, if it has one. */
export const gunOf = (spec: VehicleSpec): TurretSpec | undefined => (spec.kind === 'plane' ? spec.gun : spec.turret);

/** Half the vehicle's widest reach across: half a wingspan or rotor, or half a car's or boat's width. */
export const spanOf = (spec: VehicleSpec) => (spec.kind === 'plane' ? spec.wingspan : spec.width);

/**
 * The hull's plan and profile, shared by the physics and the drawing: from `bow` to `stern`
 * along z, `halfBeam(z)` wide each side, its bottom `bottom(z)` above the model's origin (the
 * bow sweeps up), and the support at rest centered on z = 0, under the center of gravity.
 */
export function hullShape(spec: BoatSpec) {
  const L = spec.length,
    b = spec.width / 2;
  // The bow's taper and rise, as shares of the length, before the shift that centers the support.
  // A speedboat's long, fine bow.
  const taper = spec.style === 'jetski' ? 0.45 : spec.style === 'sloop' || spec.style === 'speedboat' ? 0.5 : 0.4;
  const rise = Math.min(spec.depth * 0.8, spec.draft * 1.8);
  const raw = (z: number) => {
    const t = (z + L / 2) / (taper * L);
    // The beam narrows to a point at the bow (sloops toward the stern a little too).
    const stern = spec.style === 'sloop' ? 1 - 0.18 * Math.max(0, (z - L * 0.2) / (L * 0.3)) : 1;
    return {
      halfBeam: b * Math.min(1, 0.08 + 0.92 * Math.sqrt(Math.max(0, Math.min(1, t)))) * stern,
      bottom: t < 1 ? rise * (1 - Math.max(0, t)) ** 2 : 0,
    };
  };
  // Center the support at rest under the origin: the immersed area's centroid along z.
  let sum = 0,
    moment = 0;
  for (let k = 0; k <= 60; k++) {
    const z = -L / 2 + (L * k) / 60;
    const { halfBeam, bottom } = raw(z);
    const w = halfBeam * Math.max(0, spec.draft - bottom);
    sum += w;
    moment += w * z;
  }
  const shift = sum > 0 ? moment / sum : 0;
  return {
    bow: -L / 2 - shift,
    stern: L / 2 - shift,
    halfBeam: (z: number) => raw(z + shift).halfBeam,
    bottom: (z: number) => raw(z + shift).bottom,
  };
}

/**
 * Where you stand aboard a boat, in its model frame (as `hullShape`): a flat floor `y` above the
 * hull's bottom from `z0` to `z1`, `half(z)` either side of the centerline (room for your
 * body included), and the spot beside the helm you stand up at when you leave it. Each
 * matches its model (src/world/models/boats.ts): the bowrider's cockpit floor, the
 * speedboat's cockpit between its windshield and engine hatch, the jet ski's rear deck, the
 * sailboat's cockpit well, and the cruiser's aft deck.
 */
export function boatDeck(spec: BoatSpec) {
  const shape = hullShape(spec);
  const body = 0.3;
  // The sheer as the models draw it, rising `rise` toward the bow.
  const sheer = (z: number, rise: number) => spec.depth + rise * (1 - (z - shape.bow) / (shape.stern - shape.bow)) ** 2;
  const [ex, , ez] = spec.eye;
  let y: number, z0: number, z1: number, wall: number;
  switch (spec.style) {
    case 'runabout':
      [y, z0, z1, wall] = [0.45, shape.bow + 1.0, shape.stern - 0.35, 0.09];
      break;
    case 'speedboat':
      [y, z0, z1, wall] = [0.5, ez - 0.6, ez + 1.5, 0.1];
      break;
    case 'jetski':
      // Up on the saddle: behind it there's only a hand's width of deck.
      [y, z0, z1, wall] = [spec.depth + 0.2, 0.1, shape.stern - 0.1, 0.05];
      break;
    case 'sloop':
      [y, z0, z1, wall] = [sheer(0.9, 0.18) + 0.05, 0.95, shape.stern - 0.4, 0.05];
      break;
    case 'yacht':
      [y, z0, z1, wall] = [spec.depth + 0.04, 3.45, shape.stern - 0.15, 0.1];
      break;
  }
  const half = (z: number) => Math.max(0.15, Math.min(shape.halfBeam(z) * 0.97 - wall - body, spec.style === 'sloop' ? 0.45 : Infinity));
  const sz = Math.max(z0, Math.min(z1, ez + 0.5));
  return { y, z0, z1, half, stand: { x: Math.sign(ex) * Math.min(Math.abs(ex), half(sz)), z: sz } };
}

type CarNumbers = Omit<CarSpec, 'kind' | 'style' | 'eye' | 'wheelWidth' | 'damping'> & {
  wheelWidth?: number;
  damping?: number;
  seat?: number;
  /** How far back the driver's eye is from the front axle, as a share of the wheelbase (0.42). */
  seatBack?: number;
};

/** Every wheeled vehicle turns its front wheels this much further than the numbers below (2026-12-04). */
const widerLock = 1.1;

// Wheeled vehicles keep their rated-speed power. The tank uses its full power throughout.
function landPower(style: CarStyle, watts: number) {
  const scale = style === 'offroad' || style === 'hatchback' ? 1.25 : 1.15;
  return { power: Math.round(watts * scale), basePower: style === 'tank' ? undefined : watts };
}

function car(style: CarStyle, n: CarNumbers): CarSpec {
  // Eye: left seat, about a fifth of the wheelbase behind the front axle's midpoint.
  const frontAxle = -n.wheelbase / 2 - n.cgBehind;
  const seatHeight = n.seat ?? n.clearance + 0.82;
  const { seatBack = 0.42, ...numbers } = n;
  return {
    kind: 'car',
    style,
    wheelWidth: n.wheelRadius * 0.7,
    damping: 0.35,
    ...numbers,
    ...landPower(style, n.power),
    steer: n.steer * widerLock,
    eye: [-n.width * 0.2, Math.min(seatHeight, n.height - 0.14), frontAxle + n.wheelbase * seatBack],
  };
}

/** The Webcar's seat: the top of its cushion, and how far behind the car's middle, m. */
export const webcarSeat = { top: 0.74, behind: 0.22 };

/** A car whose driver looks out of its turret's hatch: the eye there, at rest. */
function inHatch(spec: CarSpec): CarSpec {
  return { ...spec, eye: seatEye(spec, 0) };
}

/** An open car with one seat in the middle: the eye over the seat, its driver in view. */
function openCar(style: CarStyle, n: CarNumbers): CarSpec {
  const spec = car(style, n);
  return { ...spec, open: true, eye: [0, webcarSeat.top + 0.72, webcarSeat.behind - 0.05] };
}

type BikeNumbers = Omit<CarNumbers, 'track' | 'frontOverhang' | 'drive' | 'width' | 'cgBehind' | 'steer'> & {
  bike: 'bicycle' | 'motorcycle';
  width?: number;
  steer?: number;
  /**
   * The rider's eye: about 0.6 m behind and 0.3–0.4 m over the grips' ends, so with the view tipped
   * down by `bikeTilt` a little of the bars shows at the bottom (specs/58-seat-view.md#where-the-eye-sits).
   */
  eye: Vec3;
};

// Per visible wheel, including the rotating part of the drivetrain.
const bikeRotation = {
  bmx: { inertia: 0.08, bikeRearReserve: 1.5 },
  roadBike: { inertia: 0.075, bikeRearReserve: 2.8 },
  mountainBike: { inertia: 0.12, bikeRearReserve: 2.8 },
  scooter: { inertia: 0.2, bikeRearReserve: 1.5 },
  dirtBike: { inertia: 0.3, bikeRearReserve: 2.8 },
  sportBike: { inertia: 0.35, bikeRearReserve: 1.5, upshift: { speed: 13, pull: 0.68 } },
  cruiser: { inertia: 0.7, bikeRearReserve: 1 },
};

/** A bike samples both halves of the tire tread on a wider suspension support. */
function bike(style: BikeStyle, n: BikeNumbers): CarSpec {
  const spec = car(style, {
    physical: {
      brakes: 1.3, frontBrake: 0.6, rotation: bikeRotation[style],
      // Let the wheelie limit set low-speed pull. The next gear keeps
      // the sport bike's standing launch near 3.8 s.
      launch: style === 'sportBike' ? 1 : undefined,
    },
    width: n.bike === 'bicycle' ? 0.62 : 0.8,
    steer: 0.5,
    ...n,
    track: 0.5,
    frontOverhang: n.wheelRadius + 0.05,
    drive: 'rear',
    cgBehind: 0.05,
  });
  return { ...spec, eye: n.eye };
}

/** Rank vehicles in reach by the horizontal direction to the body. The
 * door marker itself can be underfoot. Behind the walker, use distance.
 * Round the cosine so small pose differences don't break a tie. */
export function entryFacing(x: number, z: number, yaw: number | undefined, body: { x: number; z: number }) {
  if (yaw === undefined) return 0;
  const dx = body.x - x, dz = body.z - z;
  const distance = Math.hypot(dx, dz);
  if (!distance) return 0;
  const forward = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
  return Math.max(0, Math.round(1000 * forward / distance));
}

/** How far out from the centerline you stand to get in: beside a car's body, a cockpit, or just past a float. */
export function doorReach(spec: VehicleSpec) {
  if (spec.kind !== 'plane') return spec.width / 2;
  return spec.floats ? spec.floats.x + spec.floats.width / 2 + 0.35 : 0.9;
}

/** Crank speed in radians per second. The freewheel lets a moving bike coast. */
export function pedalRate(spec: VehicleSpec, speed: number, throttle: number) {
  return spec.kind === 'car' && spec.bike === 'bicycle' && throttle > 0 ? (Math.max(0, speed) / spec.wheelRadius) * 0.4 : 0;
}

/** How a rider sits on each bike. */
export function postureOf(style: CarStyle | BoatStyle | 'gyro'): Posture {
  if (boatStyles.includes(style as BoatStyle)) return boatPosture(style as BoatStyle);
  // Seated upright at the wheel, as at a boat's helm, or in a gyrocopter's open seat.
  if (style === 'webcar' || style === 'gyro') return 'cruiser';
  return style === 'scooter' ? 'scooter' : style === 'dirtBike' || style === 'snowmobile' ? 'dirt' : style === 'sportBike' ? 'sport' : style === 'cruiser' ? 'cruiser' : 'bicycle';
}

/**
 * Whether you look out through glass from its seat, for the rain on it (specs/35-graphics.md#rain-on-the-windshield):
 * not from a bike, a boat's helm, an open car or cockpit, or a tank's hatch (specs/58-seat-view.md).
 */
export function looksThroughGlass(spec: VehicleSpec) {
  return !ridesInView(spec) && !(spec.kind === 'car' && (spec.formula || spec.turret?.hatch));
}

/** How far a bike's first-person view tips down from level at rest, radians: enough to see the grips (specs/58-seat-view.md#where-the-eye-sits). */
export const bikeTilt = (10 * Math.PI) / 180;

/** The first-person view's tilt from level at rest in this vehicle, radians (negative down). */
export function seatTilt(spec: VehicleSpec) {
  return spec.kind === 'car' && spec.bike ? -bikeTilt : 0;
}

/**
 * Whether the driver is drawn riding it, seen from outside: astride a bike, at a boat's helm,
 * in an open car's seat, under a hang glider, or in a gyrocopter's open seat. Inside a closed car or an airplane, they're out of sight.
 */
export function ridesInView(spec: VehicleSpec) {
  return spec.kind === 'boat' || (spec.kind === 'car' && (Boolean(spec.bike) || Boolean(spec.open))) || (spec.kind === 'plane' && (Boolean(spec.feet) || Boolean(spec.gyro)));
}

/** What the prompt calls getting on and off it (specs/17-bikes.md#riding): you ride a two-wheeler and get off it, and enter and exit anything else. */
export function boardVerbs(spec: VehicleSpec): { on: 'Ride' | 'Enter'; off: 'Get off' | 'Exit' } {
  return spec.kind === 'car' && spec.bike ? { on: 'Ride', off: 'Get off' } : { on: 'Enter', off: 'Exit' };
}

/** Balance lean for a speed (m/s) and turning rate (rad/s, positive left), clamped to 45°. */
export function leanAngle(speed: number, yawRate: number) {
  const a = Math.atan((speed * yawRate) / 9.81);
  // Up to 52°: the sport bike at its 1.04 g leans about 46°.
  const most = (52 * Math.PI) / 180;
  return Math.max(-most, Math.min(most, a));
}

function plane(n: Omit<PlaneSpec, 'kind'>): PlaneSpec {
  return { kind: 'plane', ...n };
}

function boat(n: Omit<BoatSpec, 'kind'>): BoatSpec {
  return { kind: 'boat', ...n };
}

/** How each boat's skipper sits: astride a jet ski, or seated at the helm. */
export const boatPosture = (style: BoatStyle): Posture => (style === 'jetski' ? 'dirt' : 'cruiser');

/** A floatplane: its contact points are pads under the floats' keels, fore and aft on each side. */
function floatplane(n: Omit<PlaneSpec, 'kind' | 'gear' | 'pads' | 'wheelRadius'> & { floats: NonNullable<PlaneSpec['floats']> }): PlaneSpec {
  const f = n.floats;
  const gear: Vec3[] = [];
  for (const z of [f.front + 0.7, f.back - 0.5]) for (const side of [-1, 1]) gear.push([side * f.x, 0, z]);
  return plane({ ...n, gear, pads: true, wheelRadius: 0.08 });
}

/** The C-130 Hercules airframe, with its ramp and hold ([cargo plane](../../specs/27-cargo-plane.md)): flown only as Spooky, the AC-130, below. */
const hercules = plane({
  style: 'cargo',
  handling: { adverseYaw: 0.3, dihedral: 0.6, overbank: 1.0, spiral: 0.8 },
  name: 'C-130 Hercules',
  paint: 0x8a939a,
  trim: 0x5b646b,
  length: 29.8,
  wingspan: 40.4,
  height: 11.6,
  mass: 40000,
  wingArea: 162,
  thrust: 135000,
  thrustFade: 220,
  liftSlope: 5.2,
  liftZero: 0.35,
  maxLift: 1.8,
  dragZero: 0.03,
  induced: 0.045,
  // Fowler flaps at 50% and 100%, hydraulic (specs/05-flight.md#flaps).
  flaps: { notches: [{ name: 'up', share: 0 }, { name: '50%', share: 0.5, limit: 170 }, { name: '100%', share: 1, limit: 150 }], time: 12, lift: 0.79, drag: 0.035 },
  // Four big turboprops at flight idle (specs/05-flight.md#propellers-at-idle).
  idleDrag: 0.085,
  wingHeight: 5.6,
  gear: [
    [0, 0, -9.8],
    [-2.3, 0, 1.4],
    [2.3, 0, 1.4],
  ],
  wheelRadius: 0.6,
  retract: 8,
  cgHeight: 2.6,
  propellers: [
    [-10.8, 5.1, -5.9],
    [-5.4, 5.1, -6.3],
    [5.4, 5.1, -6.3],
    [10.8, 5.1, -5.9],
  ],
  fuselageRadius: 2.1,
  rollRate: 0.7,
  hold: { floor: 1.05, front: -6.5, back: 6.4, width: 3.1 },
  ramp: { length: 4.2 },
  eye: [-0.6, 4.1, -12.2],
  // Far enough back to see all 40 m of wing, and high enough to look over the 11.6 m tail fin.
  chase: { range: 40, rise: 0.36 },
  seats: 12,
  nav: {
    tip: [20.2, 5.75, -1.0],
    tail: [0, 5.22, 15.0],
    beacons: [
      [0, 11.66, 13.6],
      [0, 0.66, -3],
    ],
    strobeBehind: 0.4,
  },
});

// The race has its own grid actors and network poses. Free driving uses the regular vehicle rig.
export const formulaRaceId = 'formula-88';

export const formulaPaints = [
  { name: 'White and vermilion', number: 12, body: 0xfffdf5, trim: 0xff3015, ink: 0xd81d10 },
  { name: 'Golden yellow', number: 2, body: 0xffbd04, trim: 0x122c7d, ink: 0x122c7d },
  { name: 'Four colors', number: 20, body: 0x009650, trim: 0xffd72b, ink: 0xffffff },
  { name: 'Scarlet', number: 28, body: 0xd91516, trim: 0xffab34, ink: 0xffffff },
  { name: 'Blue and white', number: 5, body: 0xfffdf7, trim: 0x1151cf, ink: 0xea2023 },
  { name: 'Black and gold', number: 11, body: 0x19191e, trim: 0xf6c451, ink: 0xf6c451 },
];

const formula: CarSpec = {
  kind: 'car',
  style: 'sport',
  paint: formulaPaints[0].body,
  drive: 'rear',
  steer: 0.52 * widerLock,
  formula: true,
  name: 'Formula 88',
  length: 4.54,
  width: 2.1,
  height: 1.02,
  wheelbase: 2.88,
  track: 1.66,
  wheelRadius: 0.33,
  wheelWidth: 0.31,
  frontOverhang: 0.91,
  clearance: 0.085,
  mass: 575,
  ...landPower('sport', 445000),
  tread: 'slick',
  physical: {
    brakes: 1.3, frontBrake: 0.48, launch: 0.84, warmLaunch: 1.12,
    cornerAssist: { strength: 0.15 },
    rotation: { inertia: 1.28, reaction: 0.65, rearDiff: 'sport' },
  },
  cgHeight: 0.31,
  cgBehind: 0.18,
  springHz: 4.8,
  damping: 0.68,
  travel: 0.075,
  grip: 1.84,
  cornering: 1.36,
  // Rolling resistance takes about 2 mph off the aerodynamic limit.
  topSpeed: 217 * mph,
  seats: 1,
  eye: [0, 0.84, -0.55],
};

/**
 * Every vehicle by model id, with no prototype: a model named in another player's update is
 * looked up here, and on a plain object "constructor" or "toString" would find a function.
 */
const withoutPrototype = <T extends object>(o: T): T => Object.assign(Object.create(null) as T, o);

export const specs = withoutPrototype({
  maluch: car('maluch', {
    name: 'Maluch 126p',
    paint: 0x80c84d,
    length: 3.05,
    width: 1.38,
    height: 1.33,
    wheelbase: 1.84,
    track: 1.16,
    wheelRadius: 0.27,
    frontOverhang: 0.5,
    clearance: 0.16,
    mass: 620,
    power: 18000,
    tread: 'street',
    physical: {
      brakes: 0.79, frontBrake: 0.61, launch: 0.34, sustainedGrip: 0.99,
      rotation: { inertia: 0.5, rearDiff: 'open', reaction: 0.6, progressiveReaction: true },
    },
    drive: 'rear',
    cgHeight: 0.5,
    cgBehind: 0.22,
    springHz: 1.5,
    travel: 0.14,
    grip: 1.235,
    cornering: 0.75,
    topSpeed: 33,
    steer: 0.6,
    seat: 1.05,
    // The Fiat's front seats sit well back, the rear bench just ahead of the engine.
    seatBack: 0.55,
    seats: 4,
  }),
  compact: car('compact', {
    name: 'Compact',
    // The 1996 Dodge Neon sedan's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0xe8c547,
    length: 4.364,
    width: 1.707,
    height: 1.389,
    wheelbase: 2.642,
    track: 1.46,
    wheelRadius: 0.298,
    frontOverhang: 0.89,
    clearance: 0.15,
    mass: 1000,
    power: 60000,
    tread: 'street',
    physical: {
      brakes: 0.86, frontBrake: 0.68, launch: 0.34, sustainedGrip: 1.03,
      rotation: { inertia: 0.8, frontDiff: 'open', looseRearReserve: true },
    },
    drive: 'front',
    cgHeight: 0.55,
    cgBehind: -0.2,
    springHz: 1.6,
    travel: 0.14,
    // Control rebound after a loaded outside wheel comes off a bump.
    damping: 0.4,
    offroadGrip: 1.025,
    grip: 1.31,
    cornering: 0.91,
    topSpeed: 56,
    steer: 0.6,
    seats: 4,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.11,
    seatBack: 0.48,
  }),
  coupe: car('coupe', {
    name: 'Coupe',
    paint: 0xd2483a,
    // The 1999 Honda Civic Si coupe's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 4.448,
    width: 1.704,
    height: 1.374,
    wheelbase: 2.62,
    track: 1.47,
    wheelRadius: 0.298,
    frontOverhang: 1.0,
    clearance: 0.13,
    mass: 1350,
    power: 165000,
    tread: 'touring',
    // A small reserve for steep dirt descents on the coupe's touring tires.
    offroadGrip: 1.025,
    physical: {
      cornerAssist: { recovery: true },
      brakes: 0.96, frontBrake: 0.59, launch: 0.56, sustainedGrip: 1.12,
      rotation: {
        inertia: 1, reaction: 0.4, rearDiff: 'sport', slide: 'power',
        // Touring tires build their peak grip at a larger angle than the sports car's.
        escOnset: { normal: 9 * Math.PI / 180, slide: 14 * Math.PI / 180 },
      },
    },
    drive: 'rear',
    cgHeight: 0.48,
    cgBehind: 0,
    springHz: 1.9,
    travel: 0.12,
    grip: 1.365,
    cornering: 0.98,
    topSpeed: 66,
    steer: 0.55,
    seats: 4,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.07,
    seatBack: 0.51,
  }),
  hatchback: car('hatchback', {
    name: 'Hatchback',
    // The VW Golf GTI 16V's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x3f7fc4,
    length: 4.04,
    width: 1.68,
    height: 1.405,
    wheelbase: 2.475,
    track: 1.427,
    wheelRadius: 0.289,
    frontOverhang: 0.8,
    clearance: 0.15,
    mass: 1200,
    power: 85000,
    tread: 'street',
    physical: {
      brakes: 0.94, frontBrake: 0.74, launch: 0.52, turnIn: 1.3, sustainedGrip: 1.2,
      rotation: { inertia: 1.25, frontDiff: 'open', slide: 'loose' },
    },
    drive: 'front',
    cgHeight: 0.55,
    cgBehind: -0.25,
    springHz: 1.7,
    travel: 0.14,
    grip: 1.3,
    cornering: 1.0,
    topSpeed: 59,
    steer: 0.58,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.17,
    seatBack: 0.55,
  }),
  minivan: car('minivan', {
    name: 'Minivan',
    // The 2016 Toyota Sienna's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0xc9ccd0,
    length: 5.085,
    width: 1.984,
    height: 1.75,
    wheelbase: 3.03,
    track: 1.73,
    wheelRadius: 0.357,
    wheelWidth: 0.235,
    frontOverhang: 0.96,
    clearance: 0.16,
    mass: 1950,
    power: 140000,
    tread: 'street',
    physical: {
      governed: 0.3, brakes: 0.85, frontBrake: 0.7, launch: 0.51, sustainedGrip: 1.06,
      rotation: { inertia: 1.45, frontDiff: 'open', looseRearReserve: true },
    },
    drive: 'front',
    cgHeight: 0.7,
    cgBehind: -0.2,
    springHz: 1.4,
    travel: 0.16,
    damping: 0.4,
    grip: 1.235,
    cornering: 0.83,
    topSpeed: 52.6,
    steer: 0.55,
    seats: 7,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.39,
    seatBack: 0.41,
  }),
  offroad: car('offroad', {
    name: 'Off-roader',
    // The Land Rover One Ten station wagon's, spare wheel included (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x5d7a4a,
    length: 4.599,
    width: 1.79,
    height: 2.035,
    wheelbase: 2.794,
    track: 1.55,
    wheelRadius: 0.4,
    frontOverhang: 0.66,
    clearance: 0.215,
    mass: 1800,
    power: 130000,
    tread: 'trail',
    physical: {
      brakes: 0.835, frontBrake: 0.7, launch: 0.515, climb: 0.74, sustainedGrip: 1.13, frontBias: -0.07,
      cornerAssist: { strength: 0.15 },
      rotation: { inertia: 1.15, frontDiff: 'mild', rearDiff: 'trail' },
    },
    drive: 'all',
    cgHeight: 0.775,
    cgBehind: 0,
    // Firm enough not to wallow on its tall body (about 6° in a brisk lane change, the SUV's 4°),
    // soft enough to keep its wheels down on a rutted fire road.
    springHz: 1.1,
    travel: 0.32,
    damping: 0.48,
    grip: 1.3,
    cornering: 0.8,
    topSpeed: 45,
    steer: 0.6,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.65,
    seatBack: 0.48,
  }),
  pickup: car('pickup', {
    name: 'Trail pickup',
    // The lifted 1985 Toyota Xtracab's, on 32-inch tires, bull bar and light bar included
    // (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x202126,
    length: 4.807,
    width: 1.69,
    height: 2.07,
    wheelbase: 2.85,
    track: 1.5,
    wheelRadius: 0.41,
    frontOverhang: 0.843,
    clearance: 0.29,
    mass: 2100,
    power: 250000,
    tread: 'trail',
    physical: {
      brakes: 0.885, frontBrake: 0.69, launch: 0.523, climb: 0.66, sustainedGrip: 1.18, frontBias: -0.07,
      cornerAssist: { strength: 0.15 },
      rotation: { inertia: 2.7, frontDiff: 'mild', rearDiff: 'trail' },
    },
    drive: 'all',
    cgHeight: 0.775,
    cgBehind: -0.3,
    // Soft on its lifted springs, firm enough not to wallow.
    springHz: 1.1,
    travel: 0.34,
    damping: 0.45,
    grip: 1.365,
    cornering: 0.83,
    topSpeed: 52,
    steer: 0.58,
    seats: 3,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.55,
    seatBack: 0.42,
  }),
  sedan: car('sedan', {
    name: 'Sedan',
    // The 2012 BMW 3 Series (F30) sedan's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x2f4b6c,
    length: 4.624,
    width: 1.811,
    height: 1.429,
    wheelbase: 2.81,
    track: 1.56,
    wheelRadius: 0.327,
    frontOverhang: 0.75,
    clearance: 0.14,
    mass: 1500,
    power: 125000,
    tread: 'street',
    // A wider first-to-second ratio lets the front tires break traction on
    // loose climbs while keeping the standing start and road speed in range.
    offroadGrip: 1.15,
    physical: {
      brakes: 0.95, frontBrake: 0.68, launch: 0.55, sustainedGrip: 1.1,
      rotation: { inertia: 0.85, frontDiff: 'open', looseRearReserve: true, upshift: { speed: 10, pull: 0.39 } },
    },
    drive: 'front',
    cgHeight: 0.55,
    cgBehind: -0.25,
    springHz: 1.5,
    travel: 0.14,
    grip: 1.3,
    cornering: 0.94,
    topSpeed: 61.3,
    steer: 0.55,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.17,
    seatBack: 0.51,
  }),
  police: car('police', {
    name: 'Police cruiser',
    paint: 0x1d1f22,
    // The 2008 Ford Crown Victoria Police Interceptor's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 5.385,
    width: 1.986,
    // The roof (1.443 m) plus the light bar.
    height: 1.593,
    wheelbase: 2.913,
    track: 1.63,
    wheelRadius: 0.345,
    frontOverhang: 1.13,
    clearance: 0.14,
    mass: 1500,
    power: 150000,
    tread: 'street',
    physical: {
      cornerAssist: { recovery: true },
      brakes: 0.92, frontBrake: 0.68, launch: 0.44, sustainedGrip: 1.07,
      rotation: { inertia: 1.15, reaction: 0.39, rearDiff: 'mild' },
    },
    drive: 'rear',
    cgHeight: 0.55,
    cgBehind: -0.25,
    springHz: 1.5,
    travel: 0.14,
    grip: 1.31,
    cornering: 0.96,
    topSpeed: 60,
    steer: 0.55,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.18,
    seatBack: 0.55,
  }),
  sport: car('sport', {
    name: 'Sports car',
    // The Porsche 718 Cayman GT4's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x1aa0a0,
    length: 4.456,
    width: 1.801,
    height: 1.269,
    wheelbase: 2.484,
    track: 1.537,
    wheelRadius: 0.34,
    wheelWidth: 0.255,
    frontOverhang: 1.12,
    clearance: 0.11,
    mass: 1300,
    power: 290000,
    tread: 'performance',
    // About 4 s to 60 mph, as the real GT4 does.
    physical: {
      cornerAssist: { start: 8 },
      launch: 0.78, brakes: 1.065, frontBrake: 0.56, sustainedGrip: 1.17,
      rotation: {
        inertia: 1.2, rearDiff: 'sport', slide: 'power', reaction: 0.65,
        escOnset: { power: 5 * Math.PI / 180, slide: 9.5 * Math.PI / 180, lateralSpeed: 1.92 },
        upshift: { speed: 20.6, pull: 0.52, cornerPull: 0.7, fastCornerPull: 0.21 },
      },
    },
    drive: 'rear',
    cgHeight: 0.45,
    cgBehind: 0.1,
    springHz: 2.1,
    travel: 0.1,
    grip: 1.495,
    cornering: 1.06,
    topSpeed: 87.6,
    steer: 0.52,
    seats: 2,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.0,
    seatBack: 0.55,
  }),
  suv: car('suv', {
    name: 'SUV',
    // The 2017 Ford Explorer's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x8b2f3a,
    length: 5.037,
    width: 2.004,
    height: 1.778,
    wheelbase: 2.865,
    track: 1.702,
    wheelRadius: 0.3755,
    frontOverhang: 1.06,
    clearance: 0.198,
    mass: 2100,
    power: 190000,
    tread: 'crossover',
    offroadGrip: 1.075,
    physical: {
      brakes: 0.88, frontBrake: 0.71, launch: 0.43, sustainedGrip: 1.12, frontBias: -0.025,
      rotation: { inertia: 1.7, frontDiff: 'open', looseRearReserve: true, rearDiff: 'open' },
    },
    drive: 'all',
    cgHeight: 0.745,
    cgBehind: -0.1,
    // Softer on the real wheelbase, which pitches into ruts on stiffer springs.
    springHz: 1.2,
    travel: 0.2,
    damping: 0.45,
    grip: 1.3,
    cornering: 0.85,
    topSpeed: 55,
    steer: 0.55,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.45,
    seatBack: 0.46,
  }),
  wagon: car('wagon', {
    name: 'Wagon',
    // The Mercedes-Benz S123's (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0xb9a27a,
    length: 4.725,
    width: 1.786,
    height: 1.47,
    wheelbase: 2.795,
    track: 1.47,
    wheelRadius: 0.315,
    wheelWidth: 0.195,
    frontOverhang: 0.78,
    clearance: 0.15,
    mass: 1550,
    power: 115000,
    tread: 'street',
    physical: {
      brakes: 0.87, frontBrake: 0.66, launch: 0.365, sustainedGrip: 1.06,
      rotation: { inertia: 1.15, frontDiff: 'open', looseRearReserve: true },
    },
    drive: 'front',
    cgHeight: 0.56,
    cgBehind: -0.15,
    springHz: 1.5,
    travel: 0.14,
    grip: 1.3,
    cornering: 0.92,
    topSpeed: 54,
    steer: 0.55,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.17,
    seatBack: 0.54,
  }),
  // The RS Wagon, a fast estate: a 441 kW twin-turbo V8, quattro all-wheel drive, wide tires and a low
  // stance, so it corners almost like the sports car while seating five.
  rs6: car('rs6', {
    name: 'RS Wagon',
    // The Audi RS 6 Avant (C8)'s (specs/50-vehicle-silhouettes.md#closer-fit).
    paint: 0x8b9195,
    length: 4.995,
    width: 1.951,
    height: 1.46,
    wheelbase: 2.929,
    track: 1.66,
    wheelRadius: 0.363,
    wheelWidth: 0.28,
    frontOverhang: 0.99,
    clearance: 0.12,
    mass: 2075,
    power: 441000,
    tread: 'touring',
    physical: {
      // This AWD tune sends more power rearward as the pedal goes down.
      cornerAssist: { transient: 4 },
      governed: 0.25, brakes: 0.99, frontBrake: 0.62, launch: 0.83, frontBias: -0.075, sustainedGrip: 1.19,
      rotation: {
        inertia: 1.55, reaction: 0.45, frontDiff: 'open', rearDiff: 'mild', slide: 'loose',
        upshift: { speed: 18.5, pull: 0.70 },
      },
    },
    drive: 'all',
    cgHeight: 0.52,
    cgBehind: -0.15,
    springHz: 1.9,
    travel: 0.12,
    damping: 0.4,
    grip: 1.52,
    cornering: 1.04,
    topSpeed: 86,
    steer: 0.55,
    seats: 5,
    // The driver's eye where the real car's sits (specs/07-low-poly-look.md#cars).
    seat: 1.17,
    seatBack: 0.45,
  }),
  // The RS Tron (specs/51-rs-tron.md), after the Audi RS Q e-tron rally-raid car: long-travel
  // suspension on 39-inch tires, a motor at every wheel and a wide stance, so it is the most
  // capable car off the road and second only to the GRP-B off the line.
  rstron: car('rstron', {
    name: 'RS Tron',
    paint: 0x6e7277,
    length: 4.5,
    width: 2.3,
    // To the top of its roof scoop.
    height: 1.95,
    wheelbase: 3.1,
    track: 1.94,
    // 39-inch tires, as big as its sheet draws them.
    wheelRadius: 0.5,
    wheelWidth: 0.36,
    frontOverhang: 0.78,
    clearance: 0.33,
    mass: 2100,
    power: 480000,
    tread: 'knobby',
    physical: {
      brakes: 0.99, frontBrake: 0.57, launch: 0.87, sustainedGrip: 1.22, frontBias: 0.04,
      cornerAssist: { strength: 0.62 },
      rotation: { inertia: 2.7, frontDiff: 'open', rearDiff: 'sport' },
    },
    drive: 'all',
    // Low for its height: the battery sits in the floor.
    cgHeight: 0.62,
    cgBehind: 0.05,
    // Soft and long, with firm shocks: planted over whoops at speed without wallowing.
    springHz: 0.8,
    travel: 0.4,
    damping: 0.55,
    grip: 1.55,
    cornering: 1.05,
    topSpeed: 62,
    steer: 0.6,
    offroadGrip: 1.4,
    seats: 2,
    seat: 1.47,
    seatBack: 0.4,
  }),
  // The two rally cars at every stage's start (specs/86-rally-cars.md). The GRP-B is after the Audi
  // Sport quattro S1 E2 of 1985: hugely powerful, light and very short, on firm gravel suspension.
  grpb: car('grpb', {
    name: 'GRP-B',
    paint: 0xf3f1ea,
    length: 4.24,
    width: 1.86,
    // The real car's 1.344 m, standing a little higher on gravel suspension.
    height: 1.36,
    wheelbase: 2.224,
    track: 1.5,
    wheelRadius: 0.325,
    wheelWidth: 0.24,
    frontOverhang: 1.07,
    clearance: 0.19,
    mass: 1090,
    power: 400000,
    tread: 'knobby',
    physical: {
      brakes: 1.02, frontBrake: 0.6, launch: 1, sustainedGrip: 1.24, frontBias: -0.08,
      rotation: { inertia: 1.2, frontDiff: 'open', rearDiff: 'sport', slide: 'loose' },
    },
    drive: 'all',
    cgHeight: 0.43,
    // A little nose-heavy: its engine hangs out ahead of the front axle.
    cgBehind: -0.05,
    springHz: 1.8,
    travel: 0.22,
    damping: 0.55,
    grip: 1.55,
    cornering: 1.08,
    topSpeed: 70,
    steer: 0.62,
    offroadGrip: 1.25,
    seats: 2,
    seat: 1.04,
    seatBack: 0.6,
  }),
  // The WR-C is after the mid-1990s Subaru Impreza world rally car: the same idea, toned down a step.
  wrc: car('wrc', {
    name: 'WR-C',
    paint: 0x23347f,
    length: 4.34,
    width: 1.77,
    height: 1.42,
    wheelbase: 2.52,
    track: 1.5,
    wheelRadius: 0.32,
    wheelWidth: 0.225,
    frontOverhang: 0.87,
    clearance: 0.18,
    mass: 1230,
    power: 260000,
    tread: 'knobby',
    physical: {
      brakes: 1, frontBrake: 0.61, launch: 0.9, sustainedGrip: 1.22, frontBias: -0.07,
      rotation: { inertia: 1.2, frontDiff: 'open', rearDiff: 'sport', slide: 'loose' },
    },
    drive: 'all',
    cgHeight: 0.45,
    cgBehind: -0.08,
    springHz: 1.8,
    travel: 0.2,
    damping: 0.5,
    grip: 1.5,
    cornering: 1.04,
    topSpeed: 65,
    steer: 0.6,
    offroadGrip: 1.2,
    seats: 2,
    seat: 1.11,
    seatBack: 0.52,
  }),
  // Brooding Benevolent Billionaire's car (specs/37-superheroes.md): long, low and armored, with a big V8 to the rear
  // wheels and grip like a race car. It only comes when Brooding Benevolent Billionaire calls it.
  nightcar: {
    ...car('nightcar', {
      name: 'Nightcar',
      paint: 0x1b1d22,
      length: 5.6,
      width: 2.25,
      // To the tops of its tail fins.
      height: 1.45,
      wheelbase: 3.1,
      track: 1.9,
      wheelRadius: 0.36,
      frontOverhang: 1.25,
      clearance: 0.14,
      mass: 1900,
      power: 520000,
      tread: 'performance',
      physical: {
        cornerAssist: { recovery: true },
        brakes: 1.12, frontBrake: 0.53, launch: 0.75, sustainedGrip: 1.38,
        rotation: { inertia: 1.5, reaction: 0.5, rearDiff: 'sport', slide: 'power' },
      },
      drive: 'rear',
      cgHeight: 0.45,
      cgBehind: 0.15,
      springHz: 2.0,
      travel: 0.14,
      damping: 0.4,
      grip: 1.665,
      offroadGrip: 1.04,
      cornering: 1.15,
      topSpeed: 90,
      steer: 0.5,
      seats: 2,
    }),
    // Inboard of the canopy's narrow pillars, under its glass and clear of the waist (specs/58-seat-view.md).
    eye: [-0.32, 0.93, -0.15],
  },
  // Webshot's car (specs/37-superheroes.md#the-webcar), after a chunky toy: short, wide
  // and open, on fat wheels, with one seat in the middle. Zippy rather than fast, with all four
  // wheels driven so it never spins out. It only comes when Webshot calls it.
  webcar: openCar('webcar', {
    name: 'Webcar',
    paint: 0xd42b2b,
    length: 3.8,
    width: 2.0,
    // To the top of its rear wing.
    height: 1.6,
    wheelbase: 2.3,
    track: 1.62,
    wheelRadius: 0.39,
    wheelWidth: 0.34,
    frontOverhang: 0.75,
    clearance: 0.18,
    mass: 1150,
    power: 260000,
    tread: 'touring',
    physical: {
      brakes: 1.04, frontBrake: 0.58, launch: 0.82, sustainedGrip: 1.23,
      rotation: { inertia: 1.35, frontDiff: 'open', looseRearReserve: true, rearDiff: 'sport' },
    },
    drive: 'all',
    cgHeight: 0.5,
    cgBehind: 0.05,
    springHz: 1.8,
    travel: 0.16,
    damping: 0.4,
    grip: 1.5,
    cornering: 1.05,
    topSpeed: 60,
    steer: 0.55,
    seat: webcarSeat.top,
    seats: 1,
  }),
  bmx: bike('bmx', {
    eye: [0, 1.42, 0.26],
    bike: 'bicycle',
    name: 'BMX',
    paint: 0x2fa3d6,
    // A 20" freestyle BMX's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 1.55,
    height: 1.55,
    wheelbase: 0.98,
    wheelRadius: 0.27,
    clearance: 0.28,
    mass: 82,
    power: 1100,
    tread: 'trail',
    cgHeight: 0.95,
    springHz: 3,
    travel: 0.03,
    damping: 0.6,
    grip: 0.95,
    cornering: 0.7,
    topSpeed: 9,
    steer: 0.6,
    seats: 1,
  }),
  roadBike: bike('roadBike', {
    eye: [0, 1.35, 0.05],
    bike: 'bicycle',
    name: 'Road bike',
    paint: 0xd8402f,
    // A 700c road bike's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 1.67,
    height: 1.7,
    wheelbase: 1.0,
    wheelRadius: 0.34,
    wheelWidth: 0.05,
    clearance: 0.3,
    mass: 82,
    power: 1300,
    tread: 'roadBike',
    cgHeight: 1.05,
    springHz: 3,
    travel: 0.02,
    damping: 0.6,
    grip: 0.95,
    cornering: 0.75,
    topSpeed: 13,
    offroadGrip: 0.85,
    seats: 1,
  }),
  mountainBike: bike('mountainBike', {
    eye: [0, 1.44, 0.27],
    bike: 'bicycle',
    name: 'Mountain bike',
    paint: 0xe0a42c,
    length: 1.82,
    height: 1.68,
    wheelbase: 1.12,
    wheelRadius: 0.36,
    wheelWidth: 0.11,
    clearance: 0.33,
    mass: 88,
    power: 1200,
    tread: 'knobby',
    cgHeight: 1.02,
    springHz: 2.2,
    // Enough to soak up the 5 m terrain's facets on a trail (specs/52-autumn.md#r3--the-downhill-feel).
    travel: 0.16,
    damping: 0.5,
    grip: 1,
    cornering: 0.7,
    trailCornering: 0.95,
    topSpeed: 11,
    offroadGrip: 1.45,
    seats: 1,
  }),
  scooter: bike('scooter', {
    eye: [0, 1.45, 0.39],
    bike: 'motorcycle',
    name: 'Scooter',
    paint: 0x9fd8c8,
    // A 125 cc step-through scooter's on 12" wheels (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 1.85,
    height: 1.6,
    wheelbase: 1.33,
    wheelRadius: 0.22,
    clearance: 0.2,
    mass: 190,
    power: 8500,
    tread: 'roadBike',
    cgHeight: 0.85,
    springHz: 2,
    travel: 0.08,
    damping: 0.45,
    grip: 0.96,
    cornering: 0.7,
    // Reaches 60 mph on the flat.
    topSpeed: 28,
    seats: 2,
  }),
  dirtBike: bike('dirtBike', {
    eye: [0, 1.69, 0.35],
    bike: 'motorcycle',
    name: 'Dirt bike',
    paint: 0xf07b1e,
    // A 350 cc motocross bike's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 2.18,
    height: 1.85,
    wheelbase: 1.48,
    wheelRadius: 0.35,
    wheelWidth: 0.13,
    clearance: 0.36,
    mass: 185,
    power: 34000,
    tread: 'knobby',
    // Engine low in the frame, rider forward. The combined center of gravity
    // sets how hard it can pull away before the front wheel lifts.
    cgHeight: 0.76,
    springHz: 1.7,
    travel: 0.25,
    damping: 0.45,
    grip: 1.14,
    cornering: 0.75,
    topSpeed: 36,
    offroadGrip: 1.4,
    seats: 1,
  }),
  sportBike: bike('sportBike', {
    eye: [0, 1.3, 0.28],
    bike: 'motorcycle',
    name: 'Sport bike',
    paint: 0x2a2f8f,
    // A 650 cc sport bike's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 2.1,
    height: 1.5,
    wheelbase: 1.45,
    wheelRadius: 0.31,
    wheelWidth: 0.15,
    clearance: 0.18,
    mass: 270,
    power: 80000,
    tread: 'roadBike',
    // With its rider tucked over the tank: low enough to pull about 1 g before the front lifts
    // and brake about 1.05 g before the rear does.
    cgHeight: 0.55,
    springHz: 2,
    travel: 0.1,
    damping: 0.45,
    // Sticky sport tires: corners at 1.04 g, leaned over about 46°. (Much grippier and it
    // rocks on its narrow track when parked across a slope.)
    grip: 1.35,
    cornering: 1.04,
    topSpeed: 65,
    // Enough lock to hold its rating in a slow, tight turn.
    steer: 0.45,
    offroadGrip: 0.85,
    seats: 2,
  }),
  cruiser: bike('cruiser', {
    // Sitting low behind its high bars: 0.32 m over the grips and 0.55 m behind, the pillion's eye under its 1.45 m height.
    eye: [0, 1.4, 0.3],
    bike: 'motorcycle',
    name: 'Cruiser',
    paint: 0x1d1d20,
    // A 900 cc V-twin cruiser's (specs/50-vehicle-silhouettes.md#closer-fit).
    length: 2.4,
    height: 1.45,
    wheelbase: 1.645,
    wheelRadius: 0.325,
    wheelWidth: 0.14,
    clearance: 0.15,
    mass: 380,
    power: 52000,
    tread: 'roadBike',
    cgHeight: 0.72,
    springHz: 1.6,
    travel: 0.1,
    damping: 0.45,
    grip: 1.05,
    cornering: 0.7,
    topSpeed: 50,
    steer: 0.42,
    seats: 2,
  }),
  // Winter's snowmobile (specs/48-seasons.md#snowmobiles): two seats astride, a track behind and
  // steering skis in front. It floats on powder and grips like snow tires on snow and ice, but
  // scrapes along bare ground. Only out in winter.
  snowmobile: {
    ...car('snowmobile', {
      name: 'Snowmobile',
      paint: 0xd8322a,
      length: 3.2,
      width: 1.15,
      // To the top of its safety flag's whip.
      height: 1.75,
      wheelbase: 2.0,
      track: 1.0,
      wheelRadius: 0.2,
      wheelWidth: 0.3,
      frontOverhang: 0.45,
      clearance: 0.3,
      mass: 280,
      power: 67000,
      // The track drives the whole length of it, and its studs bite far better than tires.
      drive: 'all',
      cgHeight: 0.45,
      cgBehind: 0.15,
      springHz: 1.7,
      travel: 0.2,
      damping: 0.45,
      grip: 1.6,
      cornering: 0.75,
      topSpeed: 30,
      steer: 0.45,
      seat: 0.82,
      seats: 2,
    }),
    open: true,
    eye: [0, 1.58, 0.2],
  },
  humvee: car('humvee', {
    name: 'Humvee',
    paint: 0x5d6a3a,
    length: 4.84,
    width: 2.3,
    height: 1.9,
    wheelbase: 3.3,
    track: 1.86,
    wheelRadius: 0.47,
    frontOverhang: 0.78,
    clearance: 0.41,
    mass: 2600,
    power: 140000,
    tread: 'knobby',
    // Leave a little more rear grip for turning when power comes back over a crest.
    physical: {
      brakes: 0.79, frontBrake: 0.6, launch: 0.318, climb: 0.66, frontBias: 0.07, sustainedGrip: 1.06,
      cornerAssist: { strength: 0.15 },
      rotation: { inertia: 3.8, frontDiff: 'mild', rearDiff: 'trail' },
    },
    drive: 'all',
    cgHeight: 0.95,
    cgBehind: 0.1,
    springHz: 1.2,
    travel: 0.3,
    damping: 0.5,
    grip: 1.2,
    cornering: 0.7,
    topSpeed: 31,
    steer: 0.6,
    offroadGrip: 1.45,
    // The eye in the windows' band (1.43–1.79 m), clear over the hood (specs/58-seat-view.md).
    seat: 1.66,
    seats: 4,
    // Forward on the roof, as on its sheet.
    turret: { weapon: 'lmg', ring: [0, 1.9, -0.4], gun: [0, 0.42, -0.15], barrel: 1.05, slew: 3, elevation: [(-10 * Math.PI) / 180, (45 * Math.PI) / 180] },
  }),
  tank: inHatch(car('tank', {
    name: 'M1 Abrams tank',
    paint: 0xb59b6a,
    length: 7.9,
    width: 3.66,
    height: 2.44,
    wheelbase: 4.6,
    track: 2.9,
    wheelRadius: 0.42,
    frontOverhang: 1.65,
    clearance: 0.48,
    mass: 40000,
    power: 1100000,
    drive: 'all',
    cgHeight: 1.1,
    cgBehind: 0,
    springHz: 1.4,
    travel: 0.25,
    damping: 0.55,
    grip: 1.0,
    cornering: 0.5,
    topSpeed: 19,
    steer: 0,
    offroadGrip: 1.5,
    seat: 1.7,
    seats: 4,
    tracks: true,
    crushes: true,
    // The gun's trunnions at the turret's face, its muzzle 1.84 m ahead of the hull (specs/50-vehicle-silhouettes.md#closer-fit).
    // The commander stands in the hatch on the turret's right, head and shoulders out (specs/58-seat-view.md#where-the-eye-sits).
    turret: { weapon: 'cannon', ring: [0, 1.55, 0.6], gun: [0, 0.45, -2.8], barrel: 3.6, slew: 0.7, elevation: [(-8 * Math.PI) / 180, (20 * Math.PI) / 180], motor: 'hydraulic', hatch: [0.55, 1.6, -0.35] },
  })),
  // A pumper fire engine with a water cannon on the roof (specs/42-jobs.md#fires).
  fireEngine: {
    ...car('fireEngine', {
      name: 'Fire engine',
      paint: 0xc8231c,
      length: 9.4,
      width: 2.5,
      height: 3.15,
      // A custom cab-forward pumper's, its bumper well ahead of the cab (specs/50-vehicle-silhouettes.md#closer-fit).
      wheelbase: 5.0,
      track: 2.04,
      wheelRadius: 0.55,
      frontOverhang: 2.2,
      clearance: 0.36,
      mass: 15000,
      power: 300000,
      tread: 'crossover',
      physical: {
        governed: true, brakes: 0.715, frontBrake: 0.58, launch: 0.25,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 22, rearDiff: 'mild' },
      },
      drive: 'rear',
      cgHeight: 1.25,
      cgBehind: 0.35,
      springHz: 1.3,
      travel: 0.24,
      damping: 0.55,
      grip: 1.0,
      cornering: 0.55,
      topSpeed: 65 * mph,
      steer: 0.55,
      seat: 2.0,
      seats: 4,
      lightBar: true,
      // Over the pump panel, just behind the cab.
      turret: { weapon: 'water', ring: [0, 2.68, -1.3], gun: [0, 0.35, -0.1], barrel: 1.2, slew: 1.6, elevation: [(-15 * Math.PI) / 180, (40 * Math.PI) / 180], motor: 'electric' },
    }),
    // Up in the cab, ahead of the front axle.
    eye: [-0.55, 2.3, -4.1],
  },
  // The wildland crew's Type 3 engine at Throckmorton Ridge (specs/42-jobs.md#wildfires): a
  // four-wheel-drive crew cab with a compartment body, lighter and nimbler than the pumper, that
  // climbs fire roads, with the same water cannon on top of its body.
  wildland: {
    ...car('wildland', {
      name: 'Wildland engine',
      paint: 0xc8231c,
      length: 7.6,
      width: 2.4,
      height: 3.1,
      wheelbase: 4.3,
      track: 1.95,
      wheelRadius: 0.52,
      frontOverhang: 1.05,
      clearance: 0.4,
      mass: 9000,
      power: 220000,
      tread: 'knobby',
      physical: {
        governed: true, brakes: 0.79, frontBrake: 0.63, launch: 0.3, climb: 0.65, frontBias: -0.04,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 14, frontDiff: 'mild', rearDiff: 'trail' },
      },
      drive: 'all',
      cgHeight: 1.15,
      cgBehind: 0.2,
      springHz: 1.3,
      travel: 0.3,
      damping: 0.47,
      grip: 1.16,
      cornering: 0.6,
      topSpeed: 60 * mph,
      steer: 0.6,
      offroadGrip: 1.35,
      seat: 2.05,
      seats: 4,
      lightBar: true,
      // On top of the body's front, just behind the cab, high enough to swing over its light bar.
      turret: { weapon: 'water', ring: [0, 2.6, 1.6], gun: [0, 0.4, -0.1], barrel: 1.1, slew: 1.6, elevation: [(-15 * Math.PI) / 180, (40 * Math.PI) / 180], motor: 'electric' },
    }),
    // The driver's side of the crew cab's front seat.
    eye: [-0.5, 2.1, -0.75],
  },
  // Public works' snowplow (specs/48-seasons.md#the-snowplow): a dump truck with a blade on its
  // nose, as heavy and as steady as the fire engine, on snow tires. Only out in winter.
  plow: {
    ...car('plow', {
      name: 'Snowplow',
      paint: 0xe8731c,
      length: 10.4,
      width: 2.5,
      height: 3.15,
      wheelbase: 5.1,
      track: 2.04,
      wheelRadius: 0.55,
      // The blade reaches well ahead of the truck's nose.
      frontOverhang: 2.3,
      clearance: 0.36,
      mass: 15000,
      power: 300000,
      tread: 'crossover',
      physical: {
        governed: true, brakes: 0.695, frontBrake: 0.58, launch: 0.24,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 22, rearDiff: 'mild' },
      },
      drive: 'rear',
      cgHeight: 1.25,
      cgBehind: 0.35,
      springHz: 1.3,
      travel: 0.24,
      damping: 0.55,
      grip: 1.0,
      cornering: 0.55,
      topSpeed: 60 * mph,
      steer: 0.55,
      seat: 2.0,
      seats: 2,
      lightBar: true,
    }),
    // In the day cab (from 2 m ahead of the middle back to its middle), 0.8 m behind the windshield (specs/58-seat-view.md).
    eye: [-0.55, 2.55, -1.2],
  },
  // Bolinas farm tractor towing a flatbed hay-wagon (specs/52-autumn.md): slow (~12 m/s),
  // high hill-climbing torque, with hay bales and pumpkin cargo slots on the deck. Autumn only.
  tractor: {
    ...car('tractor', {
      name: 'Farm tractor',
      paint: 0xc83226,
      length: 8.6,
      width: 2.3,
      height: 2.65,
      wheelbase: 4.8,
      track: 1.9,
      wheelRadius: 0.5,
      frontOverhang: 1.45,
      clearance: 0.36,
      mass: 5200,
      power: 195000,
      tread: 'trail',
      physical: {
        governed: true, brakes: 0.59, frontBrake: 0.66, launch: 0.4, climb: 0.65,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 9, frontDiff: 'mild', rearDiff: 'trail' },
      },
      drive: 'all',
      cgHeight: 1.0,
      cgBehind: 0.4,
      springHz: 1.4,
      travel: 0.24,
      damping: 0.6,
      grip: 1.15,
      cornering: 0.62,
      topSpeed: 30 * mph,
      steer: 0.62,
      seat: 1.75,
      seats: 4,
    }),
    eye: [-0.36, 2.25, -1.75],
  },
  // A city bus and a school bus that run in traffic (specs/06-living-town.md#buses).
  bus: {
    ...car('bus', {
      name: 'City bus',
      paint: 0xf2f0ea,
      // A 40-foot transit bus's (specs/50-vehicle-silhouettes.md#closer-fit).
      length: 12.2,
      width: 2.55,
      height: 3.15,
      wheelbase: 7.1,
      track: 2.1,
      wheelRadius: 0.5,
      frontOverhang: 2.45,
      clearance: 0.3,
      mass: 13000,
      power: 220000,
      tread: 'street',
      physical: {
        governed: true, brakes: 0.645, frontBrake: 0.55, launch: 0.218,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 16, rearDiff: 'open' },
      },
      drive: 'rear',
      cgHeight: 1.2,
      cgBehind: 0.6,
      springHz: 1.3,
      travel: 0.2,
      damping: 0.55,
      grip: 1.0,
      cornering: 0.5,
      topSpeed: 70 * mph,
      steer: 0.6,
      seat: 1.9,
      seats: 12,
    }),
    // Up front over the front overhang, beside the door.
    eye: [-0.75, 2.35, -5.3],
  },
  // Loaded race hauler. Wheelbase ends at the drive tandem's midpoint.
  transporter: car('transporter', {
    name: '18-wheeler', paint: 0x104761, length: 8.55, width: 2.6, height: 4.06,
    wheelbase: 5.8, track: 2.06, wheelRadius: 0.52, wheelWidth: 0.27,
    frontOverhang: 1.17, clearance: 0.35, mass: 24500,
    // Arcade gearing. Limit launch torque but keep pulling up to highway speeds.
    power: 1550000,
    tread: 'street',
    physical: {
      brakes: 0.62, frontBrake: 0.53, launch: 0.275,
      cornerAssist: { strength: 0.15 },
      rotation: { inertia: 28, rearDiff: 'open' },
    },
    drive: 'rear', cgHeight: 1.18, cgBehind: 0.65, springHz: 1.5, travel: 0.2,
    damping: 0.58, grip: 0.94, cornering: 0.43, topSpeed: 39, steer: 0.57,
    seat: 2.38, seatBack: 0.195, seats: 2,
  }),
  schoolBus: {
    ...car('schoolBus', {
      name: 'School bus',
      paint: 0xf2b705,
      // A conventional (Type C) school bus's, its hood ahead of the front axle (specs/50-vehicle-silhouettes.md#closer-fit).
      length: 10.8,
      width: 2.45,
      height: 3.2,
      wheelbase: 6.65,
      track: 2.0,
      wheelRadius: 0.5,
      frontOverhang: 1.35,
      clearance: 0.32,
      mass: 11500,
      power: 190000,
      tread: 'street',
      physical: {
        governed: true, brakes: 0.665, frontBrake: 0.56, launch: 0.208,
        cornerAssist: { strength: 0.15 },
        rotation: { inertia: 15, rearDiff: 'open' },
      },
      drive: 'rear',
      cgHeight: 1.2,
      cgBehind: 0.6,
      springHz: 1.3,
      travel: 0.2,
      damping: 0.55,
      grip: 1.0,
      cornering: 0.5,
      topSpeed: 65 * mph,
      steer: 0.6,
      seat: 1.85,
      seats: 12,
      lightBar: true,
    }),
    eye: [-0.65, 2.3, -3.1],
  },
  plane: plane({
    style: 'cessna',
    handling: { adverseYaw: 0.6, dihedral: 0.5, overbank: 1.2, spiral: 0.8 },
    name: 'Cessna 172',
    paint: 0xf4f1ea,
    trim: 0x2b5fa8,
    length: 8.28,
    wingspan: 11,
    height: 2.72,
    mass: 1000,
    wingArea: 16.2,
    thrust: 3000,
    thrustFade: 100,
    liftSlope: 5.2,
    liftZero: 0.35,
    maxLift: 1.6,
    dragZero: 0.032,
    // Electric flaps, 10°, 20° and 30° (specs/05-flight.md#flaps).
    flaps: {
      notches: [{ name: 'up', share: 0 }, { name: '10°', share: 1 / 3, limit: 110 }, { name: '20°', share: 2 / 3, limit: 85 }, { name: '30°', share: 1, limit: 85 }],
      time: 7,
      lift: 0.73,
      drag: 0.045,
    },
    idleDrag: 0.03,
    induced: 0.05,
    wingHeight: 2.05,
    gear: [
      [0, 0, -1.3],
      [-1.27, 0, 0.35],
      [1.27, 0, 0.35],
    ],
    wheelRadius: 0.2,
    cgHeight: 1.2,
    propeller: [0, 1.25, -3.0],
    eye: [-0.3, 1.82, -0.45],
    seats: 4,
    nav: { tip: [5.5, 2.17, -0.85], tail: [0, 1.46, 4.86], beacons: [[0, 2.76, 4.68]], strobeBehind: 0.16 },
  }),
  cub: floatplane({
    style: 'cub',
    handling: { adverseYaw: 0.9, dihedral: 0.6, overbank: 1.2, spiral: 0.8 },
    name: 'Piper Super Cub',
    paint: 0xf2c12e,
    trim: 0x1d1d1f,
    length: 7.49,
    wingspan: 10.73,
    height: 3.3,
    mass: 800,
    wingArea: 16.6,
    thrust: 2700,
    thrustFade: 85,
    liftSlope: 5.0,
    liftZero: 0.4,
    maxLift: 1.8,
    dragZero: 0.05,
    // Half and full, by a lever overhead (specs/05-flight.md#flaps).
    flaps: { notches: [{ name: 'up', share: 0 }, { name: 'half', share: 0.5, limit: 65 }, { name: 'full', share: 1, limit: 65 }], time: 3, lift: 0.46, drag: 0.03 },
    idleDrag: 0.025,
    induced: 0.055,
    wingHeight: 2.75,
    floats: { x: 1.05, front: -3.05, back: 2.55, width: 0.5, depth: 0.5 },
    cgHeight: 1.75,
    propeller: [0, 1.72, -2.55],
    eye: [0, 2.32, -0.75],
    tandem: true,
    seats: 2,
    nav: { tip: [5.37, 2.87, -0.7], tail: [0, 2.0, 4.5], beacons: [[0, 3.34, 4.2]], strobeBehind: 0.16 },
  }),
  beaver: floatplane({
    style: 'beaver',
    handling: { adverseYaw: 0.6, dihedral: 0.5, overbank: 1.2, spiral: 0.8 },
    name: 'de Havilland Beaver',
    paint: 0xece8de,
    trim: 0xc23a2c,
    length: 10.81,
    wingspan: 14.64,
    height: 4.25,
    mass: 2300,
    wingArea: 23.2,
    thrust: 7600,
    thrustFade: 85,
    liftSlope: 5.0,
    liftZero: 0.45,
    maxLift: 2.0,
    dragZero: 0.05,
    // Cruise, climb, take-off and landing, by hand pump (specs/05-flight.md#flaps).
    flaps: {
      notches: [{ name: 'cruise', share: 0 }, { name: 'climb', share: 0.25, limit: 95 }, { name: 'take-off', share: 0.5, limit: 87 }, { name: 'landing', share: 1, limit: 78 }],
      time: 6,
      lift: 0.84,
      drag: 0.04,
    },
    idleDrag: 0.03,
    induced: 0.05,
    wingHeight: 3.35,
    floats: { x: 1.45, front: -4.35, back: 3.55, width: 0.75, depth: 0.75 },
    cgHeight: 2.3,
    propeller: [0, 2.4, -3.75],
    eye: [-0.38, 3.0, -1.55],
    seats: 6,
    nav: { tip: [7.3, 3.5, -0.9], tail: [0, 2.85, 6.4], beacons: [[0, 4.3, 6.0]], strobeBehind: 0.2 },
  }),
  // The AC-130 gunship (specs/39-military-vehicles.md#the-ac-130): the Hercules with a 105 mm
  // howitzer firing out its left side, at the air base and at Richardson Bay, where it took the
  // plain cargo C-130's place, ramp, hold and all (specs/27-cargo-plane.md).
  spooky: {
    ...hercules,
    name: 'AC-130 Spooky',
    paint: 0x5c636a,
    trim: 0x3d4349,
    gun: { weapon: 'howitzer', ring: [-2.05, 3.2, 3.5], gun: [-0.25, 0, 0], barrel: 3.4, slew: 0.9, elevation: [(-80 * Math.PI) / 180, (-5 * Math.PI) / 180], yawCenter: Math.PI / 2, yawLimit: (50 * Math.PI) / 180, motor: 'hydraulic' },
  } as PlaneSpec,
  // Tanker 122, the Cal Fire C-130 at Richardson Bay (specs/27-cargo-plane.md): the Hercules,
  // ramp, hold and all, in white and red, without a gun, dropping retardant while U is held.
  tanker: {
    ...hercules,
    name: 'C-130 Cal Fire tanker',
    paint: 0xf2f1ec,
    trim: 0xc4161c,
    livery: 'calfire',
    retardant: { rate: 0.1, belly: [0, 0.4, 2], drag: 0.6, fall: 25, radius: 12 },
  } as PlaneSpec,
  // The hang glider at Gardner Lookout (specs/43-flight-challenges.md#the-hang-glider): a
  // flex-wing delta with you in the harness. No engine and no lights; you run it off the launch.
  glider: plane({
    style: 'glider',
    handling: { adverseYaw: 0.15, dihedral: 0.8, overbank: 0.6, spiral: 0.9 },
    name: 'Hang glider',
    paint: 0xf2f0e8,
    trim: 0xe0503a,
    length: 4.5,
    wingspan: 10,
    height: 2.6,
    // You and the glider together.
    mass: 105,
    wingArea: 15,
    thrust: 0,
    thrustFade: 100,
    liftSlope: 4.5,
    liftZero: 0.25,
    maxLift: 1.25,
    dragZero: 0.035,
    induced: 0.06,
    wingHeight: 2.15,
    // Your feet: one a little ahead, and the two you stand on.
    gear: [
      [0, 0, -0.45],
      [-0.4, 0, 0.35],
      [0.4, 0, 0.35],
    ],
    feet: { run: 6.5 },
    wheelRadius: 0.1,
    cgHeight: 1.1,
    rollRate: 0.7,
    eye: [0, 1.65, -0.15],
    seats: 1,
    chase: { range: 9, rise: 0.25 },
  }),
  // The gyrocopter at Richardson Bay Airfield (specs/43-flight-challenges.md#the-gyrocopter): an
  // open two-seater with a free rotor overhead and a pusher propeller behind the seats.
  gyro: plane({
    style: 'gyro',
    handling: { adverseYaw: 0.2, dihedral: 0.6, overbank: 0.6, spiral: 0.8 },
    name: 'Gyrocopter',
    paint: 0xe8742a,
    trim: 0x2a2d31,
    length: 5.4,
    // The rotor's diameter.
    wingspan: 8.4,
    height: 2.8,
    mass: 450,
    // The rotor's disc: 8.4 m across.
    wingArea: 55,
    thrust: 2400,
    thrustFade: 75,
    liftSlope: 3.0,
    liftZero: 0.1,
    maxLift: 0.75,
    dragZero: 0.018,
    induced: 0.32,
    wingHeight: 2.62,
    gear: [
      [0, 0, -1.55],
      [-0.85, 0, 0.3],
      [0.85, 0, 0.3],
    ],
    wheelRadius: 0.2,
    cgHeight: 1.0,
    // Behind the engine, pushing.
    propeller: [0, 1.5, 1.2],
    // The mast stands right behind the back seat, ahead of the engine.
    gyro: { hub: [0, 2.72, 0.8], radius: 4.2, blades: 2, tail: 3.0 },
    rollRate: 1.2,
    eye: [0, 1.62, -0.75],
    tandem: true,
    seats: 2,
    chase: { range: 11, rise: 0.22 },
  }),
  // Santa's sleigh (specs/48-seasons.md#the-sleigh): it flies like the gyrocopter on the
  // reindeer's magic, which is always at full, so it never stalls and settles gently when slow.
  // Eight reindeer pull it in pairs on long traces, out ahead of it.
  sleigh: plane({
    style: 'sleigh',
    handling: { adverseYaw: 0.1, dihedral: 0.7, overbank: 0.6, spiral: 0.8 },
    name: "Santa's sleigh",
    paint: 0xb3201c,
    trim: 0xd9a830,
    // From the lead reindeer's nose to the sleigh's back.
    length: 13.5,
    wingspan: 2.4,
    height: 2.2,
    mass: 650,
    wingArea: 60,
    thrust: 3600,
    thrustFade: 75,
    liftSlope: 3.0,
    liftZero: 0.1,
    maxLift: 0.75,
    dragZero: 0.02,
    induced: 0.3,
    wingHeight: 1.6,
    gear: [
      [0, 0, -1.2],
      [-0.8, 0, 1.0],
      [0.8, 0, 1.0],
    ],
    wheelRadius: 0.15,
    cgHeight: 0.8,
    gyro: { hub: [0, 1.6, 0], radius: 1.0, blades: 2, tail: 1.6, magic: true },
    rollRate: 1.2,
    eye: [-0.35, 1.55, 0.3],
    seats: 2,
    chase: { range: 16, rise: 0.25 },
  }),
  md500: plane({
    style: 'md500',
    name: 'MD 500 helicopter',
    paint: 0x23395d,
    trim: 0xf2c14e,
    length: 7.62,
    wingspan: 8.05,
    height: 2.7,
    mass: 1100,
    // A helicopter flies on its rotor (src/physics/helicopter.ts); these wing numbers only
    // set a nominal stall speed.
    wingArea: 10,
    thrust: 0,
    thrustFade: 100,
    liftSlope: 5,
    liftZero: 0,
    maxLift: 1,
    dragZero: 0.05,
    induced: 0.05,
    wingHeight: 2.62,
    gear: [
      [-1.0, 0, -1.3],
      [1.0, 0, -1.3],
      [-1.0, 0, 1.1],
      [1.0, 0, 1.1],
    ],
    pads: true,
    wheelRadius: 0.06,
    cgHeight: 1.1,
    rotor: { hub: [0, 2.62, -0.1], radius: 4.025, blades: 5, tail: { hub: [-0.3, 1.72, 5.0], radius: 0.66, blades: 2 } },
    eye: [-0.37, 1.52, -1.0],
    seats: 5,
    nav: { tip: [0.95, 2.3, 5.05], tail: [0, 1.56, 5.15], beacons: [[0, 2.36, 5.1]], strobeBehind: 0.1, reach: 0.95 },
    chase: { range: 14, rise: 0.22 },
  }),
  apache: plane({
    style: 'apache',
    name: 'AH-64 Apache',
    paint: 0x4c5636,
    trim: 0x2a2f26,
    length: 15.5,
    wingspan: 14.6,
    height: 3.9,
    mass: 7000,
    // It flies on its rotor (src/physics/helicopter.ts), as the MD 500 does; these wing numbers
    // only set a nominal stall speed.
    wingArea: 12,
    thrust: 0,
    thrustFade: 100,
    liftSlope: 5,
    liftZero: 0,
    maxLift: 1,
    dragZero: 0.05,
    induced: 0.05,
    wingHeight: 3.75,
    // Two main wheels ahead and the tail wheel, sliding like skids.
    gear: [
      [-1.05, 0, -2.5],
      [1.05, 0, -2.5],
      [-0.2, 0, 6.6],
      [0.2, 0, 6.6],
    ],
    pads: true,
    wheelRadius: 0.06,
    cgHeight: 1.6,
    rotor: { hub: [0, 3.75, -0.3], radius: 7.3, blades: 4, tail: { hub: [-0.45, 3.0, 7.95], radius: 1.4, blades: 4 } },
    // In the front cockpit, the gunner's, under its glass with the nose low ahead (specs/58-seat-view.md).
    eye: [0, 2.3, -4.75],
    tandem: true,
    seats: 2,
    nav: { tip: [2.62, 1.6, -0.8], tail: [0, 2.7, 8.1], beacons: [[0, 3.42, 7.8]], strobeBehind: 0.15, reach: 2.5 },
    chase: { range: 24, rise: 0.22 },
    gun: { weapon: 'chaingun', ring: [0, 0.95, -5.6], gun: [0, -0.28, 0], barrel: 1.7, slew: 2.5, elevation: [(-60 * Math.PI) / 180, (11 * Math.PI) / 180], yawLimit: (100 * Math.PI) / 180, motor: 'electric' },
    // The rocket pods hang under the wings' tips; the Hellfire racks inboard of them are for show.
    rocketPods: [
      [-2.35, 1.12, -0.85],
      [2.35, 1.12, -0.85],
    ],
  }),
  f16: plane({
    style: 'f16',
    handling: { adverseYaw: 0.1, dihedral: 0.25, overbank: 0.8, spiral: 0.6 },
    name: 'F-16 Fighting Falcon',
    paint: 0x8f989e,
    trim: 0x6c757b,
    length: 15.06,
    wingspan: 10.0,
    height: 4.88,
    mass: 12000,
    wingArea: 27.87,
    // The F110 with its afterburner lit, at full throttle.
    thrust: 127000,
    thrustFade: 1200,
    // Automatic leading-edge flaps, and the strakes along its nose whose vortices keep the wing
    // lifting to about 22°: more lift than its thin wing alone.
    liftSlope: 4.5,
    liftZero: 0.2,
    maxLift: 1.9,
    dragZero: 0.024,
    // The flaperons lowered as flaps (specs/05-flight.md#flaps).
    flaps: { notches: [{ name: 'up', share: 0 }, { name: '10°', share: 0.5, limit: 300 }, { name: '20°', share: 1, limit: 240 }], time: 2, lift: 0.29, drag: 0.015 },
    // A short, broad wing: aspect ratio 3.2.
    induced: 0.12,
    wingHeight: 1.95,
    gear: [
      [0, 0, -3.5],
      [-1.18, 0, 0.9],
      [1.18, 0, 0.9],
    ],
    wheelRadius: 0.34,
    retract: 4,
    rollRate: 3.5,
    cgHeight: 2.0,
    fuselageRadius: 0.95,
    exhausts: [[0, 2.0, 7.4]],
    // Under the canopy's peak, a third of the way back from the nose (the sheet's canopy).
    eye: [0, 3.02, -3.05],
    chase: { range: 24, rise: 0.2 },
    seats: 1,
    nav: { tip: [4.6, 1.95, 2.6], tail: [0, 2.35, 7.45], beacons: [[0, 4.6, 6.95]], strobeBehind: 0.2, reach: 4.6 },
    fighter: {
      gun: [-0.85, 2.15, -3.5],
      rails: [
        [-4.93, 1.95, 0.6],
        [4.93, 1.95, 0.6],
      ],
    },
  }),
  // TS-11 Iskra with extra thrust for play (specs/05-flight.md#altitude-and-iskra-performance).
  jet: plane({
    style: 'iskra',
    rollRate: 2,
    handling: { adverseYaw: 0.15, dihedral: 0.3, overbank: 0.8, spiral: 0.6 },
    name: 'TS-11 Iskra',
    paint: 0xbcc0c3,
    // The red of its national markings.
    trim: 0xc4232b,
    length: 11.17,
    wingspan: 10.06,
    height: 3.5,
    mass: 3800,
    wingArea: 17.5,
    thrust: 19000,
    thrustFade: 600,
    liftSlope: 5.0,
    liftZero: 0.4,
    maxLift: 1.7,
    dragZero: 0.03125, // 0.025 clean with the gear up.
    // Slotted flaps: take-off and landing (specs/05-flight.md#flaps).
    flaps: { notches: [{ name: 'up', share: 0 }, { name: 'take-off', share: 0.45, limit: 160 }, { name: 'landing', share: 1, limit: 130 }], time: 5, lift: 0.63, drag: 0.035 },
    induced: 0.077,
    wingHeight: 1.2,
    gear: [
      [0, 0, -3.85],
      [-1.9, 0, 0.36],
      [1.9, 0, 0.36],
    ],
    wheelRadius: 0.28,
    retract: 5,
    cgHeight: 1.3,
    // One jet, its nozzle under the tail boom.
    exhausts: [[0, 1.18, 2.62]],
    // Low on the right of the nose, and the Apache's rockets under the wings, outboard of the wheels.
    cannon: [0.27, 1.02, -4.95],
    rocketPods: [
      [-2.75, 0.86, -0.35],
      [2.75, 0.86, -0.35],
    ],
    // The pilot up front in the long canopy, its top 25 cm overhead; the passenger sits behind.
    eye: [0, 2.12, -2.45],
    tandem: true,
    chase: { range: 19, rise: 0.2 },
    seats: 2,
    nav: { tip: [5.03, 1.22, -0.05], tail: [0, 1.9, 5.92], beacons: [[0, 3.5, 5.5]], strobeBehind: 0.25 },
  }),
  // Watercraft ([watercraft](../../specs/40-watercraft.md)). The helm is on the right, as on most boats.
  runabout: boat({
    style: 'runabout',
    name: 'Bowrider',
    paint: 0xf3f2ee,
    trim: 0x2f6fb5,
    length: 5.8,
    width: 2.35,
    height: 1.55,
    depth: 1.05,
    draft: 0.35,
    keel: 0.45,
    mass: 1300,
    // A 150 hp outboard.
    power: 110000,
    topSpeed: 20,
    planing: true,
    drive: 'outboard',
    turnRadius: 12,
    cornering: 0.9,
    bank: 12 * (Math.PI / 180),
    runningTrim: 4 * (Math.PI / 180),
    grip: 1,
    cgHeight: 0.55,
    eye: [0.55, 1.52, 0.58],
    seats: 5,
    chase: { range: 11, rise: 0.24 },
  }),
  // The Sea Pickle (specs/49-the-tide-things.md#dees-boat): Dee's bowrider for the bay, painted
  // pickle green, with an M249 on a pintle at the bow, manned from the seat beside the helm.
  seaPickle: boat({
    style: 'runabout',
    name: 'Sea Pickle',
    paint: 0x7cb342,
    trim: 0x2e5d1f,
    length: 5.8,
    width: 2.35,
    height: 1.55,
    depth: 1.05,
    draft: 0.36,
    keel: 0.45,
    mass: 1380,
    power: 110000,
    topSpeed: 20,
    planing: true,
    drive: 'outboard',
    turnRadius: 12,
    cornering: 0.9,
    bank: 12 * (Math.PI / 180),
    runningTrim: 4 * (Math.PI / 180),
    grip: 1,
    cgHeight: 0.55,
    eye: [0.55, 1.52, 0.58],
    seats: 5,
    chase: { range: 11, rise: 0.24 },
    turret: { weapon: 'lmg', ring: [0, 0.95, -1.75], gun: [0, 0.5, 0], barrel: 1.05, slew: 3, elevation: [(-25 * Math.PI) / 180, (45 * Math.PI) / 180], gunner: 1 },
  }),
  // A 38 ft offshore go-fast speedboat in the classic style: twin 750 hp big-block V8s on
  // sterndrives, past 100 mph.
  speedboat: boat({
    style: 'speedboat',
    name: 'Speedboat',
    paint: 0xc4202c,
    trim: 0xf4f1ea,
    length: 11.7,
    width: 2.6,
    height: 1.6,
    depth: 1.2,
    draft: 0.5,
    keel: 0.45,
    mass: 5500,
    // Twin 750 hp.
    power: 1120000,
    topSpeed: 47,
    planing: true,
    drive: 'sterndrive',
    turnRadius: 30,
    cornering: 1.0,
    bank: 15 * (Math.PI / 180),
    runningTrim: 5 * (Math.PI / 180),
    grip: 0.9,
    cgHeight: 0.6,
    eye: [0.55, 1.58, 0.9],
    seats: 5,
    chase: { range: 18, rise: 0.2 },
  }),
  jetski: boat({
    style: 'jetski',
    name: 'Jet ski',
    paint: 0xf2c718,
    trim: 0x1d1f22,
    length: 3.3,
    width: 1.22,
    // To the rider's head, as for bikes.
    height: 1.75,
    depth: 0.75,
    draft: 0.25,
    keel: 0.08,
    mass: 450,
    // 180 hp through a water jet.
    power: 130000,
    topSpeed: 25,
    planing: true,
    drive: 'jet',
    turnRadius: 7,
    cornering: 1.5,
    bank: 30 * (Math.PI / 180),
    runningTrim: 3 * (Math.PI / 180),
    grip: 0.4,
    cgHeight: 0.36,
    eye: [0, 1.6, 0.2],
    seats: 3,
    tandem: true,
    chase: { range: 7.5, rise: 0.26 },
  }),
  sloop: boat({
    style: 'sloop',
    name: 'Sailboat',
    paint: 0xf4f1e8,
    trim: 0x1f3d6b,
    length: 7.3,
    width: 2.6,
    height: 10.95,
    depth: 1.15,
    draft: 0.45,
    keel: 0.85,
    mass: 1600,
    // Its 6 hp outboard; the sails do the rest.
    power: 4500,
    topSpeed: 3.4,
    planing: false,
    drive: 'sail',
    turnRadius: 8,
    cornering: 0.5,
    bank: 0,
    grip: 1.6,
    cgHeight: 0.35,
    ballast: 0.9,
    sail: { mast: -0.6, top: 10.95, boom: 3.0, boomHeight: 1.95, area: 25, effort: 4.6 },
    eye: [0.55, 1.95, 2.5],
    seats: 4,
    chase: { range: 17, rise: 0.32 },
  }),
  yacht: boat({
    style: 'yacht',
    name: 'Flybridge cruiser',
    paint: 0xf6f6f3,
    trim: 0x2c3440,
    length: 12.5,
    width: 4.2,
    height: 4.9,
    depth: 2.0,
    draft: 0.8,
    keel: 0.3,
    mass: 12000,
    // Twin 500 hp diesels.
    power: 740000,
    topSpeed: 15,
    planing: true,
    drive: 'shafts',
    turnRadius: 25,
    cornering: 0.4,
    bank: 5 * (Math.PI / 180),
    runningTrim: 3 * (Math.PI / 180),
    grip: 0.9,
    cgHeight: 1.4,
    eye: [0.6, 4.25, 0.9],
    seats: 8,
    chase: { range: 27, rise: 0.25 },
  }),
  formula,
} satisfies Record<string, VehicleSpec>);

export type ModelId = keyof typeof specs;
export const modelIds = Object.keys(specs) as ModelId[];
/** The boats, in the order the spec lists them. */
export const boatIds = ['runabout', 'seaPickle', 'speedboat', 'jetski', 'sloop', 'yacht'] as const satisfies readonly ModelId[];
