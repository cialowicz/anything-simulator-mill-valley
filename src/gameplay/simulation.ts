import { lookCode, readLook, takesLook, type CarLook } from './car-look';
import { Companion, type Pet, type PetFrame } from './pets';
import { CarWash } from './car-wash';
import { dinosaurThreats, dinoStrike } from './dino-encounters';
import { DinoControls, DinoTown, type PlayDino, type DinoMove, type DinoAction, type DinoFrame } from './play-dino';
import { dinoRules } from './dinosaurs';
import { dinoModel, gaitAdvance } from './dino-motion';
// Game rules: walking, entering and leaving vehicles (at any speed in a car), carjacking,
// driving and flying controls, health, tumbles, the time trial, landings, resets and pause.
// Physics lives in src/physics; this file decides what the player's keys and mouse do and
// keeps score.
import { stormRules } from './storm';
import { steerEaseAt, type StickPush } from '../controls/touch-layout';
import { axisOf, held } from '../controls/bindings';
import { cockpitKind, neverExceed, pullUpWanted, type Callout } from './cockpit-warnings';
import { aimLaw, arcadeLaw, freshHold, gliderLaw, heliLaw, heliYokeLaw, leverLaw, pivotLaw, readPilot, throttleLaw, yokeLaw, type ArcadeHold, type Lever, type PadPilot, type PilotInput } from './flight-laws';
import { island } from '../world/mesozoic';
import { isDinoRef, type Dinosaurs } from './dinosaurs';
import { Car, bodyCircles, minimumBrake } from '../physics/car';
import { Quat, V3, clamp, degrees } from '../physics/math';
import { Plane, mouseAim } from '../physics/plane';
import { Helicopter } from '../physics/helicopter';
import { Gyro } from '../physics/gyro';
import { jetpackRules, jetpackStep, newPack, type JetPack } from './jetpack';
import { canopyLanding, canopyRules, canopyStep, newWing, type Wing } from './canopy';
import { dropPoint, rescueArc, rescueArcRules, type RescueArc } from './rescue-arc';
import { gearNames, skate, ski, skiRules, slip, winterGearRules, type GearKind, type GearRack, type SkiClimb, type Slide } from './winter-gear';
import { Boat } from '../physics/boat';
import { gravity } from '../physics/rigid-body';
import { Vehicle, type KinematicBox } from '../physics/vehicle';
import type { PhysicsWorld, Snow, Tires } from '../physics/world';
import type { Layout, ParkingSpot } from './fleet';
import { boatDeck, doorReach, entryFacing, gunOf, hullShape, spanOf, specs, type BoatSpec, type CarSpec, type CarStyle, type ModelId, type PlaneSpec, type TurretSpec, type VehicleSpec } from './vehicles';
import type { Spot } from './shops';
import { homeRules, takesTires, type CarChoice } from './your-car';
import type { Furniture } from './furniture';
import { fireRules, type Fires } from './fires';
import { crushable, crushes, crushRules } from './crush';
import type { Vacancy } from './traffic';
import type { Edge } from '../world/map';
import { heroHQLaunchSpot, heroHQLiftDoor, heroHQMissionRoom, heroHQRules, heroHQStops, heroHQSuitStation, liftRide, toSite } from '../world/hero-hq-site';
import type { Leader, PoliceForce } from './police';
import { wantedRules, type Offense, type Wanted } from './wanted';
import { mtbTrickFits } from './mtb';
import { strikeRules } from './strike-force';
import { parkedRules, type ParkedSpot } from './parked';
import { freeSeat, rideSpec, seatPoints, settleSeat, type Ride, type Rides } from './seats';
import { Armory, binocularRules, fistStats, headRules, ridingAim, ridingWeapons, weaponIds, weaponStats, type HitMark, type WeaponId, type WeaponStats } from './weapons';
import type { Tool } from './activities';
import { conditionLoss, damageRules, enginePower, onBody, type Dent } from './damage';
import { blastDistance, blastRules, blastTargets, burns, falloff, fate, toughness, type BlastPower } from './explosions';
import { gearRules } from './gear';
import { turnGlance } from './glance';
import { aimOf, gunDirection, gunnerPitch, muzzleOf, reaches, slewTurret, turretWeapons, type TurretAim } from './turrets';
import { fighterWeapons, noseCannon, type Seeker, seekerOff, seekerPick, seekerRules, steerMissile } from './missiles';
import { bodyOf, clawMoves, heroCars, heroMatch, heroStats, powerStats, Powers, type ClawMove, type HeroId, type MeleeStats, type PowerId } from './heroes';
import { anchorFor, capSpeed, webRules, type Swing } from './web';
import { armorRules, flightTarget, type Flight } from './armor';
import { capeRules, type Wingblade, type Grapple } from './cape';
import { hangreenRules, type Fellable, type Pound } from './hangreen';
import { Ragdoll, type DollMover, type DollWorld } from './ragdoll';
import type { SharedTownLink, TargetRef, Town, TownPlayer, TownVehicle } from './town';
import { horseRules, type Horse, type Horses, type RideEnv } from './horses';
import type { DrivingModel, FlightMode } from '../settings';
import { driveAs } from './driving-model';
import type { HelpUp } from './help-up';
import type { MovingAir } from './air';
import { holdFloor, holdRules, holdStep, rampEnd, type Hold } from './hold';
import { arrivalGrade, newRide, rideStep, riderVelocity, ziplineRules, type Ride as ZipRide, type ZipEvent } from './zipline';
import { canopyRules as canopyLineRules } from '../world/canopy-line';
import { onBaldHill } from './bald-hill';
import { sirenOf } from '../audio/horns';
import {
  cabYellow,
  takesBadge,
  type Badge,
  MountTrigger,
  autoAim,
  crashShare,
  emptyLoadout,
  garageRules,
  mountStats,
  muzzleAt,
  type Garage,
  type Loadout,
  type MountId,
} from './garage';

/** The AC-130's pylon turn: its radius, m, the least throttle it holds, and how far the gunner first looks down, rad. */
export const gunshipRules = { bank: (32 * Math.PI) / 180, radius: [700, 1600] as const, speed: 75, lookDown: -0.45 };

/** A parked car pulling out: the chance each half second, and how far from you, m (past where parked cars come alive). */
const pullOutRules = { chance: 0.04, near: 70, far: 160 };

/** A hit this hard, m/s, is a crash traffic nearby notices. */
const crashNotice = 8;
/**
 * Crashes heard where they happen (specs/10-sound.md#your-vehicle): faster than `speed` (m/s),
 * at most one every `gap` s from each vehicle, an aircraft coming down at least `aircraft`, and a
 * car crushed by a tank at `crush`.
 */
export const crashSound = { speed: 4, gap: 0.3, aircraft: 10, crush: 12 };

/** How close you walk up to an officer to ask them along, m. */
const recruitReach = 1.8;

export const radians = degrees;
export { clamp };

const physicsStep = 1 / 120;
/** Boats ride the waves within this many meters of you; farther off, flat water. */
const boatWaves = 250;
/** Camera rotation in radians per pixel at 100% sensitivity. */
export const mouseLookSpeed = 0.0025;
const touchLookSpeed = 4 * mouseLookSpeed;
/** Mouse-aim sensitivity for flying, radians per pixel. */
export const aimSpeed = 0.0016;
/** The yoke: pixels of mouse from center to full deflection, and the trim's steps and range. */
export const yokeRules = { travel: 350, trimStep: 0.02, maxTrim: 0.66 };

// The control laws (specs/59-flight-controls.md) own these now; exported here too for older imports.
export { heliAim, yokeToPitch } from './flight-laws';
/** A flight challenge started in the air with an engine flies on at this throttle (specs/43-flight-challenges.md#starting). */
export const flightStartRules = { cruise: 0.7 };
/** How long a cut holds the controls, s: its black begins to lift at 2 and is gone at 3 (`#cut` in the stylesheet). */
export const cutRules = { hold: 2.5, quick: 0.9 };
const noKeys: ReadonlySet<string> = new Set();
/** How far beyond the map edge an aircraft may stray before warnings and then a crash. */
const flightMargin = { warn: 2000, crash: 3000 };
/** Hiding in Mesozoic Mountain's shelters (specs/45-mesozoic-mountain.md#shelters), m. */
export const shelterRules = { door: 2.4, reach: 2.2, tower: 2.8, deck: 5.2 };

/** Getting out of a moving vehicle: up to `stepOut` m/s you step out (and set a car's parking brake); faster, you tumble and it coasts on. */
export const exitRules = { stepOut: 4 };
export const healthRules = { max: 100, regenDelay: 5, regenRate: 1.5, grace: 1.5, knockout: 3 };
/** Creeping's speed, m/s. */
export const creepSpeed = 1.5;
/**
 * How fast you go on foot in snow (specs/48-seasons.md#walking-and-running-in-snow), as a share of
 * your usual pace: deeper than 10 cm slows you, to 80% at 30 cm and 55% at 60 cm. Snowshoes keep
 * you at 95% in any snow, but clump along at 85% on bare ground.
 */
export function footPace(snow: Snow | null, snowshoes: boolean) {
  const depth = snow && snow.condition !== 'ice' && snow.condition !== 'slush' ? snow.depth : 0;
  if (snowshoes) return depth > 0.02 ? 0.95 : 0.85;
  if (depth <= 0.1) return 1;
  if (depth <= 0.3) return 1 - ((depth - 0.1) / 0.2) * 0.2;
  return 0.8 - (Math.min(depth, 0.6) - 0.3) / 0.3 * 0.25;
}

export const breathRules = { max: 25, refill: 5, drown: 8, dive: 1.5, rise: 0.6, swim: 2.5, sprint: 3.5 };
/** Most taken cars kept around at once, counting cars thrown out of traffic in crashes. */
const takenLimit = 8;
/**
 * A crash that would jolt a car in traffic by more than this, m/s (its share of the closing
 * speed, by mass), makes it a real car first, so the crash is shared by mass like any other
 * (specs/06-living-town.md#being-hit).
 */
export const trafficLoose = 2;
/** An aircraft hit harder than this in the air, m/s, crashes (as one into a building does). */
export const crashRules = { air: 3 };
export const cargoRules = {
  /** Seconds for the ramp to go down or up. */
  rampTime: 3,
  /** A vehicle is taken aboard below this speed… */
  loadSpeed: 6,
  /** …heading within this of the plane's nose… */
  loadAngle: (60 * Math.PI) / 180,
  /** …with its front this close to the ramp's lip. */
  lipReach: 3.5,
  /** Seconds to roll up or down the ramp. */
  transfer: 2,
};

/** How long your own tumble may last (specs/08-player-and-carjacking.md#getting-out-at-speed). */
export const tumbleRules = {
  /** It ends here at most, even sliding down a steep hill (s). */
  maxTime: 4,
  /** After this long (s)… */
  earlyAfter: 1,
  /** …and slower than this (m/s), a move key or Space gets you up at once. */
  earlySpeed: 2,
  /** A tuck brakes while this close over the ground (m), so it can't hop on down a slope. */
  contact: 0.25,
};
const getUpKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];

export interface Tumble {
  /** Tuck and roll, or a loose ragdoll. */
  mode: 'tuck' | 'flop';
  center: V3;
  velocity: V3;
  orientation: Quat;
  /** World angular velocity. */
  spin: V3;
  /** Seconds settled on the ground. */
  rest: number;
  time: number;
  seed: number;
  /** Heading of travel when the tumble began, to face when getting up. */
  heading: number;
  /** A ragdoll's jointed body (see specs/34-ragdolls.md); a tuck is one rolling ball. */
  doll?: Ragdoll;
}

export interface Stance {
  gear: 'skis' | 'skates';
  turn: number;
  brake: boolean;
  push: number;
  scrub: number;
  /** Climbing uphill on skis, and how. */
  climb?: SkiClimb | null;
}

export interface SeatLaunch {
  drogue: boolean;
  separation?: { at: number; position: V3; velocity: V3 };
  age: number;
  origin: V3;
  velocity: V3;
  orientation: Quat;
  jet: PlaneSpec;
  pilot: boolean;
}

export interface Walker {
  /** Sliding on ice (specs/48-seasons.md#ice-skating): your velocity along it, or null off it. */
  slide?: Slide | null;
  /**
   * Standing on gear (specs/48-seasons.md#skiing): skis or skates underfoot, how hard you turn
   * (−1 left … 1 right), braking (the snowplow or a hockey stop), pushing off, and how hard the
   * edges scrub the snow (m/s², for the spray). The body poses on it instead of striding.
   */
  stance?: Stance | null;
  x: number;
  y: number;
  z: number;
  /** Heading: 0 faces north (-z), positive turns left. */
  yaw: number;
  vy: number;
  /** Horizontal speed this step, for the walking animation. */
  speed: number;
  /** Signed speeds along the heading and to the right, for the animation. */
  forward: number;
  side: number;
  airborne: boolean;
  swimming: boolean;
  /** Head under the surface. */
  underwater: boolean;
  tumble: Tumble | null;
  /** 0–1 progress getting back up after a tumble; 1 when standing. */
  getUp: number;
  /** Body orientation when the last tumble ended, to blend from while getting up. */
  lying: Quat | null;
  /** The settled rag doll to get up from, after a ragdoll. */
  lyingDoll?: Ragdoll | null;
  /**
   * Skydiving: horizontal velocity, and the parachute (opened, and 0–1 how full it is).
   * `held`: Space is still down from before the jump (a helicopter's Hover), so it doesn't open the canopy until pressed again.
   * `wing`: the canopy's toggles, bank and swing once it's open (specs/54-steerable-canopy.md).
   */
  fall?: { seat?: SeatLaunch; vx: number; vz: number; opened: boolean; open: number; held?: boolean; wing?: Wing; aim?: { x: number; z: number } | null } | null;
  /** Swinging on a web line (specs/37-superheroes.md). */
  swing?: Swing | null;
  /** Flying free after letting go of a swing: horizontal velocity, m/s, until you land. */
  fling?: { vx: number; vz: number } | null;
  /** Flying in Steelsuit's armor (specs/37-superheroes.md). */
  flight?: Flight | null;
  /**
   * Flung off Hero Headquarters' launch platform: the streamlined arc's horizontal velocity, m/s
   * (specs/53-hero-headquarters.md#the-launch). On a rescue, the launcher's computed `arc` instead:
   * how far along it you are, s, and the landing spot it aims for (specs/57-rescues.md#the-rescue-launch).
   */
  launch?: { vx: number; vz: number; arc?: { path: RescueArc; t: number; landing: { x: number; y: number; z: number } } } | null;
  /** Flying on the jet pack you wear (specs/43-flight-challenges.md#the-jet-pack): your velocity, m/s. */
  jet?: { velocity: V3 } | null;
  /** Gliding on Brooding Benevolent Billionaire's cape: horizontal velocity, m/s, and seconds open. */
  glide?: { vx: number; vz: number; time: number } | null;
  /** Pulled along Brooding Benevolent Billionaire's grappling line. */
  grapple?: Grapple | null;
  /** Mr. Hangreen crouching to leap: seconds Space has been held on the ground. */
  crouch?: number;
  /** Creeping with C held: a slow crouched walk that doesn't bother wild horses (specs/44-horses.md#creeping-up). */
  sneaking?: boolean;
  /** Helping a friend up in co-op: 0–1 through bending down and pulling them up (src/gameplay/help-up.ts). */
  help?: number;
  /** Being pulled up by a friend: the rise reaches up to their hands. */
  helpedUp?: boolean;
  /**
   * Standing aboard a boat (specs/40-watercraft.md#riding): its id, where you stand in its
   * model frame (`x`, `z`, and `h` above the deck), the boat's heading last step, and the
   * world spot you were put at, so anything else moving you takes you off the deck.
   */
  deck?: { id: string; x: number; z: number; h: number; vy: number; yaw: number; wx: number; wz: number } | null;
  /** Riding a Canopy Line zip line (specs/55-muir-woods.md#riding): which line, and the ride along it. */
  zip?: { line: number; ride: ZipRide } | null;
  /** On your feet in the hold of a cargo plane in flight (specs/63-fire-season.md#smokejumpers). */
  hold?: Hold | null;
  /** On a rope ladder from a Canopy Line deck: the deck, climbing down or up, and how far below its top, m. */
  ladder?: { deck: number; down: boolean; drop: number } | null;
}

/**
 * The walker standing at rest: every passing state on foot cleared (falling, a parachute, web
 * swinging and flinging, flying, the jet pack, gliding, the grapple, tumbling, lying or getting
 * up, crouching, sliding on ice, standing aboard a boat, helping or being helped up). Every way
 * of putting the walker somewhere starts from this (`Simulation.placeWalker`), so none of them
 * can carry a state over.
 */
export const walkerAtRest = () =>
  ({
    vy: 0,
    speed: 0,
    forward: 0,
    side: 0,
    airborne: false,
    swimming: false,
    underwater: false,
    tumble: null,
    getUp: 1,
    lying: null,
    lyingDoll: null,
    fall: null,
    swing: null,
    fling: null,
    flight: null,
    launch: null,
    jet: null,
    glide: null,
    grapple: null,
    crouch: 0,
    slide: null,
    stance: null,
    deck: null,
    zip: null,
    hold: null,
    ladder: null,
    help: undefined,
    helpedUp: false,
  }) satisfies Partial<Walker>;

/** Whether `a` sorts before `b`, comparing in order and treating values within 1e-6 as equal. */
const lexLess = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i];
  return false;
};

/** Free fall; the canopy itself flies by `canopyRules` (specs/54-steerable-canopy.md). */
export const chuteRules = {
  /** Free fall's top speed, m/s: 120 mph, belly down. */
  terminal: 53.6448,
  /** Landing harder than this knocks you out, canopy or not, m/s. */
  hard: 12,
};

export interface VehicleEntry {
  id: string;
  model: ModelId;
  spec: VehicleSpec;
  spot: ParkingSpot;
  physics: Car | Plane | Boat;
  /** Plane only: landed and stopped on the runway after a flight. */
  complete: boolean;
  /** Paint for cars taken from traffic; parked vehicles use their spec color. */
  paint?: number;
  /** Wheels, stripes, plate and finish picked at a garage (specs/21-garage.md#wheels-stripes-plates-and-finishes). */
  look?: CarLook;
  /** Taken from an NPC driver. */
  taken: boolean;
  /** Taken: the traffic car's id, for the shared town's answer to the take. */
  npc?: number;
  /** The pilot has already been hurt by this crash. */
  crashHurt?: boolean;
  /** 0–100%: the share of its toughness (specs/36-explosions.md) left. */
  condition: number;
  /** On fire: seconds until it explodes. */
  burning?: number;
  /** The tanker's retardant: seconds to its next burst while U is held. */
  dropping?: number;
  /** Blown up: a charred shell until it's towed. */
  burnt?: boolean;
  /** Driven over by a tank: flattened and wrecked until it's towed or repaired (specs/39-military-vehicles.md#crushing-things). */
  crushed?: boolean;
  /** Dents in the model frame, oldest first; cleared by a reset. */
  dents: Dent[];
  /** The hardest impact charged while it settles (damageRules.settle), m/s. */
  struck?: { speed: number; until: number };
  /** Weapons, ram plate and armor fitted at a garage. */
  loadout?: Loadout;
  /** A police cruiser's lights and siren. */
  siren?: boolean;
  /** A cargo plane's ramp: 0 shut, 1 down. */
  ramp?: number;
  /** Whether the ramp is going (or gone) down. */
  rampDown?: boolean;
  /** A cargo plane's load: the id of the vehicle in its hold. */
  cargo?: string;
  /** A parked car from around town, made real while you're near: its spot's id. */
  parked?: number;
  /** Flying on with nobody aboard (after a jump): the heading and throttle it holds. */
  autopilot?: { yaw: number; throttle: number; height: number };
  /** Set on a vehicle riding in a cargo plane's hold: that plane's id. */
  aboard?: string;
  /** A cruiser chasing you or blocking the road: officers inside, never yours, never parked home. */
  pursuer?: boolean;
  /** A car in one of the sergeant's missions (specs/42-jobs.md): driven by the game, never yours. */
  mission?: boolean;
  /** The AC-130 circling left around (x, z), `radius` m out, at `height`, while its gunner aims (specs/39-military-vehicles.md#the-ac-130). */
  orbit?: { x: number; z: number; radius: number; height: number; speed: number; throttle: number };
  /** A turret's aim, relative to the hull ([military vehicles](../../specs/39-military-vehicles.md)). */
  turret?: TurretAim;
  /** Seconds until the turret's weapon fires again (the cannon's reload, the machine gun's next shot). */
  reload?: number;
  /** A gunship's rocket pods: seconds to the next rocket, and which pod it comes from. */
  pods?: { next: number; side: number };
  /** Flown by the game directly, not by its physics: the military's aircraft at five stars (specs/32-wanted.md#five-stars-the-military). */
  flown?: boolean;
}

/** The military's rockets and shells burst passing this close to you, m. */
const policeFuse = 2.5;

/** Burnt out, burning, or worn to nothing. */
export const isWrecked = (e: VehicleEntry) => e.burnt || e.burning !== undefined || e.condition <= 0;

/** A rocket (or a shell) in flight. */
export interface Rocket {
  position: V3;
  velocity: V3;
  travelled: number;
  /** How far it flies, and how it bursts, if not as the car's rockets do. */
  range?: number;
  power?: BlastPower;
  /** A tank's shell: its burst is a heavy one, seen and heard as such. */
  shell?: boolean;
  /** From the park Apache: what it brings down on the island stays down. */
  gunship?: boolean;
  /** A Sidewinder: it speeds up as it flies and bursts passing near its target. */
  missile?: boolean;
  /** A locked Sidewinder's target: where it was last seen, and how it was moving. */
  seek?: { at: V3; velocity: V3; distance: number };
  /** Fired at you by the military (specs/32-wanted.md#five-stars-the-military): it bursts beside you, spares their own and is no offense of yours. */
  police?: boolean;
}

/** What the simulation needs from a car about to be taken. */
export interface TakenCar {
  style: CarStyle;
  paint: number;
  x: number;
  /** Road height where it was, so it isn't set down on a bridge overhead. */
  y?: number;
  z: number;
  yaw: number;
  speed: number;
}

/** Something shots and swings can hit: an upright cylinder with a reaction. */
export interface Target {
  kind: 'person' | 'car' | 'animal' | 'vehicle' | 'monster';
  x: number;
  z: number;
  y0: number;
  y1: number;
  radius: number;
  /** An officer, a police cruiser: hitting it is attacking the police. */
  police?: boolean;
  /** Knocked out, or wrecked: a hit that brings this about on the police is a takedown (specs/32-wanted.md#the-chase). */
  down?: () => boolean;
  /** A police vehicle after you, whose wreck is counted as it drops out of the chase: wrecking it isn't reported here as well. */
  tracked?: boolean;
  /** A car of the town's (in traffic, parked about town, or taken from traffic): wrecking it is an offense (specs/32-wanted.md#offenses-that-start-a-chase-at-once). */
  townCar?: boolean;
  /** Which NPC this is, so a hit can be told to a shared town's server. */
  ref?: TargetRef;
  /** How high its head starts, m, while it's standing: a round there does double (specs/18-weapons.md). */
  head?: number;
  /** Whether a hit this hard would defeat it. */
  fells?: (damage: number, weapon?: HitWeapon) => boolean;
  /** `push` is the shove direction (m/s), `melee` true for the bat, and `weapon` what hit it. */
  hit(damage: number, push: { x: number; z: number }, point: V3, melee: boolean, weapon?: HitWeapon): void;
}

/**
 * What a hit came from: a weapon, a hero's power (specs/37-superheroes.md), or the guns of
 * Mesozoic Mountain's Apache, against a dinosaur (specs/45-mesozoic-mountain.md).
 */
export type HitWeapon = WeaponId | PowerId | 'gunship';

/**
 * Something Mr. Hangreen can pick up and throw (specs/37-superheroes.md): a person, an animal or a
 * monster. Things with rag dolls fly as them (`toss` returns true); the rest fly as a point the
 * simulation moves (`place`) until they come down (`land`).
 */
export interface Carriable {
  kind: Target['kind'];
  x: number;
  z: number;
  y0: number;
  y1: number;
  radius: number;
  police?: boolean;
  ref?: TargetRef;
  /** Pinned over his head, centered at `at`, him facing `yaw`: called every step while held. */
  hold(at: V3, yaw: number): void;
  /** Thrown at `velocity`: true if it flies as a rag doll on its own. */
  toss(velocity: V3): boolean;
  place?(at: V3): void;
  land?(speed: number): void;
}

/** One shot, for tracers, flashes and sounds. */
export interface Shot {
  weapon: WeaponId | MountId | TurretSpec['weapon'] | 'vulcan' | 'sidewinder' | 'web' | 'blaster' | 'wingblade' | 'grapple' | 'retardant';
  from: V3;
  to: V3;
  hit: Target['kind'] | 'world' | null;
  /** Seconds it's in the air, for what arcs there (the fire engine's water). */
  time?: number;
}

/** How a shot's line is searched: probes `step` m apart, as wide, then `fine` m samples where one touches. */
export const rayRules = { step: 2, fine: 0.1 };

/** What E does on foot: one decision for the key and for the prompt that names it. */
export type EAction =
  | { kind: 'chute' }
  | { kind: 'getOff' }
  | { kind: 'leaveShelter'; hut: boolean }
  | { kind: 'helpUp'; name: string }
  | { kind: 'park'; label: string }
  | { kind: 'shelter'; at: { kind: 'hut' | 'tower'; i: number }; hut: boolean }
  | { kind: 'talk'; id: string; name: string }
  | { kind: 'pack'; rack: number | null }
  | { kind: 'gear'; rack: number; gear: GearKind; on: boolean }
  | { kind: 'extra'; label: string }
  | { kind: 'lift' }
  | { kind: 'launch' }
  | { kind: 'visit'; spot: Spot }
  | { kind: 'suits' }
  | { kind: 'clip' }
  | { kind: 'ladder'; down: boolean }
  | { kind: 'mount'; horse: Horse }
  | { kind: 'target'; id: string }
  | { kind: 'feed' };

/** Something in traffic to run into. */
export type TrafficBox = KinematicBox & {
  /** Run into at `impact` m/s (closing) by a vehicle at `from`. */
  onHit?: (from?: { x: number; z: number }, impact?: number) => void;
  police?: boolean;
  crushed?: boolean;
  crush?: () => void;
  /** A car that can be thrown out of traffic as a real one ({@link Npcs.takeCar}), and its mass, kg. */
  id?: number;
  mass?: number;
};

/** NPC systems the simulation steps and collides with. */
export interface Npcs {
  readonly people?: Parameters<DinoTown['act']>[1];
  dinoAction?(action: DinoAction): void;
  step(dt: number, town: Town): void;
  /** Obstacles near (x, z) that player vehicles and the walker collide with. */
  obstacles(x: number, z: number, radius: number): TrafficBox[];
  /** The NPC car whose driver's door is within reach and that is slow enough to take. */
  carAt?(x: number, z: number, reach: number, yaw?: number): { id: number; name: string; distance: number; facing?: number } | undefined;
  /** Takes an NPC car out of traffic, puts its driver on the sidewalk and returns its pose. */
  takeCar?(id: number): TakenCar | undefined;
  /** Things shots can hit near (x, z). */
  targets?(x: number, z: number, range: number): Target[];
  /** People and dogs Mr. Hangreen could pick up near (x, z). */
  carriables?(x: number, z: number, range: number): Carriable[];
  /** A gunshot at (x, z): people nearby run away. */
  alarm?(x: number, z: number, radius: number): void;
  /** A crash at (x, z): drivers nearby slow down past it (specs/06-living-town.md#emergency-stops-and-crashes). */
  crashed?(x: number, z: number, impact: number): void;
  /** Parking and pulling out (specs/06-living-town.md#parking-and-pulling-out): a parked car coming to life in traffic, the empty spots, and cars that have just parked. */
  pullOut?(at: { x: number; z: number; yaw: number }, style: CarStyle, paint: number): { edge: Edge; forward: boolean; s: number } | null;
  vacancies?: (edge: Edge, forward: boolean) => Vacancy[];
  arrivals?: { car: number; id: number; style: CarStyle; paint: number }[];
  /** A gun aimed along a line: townspeople in front of it are held up. */
  menace?(origin: V3, dir: V3, range: number): void;
  /** Patrol cars (with their traffic id) and officers on foot. */
  cops?(): { x: number; y: number; z: number; car?: number }[];
  /** Takes a car out of traffic with its driver inside, returning its pose. */
  removeCar?(id: number): TakenCar | undefined;
  /** A patrol car's lights and siren on or off. */
  siren?(id: number, on: boolean): void;
  /**
   * NPC cars that blew up since the simulation last took them. `remote`: the server already
   * blasted its own NPCs, so only this device's player and vehicles are left to hit.
   */
  readonly explosions?: Boom[];
}

/** Where an NPC car blew up. */
export interface Boom {
  x: number;
  y: number;
  z: number;
  remote?: boolean;
}

/** Riding along in a vehicle another player drives (mode 'passenger'), as this device draws it. */
export interface Passenger {
  /** The driver's player id and name, and their vehicle. */
  driver: string;
  name: string;
  model: ModelId;
  seat: number;
  /** Your eye in the world, in your seat. */
  eye: V3;
  /** The vehicle's model-frame origin, rotation and velocity. */
  position: V3;
  orientation: Quat;
  velocity: V3;
}

const axis = (keys: ReadonlySet<string>, positive: string, negative: string) =>
  Number(keys.has(positive)) - Number(keys.has(negative));

/** S on the ground in an airplane (specs/05-flight.md#controls): the throttle to idle and the wheel brakes on over `rise` seconds. */
export const groundBrakeRules = { rise: 0.4 };

/** Taxiing by touch (specs/05-flight.md#taxiing-by-touch). */
/** How near the elevator's doors (m) E calls it (specs/53-hero-headquarters.md#elevator). */
export const heroHQLiftReach = 2.5;

export const taxiRules = {
  /** The speed the stick asks for pushed forward this far (just short of take-off power), m/s. */
  speed: 8,
  full: 0.85,
  /** The speed it asks for pushed all the way to the side, to turn around in: a walking pace, m/s. */
  turning: 3,
  /** Faster than this on the ground, the throttle works as in the air. */
  ceiling: 16,
  /** Seconds at the rim for take-off power. */
  rim: 1,
  /** The acceleration asked for per m/s off the speed, and the most, m/s². */
  gain: 0.8,
  accel: 1.5,
  /** Rolling resistance the throttle allows for, as a share of the weight. */
  rolling: 0.015,
  /** Brakes while stopping, and once stopped. */
  stopping: 0.6,
};

export class Simulation {
  readonly vehicles: VehicleEntry[];
  private readonly byId = new Map<string, VehicleEntry>();
  readonly walker: Walker;
  private activeMode = 'foot';
  get mode() { return this.activeMode; }
  set mode(next: string) {
    if (this.activeMode !== next) {
      this.wash.cancel();
      this.pendingExit = null;
      this.plane?.clearBurner();
      this.dryUntil = 0;
    }
    this.activeMode = next;
  }

  private dryUntil = 0;
  pressPower(toggle = false) {
    const p = this.plane;
    if (!this.paused && p?.spec.style === 'f16' && !p.crashed && p.controls.throttle === 1 && this.current!.condition > 0) {
      p.afterburner = !toggle || !p.afterburner;
    }
  }

  private pendingExit: { action: string; until: number } | null = null;

  /** Only voluntary exits need confirmation. Use ground speed so a boat bobbing at the dock counts as stopped. */
  get movingExit() {
    const passenger = this.passenger;
    const ride = passenger && this.mode === 'passenger' ? this.rides?.get(passenger.driver) : undefined;
    const spec = ride ? rideSpec(ride) : this.vehicle;
    const v = ride?.velocity ?? this.current?.physics.body.velocity;
    const air = ride?.airborne ?? this.plane?.airborne;
    if (!spec || !v || (!air && Math.hypot(v.x, v.z) <= 0.5)) return null;
    if (spec.kind === 'plane' && !this.plane?.crashed) {
      if (spec.style === 'f16' || spec.style === 'iskra') return 'Eject';
      if (air) return (ride?.ramp ?? this.current?.ramp ?? 0) >= 1 ? 'Jump out the back' : 'Bail out';
      if (!ride) return null; // Grounded pilots must stop before leaving.
    }
    if (spec.kind === 'car' && spec.bike) return 'Get off';
    if (Math.hypot(v.x, v.z) > 4) return spec.kind === 'boat' ? 'Jump in the water' : 'Jump out (ouch!)';
    return 'Exit';
  }

  /** The race E starts here, by name; null when it's for getting out, as in a burning car. */
  get raceCall() {
    const c = this.current;
    return (c && this.car && this.mode === c.id && c.burning === undefined && !c.burnt && this.raceOffer?.()) || null;
  }

  /** How long the car you drive is, m, to line its nose up. */
  get carLength() {
    return this.car?.spec.length ?? 0;
  }

  get confirmingExit() {
    return !!this.pendingExit && this.time <= this.pendingExit.until + 1e-9 && this.pendingExit.action === this.movingExit;
  }

  confirmExit() {
    const action = this.movingExit;
    if (action && !this.confirmingExit) {
      this.pendingExit = { action, until: this.time + 0.45 };
      return false;
    }
    this.pendingExit = null;
    return true;
  }

  get ejection() {
    return this.walker.fall?.seat;
  }
  firstPerson = false;
  /** Vehicles other players are driving (in multiplayer), to ride along in. */
  rides?: Rides;
  /** Your seat while riding along in one (mode 'passenger'). */
  passenger: Passenger | null = null;
  paused = true;
  lookYaw = 0;
  lookPitch = 0;
  /** World-space aim for mouse flying. */
  aimYaw = 0;
  aimPitch = 0;
  notice = '';
  private noticeTime = 0;
  time = 0;
  npcs?: Npcs;
  /** The lobby server's town, mirrored here in place of stepping the NPC systems. */
  shared?: SharedTownLink;
  /** What has hold of you (specs/31-multiplayer.md#held-players), and where each holder has you. */
  grabbed: TargetRef | null = null;
  grips?: (on: string, id: number) => { x: number; y: number; z: number; yaw: number } | null;
  /** Seconds your holder hasn't been seen. */
  private gripLost = 0;
  /** Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs), and its shelters. */
  dinos?: Dinosaurs;
  /** Bald Hill's wild dinosaurs, a herd of their own (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs). */
  baldHill?: Dinosaurs;
  /** Every herd there is: the park's and Bald Hill's. */
  private herds(): Dinosaurs[] {
    return [this.dinos, this.baldHill].filter((h): h is Dinosaurs => !!h);
  }
  sheltersAt?: { huts: { x: number; z: number; yaw: number }[]; watchtowers: { x: number; z: number; yaw: number }[] };
  /** Hiding in ranger hut or up watchtower number `i`, and the last hut you hid in. */
  shelter: { kind: 'hut' | 'tower'; i: number } | null = null;
  /**
   * Riding Hero Headquarters' express elevator (specs/53-hero-headquarters.md#elevator): the
   * stop it's going to, the ride's seconds so far, and its course.
   */
  /**
   * Riding Hero Headquarters' elevator: from stop and to stop (indexes into `heroHQStops`), seconds
   * in, and where you stand in the cabin, off its middle (site frame), kept from the doors' square.
   */
  lift: { from: number; to: number; t: number; ride: ReturnType<typeof liftRide>; offset: { x: number; z: number } } | null = null;
  /** The elevator's floor panel, open at the stop `from` (an index into `heroHQStops`): pick a stop on it with 1–3. */
  liftPanel: { from: number } | null = null;
  lastShelter: number | null = null;
  /** Called each time you feed a brachiosaurus. */
  onFed?: () => void;
  /** The island story: what E would do in it, and doing it. */
  parkOffer?: () => string | null;
  parkAct?: () => boolean;
  /** The race E would start from the gate you're driving under, by name, and E doing it (specs/24-activities.md#time-trials). */
  raceOffer?: () => string | null;
  raceAct?: () => void;
  /** Whether you're on the start line, held there until the clock runs. */
  gridHold?: () => boolean;
  /** The island story's storm, 0–1 (specs/45-mesozoic-mountain.md#the-storm): it grounds what flies and turns boats back. */
  storm = 0;
  /** Settings → Blood and gore, and the bites for the renderer to draw. */
  gore = true;
  readonly bites: { by: string; halved: boolean; x: number; y: number; z: number; yaw: number }[] = [];
  /** The last bite cut you in half; and it was a dinosaur that knocked you out. */
  halved = false;
  private dinosaurGotYou = false;
  /** Whether that was out on Bald Hill, far from the park: you come to at Phoenix Landing. */
  private bitOnBaldHill = false;
  /** In a deathmatch or capture the flag: no offenses, and knockouts come back at a spawn. */
  private competing = false;
  get inMatch() { return this.competing; }
  set inMatch(value: boolean) {
    this.competing = value;
    this.health = Math.min(this.health, this.maxHealth);
    if (this.selectedDino) {
      this.dinoControls.reset();
      this.armory.select(null);
      this.firstPerson = false;
    }
  }
  /** Where to come back after a knockout, if not downtown. */
  respawn?: () => { x: number; z: number; yaw: number } | null;
  /** In co-op: staying down for a friend, and helping friends up (src/gameplay/help-up.ts). */
  helpUp?: HelpUp;
  /** Other players' vehicles, solid where this device draws them (see src/engine/remote-players.ts). */
  others?: { onFoot?(): { x: number; y: number; z: number }[]; obstacles(x: number, z: number, radius: number): KinematicBox[] };
  /** Other players as things to hit, in a match (see src/engine/rivals.ts). */
  rivals?: { targets(x: number, z: number, range: number): Target[] };
  /**
   * The police chasing other players in the shared town, as drawn here: what shots can hit,
   * and what a blast catches (whether it caught any). Hits go to the players whose devices
   * drive them (specs/31-multiplayer.md#one-town-for-everyone).
   */
  escorts?: { targets(x: number, z: number, range: number): Target[]; blast(point: V3, power: BlastPower): boolean };
  /** Shops you can walk up to, and what happens when you press E at one. */
  spots: Spot[] = [];
  onVisit?: (spot: Spot) => void;
  /** E on the Suit Station's pad, in Vindicators Viewtower's lobby (specs/56-suit-station.md). */
  onSuitStation?: () => void;
  /** Animals and anything else that lives around the player. */
  wildlife?: { step(dt: number, town: Town): void; targets?(x: number, z: number, range: number): Target[]; carriables?(x: number, z: number, range: number): Carriable[] };
  /** Horse Hill's herd (specs/44-horses.md), and the horse you're on. */
  horses?: Horses;
  /** Monsters out past the edges of town. */
  monsters?: {
    step(dt: number, town: Town): void;
    targets(x: number, z: number, range: number): Target[];
    obstacles(x: number, z: number, radius: number): KinematicBox[];
    bodies(x: number, z: number, radius: number): KinematicBox[];
    carriables?(x: number, z: number, range: number): Carriable[];
  };
  /**
   * The water surface (waves and wakes included) at (x, z) and time t; flat sea level by
   * default. A hull `owner` doesn't feel its own newest wake.
   */
  water?: {
    surface(x: number, z: number, t: number, owner?: string): number;
    ripple?(x: number, z: number, strength: number): void;
    /** A hull `owner` of `mass` kg with its stern at (x, z), going `speed` m/s over the water, leaves a wake. */
    wake?(owner: string, x: number, z: number, speed: number, mass: number): void;
    /** The wind, m/s, as the way it blows (for sailing), and whether a sailor's gust or squall is blowing. */
    wind?(): { x: number; z: number; gusting?: boolean; squall?: number };
  };
  /** Seconds of air left, out of 25. */
  breath = breathRules.max;
  /** Fires burning in town, for the fire engine's water (specs/42-jobs.md#fires). */
  fires?: Fires;
  /** Fish, sharks, rays, seals and crabs in the bay. */
  sealife?: { step(dt: number, town: Town): void; targets?(x: number, z: number, range: number): Target[] };
  /** The story: missions, people to talk to, pickups and discoveries. */
  story?: {
    step(dt: number, sim: Simulation): void;
    talkable(sim: Simulation): { id: string; distance: number; name: string } | undefined;
    /** Where a knockout in the middle of a fight wakes you, if it isn't downtown. */
    checkpoint?(sim: Simulation): { x: number; z: number; yaw: number; text: string } | null;
    /** The car that comes along when you fast-travel in the middle of a fight. */
    ride?(sim: Simulation): VehicleEntry | undefined;
  };
  /** Pressing E beside someone in the story. */
  onTalk?: (id: string) => void;
  /** Shows the cut's black screen with its title. */
  onCut?: (title: string, quick: boolean) => void;
  /** Puts the crew's helmet on you (specs/63-fire-season.md#the-story). */
  giveCrewHelmet?: () => void;
  /** Seconds left in which nothing you press does anything, the screen still black from a cut. */
  private cutHold = 0;

  /**
   * Cuts to black with a title on it, for a job or story that puts you somewhere else. The controls
   * are held until the black begins to lift, so nothing you do unseen turns you over (specs/63-fire-season.md#no-dull-drives).
   * A `quick` one only dips to black, onto a start line close by.
   */
  cut(title: string, quick = false) {
    this.cutHold = quick ? cutRules.quick : cutRules.hold;
    this.seeker = seekerOff();
    this.centerYoke();
    this.onCut?.(title, quick);
  }

  /** The cut's screen has gone: the controls are yours, however long the game itself has run since. */
  cutOver() {
    this.cutHold = 0;
  }

  /** Whether a cut is holding the controls. */
  get handsOff() {
    return this.cutHold > 0;
  }

  /** Whether you're out on a job or a mission, when the police let you speed (specs/32-wanted.md#pull-over). */
  onDuty?: () => boolean;
  /** Whether a story mission is under way: honk, and the police let you off (specs/32-wanted.md#official-mayoral-business). */
  mayoral?: () => boolean;
  /** The map's bushes: how deep a circle is into the nearest, 0 outside (specs/32-wanted.md#hiding-in-the-bushes). */
  bushes?: { brush(x: number, z: number, radius: number): number };
  /** Streetlights, signs and signal poles: solid, and knocked flat by fast vehicles. */
  furniture?: Furniture;
  /**
   * The moving air of the flight challenge you're flying, if any: its wind, thermals and ridge
   * lift move the air your aircraft flies through (specs/43-flight-challenges.md#air-that-moves).
   */
  air: MovingAir | null = null;
  /**
   * The jet pack you have out (specs/43-flight-challenges.md#the-jet-pack): whether you wear
   * it, whether every pack hangs on its rack (`home`), the rack yours came off (`from`), where
   * it stands when set down (`at`), and its thrust, lean and fuel. Null without a rack.
   */
  readonly jetpack: { worn: boolean; home: boolean; from: number; at: { x: number; y: number; z: number; yaw: number } | null; pack: JetPack } | null;
  /** The officers on duty at the police station. */
  police?: PoliceForce;
  /** Pull-overs, chases and jail. */
  wanted?: Wanted;
  /** Parked cars around town: scenery far away, real vehicles within 60 m. */
  parked: ParkedSpot[] = [];
  /** Parked spots that are real vehicles right now. */
  readonly parkedLive = new Set<number>();
  /** Parked spots that became real or went back to scenery since the renderer last asked. */
  readonly parkedChanged = new Set<number>();
  /** Parked cars' spots left empty by cars that pulled out into traffic, until one parks there. */
  readonly parkedAway = new Map<number, Vacancy>();
  private parkedTimer = 0;
  private parkedGrid: { of: ParkedSpot[]; cells: Map<number, ParkedSpot[]> } | null = null;
  /** Parked cars put away (not drawn, not solid) while their street is closed for Halloween night. */
  private readonly parkedHidden = new Set<number>();
  private parkedHiddenOf: ReadonlySet<number> | null = null;
  readonly wash = new CarWash();
  /** Garages, and what happens when you stop at one. */
  garages: Garage[] = [];
  onGarage?: (garage: Garage, e: VehicleEntry) => void;
  private garageWait = 0;
  private garageLatch: Garage | null = null;
  /** The trigger for the current car's mounted weapon. */
  readonly mount = new MountTrigger();
  /** Rockets in flight, and bursts since the renderer last collected them. */
  readonly rockets: Rocket[] = [];
  /** A fighter's heat-seeker (specs/39-military-vehicles.md#the-f-16). */
  seeker: Seeker = seekerOff();
  /** Blasts this frame, for the effects and sound: `big` a vehicle blowing up, `shell` a tank shell bursting. */
  /** Blasts this frame; `remote`, an NPC car the server blew up (everyone sees it from the snapshots). */
  readonly blasts: { at: V3; time: number; big?: boolean; shell?: boolean; remote?: boolean }[] = [];
  /** Crashes to hear where they happen, other than your own car's (that's `impact`); the game takes them. */
  readonly crashes: { x: number; y: number; z: number; impact: number; time: number }[] = [];
  /** When each vehicle last made a crash heard. */
  private crashHeard = new WeakMap<VehicleEntry, number>();
  /** Aircraft already heard coming down. */
  private downHeard = new WeakSet<VehicleEntry>();
  /** What your car ran into this frame: that crash is yours. */
  private yourHits = new Set<VehicleEntry>();
  /** Hulls landing back on the water from a jump since the renderer last took them: `speed` m/s down, `width` m across. */
  readonly splashes: { x: number; y: number; z: number; speed: number; width: number }[] = [];
  /** The mounted weapon clicked empty since the renderer last looked. */
  dryFire = false;
  private aimSeed = 99;
  /** The weapons you carry on foot. */
  readonly armory = new Armory(7);
  /** Shots and swings since the renderer last collected them. */
  readonly shots: Shot[] = [];
  readonly swings: { at: V3; time: number; hit: boolean; hand?: 'left' | 'right'; move?: ClawMove }[] = [];
  /** The last of your rounds to land on somebody or something, and when (game time). */
  hitMark: { kind: HitMark; at: number } | null = null;
  /** The binoculars' zoom while they're up, 0 while they're down. */
  binoculars = 0;
  /** Wearing night vision goggles, and having them down (specs/16-character.md#night-vision). */
  goggles = false;
  nightVision = false;
  /** Where the crosshair points (the camera's line of sight), or null to aim from the eyes. */
  aimRay: { origin: V3; dir: V3 } | null = null;
  /**
   * The gunner's seat (specs/49-the-tide-things.md#dees-boat). `gunnerAim`: your aim while you
   * man the gun of a friend's vehicle from it, sent in your seat's pose. `crewAim`: a friend's
   * aim from it in the vehicle you drive (set from their pose), which the gun follows, holding
   * its fire on your side.
   */
  gunnerAim: TurretAim | null = null;
  crewAim: TurretAim | null = null;
  /** At a vehicle's gun, the crosshair is past where it can swing to: drawn as a red X (specs/39-military-vehicles.md#the-turret). */
  gunOutOfReach = false;
  private gunnerReload = 0;
  /** Mouse sensitivity multiplier from the settings. */
  sensitivity = 1;
  private _drivingModel: DrivingModel = 'realistic';
  /**
   * How the vehicles you drive handle (specs/82-driving-model.md#the-setting). The game sets it
   * from Settings (Default unless picked); a bare simulation, as in the tests, drives Realistic.
   */
  get drivingModel() {
    return this._drivingModel;
  }
  set drivingModel(value: DrivingModel) {
    if (value === this._drivingModel) return;
    this._drivingModel = value;
    for (const e of this.vehicles) {
      if (!e.pursuer && !e.mission && e.physics instanceof Car) this.configureDriving(e.physics);
    }
  }

  private configureDriving(car: Car) {
    driveAs(car, this.drivingModel);
  }

  /** Pull the mouse back (and press ↓) to climb. */
  yoke = true;
  /**
   * How the airplanes fly, and the helicopters: Pro, Arcade or mouse aim's autopilot, set apart
   * (specs/59-flight-controls.md#steps). The game sets them from Settings (Arcade unless picked);
   * a bare simulation, as in the tests, flies Pro.
   */
  flight: FlightMode = 'pro';
  heliFlight: FlightMode = 'pro';
  /** How the aircraft you fly is flown: the helicopters' setting in one, else the airplanes'. */
  get flownBy(): FlightMode {
    return this.plane instanceof Helicopter ? this.heliFlight : this.flight;
  }
  /**
   * The touch stick's push while a finger is on it, or null: sideways and forward, each -1…1
   * (see stickPush in src/controls/touch-layout.ts). Aircraft steer, yaw and sidestep by how far
   * it's pushed rather than all or nothing (specs/30-touch-controls.md#how-far-you-push).
   */
  stick: StickPush | null = null;
  /** Playing by the gamepad: what flying takes from it beyond the keys it presses (specs/87-gamepad.md). Its driving and walking come as `stick`. */
  pad: PadPilot | null = null;
  /** The old stick (?steer=old) steers a car as a share of full lock, not of the grip at its speed (specs/30-touch-controls.md#the-old-stick). */
  stickScheme: 'new' | 'old' = 'new';
  /** Playing by touch: on the ground an airplane asks the stick for a speed (specs/05-flight.md#taxiing-by-touch). */
  touch = false;
  /** The airplane on take-off power by touch, and how long the stick has been held at the rim. */
  private takeoffFor: VehicleEntry | null = null;
  private rimTime = 0;
  /** A forward push that began on the launch still means run until the thumb comes back. */
  private runningGlider = false;
  /** The yoke's deflection, -1…1: roll left…right and nose down…up. It stays where it's left. */
  yokeRoll = 0;
  yokePitch = 0;
  /** Pitch trim, added to the yoke's pitch. */
  trim = 0;
  /** How far S has pressed an airplane's wheel brakes on the ground, 0–1; let go and it coasts. */
  private wheelBrake = 0;
  /** The power held to pivot round a braked wheel (specs/05-flight.md#controls). */
  private pivotPower = 0;
  private pivotSide = 1;
  /** The airplane the yoke and trim were last set for; boarding another resets them. */
  private yokeFor: VehicleEntry | null = null;
  /** What the Arcade law holds: the flight path, the bank and the rudder's trim. */
  private arcadeHold: ArcadeHold = freshHold();
  /**
   * The touch throttle lever (Pro and Arcade on touch): -1 full brakes … 0 idle … 1 full power,
   * where it's left; its sideways push is the rudder while a finger is on it.
   */
  lever: Lever = { power: 0, rudder: 0 };
  /** The airplane the lever was last set for: each starts at its own throttle. */
  private leverFor: VehicleEntry | null = null;
  /** A finger dragging to look around on touch: the view turns, not the yoke, and springs back after. */
  touchLooking = false;
  /** Holding the right button in the yoke looks around instead. */
  private freeLook = false;
  /**
   * Glancing around: the right button held where it has no other job turns the view alone, by
   * this much (yaw positive left, pitch positive up), the camera's own business
   * (specs/01-browser-prototype.md#camera-and-mouse). Letting go sets it back to zero.
   */
  glanceYaw = 0;
  glancePitch = 0;
  glancing = false;
  health = healthRules.max;
  private chosenPet?: Pet;
  readonly companion = new Companion();
  sharedPets: (PetFrame & { id: string })[] = [];
  timedRace?: () => boolean;
  /** Whether a lap of Lagunitas Ridge is being timed (specs/83-ridge-lap-times.md). */
  timedLap?: () => boolean;

  /** Racing, on wheels or on foot: the police leave you be (specs/32-wanted.md#racing). */
  get racing() {
    return !!this.footRace || !!this.timedRace?.() || !!this.timedLap?.();
  }

  get pet() { return this.chosenPet; }
  set pet(kind: Pet | undefined) {
    this.chosenPet = kind;
    this.health = Math.min(this.health, this.maxHealth);
  }

  get petsAllowed() {
    return !this.inMatch && !this.selectedDino && !this.footRace && !this.timedRace?.();
  }

  get maxHealth() {
    return this.pet === 'cat' && this.petsAllowed ? 125 : healthRules.max;
  }

  private get sprintSpeed() {
    return this.body.run * (this.activePet === 'rabbit' ? 1.2 : 1);
  }

  get activePet() {
    const w = this.walker;
    if (!this.pet || !this.petsAllowed || this.mode !== 'foot' || this.helpless || this.horses?.riding || this.shelter || this.lift ||
        w.zip || w.ladder || w.hold || w.swimming || w.flight || w.jet || w.glide || w.fall || w.swing || w.fling || w.launch || w.grapple) return;
    return this.pet;
  }

  petLight(night: boolean) {
    return night && this.activePet === 'fireflies' ? 8 : 0;
  }
  /** Playing as a superhero, and his powers (specs/37-superheroes.md); `null` is Human. */
  private heroId: HeroId | null = null;
  powers = new Powers(null);
  /** Seconds left stuck in another player's web, in a match. */
  webbed = 0;
  /** Brooding Benevolent Billionaire's wingblades in flight (specs/37-superheroes.md). */
  readonly wingblades: Wingblade[] = [];
  /** Mr. Hangreen's shockwaves since the renderer last took them, and how many in all (for other players). */
  readonly pounds: Pound[] = [];
  poundCount = 0;
  /** The car Mr. Hangreen holds over his head, and one he's just thrown (shown to other players a while). */
  held: VehicleEntry | null = null;
  /**
   * Steelsuit carrying someone in his arms, on a rescue (specs/57-rescues.md#steelsuit--flying-and-carrying):
   * he can't boost or use his powers. Set by the rescue.
   */
  carriesSomeone = false;
  thrown: { e: VehicleEntry; until: number } | null = null;
  /** A person, animal or monster Mr. Hangreen holds over his head, and things flying from his hands. */
  carrying: Carriable | null = null;
  private readonly thrownThings: { c: Carriable; position: V3; velocity: V3 }[] = [];
  /** Trees Mr. Hangreen can fell (the map's forest). */
  trees?: Fellable;
  /** Diving down to pound, and the last time he bowled something over running. */
  private diving = false;
  /** What Mr. Hangreen has bowled over lately, and when. */
  private slammed = new Map<string, number>();
  /** Eyeblast's beam while it's firing: from his visor to where it ends, and what it's on. */
  beam: { from: V3; to: V3; hit: Target['kind'] | 'world' | null } | null = null;
  /** Seconds left lunging forward in a claw swipe. */
  private lunge = 0;
  /** Space held last step, and pressed just this step (Steelsuit takes off on a second press in the air). */
  private spaceHeld = false;
  private spacePressed = false;
  /** Space climbed you out of the water: it doesn't jump as well until it's let go. */
  private climbed = false;
  /** The world as someone on foot meets it: the ground, docks and decks, and rooftops too. */
  private readonly onFoot: DollWorld = {
    ground: (x, z, fromY) => {
      const g = this.world.ground(x, z, fromY);
      const roof = this.world.roof?.(x, z, fromY);
      return roof !== undefined && roof !== null && roof > g.y ? { y: roof } : g;
    },
    solid: (x, z, radius, y0, y1) => this.world.solid(x, z, radius, y0, y1),
  };
  /** Simulation time of the last damage. */
  lastHurt = -Infinity;
  /**
   * The grace after a hit (healthRules.grace): until when, and the hardest hit taken in it.
   * Within it only what a harder hit adds counts, so one crash counts once but a bus after a
   * scrape still hurts. Waking up guards against everything.
   */
  private guard = { until: -Infinity, most: 0 };
  /** Seconds left until a knocked-out player wakes up. */
  knockedOut = 0;
  /** How long the last knockout was to keep you down, seconds. */
  knockedOutFor = 0;
  /**
   * Where the player sees the world from: the camera, set by the renderer each frame. Unset,
   * it's the player's own position and heading.
   */
  eye: { x: number; y: number; z: number; dx: number; dz: number } | null = null;
  private homeTimer = 0;
  /** Fleet spots waiting for a fresh vehicle once they're out of sight. */
  private awaiting: ParkingSpot[] = [];
  /** A vehicle rolling up into a cargo plane's hold, or down out of it. */
  private transfer: { car: VehicleEntry; plane: VehicleEntry; t: number; out: boolean; from: V3; turn: Quat } | null = null;
  private takenCount = 0;
  /** The vehicle last taken out of the pit lane (`takeOut`). */
  private lent?: string;
  private npcNames = new Map<number, string>();
  private frameImpact = 0;
  /** The loudest crash of the player's vehicle in the last step: its closing speed, m/s. */
  private frameLoud = 0;

  constructor(
    readonly world: PhysicsWorld,
    readonly layout: Layout,
  ) {
    const { start } = layout;
    this.walker = { ...walkerAtRest(), x: start.x, y: world.ground(start.x, start.z, 1e4).y, z: start.z, yaw: start.yaw };
    this.jetpack = layout.jetpackRacks?.length ? { worn: false, home: true, from: 0, at: null, pack: newPack() } : null;
    this.gearRacks = [];
    this.vehicles = layout.vehicles.map((spot) => {
      const entry = this.build(spot);
      this.byId.set(spot.id, entry);
      return entry;
    });
  }

  /** A new vehicle parked at a spot, not yet on the map. */
  private build(spot: ParkingSpot, spec: VehicleSpec = specs[spot.model]): VehicleEntry {
    const physics = spec.kind === 'car' ? new Car(spec) : spec.kind === 'boat' ? this.newBoat(spec, spot.id) : spec.rotor ? new Helicopter(spec) : spec.gyro ? new Gyro(spec) : new Plane(spec);
    if (physics instanceof Car) this.configureDriving(physics);
    // On its own floor where it has one (a garage under a lobby, a deck high on a tower).
    physics.place(this.world, spot.x, spot.z, spot.yaw, spot.y === undefined ? 1e4 : spot.y + 1.5);
    this.park(physics);
    return { id: spot.id, model: spot.model, spec, spot, physics, complete: false, taken: false, condition: 100, dents: [], ...(spot.paint !== undefined ? { paint: spot.paint } : {}) };
  }

  /** A boat floating on the waves (and others' wakes) the game draws, sailing on its wind. */
  private newBoat(spec: BoatSpec, id: string) {
    const boat = new Boat(spec);
    boat.waterAt = (x, z) => this.surfaceAt(x, z, id);
    boat.windAt = () => this.water?.wind?.() ?? { x: 0, z: 0 };
    return boat;
  }

  // ---------------------------------------------------------------------------------------
  // Queries used by the HUD, camera and tests

  entry(id: string) {
    return this.byId.get(id);
  }
  /** The vehicle under control, if any. */
  get current() {
    return this.mode === 'foot' ? undefined : this.byId.get(this.mode);
  }

  /** The vehicle you last drove, if it's still here and fit to drive: not crashed, burning or burnt out. */
  lastDriven(): VehicleEntry | undefined {
    const e = this.lastDrove ? this.byId.get(this.lastDrove) : undefined;
    if (!e || e.burnt || e.burning !== undefined || (e.physics instanceof Plane && e.physics.crashed)) return undefined;
    return e;
  }
  private lastDrove: string | null = null;
  get vehicle() {
    return this.current?.spec;
  }
  get flying() {
    return this.current?.spec.kind === 'plane';
  }
  get plane() {
    const p = this.current?.physics;
    return p instanceof Plane ? p : undefined;
  }

  /** The airplane you fly, for jobs flown (specs/42-jobs.md): floats, seats, height over the ground, velocity and ramp. */
  get aircraft() {
    const p = this.plane,
      e = this.current;
    if (!p || !e || e.spec.kind !== 'plane') return undefined;
    const b = p.body;
    const ground = this.world.ground(b.position.x, b.position.z, b.position.y).y;
    return {
      model: e.model,
      seaplane: Boolean(e.spec.floats),
      seats: Math.max(0, e.spec.seats - 1),
      airborne: p.airborne,
      afloat: p.afloat,
      y: b.position.y,
      agl: Math.max(0, b.position.y - Math.max(ground, this.water ? 0 : -Infinity)),
      vx: b.velocity.x,
      vz: b.velocity.z,
      ramp: e.ramp ?? 0,
    };
  }

  /** How wanted you are, for the sergeant (specs/42-jobs.md). */
  get wantedStars() {
    return this.wanted?.stars ?? 0;
  }

  /** The wind, for a crate under its parachute. */
  get wind() {
    return this.water?.wind?.() ?? { x: 0, z: 0 };
  }

  /** The ground's height at (x, z): what a falling crate lands on. */
  groundAt(x: number, z: number) {
    return this.world.ground(x, z, 1e4).y;
  }
  /** Flying faster than the flaps' limit speed (specs/05-flight.md#flaps). */
  get flapWarning() {
    const p = this.plane;
    return Boolean(p && !p.crashed && p.flapOverspeed);
  }
  /** In the air with the gear not down: low and sinking, or with the flaps at their landing notch. */
  get gearWarning() {
    const p = this.plane;
    if (!p || !p.spec.retract || p.gear >= 1 || !p.airborne || p.crashed) return false;
    const flaps = p.spec.flaps;
    const landingFlaps = flaps !== undefined && p.flapNotch === flaps.notches.length - 1 && p.flapNotch > 0;
    return landingFlaps || (p.clearance < gearRules.warnHeight && p.body.velocity.y < -gearRules.warnSink);
  }
  /** Faster than the airplane's never-exceed speed (specs/05-flight.md#cockpit-warnings). */
  get overspeedWarning() {
    const p = this.plane;
    return Boolean(p && !p.crashed && p.airborne && (p.spec.style === 'cargo' ? p.airspeed : p.indicatedAirspeed) * 1.94384 > neverExceed(p.spec));
  }
  /**
   * The path drawn straight ahead meets the ground within its look-ahead, not on an approach:
   * "pull up" (specs/05-flight.md#cockpit-warnings). Only for airplanes that speak their warnings.
   */
  get pullUpWarning() {
    const p = this.plane;
    if (!p || p.crashed || cockpitKind(p.spec) !== 'voiced') return false;
    const b = p.body;
    const flaps = p.spec.flaps;
    const landing = (!p.spec.retract || p.gear >= 1) && (flaps === undefined || p.flaps > 0);
    const water = this.world.waterLevel;
    const top = b.position.y + 10;
    return pullUpWanted({ position: b.position.add(new V3(0, -p.cgHeight, 0)), velocity: b.velocity, airborne: p.airborne, landing, heightAt: (x, z) => Math.max(this.world.ground(x, z, top).y, water) });
  }
  /** The spoken warnings on now, for the airplane you fly (specs/05-flight.md#cockpit-warnings). */
  get cockpitCalls(): ReadonlySet<Callout> {
    const p = this.plane;
    const calls = new Set<Callout>();
    const kind = p && this.mode !== 'passenger' && !p.crashed ? cockpitKind(p.spec) : null;
    if (!p || !kind) return calls;
    if (this.flapWarning) calls.add('flaps');
    if (kind === 'voiced') {
      if (p.stallWarning) calls.add('stall');
      if (this.overspeedWarning) calls.add('overspeed');
      if (this.gearWarning) calls.add('gearUp');
      if (this.pullUpWarning) calls.add('pullUp');
    }
    return calls;
  }
  /** The light airplanes' warning tones: the stall horn and the overspeed clacker. */
  get cockpitTones() {
    const p = this.plane;
    const light = p !== undefined && this.mode !== 'passenger' && !p.crashed && cockpitKind(p.spec) === 'light';
    return { horn: light && p.stallWarning, clacker: light && this.overspeedWarning };
  }
  /** Passenger seats free in the car you drive, for a fare or a hiker (specs/42-jobs.md): not on a bike, and not ones your recruits sit in. */
  get seats() {
    const c = this.current;
    if (!c || c.spec.kind !== 'car' || c.spec.bike) return 0;
    const recruits = this.police?.recruits().filter((o) => o.riding).length ?? 0;
    return Math.max(0, c.spec.seats - 1 - recruits);
  }

  get car() {
    const p = this.current?.physics;
    return p instanceof Car ? p : undefined;
  }
  get boat() {
    const p = this.current?.physics;
    return p instanceof Boat ? p : undefined;
  }
  /** The strongest impact on the player's vehicle in the last step, m/s. */
  get impact() {
    return this.frameImpact;
  }
  /**
   * The strongest impact on the player's vehicle in the last step as the crash's closing speed,
   * m/s, however the two shared it: how loud it was. A fire engine hitting a car feels little
   * but sounds as loud as the car does.
   */
  get crashSpeed() {
    return this.frameLoud;
  }
  /** What the player's vehicle felt and heard this step, from its physics. */
  private feel(p: { impact: number; loud: number }) {
    this.frameImpact = Math.max(this.frameImpact, p.impact);
    this.frameLoud = Math.max(this.frameLoud, p.loud);
  }
  /** A knock on the player's vehicle heard as a thump (running someone over), after crash damage is counted. */
  thump(speed: number) {
    this.frameImpact = Math.max(this.frameImpact, speed);
    this.frameLoud = Math.max(this.frameLoud, speed);
  }
  /** True while the player can't act: tumbling, getting up, knocked out, or held. */
  get helpless() {
    return this.walker.tumble !== null || this.walker.getUp < 1 || this.knockedOut > 0 || this.grabbed !== null;
  }
  /**
   * The town as the NPC systems see it: this player alone, with every vehicle of theirs. The
   * server builds the same from everyone's poses (see `town.ts`).
   */
  town(): Town {
    const current = this.current;
    const vehicle = (e: VehicleEntry, driver: TownPlayer | null): TownVehicle => {
      const b = e.physics.body;
      return {
        circles: e.physics.footprint(),
        position: b.position,
        forward: b.forward,
        right: b.right,
        velocity: b.velocity,
        speed: e.physics.speed,
        sleeping: b.sleeping,
        width: spanOf(e.spec),
        body: b,
        driver,
        ram: e.loadout?.ram ?? false,
        siren: Boolean(e.siren),
      };
    };
    const a = this.active;
    const me: TownPlayer = {
      dino: this.dino ?? undefined,
      id: 'me',
      x: a.x,
      y: a.y,
      z: a.z,
      yaw: a.yaw,
      speed: a.speed,
      foot: this.mode === 'foot' ? this.walker : null,
      helpless: this.helpless,
      vehicle: null,
      hurt: (n) => this.hurt(n),
      // Nothing in the town knocks Mr. Hangreen over (specs/37-superheroes.md).
      tumble: (v, mode) => this.heroId !== 'hangreen' && this.tumble(v, mode),
      offense: (what) => this.offense(what),
      thump: (speed) => this.thump(speed),
      damageVehicle: (percent) => {
        if (current) this.damageVehicle(current, percent);
      },
      shoveVehicle: (dv) => {
        if (!current) return;
        const b = current.physics.body;
        b.wake();
        b.velocity = b.velocity.add(dv);
      },
      grab: (on, id) => void this.grab({ on, id }),
      drop: (v) => this.release(v),
      bitten: (by, n) => this.bitten(by, n),
      hidden: this.shelter !== null,
      quiet: this.walker.sneaking,
      swimming: this.walker.swimming,
      heavy: this.heroId === 'hangreen',
    };
    // Untouched curb and driveway cars sit clear of traffic's lane (specs/28-parked-cars.md),
    // matching scenery cars beyond 60 m; once driven, moved or damaged they enter traffic's world.
    const vehicles: TownVehicle[] = [];
    for (const e of this.vehicles) {
      if (e.parked !== undefined && e !== current && !this.riding(e) && Math.abs(e.physics.speed) < 0.5 && !this.awayFromHome(e)) continue;
      const v = vehicle(e, e === current ? me : null);
      if (e === current) me.vehicle = v;
      vehicles.push(v);
    }
    return {
      time: this.time,
      world: this.world,
      players: [me],
      dinoThreats: dinosaurThreats([me], this.dinos, this.baldHill),
      vehicles,
      onRunway: (x, z) => this.layout.onRunway(x, z),
      alarm: (x, z, r) => this.npcs?.alarm?.(x, z, r),
      unseen: (x, z) => this.unseen(x, z),
    };
  }

  /**
   * Whether you can't see a car-sized thing at (x, z): more than 60 m off, and out of your view or
   * behind a hill or a building (vehicles of yours parked out of sight use a wider margin).
   */
  unseen(x: number, z: number) {
    const eye = this.viewpoint();
    const dx = x - eye.x,
      dz = z - eye.z;
    const d = Math.hypot(dx, dz);
    if (d <= 60) return false;
    if (d >= homeRules.far) return true;
    if ((dx * eye.dx + dz * eye.dz) / d < Math.cos(homeRules.angle)) return true;
    return !this.canSee(eye, { x, y: this.world.ground(x, z, 1e4).y + 1, z });
  }

  /** Position, heading and speed of whatever the player controls. */
  get active() {
    const c = this.current;
    if (!c) {
      const w = this.walker;
      return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, speed: w.speed };
    }
    const b = c.physics.body;
    // The model-frame origin: on the ground below the center of gravity.
    const base = b.position.add(b.up.scale(-c.physics.cgHeight));
    return { x: base.x, y: base.y, z: base.z, yaw: b.yaw, speed: c.physics.speed };
  }
  /** World-space direction of the mouse aim. */
  get aim() {
    const p = this.aimPitch;
    return new V3(-Math.sin(this.aimYaw) * Math.cos(p), Math.sin(p), -Math.cos(this.aimYaw) * Math.cos(p));
  }
  /**
   * Where a flying player looks: the aim, or, while looking around a gunship with the right
   * button held (specs/39-military-vehicles.md#the-apache), the look turned from the aim's heading.
   */
  get viewAim() {
    if (!this.freeLook || !(this.plane instanceof Helicopter)) return this.aim;
    const yaw = this.aimYaw + this.lookYaw,
      p = this.lookPitch;
    return new V3(-Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p));
  }
  get surface() {
    const a = this.active;
    return this.world.ground(a.x, a.z, a.y + 0.5).surface;
  }
  /** Snow, slush or ice where you are (specs/48-seasons.md#grip), or null. */
  get snow() {
    const a = this.active;
    return this.world.snowAt?.(a.x, a.z, this.surface) ?? null;
  }

  /** Door or cockpit step on one side of a vehicle (side -1 is the left, the driver's side). */
  entryPoint(id: string, side: number) {
    const e = this.byId.get(id)!;
    const half = doorReach(e.spec);
    const b = e.physics.body;
    if (b.up.y > 0.7) {
      const p = e.physics.toWorld(new V3(side * (half + 0.65), 0, e.spec.eye[2]));
      return { x: p.x, z: p.z, y: p.y };
    }
    // Tipped over: measure the door level with the ground, so it isn't up in the air or
    // underground. The heading comes from the nose, or from the roof if the nose points up.
    const f = Math.hypot(b.forward.x, b.forward.z) > 0.3 ? b.forward : b.up.scale(-Math.sign(b.forward.y));
    const l = Math.hypot(f.x, f.z) || 1;
    const fx = f.x / l,
      fz = f.z / l;
    // Right of a forward of -z is +x: (fx, fz) = (0, -1) gives (1, 0).
    // Model +z is backward, so the door's z offset goes against the heading.
    const x = b.position.x - fz * side * (half + 0.65) - fx * e.spec.eye[2],
      z = b.position.z + fx * side * (half + 0.65) - fz * e.spec.eye[2];
    return { x, z, y: this.world.ground(x, z, b.position.y + 1).y };
  }

  /** You, for your recruits to follow: on foot, or in a vehicle with its free seats. */
  private recruitLeader(): Leader | null {
    if (this.mode === 'passenger') return null;
    const c = this.current;
    if (c) {
      const b = c.physics.body;
      return { x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.yaw, seats: Math.max(0, c.spec.seats - 1) };
    }
    const w = this.walker;
    return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, seats: null };
  }

  /** Asks an officer along, or sends one who's with you back to the station (specs/29-police.md#recruits). */
  private askOfficer(id: number) {
    const police = this.police;
    const o = police?.officers.find((x) => x.id === id);
    if (!police || !o) return;
    if (o.recruit !== null) {
      police.dismiss(id);
      return this.message(`${o.name} heads back to the station`);
    }
    if ((this.wanted?.stars ?? 0) > 0) return this.message('Not while the police are after you');
    if (!police.recruit(id)) return this.message('Two officers is all the station can spare');
    this.message(`${o.name} is with you`);
  }

  /** The vehicle the player could get into right now: an id, or `npc:<id>` for traffic. */
  nearby(): string | undefined {
    if (this.mode !== 'foot' || this.helpless) return;
    const w = this.walker;
    // Aboard a boat: E anywhere on its deck takes the helm.
    if (w.deck && w.x === w.deck.wx && w.z === w.deck.wz && this.byId.has(w.deck.id)) return w.deck.id;
    let nearest: string | undefined,
      distance = Infinity,
      facing = 0;
    for (const e of this.vehicles) {
      const p = e.physics;
      if (this.riding(e) || e.pursuer || e.mission) continue;
      if (Math.abs(p.speed) > 0.5 || (p instanceof Plane && p.airborne)) continue;
      for (const side of [-1, 1]) {
        const door = this.entryPoint(e.id, side);
        if (Math.abs(door.y - w.y) > 2.5) continue;
        const d = Math.hypot(w.x - door.x, w.z - door.z);
        if (d > 3) continue;
        const aim = entryFacing(w.x, w.z, w.yaw, p.body.position);
        if (aim > facing || (aim === facing && d < distance)) {
          nearest = e.id;
          distance = d;
          facing = aim;
        }
      }
    }
    const npc = this.npcs?.carAt?.(w.x, w.z, 3, w.yaw);
    const aim = npc?.facing ?? 0;
    if (npc && (aim > facing || (aim === facing && npc.distance < distance))) {
      facing = aim;
      this.npcNames.set(npc.id, npc.name);
      nearest = 'npc:' + npc.id;
      distance = npc.distance;
    }
    // Another player's vehicle, ahead of the parked copy of it that sits at the same spot here.
    const ride = this.rideNear();
    if (ride && (ride.facing > facing || (ride.facing === facing && ride.distance < distance + 1))) {
      nearest = 'ride:' + ride.ride.driver;
      distance = ride.distance;
    }
    // An officer to ask along, or one with you to send back (specs/29-police.md#recruits); not in a shared town.
    if (!this.shared)
      for (const o of this.police?.officers ?? []) {
        if (o.down > 0 || o.riding || o.carried) continue;
        const d = Math.hypot(o.x - w.x, o.z - w.z);
        if (d <= recruitReach && d < distance) {
          nearest = 'officer:' + o.id;
          distance = d;
        }
      }
    return nearest;
  }

  /** The nearest free seat in the ride you face, with a door within 3 m, while it's stopped on the ground. */
  private rideNear() {
    const w = this.walker;
    const here = new V3(w.x, w.y, w.z);
    let best: { ride: Ride; seat: number; distance: number; facing: number } | undefined;
    for (const ride of this.rides?.all() ?? []) {
      if (ride.airborne || ride.velocity.length() > 1.5) continue;
      const spec = rideSpec(ride);
      const local = ride.orientation.unrotate(here.sub(ride.position));
      const seat = freeSeat(spec, ride.aboard.map((a) => a.seat), [local.x, local.y, local.z]);
      if (seat === null) continue;
      const door = this.seatDoor(ride, seat);
      if (Math.abs(door.y - w.y) > 2.5) continue;
      const d = Math.hypot(w.x - door.x, w.z - door.z);
      if (d > 3) continue;
      const facing = entryFacing(w.x, w.z, w.yaw, ride.position);
      if (!best || facing > best.facing || (facing === best.facing && d < best.distance)) best = { ride, seat, distance: d, facing };
    }
    return best;
  }

  /** The door beside a seat in another player's vehicle, on the ground in the world. */
  private seatDoor(ride: Ride, seat: number) {
    const spec = rideSpec(ride);
    const [x, , z] = seatPoints(spec)[seat];
    const half = spec.kind === 'plane' && !spec.floats ? (spec.fuselageRadius ?? 0.9) : doorReach(spec);
    return ride.position.add(ride.orientation.rotate(new V3((x < 0 ? -1 : 1) * (half + 0.65), 0, z)));
  }

  /** A shop within 3 m on foot, unless a vehicle is closer. */
  nearbySpot(): Spot | undefined {
    if (this.mode !== 'foot' || this.helpless) return;
    const w = this.walker;
    let best: Spot | undefined,
      distance = 3;
    for (const s of this.spots) {
      if (s.kind === 'pet' && (!this.petsAllowed || w.swimming || w.airborne)) continue;
      const door = s.kind === 'pet' && s.shop ? s.shop : s;
      const d = Math.hypot(door.x - w.x, door.z - w.z);
      if (d <= distance) {
        best = s;
        distance = d;
      }
    }
    if (!best) return;
    const vehicle = this.nearby();
    if (vehicle && this.distanceTo(vehicle) < distance) return;
    return best;
  }

  /** How far the walker is from a `nearby()` target's door. */
  private distanceTo(target: string) {
    const w = this.walker;
    if (target.startsWith('npc:')) return this.npcs?.carAt?.(w.x, w.z, 3, w.yaw)?.distance ?? Infinity;
    if (target.startsWith('ride:')) return this.rideNear()?.distance ?? Infinity;
    if (target.startsWith('officer:')) {
      const o = this.police?.officers.find((x) => x.id === Number(target.slice(8)));
      return o ? Math.hypot(o.x - w.x, o.z - w.z) : Infinity;
    }
    return Math.min(...[-1, 1].map((side) => {
      const door = this.entryPoint(target, side);
      return Math.hypot(w.x - door.x, w.z - door.z);
    }));
  }

  /** Display name for a `nearby()` target. */
  targetName(target: string) {
    if (target.startsWith('npc:')) return this.npcNames.get(Number(target.slice(4))) ?? 'car';
    if (target.startsWith('officer:')) return this.police?.officers.find((o) => o.id === Number(target.slice(8)))?.name ?? '';
    if (target.startsWith('ride:')) {
      const ride = this.rides?.get(target.slice(5));
      return ride ? `${rideSpec(ride).name} with ${ride.name}` : '';
    }
    return this.byId.get(target)?.spec.name ?? '';
  }

  /** The vehicle a `nearby()` target is, if it's a parked one or a seat in another player's. */
  targetSpec(target: string): VehicleSpec | undefined {
    if (target.startsWith('ride:')) {
      const ride = this.rides?.get(target.slice(5));
      return ride ? rideSpec(ride) : undefined;
    }
    return this.byId.get(target)?.spec;
  }

  // ---------------------------------------------------------------------------------------
  // Player actions

  resume() {
    this.paused = false;
  }
  /** Pausing lowers the binoculars, so their frame never covers the menu, and lets go of the keys: a held missile isn't fired by it. */
  pause() {
    this.pendingExit = null;
    this.seeker = seekerOff();
    this.paused = true;
    this.binoculars = 0;
  }
  /** Snowshoes chosen in the character creator: worn like the racks' (specs/48-seasons.md#clothes). */
  snowshoes = false;
  wearSnowshoes(worn: boolean) {
    this.snowshoes = worn;
  }

  /** Puts the night vision goggles on or takes them off, which pushes them up. */
  wearGoggles(worn: boolean) {
    this.goggles = worn;
    if (!worn) this.nightVision = false;
  }
  /** N: the night vision goggles down or up. */
  toggleNightVision() {
    if (this.paused || !this.goggles) return;
    this.nightVision = !this.nightVision;
  }
  toggleView() {
    if (this.dino || this.paused) return;
    this.firstPerson = !this.firstPerson;
    this.center();
  }
  center() {
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.glanceYaw = 0;
    this.glancePitch = 0;
    const c = this.current;
    if (c) {
      const f = c.physics.body.forward;
      this.aimYaw = c.physics.body.yaw;
      // A helicopter's look pitches its nose (the cyclic), so it starts level.
      this.aimPitch = c.physics instanceof Helicopter ? 0 : Math.asin(clamp(f.y, -1, 1));
    }
  }
  /**
   * Whether the right button is free to glance around with: not where it aims a weapon or a
   * power, nor where it already looks around its own way (the yoke, the Apache), nor through
   * binoculars or at the AC-130's gun.
   */
  /** The view is turning by itself, while what you drive or fly goes its own way. */
  get lookingAround() {
    return this.glancing || this.freeLook;
  }
  get glanceFree() {
    if (this.gunner || this.yoking || this.binoculars) return false;
    if (this.plane instanceof Helicopter && this.plane.spec.gun) return false;
    return !((this.mode === 'foot' || this.rider) && (this.armory.current || this.aimingPower));
  }
  /**
   * Flying an aircraft by the yoke, Pro or Arcade, rather than by mouse aim: an airplane's yoke,
   * or a helicopter's cyclic (specs/59-flight-controls.md#helicopters-pro-and-arcade).
   */
  get yoking() {
    return this.flownBy !== 'aim' && this.plane !== undefined;
  }
  centerYoke() {
    this.yokeRoll = 0;
    this.yokePitch = 0;
  }
  /** A step of pitch trim: positive trims the nose up. */
  trimStep(step: number) {
    if (this.paused || !this.yoking || this.plane instanceof Helicopter) return;
    this.trim = clamp(Math.round((this.trim + Math.sign(step) * yokeRules.trimStep) * 1000) / 1000, -yokeRules.maxTrim, yokeRules.maxTrim);
  }
  /** The mouse wheel (positive toward you): trims the yoke nose up, else zooms binoculars or picks a weapon. */
  wheel(step: number) {
    if (this.handsOff) return;
    if (this.yoking && !(this.plane instanceof Helicopter)) this.trimStep(step);
    else this.cycleWeapon(step);
  }
  look(dx: number, dy: number) {
    if (this.paused || this.handsOff) return;
    const lookSpeed = this.touchLooking ? touchLookSpeed : mouseLookSpeed;
    dx *= this.sensitivity;
    dy *= this.sensitivity;
    // At the AC-130's gun: the view turns out the left side, the airplane circles on.
    if (this.gunner) {
      this.lookYaw = clamp(this.lookYaw - dx * lookSpeed * 0.5, -0.9, 0.9);
      this.lookPitch = clamp(this.lookPitch - dy * lookSpeed * 0.5, -0.9, 0.5);
      return;
    }
    // Glancing around: only the view turns.
    if (this.glancing) {
      const g = turnGlance({ yaw: this.glanceYaw, pitch: this.glancePitch }, -dx * lookSpeed, -dy * lookSpeed);
      this.glanceYaw = g.yaw;
      this.glancePitch = g.pitch;
      return;
    }
    if (this.yoking && !this.freeLook && !this.touchLooking) {
      // Like a yoke: pull back (move the mouse down) to raise the nose, unless turned off.
      this.yokeRoll = clamp(this.yokeRoll + dx / yokeRules.travel, -1, 1);
      this.yokePitch = clamp(this.yokePitch + (this.yoke ? dy : -dy) / yokeRules.travel, -1, 1);
      return;
    }
    // Looking around a gunship: the view turns, the helicopter flies on.
    if (this.freeLook && this.plane instanceof Helicopter) {
      this.lookYaw -= dx * lookSpeed;
      this.lookPitch = clamp(this.lookPitch - dy * lookSpeed, -1.4, 1.05);
      return;
    }
    if (this.flying && !this.yoking) {
      // Like a yoke: pull back (move the mouse down) to raise the nose, unless turned off.
      this.aimYaw -= dx * aimSpeed;
      this.aimPitch = clamp(this.aimPitch + (this.yoke ? dy : -dy) * aimSpeed, -1.45, 1.45);
      return;
    }
    // On a bike or horse with the pistol out, the mouse aims, within reach of the gun arm.
    if (this.armory.current && !this.binoculars && this.rider) {
      const yaw = Math.atan2(Math.sin(this.lookYaw), Math.cos(this.lookYaw));
      this.lookYaw = clamp(yaw - dx * lookSpeed, -ridingAim.yaw, ridingAim.yaw);
      this.lookPitch = clamp(this.lookPitch - dy * lookSpeed, -ridingAim.pitch, ridingAim.pitch);
      return;
    }
    // Through binoculars, the view turns more slowly the closer they zoom.
    if (this.binoculars) {
      dx /= this.binoculars;
      dy /= this.binoculars;
    }
    // On a zip line you hang along the cable, so the mouse turns only the view (specs/55-muir-woods.md#riding).
    if (this.mode === 'foot' && !this.walker.tumble && !this.walker.zip) {
      if (this.dino) {
        if (this.dinoControls.move !== 'charge') this.lookYaw = clamp(this.lookYaw - dx * lookSpeed, -Math.PI, Math.PI);
      } else this.walker.yaw -= dx * lookSpeed;
    } else this.lookYaw -= dx * lookSpeed;
    // From a gunner's chase view, only as far as the view goes (specs/39-military-vehicles.md).
    const c = this.current;
    const [low, high] = c && c.spec.kind !== 'plane' && c.spec.turret && this.mode === c.id && !this.firstPerson ? gunnerPitch : [-1.05, 1.05];
    this.lookPitch = clamp(this.lookPitch - dy * lookSpeed, low, high);
  }
  /** Shows a line of news at the top of the screen. */
  message(text: string, seconds = 2.5) {
    this.notice = text;
    this.noticeTime = seconds;
  }

  /**
   * Who E would talk to: someone within reach on foot, unless a vehicle's door or a jet pack
   * is closer. The prompt names them.
   */
  /**
   * What E does on foot right now, in the one order both the key and the prompt use
   * (specs/08-player-and-carjacking.md#what-e-does): null if nothing.
   */
  eAction(): EAction | null {
    if (this.dino) return null;
    if (this.mode !== 'foot') return null;
    const w = this.walker;
    // On a rescue's arc, Mr. Hangreen has no parachute and a flyer takes over with Space.
    if (w.launch?.arc && (this.heroId === 'hangreen' || this.canFly)) return null;
    if (w.fall || w.launch) return { kind: 'chute' };
    if (this.helpless || this.helpUp?.helping) return null;
    if (this.horses?.riding) return { kind: 'getOff' };
    if (this.footRace) {
      const offer = this.extraAction?.();
      return offer ? { kind: 'extra', label: offer.label } : null;
    }
    // Out of a shelter, or into one.
    if (this.shelter) return { kind: 'leaveShelter', hut: this.shelter.kind === 'hut' };
    if (this.lift || w.zip || w.hold || w.ladder) return null;
    // A friend lying within reach comes first.
    const friend = this.helpUp?.offer();
    if (friend) return { kind: 'helpUp', name: friend.name };
    const park = this.parkOffer?.();
    if (park) return { kind: 'park', label: park };
    const shelter = this.shelterNear();
    if (shelter) return { kind: 'shelter', at: shelter, hut: shelter.kind === 'hut' };
    // Hero Headquarters' elevator, at its doors (specs/53-hero-headquarters.md#elevator).
    if (this.liftStopNear() !== null) return { kind: 'lift' };
    if (this.launchSpotNear()) return { kind: 'launch' };
    if (this.suitStationNear()) return { kind: 'suits' };
    // The Canopy Line's posts and ladders (specs/55-muir-woods.md#riding).
    if (this.zipLineNear() >= 0) return { kind: 'clip' };
    const ladder = this.ladderNear();
    if (ladder) return { kind: 'ladder', down: ladder.down };
    const who = this.talkTarget();
    // A jet pack within reach (specs/43-flight-challenges.md#the-jet-pack).
    const pack = this.packNear();
    // Something else the game offers here (Santa's rescue, specs/48-seasons.md#santa). One with a
    // place of its own goes first when it's nearer than the person or the jet pack, and steps
    // aside for a nearer vehicle door (a bike rack's beat a hang glider's nearer door: audit C5).
    const extra = this.extraAction?.() ?? null;
    const reach = extra?.distance;
    const vehicle = reach === undefined ? undefined : this.nearby();
    const doorFirst = vehicle !== undefined && this.distanceTo(vehicle) < reach!;
    if (extra && reach !== undefined && !doorFirst && reach < Math.min(who?.distance ?? Infinity, pack?.distance ?? Infinity)) return { kind: 'extra', label: extra.label };
    if (who) return { kind: 'talk', id: who.id, name: who.name };
    if (pack) return { kind: 'pack', rack: pack.rack };
    if (extra && !doorFirst) return { kind: 'extra', label: extra.label };
    // Gear you set down, then winter's racks: skates, snowshoes and skis (specs/48-seasons.md).
    const down = this.gearDownNear();
    if (down) return { kind: 'gear', rack: down.rack, gear: down.kind, on: true };
    const rack = this.gearRackNear();
    if (rack !== null) {
      const r = this.gearRacks[rack];
      return { kind: 'gear', rack, gear: r.kind, on: this.gear?.kind !== r.kind };
    }
    const spot = this.nearbySpot();
    if (spot) return { kind: 'visit', spot };
    const horse = this.horseToMount();
    if (horse) return { kind: 'mount', horse };
    const target = this.nearby();
    if (target) return { kind: 'target', id: target };
    return this.herds().some((h) => h.feedable(w.x, w.z)) ? { kind: 'feed' } : null;
  }

  talkTarget() {
    if (this.mode !== 'foot' || this.walker.fall || this.helpless || this.helpUp?.helping || this.horses?.riding || this.shelter) return;
    const who = this.story?.talkable(this);
    if (!who) return;
    const vehicle = this.nearby();
    if (vehicle && this.distanceTo(vehicle) < who.distance) return;
    const pack = this.packNear();
    if (pack && pack.distance < who.distance) return;
    // A gear rack nearer than the person (Wren stands by Gardner's west launch and its skis).
    const rack = this.gearRackNear();
    if (rack !== null) {
      const r = this.gearRacks[rack];
      if (Math.hypot(r.x - this.walker.x, r.z - this.walker.z) < who.distance) return;
    }
    return who;
  }

  interact(scripted = false) {
    if (this.dino) return this.message('Choose Human or Superhero in You → Play as first');
    if (this.paused || this.wanted?.jailed || (this.ejection && !this.ejection.separation)) return;
    if (this.mode === 'passenger') {
      // Riding along through Mesozoic Mountain: a flare out of the window, if there's one to throw.
      if (this.parkAct?.()) return;
      if (scripted || this.confirmExit()) return this.getOut();
      return;
    }
    if (this.mode === 'foot') {
      const a = this.eAction();
      if (!a) return;
      switch (a.kind) {
        case 'chute':
          return this.openChute();
        case 'getOff':
          return this.getOffHorse();
        case 'leaveShelter':
          return this.leaveShelter();
        case 'helpUp':
          return void this.helpUp?.start();
        case 'park':
          return void this.parkAct?.();
        case 'shelter':
          return this.takeShelter(a.at);
        case 'talk':
          return this.onTalk?.(a.id);
        case 'pack':
          return this.strapOn(a.rack);
        case 'gear':
          return this.wearGear(a.on ? a.rack : null);
        case 'extra':
          return this.extraAction?.()?.run();
        case 'lift':
          return this.toggleLiftPanel();
        case 'launch':
          return this.launchOff();
        case 'visit':
          return this.onVisit?.(a.spot);
        case 'suits':
          return this.onSuitStation?.();
        case 'clip':
          return this.clipOn();
        case 'ladder':
          return this.takeLadder();
        case 'mount':
          return this.mountHorse(a.horse);
        case 'feed':
          return this.feedDinosaur();
        case 'target':
          break;
      }
      const target = a.id;
      // Into a vehicle, the jet pack comes off and stays here.
      if (this.jetpack?.worn) this.setPackDown();
      if (target.startsWith('npc:')) return this.takeCar(Number(target.slice(4)));
      if (target.startsWith('officer:')) return this.askOfficer(Number(target.slice(8)));
      if (target.startsWith('ride:')) return this.board(target.slice(5));
      const e = this.byId.get(target)!;
      this.enterVehicle(e.id);
      return;
    } else {
      const e = this.current!;
      const p = e.physics;
      if (this.transfer) return;
      if (!scripted && this.raceCall) return this.raceAct?.();
      // A flare out of the window, at a stray's pen (specs/45-mesozoic-mountain.md#the-round-up).
      if (this.parkAct?.()) return;
      if (!scripted && !this.confirmExit()) return;
      if (!scripted && p instanceof Plane && this.movingExit === 'Eject') {
        if (p.airborne) e.autopilot = { yaw: p.body.yaw, throttle: Math.max(0.7, p.controls.throttle), height: p.body.position.y };
        else this.park(p);
        p.canopyGone = true;
        return this.launchSeat(p.spec, this.modelPoint(e, new V3(...p.spec.eye)), p.body.velocity, p.body.orientation, true);
      }
      // An airplane in the air: jump out (of a cargo plane with its ramp down, out the back).
      if (p instanceof Plane && p.airborne && !p.crashed) return this.jump(e);
      // A cargo plane, stopped with its ramp down: drive the load out.
      if (p instanceof Plane && !p.airborne && Math.abs(p.speed) <= 0.5 && (e.ramp ?? 0) >= 1 && e.cargo && this.unload(e)) return;
      if (p instanceof Plane && !p.crashed && Math.hypot(p.body.velocity.x, p.body.velocity.z) > 0.5) return this.message('Stop before exiting');
      const doors = [-1, 1].map((side) => ({ side, ...this.entryPoint(e.id, side) }));
      // In the water you can always get out: you swim from the door.
      // A floatplane at a dock: out onto the deck on that side, and only into the water if neither side is dry.
      const deep = (door: { x: number; z: number; y: number }) => this.world.ground(door.x, door.z, door.y + 1).y < this.surfaceAt(door.x, door.z) - 1.25;
      const door0 = doors.find((door) => !deep(door)) ?? doors[0];
      const wet = this.cabinFlooded() || deep(door0);
      let exit = wet ? undefined : doors.find((door) => this.standable(door.x, door.z, door.y, e.id));
      // A boat out on the water, upright and slow: stand up on its deck, beside the helm.
      if (!exit && p instanceof Boat && !this.cabinFlooded() && p.body.up.y > 0.7 && Math.hypot(p.body.velocity.x, p.body.velocity.z) <= 4) {
        const { stand } = boatDeck(p.spec);
        this.park(p);
        this.mode = 'foot';
        this.boardDeck(e, stand.x, stand.z);
        this.walker.yaw = p.body.yaw;
        this.center();
        return;
      }
      // Tipped over and stopped: crawl out wherever there's room close by.
      if (!exit && !wet && p.body.up.y < 0.7 && p.body.velocity.length() < 1) exit = this.crawlOut(e);
      // You can always scramble out of a wreck or a burning vehicle, even into the bay.
      if (!exit && ((p instanceof Plane && p.crashed) || wet || e.burning !== undefined || e.burnt)) exit = door0;
      if (!exit) return this.message('Find room to exit');
      const b = p.body;
      const doorWorld = new V3(exit.x, b.position.y, exit.z);
      const velocity = b.pointVelocity(doorWorld);
      const moving = Math.hypot(velocity.x, velocity.z);
      const floor = this.world.ground(exit.x, exit.z, exit.y + 1).y;
      // Out into the water at the door's depth, or onto the ground.
      this.placeWalker({ x: exit.x, z: exit.z, y: wet ? Math.max(floor, Math.min(exit.y - 0.8, this.surfaceAt(exit.x, exit.z) - 1.25)) : floor, yaw: b.yaw }, { swimming: wet });
      // Stepping out of a car still rolling slowly, you set the parking brake, so it stays put on a
      // hill (specs/08-player-and-carjacking.md#getting-out-at-speed); bailing out, it coasts on.
      if (p instanceof Car && moving > exitRules.stepOut) {
        p.driven = false;
        if (p.spec.physical?.rotation) p.clearDriverAids();
        p.controls = { throttle: 0, brake: 0.02, steer: 0, handbrake: false };
      } else this.park(p);
      this.mode = 'foot';
      this.center();
      if (moving > exitRules.stepOut) {
        const out = b.right.scale(exit.side * 1.5);
        this.tumble(velocity.add(out).add(new V3(0, 1.5, 0)));
        this.hurt(0.45 * (moving - 4) ** 2);
      }
      return;
    }
  }

  /** Puts the player directly into parked vehicle `id`, without going through `interact()` or `extraAction()`. */
  enterVehicle(id: string): boolean {
    const e = this.byId.get(id);
    if (!e || this.wanted?.jailed) return false;
    if (this.jetpack?.worn) this.setPackDown();
    this.stowFor(e.spec);
    this.binoculars = 0;
    this.leaveFoot();
    this.mode = id;
    if (e.physics instanceof Car) {
      if (e.physics.spec.physical?.rotation) e.physics.clearDriverAids();
      this.configureDriving(e.physics);
    }
    e.physics.driven = true;
    e.physics.body.wake();
    this.notice = '';
    this.center();
    return true;
  }

  // ---------------------------------------------------------------------------------------
  // Horses (specs/44-horses.md#riding)

  /** The horse E would put you on: the one within reach, unless a vehicle's door is closer. */
  horseToMount(): Horse | null {
    const w = this.walker;
    if (this.mode !== 'foot' || w.swimming || w.airborne || this.helpless || this.horses?.riding) return null;
    const near = this.horses?.near(w.x, w.y, w.z);
    if (!near) return null;
    const door = this.nearby();
    return door && this.distanceTo(door) < near.distance ? null : near.horse;
  }

  /** Swings up onto a horse: weapons go away, and a wild one starts bucking. */
  private mountHorse(horse: Horse) {
    const w = this.walker;
    if (this.jetpack?.worn) this.setPackDown();
    if (w.swing) this.letGo();
    this.dropHeld();
    // A pistol stays in hand; taming takes both, so a wild horse puts it away next step.
    if (!this.armory.stats?.oneHanded) this.armory.select(null);
    this.binoculars = 0;
    if (this.horses!.mount(horse, w)) this.message(`${horse.name} is wild! Press Space again and again to calm ${horse.name}`, 3);
    this.center();
  }

  private getOffHorse() {
    const horses = this.horses!;
    if (!horses.struggle && Math.abs(horses.riding!.speed) > horseRules.getOff) return this.message('Slow down to get off', 1.5);
    horses.dismount(this.walker);
    this.center();
  }

  private rideEnv(): RideEnv {
    return {
      walker: this.walker,
      spacePressed: this.spacePressed,
      bounds: this.layout.bounds,
      surfaceAt: (x, z) => this.surfaceAt(x, z),
      circles: (x, z) => this.movingCircles(x, z),
      hurt: (n) => this.hurt(n),
      thrown: (v) => this.tumble(v, 'flop'),
      message: (text, seconds) => this.message(text, seconds),
    };
  }

  // ---------------------------------------------------------------------------------------
  // Riding along in another player's vehicle

  private board(driver: string) {
    const near = this.rideNear();
    if (!near || near.ride.driver !== driver) return;
    const { ride, seat } = near;
    this.armory.select(null);
    this.binoculars = 0;
    this.passenger = {
      driver,
      name: ride.name,
      model: ride.model,
      seat,
      eye: new V3(),
      position: ride.position,
      orientation: ride.orientation,
      velocity: ride.velocity,
    };
    this.leaveFoot();
    this.mode = 'passenger';
    this.followRide(ride);
    this.center();
    this.message(`Riding with ${ride.name} · E twice while moving`, 3);
  }

  /** Keeps you in your seat as the vehicle goes, moving over if someone who joined first took it. */
  private rideAlong() {
    const p = this.passenger;
    const ride = p && this.rides?.get(p.driver);
    if (p?.model === 'jet' && !ride && this.rides?.ejected?.(p.driver)) {
      this.passenger = null;
      return this.launchSeat(specs.jet, p.eye, p.velocity, p.orientation, false);
    }
    if (!p || !ride || ride.model !== p.model) return this.leaveRide("Your ride's over");
    const me = this.rides?.me;
    const seat = me ? settleSeat(rideSpec(ride), { id: me, seat: p.seat }, ride.aboard) : p.seat < rideSpec(ride).seats ? p.seat : null;
    if (seat === null) {
      this.followRide(ride);
      return this.leaveRide('No seat left', this.seatDoor(ride, p.seat < rideSpec(ride).seats ? p.seat : 0));
    }
    if (p.seat !== seat) this.pendingExit = null;
    p.seat = seat;
    this.followRide(ride);
  }

  /** Brings your seat up to where the vehicle is drawn this frame; the renderer calls it after drawing others. */
  refreshRide() {
    const p = this.passenger;
    const ride = p && this.mode === 'passenger' ? this.rides?.get(p.driver) : undefined;
    if (p && ride && ride.model === p.model && p.seat < rideSpec(ride).seats) this.followRide(ride);
  }

  /** Puts your eye in your seat, and the walker (hidden) under it. */
  private followRide(ride: Ride) {
    const p = this.passenger!;
    const eye = ride.position.add(ride.orientation.rotate(new V3(...seatPoints(rideSpec(ride))[p.seat])));
    Object.assign(p, { eye, name: ride.name, position: ride.position, orientation: ride.orientation, velocity: ride.velocity });
    const f = ride.orientation.rotate(new V3(0, 0, -1));
    this.placeWalker({ x: eye.x, y: eye.y - 1.2, z: eye.z, yaw: Math.atan2(-f.x, -f.z) });
  }

  /** E as a passenger: out of your seat's door (in the air, into free fall), or out of the C-130's open ramp. */
  private getOut() {
    const p = this.passenger;
    const ride = p && this.rides?.get(p.driver);
    if (!p || !ride) return this.leaveRide("Your ride's over");
    const spec = rideSpec(ride);
    if (this.movingExit === 'Eject') return this.ejectPassenger(ride);
    if (ride.airborne) return spec.kind === 'plane' ? this.jumpFrom(ride, p.seat) : this.message('Land before exiting');
    const side = seatPoints(spec)[p.seat][0] < 0 ? -1 : 1;
    this.leaveRide('', this.seatDoor(ride, p.seat));
    const moving = Math.hypot(ride.velocity.x, ride.velocity.z);
    if (moving > exitRules.stepOut) {
      const out = ride.orientation.rotate(new V3(side * 1.5, 0, 0));
      this.tumble(ride.velocity.add(out).add(new V3(0, 1.5, 0)));
      this.hurt(0.45 * (moving - 4) ** 2);
    }
  }

  /**
   * Back on foot: at `at` (a door) or where your seat was, on the ground, swimming in deep
   * water, or falling if the seat was up in the air.
   */
  private leaveRide(notice: string, at?: V3) {
    const w = this.walker;
    const velocity = this.passenger?.velocity ?? new V3();
    const x = at?.x ?? w.x,
      z = at?.z ?? w.z;
    const top = (at?.y ?? w.y) + 1.5;
    const floor = this.world.ground(x, z, top).y;
    const surface = this.surfaceAt(x, z);
    const high = !at && w.y > Math.max(floor, surface) + 3;
    const wet = !high && floor < surface - 1.25;
    this.placeWalker(
      { x, z, y: high ? w.y : wet ? surface - 1.25 : floor },
      { vy: high ? velocity.y : 0, airborne: high, swimming: wet, fall: high ? { vx: velocity.x, vz: velocity.z, opened: false, open: 0, held: true } : null },
    );
    this.passenger = null;
    this.mode = 'foot';
    this.center();
    if (notice) this.message(notice);
  }

  /** Out of another player's aircraft in flight, in free fall: out the C-130's open ramp, or your seat's door. */
  private jumpFrom(ride: Ride, seat: number) {
    const spec = rideSpec(ride);
    let local: V3;
    if (spec.kind === 'plane' && spec.hold && ride.ramp >= 1) local = new V3(0, spec.hold.floor - 1.5, spec.hold.back + 3);
    else {
      const [x, y, z] = seatPoints(spec)[seat];
      const half = spec.kind !== 'plane' ? spec.width / 2 : (spec.fuselageRadius ?? 0.9);
      local = new V3((x < 0 ? -1 : 1) * (half + 1.5), y - 0.5, z);
    }
    this.passenger = null;
    this.freeFall(ride.position.add(ride.orientation.rotate(local)), ride.velocity);
  }

  private ejectPassenger(ride: Ride) {
    const eye = ride.position.add(ride.orientation.rotate(new V3(...seatPoints(rideSpec(ride))[this.passenger!.seat])));
    this.passenger = null;
    this.launchSeat(specs.jet, eye, ride.velocity, ride.orientation, false);
  }

  private launchSeat(jet: PlaneSpec, origin: V3, velocity: V3, orientation: Quat, pilot: boolean) {
    const forward = orientation.rotate(new V3(0, 0, -1));
    this.firstPerson = false;
    this.freeFall(origin, velocity.add(orientation.rotate(new V3(0, 24, 0))), Math.atan2(-forward.x, -forward.z));
    this.walker.fall!.seat = { age: 0, drogue: false, origin, velocity, orientation, jet, pilot };
    this.message('Ejecting! · Automatic parachute', 0.6);
  }

  /** The player in free fall from `at`, carried along at `velocity`. */
  private freeFall(at: V3, velocity: V3, yaw = this.walker.yaw) {
    this.placeWalker({ x: at.x, y: at.y, z: at.z, yaw }, { vy: velocity.y, airborne: true, fall: { vx: velocity.x, vz: velocity.z, opened: false, open: 0, held: true } });
    this.mode = 'foot';
    this.center();
    this.message('Free fall · E opens the parachute', 3);
  }

  /**
   * Out of the pilot's seat of a cargo plane in flight and into her hold, at `at` in her own frame,
   * facing the ramp; she's put at `from`, straight and level, and flies on by herself (specs/63-fire-season.md#smokejumpers).
   */
  toHold(from: { x: number; y: number; z: number; yaw: number; speed: number }, at: { x: number; z: number }, throttle: number) {
    const e = this.current;
    const p = e?.physics;
    if (!e || !(p instanceof Plane) || e.spec.kind !== 'plane' || !e.spec.hold || !e.spec.ramp || !p.airborne || p.crashed) return false;
    const b = p.body;
    b.position = new V3(from.x, from.y, from.z);
    b.orientation = Quat.fromYawPitchRoll(from.yaw);
    b.velocity = new V3(-Math.sin(from.yaw), 0, -Math.cos(from.yaw)).scale(from.speed);
    b.angular = new V3();
    p.engine = throttle;
    e.autopilot = { yaw: from.yaw, throttle, height: from.y };
    this.armory.select(null);
    this.binoculars = 0;
    this.inHold = e.id;
    this.mode = 'foot';
    this.placeWalker({ x: from.x, y: from.y, z: from.z, yaw: from.yaw + Math.PI }, { hold: { plane: e.id, turned: from.yaw, ...at, open: false, shoved: false, others: [] } });
    this.center();
    this.standInHold(e);
    return true;
  }

  /** The airplane whose hold you were last in: there may be others in it still. */
  private inHold: string | null = null;

  /** Where you are in a cargo plane's hold, while you're on your feet in one. */
  get hold() {
    return this.mode === 'foot' ? (this.walker.hold ?? null) : null;
  }

  /** The airplane you're on your feet in, and how far down her ramp is. */
  get holdPlane() {
    const e = this.hold && this.byId.get(this.hold.plane);
    return e && e.physics instanceof Plane ? { plane: e.physics, ramp: e.ramp ?? 0 } : null;
  }

  /** A place on the floor of that hold, or down its ramp, in the world now; how she's moving and heading; and where the ramp ends, and how far it's down. */
  holdPoint(x: number, z: number) {
    const e = this.inHold ? this.byId.get(this.inHold) : undefined;
    if (!e || !(e.physics instanceof Plane) || !e.physics.airborne || e.spec.kind !== 'plane' || !e.spec.hold || !e.spec.ramp) return null;
    const { x: wx, y, z: wz } = this.modelPoint(e, new V3(x, holdFloor(e.spec, z), z));
    const v = e.physics.body.velocity;
    return { x: wx, y, z: wz, vx: v.x, vy: v.y, vz: v.z, yaw: e.physics.body.yaw, ramp: e.ramp ?? 0, end: rampEnd(e.spec) };
  }

  /** The view over your shoulder in the hold, looking along `yaw` and `pitch`: no farther back than its walls, floor and roof. */
  holdView(yaw: number, pitch: number) {
    const h = this.hold;
    const e = h && this.byId.get(h.plane);
    if (!e || e.spec.kind !== 'plane' || !e.spec.hold) return null;
    const { front, width } = e.spec.hold;
    const V = holdRules.view;
    const floor = holdFloor(e.spec, h.z);
    const head = new V3(h.x, floor + V.head, h.z);
    const a = yaw - h.turned,
      tip = V.down - pitch * 0.65;
    const side = width / 2 - V.wall;
    const eye = new V3(
      clamp(h.x + Math.sin(a) * V.back * Math.cos(tip), -side, side),
      clamp(head.y + V.back * Math.sin(tip), floor + 0.5, V.roof),
      Math.max(front + V.wall, h.z + Math.cos(a) * V.back * Math.cos(tip)),
    );
    return { eye: this.modelPoint(e, eye), focus: this.modelPoint(e, head) };
  }

  /** Puts you where you stand in her, as she flies. */
  private standInHold(e: VehicleEntry) {
    const w = this.walker,
      h = w.hold!;
    const at = this.holdPoint(h.x, h.z)!;
    w.yaw += Math.atan2(Math.sin(at.yaw - h.turned), Math.cos(at.yaw - h.turned));
    h.turned = e.physics.body.yaw;
    Object.assign(w, { x: at.x, y: at.y, z: at.z });
  }

  /** On your feet in the hold: WASD walks you about, Shift faster, and off the end of the ramp you fall free. */
  private walkHold(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      h = w.hold!;
    const e = this.byId.get(h.plane);
    const spec = e?.spec;
    if (!e || spec?.kind !== 'plane' || !this.holdPoint(h.x, h.z)) {
      w.hold = null;
      return;
    }
    const R = holdRules;
    const ahead = this.ahead(keys),
      right = this.sideways(keys);
    const pace = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? R.run : R.walk) / Math.max(1, Math.hypot(ahead, right));
    const turned = w.yaw - h.turned;
    const sn = Math.sin(turned),
      cs = Math.cos(turned);
    const vx = h.shoved ? -h.x : (-sn * ahead + cs * right) * pace,
      vz = h.shoved ? R.shove : (-cs * ahead - sn * right) * pace;
    const was = { x: h.x, z: h.z };
    const out = holdStep(h, spec, vx, vz, dt);
    this.standInHold(e);
    const gone = { x: (h.x - was.x) / (dt || 1), z: (h.z - was.z) / (dt || 1) };
    w.speed = Math.hypot(gone.x, gone.z);
    w.forward = -sn * gone.x - cs * gone.z;
    w.side = cs * gone.x - sn * gone.z;
    if (!out) return;
    w.hold = null;
    this.freeFall(this.modelPoint(e, new V3(h.x, holdFloor(spec, h.z) - 0.4, h.z + 0.4)), e.physics.body.velocity, w.yaw);
  }

  /** Whether you're in free fall or under your parachute. */
  get falling() {
    return this.mode === 'foot' && this.walker.fall !== null;
  }

  /** How high your feet are over what you'd land on (ground, a roof or water), m: the HUD's height while skydiving. */
  heightOverLanding() {
    const w = this.walker;
    return w.y - Math.max(this.onFoot.ground(w.x, w.z, w.y + 2).y, this.surfaceAt(w.x, w.z) - 0.5);
  }

  /** Opens the parachute in free fall. */
  private openChute() {
    const w = this.walker;
    // In the launch's arc: out of it, under the canopy.
    if (w.launch) {
      w.fall = { vx: w.launch.vx, vz: w.launch.vz, opened: false, open: 0, held: true, aim: w.launch.arc?.landing ?? this.meadow() };
      w.launch = null;
    }
    const f = this.walker.fall;
    if (!f || f.opened) return;
    f.opened = true;
    this.message('Parachute · A/D turn · W dive · S flare', 3);
  }

  /** Takes an NPC car out of traffic and puts the player at the wheel. */
  private takeCar(id: number) {
    const entry = this.seizeCar(id);
    if (!entry) return;
    this.stowFor(entry.spec);
    this.binoculars = 0;
    this.leaveFoot();
    this.mode = entry.id;
    this.center();
    this.message("Hey, that's my car!");
    this.offense('carjacking');
  }

  /** Takes an NPC car out of traffic as a real one (its driver jumps out), without getting in. */
  private seizeCar(id: number): VehicleEntry | undefined {
    const pose = this.npcs?.takeCar?.(id);
    if (!pose) return;
    const spec = specs[pose.style];
    const physics = new Car(spec);
    this.configureDriving(physics);
    physics.place(this.world, pose.x, pose.z, pose.yaw, pose.y === undefined ? 1e4 : pose.y + 1.5);
    physics.body.wake();
    physics.body.velocity = physics.body.forward.scale(pose.speed);
    physics.driven = true;
    const entry: VehicleEntry = {
      id: 'taken-' + ++this.takenCount,
      model: pose.style,
      spec,
      spot: { id: '', model: pose.style, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw },
      physics,
      complete: false,
      paint: pose.paint,
      taken: true,
      npc: id,
      condition: 100,
      dents: [],
    };
    entry.spot.id = entry.id;
    // Keep only a handful of taken cars around: clear out the farthest one nobody is in.
    const taken = this.vehicles.filter((v) => v.taken && v.id !== this.mode && !this.riding(v));
    if (this.vehicles.filter((v) => v.taken).length >= takenLimit && taken.length) {
      const me = this.active;
      const far = (v: VehicleEntry) => Math.hypot(v.physics.body.position.x - me.x, v.physics.body.position.z - me.z);
      this.removeVehicle(taken.reduce((a, b) => (far(b) > far(a) ? b : a)));
    }
    this.vehicles.push(entry);
    this.byId.set(entry.id, entry);
    return entry;
  }

  /** Something a cop may have seen you do (never in a match). */
  offense(what: Offense) {
    if (this.inMatch) return;
    this.wanted?.report(what, this);
  }

  /** How often you've sounded your horn or bell: a password, for one (specs/42-jobs.md#regulars). */
  honks = 0;

  /** You sounded your horn or bell: on the story's business, the police may let you off (specs/32-wanted.md#official-mayoral-business). */
  honked() {
    if (!this.current || this.inMatch) return;
    this.honks++;
    this.wanted?.honk(this);
  }

  private removeVehicle(e: VehicleEntry) {
    const i = this.vehicles.indexOf(e);
    if (i >= 0) this.vehicles.splice(i, 1);
    this.byId.delete(e.id);
  }

  /**
   * Out of vehicle `id` at once, beside it, with `notice`: someone else got it first in the
   * shared town (specs/31-multiplayer.md#vehicles-everyone-shares). False if you aren't driving it.
   */
  putOut(id: string, notice: string): boolean {
    const e = this.current;
    if (!e || e.id !== id) return false;
    const door = this.entryPoint(e.id, -1);
    this.place({ x: door.x, z: door.z, yaw: e.physics.body.yaw });
    // On the ground by the door, not on a bridge or roof above it.
    this.walker.y = this.world.ground(door.x, door.z, door.y + 1).y;
    this.message(notice);
    return true;
  }

  /**
   * The shared town gave the traffic car `npc` you took to someone else first: out of your copy
   * of it if you're in it, and it goes (specs/31-multiplayer.md#one-town-for-everyone).
   */
  lostCar(npc: number, notice: string) {
    const e = this.vehicles.find((v) => v.taken && v.npc === npc);
    if (!e) return;
    this.putOut(e.id, notice);
    if (!this.riding(e)) this.removeVehicle(e);
  }

  /** Town vehicles another player is driving: set aside here until they leave them. */
  private readonly elsewhere = new Map<string, VehicleEntry>();

  /** Another player drives vehicle `id`: its copy here goes until they leave it. False if it's yours now. */
  driveElsewhere(id: string) {
    const e = this.byId.get(id) ?? this.wakeShared(id);
    // Riding along in theirs, the copy here goes too: one vehicle on screen, not two.
    if (!e || e === this.current || e.aboard || e.cargo) return false;
    this.removeVehicle(e);
    this.elsewhere.set(id, e);
    return true;
  }

  /** Vehicles kept back until they're earned (Mesozoic Mountain's Apache). */
  private readonly locked = new Map<string, VehicleEntry>();

  /** Keeps vehicle `id` out of the world, or brings it back. */
  lock(id: string, away: boolean) {
    const e = away ? this.byId.get(id) : this.locked.get(id);
    if (!e || e === this.current) return;
    if (away) {
      this.removeVehicle(e);
      this.locked.set(id, e);
    } else {
      this.locked.delete(id);
      this.addVehicle(e);
    }
  }

  /** Vehicle `id` was left at `at` (its model's position and rotation): here it comes back, there. */
  leftElsewhere(id: string, at?: readonly number[], trailer?: [number, number, number]) {
    // A parked car still scenery here: made real where it was left, if it was moved.
    const e = this.elsewhere.get(id) ?? this.byId.get(id) ?? (at ? this.wakeShared(id) : undefined);
    if (!e || e === this.current) return;
    const returning = this.elsewhere.delete(id);
    if (returning) this.addVehicle(e);
    // The network pose has no tire state. Reconstruct it at the next physics
    // step only on a handoff or a teleport, never on a repeated snapshot.
    const car = e.physics instanceof Car && e.physics.spec.physical?.rotation ? e.physics : undefined;
    if (returning) car?.seedWheelRates();
    if (!at) return;
    const b = e.physics.body;
    const q = new Quat(at[3], at[4], at[5], at[6]);
    // The model's origin is on the ground below the center of gravity.
    const up = q.rotate(new V3(0, 1, 0));
    const p = new V3(at[0], at[1], at[2]).add(up.scale(e.physics.cgHeight));
    if (!(car && returning) && !trailer && b.position.sub(p).length() < 0.05) return;
    if (!returning) car?.seedWheelRates();
    b.position = p;
    b.orientation = q;
    if (e.physics instanceof Car && e.physics.trailer) e.physics.trailer.restore(trailer);
    b.velocity = new V3();
    b.angular = new V3();
  }

  /**
   * One of the town's own vehicles, shared in a lobby: the fleet's, and the parked cars (the
   * same spots on every device); not your own car, nor one taken from traffic.
   */
  isTownVehicle(e: VehicleEntry) {
    if (e.parked !== undefined) return true;
    return e.id !== this.layout.yours && !e.taken && !e.pursuer && this.layout.vehicles.some((v) => v.id === e.id);
  }

  /** A vehicle of your own, kept for others where you leave it (`ow` in your pose): your car, or one you took from traffic. */
  isOwnVehicle(e: VehicleEntry) {
    return e.parked === undefined && (e.id === this.layout.yours || e.taken);
  }

  /** The parked car `id` names ('parked-N') made real here, for another player's taking or leaving it. */
  private wakeShared(id: string) {
    const n = /^parked-(\d+)$/.exec(id);
    const spot = n ? this.parked.find((p) => p.id === Number(n[1])) : undefined;
    return spot && !this.parkedAway.has(spot.id) ? this.wakeParked(spot) : undefined;
  }

  /** Every vehicle's id, those set aside included. */
  allVehicleIds() {
    return [...this.byId.keys(), ...this.elsewhere.keys()];
  }

  /** Is vehicle `id` set aside for another player? */
  isElsewhere(id: string) {
    return this.elsewhere.has(id);
  }

  /** Parks a vehicle at `spot` that the fleet doesn't hold: winter's snowmobiles. Null if its id is taken. */
  parkExtra(spot: ParkingSpot, spec?: CarSpec): VehicleEntry | null {
    if (this.byId.has(spot.id) || this.elsewhere.has(spot.id)) return null;
    const e = this.build(spot, spec);
    this.addVehicle(e);
    return e;
  }

  /** A vehicle that isn't one of the fleet's, such as a police cruiser in a chase. */
  addVehicle(e: VehicleEntry) {
    if (!e.pursuer && !e.mission && e.physics instanceof Car) this.configureDriving(e.physics);
    this.vehicles.push(e);
    this.byId.set(e.id, e);
  }

  dropVehicle(e: VehicleEntry) {
    this.removeVehicle(e);
  }

  /**
   * Any car, truck or bike, with you at the wheel, at the first of `spots` with room for it
   * (specs/83-ridge-lap-times.md#any-vehicle-in-the-pit-lane). It's yours as a taken car is, so
   * it goes once you've left it behind; the one you had before goes now.
   */
  takeOut(model: ModelId, spots: readonly { x: number; y: number; z: number; yaw: number }[]): boolean {
    const no = this.travelBlocked(), spec = specs[model];
    if (no !== null) {
      if (no) this.message(no);
      return false;
    }
    if (spec.kind !== 'car') return false;
    const old = this.lent && this.byId.get(this.lent);
    const probe = new Car(spec);
    const spot = spots.find((s) => {
      probe.place(this.world, s.x, s.z, s.yaw, s.y + 1.5);
      return !this.vehicles.some((v) => v !== old && Vehicle.touches(probe, v.physics)) && !this.others?.obstacles(s.x, s.z, 21).some((o) => Vehicle.touches(probe, o));
    });
    if (!spot) {
      this.message(`No room for the ${spec.name} here`);
      return false;
    }
    if (this.mode !== 'foot' && !this.travel(spot)) return false;
    if (old) this.removeVehicle(old);
    const e = this.parkExtra({ id: 'lent-' + ++this.takenCount, model, x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw })!;
    e.taken = true;
    this.lent = e.id;
    return this.enterVehicle(e.id);
  }

  /** Sends a vehicle home now, wherever you are: a taken car back to traffic, others to their spot. */
  goHome(e: VehicleEntry) {
    if (e.taken || e.pursuer || e.mission) return this.removeVehicle(e);
    const at = this.resetSpot(e);
    if (!at) return;
    this.restore(e, at);
    this.park(e.physics);
  }

  /**
   * Fetches a parked vehicle back to its spot, repaired, so it's waiting there: a time trial's
   * car (specs/46-activities-tab.md#going-there). Not the one you're in, nor in a shared town,
   * where vehicles stay where they're left.
   */
  bringHome(id: string) {
    const e = this.byId.get(id);
    if (!e || this.shared || e.id === this.mode || this.riding(e) || !this.awayFromHome(e)) return;
    this.goHome(e);
  }

  /**
   * A flight challenge's start (specs/43-flight-challenges.md#starting): you in the aircraft
   * `id`, repaired, set down at the start at rest, or with `y` given, flying level at `speed`
   * toward `yaw`. From another vehicle you're popped out first, as for fast travel. False, with
   * a message, wherever fast travel isn't allowed.
   */
  /** The aircraft you fly, for a flight challenge: its center, on the ground or crashed, its sink and ground speed (m/s). */
  get craft() {
    const j = this.jetpack;
    if (j?.worn && this.mode === 'foot') {
      const w = this.walker;
      const v = w.jet?.velocity;
      return { id: 'jetpack', x: w.x, y: w.y, z: w.z, onGround: !w.jet && !w.airborne, crashed: w.tumble !== null || w.getUp < 1 || this.knockedOut > 0, sink: this.sinkBefore, speed: v ? Math.hypot(v.x, v.z) : w.speed };
    }
    const e = this.current;
    const p = e?.physics;
    if (!e || !(p instanceof Plane || p instanceof Boat) || this.mode !== e.id) return null;
    const b = p.body;
    const speed = Math.hypot(b.velocity.x, b.velocity.z);
    const at = { id: e.id, x: b.position.x, y: b.position.y, z: b.position.z, speed };
    // A boat's crash is going over (specs/47-speedboat-challenges.md#the-sugar).
    if (p instanceof Boat) return { ...at, onGround: false, crashed: b.up.y < 0.4, sink: 0, velocity: { x: b.velocity.x, y: b.velocity.y, z: b.velocity.z } };
    return { ...at, onGround: p.onGround, crashed: p.crashed, sink: this.sinkBefore };
  }

  /** How fast your aircraft was sinking before this frame's physics, m/s (what a touchdown is judged by). */
  private sinkBefore = 0;

  startFlight(id: string, start: { x: number; z: number; yaw: number; y?: number; speed?: number; throttle?: number }) {
    if (id === 'jetpack') return this.startJetpack(start);
    const e = this.byId.get(id);
    if (!e || !(e.physics instanceof Plane || e.physics instanceof Boat)) return false;
    if (this.inMatch) return this.message('Not during a match'), false;
    if (this.wanted?.jailed) return this.message('Not from in here'), false;
    if (this.wanted && this.wanted.state !== 'clear') return this.message('Not with the police after you'), false;
    if (this.knockedOut > 0 || this.transfer || this.grabbed) return false;
    if (this.mode !== 'foot' && this.current !== e) this.travel(start);
    // Off a horse, and the jet pack set down, before boarding.
    this.horses?.release();
    if (this.mode === 'foot' && this.jetpack?.worn) this.setPackDown();
    const p = e.physics;
    this.pendingExit = null;
    this.restore(e, start);
    p.place(this.world, start.x, start.z, start.yaw);
    if (p instanceof Boat) p.controls = { throttle: 0, steer: 0, sail: 0, motor: false };
    else if (start.y !== undefined) {
      const b = p.body;
      b.position = new V3(start.x, start.y, start.z);
      // Wings level: set down first, it has the tilt of the hillside under it.
      b.orientation = Quat.fromYawPitchRoll(start.yaw);
      b.velocity = new V3(-Math.sin(start.yaw), 0, -Math.cos(start.yaw)).scale(start.speed ?? 0);
      b.angular = new V3();
      p.airborne = true;
      p.landed = false;
      // A powered aircraft flies on at cruise power, a gyrocopter's rotor already turning.
      if (p.spec.thrust > 0) p.engine = p.controls.throttle = start.throttle ?? flightStartRules.cruise;
      if (p instanceof Gyro) p.rotor = 1;
      // The yoke centered and trimmed to hold the start's speed in level flight.
      const speed = Math.max(start.speed ?? 0, p.stallSpeed / Math.sqrt(p.densityRatio));
      const lift = (p.spec.mass * gravity) / (p.dynamicPressure(speed) * p.spec.wingArea);
      this.yokeFor = e;
      this.centerYoke();
      this.trim = clamp(p.pitchFor(p.angleFor(lift)), -yokeRules.maxTrim, yokeRules.maxTrim);
    }
    e.autopilot = undefined;
    e.orbit = undefined;
    this.armory.select(null);
    this.binoculars = 0;
    this.leaveFoot();
    this.mode = id;
    p.driven = true;
    p.body.wake();
    this.center();
    this.notice = '';
    return true;
  }

  /** Why fast travel isn't allowed now ('' with nothing to say, knocked out), or null if it is. */
  travelBlocked(): string | null {
    if (this.inMatch) return 'Not during a match';
    if (this.wanted?.jailed) return 'Not from in here';
    if (this.wanted && this.wanted.state !== 'clear') return 'Not with the police after you';
    if (this.knockedOut > 0) return '';
    if (this.grabbed) return 'Not while you’re being held';
    // Mid-way into or out of the C-130's hold: let the car finish rolling first.
    if (this.transfer) return 'Wait a moment';
    return null;
  }

  /**
   * Fast travel: on foot to `place`. From a vehicle (or a friend's seat) you're popped out
   * first, leaving it parked where it is; an airplane in flight flies on empty, as after a bail-out.
   * False, with why, if you can't go.
   */
  travel(place: { x: number; z: number; yaw: number }) {
    const no = this.travelBlocked();
    if (no !== null) {
      if (no) this.message(no);
      return false;
    }
    const e = this.current;
    const p = e?.physics;
    if (e && p instanceof Plane && p.airborne && !p.crashed)
      e.autopilot = { yaw: p.body.yaw, throttle: Math.max(0.7, p.controls.throttle), height: p.body.position.y };
    // The jet pack stays where you were.
    if (this.mode === 'foot' && this.jetpack?.worn) this.setPackDown();
    // In the middle of a story fight, your armed car comes along, parked beside you.
    const ride = this.story?.ride?.(this);
    this.place(place);
    this.notice = '';
    if (ride && !this.riding(ride)) {
      const at = ride.physics.body.position;
      if (Math.hypot(at.x - place.x, at.z - place.z) > 30) {
        const spot = this.besideYou(ride.spec);
        if (spot) {
          ride.physics.place(this.world, spot.x, spot.z, spot.yaw, spot.y + 1.5);
          ride.physics.body.wake();
          this.park(ride.physics);
          this.message(`Your ${ride.spec.name} came along.`, 2);
        }
      }
    }
    return true;
  }

  reset() {
    this.pendingExit = null;
    if (this.paused || this.knockedOut > 0 || this.wanted?.jailed || this.grabbed) return;
    if (this.mode === 'passenger') return this.message('Get out first');
    const e = this.current;
    if (!e) {
      if (!this.resetWalker()) this.message('Starting sidewalk occupied');
      return;
    }
    const at = this.resetSpot(e);
    if (!at) return this.message('Parking spot occupied');
    this.wash.cancel();
    this.restore(e, at);
    this.notice = '';
    this.center();
  }

  /**
   * Sets the car, truck or bike you're driving down at rest at (x, z) facing `yaw`, keeping
   * its damage: a time trial's Race again (specs/24-activities.md). False, with a message, if
   * it's wrecked or flooded or another vehicle stands there.
   */
  placeVehicle(x: number, z: number, yaw: number) {
    const e = this.current;
    const p = this.car;
    if (this.paused || !e || !p || this.mode === 'passenger') return false;
    if (p.flooded || e.condition <= 0) {
      this.message('Tow the car back first · Delete');
      return false;
    }
    if (this.occupied(e, x, z)) {
      this.message('The start gate is blocked');
      return false;
    }
    this.wash.cancel();
    p.resetState();
    p.place(this.world, x, z, yaw);
    p.body.wake();
    this.center();
    return true;
  }

  /** You at the wheel of the car or truck `id`, repaired and at rest at `at`, facing its way (specs/63-fire-season.md#first-smoke). */
  startDrive(id: string, at: { x: number; z: number; yaw: number }) {
    const e = this.byId.get(id);
    if (!e || !(e.physics instanceof Car) || this.travelBlocked() !== null) return false;
    const spot = this.resetSpot(e, at);
    if (!spot) return false;
    if (this.mode !== 'foot' && this.current !== e) this.travel(at);
    this.horses?.release();
    this.restore(e, spot);
    e.physics.place(this.world, spot.x, spot.z, at.yaw);
    return this.enterVehicle(id);
  }

  /** Sets a vehicle down at (or beside) its spot, repaired, at rest. */
  private restore(e: VehicleEntry, at: { x: number; z: number }) {
    const p = e.physics;
    p.resetState();
    p.place(this.world, at.x, at.z, e.spot.yaw, e.spot.y === undefined ? 1e4 : e.spot.y + 1.5);
    p.body.wake();
    e.complete = false;
    e.crashHurt = false;
    e.condition = 100;
    e.burning = undefined;
    e.burnt = false;
    e.crushed = false;
    e.dents.length = 0;
    if (p instanceof Car || p instanceof Boat) p.power = 1;
  }

  /** R in a capsized boat: back upright where it floats, facing the way it was heading. */
  rightBoat() {
    const p = this.boat;
    if (this.paused || !p || this.mode === 'passenger' || p.body.up.y > 0.6) return false;
    const b = p.body;
    p.place(this.world, b.position.x, b.position.z, b.yaw);
    p.body.wake();
    this.message('Back upright', 1.5);
    return true;
  }

  /** R in a car, truck or bike on its side or roof: back on its wheels where it lies, facing the way it was. */
  rightCar() {
    const p = this.car;
    if (this.paused || !p || this.mode === 'passenger' || p.body.up.y > 0.6) return false;
    const b = p.body;
    p.place(this.world, b.position.x, b.position.z, b.yaw);
    p.body.wake();
    this.message('Back on its wheels', 1.5);
    return true;
  }

  // ---------------------------------------------------------------------------------------
  // Going home, and your car

  /** Where the player looks from, and which way. */
  private viewpoint() {
    if (this.eye) return this.eye;
    const a = this.active;
    const yaw = a.yaw + (this.mode === 'foot' ? 0 : this.lookYaw);
    return { x: a.x, y: a.y + 1.6, z: a.z, dx: -Math.sin(yaw), dz: -Math.cos(yaw) };
  }

  /** True when you couldn't see a vehicle-sized thing at this point. */
  private hidden(eye: { x: number; y: number; z: number; dx: number; dz: number }, x: number, y: number, z: number) {
    const dx = x - eye.x,
      dz = z - eye.z;
    const d = Math.hypot(dx, dz);
    if (d < homeRules.near) return false;
    if (d >= homeRules.far) return true;
    if ((dx * eye.dx + dz * eye.dz) / d < Math.cos(homeRules.angle)) return true;
    // Behind a hill or a building?
    return !this.canSee(eye, { x, y: y + 1, z });
  }

  /** True when nothing (a hill or a building) stands between two points, checked every `step` m. */
  canSee(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, step = homeRules.step) {
    const dx = to.x - from.x,
      dz = to.z - from.z;
    const d = Math.hypot(dx, dz);
    for (let s = step; s < d - step; s += step) {
      const t = s / d;
      const px = from.x + dx * t,
        pz = from.z + dz * t,
        py = from.y + (to.y - from.y) * t;
      if (this.world.ground(px, pz, 1e4).y > py) return false;
      if (this.world.solid(px, pz, 0.3, py - 0.3, py + 0.3)) return false;
    }
    return true;
  }

  private spotHidden(eye: ReturnType<Simulation['viewpoint']>, s: ParkingSpot) {
    return this.hidden(eye, s.x, s.y ?? this.world.ground(s.x, s.z, 1e4).y, s.z);
  }

  /** Away from its spot, turned, tipped, wrecked, sunk or hurt. */
  private awayFromHome(e: VehicleEntry) {
    const p = e.physics;
    const b = p.body,
      s = e.spot;
    if (Math.hypot(b.position.x - s.x, b.position.z - s.z) > homeRules.moved) return true;
    const turn = Math.atan2(Math.sin(b.yaw - s.yaw), Math.cos(b.yaw - s.yaw));
    if (Math.abs(turn) > homeRules.turned || b.up.y < 0.7 || e.condition < 100) return true;
    return p instanceof Plane ? p.crashed : p instanceof Car && p.flooded;
  }

  /** Once a second: vehicles you can't see go home; taken cars go back to traffic. */
  private sendHome(dt: number) {
    this.homeTimer -= dt;
    if (this.homeTimer > 0) return;
    this.homeTimer = homeRules.interval;
    const eye = this.viewpoint();
    // The camera can lag a teleport by a frame, so stay clear of the player too.
    const me = this.active;
    const far = (x: number, z: number) => Math.hypot(x - me.x, z - me.z) >= homeRules.near;
    for (const e of [...this.vehicles]) {
      if (e.id === this.mode || this.riding(e) || e.pursuer || e.mission || this.recorded.has(e.id)) continue;
      if (!e.taken && !this.awayFromHome(e)) continue;
      const b = e.physics.body.position;
      if (!far(b.x, b.z) || !this.hidden(eye, b.x, b.y, b.z)) continue;
      if (e.taken) {
        this.removeVehicle(e);
        continue;
      }
      if (!far(e.spot.x, e.spot.z) || !this.spotHidden(eye, e.spot)) continue;
      const at = this.resetSpot(e);
      if (!at) continue;
      this.restore(e, at);
      this.park(e.physics);
      if (e.loadout?.weapon) e.loadout.ammo = mountStats[e.loadout.weapon].ammo;
    }
    for (const spot of [...this.awaiting]) {
      if (!far(spot.x, spot.z) || !this.spotHidden(eye, spot)) continue;
      const e = this.build(spot);
      const at = this.resetSpot(e);
      if (!at) continue;
      if (at !== spot) this.restore(e, at), this.park(e.physics);
      this.awaiting.splice(this.awaiting.indexOf(spot), 1);
      this.vehicles.push(e);
      this.byId.set(e.id, e);
    }
  }

  // ---------------------------------------------------------------------------------------
  // The cargo plane: its ramp, and vehicles riding in its hold

  /** True while a vehicle rides in a hold or rolls up or down a ramp: no physics, no bumps. */
  riding(e: VehicleEntry) {
    return Boolean(e.aboard) || this.transfer?.car === e;
  }

  /** L in a police cruiser: lights and siren on or off. */
  toggleSiren() {
    const c = this.current;
    if (this.paused || !c || c.spec.kind !== 'car' || (c.spec.style !== 'police' && !c.spec.lightBar)) return;
    c.siren = !c.siren;
    // The snowplow's and the school bus's are only lights (specs/10-sound.md#horns-and-sirens).
    this.message(`${sirenOf(c.spec.style) ? 'Lights and siren' : 'Lights'} ${c.siren ? 'on' : 'off'}`, 1.5);
  }

  /** At the AC-130's gun, the airplane circling on its own (specs/39-military-vehicles.md#the-ac-130). */
  get gunner() {
    return Boolean(this.current?.orbit && this.mode === this.current.id);
  }

  /** K in the AC-130 in flight: to the gunner's seat (it circles left around a point off the left wing), or back to flying. */
  toggleGunner() {
    const c = this.current;
    const p = this.plane;
    if (this.paused || !c || !p || c.spec.kind !== 'plane' || c.spec.gun?.weapon !== 'howitzer') return;
    if (c.orbit) {
      c.orbit = undefined;
      this.lookYaw = 0;
      this.lookPitch = 0;
      return this.message('Flying', 1.5);
    }
    if (!p.airborne || p.crashed) return this.message('Take off first', 2);
    const b = p.body;
    const left = b.orientation.rotate(new V3(-1, 0, 0));
    const flat = Math.hypot(left.x, left.z) || 1;
    // A circle it can hold banked gently at the speed it's going (at least 75 m/s).
    const speed = Math.max(gunshipRules.speed, Math.hypot(b.velocity.x, b.velocity.z));
    const radius = clamp((speed * speed) / (gravity * Math.tan(gunshipRules.bank)), gunshipRules.radius[0], gunshipRules.radius[1]);
    c.orbit = { x: b.position.x + (left.x / flat) * radius, z: b.position.z + (left.z / flat) * radius, radius, height: b.position.y, speed, throttle: p.controls.throttle };
    this.lookYaw = 0;
    this.lookPitch = gunshipRules.lookDown;
    this.message('Gunner · K to fly', 2);
  }

  /** The circle around the orbit's middle, left wing in, at its height: the gunship's pylon turn. */
  private flyOrbit(e: VehicleEntry, p: Plane) {
    const o = e.orbit!;
    const b = p.body;
    const rx = b.position.x - o.x,
      rz = b.position.z - o.z;
    const r = Math.hypot(rx, rz) || 1;
    // Along the circle (the middle to the left), drawn back in toward it when off it.
    const out = clamp(((r - o.radius) / o.radius) * 3, -0.6, 0.6);
    const dx = rz / r - (rx / r) * out,
      dz = -rx / r - (rz / r) * out;
    const pitch = clamp(0.05 + (o.height - b.position.y) * 0.01 - b.velocity.y * 0.03, -0.2, 0.25);
    const l = Math.hypot(dx, dz) || 1;
    const aim = new V3((dx / l) * Math.cos(pitch), Math.sin(pitch), (dz / l) * Math.cos(pitch));
    // The throttle holds the speed it came in at.
    o.throttle = clamp(o.throttle + (o.speed - Math.hypot(b.velocity.x, b.velocity.z)) * 0.002, 0.2, 1);
    p.controls = { ...mouseAim(p, aim), throttle: o.throttle, brake: 0 };
    // Down, or out of it: back to flying.
    if (!p.airborne || p.crashed) e.orbit = undefined;
  }

  /** The airplane you fly, or whose hold you're in, lowers its ramp, if it has one: Jo's hand on it (specs/63-fire-season.md#smokejumpers). */
  openRamp() {
    const c = this.walker.hold ? this.byId.get(this.walker.hold.plane) : this.current;
    if (c?.spec.kind === 'plane' && c.spec.ramp) c.rampDown = true;
  }

  /** B in a cargo plane: lower or raise the ramp. */
  toggleRamp() {
    const c = this.current;
    if (this.paused || !c || c.spec.kind !== 'plane' || !c.spec.ramp) return;
    c.rampDown = !c.rampDown;
    this.message(c.rampDown ? 'Lowering the ramp' : 'Raising the ramp', 1.5);
  }

  /**
   * F in an aircraft: lower the flaps a notch, or from full bring them up (specs/05-flight.md#flaps).
   * True when it took the key: flying anything, flaps or not; on foot F calls a hero's car.
   */
  cycleFlaps() {
    const p = this.plane;
    if (this.paused || !p || this.mode === 'passenger' || this.gunnerSeat !== null) return false;
    if (p.crashed) return true;
    const notch = p.cycleFlaps();
    this.message(notch === 'none' ? 'No flaps' : notch === 'jammed' ? 'Flaps jammed' : `Flaps ${p.spec.flaps!.notches[notch].name}`, 1.5);
    return true;
  }

  /** G in an airplane: raise or lower retractable gear (specs/05-flight.md#retractable-gear). */
  toggleGear() {
    // On foot on the ground, G takes the jet pack off (specs/43-flight-challenges.md#the-jet-pack).
    if (this.mode === 'foot' && this.jetpack?.worn && !this.paused) {
      const w = this.walker;
      if (w.jet || w.airborne || w.tumble || w.getUp < 1) return this.message('Land first to take off the jet pack', 1.5);
      if (this.rackNear() === null) return this.setPackDown();
      this.hangPack();
      return this.message('Jet pack hung on the rack, refueled', 2);
    }
    // On foot, G takes your skis, skates or snowshoes off (specs/48-seasons.md#skiing).
    if (this.mode === 'foot' && this.gear && !this.paused) return this.setGearDown();
    const p = this.plane;
    if (this.paused || !p || this.mode === 'passenger' || p.crashed) return;
    const result = p.toggleGear();
    this.message(
      result === 'fixed' ? 'Fixed gear' : result === 'ground' ? 'Gear stays down on the ground' : result === 'up' ? 'Raising the gear' : 'Lowering the gear',
      1.5,
    );
  }

  /** A point in a vehicle's model frame (origin on the ground below its center of gravity), in the world. */
  private modelPoint(e: VehicleEntry, local: V3) {
    const p = e.physics;
    return p.body.position.add(p.body.orientation.rotate(new V3(local.x, local.y - p.cgHeight, local.z)));
  }

  /** Where a vehicle's body sits parked in the hold. */
  private holdSpot(plane: VehicleEntry, car: VehicleEntry) {
    const h = (plane.spec as PlaneSpec).hold!;
    return this.modelPoint(plane, new V3(0, h.floor + car.physics.cgHeight, (h.front + h.back) / 2 + 1));
  }

  /** The ramp's lip on the ground, when it's down. */
  private lipPoint(plane: VehicleEntry) {
    const spec = plane.spec as PlaneSpec;
    const h = spec.hold!,
      L = spec.ramp!.length;
    const drop = Math.min(h.floor, L);
    return this.modelPoint(plane, new V3(0, h.floor - drop, h.back + Math.sqrt(L * L - drop * drop)));
  }

  /** Ramps move; loads roll up or down; riders follow their planes; slow cars at a ramp go aboard. */
  private stepCargo(dt: number) {
    for (const e of this.vehicles) {
      if (e.spec.kind !== 'plane' || !e.spec.ramp) continue;
      const target = e.rampDown ? 1 : 0;
      const now = e.ramp ?? 0;
      e.ramp = now < target ? Math.min(target, now + dt / cargoRules.rampTime) : Math.max(target, now - dt / cargoRules.rampTime);
      // A load that's gone (taken away or replaced) leaves the hold empty.
      if (e.cargo && this.transfer?.plane !== e && this.byId.get(e.cargo)?.aboard !== e.id) e.cargo = undefined;
    }
    const tr = this.transfer;
    if (tr) {
      tr.t = Math.min(1, tr.t + dt / cargoRules.transfer);
      const car = tr.car,
        b = car.physics.body;
      const lip = this.lipPoint(tr.plane).add(new V3(0, car.physics.cgHeight, 0));
      const inside = this.holdSpot(tr.plane, car);
      // In: to the lip, then up the ramp. Out: down the ramp, then a car's length clear of it.
      const behind = lip.add(tr.plane.physics.body.orientation.rotate(new V3(0, 0, (car.spec.kind === 'car' ? car.spec.length : 4) / 2 + 1.5)));
      const [a, mid, z, split] = tr.out ? [inside, lip, behind, 0.6] : [tr.from, lip, inside, 0.4];
      const t = tr.t;
      b.position = t < split ? a.add(mid.sub(a).scale(t / split)) : mid.add(z.sub(mid).scale((t - split) / (1 - split)));
      b.orientation = nlerp(tr.turn, tr.plane.physics.body.orientation, tr.out ? 1 : Math.min(1, t / split));
      b.velocity = new V3(0, 0, 0);
      b.angular = new V3(0, 0, 0);
      car.physics.carried();
      if (tr.t >= 1) this.finishTransfer(tr);
    }
    // Riders keep their place in the hold.
    for (const e of this.vehicles) {
      if (!e.aboard) continue;
      const plane = this.byId.get(e.aboard);
      if (!plane) {
        e.aboard = undefined;
        if (e.physics instanceof Car && e.physics.spec.physical?.rotation) e.physics.seedWheelRates();
        continue;
      }
      const b = e.physics.body;
      b.position = this.holdSpot(plane, e);
      b.orientation = plane.physics.body.orientation.clone();
      b.velocity = plane.physics.body.velocity.clone();
      b.angular = new V3(0, 0, 0);
      e.physics.carried();
    }
    // A slow car or bike driving at a lowered ramp goes aboard.
    const c = this.current;
    if (!c || this.transfer || c.spec.kind !== 'car' || c.spec.style === 'transporter' || this.riding(c)) return;
    const cb = c.physics.body;
    // Rolling forward, gently: not parked, not reversing, not crashing in.
    const speed = c.physics.speed;
    if (speed < 0.3 || speed > cargoRules.loadSpeed) return;
    const front = this.modelPoint(c, new V3(0, 0, -c.spec.length / 2));
    for (const plane of this.vehicles) {
      const p = plane.physics;
      if (!(p instanceof Plane) || !(plane.spec as PlaneSpec).ramp || (plane.ramp ?? 0) < 1 || plane.cargo) continue;
      if (p.airborne || Math.abs(p.speed) > 0.5) continue;
      const lip = this.lipPoint(plane);
      if (Math.hypot(front.x - lip.x, front.z - lip.z) > cargoRules.lipReach) continue;
      const along = cb.forward.x * p.body.forward.x + cb.forward.z * p.body.forward.z;
      if (along < Math.cos(cargoRules.loadAngle) * Math.hypot(cb.forward.x, cb.forward.z) * Math.hypot(p.body.forward.x, p.body.forward.z)) continue;
      this.transfer = { car: c, plane, t: 0, out: false, from: cb.position.clone(), turn: cb.orientation.clone() };
      plane.cargo = c.id;
      return;
    }
  }

  private finishTransfer(tr: NonNullable<Simulation['transfer']>) {
    this.transfer = null;
    const { car, plane } = tr;
    // Put elsewhere while it rolled (busted, knocked out, a fast trip): it still finishes, but
    // you stay where you are.
    const yours = this.mode === (tr.out ? plane.id : car.id);
    if (!tr.out) {
      car.aboard = plane.id;
      this.park(car.physics);
      if (!yours) return;
      // You take the pilot's seat.
      this.mode = plane.id;
      plane.physics.driven = true;
      this.center();
      this.message(`Loaded the ${car.spec.name} · B closes the ramp`, 4);
      return;
    }
    plane.cargo = undefined;
    car.aboard = undefined;
    const at = car.physics.body.position;
    car.physics.place(this.world, at.x, at.z, plane.physics.body.yaw);
    car.physics.body.wake();
    if (!yours) return;
    this.mode = car.id;
    car.physics.driven = true;
    this.center();
  }

  /** E in a stopped cargo plane with its ramp down: drive the load out. */
  private unload(plane: VehicleEntry) {
    const car = plane.cargo ? this.byId.get(plane.cargo) : undefined;
    if (!car) return false;
    car.aboard = undefined;
    this.transfer = { car, plane, t: 0, out: true, from: car.physics.body.position.clone(), turn: car.physics.body.orientation.clone() };
    return true;
  }

  // ---------------------------------------------------------------------------------------
  // Skydiving

  /**
   * Out of an airplane in flight, in free fall: out the back of a cargo plane with its ramp
   * down, otherwise out beside the cockpit. The plane flies on by itself.
   */
  private jump(plane: VehicleEntry) {
    const p = plane.physics;
    const spec = plane.spec as PlaneSpec;
    const h = spec.hold;
    const local =
      h && (plane.ramp ?? 0) >= 1
        ? new V3(0, h.floor - 1.5, h.back + 3)
        : new V3(-((spec.fuselageRadius ?? 0.9) + 1.5), spec.eye[1] - 0.5, spec.eye[2]);
    plane.autopilot = { yaw: p.body.yaw, throttle: Math.max(0.7, p.controls.throttle), height: p.body.position.y };
    this.freeFall(this.modelPoint(plane, local), p.body.velocity, p.body.yaw);
  }

  /** Empty airplanes after a jump hold their heading, wings level, until they land or someone climbs in. */
  private flyEmpty() {
    for (const e of this.vehicles) {
      const p = e.physics;
      if (!e.autopilot || !(p instanceof Plane)) continue;
      if (e.id === this.mode || !p.airborne || p.crashed) {
        e.autopilot = undefined;
        // Down with nobody aboard: the engine stops and the brakes go on.
        if (e.id !== this.mode) this.park(p);
        continue;
      }
      const a = e.autopilot;
      p.driven = true;
      // An empty helicopter stops, holds its heading and settles gently to the ground.
      if (p instanceof Helicopter) {
        p.controls = { ...p.controls, throttle: 1 };
        p.command = { ...p.command, pitch: 0, side: 0, heading: a.yaw, hover: -3 };
        continue;
      }
      // Nose a touch up, more below the height it was left at and less above, damped by the climb rate.
      const pitch = clamp(0.05 + (a.height - p.body.position.y) * 0.01 - p.body.velocity.y * 0.03, -0.2, 0.25);
      const aim = new V3(-Math.sin(a.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(a.yaw) * Math.cos(pitch));
      p.controls = { ...mouseAim(p, aim), throttle: a.throttle, brake: 0 };
    }
  }

  /** Falling, then floating down under the parachute. */
  private skydive(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      f = w.fall!;
    if (f.seat) {
      const seat = f.seat;
      seat.age += dt;
      if (seat.separation) {
        if (seat.age - seat.separation.at > 2.4) f.seat = undefined;
      } else {
        const air = this.air?.at(w.x, w.y, w.z) ?? new V3(this.wind.x, 0, this.wind.z);
        const velocity = new V3(f.vx, w.vy, f.vz);
        const relative = velocity.sub(air);
        const speed = relative.length();
        // The drogue slows the occupied seat. Give low launches priority over the speed gate.
        if (seat.age >= 0.6 && (speed <= 85 || seat.age >= 4 || this.heightOverLanding() <= Math.max(60, -2 * w.vy))) {
          seat.drogue = false;
          seat.separation = { at: seat.age, position: new V3(w.x, w.y, w.z), velocity };
          this.openChute();
        } else if (seat.age >= 0.25 && speed > 85) {
          seat.drogue = true;
          const slowed = air.addScaled(relative, 1 / (1 + 0.002 * speed * dt));
          f.vx = slowed.x;
          w.vy = slowed.y;
          f.vz = slowed.z;
        }
      }
    }
    // The canopy stays packed until you open it: E, or a fresh press of Space.
    if (!keys.has('Space')) f.held = false;
    else if (!f.seat && !f.opened && !f.held) this.openChute();
    if (f.opened) {
      // Flying the canopy (specs/54-steerable-canopy.md): the stick back brakes, forward dives.
      f.open = Math.min(1, f.open + dt / canopyRules.inflate);
      const wing = (f.wing ??= newWing());
      const air = this.air ? this.air.at(w.x, w.y + 6, w.z) : new V3(this.wind.x, 0, this.wind.z);
      let ask = { pull: -this.ahead(keys), turn: this.sideways(keys) };
      // After a launch, the canopy flies itself to the landing meadow until you steer.
      if (f.aim && (ask.pull || ask.turn)) f.aim = null;
      if (f.aim) ask = this.canopyAutopilot(f.aim, air);
      const next = canopyStep(wing, f.open, new V3(f.vx, w.vy, f.vz), w.yaw, ask, air, dt);
      f.vx = next.velocity.x;
      f.vz = next.velocity.z;
      w.vy = next.velocity.y;
      w.yaw = next.yaw;
    } else {
      // Free fall: air drag toward terminal speed, and a little steering.
      w.vy -= gravity * dt * (1 - (w.vy / chuteRules.terminal) ** 2 * Math.sign(-w.vy));
      const drag = Math.exp(-0.2 * dt);
      f.vx *= drag;
      f.vz *= drag;
      const ahead = axis(keys, 'KeyW', 'KeyS'),
        right = axis(keys, 'KeyD', 'KeyA');
      f.vx += (-Math.sin(w.yaw) * ahead + Math.cos(w.yaw) * right) * 2 * dt;
      f.vz += (-Math.cos(w.yaw) * ahead - Math.sin(w.yaw) * right) * 2 * dt;
    }
    w.x += f.vx * dt;
    w.z += f.vz * dt;
    w.y += w.vy * dt;
    w.speed = Math.hypot(f.vx, f.vz);
    // Down: on the ground, a roof, or into the water.
    const floor = this.onFoot.ground(w.x, w.z, w.y + 2).y;
    const surface = this.surfaceAt(w.x, w.z);
    const wet = floor < surface - 1.25;
    if (w.y > (wet ? surface - 0.5 : floor)) {
      // Still up: a building's walls stop you on the way down, so you never end up inside it.
      const { radius, tall } = this.girth;
      const hit = this.world.solid(w.x, w.z, radius, w.y + 0.3, w.y + tall);
      if (hit) {
        w.x += hit.nx * hit.depth;
        w.z += hit.nz * hit.depth;
        const into = f.vx * hit.nx + f.vz * hit.nz;
        if (into < 0) {
          f.vx -= into * hit.nx;
          f.vz -= into * hit.nz;
        }
      }
      return;
    }
    const impact = -w.vy;
    // The ground is as hard sideways as from above: past a run's speed, landing hurts as jumping
    // out of a car at that speed does. A full canopy lands gentler, and a flare softest of all.
    const touch = canopyLanding({ open: f.opened ? f.open : 0, sink: impact, speed: Math.hypot(f.vx, f.vz) });
    w.fall = null;
    w.airborne = false;
    w.vy = 0;
    w.speed = 0;
    if (wet) {
      w.y = surface - 1.25;
      w.swimming = true;
    } else w.y = floor;
    if (!wet && impact > chuteRules.hard) {
      this.tumble(new V3(f.vx, -impact, f.vz), 'flop');
      this.hurt(healthRules.max * 2);
    } else if (!wet && touch.tumble) {
      this.tumble(new V3(f.vx, 1.5, f.vz));
      this.hurt(touch.hurt);
    } else if (!wet && touch.flare) this.message('Nice flare!', 2);
  }

  /** Your car as the browser remembers it. */
  yourCar(): CarChoice | null {
    const e = this.byId.get(this.layout.yours);
    if (!e || e.spec.kind !== 'car') return null;
    const out: CarChoice = { model: e.model };
    if (e.paint !== undefined) out.paint = e.paint;
    if (!e.spec.bike) {
      const lo = e.loadout;
      out.loadout = { weapon: lo?.weapon ?? null, ram: lo?.ram ?? false, armor: lo?.armor ?? false };
    }
    if (e.loadout?.badge) out.badge = e.loadout.badge;
    if (e.look) out.look = lookCode(e.look);
    if (e.physics.tires !== 'standard') out.tires = e.physics.tires;
    return out;
  }

  /** The home of your car: the start. */
  private yourSpot() {
    return this.byId.get(this.layout.yours)?.spot ?? this.layout.vehicles.find((v) => v.id === this.layout.yours);
  }

  /** At a garage: the car you're in becomes your car, at home at the start. */
  makeMine(): CarChoice | null {
    const c = this.current;
    const home = this.yourSpot();
    if (!c || c.spec.kind !== 'car' || c.model === 'transporter' || c.id === this.layout.yours || !home) return null;
    const old = this.byId.get(this.layout.yours);
    if (old) this.removeVehicle(old);
    // The town's own car comes back to its spot later (a parked one as scenery); a taken car simply stays with you.
    if (c.parked !== undefined) {
      this.parkedLive.delete(c.parked);
      this.parkedChanged.add(c.parked);
      c.parked = undefined;
    } else if (!c.taken) this.awaiting.push(c.spot);
    this.byId.delete(c.id);
    c.id = this.layout.yours;
    c.taken = false;
    c.spot = { ...home, id: c.id, model: c.model };
    this.byId.set(c.id, c);
    this.mode = c.id;
    return this.yourCar();
  }

  /** A stock (or remembered) car in place of yours, at the start. */
  chooseCar(choice: CarChoice): boolean {
    const yours = this.layout.yours;
    if (this.mode === yours) {
      this.message('Step out of your car first');
      return false;
    }
    const home = this.yourSpot();
    if (!home || specs[choice.model].kind !== 'car') return false;
    const e = this.build({ ...home, id: yours, model: choice.model });
    if (choice.paint !== undefined) e.paint = choice.paint;
    const spec = e.spec;
    if (choice.loadout && spec.kind === 'car' && !spec.bike) {
      const w = choice.loadout.weapon;
      e.loadout = { ...choice.loadout, ammo: w ? mountStats[w].ammo : 0 };
    }
    if (choice.badge && takesBadge(spec, choice.badge)) (e.loadout ??= emptyLoadout()).badge = choice.badge;
    const look = readLook(choice.look, spec);
    if (look) e.look = look;
    if (choice.tires && takesTires(spec)) e.physics.tires = choice.tires;
    const old = this.byId.get(yours);
    const index = old ? this.vehicles.indexOf(old) : -1;
    if (old) this.removeVehicle(old);
    const at = this.resetSpot(e);
    if (at && at !== e.spot) this.restore(e, at), this.park(e.physics);
    if (index >= 0) this.vehicles.splice(index, 0, e);
    else this.vehicles.push(e);
    this.byId.set(yours, e);
    return true;
  }

  /** Puts the walker back on the starting sidewalk, or nearby if a car is in the way. */
  private resetWalker() {
    const s = this.layout.start;
    for (let r = 0; r <= 12; r++)
      for (const [dx, dz] of r ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]]) {
        const x = s.x + r * dx,
          z = s.z + r * dz;
        const y = this.world.ground(x, z, 1e4).y;
        if (!this.standable(x, z, y, '')) continue;
        this.placeWalker({ x, z, y, yaw: s.yaw });
        this.notice = '';
        this.center();
        return true;
      }
    return false;
  }

  // ---------------------------------------------------------------------------------------
  // Weapons

  /** Picks a weapon on foot (null puts it away). */
  get hero() {
    return this.heroId;
  }

  /** Becomes a superhero (or Human, `null`): his powers in place of the guns. */
  set hero(id: HeroId | null) {
    if (id === this.heroId) return;
    // What Mr. Hangreen holds drops as he changes.
    this.dropHeld();
    this.heroId = id;
    this.powers = new Powers(id);
    if (id) this.armory.select(null);
    // Off the web line: whatever speed you had carries on.
    if (this.walker.swing) this.letGo();
  }

  /** How far around and how tall you are on foot: Mr. Hangreen is bigger. */
  private get girth() {
    return this.heroId === 'hangreen' ? { radius: hangreenRules.radius, tall: hangreenRules.tall } : { radius: 0.35, tall: 1.7 };
  }

  /** How tough, quick and healing you are as yourself or a hero, evened out in a match. */
  get body() {
    return bodyOf(this.heroId, this.inMatch);
  }

  /** A weapon key: a weapon, or for a hero the power on that key. */
  selectWeapon(id: WeaponId | null) {
    if (this.dino) return;
    if (id && this.horses?.struggle) return this.message('Hang on with both hands!', 1.5);
    if (id && this.footRace) return this.message('Not in a race!', 1.5);
    if (this.tool) return;
    // On a bike or a horse, only a one-handed weapon (specs/18-weapons.md#while-riding).
    const riding = this.rider;
    if (id && this.horses?.riding && !riding) return this.message('Hands on the reins', 1.5);
    if ((this.mode !== 'foot' && !riding) || this.paused || this.wanted?.jailed) return;
    if (id && riding && !weaponStats[id].oneHanded) return this.message(`Only the ${ridingWeapons.map((w) => weaponStats[w].name.toLowerCase()).join(' and ')} works one-handed`, 1.5);
    // Your hands are on the jet pack's grips.
    if (id && this.jetpack?.worn) return this.message('Hands on the jet pack · G takes it off', 1.5);
    this.binoculars = 0;
    if (this.heroId) return this.powers.choose(id ? weaponIds.indexOf(id) + 1 : null);
    // Drawn on a bike or a horse, you aim straight ahead; put away on a horse, the mouse steers again.
    const drawn = riding && id && !this.armory.current;
    const stowed = riding && !id && this.armory.current;
    this.armory.select(id);
    if (drawn || stowed) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
  }

  /** Number key `slot` (1 is the first): a weapon, or a hero's power; `null` puts it away. */
  choose(slot: number | null) {
    if (this.heroId) {
      if (this.mode !== 'foot' || this.paused || this.wanted?.jailed) return;
      this.binoculars = 0;
      return this.powers.choose(slot);
    }
    this.selectWeapon(slot === null ? null : (weaponIds[slot - 1] ?? this.armory.current));
  }

  /**
   * Cycles through holstered, bat, pistol, shotgun and rifle; through binoculars, zooms them.
   * `wrap`: the touch Weapon button only steps one way, so its zoom goes round from the far end
   * back to the widest.
   */
  cycleWeapon(step: number, wrap = false) {
    if (this.binoculars) {
      const end = step > 0 ? binocularRules.max : binocularRules.min;
      if (wrap && this.binoculars === end) {
        this.binoculars = step > 0 ? binocularRules.min : binocularRules.max;
        return;
      }
      this.binoculars = clamp(this.binoculars * (step > 0 ? 1.25 : 0.8), binocularRules.min, binocularRules.max);
      // Land exactly on the ends.
      for (const z of [binocularRules.min, binocularRules.max]) if (Math.abs(this.binoculars - z) < 0.05) this.binoculars = z;
      return;
    }
    if (this.heroId) {
      if (this.mode === 'foot' && !this.paused) this.powers.cycle(step);
      return;
    }
    const list: (WeaponId | null)[] = [null, ...(this.rider ? ridingWeapons : weaponIds)];
    const i = list.indexOf(this.armory.current);
    this.selectWeapon(list[(i + step + list.length) % list.length]);
  }

  reloadWeapon() {
    if (this.reloads) this.armory.reload();
  }

  /** The vehicle you drive is wrecked or flooded, so Delete tows it home rather than racing a time trial again. */
  get needsTow() {
    const e = this.current;
    if (!e || this.mode === 'passenger') return false;
    return Boolean(this.car?.flooded) || e.condition <= 0;
  }

  /** R reloads a gun in your hand: on foot, or riding with the pistol out. */
  get reloads() {
    return (this.mode === 'foot' || this.rider !== null) && Boolean(this.armory.stats?.magazine);
  }

  /**
   * Riding a bike or a horse, where a one-handed weapon can be used
   * (specs/18-weapons.md#while-riding): the rider's chest and the way the mount heads. Null
   * on foot, in anything else, while taming, knocked about, or as a hero.
   */
  get rider(): { kind: 'bike' | 'horse'; x: number; y: number; z: number; yaw: number } | null {
    if (this.heroId || this.helpless) return null;
    if (this.mode === 'foot') {
      const h = this.horses?.riding;
      return h && !this.horses!.struggle ? { kind: 'horse', x: h.x, y: h.y + 2.1, z: h.z, yaw: h.yaw } : null;
    }
    const e = this.current;
    if (!e || this.mode !== e.id || e.spec.kind !== 'car' || !e.spec.bike) return null;
    const head = e.physics.toWorld(new V3(...e.spec.eye));
    return { kind: 'bike', x: head.x, y: head.y - 0.35, z: head.z, yaw: e.physics.body.yaw };
  }

  /** Puts away what can't come aboard `spec`: on a bike, a one-handed weapon stays in hand. */
  private stowFor(spec: VehicleSpec) {
    if (!(spec.kind === 'car' && spec.bike && this.armory.stats?.oneHanded)) this.armory.select(null);
  }

  /** Which way a rider aims, flat: the look, turned from the way the mount heads. */
  private gunDirection(yaw: number) {
    const c = Math.cos(this.lookPitch);
    return new V3(-Math.sin(yaw) * c, Math.sin(this.lookPitch), -Math.cos(yaw) * c);
  }

  /** B on foot: raises the binoculars, or lowers them. */
  toggleBinoculars() {
    if (this.binoculars) {
      this.binoculars = 0;
      return;
    }
    if (this.paused || this.mode !== 'foot' || this.helpless || this.walker.tumble || this.walker.fall || this.wanted?.jailed || this.tool) return;
    this.binoculars = binocularRules.zoom;
  }

  /** The line through the crosshair, starting level with the player's chest. */
  private aimLine() {
    const w = this.walker;
    const rider = this.rider;
    const chest = rider ? new V3(rider.x, rider.y, rider.z) : new V3(w.x, w.y + 1.4, w.z);
    if (this.aimRay) {
      const dir = this.aimRay.dir.normalize();
      const along = Math.max(0, chest.sub(this.aimRay.origin).dot(dir));
      return { origin: this.aimRay.origin.addScaled(dir, along), dir };
    }
    if (rider) return { origin: chest, dir: this.gunDirection(rider.yaw + this.lookYaw) };
    const p = this.lookPitch;
    return { origin: new V3(w.x, w.y + 1.5, w.z), dir: new V3(-Math.sin(w.yaw) * Math.cos(p), Math.sin(p), -Math.cos(w.yaw) * Math.cos(p)) };
  }

  /** Where the gun's muzzle is, for tracers. */
  private muzzle() {
    const w = this.walker;
    const rider = this.rider;
    if (rider) return new V3(rider.x, rider.y, rider.z).addScaled(this.gunDirection(rider.yaw + this.lookYaw), 0.6);
    const c = Math.cos(w.yaw),
      s = Math.sin(w.yaw);
    return new V3(w.x + c * 0.25 - s * 0.6, w.y + 1.35, w.z - s * 0.25 - c * 0.6);
  }

  /** What a fire job has put in your hand, and whether the click's using it. */
  tool: Tool | null = null;
  toolOn = false;

  private useWeapon(dt: number, keys: ReadonlySet<string>) {
    // Looking through binoculars: no firing, and running lowers them.
    const w = this.walker;
    // Running a race, your hands are only for running (specs/60-dipsea.md#fast-feet).
    if (this.footRace) return void this.armory.update(dt, false);
    // A drip torch or marker smoke in hand (specs/63-fire-season.md#backburn): the click uses that, and nothing's drawn.
    if (this.tool) {
      this.toolOn = keys.has('Mouse0') && !w.swimming && !w.fall;
      this.binoculars = 0;
      if (this.armory.current) this.armory.select(null);
      return void this.armory.update(dt, false);
    }
    if (this.binoculars && (w.swimming || (w.speed > this.body.walk + 0.5 && (keys.has('ShiftLeft') || keys.has('ShiftRight'))))) this.binoculars = 0;
    if (this.binoculars) {
      this.armory.aiming = false;
      this.armory.update(dt, false);
      return;
    }
    this.armory.aiming = keys.has('Mouse2');
    if (this.heroId) return this.usePowers(dt, keys);
    // A gun in hand holds up whoever it points at.
    const held = this.armory.current;
    if (held && held !== 'bat') {
      const { origin, dir } = this.aimLine();
      this.npcs?.menace?.(origin, dir, 20);
    }
    const fire = this.armory.update(dt, keys.has('Mouse0'));
    if (!fire) return;
    if (fire.weapon === 'fists') return this.swing(fistStats, fire.hand);
    const stats = weaponStats[fire.weapon];
    if (fire.weapon === 'bat') return this.swing(stats);
    const { origin, dir } = this.aimLine();
    const from = this.muzzle();
    if (fire.weapon === 'rpg') return this.launch(from, origin, this.armory.spread(dir, fire.pellets)[0], stats);
    // A shotgun's pellets make one mark between them: the best of what they did.
    const marks: HitMark[] = [];
    for (const d of this.armory.spread(dir, fire.pellets)) {
      const hit = this.raycast(origin, d, stats.range);
      const to = hit ? hit.point : origin.addScaled(d, stats.range);
      const t = hit?.target;
      if (hit && t) {
        const head = t.head !== undefined && hit.point.y >= t.head && headRules.guns.includes(fire.weapon);
        const damage = stats.damage * (head ? headRules.times : 1);
        marks.push(t.fells?.(damage, fire.weapon) ? 'down' : head ? 'head' : 'hit');
        t.hit(damage, { x: d.x * 2, z: d.z * 2 }, hit.point, false, fire.weapon);
      }
      this.shots.push({ weapon: fire.weapon, from, to, hit: hit ? (t?.kind ?? 'world') : null });
    }
    const kind = (['down', 'head', 'hit'] as const).find((k) => marks.includes(k));
    if (kind) this.hitMark = { kind, at: this.time };
    const at = this.rider ?? this.walker;
    this.npcs?.alarm?.(at.x, at.z, 40);
  }

  /**
   * The RPG: a rocket from the launcher's muzzle toward whatever is under the crosshair, which
   * then flies and bursts as the car's rockets do (specs/18-weapons.md).
   */
  private launch(from: V3, origin: V3, dir: V3, stats: WeaponStats) {
    const hit = this.raycast(origin, dir, stats.range);
    const aimed = hit ? hit.point : origin.addScaled(dir, stats.range);
    const toward = aimed.sub(from);
    // Something closer than the muzzle is: straight along the aim.
    const d = toward.length() > 1 && toward.dot(dir) > 0 ? toward.normalize() : dir;
    this.rockets.push({ position: from, velocity: d.scale(stats.speed!), travelled: 0, power: stats.power });
    this.shots.push({ weapon: 'rpg', from, to: from.addScaled(d, 1.5), hit: null });
    this.npcs?.alarm?.(this.walker.x, this.walker.z, 40);
  }

  /** A hero's powers: punches and, picked with the number keys, slashes (specs/37-superheroes.md). */
  private usePowers(dt: number, keys: ReadonlySet<string>) {
    // Someone in his arms: hands full.
    if (this.carriesSomeone) return;
    if (this.powers.current === 'web') return this.useWeb(dt, keys.has('Mouse0'));
    if (this.powers.current === 'blaster' || this.powers.current === 'missiles') return this.useArmor(dt, keys.has('Mouse0'));
    if (this.powers.current === 'beam') return this.useBeam(dt, keys.has('Mouse0'));
    if (this.powers.current !== 'throw') this.dropHeld();
    if (this.powers.current === 'smash' || this.powers.current === 'pound' || this.powers.current === 'throw') return this.useHangreen(dt, keys.has('Mouse0'));
    if (this.powers.current === 'wingblade' || this.powers.current === 'grapple') {
      const fire = this.powers.update(dt, keys.has('Mouse0'));
      if (!fire) return;
      const { origin, dir } = this.aimLine();
      return fire.power === 'grapple' ? this.fireGrapple(origin, dir) : this.throwWingblade(origin, dir);
    }
    if (this.walker.swing) this.letGo();
    const fire = this.powers.update(dt, keys.has('Mouse0'));
    if (!fire) return;
    const hero = heroStats[this.heroId!];
    let stats: MeleeStats = fire.power === 'punch' ? hero.punch : powerStats[fire.power];
    if (fire.move) {
      // Wolfclaw's swipe or jab, the swipe lunging him forward a step.
      stats = { ...stats, ...clawMoves[fire.move] };
      if (fire.move === 'swipe') this.lunge = clawMoves.swipe.time;
    }
    this.swing(stats, fire.hand, { shove: stats.shove, weapon: fire.power === 'punch' ? undefined : fire.power, move: fire.move });
  }

  /**
   * Webshot's webs: aimed up, holding the click swings on a line; otherwise each click
   * shoots a web that ties up what it hits (specs/37-superheroes.md).
   */
  private useWeb(dt: number, trigger: boolean) {
    const w = this.walker;
    if (w.swing) {
      if (!trigger || w.swimming) this.letGo();
      this.powers.update(dt, false);
      return;
    }
    const up = this.lookPitch > webRules.swingPitch;
    if (trigger && up && !w.swimming && this.webbed <= 0) {
      this.powers.update(dt, false);
      return this.attach();
    }
    if (this.powers.update(dt, trigger && !up)) this.shootWeb();
  }

  /** Steelsuit's blaster bolts from his palm, and missiles from alternate shoulders, along the crosshair. */
  private useArmor(dt: number, trigger: boolean) {
    const fire = this.powers.update(dt, trigger);
    if (!fire) return;
    const { origin, dir } = this.aimLine();
    const w = this.walker;
    if (fire.power === 'missiles') {
      const side = fire.hand === 'right' ? 1 : -1;
      const s = Math.sin(w.yaw),
        c = Math.cos(w.yaw);
      const from = new V3(w.x + c * 0.3 * side - s * 0.2, w.y + 1.65, w.z - s * 0.3 * side - c * 0.2);
      // Steelsuit's mini-missiles burst as the car's rockets do, not as big as the RPG's.
      return this.launch(from, origin, dir, { ...weaponStats.rpg, power: undefined, range: powerStats.missiles.range });
    }
    const stats = powerStats.blaster;
    const hit = this.raycast(origin, dir, stats.range);
    const to = hit ? hit.point : origin.addScaled(dir, stats.range);
    hit?.target?.hit(stats.damage, { x: dir.x * stats.shove, z: dir.z * stats.shove }, hit.point, false, 'blaster');
    this.shots.push({ weapon: 'blaster', from: this.muzzle(), to, hit: hit ? (hit.target?.kind ?? 'world') : null });
    this.npcs?.alarm?.(w.x, w.z, 40);
  }

  /**
   * Eyeblast's eye beam: while held, a steady beam from his visor along the crosshair, which
   * hits whatever it's on every 0.15 s (specs/37-superheroes.md).
   */
  private useBeam(dt: number, trigger: boolean) {
    const fire = this.powers.update(dt, trigger);
    if (!trigger) {
      this.beam = null;
      return;
    }
    const w = this.walker;
    const stats = powerStats.beam;
    const { origin, dir } = this.aimLine();
    const hit = this.raycast(origin, dir, stats.range);
    const to = hit ? hit.point : origin.addScaled(dir, stats.range);
    // From his visor, just in front of his eyes.
    const eyes = new V3(w.x - Math.sin(w.yaw) * 0.12, w.y + heroStats.eyeblast.height * 0.9, w.z - Math.cos(w.yaw) * 0.12);
    this.beam = { from: eyes, to, hit: hit ? (hit.target?.kind ?? 'world') : null };
    if (!fire) return;
    hit?.target?.hit(stats.damage, { x: dir.x * stats.shove, z: dir.z * stats.shove }, hit.point, false, 'beam');
    this.npcs?.alarm?.(w.x, w.z, 40);
  }

  /** A power that aims along the crosshair is picked, and you're not swinging, flying free or boosting. */
  get aimingPower() {
    const p = this.powers.current;
    const w = this.walker;
    return (
      (p === 'web' || p === 'blaster' || p === 'missiles' || p === 'beam' || p === 'wingblade' || p === 'grapple' || (p === 'throw' && (this.held !== null || this.carrying !== null))) &&
      this.mode === 'foot' &&
      !w.zip &&
      !w.swing &&
      !w.fling &&
      !w.flight?.boost &&
      !w.glide &&
      !w.grapple
    );
  }

  /** Shoots a web along the crosshair: the first thing it meets is tied up. */
  private shootWeb() {
    const { origin, dir } = this.aimLine();
    const from = this.muzzle();
    const hit = this.raycast(origin, dir, webRules.range);
    const to = hit ? hit.point : origin.addScaled(dir, webRules.range);
    hit?.target?.hit(0, { x: dir.x, z: dir.z }, hit.point, false, 'web');
    this.shots.push({ weapon: 'web', from, to, hit: hit ? (hit.target?.kind ?? 'world') : null });
  }

  /** A line up to an anchor high in the sky ahead, and the swing on it begins. */
  private attach() {
    const w = this.walker;
    const from = new V3(w.x, w.y, w.z);
    const { anchor, length } = anchorFor(from, w.yaw, this.lookPitch, (x, z) => this.world.ground(x, z, from.y + 60).y);
    const s = Math.sin(w.yaw),
      c = Math.cos(w.yaw);
    const ahead = new V3(-s, 0, -c);
    const k = webRules.kick;
    const velocity = w.fling
      ? new V3(w.fling.vx, w.vy, w.fling.vz).add(ahead.scale(k.air))
      : new V3(-s * w.forward + c * w.side, w.vy, -c * w.forward - s * w.side).add(ahead.scale(k.ahead)).add(new V3(0, k.up, 0));
    w.swing = { anchor, length: Math.max(length, anchor.sub(from).length()), target: length, time: 0, velocity };
    w.fling = null;
  }

  /** Lets go of the line: off you fly with your speed and a little lift. */
  private letGo() {
    const w = this.walker,
      s = w.swing;
    if (!s) return;
    w.swing = null;
    w.fling = { vx: s.velocity.x, vz: s.velocity.z };
    w.vy = s.velocity.y + webRules.lift;
    w.airborne = true;
  }

  /** Swinging: gravity, pumping and leaning, on a line that keeps you within its length. */
  private swingStep(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      s = w.swing!;
    s.time += dt;
    const from = new V3(w.x, w.y, w.z);
    const rope = from.sub(s.anchor).normalize();
    const along = (u: V3) => u.sub(rope.scale(u.dot(rope)));
    const sn = Math.sin(w.yaw),
      cs = Math.cos(w.yaw);
    const ahead = new V3(-sn, 0, -cs),
      right = new V3(cs, 0, -sn);
    let v = s.velocity.add(new V3(0, -gravity * dt, 0));
    // He pumps on his own (more with W, less with S), only low down and well under the anchor,
    // so chained swings stay about as high as the rooftops and never loop over the top.
    const low = w.y < Math.min(this.world.ground(w.x, w.z, w.y + 0.7).y + webRules.pumpHeight, s.anchor.y - webRules.under);
    const pump = low ? Math.max(0, webRules.pump + axis(keys, 'KeyW', 'KeyS') * webRules.pumpW) : 0;
    v = v.add(along(ahead).scale(pump * dt)).add(along(right).scale(axis(keys, 'KeyD', 'KeyA') * webRules.lean * dt));
    v = v.scale(Math.exp(-webRules.drag * dt));
    // The line reels in when it catches, and never stays longer than clears the ground.
    if (s.time < webRules.reel.time || s.length > s.target) s.length = Math.max(s.target, s.length - webRules.reel.speed * dt);
    let next = from.add(v.scale(dt));
    const d = next.sub(s.anchor);
    if (d.length() > s.length) next = s.anchor.add(d.normalize().scale(s.length));
    const p = this.flyClear(next, dt);
    if (!p) return;
    // The velocity is what the line, the walls and the ground let you move.
    s.velocity = capSpeed(p.sub(from).scale(1 / dt));
    this.moveTo(p, dt);
  }

  /** Whether rack `i` has a pack hanging on it: all do but the one whose pack is out. */
  rackHolds(i: number) {
    const j = this.jetpack;
    return Boolean(j && (j.home || i !== j.from));
  }

  /**
   * Something to do with E on foot that the game adds (Santa's rescue): what the prompt says, and
   * what it does. One with a place of its own (Birch, Hal, a bike rack) says how far it is, so a
   * nearer person or vehicle door comes first (specs/08-player-and-carjacking.md#what-e-does).
   */
  extraAction?: () => { label: string; run: () => void; distance?: number } | null;
  /**
   * Running the Dipsea (specs/60-dipsea.md): your pace on foot (m/s) as it says, given whether
   * you're moving, pushing, and which way (rad), and the other runners round you, solid. E only
   * does what the race offers.
   */
  footRace: { /** Over the line, easing to a stop. */ readonly over: boolean; /** Walking up something steep. */ readonly walking: boolean; pace(dt: number, moving: boolean, push: boolean, heading: number): number; bodies(x: number, z: number): { x: number; z: number; radius: number }[] } | null = null;
  /**
   * Where the launcher aims while a rescue is under way: its landing spot and name; null with
   * none, for the usual launch to the meadow (specs/57-rescues.md#the-rescue-launch).
   */
  launchAim?: () => { x: number; y: number; z: number; name: string } | null;
  /**
   * A running rescue's own things to hit near (x, z) (specs/57-rescues.md#the-rescues): the
   * runaway truck, boulders, hikers. Hits on them are never offenses.
   */
  sceneTargets?: (x: number, z: number, range: number) => Target[];
  /** A hit on one of the vehicles: true if a rescue's car took it its own way (a jammed door clawed open), so it does no harm. */
  vehicleHitHook?: (e: VehicleEntry, weapon: HitWeapon | undefined, damage: number) => boolean;
  /** The grapple hooking `at`: true if a rescue made it a line of its own (the roof's rescue line), so he isn't pulled. */
  grappleHook?: (at: V3) => boolean;
  /** A running rescue's things Mr. Hangreen can pick up and throw near (x, z): Trees Down's broken trunks. */
  sceneCarriables?: (x: number, z: number, range: number) => Carriable[];
  /** A running rescue's rising air at (x, z), m/s, under the cape (Lights in the Dark's ridge wind). */
  sceneLift?: (x: number, z: number) => number;

  /** Winter's gear racks (specs/48-seasons.md): the game sets them in winter, none in summer. */
  gearRacks: GearRack[];
  /** The winter gear you wear, and the rack it's from. */
  gear: { kind: GearKind; rack: number } | null = null;
  /** Gear you set down with G, where it lies: E there puts it back on (specs/48-seasons.md#skiing). */
  gearDown: { kind: GearKind; rack: number; x: number; y: number; z: number; yaw: number } | null = null;

  /** The gear you set down, if it's within reach of you on foot. */
  private gearDownNear() {
    const g = this.gearDown,
      w = this.walker;
    if (!g || this.mode !== 'foot' || w.airborne || w.swimming || this.gear) return null;
    return Math.hypot(g.x - w.x, g.z - w.z) <= winterGearRules.reach ? g : null;
  }

  /** G on foot: sets your winter gear down where you stand, or at its own rack hangs it back on it. */
  private setGearDown() {
    const g = this.gear!,
      w = this.walker;
    const name = gearNames[g.kind];
    if (w.airborne || w.tumble || w.getUp < 1 || w.swimming) return this.message(`Land first to take off the ${name}`, 1.5);
    if (this.gearRackNear() === g.rack) return this.wearGear(null);
    this.gearDown = { kind: g.kind, rack: g.rack, x: w.x, y: this.world.ground(w.x, w.z, w.y + 1).y, z: w.z, yaw: w.yaw };
    this.gear = null;
    w.slide = null;
    w.stance = null;
    this.message(`${name[0].toUpperCase()}${name.slice(1)} set down · E puts them back on`, 2);
  }

  /** The gear rack within reach of you on foot, or null. */
  gearRackNear(): number | null {
    if (this.mode !== 'foot' || this.walker.airborne || this.walker.swimming) return null;
    const w = this.walker;
    let best: number | null = null,
      bd = winterGearRules.reach;
    this.gearRacks.forEach((r, i) => {
      const d = Math.hypot(r.x - w.x, r.z - w.z);
      if (d <= bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  /** Puts on the gear from rack `rack`, or with null puts back what you wear. */
  wearGear(rack: number | null) {
    if (rack === null) {
      if (this.gear) this.message(`${gearNames[this.gear.kind][0].toUpperCase()}${gearNames[this.gear.kind].slice(1)} back on the rack`, 1.5);
      this.gear = null;
      return;
    }
    const r = this.gearRacks[rack];
    if (this.jetpack?.worn) this.setPackDown();
    // Gear you'd set down is put back on, or if you took a pair off a rack instead, it goes home.
    this.gearDown = null;
    this.gear = { kind: r.kind, rack };
    this.message(
      r.kind === 'skates' ? 'Skates on · W stride · A/D carve · S stop' : r.kind === 'snowshoes' ? 'Snowshoes on: deep snow won’t slow you' : 'Skis on · A/D steer · S pizza to slow · W pole along or climb',
      3,
    );
  }

  /** How fast the ground drops (−) or rises under you sliding at `slide` from (x, z): the slope's own vertical speed, at most 30 m/s. */
  private slopeVy(x: number, z: number, y: number, slide: Slide) {
    const n = this.world.ground(x, z, y + 0.5).normal;
    return clamp(-(n.x * slide.vx + n.z * slide.vz) / Math.max(n.y, 0.3), -30, 30);
  }

  /** Your gear goes back to its rack once you're far from it, or when winter's over. */
  private gearHome() {
    const d = this.gearDown;
    if (d && (!this.gearRacks[d.rack] || Math.hypot(d.x - this.active.x, d.z - this.active.z) > winterGearRules.home)) this.gearDown = null;
    const g = this.gear;
    if (!g) return;
    const r = this.gearRacks[g.rack];
    const home = g.kind === 'skis' ? winterGearRules.skisHome : winterGearRules.home;
    if (!r || Math.hypot(r.x - this.active.x, r.z - this.active.z) > home) this.gear = null;
  }

  /** On ice, on foot: the bay's, or icy ground. */
  private onIce(w: Walker) {
    if (w.swimming || w.airborne || w.vy !== 0) return false;
    const hit = this.world.ground(w.x, w.z, w.y + 0.5);
    return hit.surface === 'ice' || this.world.snowAt?.(w.x, w.z, hit.surface)?.condition === 'ice';
  }

  /** Your pace on the ground underfoot: slowed in deep snow (unless on snowshoes), and walking on skates off the ice. */
  private footing(w: Walker) {
    if (w.swimming || w.airborne || this.gear?.kind === 'skis') return 1;
    if (this.gear?.kind === 'skates') return this.onIce(w) ? 1 : winterGearRules.skate.offIce;
    if (!this.world.snowAt) return 1;
    return footPace(this.world.snowAt(w.x, w.z, this.world.ground(w.x, w.z, w.y + 0.5).surface), this.gear?.kind === 'snowshoes' || this.snowshoes);
  }

  /** The nearest rack within reach of you on foot, of those `wanted`, and how far it is; or null. */
  private rackWithin(wanted: (i: number) => boolean) {
    const w = this.walker;
    let best: { rack: number; distance: number } | null = null;
    for (const [rack, r] of (this.layout.jetpackRacks ?? []).entries()) {
      const distance = Math.hypot(r.x - w.x, r.z - w.z);
      if (distance <= (best?.distance ?? jetpackRules.reach) && wanted(rack)) best = { rack, distance };
    }
    return best;
  }

  /** The rack you could hang your jet pack on with G, or null: standing beside one, wearing it. */
  rackNear(): number | null {
    const j = this.jetpack,
      w = this.walker;
    if (!j?.worn || this.mode !== 'foot' || w.jet || w.airborne) return null;
    return this.rackWithin(() => true)?.rack ?? null;
  }

  /** The jet pack within reach (on a rack, or set down: `rack` null), or null when none is or you wear one. */
  packNear(): { rack: number | null; distance: number } | null {
    const j = this.jetpack;
    if (!j || j.worn || this.mode !== 'foot') return null;
    const w = this.walker;
    const onRack = this.rackWithin((i) => this.rackHolds(i));
    const down = j.at ? Math.hypot(j.at.x - w.x, j.at.z - w.z) : Infinity;
    return down <= Math.min(jetpackRules.reach, onRack?.distance ?? Infinity) ? { rack: null, distance: down } : onRack;
  }

  /** Straps on a jet pack: off rack `rack`, full of fuel, or with null, the one you set down. */
  private strapOn(rack: number | null) {
    const j = this.jetpack!;
    if (rack !== null) {
      // The pack you left behind, if any, is back on its own rack.
      j.pack = newPack();
      j.from = rack;
    }
    j.worn = true;
    j.home = false;
    j.at = null;
    this.armory.select(null);
    this.binoculars = 0;
    const w = this.walker;
    w.swing = w.fling = w.flight = w.glide = w.grapple = w.jet = null;
    this.message('Space full thrust · Shift hover · WASD lean · G takes it off', 3);
  }

  /** Puts your jet pack back on its rack, refueled. */
  private hangPack() {
    const j = this.jetpack!;
    j.worn = false;
    j.home = true;
    j.at = null;
    j.pack = newPack();
    this.walker.jet = null;
  }

  /** Takes off the jet pack and stands it where you are. */
  setPackDown() {
    const j = this.jetpack;
    if (!j?.worn) return;
    const w = this.walker;
    j.worn = false;
    j.at = { x: w.x, y: this.world.ground(w.x, w.z, w.y + 1).y, z: w.z, yaw: w.yaw };
    j.pack.thrust = j.pack.pitch = j.pack.roll = 0;
    w.jet = null;
  }

  /** A jet pack set down far from you goes back to its rack, refueled. */
  private packHome() {
    const j = this.jetpack;
    if (!j?.at) return;
    const me = this.active;
    if (Math.hypot(j.at.x - me.x, j.at.z - me.z) <= jetpackRules.home) return;
    j.at = null;
    j.home = true;
    j.pack = newPack();
  }

  /**
   * A flight challenge's start for the jet pack: on foot at the start wearing it, full of fuel,
   * standing, or with `y` given, in the air moving at `speed` toward `yaw`.
   */
  private startJetpack(start: { x: number; z: number; yaw: number; y?: number; speed?: number }) {
    const j = this.jetpack;
    if (!j) return false;
    if (this.inMatch) return this.message('Not during a match'), false;
    if (this.wanted?.jailed) return this.message('Not from in here'), false;
    if (this.wanted && this.wanted.state !== 'clear') return this.message('Not with the police after you'), false;
    if (this.knockedOut > 0 || this.transfer || this.grabbed) return false;
    if (this.mode !== 'foot') this.travel(start);
    j.worn = false;
    this.place(start);
    // A full one off the airfield's rack.
    this.strapOn(0);
    const w = this.walker;
    if (start.y !== undefined) {
      w.y = start.y;
      w.jet = { velocity: new V3(-Math.sin(start.yaw), 0, -Math.cos(start.yaw)).scale(start.speed ?? 0) };
      w.airborne = true;
    }
    this.notice = '';
    return true;
  }

  /**
   * Flying on the jet pack (specs/43-flight-challenges.md#the-jet-pack): Space burns full, Shift
   * hovers, WASD lean; the thrust, gravity and the air's drag move you. Buildings stop you, and
   * coming down onto the ground you land (hurt, or knocked flat, if it's too hard).
   */
  private jetStep(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker;
    const pack = this.jetpack!.pack;
    const sn = Math.sin(w.yaw),
      cs = Math.cos(w.yaw);
    const j = (w.jet ??= { velocity: new V3(-sn * w.forward + cs * w.side, w.vy, -cs * w.forward - sn * w.side) });
    const full = keys.has('Space');
    const controls = { full, hover: keys.has('ShiftLeft') || keys.has('ShiftRight'), ahead: axis(keys, 'KeyW', 'KeyS'), side: axis(keys, 'KeyD', 'KeyA') };
    // A storm keeps the jet pack on the ground, and throws it about in the air.
    if (this.storm > stormRules.grounds) {
      if (!w.airborne) {
        controls.full = controls.hover = false;
        if (full) this.message('Too stormy to take off', 1);
      } else j.velocity = j.velocity.add(new V3(Math.sin(this.time * 2.3), 0, Math.cos(this.time * 1.9)).scale(stormRules.buffet * dt));
    }
    const air = this.air ? this.air.at(w.x, w.y + 1, w.z) : new V3();
    this.sinkBefore = -j.velocity.y;
    const v = jetpackStep(pack, j.velocity, w.yaw, controls, air, dt, false);
    const from = new V3(w.x, w.y, w.z);
    let { x, y, z } = from.add(v.scale(dt));
    y = Math.min(y, jetpackRules.ceiling, this.headroom(x, z, w.y));
    const { radius, tall } = this.girth;
    for (let pass = 0; pass < 3; pass++) {
      const hit = this.world.solid(x, z, radius, y + 0.3, y + tall);
      if (!hit) break;
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const floor = this.onFoot.ground(x, z, Math.max(y, w.y) + 0.7).y;
    const surface = this.surfaceAt(x, z);
    if (floor < surface - 1.25 && y <= surface - 1.25) {
      // Down into the water: you swim, and it won't burn until you're out.
      pack.thrust = 0;
      Object.assign(w, { x, z, y: surface - 1.25, vy: 0, jet: null, swimming: true, airborne: false });
      this.water?.ripple?.(x, z, 1.5);
      return;
    }
    if (y <= floor) {
      if (full && v.y >= -1) {
        // Still building thrust on the ground.
        y = floor;
        j.velocity = new V3(v.x * 0.5, Math.max(0, v.y), v.z * 0.5);
        Object.assign(w, { x, z, y, vy: 0, airborne: false });
        return;
      }
      // Down: walk away from a soft landing; too hard hurts, and harder still knocks you flat.
      const down = -v.y;
      Object.assign(w, { x, z, y: floor, vy: 0, jet: null, airborne: false, speed: 0, forward: 0, side: 0 });
      if (down > jetpackRules.knock) {
        this.tumble(new V3(v.x, 2, v.z), 'flop');
        this.hurt(6 * (down - this.body.landing));
        return;
      }
      if (down > this.body.landing) this.hurt(6 * (down - this.body.landing));
      this.landed(down);
      return;
    }
    const p = new V3(x, y, z);
    j.velocity = p.sub(from).scale(1 / dt);
    this.moveTo(p, dt);
    w.airborne = true;
  }

  /** The highest your feet can rise at (x, z) from `y` before your head meets a ceiling overhead (Hero Headquarters' slabs and decks). */
  private headroom(x: number, z: number, y: number) {
    return (this.world.ceiling?.(x, z, y + this.girth.tall - 0.05) ?? Infinity) - this.girth.tall;
  }

  /**
   * Flying in Steelsuit's armor: hovering, cruising where the keys say, or boosting the way he
   * looks; down onto the ground without Space, he lands (specs/37-superheroes.md).
   */
  private flyArmor(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      f = w.flight!;
    f.boost = !this.carriesSomeone && keys.has('KeyW') && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    const target = flightTarget(w.yaw, this.lookPitch, f.boost, axis(keys, 'KeyW', 'KeyS'), axis(keys, 'KeyD', 'KeyA'), axis(keys, 'Space', 'KeyC'));
    const k = 1 - Math.exp(-(f.boost ? armorRules.boostRespond : armorRules.respond) * dt);
    const v = f.velocity.add(target.sub(f.velocity).scale(k));
    const from = new V3(w.x, w.y, w.z);
    let { x, y, z } = from.add(v.scale(dt));
    y = Math.min(y, armorRules.ceiling, this.headroom(x, z, w.y));
    for (let pass = 0; pass < 3; pass++) {
      const hit = this.world.solid(x, z, 0.35, y + 0.3, y + 1.7);
      if (!hit) break;
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const floor = this.onFoot.ground(x, z, Math.max(y, w.y) + 0.7).y;
    const surface = this.surfaceAt(x, z);
    if (floor < surface - 1.25 && y <= surface - 1.25) {
      // Down into the water.
      Object.assign(w, { x, z, y: surface - 1.25, vy: 0, flight: null, swimming: true, airborne: false });
      this.water?.ripple?.(x, z, 1.5);
      return;
    }
    if (y <= floor) {
      if (keys.has('Space')) y = floor;
      else {
        // Landed: walk off, hurt only by coming down too hard.
        const down = -v.y;
        const safe = this.body.landing;
        if (down > safe) this.hurt(6 * (down - safe));
        Object.assign(w, { x, z, y: floor, vy: 0, flight: null, airborne: false, speed: 0, forward: 0, side: 0 });
        return;
      }
    }
    const p = new V3(x, y, z);
    f.velocity = p.sub(from).scale(1 / dt);
    this.moveTo(p, dt);
    w.airborne = true;
  }

  /** Gliding on Brooding Benevolent Billionaire's cape: ahead the way he faces, sinking slowly; Space folds it (specs/37-superheroes.md). */
  private glideStep(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      g = w.glide!;
    g.time += dt;
    if (this.spacePressed && g.time > 0.05) {
      // Folded: he drops, keeping his speed.
      w.glide = null;
      w.fling = { vx: g.vx, vz: g.vz };
      return;
    }
    const mode = keys.has('KeyW') ? capeRules.dive : keys.has('KeyS') ? capeRules.slow : capeRules.glide;
    const k = 1 - Math.exp(-capeRules.respond * dt);
    g.vx += (-Math.sin(w.yaw) * mode.speed - g.vx) * k;
    g.vz += (-Math.cos(w.yaw) * mode.speed - g.vz) * k;
    const vy = w.vy + (-mode.sink + (this.sceneLift?.(w.x, w.z) ?? 0) - w.vy) * k;
    const from = new V3(w.x, w.y, w.z);
    w.vy = vy;
    const p = this.flyClear(from.add(new V3(g.vx, vy, g.vz).scale(dt)), dt);
    if (!p) return;
    const moved = p.sub(from).scale(1 / dt);
    g.vx = moved.x;
    g.vz = moved.z;
    this.moveTo(p, dt);
  }

  /** Pulled along the grappling line; at the end he's launched up and forward into a glide. */
  private grappleStep(dt: number) {
    const w = this.walker,
      g = w.grapple!;
    const from = new V3(w.x, w.y, w.z);
    const d = g.to.sub(from);
    const left = d.length();
    const step = capeRules.grapple.pull * dt;
    if (left <= Math.max(capeRules.grapple.arrive, step)) {
      this.moveTo(g.to, dt);
      const { up, ahead } = capeRules.grapple.launch;
      w.grapple = null;
      w.glide = { vx: -Math.sin(w.yaw) * ahead, vz: -Math.cos(w.yaw) * ahead, time: 0 };
      w.vy = up;
      w.airborne = true;
      return;
    }
    const p = this.flyClear(from.add(d.scale(step / left)), dt);
    if (!p) return;
    this.moveTo(p, dt);
  }

  /** Fires the grappling gun along the crosshair: hooked on a wall, it'll bring him up over its top. */
  private fireGrapple(origin: V3, dir: V3) {
    const w = this.walker;
    const hit = this.raycast(origin, dir, capeRules.grapple.range);
    if (!hit || hit.target) return;
    const inward = new V3(dir.x, 0, dir.z);
    const flat = inward.length() > 1e-6 ? inward.normalize() : new V3(0, 0, 0);
    const at = hit.point;
    const probe = at.add(flat.scale(0.3));
    let to = at.add(new V3(0, 1, 0));
    if (flat.length() > 0 && this.world.solid(probe.x, probe.z, 0.05, at.y - 0.05, at.y + 0.05)) {
      // A wall: find its top, and come up just above the edge on this side.
      let top = at.y;
      while (top < at.y + 80 && this.world.solid(probe.x, probe.z, 0.05, top, top + 0.1)) top += 0.25;
      to = new V3(at.x, top + capeRules.grapple.over, at.z).sub(flat.scale(0.45));
    }
    if (this.grappleHook?.(at)) {
      this.shots.push({ weapon: 'grapple', from: this.muzzle(), to: at, hit: 'world' });
      return;
    }
    w.grapple = { hook: at, to };
    w.swing = w.fling = w.flight = w.glide = null;
    w.airborne = true;
    this.shots.push({ weapon: 'grapple', from: this.muzzle(), to: at, hit: 'world' });
  }

  /** Throws a wingblade toward what's under the crosshair. */
  private throwWingblade(origin: V3, dir: V3) {
    const from = this.muzzle();
    const hit = this.raycast(origin, dir, powerStats.wingblade.range);
    const aimed = hit ? hit.point : origin.addScaled(dir, powerStats.wingblade.range);
    const toward = aimed.sub(from);
    const d = toward.length() > 1 && toward.dot(dir) > 0 ? toward.normalize() : dir;
    this.wingblades.push({ position: from, velocity: d.scale(capeRules.wingblade.speed), travelled: 0, back: false, spin: 0 });
    this.shots.push({ weapon: 'wingblade', from, to: from, hit: null });
  }

  /** Wingblades fly out, hit the first thing they meet, and come back to Brooding Benevolent Billionaire's hand. */
  private stepWingblades(dt: number) {
    const w = this.walker;
    const stats = powerStats.wingblade;
    for (const b of [...this.wingblades]) {
      b.spin += dt * 25;
      if (!b.back) {
        const speed = b.velocity.length();
        const step = speed * dt;
        const dir = b.velocity.scale(1 / speed);
        const hit = this.raycast(b.position, dir, step);
        if (hit) {
          hit.target?.hit(stats.damage, { x: dir.x * stats.shove, z: dir.z * stats.shove }, hit.point, false, 'wingblade');
          this.swings.push({ at: hit.point, time: this.time, hit: Boolean(hit.target) });
          b.position = hit.point;
          b.back = true;
          continue;
        }
        b.position = b.position.addScaled(dir, step);
        b.travelled += step;
        if (b.travelled >= stats.range) b.back = true;
        continue;
      }
      // Home to his hand.
      const hand = new V3(w.x, w.y + 1.3, w.z);
      const d = hand.sub(b.position);
      const left = d.length();
      const step = capeRules.wingblade.back * dt;
      if (left <= Math.max(capeRules.wingblade.catch, step)) {
        this.wingblades.splice(this.wingblades.indexOf(b), 1);
        continue;
      }
      b.velocity = d.scale(capeRules.wingblade.back / left);
      b.position = b.position.addScaled(d, step / left);
    }
  }

  /** Mr. Hangreen's smash, ground pound and throw (specs/37-superheroes.md). */
  private useHangreen(dt: number, trigger: boolean) {
    const w = this.walker;
    this.holdOverhead();
    const fire = this.powers.update(dt, trigger);
    if (!fire) return;
    const s = Math.sin(w.yaw),
      c = Math.cos(w.yaw);
    if (fire.power === 'smash') {
      const stats = powerStats.smash;
      this.swing(stats, fire.hand, { shove: stats.shove, weapon: 'smash' });
      // Fists through trees and poles too.
      const at = { x: w.x - s * 1.2, z: w.z - c * 1.2 };
      this.trees?.fell(at.x, at.z, 0.9, -s, -c);
      this.knockPoles(at.x, at.z, 1.2, -s, -c);
      return;
    }
    if (fire.power === 'pound') {
      if (w.airborne || w.fling) {
        // Straight down, to land in a bigger pound.
        w.vy = -hangreenRules.pound.dive;
        if (w.fling) w.fling = { vx: 0, vz: 0 };
        this.diving = true;
        return;
      }
      const p = hangreenRules.pound;
      return this.pound(p.radius, p.damage, p.shove);
    }
    // Throw: lift what's in front of him, or throw what he holds.
    if (this.carrying) return this.throwCarried(this.aimLine().dir);
    if (this.held) {
      const e = this.held;
      this.held = null;
      const { origin, dir } = this.aimLine();
      // At the ground close by: set down gently there (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
      const down = this.setDownAt(origin, dir);
      if (down) {
        e.physics.place(this.world, down.x, down.z, w.yaw + Math.PI / 2);
        e.physics.body.wake();
        return;
      }
      const b = e.physics.body;
      b.velocity = dir.scale(hangreenRules.throw.speed).add(new V3(0, hangreenRules.throw.up, 0));
      b.angular = new V3(2.5, 0.8, 1.5);
      b.wake();
      this.thrown = { e, until: this.time + 4 };
      this.npcs?.alarm?.(w.x, w.z, 30);
      return;
    }
    let best: VehicleEntry | null = null,
      near = hangreenRules.throw.reach;
    for (const e of this.vehicles) {
      if (e === this.current || this.riding(e) || e.spec.kind !== 'car' || e.spec.style === 'transporter' || e.condition <= 0) continue;
      for (const f of e.physics.footprint()) {
        const d = Math.hypot(f.x - w.x, f.z - w.z) - f.radius;
        const ahead = (f.x - w.x) * -s + (f.z - w.z) * -c;
        if (ahead > 0 && d < near) {
          near = d;
          best = e;
        }
      }
    }
    // People, animals and monsters too: whichever is nearest in front.
    let thing: Carriable | null = null;
    const things = [
      ...(this.npcs?.carriables?.(w.x, w.z, hangreenRules.throw.reach + 2) ?? []),
      ...(this.wildlife?.carriables?.(w.x, w.z, hangreenRules.throw.reach + 2) ?? []),
      ...(this.monsters?.carriables?.(w.x, w.z, hangreenRules.throw.reach + 2) ?? []),
      ...(this.police?.carriables(w.x, w.z, hangreenRules.throw.reach + 2) ?? []),
      ...(this.sceneCarriables?.(w.x, w.z, hangreenRules.throw.reach + 2) ?? []),
    ];
    for (const t of things) {
      const d = Math.hypot(t.x - w.x, t.z - w.z) - t.radius;
      const ahead = (t.x - w.x) * -s + (t.z - w.z) * -c;
      if (ahead > 0 && d < near && t.y1 > w.y - 0.5 && t.y0 < w.y + hangreenRules.tall) {
        near = d;
        thing = t;
        best = null;
      }
    }
    if (thing) {
      this.carrying = thing;
      if (thing.kind === 'person') this.offense(thing.police ? 'police' : 'person');
      this.holdOverhead();
      return;
    }
    if (!best) {
      // A car in traffic: its driver jumps out.
      const npc = this.npcs?.carAt?.(w.x - s * 1.6, w.z - c * 1.6, hangreenRules.throw.reach);
      if (npc) best = this.seizeCar(npc.id) ?? null;
    }
    if (!best) return this.message('Nothing to throw', 1.2);
    this.held = best;
    // No tire steps until the throw or drop sets the release velocity.
    if (best.physics instanceof Car && best.physics.spec.physical?.rotation) best.physics.seedWheelRates();
    this.holdOverhead();
  }

  /** Throws what he's carrying along the crosshair: a rag doll on its own, or as a point we move. */
  private throwCarried(dir: V3) {
    const c = this.carrying!;
    this.carrying = null;
    const w = this.walker;
    const at = new V3(w.x, w.y + hangreenRules.throw.carry, w.z);
    const v = dir.scale(hangreenRules.throw.living).add(new V3(0, hangreenRules.throw.up, 0));
    if (!c.toss(v)) this.thrownThings.push({ c, position: at, velocity: v });
    // In a shared town, the server knocks them flying too.
    if (this.shared && c.ref) this.shared.hit(c.ref, 20, { x: v.x, z: v.z }, at, false, 'throw');
    this.npcs?.alarm?.(w.x, w.z, 30);
  }

  /**
   * Where the crosshair meets the ground within `setDown` m of him, at least `clear` m out so the
   * car isn't set on his toes; null if it doesn't.
   */
  private setDownAt(origin: V3, dir: V3): { x: number; z: number } | null {
    const w = this.walker;
    const { setDown, clear } = hangreenRules.throw;
    for (let t = 0.5; t <= setDown * 2; t += 0.25) {
      const p = origin.addScaled(dir, t);
      const out = Math.hypot(p.x - w.x, p.z - w.z);
      if (out > setDown) return null;
      if (p.y > this.world.ground(p.x, p.z, p.y + 1).y) continue;
      const k = Math.max(out, clear) / Math.max(out, 1e-6);
      const s = Math.sin(w.yaw),
        c = Math.cos(w.yaw);
      // Straight out in front if he's looking nearly at his feet.
      return out < 0.3 ? { x: w.x - s * clear, z: w.z - c * clear } : { x: w.x + (p.x - w.x) * k, z: w.z + (p.z - w.z) * k };
    }
    return null;
  }

  /** Things thrown without a rag doll: through the air until they come down. */
  private stepFlying(dt: number) {
    for (const f of [...this.thrownThings]) {
      f.velocity = f.velocity.add(new V3(0, -gravity * dt, 0));
      let p = f.position.addScaled(f.velocity, dt);
      // A wall stops it flat.
      if (this.world.solid(p.x, p.z, 0.3, p.y - 0.3, p.y + 0.3)) {
        p = new V3(f.position.x, p.y, f.position.z);
        f.velocity = new V3(0, Math.min(0, f.velocity.y), 0);
      }
      f.position = p;
      const ground = this.world.ground(p.x, p.z, p.y + 1).y;
      if (p.y > ground + 0.2) {
        f.c.place?.(p);
        continue;
      }
      f.c.place?.(new V3(p.x, ground + 0.2, p.z));
      f.c.land?.(f.velocity.length());
      this.thrownThings.splice(this.thrownThings.indexOf(f), 1);
    }
  }

  /** The held car over his head, turned across his shoulders; or the person or animal he carries. */
  private holdOverhead() {
    const w = this.walker;
    if (this.carrying) this.carrying.hold(new V3(w.x, w.y + hangreenRules.throw.carry, w.z), w.yaw);
    const e = this.held;
    if (!e) return;
    const b = e.physics.body;
    b.position = new V3(w.x, w.y + hangreenRules.throw.over, w.z);
    b.orientation = Quat.fromYawPitchRoll(w.yaw + Math.PI / 2);
    b.velocity = new V3(0, 0, 0);
    b.angular = new V3(0, 0, 0);
    if (e.physics instanceof Car && e.physics.spec.physical?.rotation) e.physics.carried();
    b.wake();
  }

  /**
   * Into a seat: whatever you were doing on foot ends. A web line left on yanked you back to
   * its anchor when you got out, and a car held over Mr. Hangreen's head stayed up there.
   */
  private leaveFoot() {
    Object.assign(this.walker, walkerAtRest());
    this.diving = false;
    this.dropHeld();
  }

  /**
   * Puts the walker at `at` (on the ground there unless `at.y` is given; facing `at.yaw` if
   * given), at rest (`walkerAtRest`), with `state` on top: falling from a door, swimming out
   * of one, standing aboard a boat. Lets go of anything held over Mr. Hangreen's head unless
   * `keepHeld`. The one way the game moves you about.
   */
  placeWalker(at: { x: number; z: number; y?: number; yaw?: number }, state: Partial<Walker> = {}, keepHeld = false) {
    this.dinoControls.cancel();
    const y = at.y ?? this.world.ground(at.x, at.z, 1e4).y;
    Object.assign(this.walker, walkerAtRest(), { x: at.x, y, z: at.z }, at.yaw === undefined ? {} : { yaw: at.yaw }, state);
    this.diving = false;
    if (!keepHeld) this.dropHeld();
  }

  /** Lets go of what's over his head: it drops where it is. */
  private dropHeld() {
    if (this.carrying) {
      const c = this.carrying;
      this.carrying = null;
      const w = this.walker;
      if (!c.toss(new V3(0, 0, 0))) this.thrownThings.push({ c, position: new V3(w.x, w.y + hangreenRules.throw.carry, w.z), velocity: new V3(0, 0, 0) });
    }
    if (!this.held) return;
    this.held.physics.body.wake();
    this.held = null;
  }

  /** A shockwave around his feet: everything nearby thrown, poles knocked down, him unhurt. */
  private pound(radius: number, damage: number, shove: number) {
    const w = this.walker;
    const at = new V3(w.x, w.y + 0.3, w.z);
    this.blast(at, { damage, radius, shove }, { spare: true, dust: true, weapon: 'pound' });
    this.knockPoles(w.x, w.z, radius / 2);
    this.pounds.push({ x: w.x, y: w.y, z: w.z, radius, time: this.time });
    this.poundCount++;
  }

  /** Coming down: a dive lands in a big pound; any hard enough landing sends a shockwave. */
  private landed(down: number) {
    if (this.heroId !== 'hangreen') return;
    if (this.diving) {
      this.diving = false;
      const a = hangreenRules.pound.air;
      return this.pound(a.radius, a.damage, a.shove);
    }
    const { min, full } = hangreenRules.shock;
    if (down <= min) return;
    const k = Math.min(1, down / full);
    const p = hangreenRules.pound;
    this.pound(p.radius * k, p.damage * k, p.shove * k);
  }

  /**
   * Running into things: trees in his way fall, poles go down, and (fast enough) whatever's in
   * front of him is bowled over.
   */
  private smashThrough(x: number, z: number, dt: number) {
    const w = this.walker;
    const vx = (x - w.x) / dt,
      vz = (z - w.z) / dt;
    const speed = Math.hypot(vx, vz);
    if (speed < hangreenRules.fell.speed) return;
    const ux = vx / speed,
      uz = vz / speed;
    this.trees?.fell(x + ux * 0.5, z + uz * 0.5, hangreenRules.radius + 0.4, ux, uz);
    this.knockPoles(x + ux * 0.5, z + uz * 0.5, hangreenRules.radius + 0.4, ux, uz);
    if (speed < hangreenRules.slam.speed) return;
    // Whatever's in reach ahead is bowled over, each thing at most every `every` seconds.
    const r = hangreenRules.slam;
    for (const [key, at] of this.slammed) if (this.time - at > r.every) this.slammed.delete(key);
    for (const t of this.targetsNear(x, z, r.range + 2)) {
      const dx = t.x - x,
        dz = t.z - z;
      const d = Math.hypot(dx, dz);
      if (d - t.radius > r.range || t.y1 < w.y + 0.1 || t.y0 > w.y + hangreenRules.tall) continue;
      if (d > 0.01 && (dx * ux + dz * uz) / d < Math.cos(r.spread / 2)) continue;
      const key = t.ref ? `${t.ref.on}:${t.ref.id}` : `${t.kind}:${Math.round(t.x * 2)},${Math.round(t.z * 2)}`;
      if (this.slammed.has(key)) continue;
      this.slammed.set(key, this.time);
      const ax = d > 0.01 ? dx / d : ux,
        az = d > 0.01 ? dz / d : uz;
      t.hit(r.damage, { x: (ax + ux) * 0.5 * r.shove, z: (az + uz) * 0.5 * r.shove }, new V3(t.x - ax * t.radius, w.y + 1.2, t.z - az * t.radius), true, 'smash');
      this.swings.push({ at: new V3(t.x, w.y + 1.2, t.z), time: this.time, hit: true });
    }
  }

  /** Street furniture within `radius` of (x, z) knocked flat, falling along (dx, dz) (away from him if not given). */
  private knockPoles(x: number, z: number, radius: number, dx?: number, dz?: number) {
    const f = this.furniture;
    if (!f) return;
    const w = this.walker;
    for (const p of [...f.around(x, z, radius + 1)]) {
      if (p.state !== 'up' || Math.hypot(p.x - x, p.z - z) > radius) continue;
      const ax = dx ?? p.x - w.x,
        az = dz ?? p.z - w.z;
      const l = Math.hypot(ax, az) || 1;
      const v = { x: (ax / l) * 20, y: 0, z: (az / l) * 20 };
      // Struck as a fast car would strike it, from just behind it.
      const striker = { physics: { footprint: () => [{ x: p.x - (ax / l) * 0.4, z: p.z - (az / l) * 0.4, radius: 0.3, y0: p.y, y1: p.y + 2.5 }], body: { velocity: v } } };
      f.strike([striker], 1 / 60, () => {});
    }
  }

  /** The car your costume comes with (specs/37-superheroes.md). */
  get heroCar() {
    return this.heroId ? heroCars[this.heroId] : undefined;
  }

  /**
   * F as a hero with a car: Brooding Benevolent Billionaire's Nightcar or Webshot's Webcar rolls up beside him,
   * on the first clear spot (specs/37-superheroes.md).
   */
  callCar(): boolean {
    const w = this.walker;
    const model = this.heroCar;
    if (!model || this.mode !== 'foot' || this.paused || w.tumble || this.helpless || this.wanted?.jailed) return false;
    const spot = this.besideYou(specs[model]);
    if (spot) {
      const { x, y, z, yaw } = spot;
      let e = this.byId.get(model);
      if (e && (this.riding(e) || this.mode === e.id)) return false;
      if (!e) {
        e = this.build({ id: model, model, x, y, z, yaw });
        if (model === 'nightcar') e.loadout = { weapon: 'guns', ram: false, armor: true, ammo: mountStats.guns.ammo };
        this.addVehicle(e);
      } else {
        // It comes good as new: a burning or burnt-out one blew up beside him.
        e.spot = { ...e.spot, x, y, z, yaw };
        this.restore(e, { x, z });
        if (e.loadout?.weapon) e.loadout.ammo = mountStats[e.loadout.weapon].ammo;
        this.park(e.physics);
      }
      this.message(`Here comes the ${e.spec.name}!`, 2);
      return true;
    }
    this.message(`No room for the ${specs[model].name} here`, 2);
    return false;
  }

  /**
   * A clear spot for a car of `spec` right beside you on foot, with a door facing you: on your
   * right or left (a little farther out if there's no room), else ahead or behind you turned
   * side-on. Null if there's no room.
   */
  private besideYou(spec: VehicleSpec): { x: number; y: number; z: number; yaw: number } | null {
    const w = this.walker;
    const a = capeRules.nightcar.aside;
    // Farther out when there's no room, but never so far its door is out of reach (3 m).
    const far = Math.min(a + 1.2, doorReach(spec) + 0.65 + 2.9);
    const tries: [number, number][] = [
      [-Math.PI / 2, a],
      [Math.PI / 2, a],
      [-Math.PI / 2, far],
      [Math.PI / 2, far],
      [0, a + 0.6],
      [Math.PI, a + 0.6],
    ];
    for (const [turn, distance] of tries) {
      const bearing = w.yaw + turn;
      const x = w.x - Math.sin(bearing) * distance,
        z = w.z - Math.cos(bearing) * distance;
      // Beside you it faces your way; ahead or behind, it's turned side-on to you.
      const yaw = turn === 0 || turn === Math.PI ? w.yaw + Math.PI / 2 : w.yaw;
      const y = this.world.ground(x, z, w.y + 3).y;
      if (Math.abs(y - w.y) > 2.5) continue;
      // Room for its whole length: three circles along it, clear of buildings, trees and poles.
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      if ([-1.9, 0, 1.9].some((k) => this.world.solid(x + fx * k, z + fz * k, 1.15, y + 0.3, y + 1.4))) continue;
      return { x, y, z, yaw };
    }
    return null;
  }


  /** Flying free after letting go: gravity, a little steering, until you land. */
  private flyStep(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      f = w.fling!;
    const sn = Math.sin(w.yaw),
      cs = Math.cos(w.yaw);
    const ahead = axis(keys, 'KeyW', 'KeyS'),
      side = axis(keys, 'KeyD', 'KeyA');
    f.vx += (-sn * ahead + cs * side) * webRules.airControl * dt;
    f.vz += (-cs * ahead - sn * side) * webRules.airControl * dt;
    const k = Math.exp(-webRules.drag * dt);
    f.vx *= k;
    f.vz *= k;
    w.vy -= gravity * dt;
    const from = new V3(w.x, w.y, w.z);
    const p = this.flyClear(from.add(new V3(f.vx, w.vy, f.vz).scale(dt)), dt);
    if (!p) return;
    const moved = p.sub(from).scale(1 / dt);
    f.vx = moved.x;
    f.vz = moved.z;
    this.moveTo(p, dt);
  }

  /**
   * Keeps a flying or swinging body out of walls and above the ground, landing it (and ending
   * the swing or flight) when it comes down, or dropping it into the water to swim. Returns
   * where it can go, or null once it has landed.
   */
  private flyClear(p: V3, dt: number): V3 | null {
    const w = this.walker;
    let { x, y, z } = p;
    for (let pass = 0; pass < 3; pass++) {
      const hit = this.world.solid(x, z, 0.35, y + 0.3, y + 1.7);
      if (!hit) break;
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const floor = this.onFoot.ground(x, z, Math.max(y, w.y) + 0.7).y;
    const surface = this.surfaceAt(x, z);
    if (floor < surface - 1.25 && y <= surface - 1.25) {
      // Into the water.
      Object.assign(w, { x, z, y: surface - 1.25, vy: 0, swing: null, fling: null, glide: null, grapple: null, swimming: true, airborne: false });
      this.water?.ripple?.(x, z, 1.5);
      return null;
    }
    if (y > floor) return new V3(x, y, z);
    const down = (w.y - y) / dt;
    if (w.swing) {
      // Swinging along the ground: feet on it, sliding a little.
      return new V3(w.x + (x - w.x) * Math.exp(-3 * dt), floor, w.z + (z - w.z) * Math.exp(-3 * dt));
    }
    // Landed.
    const safe = this.body.landing;
    if (down > safe && !this.diving) this.hurt(6 * (down - safe));
    Object.assign(w, { x, z, y: floor, vy: 0, fling: null, glide: null, grapple: null, airborne: false, speed: 0, forward: 0, side: 0 });
    this.landed(down);
    return null;
  }

  /** Moves the walker to `p` this step, with its speeds for the animation. */
  private moveTo(p: V3, dt: number) {
    const w = this.walker;
    const sn = Math.sin(w.yaw),
      cs = Math.cos(w.yaw);
    const mx = (p.x - w.x) / dt,
      mz = (p.z - w.z) / dt;
    w.speed = Math.hypot(mx, mz);
    w.forward = -mx * sn - mz * cs;
    w.side = mx * cs - mz * sn;
    w.vy = (p.y - w.y) / dt;
    w.x = p.x;
    w.y = p.y;
    w.z = p.z;
    const floor = this.onFoot.ground(p.x, p.z, p.y + 0.7).y;
    w.airborne = p.y > floor + 0.05;
    w.swimming = w.underwater = false;
  }

  /**
   * A bat swing or a punch (`hand`): everything within reach in the weapon's arc in front is
   * hit and shoved, by the bat 3 m/s and by a fist 1.5 m/s. A hero's blows shove and name
   * themselves in `o`.
   */
  private swing(stats: WeaponStats, hand?: 'left' | 'right', o?: { shove: number; weapon?: PowerId; move?: ClawMove }) {
    const w = this.walker;
    const fx = -Math.sin(w.yaw),
      fz = -Math.cos(w.yaw);
    const shove = o?.shove ?? (hand ? 1.5 : 3);
    const swing = { at: new V3(w.x + fx * (hand ? 0.7 : 1), w.y + (hand ? 1.4 : 1.1), w.z + fz * (hand ? 0.7 : 1)), time: this.time, hit: false, hand, move: o?.move };
    this.swings.push(swing);
    for (const t of this.targetsNear(w.x, w.z, stats.range + 1)) {
      const dx = t.x - w.x,
        dz = t.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d - t.radius > stats.range || t.y1 < w.y + 0.1 || t.y0 > w.y + 1.9) continue;
      if (d > 0.01 && (dx * fx + dz * fz) / d < Math.cos(stats.spread / 2)) continue;
      const ux = d > 0.01 ? dx / d : fx,
        uz = d > 0.01 ? dz / d : fz;
      t.hit(stats.damage, { x: ux * shove, z: uz * shove }, new V3(t.x - ux * t.radius, w.y + 1, t.z - uz * t.radius), true, o ? o.weapon : hand ? undefined : 'bat');
      swing.hit = true;
    }
  }

  /**
   * Everything shootable near (x, z): townspeople, dogs, NPC cars, animals and (unless `fleet`
   * is false) your parked vehicles.
   */
  private targetsNear(x: number, z: number, range: number, fleet = true, innocent = false): Target[] {
    const out = [
      ...(this.npcs?.targets?.(x, z, range) ?? []),
      ...(this.wildlife?.targets?.(x, z, range) ?? []),
      ...(this.horses?.targets(x, z, range) ?? []),
      ...(this.monsters?.targets(x, z, range) ?? []),
      ...this.herds().flatMap((h) => h.targets(x, z, range)),
      ...(this.sealife?.targets?.(x, z, range) ?? []),
      ...(this.police?.targets(x, z, range) ?? []),
      ...this.rivalTargets(x, z, range),
    ];
    for (const e of fleet ? this.vehicles : []) {
      if (e === this.current) continue;
      const b = e.physics.body.position;
      if (Math.hypot(b.x - x, b.z - z) > range + 8) continue;
      const hit = this.vehicleHit(e);
      const townCar = e.parked !== undefined || e.taken;
      for (const c of e.physics.footprint()) out.push({ kind: 'vehicle', ...c, police: e.pursuer, tracked: e.pursuer && this.wanted?.tracks(e), townCar, down: () => isWrecked(e), hit });
    }
    // Other players' police, hit here and worn down on their devices.
    if (fleet) out.push(...(this.escorts?.targets(x, z, range) ?? []));
    // Parked cars still drawn as scenery: hit, one becomes a real vehicle and takes it (specs/28-parked-cars.md).
    for (const s of fleet ? this.parkedScenery(x, z, range + 4) : []) {
      const hit: Target['hit'] = (...a) => {
        if (a[4] === 'web' || this.parkedLive.has(s.id)) return;
        this.vehicleHit(this.wakeParked(s))(...a);
      };
      const down = () => {
        const e = this.entry('parked-' + s.id);
        return !!e && isWrecked(e);
      };
      for (const c of this.parkedBody(s)) out.push({ kind: 'vehicle', ...c, townCar: true, down, hit });
    }
    // In a shared town, hits on its NPCs go to the server too.
    const shared = this.shared;
    if (shared)
      for (let i = 0; i < out.length; i++) {
        const t = out[i];
        const ref = t.ref;
        if (ref)
          out[i] = {
            ...t,
            hit: (damage, push, point, melee, weapon) => {
              t.hit(damage, push, point, melee, weapon);
              shared.hit(ref, damage, push, point, melee, weapon);
            },
          };
      }
    // Hitting the police or a person, or wrecking a town car, is an offense if a cop sees it
    // (and adds up toward a call if none does): not when it's the military's fire.
    const scene = this.sceneTargets?.(x, z, range) ?? [];
    if (innocent) return [...out, ...scene];
    return [
      ...scene,
      ...out.map((t) =>
      t.police || t.kind === 'person'
        ? {
            ...t,
            hit: (...a: Parameters<Target['hit']>) => {
              // Knocked out or wrecked by this hit: a police takedown.
              const was = t.down?.();
              t.hit(...a);
              this.offense(t.police ? (!was && !t.tracked && t.down?.() ? 'takedown' : 'police') : 'person');
            },
          }
        : t.townCar
          ? {
              ...t,
              hit: (...a: Parameters<Target['hit']>) => {
                const was = t.down?.();
                t.hit(...a);
                if (!was && t.down?.()) this.offense('wreck');
              },
            }
          : t,
      ),
    ];
  }

  /** A shot, swing or power landing on one of the vehicles. */
  private vehicleHit(e: VehicleEntry): Target['hit'] {
    return (damage, push, point, _melee, weapon) => {
      if (this.vehicleHitHook?.(e, weapon, damage)) return;
      if (weapon === 'web') return;
      if (e.pursuer) this.wanted?.struck(e);
      this.shootVehicle(e, damage, point, push);
      // Mr. Hangreen's fists shove a car too, lighter cars more (specs/37-superheroes.md).
      if (weapon === 'smash' && e !== this.held) {
        const b = e.physics.body;
        const k = Math.min(1.5, 1500 / e.spec.mass);
        b.velocity = b.velocity.add(new V3(push.x * k, Math.hypot(push.x, push.z) * 0.3 * k, push.z * k));
        b.wake();
      }
    };
  }

  /** A hero's hit on another player in a match does the power's match damage (specs/37-superheroes.md). */
  /**
   * Other players near (x, z), a hero's hits on them evened out. The parts of one player's car
   * share a hit, and keep sharing it, so a blast counts once (specs/36-explosions.md).
   */
  private rivalTargets(x: number, z: number, range: number): Target[] {
    const targets = this.rivals?.targets(x, z, range) ?? [];
    if (!this.heroId) return targets;
    const wrapped = new Map<Target['hit'], Target['hit']>();
    return targets.map((t) => {
      let hit = wrapped.get(t.hit);
      if (!hit) wrapped.set(t.hit, (hit = this.evenedOut(t.hit)));
      return { ...t, hit };
    });
  }

  private evenedOut(hit: Target['hit']): Target['hit'] {
    return (damage, push, point, melee, weapon) => {
      const power = weapon && weapon in powerStats ? powerStats[weapon as PowerId] : null;
      hit(power ? power.matchDamage : melee && !weapon ? heroMatch.punch : damage, push, point, melee, weapon);
    };
  }

  /** The first thing along a line: a target, a building or the ground. */
  raycast(origin: V3, dir: V3, range: number): { point: V3; target?: Target } | null {
    let best: { t: number; target?: Target } | null = null;
    for (const t of this.targetsNear(origin.x, origin.z, range)) {
      const hit = rayCylinder(origin, dir, t);
      if (hit !== null && hit <= range && (!best || hit < best.t)) best = { t: hit, target: t };
    }
    // Along the line for buildings, trees, poles and the ground, up to the nearest target: a
    // probe every `rayRules.step` m as wide as the step, so the probes overlap and nothing thin
    // slips between them, then a fine look only where one touches something (finding 4.23).
    const limit = best ? best.t : range;
    const R = rayRules;
    const below = (q: V3) => q.y <= this.world.ground(q.x, q.z, q.y + 0.5).y;
    const inside = (q: V3, r: number) => below(q) || this.world.solid(q.x, q.z, r, q.y - r, q.y + r) !== null;
    let prev = 0;
    for (let t = Math.min(R.step / 2, limit); ; t = Math.min(t + R.step, limit)) {
      if (inside(origin.addScaled(dir, t), R.step / 2 + R.fine)) {
        // The first fine sample inside, from where the last probe left off.
        const end = Math.min(t + R.step / 2, limit);
        let lo = prev;
        for (let u = prev; u <= end + 1e-9; u += R.fine) {
          if (inside(origin.addScaled(dir, u), R.fine / 2)) {
            // Narrow down where it crossed, with a probe as thin as a bullet.
            let hi = u;
            for (let k = 0; k < 8; k++) {
              const mid = (lo + hi) / 2;
              if (inside(origin.addScaled(dir, mid), 0.01)) hi = mid;
              else lo = mid;
            }
            return { point: origin.addScaled(dir, hi) };
          }
          lo = u;
        }
      }
      prev = Math.min(t + R.step / 2, limit);
      if (t >= limit) break;
    }
    return best ? { point: origin.addScaled(dir, best.t), target: best.target } : null;
  }

  /**
   * One of your chasing cruisers (or your roadblock's), `vid`, hit on another player's device:
   * `points` of wear and a shove (m/s), lighter for a heavier car. False if it isn't one of them.
   */
  hitEscort(vid: string, points: number, push: { x: number; z: number }) {
    const w = this.wanted;
    const e = w ? w.cruisers().find((c) => c.id === vid) : undefined;
    if (!e) return false;
    this.wearAndShove(e, points, push);
    return true;
  }

  /**
   * A car of your own you left standing (`vid`), hit on another player's device: the same wear
   * and shove. False if it isn't one, or you're driving it.
   */
  hitOwn(vid: string, points: number, push: { x: number; z: number }) {
    const e = this.byId.get(vid);
    if (!e || !this.isOwnVehicle(e) || e === this.current || this.riding(e)) return false;
    this.wearAndShove(e, points, push);
    return true;
  }

  private wearAndShove(e: VehicleEntry, points: number, push: { x: number; z: number }) {
    this.wear(e, points);
    const b = e.physics.body;
    const k = Math.min(1, blastRules.shoveMass / e.spec.mass);
    b.velocity = b.velocity.add(new V3(push.x * k, Math.hypot(push.x, push.z) * 0.5 * k, push.z * k));
    b.wake();
  }

  /** Wears a vehicle down by `points` of damage (claws, smashes, poles and blasts). */
  damageVehicle(e: VehicleEntry, points: number) {
    this.wear(e, points);
  }

  /**
   * Takes damage points off a vehicle's toughness, after its armor and ram plate take their
   * share. At 0% it catches fire, and well past it, it explodes (specs/36-explosions.md).
   */
  private wear(e: VehicleEntry, points: number, front = false) {
    if (e.burnt || points <= 0) return;
    this.noteWreck(e);
    const most = toughness(e.spec);
    const before = e.condition;
    const left = (e.condition / 100) * most - points * crashShare(e.loadout, front);
    e.condition = Math.max(0, (left / most) * 100);
    if (e.physics instanceof Car) e.physics.power = enginePower(e.condition);
    const mine = e === this.current && this.mode === e.id;
    if (!burns(e.spec)) {
      if (mine && before > 0 && e.condition <= 0) this.message('Wrecked · Delete to tow', 4);
      return;
    }
    const next = fate(left, most);
    const lit = e.burning === undefined;
    if (next === 'explode') e.burning = Math.min(e.burning ?? Infinity, blastRules.chain);
    else if (next === 'fire' && lit) e.burning = blastRules.fuse;
    if (mine && lit && e.burning !== undefined) this.message('On fire! Get out · E', 4);
  }

  /** A shot or swing at one of your vehicles: a little wear and, on a car, a small dent. */
  private shootVehicle(e: VehicleEntry, damage: number, point: V3, push: { x: number; z: number }) {
    this.wear(e, damage * 0.3);
    const p = e.physics;
    if (!(p instanceof Car)) return;
    const b = p.body;
    const base = b.position.add(b.up.scale(-p.cgHeight));
    const local = b.orientation.unrotate(point.sub(base));
    const inward = b.orientation.unrotate(new V3(push.x, 0, push.z)).normalize();
    e.dents.push({ point: [local.x, local.y, local.z], normal: [inward.x, inward.y, inward.z], depth: Math.min(0.08, damage * 0.003) });
  }

  // ---------------------------------------------------------------------------------------
  // Garages and car weapons

  /**
   * Fits weapons, a ram plate, armor, looks or paint to a vehicle. Bikes only take paint. Returns
   * false if the change isn't allowed. A new weapon comes fully loaded.
   */
  fit(e: VehicleEntry, change: Partial<Omit<Loadout, 'ammo' | 'badge'>> & { badge?: Badge | null; paint?: number; tires?: Tires; look?: CarLook }): boolean {
    const spec = e.spec;
    if (spec.kind !== 'car') return false;
    if (spec.bike && (change.weapon || change.ram || change.armor)) return false;
    if (change.tires !== undefined && change.tires !== 'standard' && !takesTires(spec)) return false;
    if (change.badge && !takesBadge(spec, change.badge)) return false;
    if (change.look && !takesLook(spec)) return false;
    if (change.tires !== undefined) e.physics.tires = change.tires;
    const lo = (e.loadout ??= emptyLoadout());
    if (change.weapon !== undefined && change.weapon !== lo.weapon) {
      lo.weapon = change.weapon;
      lo.ammo = change.weapon ? mountStats[change.weapon].ammo : 0;
    }
    if (change.ram !== undefined) lo.ram = change.ram;
    if (change.armor !== undefined) lo.armor = change.armor;
    // Its own things only, one at a time: undefined takes one off.
    let look: CarLook | undefined = change.look ? { ...e.look, ...change.look } : e.look;
    // A checker cab's stripe has the sides to itself.
    const sides = look?.stripe === 'side' || look?.stripe === 'flames';
    if (sides && change.badge === 'checker') look = { ...look, stripe: undefined, stripeColor: undefined };
    else if (sides && change.look?.stripe && lo.badge === 'checker') lo.badge = 'taxi';
    look = readLook(lookCode(look), spec);
    if (look) e.look = look;
    else delete e.look;
    if (change.badge) lo.badge = change.badge;
    else if (change.badge === null) delete lo.badge;
    // A checker cab is yellow, till you paint it.
    if (change.badge === 'checker') e.paint = cabYellow;
    if (change.paint !== undefined) e.paint = change.paint;
    return true;
  }

  private repair(e: VehicleEntry) {
    e.condition = 100;
    e.burning = undefined;
    e.burnt = false;
    e.crushed = false;
    e.dents.length = 0;
    if (e.physics instanceof Car || e.physics instanceof Boat) e.physics.power = enginePower(100);
  }

  private visitGarage(e: VehicleEntry, g: Garage) {
    this.repair(e);
    const lo = e.loadout;
    if (lo?.weapon) lo.ammo = mountStats[lo.weapon].ammo;
    this.message(`Repaired${lo?.weapon ? ' and reloaded' : ''} at ${g.name || 'the garage'}`, 3);
  }

  /** Stopping on a garage pad for a second opens it, once per visit. */
  private checkGarage(c: VehicleEntry, dt: number) {
    const p = c.physics;
    const at = p.body.position;
    const latch = this.garageLatch;
    if (latch && Math.hypot(at.x - latch.x, at.z - latch.z) > garageRules.leave) this.garageLatch = null;
    const g = p instanceof Car && !p.trailer ? this.garages.find((g) => Math.hypot(g.x - at.x, g.z - at.z) <= garageRules.reach) : undefined;
    if (!g || g === this.garageLatch || Math.abs(p.speed) > garageRules.still) {
      this.garageWait = 0;
      return;
    }
    this.garageWait += dt;
    if (this.garageWait < garageRules.wait) return;
    this.garageWait = 0;
    this.garageLatch = g;
    this.visitGarage(c, g);
    // Vehicles that come armed get no parts menu.
    if (c.spec.kind !== 'car' || !c.spec.turret) this.onGarage?.(g, c);
  }

  private random() {
    this.aimSeed = (Math.imul(this.aimSeed, 1664525) + 1013904223) >>> 0;
    return this.aimSeed / 4294967296;
  }

  /** Where a car's weapon fires from: the roof mount, alternating barrels for the guns. */
  private mountPoint(c: VehicleEntry, weapon: MountId, side: number) {
    const spec = c.spec;
    if (spec.kind !== 'car') return c.physics.body.position;
    const m = muzzleAt(spec, weapon, side);
    return c.physics.toWorld(new V3(m.x, m.y, m.z));
  }

  /** The car's line of fire, turned toward a target close to it. */
  private mountAim(c: VehicleEntry, from: V3, range: number) {
    const b = c.physics.body;
    const f = b.forward;
    let best: { angle: number; dir: V3 } | null = null;
    for (const t of this.targetsNear(from.x, from.z, range)) {
      const to = new V3(t.x, (t.y0 + t.y1) / 2, t.z).sub(from);
      const d = to.length();
      if (d < 1 || d > range) continue;
      const dir = to.scale(1 / d);
      // Heading only: a target below the roof line still counts as straight ahead.
      const flat = Math.hypot(dir.x, dir.z) || 1;
      const angle = Math.acos(clamp((dir.x * f.x + dir.z * f.z) / (flat * (Math.hypot(f.x, f.z) || 1)), -1, 1));
      if (angle <= autoAim && (!best || angle < best.angle)) best = { angle, dir };
    }
    if (best) return best.dir;
    // Otherwise straight ahead, dipping to chest height 40 m out.
    const ground = this.world.ground(from.x + f.x * 40, from.z + f.z * 40, from.y + 20).y;
    return f.add(new V3(0, (ground + 1 - from.y) / 40 - f.y, 0)).normalize();
  }

  /** The gun you man from a friend's vehicle (riding in its gunner's seat), and the ride, if you do. */
  get gunnerSeat(): { ride: Ride; gun: TurretSpec } | null {
    const p = this.mode === 'passenger' ? this.passenger : null;
    const ride = p ? this.rides?.get(p.driver) : undefined;
    const gun = ride ? gunOf(rideSpec(ride)) : undefined;
    return p && ride && gun && gun.gunner === p.seat && gun.weapon === 'lmg' ? { ride, gun } : null;
  }

  /**
   * Manning a friend's gun from the gunner's seat (specs/49-the-tide-things.md#dees-boat): it
   * swings to where you look, and the mouse fires it from its muzzle as the driver's would.
   */
  private manGun(dt: number, keys: ReadonlySet<string>) {
    const seat = this.gunnerSeat;
    if (!seat) {
      this.gunnerAim = null;
      return;
    }
    const { ride, gun: t } = seat;
    const q = ride.orientation;
    const aim = (this.gunnerAim ??= { yaw: 0, pitch: 0 });
    const pivot = ride.position.add(q.rotate(new V3(t.ring[0], t.ring[1] + t.gun[1], t.ring[2])));
    let local: V3;
    if (this.aimRay) {
      const dir = this.aimRay.dir.normalize();
      const hit = this.raycast(this.aimRay.origin.addScaled(dir, 2), dir, 500);
      const target = hit ? hit.point : this.aimRay.origin.addScaled(dir, 500);
      local = q.unrotate(target.sub(pivot));
    } else {
      const f = q.rotate(new V3(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw)));
      const flat = Math.hypot(f.x, f.z) || 1;
      local = q.unrotate(new V3((f.x / flat) * Math.cos(this.lookPitch), Math.sin(this.lookPitch), (f.z / flat) * Math.cos(this.lookPitch)));
    }
    const want = aimOf(local);
    this.gunOutOfReach = !reaches(t, want);
    slewTurret(aim, want, t, dt);
    const held = keys.has('Mouse0');
    this.gunnerReload = Math.max(held ? -dt : 0, this.gunnerReload - dt);
    if (!held) return;
    const w = turretWeapons.lmg;
    while (this.gunnerReload <= 1e-9) {
      this.gunnerReload += w.rate;
      const m = muzzleOf(t, aim);
      const from = ride.position.add(q.rotate(new V3(m.x, m.y, m.z)));
      const g = gunDirection(aim);
      const d = this.jitter(q.rotate(new V3(g.x, g.y, g.z)).normalize(), w.spread);
      const hit = this.raycast(from, d, w.range);
      if (hit?.target) hit.target.hit(w.damage, { x: d.x * 2, z: d.z * 2 }, hit.point, false, 'pistol');
      this.shots.push({ weapon: 'lmg', from, to: hit ? hit.point : from.addScaled(d, w.range), hit: hit ? (hit.target?.kind ?? 'world') : null });
    }
  }

  /** A small random turn of `dir` within a cone of full angle `spread`. */
  private jitter(dir: V3, spread: number) {
    if (!spread) return dir;
    const side = Math.abs(dir.y) < 0.9 ? new V3(0, 1, 0).cross(dir).normalize() : new V3(1, 0, 0);
    const up = dir.cross(side).normalize();
    const off = Math.tan((spread / 2) * Math.sqrt(this.random())),
      turn = this.random() * Math.PI * 2;
    return dir.add(side.scale(Math.cos(turn) * off)).add(up.scale(Math.sin(turn) * off)).normalize();
  }

  /** Fires the car's mounted weapon while the left mouse button is held. */
  private useMount(c: VehicleEntry, dt: number, keys: ReadonlySet<string>) {
    const lo = c.loadout;
    if (!lo?.weapon || !(c.physics instanceof Car)) return;
    const { shots, empty } = this.mount.update(dt, keys.has('Mouse0'), lo);
    if (empty) this.dryFire = true;
    if (!shots) return;
    const stats = mountStats[lo.weapon];
    for (let k = 0; k < shots; k++) {
      if (lo.weapon === 'guns') {
        this.mount.barrel = -this.mount.barrel;
        const from = this.mountPoint(c, 'guns', this.mount.barrel);
        const d = this.jitter(this.mountAim(c, from, stats.range), stats.spread);
        const hit = this.raycast(from, d, stats.range);
        const to = hit ? hit.point : from.addScaled(d, stats.range);
        // Monster weaknesses treat machine-gun bullets like the pistol's.
        if (hit?.target) hit.target.hit(stats.damage, { x: d.x * 2, z: d.z * 2 }, hit.point, false, 'pistol');
        this.shots.push({ weapon: 'guns', from, to, hit: hit ? (hit.target?.kind ?? 'world') : null });
      } else {
        const from = this.mountPoint(c, 'rockets', 0);
        const d = this.mountAim(c, from, stats.range);
        this.rockets.push({ position: from, velocity: d.scale(stats.speed!), travelled: 0 });
        this.shots.push({ weapon: 'rockets', from, to: from.addScaled(d, 1.5), hit: null });
      }
    }
    const at = c.physics.body.position;
    this.npcs?.alarm?.(at.x, at.z, 40);
  }

  /**
   * A turret swings to where you look (the point under the crosshair, or along the look) and
   * fires while the left button is held: the machine gun at its rate, the cannon one shell
   * per reload ([military vehicles](../../specs/39-military-vehicles.md)). The machine gun's
   * shots show and sound as the car's machine guns, the cannon's as a rocket's launch.
   */
  private useTurret(c: VehicleEntry, dt: number, keys: ReadonlySet<string>) {
    const spec = c.spec;
    const p = c.physics;
    if (spec.kind === 'plane' && spec.rocketPods) this.firePods(c, spec.rocketPods, dt, keys);
    const t = gunOf(spec);
    if (!t) return;
    // A friend in the gunner's seat has it: it follows them, and they fire it.
    if (t.gunner !== undefined && this.crewAim) {
      c.turret = { ...this.crewAim };
      c.reload = 0;
      return;
    }
    const aim = (c.turret ??= { yaw: t.yawCenter ?? 0, pitch: t.yawCenter ? t.elevation[0] / 2 : 0 });
    const b = p.body;
    let local: V3;
    if (this.aimRay) {
      // At whatever the crosshair is on, from the gun's pivot.
      const dir = this.aimRay.dir.normalize();
      const hit = this.raycast(this.aimRay.origin.addScaled(dir, spec.length), dir, 500);
      const target = hit ? hit.point : this.aimRay.origin.addScaled(dir, 500 + spec.length);
      const pivot = p.toWorld(new V3(t.ring[0], t.ring[1] + t.gun[1], t.ring[2]));
      local = b.orientation.unrotate(target.sub(pivot));
    } else if (c.orbit) {
      // The AC-130's gunner: out the left side, turned and tipped by the look.
      const yaw = Math.PI / 2 + this.lookYaw,
        pitch = this.lookPitch;
      local = new V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    } else if (spec.kind === 'plane') {
      // A gunship's gun: along the view.
      local = b.orientation.unrotate(this.viewAim);
    } else {
      // Along the look: its heading from the hull's, and its pitch from the horizon.
      const level = b.orientation.rotate(new V3(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw)));
      const flat = Math.hypot(level.x, level.z) || 1;
      const c0 = Math.cos(this.lookPitch);
      local = b.orientation.unrotate(new V3((level.x / flat) * c0, Math.sin(this.lookPitch), (level.z / flat) * c0));
    }
    const want = aimOf(local);
    this.gunOutOfReach = !reaches(t, want);
    slewTurret(aim, want, t, dt);
    const firing = held(keys, 'primary') && c.condition > 0;
    c.reload = Math.max(firing ? -dt : 0, (c.reload ?? 0) - dt);
    if (!firing) return;
    const fire = () => {
      const m = muzzleOf(t, aim);
      const from = p.toWorld(new V3(m.x, m.y, m.z));
      const g = gunDirection(aim);
      return { from, dir: b.orientation.rotate(new V3(g.x, g.y, g.z)).normalize() };
    };
    if (t.weapon === 'water') {
      // The water cannon: a burst of water every so often. It wets where it lands once it gets
      // there, putting out fires and burning vehicles, and hurts nobody.
      const w = turretWeapons.water;
      while (c.reload <= 1e-9) {
        c.reload += w.rate;
        const { from, dir } = fire();
        const { at, time } = this.waterArc(from, dir.scale(w.speed));
        const flight = time * w.pace;
        this.spray.push({ at, left: flight });
        this.shots.push({ weapon: 'water', from, to: at, hit: null, time: flight });
      }
      return;
    }
    if (t.weapon === 'lmg' || t.weapon === 'chaingun') {
      const w = turretWeapons[t.weapon];
      while (c.reload <= 1e-9) {
        c.reload += w.rate;
        const { from, dir } = fire();
        const d = this.jitter(dir, w.spread);
        const hit = this.raycast(from, d, w.range);
        // Monster weaknesses treat machine-gun bullets like the pistol's, as the car's guns.
        const gunship = c.id === 'park-apache';
        if (hit?.target) hit.target.hit(w.damage, { x: d.x * 2, z: d.z * 2 }, hit.point, false, gunship && isDinoRef(hit.target.ref?.on) ? 'gunship' : 'pistol');
        this.shots.push({ weapon: t.weapon, from, to: hit ? hit.point : from.addScaled(d, w.range), hit: hit ? (hit.target?.kind ?? 'world') : null });
        // The chain gun's rounds burst where they land.
        if (hit && 'burst' in w) this.blast(hit.point, w.burst, { gunship });
      }
    } else {
      if (c.reload > 1e-9) return;
      // The tank's cannon, or the AC-130's howitzer: flying it or from the gunner's seat, but only
      // in the air, where its shells land well clear of it.
      if (t.weapon === 'howitzer' && !(p instanceof Plane && p.airborne && !p.crashed)) return this.message('Take off first', 2);
      const w = t.weapon === 'howitzer' ? turretWeapons.howitzer : turretWeapons.cannon;
      c.reload = w.reload;
      const { from, dir } = fire();
      this.rockets.push({ position: from, velocity: dir.scale(w.speed), travelled: 0, range: w.range, power: w.power, shell: true });
      this.shots.push({ weapon: 'cannon', from, to: from.addScaled(dir, 3), hit: null });
      // The recoil rocks the hull back.
      b.wake();
      b.velocity = b.velocity.addScaled(dir, -0.35);
    }
    this.npcs?.alarm?.(b.position.x, b.position.z, 60);
  }

  /** Bursts of the fire engine's water still in the air: where each comes down, and in how long. */
  private spray: { at: V3; left: number }[] = [];

  /**
   * Where water thrown from `from` at `velocity` comes down, and how long its arc takes: on the
   * ground, or on whatever stands in the arc's way, a wall, a vehicle or a person.
   */
  private waterArc(from: V3, velocity: V3) {
    const step = 0.05;
    // Everything near the arc's vertical plane, which is all it can meet.
    const flat = Math.hypot(velocity.x, velocity.z) || 1;
    const ux = velocity.x / flat,
      uz = velocity.z / flat;
    const targets = this.targetsNear(from.x, from.z, 150).filter((t) => {
      const dx = t.x - from.x,
        dz = t.z - from.z;
      return dx * ux + dz * uz > -t.radius && Math.abs(dx * uz - dz * ux) <= t.radius + 0.5;
    });
    let at = from,
      v = velocity;
    for (let k = 0; k < 160; k++) {
      const next = at.addScaled(v, step);
      v = new V3(v.x, v.y - gravity * step, v.z);
      const chord = next.sub(at);
      const length = chord.length();
      const dir = chord.scale(1 / (length || 1));
      let hit = length + 1;
      for (const t of targets) hit = Math.min(hit, rayCylinder(at, dir, t) ?? Infinity);
      // The ground and walls, every half meter along this piece of the arc.
      const pieces = Math.max(1, Math.ceil(length / 0.5));
      for (let i = 1; i <= pieces; i++) {
        const s = (length * i) / pieces;
        if (s > hit) break;
        const p = at.addScaled(dir, s);
        const ground = this.world.ground(p.x, p.z, p.y + 0.5).y;
        if (p.y <= ground) return { at: new V3(p.x, ground, p.z), time: (k + i / pieces) * step };
        if (this.world.solid(p.x, p.z, 0.05, p.y - 0.05, p.y + 0.05)) return { at: p, time: (k + i / pieces) * step };
      }
      if (hit <= length) return { at: at.addScaled(dir, hit), time: (k + hit / (length || 1)) * step };
      at = next;
    }
    return { at, time: 160 * step };
  }

  /** The fire engine's water arriving: fires where it lands cool, and burning vehicles there stop. */
  private stepSpray(dt: number) {
    if (!this.spray.length) return;
    const w = turretWeapons.water;
    for (const drop of this.spray) {
      drop.left -= dt;
      if (drop.left > 0) continue;
      this.fires?.douse(drop.at, w.radius, w.rate);
      for (const e of this.vehicles)
        if (e.burning !== undefined && Math.hypot(e.physics.body.position.x - drop.at.x, e.physics.body.position.z - drop.at.z) < w.radius + 2) e.burning = undefined;
    }
    this.spray = this.spray.filter((d) => d.left > 0);
  }

  /** Retardant falling from the tanker: where each burst comes down, and in how long. */
  private retardant: { at: V3; left: number; radius: number }[] = [];
  /** The tanker flies empty, with the smokejumpers in the back instead (specs/63-fire-season.md#smokejumpers). */
  tanksDry = false;
  /** Retardant has landed at (x, z), coating `radius` m: the activities coat a wildfire's ground there. */
  onRetardant?: (x: number, z: number, radius: number) => void;

  /**
   * The Cal Fire tanker's primary action (the click): a burst of retardant from the belly every `rate` s while held, as
   * long as you like ([cargo plane](../../specs/27-cargo-plane.md#retardant)).
   */
  private dropRetardant(c: VehicleEntry, r: NonNullable<PlaneSpec['retardant']>, dt: number, keys: ReadonlySet<string>) {
    const pouring = held(keys, 'primary') && c.condition > 0 && !this.tanksDry;
    c.dropping = Math.max(pouring ? -dt : 0, (c.dropping ?? 0) - dt);
    if (!pouring) return;
    const p = c.physics;
    while (c.dropping <= 1e-9) {
      c.dropping += r.rate;
      const from = p.toWorld(new V3(r.belly[0], r.belly[1], r.belly[2]));
      const { at, time } = this.retardantFall(from, p.body.velocity, r);
      this.retardant.push({ at, left: time, radius: r.radius });
      this.shots.push({ weapon: 'retardant', from, to: at, hit: null, time });
    }
  }

  /**
   * Where marker smoke thrown now would land (specs/63-fire-season.md#you-have-the-radio): the way
   * you face, 35 m off looking level, as far as 70 m looking up and as near as 6 m looking down.
   */
  throwAim(): { x: number; y: number; z: number } | null {
    const w = this.walker;
    if (this.mode !== 'foot' || w.swimming || w.fall || this.helpless) return null;
    const off = clamp(35 + this.lookPitch * 100, 6, 70);
    const x = w.x - Math.sin(w.yaw) * off,
      z = w.z - Math.cos(w.yaw) * off;
    return { x, y: this.world.ground(x, z, 1e4).y, z };
  }

  /** The parked tanker flown along by Vega, with you on the ground: where she is, and whether she's dropping; null sends her home. */
  flyTanker(pose: { x: number; y: number; z: number; yaw: number; vx: number; vz: number } | null, pouring: boolean) {
    const e = this.byId.get('cargo');
    if (!e || e.spec.kind !== 'plane' || e.id === this.mode) return;
    if (!pose) {
      if (!e.flown) return;
      e.flown = false;
      this.goHome(e);
      return;
    }
    const b = e.physics.body;
    if (!e.flown) e.dropping = 0;
    e.flown = true;
    b.position = new V3(pose.x, pose.y, pose.z);
    b.orientation = Quat.fromYawPitchRoll(pose.yaw);
    b.velocity = new V3(pose.vx, 0, pose.vz);
    (e.physics as Plane).engine = 0.7;
    const r = e.spec.retardant;
    if (!pouring || !r) return;
    // One burst a step at most, as often as hers come when you fly her.
    if (this.time < (e.dropping ?? 0)) return;
    e.dropping = this.time + r.rate;
    const from = e.physics.toWorld(new V3(r.belly[0], r.belly[1], r.belly[2]));
    const { at, time } = this.retardantFall(from, b.velocity, r);
    this.retardant.push({ at, left: time, radius: r.radius });
    this.shots.push({ weapon: 'retardant', from, to: at, hit: null, time });
  }

  /** Where retardant let go now would land, from the tanker you're flying, and how far round it coats, m; null on the ground or in anything else. */
  retardantAim(): { x: number; y: number; z: number; radius: number } | null {
    const e = this.current,
      p = this.plane;
    if (!e || !p || e.spec.kind !== 'plane' || !e.spec.retardant || !p.airborne || p.crashed) return null;
    const r = e.spec.retardant;
    const { at } = this.retardantFall(p.toWorld(new V3(r.belly[0], r.belly[1], r.belly[2])), p.body.velocity, r);
    return { x: at.x, y: at.y, z: at.z, radius: r.radius };
  }

  /** Where retardant let go at `from` moving at `velocity` lands: slowing across the ground, falling no faster than `fall`. */
  private retardantFall(from: V3, velocity: V3, r: NonNullable<PlaneSpec['retardant']>) {
    const step = 0.05;
    let x = from.x,
      y = from.y,
      z = from.z,
      vx = velocity.x,
      vy = velocity.y,
      vz = velocity.z;
    const slow = Math.exp(-r.drag * step);
    for (let k = 1; k <= 600; k++) {
      vx *= slow;
      vz *= slow;
      vy = Math.max(vy - gravity * step, -r.fall);
      x += vx * step;
      y += vy * step;
      z += vz * step;
      const ground = this.world.ground(x, z, y + 1).y;
      if (y <= ground) return { at: new V3(x, ground, z), time: k * step };
    }
    return { at: new V3(x, this.world.ground(x, z, y + 1).y, z), time: 600 * step };
  }

  /** Retardant arriving: fires within its circle go out, burning vehicles stop, and a wildfire's ground there is coated. */
  private stepRetardant(dt: number) {
    if (!this.retardant.length) return;
    for (const drop of this.retardant) {
      drop.left -= dt;
      if (drop.left > 0) continue;
      // Thick enough to put out any patch it covers.
      this.fires?.douse(drop.at, drop.radius, 100 / fireRules.douse / 0.5);
      for (const e of this.vehicles)
        if (e.burning !== undefined && Math.hypot(e.physics.body.position.x - drop.at.x, e.physics.body.position.z - drop.at.z) < drop.radius + 2) e.burning = undefined;
      this.onRetardant?.(drop.at.x, drop.at.z, drop.radius);
    }
    this.retardant = this.retardant.filter((d) => d.left > 0);
  }

  /** The Apache's and the Iskra's rocket pods: one rocket along the nose while its secondary action (Q) is held, left and right in turn. */
  private firePods(c: VehicleEntry, pods: readonly (readonly [number, number, number])[], dt: number, keys: ReadonlySet<string>) {
    const w = turretWeapons.hydra;
    const pod = (c.pods ??= { next: 0, side: 0 });
    const p = c.physics;
    const firing = held(keys, 'secondary') && c.condition > 0 && !(p instanceof Plane && p.crashed);
    pod.next = Math.max(firing ? -dt : 0, pod.next - dt);
    if (!firing) return;
    // A jet flies faster than the rockets do alone, so there they leave with its speed as well.
    const speed = w.speed + (p instanceof Helicopter ? 0 : Math.max(0, p.body.velocity.dot(p.body.forward)));
    while (pod.next <= 1e-9) {
      pod.next += w.rate;
      const [x, y, z] = pods[pod.side];
      pod.side = (pod.side + 1) % pods.length;
      const from = p.toWorld(new V3(x, y, z - 1));
      const dir = p.body.forward;
      this.rockets.push({ position: from, velocity: dir.scale(speed), travelled: 0, range: w.range, gunship: c.id === 'park-apache' });
      this.shots.push({ weapon: 'rockets', from, to: from.addScaled(dir, 1.5), hit: null });
    }
    this.npcs?.alarm?.(p.body.position.x, p.body.position.z, 60);
  }

  /**
   * A fighter's weapons (specs/39-military-vehicles.md#the-f-16): the Vulcan on the click, and its
   * Sidewinders. While the secondary action is held the seeker looks along the nose for a vehicle to
   * lock onto; letting go fires at it, or, with no lock, puts the seeker away. A tap fires straight.
   */
  private useFighter(c: VehicleEntry, f: NonNullable<PlaneSpec['fighter']>, dt: number, keys: ReadonlySet<string>) {
    const p = c.physics;
    if (c.condition <= 0 || (p instanceof Plane && p.crashed)) {
      this.seeker = seekerOff();
      return;
    }
    this.fireNoseGun(c, f.gun, fighterWeapons.vulcan, 'vulcan', dt, keys);
    const rail = (c.pods ??= { next: 0, side: 0 });
    rail.next = Math.max(0, rail.next - dt);
    if (held(keys, 'secondary')) return this.seek(p.body.position, p.body.forward, dt, rail.next <= 0);
    const { state, at, pressed } = this.seeker;
    this.seeker = seekerOff();
    if (rail.next > 0) return;
    if (state === 'locked' && at) this.fireSidewinder(c, f.rails, rail, at);
    else if (pressed > 0 && pressed <= seekerRules.tap) this.fireSidewinder(c, f.rails, rail);
  }

  /** The seeker looks ten times a second, keeping to what it's on if it can. It locks once a missile is `ready` to go. */
  private seek(from: V3, forward: V3, dt: number, ready: boolean) {
    const s = this.seeker;
    if (s.state === 'off') s.state = 'search';
    s.pressed += dt;
    s.scan -= dt;
    if (s.scan <= 0) {
      s.scan = seekerRules.scan;
      const points = this.heatSources(from, seekerRules.range);
      const tracked = s.at ? this.nearestPoint(points, s.at, 15) : -1;
      const keeps = tracked >= 0 && seekerPick(from, forward, [points[tracked]], s.state === 'locked' ? seekerRules.keep : seekerRules.cone) === 0;
      const pick = keeps ? tracked : seekerPick(from, forward, points);
      if (pick < 0) Object.assign(s, { state: 'search', at: undefined, held: 0 });
      else {
        if (!keeps) Object.assign(s, { state: 'locking', held: 0 });
        s.at = new V3(points[pick].x, points[pick].y, points[pick].z);
      }
    }
    if (s.state === 'locking') {
      s.held += dt;
      if (s.held >= seekerRules.lockTime && ready) s.state = 'locked';
    }
  }

  /** A Sidewinder off each wingtip in turn, guided to `target` if the seeker had one. */
  private fireSidewinder(c: VehicleEntry, rails: NonNullable<PlaneSpec['fighter']>['rails'], rail: { next: number; side: number }, target?: V3) {
    const w = fighterWeapons.sidewinder,
      b = c.physics.body;
    rail.next = w.reload;
    const from = c.physics.toWorld(new V3(...rails[rail.side]));
    rail.side = (rail.side + 1) % rails.length;
    this.rockets.push({
      position: from,
      velocity: b.velocity.add(b.forward.scale(w.launch)),
      travelled: 0,
      range: w.range,
      power: w.power,
      missile: true,
      seek: target ? { at: target, velocity: new V3(0, 0, 0), distance: target.sub(from).length() } : undefined,
    });
    this.shots.push({ weapon: 'sidewinder', from, to: from.addScaled(b.forward, 2), hit: null });
  }

  /** A gun fixed in an airplane's nose or wing root, firing along the nose while the click is held: the F-16's Vulcan, the Iskra's cannon. */
  private fireNoseGun(c: VehicleEntry, muzzle: readonly [number, number, number], gun: typeof fighterWeapons.vulcan, weapon: 'vulcan' | 'chaingun', dt: number, keys: ReadonlySet<string>) {
    const p = c.physics,
      b = p.body;
    const firing = held(keys, 'primary') && c.condition > 0 && !(p instanceof Plane && p.crashed);
    c.reload = Math.max(firing ? -dt : 0, (c.reload ?? 0) - dt);
    if (!firing) return;
    while (c.reload <= 1e-9) {
      c.reload += gun.rate;
      const from = p.toWorld(new V3(...muzzle));
      const d = this.jitter(b.forward, gun.spread);
      const hit = this.raycast(from, d, gun.range);
      if (hit?.target) hit.target.hit(gun.damage, { x: d.x * 2, z: d.z * 2 }, hit.point, false, 'pistol');
      this.shots.push({ weapon, from, to: hit ? hit.point : from.addScaled(d, gun.range), hit: hit ? (hit.target?.kind ?? 'world') : null });
      if (hit) this.blast(hit.point, gun.burst);
    }
    this.npcs?.alarm?.(b.position.x, b.position.z, 60);
  }

  /** What a heat-seeker sees within `range`: the middles of vehicles' parts, yours left out. */
  private heatSources(at: V3, range: number) {
    return this.targetsNear(at.x, at.z, range)
      .filter((t) => t.kind === 'vehicle' || t.kind === 'car')
      .map((t) => ({ x: t.x, y: (t.y0 + t.y1) / 2, z: t.z }));
  }

  /** The index of the point nearest `to` within `within` m, or -1. */
  private nearestPoint(points: readonly { x: number; y: number; z: number }[], to: V3, within: number) {
    let best = -1,
      bestD = within;
    points.forEach((q, i) => {
      const d = Math.hypot(q.x - to.x, q.y - to.y, q.z - to.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** A Sidewinder in flight: speeding up, and steering to its target while it still sees it. */
  private guide(r: Rocket, dt: number) {
    const w = fighterWeapons.sidewinder;
    const seek = r.seek;
    if (seek) {
      // Find it again where it should be now.
      const guess = seek.at.addScaled(seek.velocity, dt);
      const points = this.heatSources(guess, 30);
      const k = this.nearestPoint(points, guess, 15);
      if (k < 0) r.seek = undefined;
      else {
        const now = new V3(points[k].x, points[k].y, points[k].z);
        // Its velocity, smoothed over the jitter of which part of it is nearest.
        const k8 = Math.min(1, dt * 8);
        seek.velocity = seek.velocity.scale(1 - k8).addScaled(now.sub(seek.at).scale(1 / dt), k8);
        seek.at = now;
        r.velocity = steerMissile(r.position, r.velocity, now, seek.velocity, dt);
        return;
      }
    }
    const speed = Math.min(w.speed, r.velocity.length() + w.accel * dt);
    r.velocity = r.velocity.normalize().scale(speed);
  }

  /** Rockets fly straight and burst on the first thing they reach, or at the end of their range. */
  private flyRockets(dt: number) {
    const stats = mountStats.rockets;
    for (const r of [...this.rockets]) {
      if (r.missile) {
        this.guide(r, dt);
        // A guided missile bursts as it passes its target, at its closest.
        const seek = r.seek;
        if (seek) {
          const d = seek.at.sub(r.position).length();
          if (d < fighterWeapons.sidewinder.fuse && d > seek.distance) {
            this.burst(r.position, r.power);
            this.rockets.splice(this.rockets.indexOf(r), 1);
            continue;
          }
          seek.distance = d;
        }
      }
      const speed = r.velocity.length();
      const step = speed * dt;
      const dir = r.velocity.scale(1 / speed);
      let hit = this.raycast(r.position, dir, step);
      // The military's: through their own, and bursting as it passes you.
      if (r.police) {
        if (hit?.target?.police && hit.target.kind === 'vehicle') hit = null;
        const near = this.policeFuse(r.position, dir, step);
        if (near !== null && (!hit || near < hit.point.sub(r.position).length())) hit = { point: r.position.addScaled(dir, near) };
      }
      if (hit || r.travelled + step >= (r.range ?? stats.range)) {
        this.burst(hit ? hit.point : r.position.addScaled(dir, step), r.power, r.shell, r.gunship, r.police);
        this.rockets.splice(this.rockets.indexOf(r), 1);
        continue;
      }
      r.position = r.position.addScaled(dir, step);
      r.travelled += step;
    }
  }

  /** A rocket's burst: damage falling off to nothing at the blast radius, shoving things away. */
  private burst(point: V3, power?: BlastPower, shell?: boolean, gunship?: boolean, police?: boolean) {
    const { damage, radius } = mountStats.rockets;
    this.blast(point, power ?? { damage, radius: radius!, shove: 6 }, { rocket: true, shell, gunship, police });
  }

  /** How far along a step (from `from`, `step` m along `dir`) the military's rocket or shell passes within its fuse of you, or null. */
  private policeFuse(from: V3, dir: V3, step: number) {
    const c = this.current;
    const me = c && this.mode === c.id ? c.physics.body.position : new V3(this.walker.x, this.walker.y + 1, this.walker.z);
    const t = clamp(me.sub(from).dot(dir), 0, step);
    return from.addScaled(dir, t).sub(me).length() < policeFuse ? t : null;
  }

  /**
   * A round from the military's guns that hits you (specs/32-wanted.md#five-stars-the-military):
   * `foot` damage on foot; in a vehicle, `wear` to it and a share of that to you. Hits a moment
   * apart hurt no more than the worst of them.
   */
  policeRound(foot: number, wear: number, at: V3, dir: V3) {
    const c = this.current;
    if (!c || this.mode !== c.id) return this.hurt(foot);
    this.shootVehicle(c, wear / 0.3, at, { x: dir.x, z: dir.z });
    this.hurt(wear * strikeRules.cabin);
  }

  // ---------------------------------------------------------------------------------------
  // Fire and explosions (specs/36-explosions.md)

  /** Burning vehicles count down to their explosion; NPC cars that blew up blast too. */
  private burn(dt: number) {
    for (const e of this.vehicles) {
      if (e.burning === undefined) continue;
      e.burning -= dt;
      if (e.burning <= 0) this.explode(e);
    }
    const booms = this.npcs?.explosions;
    if (booms?.length) for (const b of booms.splice(0)) this.blast(new V3(b.x, b.y, b.z), blastRules.vehicle, { remote: b.remote });
  }

  /**
   * Town vehicles damaged here while they stood idle, for the shared town's server to keep
   * (docs/object-model-design.md). The one you drive isn't one: its damage goes with you.
   */
  readonly wrecked = new Set<string>();
  /** Town vehicles the server keeps somewhere or damaged: they stay as it says, rather than going home. */
  readonly recorded = new Set<string>();
  /** The server's records of parked cars still scenery here, for when they're woken. */
  private readonly parkedRecords = new Map<string, { cd: number; fi?: 1; bt?: 1 }>();

  private noteWreck(e: VehicleEntry) {
    if ((this.isTownVehicle(e) || this.isOwnVehicle(e)) && e.id !== this.mode && !this.riding(e)) this.wrecked.add(e.id);
  }

  /** The server's record of town vehicle `id`: worse damage, burning, or a burnt-out shell (no second blast). It never mends one. */
  applyRecord(id: string, dm: { cd: number; fi?: 1; bt?: 1 }) {
    const e = this.byId.get(id);
    // A parked car still scenery here takes it when it's woken.
    if (!e && id.startsWith('parked-')) this.parkedRecords.set(id, dm);
    if (!e || e === this.current) return;
    if (dm.bt && !e.burnt) {
      e.burning = undefined;
      e.burnt = true;
      e.condition = 0;
      const p = e.physics;
      if (p instanceof Car || p instanceof Boat) p.power = 0;
      return;
    }
    if (dm.cd < e.condition) {
      e.condition = dm.cd;
      if (e.physics instanceof Car) e.physics.power = enginePower(e.condition);
    }
    // Set alight elsewhere: it burns here too, and if word of its blowing up never comes, it goes up a little after.
    if (dm.fi && !e.burnt && e.burning === undefined) e.burning = blastRules.fuse + 1;
  }

  /** One of your vehicles blows up: it hops, it's left a charred shell, and it blasts around it. */
  private explode(e: VehicleEntry) {
    this.noteWreck(e);
    e.burning = undefined;
    e.burnt = true;
    e.condition = 0;
    const p = e.physics;
    const b = p.body;
    const at = b.position;
    if (p instanceof Car || p instanceof Boat) p.power = 0;
    else {
      p.controls = { ...p.controls, throttle: 0 };
      p.engine = 0;
      e.autopilot = undefined;
      // On the ground it's done for; in the air it falls until it hits something.
      if (!p.airborne && !p.crashed) p.crash('Blown up');
      e.crashHurt = true;
    }
    if (!b.sleeping || !(p instanceof Plane)) {
      b.wake();
      b.velocity = b.velocity.add(new V3(0, blastRules.hop, 0));
      b.angular = b.angular.add(b.forward.scale(0.8));
    }
    const ejected = e === this.current && this.mode === e.id;
    if (ejected) this.blowOut(e);
    this.blast(at, blastRules.vehicle, { source: e, spare: ejected });
  }

  /** Thrown out beside the vehicle that blew up under you, hurt. */
  private blowOut(e: VehicleEntry) {
    const p = e.physics;
    const b = p.body;
    const door = this.entryPoint(e.id, -1);
    const floor = this.world.ground(door.x, door.z, door.y + 1).y;
    const wet = this.surfaceAt(door.x, door.z) > floor + 1.25;
    if (p instanceof Car) p.controls = { throttle: 0, brake: 0.02, steer: 0, handbrake: false };
    p.driven = false;
    this.placeWalker({ x: door.x, z: door.z, y: Math.max(floor, door.y - 0.8), yaw: b.yaw }, { swimming: wet });
    this.mode = 'foot';
    this.center();
    if (!wet) this.tumble(b.velocity.add(b.right.scale(-5)).add(new V3(0, 4, 0)), 'flop');
    this.hurt(blastRules.eject, true);
  }

  /**
   * A blast at `point`: everything within its radius is hurt and shoved, falling off to
   * nothing at the edge. `source` is the vehicle that blew up (spared), `spare` leaves you out
   * (thrown out and hurt already), and `remote` skips the NPCs the server has blasted itself.
   */
  blast(
    point: V3,
    power: BlastPower,
    o: { source?: VehicleEntry; spare?: boolean; remote?: boolean; rocket?: boolean; shell?: boolean; dust?: boolean; gunship?: boolean; weapon?: HitWeapon; police?: boolean } = {},
  ) {
    let targets = this.targetsNear(point.x, point.z, power.radius + 8, false, o.police);
    if (o.gunship) targets = targets.map((t) => (isDinoRef(t.ref?.on) ? { ...t, hit: (damage, push, at, melee) => t.hit(damage, push, at, melee, 'gunship') } : t));
    blastTargets(targets, point, power, o.remote ? (t) => Boolean(t.ref) : undefined, o.weapon ?? (o.rocket ? 'rpg' : 'shotgun'));
    // Other players' police it caught: their devices take the blast, and it's attacking the police.
    if (!o.remote && !o.police && this.escorts?.blast(point, power)) this.offense('police');
    // Parked cars still drawn as scenery that it reaches become real, to be worn and shoved below.
    if (!o.remote)
      for (const s of this.parkedScenery(point.x, point.z, power.radius + 4))
        if (this.parkedBody(s).some((c) => falloff(blastDistance(c, point), power.radius) > 0)) this.wakeParked(s);
    for (const e of this.vehicles) {
      // The military's fire spares their own.
      if (e === o.source || this.riding(e) || (o.police && e.pursuer)) continue;
      const pos = e.physics.body.position;
      if (Math.hypot(pos.x - point.x, pos.z - point.z) > power.radius + 10) continue;
      const d = Math.min(...e.physics.footprint().map((c) => blastDistance(c, point)));
      const f = falloff(d, power.radius);
      if (f <= 0) continue;
      const points = power.damage * f;
      const was = isWrecked(e);
      this.wear(e, points);
      // A town car wrecked by it is an offense (not when it's the military's, or another device's, blast).
      if (!was && isWrecked(e) && (e.parked !== undefined || e.taken) && !o.police && !o.remote) this.offense('wreck');
      // Police after you, caught in it: attacking the police, and a takedown if it's wrecked.
      if (e.pursuer && !was && !o.remote) this.hitPolice(e);
      // The military's blasts, like their rounds, hurt no more than the worst of several at once.
      if (e === this.current && this.mode === e.id && !o.spare) this.hurt(points * blastRules.cabin, !o.police);
      // Away and up, less for heavy vehicles: wrecks too.
      const p = e.physics;
      const away = new V3(pos.x - point.x, 0, pos.z - point.z);
      const dir = away.length() > 0.01 ? away.normalize() : new V3(0, 0, 0);
      const kick = power.shove * f * Math.min(1, blastRules.shoveMass / e.spec.mass);
      p.body.wake();
      // Away through its middle, and up under its near side, so a light vehicle close to a big
      // blast rolls away from it as well as flying (specs/36-explosions.md#blast-damage).
      const b = p.body;
      b.velocity = b.velocity.add(dir.scale(kick));
      const half = 'width' in e.spec ? e.spec.width / 2 : Math.max(...p.footprint().map((c) => Math.hypot(c.x - b.position.x, c.z - b.position.z) + c.radius));
      const near = b.position.add(dir.scale(-blastRules.lift * half));
      b.applyImpulse(new V3(0, b.mass * kick * 0.5, 0), near);
    }
    const w = this.walker;
    if (this.mode === 'foot' && !o.spare && !w.fall) {
      const f = falloff(blastDistance({ x: w.x, z: w.z, y0: w.y, y1: w.y + 1.8, radius: 0.35 }, point), power.radius);
      const damage = power.damage * f;
      if (damage > blastRules.tumble) {
        const away = new V3(w.x - point.x, 0, w.z - point.z);
        const dir = away.length() > 0.01 ? away.normalize() : new V3(0, 0, 1);
        this.tumble(dir.scale(power.shove * f).add(new V3(0, power.shove * f * 0.6, 0)), 'flop');
      }
      if (damage > 0) this.hurt(damage, !o.police);
    }
    // A shockwave is dust, not fire.
    if (!o.dust) this.blasts.push({ at: point, time: this.time, big: power === blastRules.vehicle || undefined, shell: o.shell || undefined, remote: o.remote || undefined });
    if (!o.remote) this.npcs?.alarm?.(point.x, point.z, blastRules.alarm);
    this.horses?.alarm(point.x, point.z);
  }

  // ---------------------------------------------------------------------------------------
  // Car damage

  private damage(e: VehicleEntry, hit: { speed: number; point: V3; normal: V3 }) {
    const p = e.physics;
    // Mountain bike suspension absorbs normal downhill trail bumps & jump landings without
    // wrecking the bike (tree/wall/car impacts still damage normally).
    if (e.spec.kind === 'car' && e.spec.style === 'mountainBike' && hit.normal.y > 0.55 && hit.speed < 11) return;
    // A hit still settling (a hull squashing into the ground over several steps) is charged
    // once: only what a harder impact adds.
    const prior = e.struck && e.struck.until > this.time ? e.struck.speed : 0;
    if (hit.speed <= prior) return;
    e.struck = { speed: hit.speed, until: this.time + damageRules.settle };
    // A real crash: traffic nearby slows down past it.
    if (hit.speed > crashNotice && prior <= crashNotice) this.npcs?.crashed?.(hit.point.x, hit.point.z, hit.speed);
    // A ram plate takes front hits (the contact pushes the car backward); armor halves all.
    const front = hit.normal.dot(p.body.forward) < -0.5;
    this.wear(e, conditionLoss(hit.speed) - conditionLoss(prior), front);
    // An aircraft hit hard in the air, by another (a mid-air collision) or anything else its
    // own checks don't see, is a crash (specs/14-car-damage.md#condition).
    if (p instanceof Plane && p.airborne && !p.crashed && hit.speed > crashRules.air) p.crash('Collided in the air');
    // Only cars show dents.
    if (!(p instanceof Car)) return;
    // Into the model frame: the origin is on the ground below the center of gravity.
    const b = p.body;
    const base = b.position.add(b.up.scale(-p.cgHeight));
    const point = b.orientation.unrotate(hit.point.sub(base));
    const normal = b.orientation.unrotate(hit.normal).normalize();
    e.dents.push({
      // On the body, though the contact was measured at a corner beside it.
      point: onBody([point.x, point.y, point.z], p.spec),
      normal: [normal.x, normal.y, normal.z],
      depth: (hit.speed - Math.max(damageRules.free, prior)) * damageRules.dentPerSpeed,
    });
  }

  // ---------------------------------------------------------------------------------------
  // Water and breath

  /** Height of the water surface at (x, z) right now, as hull `owner` (if any) feels it. */
  surfaceAt(x: number, z: number, owner?: string) {
    return this.water ? this.water.surface(x, z, this.time, owner) : this.world.waterLevel;
  }

  /** Hulls moving over the water leave wakes, and a hull landing from a jump splashes (specs/20-water.md#wakes). */
  private stirWater() {
    for (const e of this.vehicles) {
      if (this.riding(e)) continue;
      const p = e.physics,
        spec = e.spec;
      const b = p.body;
      if (p instanceof Boat && p.splashdown > 0 && spec.kind === 'boat') {
        const y = this.surfaceAt(b.position.x, b.position.z);
        this.splashes.push({ x: b.position.x, y, z: b.position.z, speed: p.splashdown, width: spec.width });
        // Don't let the queue grow if nothing draws it (tests, a hidden tab).
        if (this.splashes.length > 32) this.splashes.shift();
        this.water?.ripple?.(b.position.x, b.position.z, Math.min(2, p.splashdown / 2));
        p.splashdown = 0;
      }
      if (!this.water?.wake) continue;
      const afloat = p instanceof Boat ? p.afloat : p instanceof Plane && spec.kind === 'plane' && spec.floats ? p.afloat : false;
      // The stern, or the floats' heels.
      const back = spec.kind === 'boat' ? spec.length * 0.45 : spec.kind === 'plane' && spec.floats ? spec.floats.back : 0;
      const forward = b.forward;
      const speed = afloat ? Math.hypot(b.velocity.x, b.velocity.z) : 0;
      this.water.wake(e.id, b.position.x - forward.x * back, b.position.z - forward.z * back, speed, spec.mass);
    }
  }

  /** True when the water is over the eyes in the current vehicle. */
  cabinFlooded() {
    const e = this.current;
    if (!e) return false;
    const eye = e.physics.toWorld(new V3(...e.spec.eye));
    return eye.y < this.surfaceAt(eye.x, eye.z);
  }

  /** Holding your breath under water; out of air, you drown. */
  private breathe(dt: number) {
    const under = this.mode === 'foot' ? this.walker.underwater : this.cabinFlooded();
    if (!under) {
      this.breath = Math.min(breathRules.max, this.breath + breathRules.refill * dt);
      return;
    }
    if (this.mode !== 'foot' && this.noticeTime < 0.3) this.message(this.movingExit ? 'Sinking! Double-tap E to get out' : 'Sinking! E to get out', 1);
    this.breath = Math.max(0, this.breath - dt);
    if (this.breath > 0 || this.knockedOut > 0) return;
    this.health = Math.max(0, this.health - breathRules.drown * dt);
    this.lastHurt = this.time;
    if (this.health <= 0) this.knockOut();
  }

  // ---------------------------------------------------------------------------------------
  // Health

  /**
   * Applies damage, unless the player was hurt moments ago. Another player's hit in a match
   * (`unguarded`) always lands.
   */
  hurt(amount: number, unguarded = false) {
    if (amount <= 0 || this.knockedOut > 0) return;
    // A hero takes only his share (specs/37-superheroes.md).
    amount *= this.body.takes;
    const guarded = !unguarded && this.time < this.guard.until;
    const charged = guarded ? amount - this.guard.most : amount;
    if (charged <= 0) return;
    if (guarded) this.guard.most = amount;
    else this.guard = { until: this.time + healthRules.grace, most: Math.max(amount, this.time < this.guard.until ? this.guard.most : 0) };
    this.lastHurt = this.time;
    this.health = Math.max(0, this.health - charged);
    if (this.health > 0) {
      if (charged >= 15) this.message('Ouch!', 1.2);
      return;
    }
    this.knockOut();
  }

  /** Whether a hit of `amount` would hurt now, past the grace of the hits before it. */
  private wouldHurt(amount: number) {
    return this.time >= this.guard.until || amount * this.body.takes > this.guard.most;
  }

  /** On foot at `p` at once, out of whatever you were in (a match starting). */
  place(p: { x: number; z: number; yaw: number }) {
    this.grabbed = null;
    this.shelter = null;
    this.lift = null;
    this.liftPanel = null;
    this.halved = false;
    this.horses?.release();
    this.binoculars = 0;
    if (this.mode === 'passenger') this.leaveRide('');
    const e = this.current;
    if (e) {
      const physics = e.physics;
      if (physics instanceof Car) {
        physics.driven = false;
        physics.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
      } else this.park(physics);
      this.mode = 'foot';
    }
    const space = this.dino && this.dinoSpace(this.dino, { ...p, y: this.world.ground(p.x, p.z, 1e4).y });
    this.placeWalker({ x: p.x, z: p.z, yaw: p.yaw, ...space });
    this.center();
  }

  /** Out cold at once (in a match, outside the arena too long). */
  faint() {
    if (this.knockedOut <= 0) this.knockOut();
  }

  /** Out cold: you slump out of any vehicle and wake up downtown (or, in a match, at a spawn). */
  private knockOut() {
    this.knockedOut = this.knockedOutFor = this.helpUp?.knockoutTime(healthRules.knockout) ?? healthRules.knockout;
    // Down for a friend in co-op, the waiting prompt says so at once instead.
    if (!this.helpUp?.waiting()) this.message('Knocked out!', healthRules.knockout);
    if (this.mode === 'passenger') {
      const p = this.passenger,
        ride = p && this.rides?.get(p.driver);
      this.leaveRide('', p && ride && p.seat < rideSpec(ride).seats ? this.seatDoor(ride, p.seat) : undefined);
      this.tumble(new V3(0, 0, 0), 'flop');
    }
    const e = this.current;
    if (e) {
      // Slump out beside the vehicle; it stays where it is.
      const door = this.entryPoint(e.id, -1);
      const p = e.physics;
      if (p instanceof Car) {
        p.driven = false;
        p.controls = { throttle: 0, brake: 0.3, steer: 0, handbrake: false };
      } else this.park(p);
      this.placeWalker({ x: door.x, z: door.z, y: this.world.ground(door.x, door.z, door.y + 1).y });
      this.mode = 'foot';
      this.tumble(new V3(0, 0, 0), 'flop');
    } else if (this.mode === 'foot' && !this.grabbed && !this.walker.tumble && !this.walker.swimming && !this.walker.fall) {
      // Out cold on your feet: you fall where you stand.
      this.tumble(new V3(0, 0, 0), 'flop');
    }
  }

  /**
   * A friend pulls you up where you lie (co-op), facing them at `toward`: out of a knockout
   * with at least `health`, rising over `rise` seconds.
   */
  riseHelped(toward: { x: number; z: number }, by: string, health: number, rise: number) {
    const w = this.walker;
    if (this.mode !== 'foot') return;
    const t = w.tumble;
    if (t) {
      const c = t.center;
      Object.assign(w, { tumble: null, lying: t.orientation, lyingDoll: t.doll ?? null, x: c.x, z: c.z, y: this.onFoot.ground(c.x, c.z, c.y + 0.5).y, vy: 0 });
    } else if (!w.lying || w.getUp >= 1) return;
    if (this.knockedOut > 0) {
      this.knockedOut = 0;
      this.health = Math.max(this.health, health);
      this.lastHurt = this.time;
      this.guard = { until: this.time + healthRules.grace, most: Infinity };
    }
    const dx = toward.x - w.x,
      dz = toward.z - w.z;
    if (Math.hypot(dx, dz) > 0.1) w.yaw = Math.atan2(-dx, -dz);
    w.getUp = 0;
    w.helpedUp = true;
    this.riseTime = rise;
    this.message(`${by} helped you up!`, 2.5);
  }

  /** Seconds the current rise takes. */
  private riseTime = 1;

  private wakeUp() {
    this.knockedOut = 0;
    this.grabbed = null;
    this.halved = false;
    const dinosaur = this.dinosaurGotYou;
    this.dinosaurGotYou = false;
    this.passenger = null;
    this.health = this.maxHealth;
    this.breath = breathRules.max;
    this.lastHurt = this.time;
    this.guard = { until: this.time + healthRules.grace, most: Infinity };
    this.mode = 'foot';
    this.resetWalker();
    const spawn = this.respawn?.();
    // A dinosaur's victim comes to in the last hut they hid in, or at the park's landing.
    const park = dinosaur && !spawn ? this.parkWake() : null;
    if (park) {
      this.placeWalker({ x: park.at.x, z: park.at.z, yaw: park.at.yaw });
      this.center();
      this.message(park.text, 2.5);
    } else if (spawn) {
      this.placeWalker({ x: spawn.x, z: spawn.z, yaw: spawn.yaw });
      this.center();
      this.armory.refill();
      this.message('Back in the fight!', 2);
    } else {
      // In the middle of a fight, back in it: beside your car, or whoever sent you (story.ts).
      const check = this.story?.checkpoint?.(this);
      if (check) {
        this.placeWalker({ x: check.x, z: check.z, yaw: check.yaw });
        this.center();
        this.message(check.text, 2.5);
      } else this.message('You wake up downtown, good as new.', 2.5);
    }
  }

  // ---------------------------------------------------------------------------------------
  // Mesozoic Mountain (specs/45-mesozoic-mountain.md#predators)

  /** A predator's bite: blood, and for a T. rex's or mosasaur's that knocks you out, in two halves. */
  bitten(by: string, damage: number) {
    if (this.knockedOut > 0 || this.shelter) return;
    const powerful = by === 'rex' || by === 'mosa';
    // A superhero's toughness counts for less against the most powerful.
    const takes = this.body.takes;
    const amount = this.heroId && powerful ? (damage * Math.min(1, takes * 2)) / takes : damage;
    const x = this.walker.x,
      y = this.walker.y,
      z = this.walker.z;
    this.hurt(amount, true);
    const out = this.health <= 0;
    if (out) {
      this.dinosaurGotYou = true;
      this.bitOnBaldHill = onBaldHill(x, z);
    }
    if (!this.gore) return;
    this.halved = out && powerful && this.heroId !== 'hangreen';
    this.bites.push({ by, halved: this.halved, x, y, z, yaw: this.walker.yaw });
    if (this.bites.length > 8) this.bites.shift();
  }

  /** A predator's bite on another player, at (x, z) on the ground there: blood, with gore on. */
  sawBite(by: string, at: { x: number; z: number }) {
    if (!this.gore) return;
    const y = this.world.ground(at.x, at.z, 1e4).y;
    this.bites.push({ by, halved: false, x: at.x, y: Math.max(y, this.world.waterLevel), z: at.z, yaw: 0 });
    if (this.bites.length > 8) this.bites.shift();
  }

  /** How others draw your bite while you're out: blood (1), or in half (2). */
  bitePose(): 1 | 2 | null {
    return this.dinosaurGotYou && this.gore ? (this.halved ? 2 : 1) : null;
  }

  /** Where a dinosaur's victim comes to, if there's a park landing. */
  private parkWake() {
    if (this.bitOnBaldHill) {
      const landing = this.layout.places.find((p) => p.name === 'Phoenix Landing Marina' || p.name === 'Phoenix Landing Seaplane Base')?.place;
      if (landing) return { at: landing, text: 'You come to at Phoenix Landing.' };
    }
    const hut = this.lastShelter !== null ? this.sheltersAt?.huts[this.lastShelter] : undefined;
    if (hut) return { at: this.hutDoor(hut), text: 'You come to in the ranger hut.' };
    const landing = this.layout.places.find((p) => p.name === 'Mesozoic Mountain Landing')?.place;
    return landing ? { at: landing, text: 'You come to at the landing.' } : null;
  }

  private hutDoor(h: { x: number; z: number; yaw: number }) {
    return { x: h.x - Math.sin(h.yaw) * shelterRules.door, z: h.z - Math.cos(h.yaw) * shelterRules.door, yaw: h.yaw };
  }

  /** A ranger hut's door or a watchtower's foot within reach, to hide in. */
  shelterNear(): { kind: 'hut' | 'tower'; i: number } | null {
    const w = this.walker;
    if (this.mode !== 'foot' || this.shelter || w.swimming || this.helpless) return null;
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - w.x, p.z - w.z) < r;
    const hut = this.sheltersAt?.huts.findIndex((h) => near(this.hutDoor(h), shelterRules.reach)) ?? -1;
    if (hut >= 0) return { kind: 'hut', i: hut };
    const tower = this.sheltersAt?.watchtowers.findIndex((t) => near(t, shelterRules.tower)) ?? -1;
    return tower >= 0 ? { kind: 'tower', i: tower } : null;
  }

  takeShelter(s: { kind: 'hut' | 'tower'; i: number }) {
    const at = s.kind === 'hut' ? this.sheltersAt!.huts[s.i] : this.sheltersAt!.watchtowers[s.i];
    this.armory.select(null);
    this.binoculars = 0;
    if (this.jetpack?.worn) this.setPackDown();
    this.shelter = s;
    if (s.kind === 'hut') this.lastShelter = s.i;
    const y = this.world.ground(at.x, at.z, 1e4).y;
    this.placeWalker({ x: at.x, z: at.z, y: s.kind === 'tower' ? y + shelterRules.deck : y });
    this.message(s.kind === 'hut' ? 'Hidden. Nothing can reach you in here. E to come out' : 'Up the watchtower. E to climb down', 3);
  }

  leaveShelter() {
    const s = this.shelter;
    if (!s) return;
    const at = s.kind === 'hut' ? this.hutDoor(this.sheltersAt!.huts[s.i]) : this.sheltersAt!.watchtowers[s.i];
    const out = s.kind === 'hut' ? at : { x: at.x + 2.2, z: at.z };
    this.shelter = null;
    this.placeWalker({ x: out.x, z: out.z });
  }

  /** The elevator's stop whose doors you're standing at, on foot and free to ride: its index in `heroHQStops`, or null. */
  liftStopNear(): number | null {
    const hq = this.world.hq;
    const w = this.walker;
    if (!hq || this.mode !== 'foot' || this.lift || this.shelter || this.helpless || this.grabbed || this.horses?.riding || w.fall || w.flight || w.launch || w.swimming) return null;
    const i = heroHQStops.findIndex((s) => Math.abs(w.y - hq.plaza - s.y) < 1.5);
    if (i < 0) return null;
    const door = heroHQLiftDoor(1.5, heroHQStops[i].faces);
    return Math.hypot(w.x - hq.x - door.x, w.z - hq.z - door.z) > heroHQLiftReach ? null : i;
  }

  /** E at the elevator's doors: its floor panel opens, or closes again. */
  toggleLiftPanel() {
    if (this.liftPanel) {
      this.liftPanel = null;
      return;
    }
    const from = this.liftStopNear();
    if (from !== null) this.liftPanel = { from };
  }

  /** A stop picked on the open floor panel (0 the lobby, up to the deck): the ride there, unless it's where you are. */
  chooseLift(to: number) {
    const panel = this.liftPanel;
    if (!panel || to === panel.from || !heroHQStops[to]) return;
    this.liftPanel = null;
    this.rideLift(to);
  }

  /** Into the cabin at the stop you're at, and off to stop `to` (specs/53-hero-headquarters.md#elevator). */
  rideLift(to: number) {
    const from = this.liftStopNear();
    const hq = this.world.hq;
    if (from === null || !hq || to === from || !heroHQStops[to]) return;
    this.startLift(from, to, 0);
  }

  /** Into the cabin at stop `from`, `t` seconds into the ride to `to`, standing where you were on the doors' square. */
  private startLift(from: number, to: number, t: number) {
    const hq = this.world.hq!;
    const w = this.walker;
    const door = heroHQLiftDoor(1.5, heroHQStops[from].faces);
    let ox = w.x - hq.x - door.stand.x,
      oz = w.z - hq.z - door.stand.z;
    const off = Math.hypot(ox, oz),
      most = heroHQRules.lift.room;
    if (off > most) {
      ox *= most / off;
      oz *= most / off;
    }
    this.armory.select(null);
    this.binoculars = 0;
    this.liftPanel = null;
    // The jet pack's thrust stops for the ride; you get in on foot.
    if (w.jet) w.jet = null;
    this.lift = { from, to, t, ride: liftRide(heroHQStops[from].y, heroHQStops[to].y), offset: { x: ox, z: oz } };
    this.stepLift(0);
  }

  /**
   * Someone else's ride leaving stop `from` for `to`, `t` seconds ago (another player's, in
   * multiplayer): you go too if you're standing on that stop's square, free, and it has only just
   * left. Whether you did.
   */
  joinLift(from: number, to: number, t: number): boolean {
    const hq = this.world.hq;
    if (!hq || this.lift || t > heroHQRules.lift.join || !heroHQStops[from] || !heroHQStops[to] || from === to) return false;
    if (this.liftStopNear() !== from) return false;
    const door = heroHQLiftDoor(1.5, heroHQStops[from].faces);
    const w = this.walker;
    if (Math.hypot(w.x - hq.x - door.stand.x, w.z - hq.z - door.stand.z) > heroHQRules.lift.aboard) return false;
    this.startLift(from, to, t);
    return true;
  }

  /**
   * The canopy's hands-off flying after a launch (specs/53-hero-headquarters.md#the-launch): toward
   * the meadow, crabbing against the wind; circling down once over it while still high; and the
   * last stretch into the wind. Returns the toggles to pull, as the stick would.
   */
  private canopyAutopilot(aim: { x: number; z: number }, air: V3) {
    const w = this.walker;
    const dx = aim.x - w.x,
      dz = aim.z - w.z,
      dist = Math.hypot(dx, dz);
    const high = w.y - this.onFoot.ground(w.x, w.z, w.y + 2).y;
    const calm = Math.hypot(air.x, air.z) < 0.5;
    const { trim } = canopyRules;
    let want: number;
    if (dist > heroHQRules.launchArc.meadowRadius * 0.6 || (high < 25 && calm)) {
      // Head so the air's velocity plus the wind's carries you straight at it.
      const ax = (dx / Math.max(dist, 1e-6)) * trim.ahead - air.x,
        az = (dz / Math.max(dist, 1e-6)) * trim.ahead - air.z;
      want = Math.atan2(-ax, -az);
    } else if (high > 25) return { pull: 0, turn: 1 };
    else want = Math.atan2(air.x, air.z);
    let diff = want - w.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    // Yaw grows turning left; the toggles' turn is +1 right.
    return { pull: 0, turn: clamp(-diff * 2, -1, 1) };
  }

  /** The launch's landing meadow, in world x and z. */
  private meadow() {
    const hq = this.world.hq!;
    const [mx, mz] = heroHQRules.launchArc.meadow;
    return { x: hq.x + mx, z: hq.z + mz };
  }

  /** Whether you're standing on the launch spot, on foot and free to go. */
  /** Whether you're in the Mission Room: in once well inside its wall, out once clear of its doorway. */
  private inMissionRoom = false;

  /**
   * The Mission Room's door (specs/57-rescues.md#the-mission-room): open for a hero, and for
   * anyone inside or on their way out through it; shut for a Human outside.
   */
  private stepMissionDoor() {
    const hq = this.world.hq;
    if (!hq) return;
    const w = this.walker;
    const m = heroHQRules.missionRoom;
    const level = Math.abs(w.y - hq.plaza - heroHQRules.observation) < 3;
    const d = Math.hypot(w.x - hq.x, w.z - hq.z);
    if (!level || d > m.out) this.inMissionRoom = false;
    else if (d < m.inside) this.inMissionRoom = true;
    hq.missionDoorShut = !this.heroId && !this.inMissionRoom;
  }

  /** A Human at the Mission Room's shut door, on foot (specs/57-rescues.md#the-mission-room). */
  missionDoorNear(): boolean {
    const hq = this.world.hq;
    const w = this.walker;
    if (!hq || this.heroId || this.inMissionRoom || this.mode !== 'foot' || w.airborne) return false;
    if (Math.abs(w.y - hq.plaza - heroHQRules.observation) > 1) return false;
    const d = heroHQMissionRoom().door;
    return Math.hypot(w.x - hq.x - d.out.x, w.z - hq.z - d.out.z) <= 2;
  }

  /** Standing on the Suit Station's pad, on foot (specs/56-suit-station.md#the-station). */
  suitStationNear(): boolean {
    const hq = this.world.hq;
    const w = this.walker;
    if (!hq || this.mode !== 'foot' || this.helpless || this.grabbed || this.horses?.riding || w.airborne || w.swimming || this.carrying) return false;
    const s = heroHQSuitStation();
    return Math.abs(w.y - hq.plaza - s.y) < 1 && Math.hypot(w.x - hq.x - s.x, w.z - hq.z - s.z) <= s.pad;
  }

  launchSpotNear(): boolean {
    const hq = this.world.hq;
    const w = this.walker;
    if (!hq || this.mode !== 'foot' || this.helpless || this.grabbed || this.horses?.riding || w.airborne || w.fall || w.swimming || this.carrying) return false;
    const s = heroHQLaunchSpot();
    return Math.abs(w.y - hq.plaza - s.y) < 1 && Math.hypot(w.x - hq.x - s.x, w.z - hq.z - s.z) <= heroHQRules.launchPad.reach;
  }

  /** Who can take over in the launch's arc: Steelsuit flies, the Billionaire glides, a worn jet pack burns. */
  private get canFly() {
    return this.heroId === 'steelsuit' || this.heroId === 'billionaire' || Boolean(this.jetpack?.worn);
  }

  /** E on the launch spot: flung out over the valley along the launch's heading (specs/53-hero-headquarters.md#the-launch). */
  launchOff() {
    const hq = this.world.hq;
    if (!hq || !this.launchSpotNear()) return;
    const s = heroHQLaunchSpot();
    const { speed, pitch } = heroHQRules.launchArc;
    const a = pitch * (Math.PI / 180);
    this.armory.select(null);
    this.binoculars = 0;
    const yaw = Math.atan2(-s.heading.x, -s.heading.z);
    const at = { x: hq.x + s.x, z: hq.z + s.z, y: hq.plaza + s.y + 0.8, yaw };
    const aim = this.launchAim?.();
    if (aim) {
      // A rescue's: the launcher's arc to the drop point over its landing spot, or for Mr. Hangreen right down onto it.
      const stomp = this.heroId === 'hangreen';
      const end = stomp ? { x: aim.x, y: aim.y + rescueArcRules.stomp.above, z: aim.z } : dropPoint(at, aim);
      const path = rescueArc(at, s.heading, end, stomp ? rescueArcRules.stomp : rescueArcRules.drop);
      const p = path.at(0);
      this.placeWalker(at, { airborne: true, vy: p.vy, launch: { vx: p.vx, vz: p.vz, arc: { path, t: 0, landing: { x: aim.x, y: aim.y, z: aim.z } } } }, true);
      this.message(`Launched to ${aim.name}! ` + (this.canFly ? 'Space to take over' : stomp ? 'Brace for the stomp' : 'Parachute on · E to open it'), 4);
      return;
    }
    this.placeWalker(at, { airborne: true, vy: speed * Math.sin(a), launch: { vx: s.heading.x * speed * Math.cos(a), vz: s.heading.z * speed * Math.cos(a) } }, true);
    this.message(this.canFly ? 'Launched! Space to take over' : 'Launched! Parachute on · E to open it', 4);
  }

  /** Taking over from the launch's arc: Steelsuit flies, the Billionaire glides, a worn jet pack burns. */
  private takeOver(vx: number, vy: number, vz: number) {
    const w = this.walker;
    w.launch = null;
    w.airborne = true;
    w.vy = vy;
    if (this.jetpack?.worn) w.jet = { velocity: new V3(vx, vy, vz) };
    else if (this.heroId === 'steelsuit') w.flight = { velocity: new V3(vx, vy, vz), boost: false };
    else w.glide = { vx, vz, time: 0 };
  }

  /**
   * Along a rescue's computed arc (specs/57-rescues.md#the-rescue-launch). At its end Steelsuit
   * hovers and the Billionaire glides if they haven't taken over, Mr. Hangreen dives into his
   * stomp, and anyone else falls with the parachute on and shut, for E.
   */
  private flyArc(dt: number) {
    const w = this.walker,
      l = w.launch!,
      arc = l.arc!;
    if (this.spacePressed && this.canFly) return this.takeOver(l.vx, w.vy, l.vz);
    arc.t = Math.min(arc.path.duration, arc.t + dt);
    const p = arc.path.at(arc.t);
    const { radius, tall } = this.girth;
    const hit = this.world.solid(p.x, p.z, radius, p.y + 0.3, p.y + tall);
    if (!hit) {
      Object.assign(w, { x: p.x, y: p.y, z: p.z, vy: p.vy, speed: Math.hypot(p.vx, p.vz), airborne: true });
      l.vx = p.vx;
      l.vz = p.vz;
    }
    if (!hit && arc.t < arc.path.duration) return;
    const vx = hit ? 0 : l.vx,
      vz = hit ? 0 : l.vz;
    if (this.canFly) return this.takeOver(vx, w.vy, vz);
    w.launch = null;
    w.airborne = true;
    if (this.heroId === 'hangreen') {
      this.diving = true;
      return;
    }
    w.fall = { vx, vz, opened: false, open: 0, held: true, aim: arc.landing };
  }

  /**
   * In the launch's streamlined arc: gravity and light drag, with none of free fall's braking.
   * Space hands over to Steelsuit's flight, the Billionaire's glide or a worn jet pack; coming
   * down within the launch's chute height of the ground, the parachute opens by itself.
   */
  private flyLaunch(dt: number) {
    const w = this.walker,
      l = w.launch!;
    if (l.arc) return this.flyArc(dt);
    if (this.spacePressed && this.canFly) return this.takeOver(l.vx, w.vy, l.vz);
    const { drag, chute, openSink } = heroHQRules.launchArc;
    const speed = Math.hypot(l.vx, w.vy, l.vz);
    const k = Math.exp(-drag * speed * dt);
    l.vx *= k;
    l.vz *= k;
    w.vy = w.vy * k - gravity * dt;
    const { radius, tall } = this.girth;
    const x = w.x + l.vx * dt,
      z = w.z + l.vz * dt,
      y = w.y + w.vy * dt;
    const hit = this.world.solid(x, z, radius, y + 0.3, y + tall);
    Object.assign(w, { x, y, z, speed: Math.hypot(l.vx, l.vz), airborne: true });
    const below = Math.max(this.onFoot.ground(x, z, y + 2).y, this.surfaceAt(x, z) - 0.5);
    // Into something, or down near the ground: out of the arc, falling, and the canopy opens by itself coming down.
    if (hit || (w.vy < 0 && (y - below <= chute || -w.vy >= openSink))) {
      w.fall = { vx: hit ? 0 : l.vx, vz: hit ? 0 : l.vz, opened: false, open: 0, held: true, aim: this.meadow() };
      w.launch = null;
      if (!hit) this.openChute();
    }
  }

  /** The cabin moving up or down the tube with you in it; at the stop, out of its doors facing out. */
  private stepLift(dt: number) {
    const l = this.lift,
      hq = this.world.hq;
    if (!l || !hq) {
      this.lift = null;
      return;
    }
    l.t += dt;
    const w = this.walker;
    if (l.t >= l.ride.duration) {
      const door = heroHQLiftDoor(1.5, heroHQStops[l.to].faces);
      this.lift = null;
      this.placeWalker({ x: hq.x + door.stand.x + l.offset.x, z: hq.z + door.stand.z + l.offset.z, y: hq.plaza + heroHQStops[l.to].y, yaw: Math.atan2(-door.facing.x, -door.facing.z) });
      return;
    }
    const [tx, , tz] = toSite([heroHQRules.elevator.x, 0, heroHQRules.elevator.z]);
    Object.assign(w, { x: hq.x + tx + l.offset.x, z: hq.z + tz + l.offset.z, y: hq.plaza + l.ride.height(l.t), vy: 0, speed: 0, forward: 0, side: 0, airborne: false });
  }

  // The Canopy Line -------------------------------------------------------------------------

  /** What happened on the Canopy Line since the activities last took it (specs/55-muir-woods.md#free-ride-and-the-timed-run). */
  readonly zipEvents: ZipEvent[] = [];
  /** Seconds left staggering after slamming into a zip line's brake block. */
  staggered = 0;
  /** How many times you've come in against a brake block, and how fast the last time, m/s: for its thunk. */
  zipArrivals = { count: 0, speed: 0 };

  private zipEvent(e: ZipEvent) {
    // Nothing takes them in some games (no activities): keep only the latest few.
    if (this.zipEvents.length >= 16) this.zipEvents.shift();
    this.zipEvents.push(e);
  }

  private get canopy() {
    return this.world.muirWoods?.course ?? null;
  }

  /** Free to clip on or take a ladder: on foot, standing, and doing nothing else. */
  private get onFootFree() {
    const w = this.walker;
    return !(this.mode !== 'foot' || this.helpless || this.grabbed || this.horses?.riding || this.lift || this.shelter || this.carrying || w.airborne || w.fall || w.launch || w.swimming || w.zip || w.hold || w.ladder || w.tumble || w.getUp < 1);
  }

  /** The Canopy Line's line whose post you stand at, to clip onto with E; -1 if none. */
  zipLineNear(): number {
    const c = this.canopy;
    if (!c || !this.onFootFree) return -1;
    const w = this.walker;
    return c.clipAt(w.x, w.y, w.z);
  }

  /** A Canopy Line ladder within reach: at its top on a deck (to climb down) or its foot (to climb up). */
  ladderNear(): { deck: number; down: boolean } | null {
    const c = this.canopy;
    if (!c || !this.onFootFree) return null;
    const w = this.walker;
    return c.ladderAt(w.x, w.y, w.z);
  }

  /** E at a post: hanging from a trolley on the line, facing down it; the ride starts by itself. */
  clipOn(line = this.zipLineNear()) {
    const c = this.canopy;
    if (!c || line < 0 || !c.lines[line]) return;
    this.armory.select(null);
    this.binoculars = 0;
    this.walker.zip = { line, ride: newRide() };
    this.lookYaw = 0;
    this.placeOnLine();
    this.zipEvent({ kind: 'clip', line });
  }

  /** Where you hang on the line: under the trolley, facing along it, turned on the strap. */
  private placeOnLine() {
    const w = this.walker,
      z = w.zip!;
    const l = this.canopy!.lines[z.line];
    const p = l.cable.at(z.ride.d),
      t = l.cable.tangent(z.ride.d);
    Object.assign(w, { x: p.x, y: p.y - ziplineRules.hang, z: p.z, yaw: Math.atan2(-t.x, -t.z) - z.ride.twist, vy: 0, speed: 0, forward: 0, side: 0, airborne: true });
  }

  /**
   * Riding a zip line (specs/55-muir-woods.md#riding): W tucks and S brakes, as far as the stick
   * is pushed; A and D twist you; Space lets go. At the brake block you unclip onto the deck,
   * facing the next line's post, the harder you came in the worse it goes.
   */
  private rideZip(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      z = w.zip!;
    const c = this.canopy;
    const l = c?.lines[z.line];
    if (!c || !l) {
      w.zip = null;
      return;
    }
    if (this.spacePressed) {
      const v = riderVelocity(l.cable, z.ride);
      w.zip = null;
      this.lookYaw = 0;
      Object.assign(w, { airborne: true, vy: v.y, fling: { vx: v.x, vz: v.z } });
      this.zipEvent({ kind: 'drop', line: z.line });
      return;
    }
    const ahead = this.ahead(keys);
    rideStep(z.ride, l.cable, { tuck: Math.max(0, ahead), brake: Math.max(0, -ahead), twist: this.sideways(keys) }, dt);
    if (!z.ride.arrived) return this.placeOnLine();
    this.lookYaw = 0;
    const speed = z.ride.arrival ?? 0;
    const { grade, damage, flat } = arrivalGrade(speed);
    const deck = c.decks[l.to];
    const stop = l.cable.at(l.cable.length - ziplineRules.block);
    // Facing the next line's post, or back the way you came at the landing.
    const next = c.lines[z.line + 1];
    const post = next ? c.post(deck, c.decks[next.to]) : null;
    const t = l.cable.tangent(l.cable.length);
    const yaw = post ? Math.atan2(-(post.x - stop.x), -(post.z - stop.z)) : Math.atan2(-t.x, -t.z);
    this.placeWalker({ x: stop.x, z: stop.z, y: deck.y, yaw });
    this.zipEvent({ kind: 'arrive', line: z.line, speed, grade });
    this.zipArrivals = { count: this.zipArrivals.count + 1, speed };
    if (flat) {
      this.hurt(damage);
      // Knocked flat on the deck, thrown in toward the trunk so you stay on it.
      const inward = deck.tree === null ? { x: 0, z: 0 } : { x: deck.x - stop.x, z: deck.z - stop.z };
      const n = Math.hypot(inward.x, inward.z) || 1;
      this.tumble(new V3((inward.x / n) * 1.5, 0.5, (inward.z / n) * 1.5));
      this.message('Slam! Knocked flat', 2.5);
    } else if (grade === 'slam') {
      this.staggered = ziplineRules.arrival.stagger;
      this.message('Slam!', 2);
    } else this.message(grade === 'smooth' ? 'Smooth!' : 'Bumpy', 1.5);
  }

  /** E at a ladder: down from the deck to the ground, or up from the ground to the deck. */
  takeLadder() {
    const c = this.canopy;
    const at = this.ladderNear();
    if (!c || !at) return;
    const lad = c.decks[at.deck].ladder!;
    this.armory.select(null);
    this.binoculars = 0;
    this.walker.ladder = { deck: at.deck, down: at.down, drop: at.down ? 0 : lad.top.y - lad.foot.y };
    this.zipEvent({ kind: 'ladder', deck: at.deck, down: at.down });
    this.climbLadder(0);
  }

  /** On a rope ladder, facing the trunk: at its foot you step off onto the ground, at its top onto the deck. */
  private climbLadder(dt: number) {
    const w = this.walker,
      l = w.ladder!;
    const deck = this.canopy?.decks[l.deck];
    const lad = deck?.ladder;
    if (!deck || !lad) {
      w.ladder = null;
      return;
    }
    const length = lad.top.y - lad.foot.y;
    l.drop = Math.max(0, Math.min(length, l.drop + (l.down ? canopyLineRules.ladder.down : -canopyLineRules.ladder.up) * dt));
    const yaw = Math.atan2(lad.out.x, lad.out.z);
    if (l.down && l.drop >= length) return this.placeWalker({ x: lad.foot.x + lad.out.x * 0.6, z: lad.foot.z + lad.out.z * 0.6, yaw: yaw + Math.PI });
    if (!l.down && l.drop <= 0) return this.placeWalker({ x: lad.top.x, z: lad.top.z, y: deck.y, yaw: yaw + Math.PI });
    Object.assign(w, { x: lad.foot.x, z: lad.foot.z, y: lad.top.y - l.drop, yaw, vy: 0, speed: 0, forward: 0, side: 0, airborne: false });
  }

  /** A companion's shot into monster `id` (Ranger Kai's rifle), here and on the server (specs/22-story.md#ranger-kai-rides-along). */
  companionShot(id: number, at: { x: number; z: number }, damage: number, push: { x: number; z: number }) {
    const t = this.targetsNear(at.x, at.z, 3, false).find((q) => q.ref?.on === 'monster' && q.ref.id === id);
    t?.hit(damage, push, new V3(t.x, t.y0 + 1, t.z), false, 'rifle');
  }

  /** A companion's tranquilizer dart into dinosaur `id`, here and on the server (specs/45-mesozoic-mountain.md#the-people). */
  dart(id: number, damage: number, push: { x: number; z: number }) {
    const herd = this.herds().find((h) => h.dinos.some((q) => q.id === id));
    const d = herd?.dinos.find((q) => q.id === id);
    if (!herd || !d) return;
    herd.hit(d, damage, push, 'pistol');
    this.shared?.hit({ on: herd.name, id }, damage, push, new V3(d.x, d.y + 1, d.z), false, 'pistol');
  }

  /** E by a brachiosaurus: feed it, here or on the server. */
  private feedDinosaur() {
    const w = this.walker;
    const herd = this.herds().find((h) => h.feedable(w.x, w.z));
    const d = herd?.feedable(w.x, w.z);
    if (!herd || !d) return;
    if (this.shared) this.shared.use?.({ on: herd.name, id: d.id });
    else if (!herd.feed(d.id, w)) return;
    this.message('You hold out a leafy branch…', 2.5);
    this.onFed?.();
  }

  // ---------------------------------------------------------------------------------------
  // Held (specs/31-multiplayer.md#held-players)

  /** Something takes hold of you, on foot. False if you're not, or something already has. */
  grab(by: TargetRef) {
    // Mr. Hangreen is too heavy to be picked up.
    if (this.mode !== 'foot' || this.grabbed || this.shelter || this.heroId === 'hangreen') return false;
    this.horses?.release();
    if (this.jetpack?.worn) this.setPackDown();
    this.dropHeld();
    this.armory.select(null);
    this.grabbed = by;
    this.gripLost = 0;
    const w = this.walker;
    this.placeWalker(w, { yaw: w.yaw });
    return true;
  }

  /** Lets go of you, thrown at `velocity`. */
  release(velocity: V3) {
    if (!this.grabbed) return;
    this.grabbed = null;
    this.tumble(velocity, 'flop');
  }

  /** Hangs where the holder has you; free once it has been gone for a second. */
  private beHeld(dt: number) {
    const grip = this.grips?.(this.grabbed!.on, this.grabbed!.id);
    const w = this.walker;
    if (grip) {
      this.gripLost = 0;
      Object.assign(w, { x: grip.x, y: grip.y, z: grip.z, yaw: grip.yaw, vy: 0, forward: 0, side: 0, speed: 0, airborne: true });
    } else if ((this.gripLost += dt) >= 1) this.release(new V3(0, 0, 0));
  }

  /**
   * Throws the walker into a tumble with the given velocity: a ragdoll, a jointed body, unless a
   * tuck (one rolling ball) is asked for. Hit by a vehicle (`struck`, its velocity), the doll's
   * legs are swept out from under it.
   */
  tumble(velocity: V3, mode?: 'tuck' | 'flop', struck?: { velocity: V3; away: V3 }) {
    const w = this.walker;
    // Whatever throws you takes you out of a holder's grip.
    this.grabbed = null;
    w.swing = w.fling = w.flight = w.glide = w.grapple = w.jet = null;
    this.dropHeld();
    this.diving = false;
    const horizontal = Math.hypot(velocity.x, velocity.z);
    const kind = mode ?? 'flop';
    const radius = kind === 'tuck' ? 0.42 : 0.3;
    const heading = horizontal > 0.5 ? Math.atan2(-velocity.x, -velocity.z) : w.yaw;
    const seed = (this.time * 1000) % 97;
    const spin =
      kind === 'tuck'
        ? new V3(0, 1, 0).cross(new V3(velocity.x, 0, velocity.z)).scale(1 / radius)
        : new V3(Math.sin(seed), Math.cos(seed * 1.7), Math.sin(seed * 2.3)).normalize().scale(2 + horizontal * 0.6);
    const feet = Math.max(w.y, this.onFoot.ground(w.x, w.z, w.y + 1).y);
    let doll: Ragdoll | undefined;
    if (kind === 'flop') {
      doll = Ragdoll.standing(this.heroId ? heroStats[this.heroId].height : 1.75, new V3(w.x, feet, w.z), w.yaw);
      if (struck) doll.launch(struck.velocity, { vehicle: true, away: struck.away });
      else doll.setVelocity(velocity, spin.scale(0.4));
    }
    w.tumble = {
      mode: kind,
      center: doll ? doll.center : new V3(w.x, feet + 0.9, w.z),
      velocity,
      orientation: doll ? doll.orientation() : Quat.fromYawPitchRoll(heading),
      spin,
      rest: 0,
      time: 0,
      seed,
      heading,
      doll,
    };
    w.lyingDoll = null;
    w.getUp = 1;
    w.swimming = false;
  }

  // ---------------------------------------------------------------------------------------
  // Simulation step

  step(dt: number, keys: ReadonlySet<string>) {
    if (this.paused) return;
    if (!this.handsOff) return this.advance(dt, keys);
    this.cutHold = Math.max(0, this.cutHold - dt);
    const { stick, pad } = this;
    this.stick = null;
    this.pad = null;
    // The touch lever goes back to the throttle that's set.
    this.leverFor = null;
    this.advance(dt, noKeys);
    this.stick = stick;
    this.pad = pad;
    this.leverFor = null;
  }

  private advance(dt: number, keys: ReadonlySet<string>) {
    if (this.mode !== 'foot' && this.mode !== 'passenger') this.lastDrove = this.mode;
    this.time += dt;
    if (this.pendingExit && !this.confirmingExit) this.pendingExit = null;
    if (!this.shared && this.dinoTown.food.length) this.dinoTown.step(dt);
    if (this.dino && this.helpless) this.dinoControls.cancel();
    this.glancing = !this.dino && keys.has('Mouse2') && this.glanceFree;
    if (!this.glancing) this.glanceYaw = this.glancePitch = 0;
    this.packHome();
    this.gearHome();
    if (this.noticeTime > 0) {
      this.noticeTime -= dt;
      if (this.noticeTime <= 0) this.notice = '';
    }
    const space = keys.has('Space');
    this.spacePressed = space && !this.spaceHeld;
    if (!space) this.climbed = false;
    this.spaceHeld = space;
    if (this.webbed > 0) this.webbed = Math.max(0, this.webbed - dt);
    // Anything that put you back on foot (being busted, say) ends a ride.
    if (this.mode !== 'passenger') this.passenger = null;
    // A teleport, a tumble or anything else that moved you takes you off your horse.
    this.horses?.check(this.mode === 'foot' ? this.walker : null);
    const shotsBefore = this.shots.length;
    if (this.knockedOut > 0) {
      this.knockedOut -= dt;
      // Down for a friend in co-op, Space wakes you downtown instead.
      const waited = this.knockedOutFor - this.knockedOut;
      if (this.knockedOutFor > healthRules.knockout && this.spacePressed && waited > 1) this.knockedOut = 0;
      if (this.knockedOut <= 0) this.wakeUp();
    } else {
      const max = this.maxHealth;
      const { delay, rate } = this.body.heal;
      const healing = this.time - this.lastHurt > (max > healthRules.max ? delay / 2 : delay);
      this.health = Math.min(max, this.health + (healing ? rate * dt : 0));
    }
    this.helpUp?.step(dt);
    const c = this.current;
    if (c) {
      if (this.wash.ride && c.physics instanceof Car) {
        c.physics.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
        c.physics.steerAngle = c.physics.steerInput = 0;
      } else this.control(c, dt, keys);
      // On the start line: steer all you like, but the brakes are on until Go.
      if (c.physics instanceof Car && this.gridHold?.()) Object.assign(c.physics.controls, { throttle: 0, brake: 1, handbrake: true });
      this.weatherGrounds(c, dt);
    }
    if (!this.touch || !this.yoking || !this.plane?.spec.feet) this.runningGlider = false;
    if (!this.yoking) {
      this.yokeFor = null;
      // A gunship keeps its own free look (see flyHelicopter).
      if (!(this.plane instanceof Helicopter && this.plane.spec.gun)) this.freeLook = false;
    }
    this.flyEmpty();
    this.frameImpact = 0;
    this.frameLoud = 0;
    // A vehicle about to hit a pole fast enough knocks it over, slowing a little.
    this.furniture?.strike(this.vehicles, dt, (v, rule) => {
      const e = v as VehicleEntry;
      e.physics.body.velocity = e.physics.body.velocity.scale(rule.keep);
      this.damageVehicle(e, rule.damage);
    });
    // A tank on the move knocks down the trees in front of it.
    if (c) this.fellAhead(c);
    const hits = new Map<VehicleEntry, { speed: number; point: V3; normal: V3 }>();
    const heard = new Map<VehicleEntry, { speed: number; point: V3 }>();
    this.yourHits.clear();
    // Boats far from you float on calm water, and soon sleep, until you come near.
    const me = this.active;
    for (const e of this.vehicles) {
      const p = e.physics;
      if (p instanceof Boat) p.calm = !p.driven && Math.hypot(p.body.position.x - me.x, p.body.position.z - me.z) > boatWaves;
    }
    // Equal substeps of at most physicsStep. A sliver left over at the end (1.7 ms of a 100 Hz
    // frame) made the suspension's damper, a rate over the substep, spike: a truck chattered on
    // its springs and couldn't pull away up a slope.
    const substeps = dt > 1e-9 ? Math.ceil(dt / physicsStep - 1e-9) : 0;
    const h = substeps ? dt / substeps : 0;
    const carried = this.held?.physics instanceof Car && this.held.physics.spec.physical?.rotation ? this.held : null;
    for (let i = 0; i < substeps; i++) {
      this.moveAir();
      if (c?.physics instanceof Plane && !c.physics.onGround) this.sinkBefore = -c.physics.body.velocity.y;
      for (const e of this.vehicles) if (!this.riding(e) && !e.flown && e !== this.wash.ride?.entry && e !== carried) e.physics.step(h, this.world);
      if (c?.physics instanceof Car) this.feel(c.physics);
      this.collideVehicles();
      // The strongest hit on each vehicle this frame, for damage: cars, aircraft and boats alike.
      for (const e of this.vehicles) {
        const p = e.physics;
        if (e === carried || this.riding(e) || !p.contact || p.impact <= damageRules.free) continue;
        if (p.impact > (hits.get(e)?.speed ?? 0)) hits.set(e, { speed: p.impact, ...p.contact });
      }
      // The strongest hit on every other car and boat, to hear.
      for (const e of this.vehicles) {
        const p = e.physics;
        if (e === carried || p instanceof Plane || !p.contact || p.loud <= crashSound.speed || (e === c && p instanceof Car)) continue;
        if (p.loud > (heard.get(e)?.speed ?? 0)) heard.set(e, { speed: p.loud, point: p.contact.point });
      }
    }
    for (const [e, hit] of hits) this.damage(e, hit);
    for (const [e, hit] of heard) if (!this.yourHits.has(e)) this.heardCrash(e, hit.point, hit.speed);
    this.hearAircraftDown();
    this.stirWater();
    this.stepCargo(dt);
    // Set again below while you're at a gun.
    this.gunOutOfReach = false;
    // The elevator's floor panel closes once you're away from its doors.
    if (this.liftPanel && this.liftStopNear() !== this.liftPanel.from) this.liftPanel = null;
    this.stepMissionDoor();
    // Out of a fighter, by its canopy or its ejection seat, its seeker goes quiet.
    if (!(c && this.mode === c.id && !this.riding(c) && c.spec.kind === 'plane' && c.spec.fighter)) this.seeker = seekerOff();
    if (c && this.mode === c.id && !this.riding(c)) {
      if (this.wash.sites.length && this.wash.step(this, c, dt)) {
        this.repair(c);
        this.message('All clean! Car repaired to 100%.', 3);
      }
      this.checkGarage(c, dt);
      this.useMount(c, dt, keys);
      this.useTurret(c, dt, keys);
      if (c.spec.kind === 'plane' && c.spec.retardant) this.dropRetardant(c, c.spec.retardant, dt, keys);
      if (c.spec.kind === 'plane' && c.spec.fighter) this.useFighter(c, c.spec.fighter, dt, keys);
      // The Iskra's cannon sounds as the Apache's chain gun; its rockets are the Apache's, fired with the turrets.
      if (c.spec.kind === 'plane' && c.spec.cannon) this.fireNoseGun(c, c.spec.cannon, noseCannon, 'chaingun', dt, keys);
      this.keepInBounds(c);
      this.updateFlight(c);
      if (c.physics instanceof Car && this.frameImpact > 8) this.hurt(5 * (this.frameImpact - 8));
    } else if (this.mode === 'passenger') {
      this.rideAlong();
      this.manGun(dt, keys);
    }
    // Seated in a car rolling into (or out of) a cargo hold: the walker isn't out to walk.
    else if (c && this.mode === c.id) this.walker.speed = 0;
    else if (this.grabbed) this.beHeld(dt);
    else if (this.lift) this.stepLift(dt);
    else if (this.walker.zip) this.rideZip(dt, keys);
    else if (this.walker.hold) this.walkHold(dt, keys);
    else if (this.walker.ladder) this.climbLadder(dt);
    else if (this.walker.launch) this.flyLaunch(dt);
    else if (this.shelter) this.walker.speed = 0;
    else if (this.walker.fall) this.skydive(dt, keys);
    else this.walk(dt, keys);
    this.breathe(dt);
    const onFoot = !this.dino && this.mode === 'foot' && !this.helpless && !this.horses?.riding && !this.walker.hold;
    const rider = this.rider;
    this.toolOn = false;
    if ((onFoot && !this.helpUp?.helping && this.shelter?.kind !== 'hut') || (rider && this.armory.current)) this.useWeapon(dt, keys);
    if (this.mode !== 'foot' || this.helpless || this.powers.current !== 'beam' || this.binoculars || this.horses?.riding) this.beam = null;
    // Put away: getting into anything, knocked about, or on a bike or horse with both hands needed.
    const held = this.armory.current;
    if (held && !(this.mode === 'foot' && !this.helpless && !this.horses?.riding && !this.walker.hold) && !(rider && weaponStats[held].oneHanded)) this.armory.select(null);
    if (!(this.mode === 'foot' && !this.helpless)) this.binoculars = 0;
    this.flyRockets(dt);
    this.stepSpray(dt);
    this.stepRetardant(dt);
    this.stepWingblades(dt);
    this.stepFlying(dt);
    this.burn(dt);
    const town = this.town();
    // In a shared town the server steps the NPCs; this device mirrors them.
    if (this.shared) this.shared.step(dt, town);
    else {
      this.companion.begin(this.world, town.players[0], this.activePet, this.time);
      this.npcs?.step(dt, town);
      this.wildlife?.step(dt, town);
      this.monsters?.step(dt, town);
      this.companion.step(dt);
      for (const h of this.herds()) h.step(dt, town);
    }
    for (const shot of this.shots.slice(shotsBefore)) this.horses?.alarm(shot.from.x, shot.from.z);
    // In the shared town, the server's herd and sea life are mirrored instead.
    if (!this.shared) this.horses?.step(dt, town);
    if (!this.shared) this.sealife?.step(dt, town);
    this.story?.step(dt, this);
    this.sendHome(dt);
    this.stepParked(dt);
    if (!this.shared) this.police?.step(dt, town, this.recruitLeader(), (x, z, r) => this.monsters?.targets(x, z, r) ?? []);
    this.fires?.step(dt);
    this.wanted?.step(dt, this);
    this.furniture?.step(dt, (x, z) => this.outOfSight(x, z));
  }

  /** Parked cars near you become real vehicles; untouched ones far off go back to scenery. */
  private stepParked(dt: number) {
    if (!this.parked.length) return;
    this.parkedTimer -= dt;
    if (this.parkedTimer > 0) return;
    this.parkedTimer = 0.5;
    const me = this.active;
    this.parkAndPullOut(me);
    for (const s of this.parkedScenery(me.x, me.z, parkedRules.live)) this.wakeParked(s);
    for (const e of [...this.vehicles]) {
      // One the shared town's server keeps (damaged, or left somewhere) stays real.
      if (e.parked === undefined || e.id === this.mode || this.riding(e) || this.recorded.has(e.id)) continue;
      const b = e.physics.body.position;
      if (Math.hypot(b.x - me.x, b.z - me.z) < parkedRules.release || this.awayFromHome(e)) continue;
      this.removeVehicle(e);
      this.parkedLive.delete(e.parked);
      this.parkedChanged.add(e.parked);
    }
  }

  /**
   * Puts away the parked cars `ids` names, not drawn and not solid, and brings back any put away
   * before that it doesn't (specs/52-autumn.md#r4--halloween-night). One in use (driven, moved or
   * damaged) stays where it is.
   */
  hideParked(ids: ReadonlySet<number>) {
    // (Checked again while one is in use, to put it away once it's left.)
    if (ids === this.parkedHiddenOf && this.parkedHidden.size >= ids.size) return;
    this.parkedHiddenOf = ids;
    for (const id of [...this.parkedHidden]) {
      if (ids.has(id)) continue;
      this.parkedHidden.delete(id);
      if (!this.parkedAway.has(id)) this.parkedLive.delete(id);
      this.parkedChanged.add(id);
    }
    for (const id of ids) {
      if (this.parkedHidden.has(id)) continue;
      // Pulled out into traffic: its empty spot stays empty.
      if (this.parkedAway.has(id)) {
        this.parkedHidden.add(id);
        continue;
      }
      const e = this.byId.get('parked-' + id);
      if (e && (e.id === this.mode || this.riding(e) || this.awayFromHome(e) || this.recorded.has(e.id))) continue;
      if (e) this.removeVehicle(e);
      this.parkedHidden.add(id);
      this.parkedLive.add(id);
      this.parkedChanged.add(id);
    }
  }

  /** Parked cars still drawn as scenery (not real vehicles) within `range` of (x, z). */
  private parkedScenery(x: number, z: number, range: number): ParkedSpot[] {
    if (!this.parked.length) return [];
    const G = 64;
    if (this.parkedGrid?.of !== this.parked) {
      const cells = new Map<number, ParkedSpot[]>();
      for (const s of this.parked) {
        const k = Math.floor(s.x / G) * 100000 + Math.floor(s.z / G);
        cells.set(k, [...(cells.get(k) ?? []), s]);
      }
      this.parkedGrid = { of: this.parked, cells };
    }
    const out: ParkedSpot[] = [];
    const [i0, i1, j0, j1] = [Math.floor((x - range) / G), Math.floor((x + range) / G), Math.floor((z - range) / G), Math.floor((z + range) / G)];
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (const s of this.parkedGrid.cells.get(i * 100000 + j) ?? []) if (!this.parkedLive.has(s.id) && Math.hypot(s.x - x, s.z - z) <= range) out.push(s);
    return out;
  }

  /** A parked car made a real vehicle at its spot, as you come near or as a shot or blast reaches it (specs/28-parked-cars.md). */
  private wakeParked(s: ParkedSpot): VehicleEntry {
    const id = 'parked-' + s.id;
    const live = this.byId.get(id);
    if (live) return live;
    const e = this.build({ id, model: s.style, x: s.x, z: s.z, yaw: s.yaw });
    e.paint = s.paint;
    e.parked = s.id;
    this.vehicles.push(e);
    this.byId.set(e.id, e);
    this.parkedLive.add(s.id);
    this.parkedChanged.add(s.id);
    const record = this.parkedRecords.get(id);
    if (record) {
      this.parkedRecords.delete(id);
      this.applyRecord(id, record);
    }
    return e;
  }

  /** Where a parked car still drawn as scenery stands: upright cylinders along its body, as a real one's footprint. */
  private parkedBody(s: ParkedSpot) {
    // Worked out once per car parked there: a car that parks in an empty spot is another model.
    const known = this.parkedBodies.get(s);
    if (known?.style === s.style) return known.body;
    const spec = specs[s.style] as CarSpec;
    // Never on a bridge or a dock (specs/28-parked-cars.md): on the ground under any.
    const y = this.world.ground(s.x, s.z, -Infinity).y;
    const fx = -Math.sin(s.yaw),
      fz = -Math.cos(s.yaw);
    const body = bodyCircles(spec.length, spec.width).map((c) => {
      const t = spec.length / 2 - c.z;
      return { x: s.x + fx * t - fz * c.x, z: s.z + fz * t + fx * c.x, radius: c.radius, y0: y + 0.15, y1: y + spec.height };
    });
    this.parkedBodies.set(s, { style: s.style, body });
    return body;
  }

  private parkedBodies = new WeakMap<ParkedSpot, { style: CarStyle; body: { x: number; z: number; radius: number; y0: number; y1: number }[] }>();

  /**
   * Now and then a car parked at a curb a little way off pulls out into traffic, leaving its
   * spot empty; cars passing may park in empty spots, which then show them parked there.
   * Alone only: in a shared town the server keeps the parked cars.
   */
  private parkAndPullOut(me: { x: number; z: number }) {
    const traffic = this.npcs;
    if (this.shared || !traffic?.pullOut) return;
    traffic.vacancies ??= (edge, forward) => [...this.parkedAway.values()].filter((v) => v.edge === edge && v.forward === forward);
    for (const a of traffic.arrivals?.splice(0) ?? []) {
      const spot = this.parked.find((p) => p.id === a.id);
      if (!spot || !this.parkedAway.has(a.id)) continue;
      Object.assign(spot, { style: a.style, paint: a.paint });
      this.parkedAway.delete(a.id);
      this.parkedLive.delete(a.id);
      this.parkedChanged.add(a.id);
    }
    if (Math.random() > pullOutRules.chance) return;
    const near = this.parked.filter((p) => {
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      return p.where === 'curb' && d >= pullOutRules.near && d <= pullOutRules.far && !this.parkedLive.has(p.id);
    });
    const spot = near[Math.floor(Math.random() * near.length)];
    if (!spot) return;
    const car = traffic.pullOut(spot, spot.style, spot.paint);
    if (!car) return;
    this.parkedAway.set(spot.id, { id: spot.id, edge: car.edge, forward: car.forward, s: car.s, x: spot.x, z: spot.z });
    this.parkedLive.add(spot.id);
    this.parkedChanged.add(spot.id);
  }

  /** True when the player is 150 m or more from (x, z) and can't see it. */
  outOfSight(x: number, z: number) {
    const me = this.active;
    if (Math.hypot(x - me.x, z - me.z) < homeRules.near) return false;
    return this.hidden(this.viewpoint(), x, this.world.ground(x, z, 1e4).y, z);
  }

  /**
   * A and D (or ← and →) as one axis, -1…1: how far the touch stick is pushed sideways while a finger is on
   * it, else the keys, all or nothing (specs/30-touch-controls.md#how-far-you-push).
   */
  private sideways(keys: ReadonlySet<string>) {
    return this.stick?.x || axisOf(keys, 'steerRight', 'steerLeft');
  }

  /** W and S (or ↑ and ↓) as one axis, -1…1: the touch stick's push forward or back, as `sideways`. */
  private ahead(keys: ReadonlySet<string>) {
    return this.stick?.y || axisOf(keys, 'driveAhead', 'driveBack');
  }

  private control(e: VehicleEntry, dt: number, keys: ReadonlySet<string>) {
    const p = e.physics;
    p.driven = true;
    if (keys.size) p.body.wake();
    // The gamepad's stick is the yoke, and centers when it's let go.
    if (this.pad && this.yoking) this.touchYoke(this.pad.stick);
    if (p instanceof Car) {
      p.power = enginePower(e.condition);
      const forward = p.speed;
      // Gas or brakes as far as the touch stick is pushed.
      const gas = this.ahead(keys);
      let throttle = 0,
        brake = minimumBrake;
      if (gas > 0) {
        if (forward < -0.8) brake = gas;
        else throttle = gas;
      } else if (gas < 0) {
        if (forward > 0.8) brake = -gas;
        else throttle = gas;
      }
      // By the stick the sideways push is eased less the faster the car goes (specs/30-touch-controls.md#how-far-you-push).
      const byStick = this.stick !== null && this.stickScheme === 'new';
      const stickSide = byStick && this.stick?.side !== undefined ? steerEaseAt(this.stick.side, forward) : this.stick?.x;
      const side = stickSide || axisOf(keys, 'steerRight', 'steerLeft');
      // A thumb can control the gas while the player steers with the keys.
      // Keep the key range until the rack unwinds, even if that thumb stays down.
      const keyReturn = p.controls.playerKeys && p.steerInput !== 0;
      const playerKeys = !this.stick || (!stickSide && (side !== 0 || !!keyReturn));
      const isMtb = p.spec.style === 'mountainBike';
      const grounded = p.wheels.some((w) => w.contact);
      let handbrake = keys.has('Space');
      // Give a brake-key tap in an established bend a light pedal stroke.
      // A held key builds to full pressure. Keep straight stops and bike
      // braking on loose trails immediate, including mixed contact at the edge.
      if (brake === 1 && side && !this.stick?.y && !handbrake && p.spec.physical && forward > 3 &&
          Math.abs(p.pathRate * forward) > 0.1 * gravity &&
          (!p.spec.bike || p.wheels.every(w => w.contact && w.surface === 'pavement' && !w.snow))) {
        brake = Math.min(1, Math.max(0.08, p.controls.brake) + dt / 0.35);
      }
      if (isMtb) {
        // A fresh press of Space hops, or in the air starts a trick: holding it does neither again,
        // and a trick starts only if the air left can finish it (specs/52-autumn.md).
        if (this.spacePressed && grounded && forward > 1.5) {
          p.bunnyHop();
          handbrake = false;
        } else if (!grounded || (keys.has('Space') && forward > 1.5)) {
          handbrake = false;
        }
        if (p.tricks) {
          const kind =
            Math.abs(side) > 0.35 ? ('360' as const) : gas < -0.35 ? ('backflip' as const) : gas > 0.35 ? ('tabletop' as const) : ('whip' as const);
          const pos = p.body.position;
          const trick =
            this.spacePressed && !grounded && mtbTrickFits(kind, p.body.velocity.y, pos.y - this.world.ground(pos.x, pos.z, pos.y + 1).y) ? kind : null;
          p.tricks.step(dt, !grounded, { trick, dir: side < 0 ? -1 : 1 });
          if (p.tricks.wipedOut) {
            const b = p.body;
            const v = b.velocity;
            p.driven = false;
            p.controls = { throttle: 0, brake: 0.3, steer: 0, handbrake: false };
            const floor = this.world.ground(b.position.x, b.position.z, b.position.y + 1).y;
            this.placeWalker({ x: b.position.x, z: b.position.z, y: Math.max(floor, b.position.y), yaw: b.yaw });
            this.mode = 'foot';
            this.center();
            this.tumble(v.add(new V3(0, 2.2, 0)), 'flop');
            this.message('Wiped out on the landing!', 2.5);
            return;
          }
        }
      }
      // Downforce multiplies Formula brake torque. Release the standing
      // brake as the accelerator opens so it doesn't drag at full power.
      const pedal = p.spec.formula && throttle > 0 ? minimumBrake * (1 - throttle) : Math.max(brake, minimumBrake);
      p.controls = { throttle, brake: pedal, steer: side, handbrake, byStick, player: true, playerKeys };
      if (throttle && e.condition <= 0 && !this.notice)
        this.message(e.burning !== undefined ? 'On fire! Get out · E' : e.burnt ? 'Burnt out · Delete to tow' : 'Engine wrecked · Delete to tow', 2);
      return;
    }
    if (p instanceof Boat) return this.steerBoat(e, p, keys, dt);
    if (p instanceof Helicopter) return this.flyHelicopter(p, keys, dt);
    if (e.orbit) return this.flyOrbit(e, p);
    if (p.spec.feet) return this.flyGlider(e, p, keys, dt);
    // On touch by the yoke (Pro and Arcade), the stick is the yoke and the lever the throttle,
    // brakes and rudder (specs/59-flight-controls.md#steps).
    const touchYoke = this.touch && this.yoking;
    if (touchYoke) {
      this.touchYoke(this.stick);
      if (this.leverFor !== e) {
        this.leverFor = e;
        this.lever = { power: p.controls.throttle, rudder: 0 };
      }
    }
    const input = touchYoke
      ? { ...readPilot({ keys, stick: null, yoke: { roll: this.yokeRoll, pitch: this.yokePitch, trim: this.trim }, pullToClimb: this.yoke, lever: this.lever }), looking: held(keys, 'look') || this.touchLooking }
      : this.pilotInput(keys);
    // A burning or burnt-out engine gives nothing.
    const taxi = touchYoke ? null : this.taxiHold(e, p, keys, dt);
    if (p.spec.style === 'f16') {
      if (input.powerKeys.down) {
        if (p.afterburner && !p.onGround) this.dryUntil = this.time + 0.2;
        p.afterburner = false;
        input.power = this.time < this.dryUntil && !p.onGround ? 0 : -1;
      } else this.dryUntil = 0;
      if (e.condition <= 0) p.clearBurner();
    }
    let throttle: number, brake: number;
    if (touchYoke) {
      // W and S move the lever as they would the throttle.
      if (input.power) this.lever = { ...this.lever, power: clamp(this.lever.power + input.power * 0.5 * dt, -1, 1) };
      const set = leverLaw(this.lever.power, p.onGround);
      throttle = e.condition <= 0 ? 0 : set.throttle;
      brake = input.brake ? 1 : set.brake;
      this.wheelBrake = 0;
    } else {
      throttle = e.condition <= 0 ? 0 : taxi ? taxi.throttle : throttleLaw(p.controls.throttle, input, dt);
      // On the ground, S cuts the throttle to idle and puts the brakes on, full in 0.4 s; letting
      // go coasts. Space brakes fully, as the touch Brake button does. A trigger brakes as far as it's pulled.
      const braking = input.power < 0 && p.onGround;
      if (braking && !taxi) throttle = 0;
      this.wheelBrake = braking ? Math.min(-input.power, this.wheelBrake + dt / groundBrakeRules.rise) : 0;
      brake = input.brake ? 1 : this.wheelBrake;
      // With A or D too, slow, it keeps the power to pivot round the braked wheel.
      const pivoting = braking && Math.abs(input.pedals) > 0.3 && e.condition > 0;
      const pivot = pivoting ? pivotLaw(this.pivotPower, p.body.angular.y, p.body.velocity.length(), dt) : null;
      this.pivotPower = pivot?.power ?? 0;
      this.pivotSide = pivot?.side ?? 1;
      if (pivot) throttle = pivot.power;
    }
    if (this.flight !== 'aim') this.flyYoke(e, p, input, throttle, brake, dt);
    else this.flyAim(p, input, throttle, brake);
    if (taxi) p.controls.brake = Math.max(p.controls.brake, taxi.brake);
    // A or D (the stick to the side) while braking brakes that side's main wheel alone; pivoting
    // too fast, the other one too.
    p.controls.brakeSide = p.onGround ? input.pedals * this.pivotSide : 0;
  }

  private touchYoke(stick: StickPush | null) {
    this.yokeRoll = stick?.x ?? 0;
    this.yokePitch = stick?.y ? (this.yoke ? -stick.y : stick.y) : 0;
  }

  /** What the pilot is doing this step, whatever the device (specs/59-flight-controls.md#the-layers). */
  private pilotInput(keys: ReadonlySet<string>): PilotInput {
    // By the gamepad the stick steers on the ground too, when the bumpers don't.
    const { pad } = this;
    const grounded = this.plane && !(this.plane instanceof Helicopter) && this.plane.onGround;
    return readPilot({
      keys,
      stick: this.stick,
      yoke: { roll: this.yokeRoll, pitch: this.yokePitch, trim: this.trim },
      pullToClimb: this.yoke,
      pad: pad && { power: pad.power, pedals: pad.pedals || (grounded ? pad.stick.x : 0) },
    });
  }

  /**
   * Taxiing by touch (specs/05-flight.md#taxiing-by-touch): on the ground below 16 m/s, the
   * stick's forward push asks for a speed and this sets the throttle and brakes for it; a
   * second at the rim latches take-off power. Null where the throttle works as usual.
   */
  private taxiHold(e: VehicleEntry, p: Plane, keys: ReadonlySet<string>, dt: number): { throttle: number; brake: number } | null {
    const r = taxiRules;
    if (!this.touch || !p.onGround) {
      this.takeoffFor = null;
      this.rimTime = 0;
      return null;
    }
    const forward = this.stick ? this.stick.y : axisOf(keys, 'throttleUp', 'throttleDown');
    const side = Math.abs(this.sideways(keys));
    if (forward < 0) this.takeoffFor = null;
    const rim = held(keys, 'throttleUp') && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    this.rimTime = rim ? this.rimTime + dt : 0;
    if (this.rimTime >= r.rim && this.takeoffFor !== e && e.condition > 0) {
      this.takeoffFor = e;
      this.message('Take-off power · pull back to cancel', 3);
    }
    if (this.takeoffFor === e) return { throttle: 1, brake: 0 };
    const speed = p.speed;
    if (Math.abs(speed) > r.ceiling) return null;
    // Pushed to the side, it slows toward a walking pace to turn in, or creeps off at one from a
    // stop; pulled back more than it's pushed aside, it stops.
    const ahead = forward < 0 && -forward >= side ? 0 : clamp(forward / r.full, 0, 1) * r.speed;
    const ask = forward < 0 && -forward >= side ? 0 : ahead + (r.turning - ahead) * side;
    if (ask <= 0) return { throttle: 0, brake: Math.abs(speed) > 0.5 ? r.stopping : 1 };
    // The thrust for the acceleration that closes on the speed, plus what rolling takes.
    const want = clamp((ask - speed) * r.gain, -r.accel, r.accel);
    const thrust = p.availableThrust(Math.max(0, speed));
    const throttle = clamp((p.spec.mass * (want + gravity * r.rolling)) / thrust, 0, 1);
    // Too fast, as down a slope: the brakes too.
    return { throttle, brake: speed > ask + 0.5 ? clamp((speed - ask) * 0.3, 0, 1) : 0 };
  }

  /** Flying by mouse aim: the autopilot flies toward the aim (`aimLaw`). */
  private flyAim(p: Plane, input: PilotInput, throttle: number, brake: number) {
    const { controls, aimYaw } = aimLaw(p, this.aim, input);
    if (aimYaw !== undefined) this.aimYaw = aimYaw;
    p.controls = { ...controls, throttle, brake };
  }

  /**
   * The hang glider (specs/43-flight-challenges.md#the-hang-glider): the yoke or the aim as in
   * the airplanes, but no engine and no rudder. On your feet, W runs while it's held, A and D
   * turn you, and S or Space stops you.
   */
  private flyGlider(e: VehicleEntry, p: Plane, keys: ReadonlySet<string>, dt: number) {
    const input = this.pilotInput(keys);
    if (this.touch && this.yoking) {
      // Run and turn on foot. Holding the launch push through lift-off mustn't dive.
      const stick = this.stick;
      this.runningGlider = (stick?.y ?? 0) > 0 && (!p.airborne || this.runningGlider);
      this.touchYoke(!p.airborne ? null : this.runningGlider && stick ? { x: stick.x, y: 0 } : stick);
      input.looking ||= this.touchLooking;
    }
    if (this.yoking) this.flyYoke(e, p, input, 0, 0, dt);
    // No rudder: the pedals turn you on your feet (below), and never move the aim in the air.
    else p.controls = { ...aimLaw(p, this.aim, { ...input, pedals: 0 }).controls, throttle: 0, brake: 0 };
    // Turned on your feet with A and D, the aim turns with you, so you don't bank back to the old
    // heading the moment you're off the ground.
    if (p.onGround && input.pedals) this.aimYaw = p.body.yaw;
    p.controls = gliderLaw(p.controls, input, p.onGround, p.speed);
  }

  /**
   * Flying by the yoke: the mouse's yoke and the trim move the elevator and ailerons directly,
   * A and D are the rudder (and the nose wheel on the ground), ↓/↑ pull or push fully.
   */
  private flyYoke(e: VehicleEntry, p: Plane, input: PilotInput, throttle: number, brake = 0, dt = 1 / 120) {
    if (this.yokeFor !== e) {
      this.yokeFor = e;
      this.centerYoke();
      this.trim = 0;
      this.arcadeHold = freshHold();
    }
    if (input.center) this.centerYoke();
    if (this.freeLook && !input.looking) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
    this.freeLook = input.looking;
    // Read again: boarding or centering just moved the yoke.
    const now = this.pilotInputWith(input);
    if (this.flight === 'arcade') {
      // Arcade: coordinated turns and an automatic trim (specs/59-flight-controls.md#steps).
      const out = arcadeLaw(p, now, this.arcadeHold, dt);
      this.arcadeHold = out.hold;
      p.controls = { ...out.controls, throttle, brake };
    } else {
      this.arcadeHold = freshHold();
      p.controls = { ...yokeLaw(now, p.onGround), throttle, brake };
    }
  }

  /** `input` with the yoke and trim as they are now. */
  private pilotInputWith(input: PilotInput): PilotInput {
    return { ...input, yoke: { roll: this.yokeRoll, pitch: this.yokePitch, trim: this.trim } };
  }

  /**
   * The helicopter: W and S move the collective, which holds its setting. Looking down pitches
   * the nose down to fly forward, and looking up pitches it back (or ↑/↓). It turns to face the
   * aim, A and D sidestep, and holding Space hovers. The flight computer does the rest
   * (src/physics/helicopter.ts).
   */
  private flyHelicopter(p: Helicopter, keys: ReadonlySet<string>, dt: number) {
    if (this.heliFlight !== 'aim') return this.flyCyclic(p, keys, dt);
    const input = this.pilotInput(keys);
    // A gunship: the right button looks around without steering; letting go looks ahead again.
    const looking = input.looking && Boolean(p.spec.gun);
    if (this.freeLook && !looking) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
    if (looking && !this.freeLook) this.lookPitch = this.aimPitch;
    this.freeLook = looking;
    const { command, aimYaw } = heliLaw(p, input, { yaw: this.aimYaw, pitch: this.aimPitch }, dt);
    this.aimYaw = aimYaw;
    p.command = command;
    p.controls = { ...p.controls, throttle: 1 };
  }

  /**
   * A helicopter flown Pro or Arcade (specs/59-flight-controls.md#helicopters-pro-and-arcade): the
   * yoke (on touch, the stick) is the cyclic, A and D (the lever sideways) the pedals, W and S
   * (the lever) the collective, and the right button (a drag) looks around.
   */
  private flyCyclic(p: Helicopter, keys: ReadonlySet<string>, dt: number) {
    const e = this.current!;
    if (this.yokeFor !== e) {
      this.yokeFor = e;
      this.centerYoke();
    }
    let lever: number | null = null;
    if (this.touch) {
      this.touchYoke(this.stick);
      if (this.leverFor !== e) {
        this.leverFor = e;
        this.lever = { power: p.command.collective, rudder: 0 };
      }
    }
    const input = this.touch
      ? { ...readPilot({ keys, stick: null, yoke: { roll: this.yokeRoll, pitch: this.yokePitch, trim: 0 }, pullToClimb: this.yoke, lever: this.lever }), looking: held(keys, 'look') || this.touchLooking }
      : this.pilotInput(keys);
    if (this.touch) {
      // W and S move the lever as they would the collective; the hover autopilot moves it too.
      if (input.power) this.lever = { ...this.lever, power: clamp(this.lever.power + input.power * 0.4 * dt, -1, 1) };
      if (p.command.hover !== undefined) this.lever = { ...this.lever, power: p.command.collective };
      lever = this.lever.power;
    }
    if (input.center) this.centerYoke();
    // Looking around: the view turns, the cyclic stays; let go, it looks ahead again.
    if (this.freeLook && !input.looking) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
    this.freeLook = input.looking;
    p.command = heliYokeLaw(p, this.pilotInputWith(input), this.heliFlight === 'arcade' ? 'arcade' : 'pro', dt, lever);
    p.controls = { ...p.controls, throttle: 1 };
  }

  /**
   * A boat ([watercraft](../../specs/40-watercraft.md)): W and S drive ahead and astern, A and
   * D steer. A sailboat's W and S haul the sail in and let it out, holding where they leave
   * it, and Space runs its outboard.
   */
  private steerBoat(e: VehicleEntry, p: Boat, keys: ReadonlySet<string>, dt: number) {
    p.power = enginePower(e.condition);
    const steer = this.sideways(keys);
    if (p.spec.drive === 'sail') {
      p.controls = { ...p.controls, steer, sail: clamp(p.controls.sail + axisOf(keys, 'driveAhead', 'driveBack') * 0.5 * dt, 0, 1), motor: keys.has('Space'), throttle: 0 };
      return;
    }
    // Ahead or astern as far as the touch stick is pushed; W wins over S on the keys, as before.
    const throttle = this.stick?.y || (held(keys, 'driveAhead') ? 1 : held(keys, 'driveBack') ? -1 : 0);
    p.controls = { ...p.controls, throttle, steer };
    if (throttle && e.condition <= 0 && !this.notice)
      this.message(e.burning !== undefined ? 'On fire! Get out · E' : e.burnt ? 'Burnt out · Delete to tow' : 'Engine wrecked · Delete to tow', 2);
  }

  /**
   * In the island story's storm nothing takes off, what's in the air is buffeted, and boats
   * can't cross to or from the island (specs/45-mesozoic-mountain.md#the-storm).
   */
  private weatherGrounds(e: VehicleEntry, dt: number) {
    if (this.storm <= stormRules.grounds) return;
    const p = e.physics;
    const b = p.body;
    const buffet = () => {
      const t = this.time;
      b.velocity = b.velocity.add(new V3(Math.sin(t * 2.3) + Math.sin(t * 5.1), Math.sin(t * 3.7) * 0.6, Math.cos(t * 1.9) + Math.cos(t * 4.3)).scale(stormRules.buffet * dt * this.storm));
      this.message('Too stormy up here: land!', 1);
    };
    if (p instanceof Helicopter) {
      if (p.airborne) return buffet();
      p.command = { ...p.command, collective: 0, hover: undefined };
      return this.message('Too stormy to take off', 1);
    }
    if (p instanceof Plane) {
      if (!p.onGround) return buffet();
      // Taxiing only: never fast enough to lift off.
      const v = b.velocity;
      const speed = Math.hypot(v.x, v.z);
      if (speed > stormRules.taxi) b.velocity = new V3((v.x / speed) * stormRules.taxi, Math.min(0, v.y), (v.z / speed) * stormRules.taxi);
      p.controls = { ...p.controls, throttle: Math.min(p.controls.throttle, 0.25) };
      return this.message('Too stormy to take off', 1);
    }
    if (p instanceof Boat) {
      const at = b.position;
      const d = Math.hypot(at.x - island.x, at.z - island.z);
      const line = island.radius + stormRules.line;
      if (Math.abs(d - line) > stormRules.reach) return;
      // Pushed back to the side it came from.
      const out = Math.sign(d - line) || 1;
      const ux = (at.x - island.x) / (d || 1),
        uz = (at.z - island.z) / (d || 1);
      const radial = b.velocity.x * ux + b.velocity.z * uz;
      if (radial * out < stormRules.push) b.velocity = b.velocity.add(new V3(ux, 0, uz).scale(out * stormRules.push - radial));
      this.message('The waves are too big to cross in this!', 1);
    }
  }

  /** Parked vehicles hold their brakes. */
  private park(p: Car | Plane | Boat) {
    p.driven = false;
    if (p instanceof Car) {
      if (p.spec.physical?.rotation) p.clearDriverAids();
      p.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
    }
    else if (p instanceof Boat) p.controls = { ...p.controls, throttle: 0, steer: 0, motor: false };
    else p.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 1 };
    // Nobody at a helicopter's controls: the collective goes down and the rotor runs down.
    if (p instanceof Helicopter) p.command = { collective: 0, pitch: 0, side: 0, heading: p.body.yaw };
  }

  private collideVehicles() {
    const list = this.vehicles;
    const c = this.current;
    for (let i = 0; i < list.length; i++) {
      if (this.riding(list[i])) continue;
      const a = list[i].physics;
      for (let j = i + 1; j < list.length; j++) {
        if (this.riding(list[j])) continue;
        const b = list[j].physics;
        if (a.body.sleeping && b.body.sleeping) continue;
        const reach = 14 + (list[i].model === 'transporter' ? 14 : 0) + (list[j].model === 'transporter' ? 14 : 0);
        if (a.body.position.sub(b.body.position).length() > reach) continue;
        // A tank drives over a smaller vehicle rather than into it.
        if (this.crush(list[i], list[j]) || this.crush(list[j], list[i])) continue;
        const [mover, other] = a.body.sleeping ? [b, a] : [a, b];
        const impact = Vehicle.collide(mover, other);
        if (c && (c.physics === a || c.physics === b)) {
          const other = c === list[i] ? list[j] : list[i];
          if (impact > 0 && c.physics instanceof Car) this.yourHits.add(other);
          // Ramming a cruiser chasing you makes it worse (specs/32-wanted.md#the-chase).
          if (impact > 2 && other.pursuer) {
            this.wanted?.struck(other);
            this.offense('police');
          }
          this.feel(c.physics);
        }
      }
    }
    if (c && (this.npcs || this.monsters || this.others)) {
      const b = c.physics.body;
      const reach = c.model === 'transporter' ? 25 : 12;
      const boxes = [
        ...(this.npcs?.obstacles(b.position.x, b.position.z, reach) ?? []),
        ...(this.monsters?.obstacles(b.position.x, b.position.z, reach) ?? []),
        ...this.herds().flatMap((h) => h.obstacles(b.position.x, b.position.z, reach)),
        ...(this.others?.obstacles(b.position.x, b.position.z, reach) ?? []),
      ];
      const tank = crushes(c.spec) && this.moving(c);
      for (const box of boxes as TrafficBox[]) {
        // A tank on the move drives over the town's smaller cars, and through what's left of them.
        if (tank && box.crush) {
          if (box.crushed) continue;
          if (Vehicle.touches(c.physics, box)) {
            box.crush();
            box.crushed = true;
            // Still running (it has an id) until now: a takedown, or a car wrecked.
            if (box.id !== undefined) this.offense(box.police ? 'takedown' : 'wreck');
            const at = box.circles[0];
            if (at) this.heardCrash(null, new V3(at.x, b.position.y, at.z), crashSound.crush);
            continue;
          }
        }
        // How fast you hit a patrol car, measured before a hard hit shoves it out of traffic.
        const rammed = box.police ? Vehicle.closing(c.physics, box) : 0;
        // Hard enough to shove it: out of traffic as a real car, and the crash shared by mass.
        const thrown = this.loosen(c, box);
        const impact = Vehicle.collide(c.physics, thrown ? thrown.physics : box);
        if (thrown) this.yourHits.add(thrown);
        else if (impact > 0.5) box.onHit?.(b.position, impact);
        // Ramming a patrol car is attacking the police; a nudge in traffic isn't (specs/32-wanted.md#offenses-that-start-a-chase-at-once).
        if (rammed > wantedRules.bump) this.offense('police');
        this.feel(c.physics);
      }
    }
    // Chasing cruisers bump into traffic too.
    for (const e of this.wanted?.driving() ?? []) {
      const b = e.physics.body;
      if (b.sleeping) continue;
      for (const box of this.npcs?.obstacles(b.position.x, b.position.z, 12) ?? []) {
        const thrown = this.loosen(e, box);
        const impact = Vehicle.collide(e.physics, thrown ? thrown.physics : box);
        if (!thrown && impact > 0.5) box.onHit?.(b.position);
        if (impact > crashSound.speed) this.heardCrash(e, b.position, impact);
      }
    }
  }

  /**
   * `e` running into a car in traffic hard enough to jolt it by more than `trafficLoose` (its
   * share of the closing speed, by mass) throws it out of traffic as a real car, its driver
   * scrambling out: it rolls on with a touch of brake. Returns that car, to collide with instead.
   */
  private loosen(e: VehicleEntry, box: TrafficBox): VehicleEntry | undefined {
    if (box.id === undefined || !box.mass) return undefined;
    const m = e.physics.body.mass;
    if ((Vehicle.closing(e.physics, box) * m) / (m + box.mass) <= trafficLoose) return undefined;
    const thrown = this.seizeCar(box.id);
    if (thrown?.physics instanceof Car) {
      thrown.physics.driven = false;
      thrown.physics.controls = { throttle: 0, brake: 0.3, steer: 0, handbrake: false };
    }
    return thrown;
  }

  /**
   * A crash to hear at `at`, from vehicle `e` (null for the town's own cars): at most one every
   * 0.3 s from each, and one for two vehicles hitting each other.
   */
  private heardCrash(e: VehicleEntry | null, at: V3, impact: number) {
    if (e) {
      if (this.time - (this.crashHeard.get(e) ?? -Infinity) < crashSound.gap) return;
      this.crashHeard.set(e, this.time);
    }
    if (this.crashes.some((k) => k.time === this.time && Math.hypot(k.x - at.x, k.z - at.z) < 4)) return;
    this.crashes.push({ x: at.x, y: at.y, z: at.z, impact, time: this.time });
    if (this.crashes.length > 16) this.crashes.shift();
  }

  /** An aircraft coming down, yours or not, is heard once where it lies. */
  private hearAircraftDown() {
    for (const e of this.vehicles) {
      const p = e.physics;
      if (!(p instanceof Plane)) continue;
      if (!p.crashed) this.downHeard.delete(e);
      else if (!this.downHeard.has(e)) {
        this.downHeard.add(e);
        this.heardCrash(e, p.body.position, Math.max(crashSound.aircraft, p.impact));
      }
    }
  }

  /** Moving faster than a tank needs to crush things. */
  private moving(e: VehicleEntry) {
    const v = e.physics.body.velocity;
    return Math.hypot(v.x, v.z) > crushRules.speed;
  }

  /** You've blasted or driven over police vehicle `e`, not a wreck already: a takedown, counted by the chase if it's after you. */
  private hitPolice(e: VehicleEntry) {
    this.wanted?.struck(e);
    this.offense(isWrecked(e) && !this.wanted?.tracks(e) ? 'takedown' : 'police');
  }

  /**
   * `crusher` (a tank) driving over `victim`: true if it passes over it instead of colliding.
   * Touching it on the move flattens and wrecks it (no fire); once flat, it drives over what's left.
   */
  private crush(crusher: VehicleEntry, victim: VehicleEntry) {
    if (!crushes(crusher.spec) || !crushable(victim.spec)) return false;
    if (victim.crushed) return true;
    if (!this.moving(crusher) || !Vehicle.touches(crusher.physics, victim.physics)) return false;
    const was = isWrecked(victim);
    victim.crushed = true;
    victim.condition = 0;
    // By you: a takedown if it's the police, a car wrecked if it's the town's.
    if (crusher === this.current && !was) {
      if (victim.pursuer) this.hitPolice(victim);
      else if (victim.parked !== undefined || victim.taken) this.offense('wreck');
    }
    this.heardCrash(victim, victim.physics.body.position, crashSound.crush);
    if (victim.physics instanceof Car) victim.physics.power = enginePower(0);
    return true;
  }

  /** A tank on the move knocks down the trees just ahead of it (or behind, backing up), falling the way it goes. */
  private fellAhead(e: VehicleEntry) {
    const spec = e.spec;
    if (!this.trees || spec.kind !== 'car' || !crushes(spec) || !this.moving(e)) return;
    const b = e.physics.body;
    const along = b.velocity.dot(b.forward);
    const dir = along >= 0 ? b.forward : b.forward.scale(-1);
    const reach = spec.length / 2 + crushRules.ahead;
    this.trees.fell(b.position.x + dir.x * reach, b.position.z + dir.z * reach, spec.width / 2, dir.x, dir.z);
  }

  /** The air your aircraft flies through: a challenge's moving air, else still; every other aircraft's is still. */
  private moveAir() {
    const c = this.current;
    for (const e of this.vehicles) {
      const p = e.physics;
      if (!(p instanceof Plane)) continue;
      if (e === c && this.air) {
        const at = p.body.position;
        p.air = this.air.at(at.x, at.y, at.z);
      } else if (p.air.x || p.air.y || p.air.z) p.air = new V3();
    }
  }

  private keepInBounds(e: VehicleEntry) {
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    const b = e.physics.body;
    const p = b.position;
    if (e.physics instanceof Plane) {
      const outside = Math.max(minX - p.x, p.x - maxX, minZ - p.z, p.z - maxZ, 0);
      if (outside > flightMargin.crash) e.physics.crash('Flew too far from Mill Valley');
      else if (outside > flightMargin.warn) this.message('Turn back toward Mill Valley', 1);
      return;
    }
    const x = clamp(p.x, minX, maxX),
      z = clamp(p.z, minZ, maxZ);
    if (x !== p.x || z !== p.z) {
      b.position = new V3(x, p.y, z);
      b.velocity = new V3(x !== p.x ? 0 : b.velocity.x, b.velocity.y, z !== p.z ? 0 : b.velocity.z);
      this.message('Edge of the map', 1);
    }
  }

  private updateFlight(e: VehicleEntry) {
    const p = e.physics;
    if (!(p instanceof Plane)) return;
    if (p.crashed && !e.crashHurt) {
      e.crashHurt = true;
      this.hurt(30);
      return;
    }
    if (p.airborne) e.complete = false;
    if (p.flapsJammed && !p.flapJamTold) {
      p.flapJamTold = true;
      if (e === this.current) this.message('Flaps jammed: too fast with them down', 3);
    }
    const a = this.active;
    // On a runway; a floatplane anywhere on the water; a helicopter anywhere.
    if (p.landed && !p.airborne && (this.layout.onRunway(a.x, a.z) || p.afloat || p instanceof Helicopter) && Math.abs(p.speed) <= 0.5) e.complete = true;
  }

  // ---------------------------------------------------------------------------------------
  // Walking and tumbling

  /** True if a person can stand at (x, z) without overlapping buildings or vehicles. */
  private standable(x: number, z: number, y: number, ignore: string) {
    const ground = this.world.ground(x, z, y + 1);
    if (Math.abs(ground.y - y) > 1.6) return false;
    if (this.world.solid(x, z, 0.35, ground.y + 0.2, ground.y + 1.7)) return false;
    return !this.vehicles.some(
      (e) => e.id !== ignore && e.physics.footprint().some((c) => Math.hypot(c.x - x, c.z - z) < c.radius + 0.35 && c.y1 > ground.y),
    );
  }

  /** Vehicles around the walker as moving circles, for pushing out and getting hit. */
  private movingCircles(x: number, z: number) {
    const out: { x: number; z: number; radius: number; y0: number; y1: number; velocity: V3; entry?: VehicleEntry; bump?: () => void }[] = [];
    for (const e of this.vehicles) {
      const b = e.physics.body;
      if (e === this.held || Math.hypot(b.position.x - x, b.position.z - z) > 16) continue;
      for (const c of e.physics.footprint()) out.push({ ...c, velocity: b.pointVelocity(c.pin ?? new V3(c.x, b.position.y, c.z)), entry: e });
    }
    if (this.npcs) for (const o of this.npcs.obstacles(x, z, 4)) for (const c of o.circles) out.push({ ...c, velocity: o.velocity, bump: o.onHit });
    if (this.horses) out.push(...this.horses.bodies(x, z));
    // Other runners only keep you out of them: the race says what a bump does.
    if (this.footRace) for (const b of this.footRace.bodies(x, z)) out.push({ ...b, y0: this.walker.y, y1: this.walker.y + 1.7, velocity: new V3() });
    if (this.monsters) for (const o of this.monsters.bodies(x, z, 4)) for (const c of o.circles) out.push({ ...c, velocity: o.velocity });
    for (const h of this.herds()) for (const o of h.obstacles(x, z, 4)) for (const c of o.circles) out.push({ ...c, velocity: o.velocity });
    if (this.others) for (const o of this.others.obstacles(x, z, 4)) for (const c of o.circles) out.push({ ...c, velocity: o.velocity });
    return out;
  }

  /** Stands you on boat `e`'s deck at (`x`, `z`) in its model frame. */
  private boardDeck(e: VehicleEntry, x: number, z: number) {
    const w = this.walker;
    this.placeWalker(w, { deck: { id: e.id, x, z, h: 0, vy: 0, yaw: e.physics.body.yaw, wx: NaN, wz: NaN } }, true);
    this.putOnDeck();
  }

  /** Puts the walker where its spot on deck is now, as the boat floats. */
  private putOnDeck() {
    const w = this.walker,
      d = w.deck!;
    const p = this.byId.get(d.id)!.physics as Boat;
    const at = p.toWorld(new V3(d.x, boatDeck(p.spec).y + d.h, d.z));
    w.x = d.wx = at.x;
    w.y = at.y;
    w.z = d.wz = at.z;
  }

  /**
   * On foot aboard a boat: walking and jumping on its deck in its own frame, carried and
   * turned as it drifts, its sides keeping you aboard. False once you're off it: over the
   * side in a jump, or the boat gone, capsized, or something else moved you.
   */
  private deckStep(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker,
      d = w.deck!;
    const p = this.byId.get(d.id)?.physics;
    if (!(p instanceof Boat) || p.body.up.y < 0.6 || w.x !== d.wx || w.z !== d.wz) {
      w.deck = null;
      return false;
    }
    const b = p.body;
    const deck = boatDeck(p.spec);
    // Turn with the boat.
    const turn = Math.atan2(Math.sin(b.yaw - d.yaw), Math.cos(b.yaw - d.yaw));
    d.yaw = b.yaw;
    w.yaw += turn;
    // Walk the way you face on deck, in the boat's frame (its bow toward −z, as the world's north).
    const forward = axis(keys, 'KeyW', 'KeyS'),
      right = axis(keys, 'KeyD', 'KeyA');
    const length = Math.max(1, Math.hypot(forward, right));
    const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const pace = (shift ? this.sprintSpeed : this.body.walk) / length;
    const rel = w.yaw - b.yaw;
    const s = Math.sin(rel),
      c = Math.cos(rel);
    let x = d.x + (right * c - forward * s) * pace * dt;
    let z = d.z + (-right * s - forward * c) * pace * dt;
    // Jumping: up and back down onto the deck.
    if (keys.has('Space') && !this.climbed && d.h === 0 && d.vy === 0) d.vy = this.body.jump;
    if (d.vy !== 0 || d.h > 0) {
      d.vy -= gravity * dt;
      d.h += d.vy * dt;
      if (d.h <= 0) {
        this.landed(-d.vy);
        d.h = d.vy = 0;
      }
    }
    const inside = z >= deck.z0 && z <= deck.z1 && Math.abs(x) <= deck.half(clamp(z, deck.z0, deck.z1));
    if (!inside) {
      if (d.h > 0.3) {
        // Over the side in a jump: off the deck, falling toward the water.
        const at = p.toWorld(new V3(x, deck.y + d.h, z));
        Object.assign(w, { x: at.x, y: at.y, z: at.z, vy: d.vy, airborne: true, deck: null });
        return false;
      }
      // The boat's sides keep you aboard.
      z = clamp(z, deck.z0, deck.z1);
      x = clamp(x, -deck.half(z), deck.half(z));
    }
    const mx = (x - d.x) / dt,
      mz = (z - d.z) / dt;
    w.speed = Math.hypot(mx, mz);
    w.forward = -mx * s - mz * c;
    w.side = mx * c - mz * s;
    d.x = x;
    d.z = z;
    this.putOnDeck();
    // Swamped under you: the water floats you off.
    if (w.y < this.surfaceAt(w.x, w.z) - 0.4) {
      w.deck = null;
      return false;
    }
    w.vy = d.vy;
    w.airborne = d.h > 0.05;
    w.swimming = w.underwater = false;
    return true;
  }

  /**
   * Swimming at the surface, where you'd climb out to: onto something to stand on beside you,
   * no more than 1.6 m above the water and 1.2 m away (a boat's deck, a dock, a bank or a wall),
   * toward the way you face if it can, else the nearest side. Null if there's nowhere, or you're
   * under a dock.
   */
  private climbSpot(surface: number) {
    const w = this.walker;
    const top = surface + 1.6;
    if (this.onFoot.ground(w.x, w.z, top).y > surface - 1.25 + 0.01) return null;
    /** How far round from the way you face a spot lies, 0 to π. */
    const turnTo = (x: number, z: number) => {
      const a = Math.atan2(-(x - w.x), -(z - w.z)) - w.yaw;
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    };
    // A boat alongside, upright and nearly still: the nearest.
    let boat: { e: VehicleEntry; x: number; z: number; reach: number; turn: number } | null = null;
    for (const e of this.vehicles) {
      const p = e.physics;
      if (!(p instanceof Boat) || p.body.up.y < 0.7 || Math.hypot(p.body.velocity.x, p.body.velocity.z) > 2 || this.riding(e)) continue;
      const b = p.body;
      if (Math.hypot(b.position.x - w.x, b.position.z - w.z) > p.spec.length) continue;
      const local = b.orientation.unrotate(new V3(w.x, w.y, w.z).sub(b.position));
      const deck = boatDeck(p.spec);
      const z = clamp(local.z, deck.z0, deck.z1),
        x = clamp(local.x, -deck.half(z), deck.half(z));
      // From you to the hull's side.
      const reach = Math.hypot(local.x - x, local.z - z) - (hullShape(p.spec).halfBeam(z) - deck.half(z));
      const at = p.toWorld(new V3(x, deck.y, z));
      if (reach > 1.2 || at.y > top) continue;
      if (!boat || reach < boat.reach) boat = { e, x, z, reach, turn: turnTo(at.x, at.z) };
    }
    // A ledge: dry footing with room to stand, looked for all round, nearest first each way.
    // Within 60° of the way you face, the one most that way wins; failing that, the nearest.
    const { radius, tall } = this.girth;
    let ledge: { x: number; z: number; y: number; turn: number; key: number[] } | null = null;
    for (let k = 0; k < 16; k++) {
      const a = w.yaw + (k * Math.PI) / 8;
      for (const r of [0.6, 0.9, 1.2]) {
        const x = w.x - Math.sin(a) * r,
          z = w.z - Math.cos(a) * r;
        const y = this.onFoot.ground(x, z, top).y;
        if (y <= surface - 0.5 || y > top || this.world.solid(x, z, radius, y + 0.2, y + tall)) continue;
        const turn = turnTo(x, z);
        const ahead = turn <= Math.PI / 3 + 1e-6;
        const key = ahead ? [0, turn, r] : [1, r, turn];
        if (!ledge || lexLess(key, ledge.key)) ledge = { x, z, y, turn, key };
        break;
      }
    }
    // A boat alongside wins, unless a ledge lies more the way you face.
    if (boat && (!ledge || boat.turn <= ledge.turn + 1e-6)) return { boat: boat.e, x: boat.x, z: boat.z };
    return ledge ? { x: ledge.x, z: ledge.z, y: ledge.y } : null;
  }

  /** Swimming at the surface with somewhere beside you to climb out to (for the HUD's prompt). */
  get canClimb() {
    const w = this.walker;
    if (this.mode !== 'foot' || !w.swimming || w.underwater || this.helpless) return false;
    return this.climbSpot(this.surfaceAt(w.x, w.z)) !== null;
  }

  /** Climbs out of the water to the `climbSpot`, if there is one. */
  private climbOut(surface: number) {
    const spot = this.climbSpot(surface);
    if (!spot) return false;
    const w = this.walker;
    this.climbed = true;
    this.water?.ripple?.(w.x, w.z, 0.5);
    if (spot.boat) this.boardDeck(spot.boat, spot.x, spot.z);
    else Object.assign(w, { x: spot.x, z: spot.z, y: spot.y, vy: 0, swimming: false, underwater: false, airborne: false });
    return true;
  }

  // Free roam as one of the park's land species (spec 76).
  private selectedDino: PlayDino | null = null;
  get dino() {
    return this.inMatch || this.mode !== 'foot' ? null : this.selectedDino;
  }
  readonly dinoControls = new DinoControls();
  readonly dinoTown = new DinoTown();
  dinoBusy?: () => boolean;
  tableTop?: (x: number, z: number) => number | undefined;

  changeDino(species: PlayDino | null): string {
    if (species === this.selectedDino && !this.inMatch) return '';
    const w = this.walker;
    if (species) {
      if (this.inMatch || this.dinoBusy?.() || this.footRace || this.tool) return 'Finish the activity or match first.';
      if (
        this.mode !== 'foot' ||
        this.horses?.riding ||
        this.jetpack?.worn ||
        this.gear ||
        this.shelter ||
        this.lift ||
        w.deck ||
        w.zip ||
        w.ladder ||
        this.wanted?.jailed
      )
        return 'Get back on foot in free roam first.';
      if (this.helpless || w.swimming || w.airborne || w.flight || w.fall || w.swing || w.hold || w.launch) return 'Stand on dry ground first.';
      const at = this.dinoSpace(species, w);
      if (!at) return 'Find more open ground.';
      this.hero = null;
      this.armory.select(null);
      this.binoculars = 0;
      this.firstPerson = false;
      this.center();
      this.placeWalker(at);
    }
    this.lookYaw = 0;
    this.dinoControls.reset();
    this.selectedDino = species;
    return '';
  }

  private dinoSpace(species: PlayDino, at: { x: number; z: number; y: number }) {
    const { radius, height } = dinoRules.species[species];
    const b = this.layout.bounds;
    for (let r = 0; r <= 20; r += 0.5) {
      const n = Math.max(1, Math.ceil((2 * Math.PI * r) / 0.75));
      for (let i = 0; i < n; i++) {
        const x = at.x + r * Math.sin((2 * Math.PI * i) / n),
          z = at.z + r * Math.cos((2 * Math.PI * i) / n);
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        const y = this.onFoot.ground(x, z, at.y + 0.5).y;
        if (y < this.surfaceAt(x, z) - 1.25 || Math.abs(y - at.y) > 2 + r * 0.5 || this.world.solid(x, z, radius, y + 0.15, y + height)) continue;
        if (this.movingCircles(x, z).some((c) => c.y1 > y + 0.15 && c.y0 < y + height && Math.hypot(x - c.x, z - c.z) < radius + c.radius)) continue;
        return { x, y, z };
      }
    }
    return null;
  }

  get dinoFrame(): DinoFrame | undefined {
    if (!this.dino || this.mode !== 'foot') return;
    const { move, since, distance } = this.dinoControls;
    return { species: this.dino, move, since, distance, speed: this.walker.speed };
  }

  get dinoBite() {
    if (!this.dino || this.walker.airborne || this.dinoControls.move) return null;
    const { x, y, z, yaw } = this.walker;
    return this.dinoTown.bite({ x, y, z, yaw, species: this.dino }, this.world, this.bushes);
  }

  private walkDino(dt: number, keys: ReadonlySet<string>, species: PlayDino) {
    const w = this.walker,
      controls = this.dinoControls;
    const { walk, run, radius, height, turn } = dinoRules.species[species];
    const turning = clamp(this.lookYaw, -turn * dt, turn * dt);
    w.yaw += turning;
    this.lookYaw -= turning;
    const impact = (move: DinoMove) => {
      const { x, y, z, yaw } = w;
      const a = { x, y, z, yaw, species, move };
      if (this.npcs?.dinoAction) this.npcs.dinoAction(a);
      else {
        this.dinoTown.act(a, this.npcs?.people ?? [], this.world, this.bushes, this.furniture);
        dinoStrike(a, [this.npcs, this.wildlife, this.monsters, this.police, this.horses, this.sealife, this.dinos, this.baldHill], this.world);
      }
    };
    controls.input(dt, keys, species, !w.airborne, impact, (h) => {
      if (species === 'parasaur' && !keys.has('KeyW')) return this.message('Run forward to jump');
      w.vy = Math.sqrt(2 * gravity * h);
      w.airborne = true;
    });
    const charging = controls.move === 'charge';
    if (charging) this.lookYaw = 0;
    const f = charging ? 1 : axis(keys, 'KeyW', 'KeyS'),
      side = charging ? 0 : axis(keys, 'KeyD', 'KeyA');
    const pace = (charging ? 15 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? run : walk) / Math.max(1, Math.hypot(f, side));
    const s = Math.sin(w.yaw),
      c = Math.cos(w.yaw);
    const b = this.layout.bounds;
    let x = clamp(w.x + (side * c - f * s) * pace * dt, b.minX, b.maxX);
    let z = clamp(w.z + (-side * s - f * c) * pace * dt, b.minZ, b.maxZ);
    const y = w.y + w.vy * dt - (gravity * dt * dt) / 2;
    // Resolve sides below the top. A jumper coming down from above gets a
    // floor instead, including on a parked car or picnic table.
    let support = -Infinity;
    for (let pass = 0; pass < 3; pass++) {
      support = -Infinity;
      const table = this.tableTop?.(x, z);
      if (table !== undefined && w.y >= table - 0.05) support = table;
      const hit = this.world.solid(x, z, radius, w.y + 0.1, w.y + height);
      if (hit) {
        x += hit.nx * hit.depth;
        z += hit.nz * hit.depth;
        if (charging) controls.cancel();
      }
      for (const k of this.movingCircles(x, z)) {
        const dx = x - k.x,
          dz = z - k.z,
          d = Math.hypot(dx, dz);
        if (d >= radius + k.radius || k.y0 > w.y + height) continue;
        if (w.y >= k.y1 - 0.05) {
          if (d < k.radius + radius * 0.4) support = Math.max(support, k.y1);
        } else if (d > 1e-6) {
          if (charging) controls.cancel();
          x += (dx * (radius + k.radius - d)) / d;
          z += (dz * (radius + k.radius - d)) / d;
        }
      }
    }
    let floor = Math.max(support, this.onFoot.ground(x, z, w.y + 0.1).y);
    if (floor < this.surfaceAt(x, z) - 1.25 || floor > w.y + 0.6) {
      x = w.x;
      z = w.z;
      floor = this.onFoot.ground(x, z, w.y + 0.1).y;
      if (charging) controls.cancel();
    }
    const dx = x - w.x,
      dz = z - w.z;
    w.speed = Math.hypot(dx, dz) / dt;
    w.forward = (-dx * s - dz * c) / dt;
    w.side = (dx * c - dz * s) / dt;
    w.x = x;
    w.z = z;
    const model = dinoModel(species);
    if (!w.airborne) controls.distance = (controls.distance + gaitAdvance(model, w.speed, w.speed * dt)) % (8 * model.stride);
    if (y <= floor || (!w.airborne && y - floor < 0.35)) {
      w.y = floor;
      w.vy = 0;
      w.airborne = false;
      if (controls.hopping) {
        controls.hopping = false;
        impact('stomp');
      }
    } else {
      w.y = y;
      w.vy -= gravity * dt;
      w.airborne = true;
    }
  }

  private walk(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker;
    if (w.tumble) return this.stepTumble(dt, keys);
    if (w.getUp < 1) {
      w.getUp = Math.min(1, w.getUp + dt / (w.helpedUp ? this.riseTime : 1));
      w.speed = w.forward = w.side = 0;
      if (w.getUp >= 1) {
        w.lying = null;
        w.lyingDoll = null;
        w.helpedUp = false;
      }
      return;
    }
    if (this.knockedOut > 0) return;
    // Staggering off a zip line's brake block: no walking for a moment.
    if (this.staggered > 0) {
      this.staggered = Math.max(0, this.staggered - dt);
      w.speed = w.forward = w.side = 0;
      return;
    }
    // Bent down helping a friend up: you stay put until they're up.
    if (this.helpUp?.helping) {
      w.speed = w.forward = w.side = 0;
      return;
    }
    // Stuck in a web in a match: no moving, but caught in the air you still come down.
    if (this.webbed > 0) {
      w.speed = w.forward = w.side = 0;
      w.swing = w.fling = null;
      const floor = this.onFoot.ground(w.x, w.z, w.y + 0.7).y;
      if (!w.swimming && (w.vy !== 0 || w.y > floor + 0.05)) {
        w.vy -= gravity * dt;
        w.y += w.vy * dt;
        if (w.y <= floor) {
          const down = -w.vy;
          w.y = floor;
          w.vy = 0;
          if (down > this.body.landing) this.hurt(6 * (down - this.body.landing));
        }
      }
      w.airborne = w.y > floor + 0.05;
      return;
    }
    if (this.dino) return this.walkDino(dt, keys, this.dino);
    w.sneaking = false;
    // On horseback, the horse does the walking.
    if (this.horses?.riding) return this.horses.ride(dt, keys, this.rideEnv());
    // Wearing the jet pack, Space burns it, in place of a hero's moves.
    if (this.jetpack?.worn) {
      w.swing = w.fling = w.flight = w.glide = w.grapple = null;
      if (w.jet || (keys.has('Space') && !w.swimming) || (w.airborne && (keys.has('ShiftLeft') || keys.has('ShiftRight')))) return this.jetStep(dt, keys);
      const pk = this.jetpack.pack;
      pk.thrust = pk.pitch = pk.roll = 0;
    }
    if (w.swing) return this.swingStep(dt, keys);
    if (w.grapple) return this.grappleStep(dt);
    // Brooding Benevolent Billionaire: Space in the air opens his cape.
    if (!w.glide && this.heroId === 'billionaire' && this.spacePressed && (w.airborne || w.fling) && !w.swimming && !w.fall) {
      const sn = Math.sin(w.yaw),
        cs = Math.cos(w.yaw);
      w.glide = w.fling ? { vx: w.fling.vx, vz: w.fling.vz, time: 0 } : { vx: -sn * w.forward + cs * w.side, vz: -cs * w.forward - sn * w.side, time: 0 };
      w.fling = null;
    }
    if (w.glide) return this.glideStep(dt, keys);
    if (w.fling) return this.flyStep(dt, keys);
    // Steelsuit: a second Space in the air and he flies.
    if (!w.flight && this.heroId === 'steelsuit' && this.spacePressed && w.airborne && !w.swimming && !w.fall) {
      const sn = Math.sin(w.yaw),
        cs = Math.cos(w.yaw);
      w.flight = { velocity: new V3(-sn * w.forward + cs * w.side, w.vy, -cs * w.forward - sn * w.side), boost: false };
    }
    if (w.flight) return this.flyArmor(dt, keys);
    if (w.deck && this.deckStep(dt, keys)) return;
    const forward = axis(keys, 'KeyW', 'KeyS'),
      right = axis(keys, 'KeyD', 'KeyA');
    const length = Math.max(1, Math.hypot(forward, right));
    const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    w.sneaking = keys.has('KeyC') && !w.swimming && !w.airborne;
    const racing = this.footRace && !w.swimming ? this.footRace : null;
    if (racing) w.sneaking = false;
    const ws = Math.sin(w.yaw),
      wc = Math.cos(w.yaw);
    const pace = racing
      ? racing.pace(dt, forward !== 0 || right !== 0, shift, Math.atan2(right * wc - forward * ws, -right * ws - forward * wc)) / length
      : ((w.underwater ? (shift ? breathRules.sprint : breathRules.swim) : w.swimming ? 2 : w.sneaking ? creepSpeed : shift ? this.sprintSpeed : this.body.walk) / length) * this.footing(w);
    const s = Math.sin(w.yaw),
      c = Math.cos(w.yaw);
    let x = w.x + (right * c - forward * s) * pace * dt;
    let z = w.z + (-right * s - forward * c) * pace * dt;
    // On skis you glide down the snow (specs/48-seasons.md#skiing); on bare ground they scrape to a stop.
    w.stance = null;
    const flying = w.airborne || w.vy !== 0;
    if (flying && w.slide && !w.swimming && (this.gear?.kind === 'skis' || this.gear?.kind === 'skates')) {
      // Off a jump or a lip on skis or skates, you carry your speed through the air.
      x = w.x + w.slide.vx * dt;
      z = w.z + w.slide.vz * dt;
      w.stance = { gear: this.gear.kind, turn: 0, brake: false, push: 0, scrub: 0 };
    } else if (this.gear?.kind === 'skis' && !w.swimming && !flying) {
      // A/D turn the skis themselves (the mouse does too); the edges bring your way round.
      w.yaw -= right * skiRules.steer * dt;
      const fs = Math.sin(w.yaw),
        fc = Math.cos(w.yaw);
      const hit = this.world.ground(w.x, w.z, w.y + 0.5);
      const under = this.world.snowAt?.(w.x, w.z, hit.surface) ?? null;
      const snowy = hit.surface === 'ice' || (under !== null && (under.condition === 'ice' || under.depth >= skiRules.deep));
      const brake = keys.has('KeyS');
      const step = ski(w.slide ?? { vx: 0, vz: 0 }, -fs, -fc, hit.normal, Math.max(0, forward), right, brake, snowy, dt);
      w.slide = { vx: step.vx, vz: step.vz };
      w.stance = { gear: 'skis', turn: right, brake, push: Math.max(0, forward), scrub: snowy ? step.scrub : 0, climb: step.climb };
      x = w.x + w.slide.vx * dt;
      z = w.z + w.slide.vz * dt;
    } else if (this.onIce(w)) {
      const v = w.slide ?? { vx: 0, vz: 0 };
      if (this.gear?.kind === 'skates') {
        const brake = keys.has('KeyS');
        w.slide = skate(v, -s, -c, Math.max(0, forward), right, brake, dt);
        w.stance = { gear: 'skates', turn: right, brake, push: Math.max(0, forward), scrub: brake ? Math.hypot(v.vx, v.vz) * 2 : 0 };
      } else {
        const step = slip(v, (x - w.x) / dt, (z - w.z) / dt, dt);
        if (step.fall) {
          w.slide = null;
          this.tumble(new V3(v.vx, 1.5, v.vz), 'flop');
          return;
        }
        w.slide = step.slide;
      }
      x = w.x + w.slide.vx * dt;
      z = w.z + w.slide.vz * dt;
    } else w.slide = null;
    if (this.lunge > 0) {
      // A claw swipe's lunge: a quick step forward.
      const step = (clawMoves.swipe.lunge / clawMoves.swipe.time) * Math.min(dt, this.lunge);
      this.lunge -= dt;
      x -= s * step;
      z -= c * step;
    }
    const { radius, tall } = this.girth;
    if (this.heroId === 'hangreen') this.smashThrough(x, z, dt);
    // Push out of buildings, trees, vehicles and NPCs, sliding along them. A vehicle that
    // runs into you knocks you flying.
    for (let pass = 0; pass < 3; pass++) {
      const hit = this.world.solid(x, z, radius, w.y + 0.3, w.y + tall);
      if (hit) {
        x += hit.nx * hit.depth;
        z += hit.nz * hit.depth;
      }
      for (const k of this.movingCircles(x, z)) {
        if (k.y1 < w.y + 0.2 || k.y0 > w.y + tall) continue;
        const dx = x - k.x,
          dz = z - k.z;
        const d = Math.hypot(dx, dz),
          overlap = k.radius + radius - d;
        if (overlap <= 0 || d < 1e-6) continue;
        const toward = (k.velocity.x * dx + k.velocity.z * dz) / d;
        const speed = Math.hypot(k.velocity.x, k.velocity.z);
        if (speed > 3 && toward > 1.5 && this.heroId === 'hangreen') {
          // Like hitting a wall: it stops dead against him, crumpled, and he stands his ground.
          if (k.entry) {
            const b = k.entry.physics.body;
            b.velocity = b.velocity.scale(-0.15);
            b.angular = b.angular.scale(0.3);
            this.damageVehicle(k.entry, speed * 3);
          } else {
            k.bump?.();
            this.npcs?.targets?.(k.x, k.z, 2).find((t) => t.kind === 'car')?.hit(speed * 3, { x: 0, z: 0 }, new V3(k.x, w.y + 0.8, k.z), true);
          }
          this.thump(speed);
        } else if (speed > 3 && toward > 1.5 && this.wouldHurt(0.45 * speed * speed)) {
          w.x = x;
          w.z = z;
          this.tumble(new V3(k.velocity.x * 1.1 + (dx / d) * 2, 3 + speed * 0.15, k.velocity.z * 1.1 + (dz / d) * 2), 'flop', {
            velocity: k.velocity,
            away: new V3(dx / d, 0, dz / d),
          });
          this.hurt(0.45 * speed * speed);
          return;
        }
        x += (dx / d) * overlap;
        z += (dz / d) * overlap;
      }
    }
    // Sliding into something: you keep only what carries along it, and hitting it fast on skis or skates knocks you over.
    if (w.slide) {
      const want = Math.hypot(w.slide.vx, w.slide.vz);
      const vx = (x - w.x) / dt,
        vz = (z - w.z) / dt;
      if (want > winterGearRules.crash && want - Math.hypot(vx, vz) > winterGearRules.crash * 0.6) {
        const v = w.slide;
        w.slide = null;
        this.tumble(new V3(v.vx * 0.3, 2, v.vz * 0.3), 'flop');
        this.hurt(2 * (want - winterGearRules.crash));
        return;
      }
      w.slide = { vx, vz };
    }
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const ground = this.onFoot.ground(x, z, w.y + 0.7).y;
    // Too tall a step up (a wall or deck edge): stay put.
    if (ground > w.y + 0.9 && w.vy <= 0) {
      x = w.x;
      z = w.z;
    }
    const mx = (x - w.x) / dt,
      mz = (z - w.z) / dt;
    const fromX = w.x,
      fromZ = w.z;
    w.speed = Math.hypot(mx, mz);
    w.forward = -mx * s - mz * c;
    w.side = mx * c - mz * s;
    w.x = x;
    w.z = z;
    const floor = this.onFoot.ground(x, z, w.y + 0.7).y;
    const surface = this.surfaceAt(x, z);
    const swimLine = surface - 1.25;
    // Swimming starts in 1.25 m of water and stops only under 1 m, so a swell at that depth
    // doesn't switch it on and off.
    const deep = floor < (w.swimming ? swimLine + 0.25 : swimLine);
    // At the water, not merely over it: off a dock, a deck or a cliff you fall to it first.
    if (deep && (w.swimming || w.y <= swimLine + 0.4)) {
      // Swimming: ride the waves at the surface, dive with C, rise with Space, or float up.
      // A fresh press of Space at the surface climbs out onto a dock, a boat or a bank beside you.
      if (this.spacePressed && w.swimming && w.y >= swimLine - 0.3 && this.climbOut(surface)) return;
      const wasSwimming = w.swimming,
        down = -w.vy;
      w.swimming = true;
      w.vy = 0;
      // The water ends Mr. Hangreen's dive: his next hop isn't a pound.
      this.diving = false;
      const dive = keys.has('KeyC'),
        rise = keys.has('Space');
      if (dive) w.y -= breathRules.dive * dt;
      else if (rise) w.y = Math.min(swimLine, w.y + breathRules.dive * dt);
      else if (w.y < swimLine - 0.3) w.y = Math.min(swimLine, w.y + breathRules.rise * dt);
      else w.y = swimLine;
      w.y = Math.max(floor, w.y);
      w.underwater = w.y + 1.6 < surface - 0.05;
      w.airborne = false;
      if (!wasSwimming) {
        this.water?.ripple?.(x, z, 1);
        // Dropping in from a height throws up spray, more the faster you come down.
        if (down > 4) {
          this.splashes.push({ x, y: surface, z, speed: down / 3, width: 0.8 });
          if (this.splashes.length > 32) this.splashes.shift();
        }
      } else if (w.speed > 0.3 && Math.floor(this.time / 0.4) !== Math.floor((this.time - dt) / 0.4)) this.water?.ripple?.(x, z, 0.5);
      return;
    }
    w.underwater = false;
    const support = floor;
    w.swimming = false;
    const grounded = w.vy === 0 && w.y <= support + 0.05;
    if (this.heroId === 'hangreen' && grounded) {
      // A tap jumps; held, he crouches, and letting go leaps him the way he faces.
      if (keys.has('Space') && !this.climbed) w.crouch = (w.crouch ?? 0) + dt;
      else if (w.crouch) {
        const held = w.crouch;
        w.crouch = 0;
        if (held < hangreenRules.leap.hold) w.vy = this.body.jump;
        else {
          const k = Math.min(1, (held - hangreenRules.leap.hold) / (hangreenRules.leap.full - hangreenRules.leap.hold));
          const [up0, up1] = hangreenRules.leap.up,
            [ahead0, ahead1] = hangreenRules.leap.ahead;
          const ahead = ahead0 + (ahead1 - ahead0) * k;
          w.vy = up0 + (up1 - up0) * k;
          w.fling = { vx: -s * ahead, vz: -c * ahead };
          w.y += w.vy * dt;
          w.airborne = true;
          return;
        }
      }
    } else if (keys.has('Space') && !this.climbed && w.vy === 0 && w.y <= support + 0.05) {
      w.vy = this.body.jump;
      // On skis or skates you jump from the slope you're on: down it, you're already dropping with it.
      if (w.slide) w.vy += this.slopeVy(fromX, fromZ, w.y, w.slide);
    }
    if (w.vy !== 0 || w.y > support + 0.45) {
      // Off a lip on skis or skates, you leave going the way the slope went.
      if (w.vy === 0 && w.slide) w.vy = this.slopeVy(fromX, fromZ, w.y, w.slide);
      w.vy -= gravity * dt;
      w.y += w.vy * dt;
      if (w.y <= support) {
        let safe = this.body.landing;
        let down = -w.vy;
        if (w.slide) {
          // On skis or skates only what you hit the slope with counts, and the snow and your knees
          // take some of it; the rest carries on down the slope.
          const n = this.world.ground(x, z, support + 0.5).normal;
          const into = w.slide.vx * n.x + w.vy * n.y + w.slide.vz * n.z;
          down = Math.max(0, -into);
          safe += winterGearRules.softer;
          w.slide = { vx: w.slide.vx - into * n.x, vz: w.slide.vz - into * n.z };
        }
        // A dive into a pound doesn't hurt him.
        if (down > safe && !this.diving) this.hurt(6 * (down - safe));
        w.y = support;
        w.vy = 0;
        this.landed(down);
      }
    } else w.y = support;
    w.airborne = w.y > support + 0.05;
  }

  private stepTumble(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker;
    const t = w.tumble!;
    t.time += dt;
    // Over in 4 s at most, or sooner on a move key once it has slowed (specs/08-player-and-carjacking.md#getting-out-at-speed).
    const over =
      t.time >= tumbleRules.maxTime ||
      (t.time >= tumbleRules.earlyAfter && Math.hypot(t.velocity.x, t.velocity.z) < tumbleRules.earlySpeed && getUpKeys.some((k) => keys.has(k)));
    // A flop is always a ragdoll (see \`tumble\`), so what's left is a tuck: a ball that rolls.
    if (t.doll) return this.stepDoll(dt, t, t.doll, over);
    const radius = 0.42;
    let v = t.velocity.add(new V3(0, -gravity * dt, 0));
    let c = t.center.addScaled(v, dt);
    // Walls and trees push the body back out: from what it rolls on up (on a roof, its
    // building's walls are below that, and don't count).
    const under = this.onFoot.ground(c.x, c.z, c.y + 0.5).y;
    const hit = this.world.solid(c.x, c.z, radius, Math.max(c.y - radius, under + 0.05), c.y + radius);
    if (hit) {
      const n = new V3(hit.nx, 0, hit.nz);
      c = c.addScaled(n, hit.depth);
      const vn = v.dot(n);
      if (vn < 0) {
        if (-vn > 6) this.hurt(6 * (-vn - 6));
        v = v.addScaled(n, -vn * 1.3);
      }
    }
    const ground = this.onFoot.ground(c.x, c.z, c.y + 0.5).y;
    const surface = this.surfaceAt(c.x, c.z);
    if (ground < surface - 1.25 && c.y < surface) {
      // Splash: tumbling ends in the water.
      this.water?.ripple?.(c.x, c.z, 1);
      Object.assign(w, { x: c.x, z: c.z, y: surface - 1.25, vy: 0, tumble: null, getUp: 1, lying: null, swimming: true });
      return;
    }
    let onGround = false;
    if (c.y - radius <= ground) {
      onGround = true;
      const down = -v.y;
      c = new V3(c.x, ground + radius, c.z);
      if (down > 9) this.hurt(6 * (down - 9));
      v = new V3(v.x, down > 1.5 ? down * 0.25 : 0, v.z);
    }
    // Ground friction: a tuck rolls on, slowing. Skimming just over a slope counts as rolling on
    // it, or the ball would hop on down a hill to the bottom.
    if (c.y - radius <= ground + tumbleRules.contact) {
      const h = Math.hypot(v.x, v.z);
      if (h > 0) {
        const slowed = Math.max(0, h - 0.45 * gravity * dt);
        v = new V3((v.x * slowed) / h, v.y, (v.z * slowed) / h);
      }
      t.spin = new V3(0, 1, 0).cross(new V3(v.x, 0, v.z)).scale(1 / radius);
    }
    t.orientation = t.orientation.integrate(t.spin, dt);
    t.center = c;
    t.velocity = v;
    w.x = c.x;
    w.z = c.z;
    w.y = c.y - radius;
    w.speed = Math.hypot(v.x, v.z);
    w.forward = w.side = 0;
    t.rest = onGround && v.length() < 0.6 ? t.rest + dt : 0;
    if ((t.rest > 0.9 || over) && this.knockedOut <= 0) {
      Object.assign(w, { tumble: null, getUp: 0, lying: t.orientation, y: ground, vy: 0, yaw: t.heading });
    }
  }

  /** A ragdoll: the jointed body tumbles, slides and settles; hard knocks to its core hurt. */
  private stepDoll(dt: number, t: Tumble, doll: Ragdoll, over: boolean) {
    const w = this.walker;
    const c0 = doll.center;
    const movers: DollMover[] = this.movingCircles(c0.x, c0.z)
      .filter((k) => Math.hypot(k.velocity.x, k.velocity.z) > 0.5)
      .map((k) => ({ circles: [k], velocity: k.velocity }));
    const hit = doll.step(dt, this.onFoot, movers);
    if (hit.wall > 6) this.hurt(6 * (hit.wall - 6));
    if (hit.ground > 9) this.hurt(6 * (hit.ground - 9));
    const c = doll.center;
    const ground = this.onFoot.ground(c.x, c.z, c.y + 0.5).y;
    const surface = this.surfaceAt(c.x, c.z);
    if (ground < surface - 1.25 && c.y < surface) {
      // Splash: tumbling ends in the water.
      this.water?.ripple?.(c.x, c.z, 1);
      Object.assign(w, { x: c.x, z: c.z, y: surface - 1.25, vy: 0, tumble: null, getUp: 1, lying: null, lyingDoll: null, swimming: true });
      return;
    }
    t.center = c;
    t.velocity = doll.velocity();
    t.orientation = doll.orientation();
    w.x = c.x;
    w.z = c.z;
    w.y = Math.max(ground, c.y - 0.9);
    w.speed = Math.hypot(t.velocity.x, t.velocity.z);
    w.forward = w.side = 0;
    // Its time is up, or you get up: the body stops where it lies.
    if (over && !doll.settled) doll.settle();
    t.rest = doll.settled ? t.rest + dt : 0;
    if (doll.settled && this.knockedOut <= 0)
      Object.assign(w, { tumble: null, getUp: 0, lying: t.orientation, lyingDoll: doll, y: ground, vy: 0, yaw: t.heading });
  }

  /** True if another vehicle stands where `e` would go at (x, z), with `room` × their reaches between them. */
  private occupied(e: VehicleEntry, x: number, z: number, room = 0.8) {
    const reach = (spec: VehicleSpec) => (spec.kind === 'plane' ? spec.wingspan : Math.max(spec.length, spec.width)) / 2;
    return this.vehicles.some((o) => {
      if (o === e) return false;
      const a = o.physics.body.position;
      return Math.hypot(a.x - x, a.z - z) < (reach(e.spec) + reach(o.spec)) * room;
    });
  }

  /**
   * Where R puts a vehicle back: its parking spot, or if another vehicle is parked there,
   * the nearest clear place within 16 m of it: dry, level with the spot, out of buildings and
   * clear of other vehicles. Null if there's nowhere.
   */
  private resetSpot(e: VehicleEntry, s: { x: number; z: number; yaw: number; y?: number } = e.spot): { x: number; z: number } | null {
    // A shift of a few metres could leave the trailer across the taxiway.
    // Wait for the entire bay, including the space swept by the rear doors.
    if (e.model === 'transporter') {
      const probe = new Car(specs.transporter);
      probe.place(this.world, s.x, s.z, s.yaw);
      if (this.vehicles.some(o => o !== e && Vehicle.touches(probe, o.physics))) return null;
      if (this.others?.obstacles(s.x, s.z, 21).some(o => Vehicle.touches(probe, o))) return null;
      const people = this.others?.onFoot?.() ?? [];
      if (this.mode === 'foot') people.push(this.walker);
      if (probe.footprint().some(c => people.some(p => p.y < c.y1 && p.y + 1.8 > c.y0 &&
        Math.hypot(p.x - c.x, p.z - c.z) < c.radius + 0.4))) return null;
      return s;
    }
    if (!this.occupied(e, s.x, s.z)) return s;
    const from = s.y === undefined ? 1e4 : s.y + 1.5;
    const base = this.world.ground(s.x, s.z, from).y;
    const radius = e.spec.kind === 'plane' ? e.spec.wingspan / 2 : Math.max(e.spec.length, e.spec.width) / 2;
    for (let r = 2; r <= 16; r += 1)
      for (let k = 0; k < 24; k++) {
        const a = s.yaw + (k / 24) * Math.PI * 2;
        const x = s.x + Math.cos(a) * r,
          z = s.z + Math.sin(a) * r;
        // Any heading clears the neighbors: their full reaches apart.
        if (this.occupied(e, x, z, 1)) continue;
        const y = this.world.ground(x, z, from).y;
        if (Math.abs(y - base) > 1 || y < this.surfaceAt(x, z) - 0.3) continue;
        if (this.world.solid(x, z, radius * 0.8, y + 0.3, y + 1.6)) continue;
        return { x, z };
      }
    return null;
  }

  /** The nearest place within 4 m of a tipped-over vehicle where you can stand. */
  private crawlOut(e: VehicleEntry) {
    const b = e.physics.body;
    for (let r = 1; r <= 4; r += 0.5)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = b.position.x + Math.cos(a) * r,
          z = b.position.z + Math.sin(a) * r;
        const y = this.world.ground(x, z, b.position.y + 1).y;
        if (this.standable(x, z, y, e.id)) return { side: -1, x, z, y };
      }
    return undefined;
  }
}

/** Distance along a line to an upright cylinder's side or top, or null if it misses. */
function rayCylinder(o: V3, d: V3, c: { x: number; z: number; y0: number; y1: number; radius: number }) {
  const ox = o.x - c.x,
    oz = o.z - c.z;
  let best: number | null = null;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z);
    const k = ox * ox + oz * oz - c.radius * c.radius;
    const disc = b * b - 4 * a * k;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * t;
      if (t >= 0 && y >= c.y0 && y <= c.y1) best = t;
    }
  }
  // The top, for shots from above.
  if (Math.abs(d.y) > 1e-9) {
    const t = (c.y1 - o.y) / d.y;
    if (t >= 0 && (best === null || t < best)) {
      const x = ox + d.x * t,
        z = oz + d.z * t;
      if (x * x + z * z <= c.radius * c.radius) best = t;
    }
  }
  return best;
}

/** Blends two orientations (normalized lerp, the short way round). */
function nlerp(a: Quat, b: Quat, t: number) {
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  return new Quat(a.x + (b.x * sign - a.x) * t, a.y + (b.y * sign - a.y) * t, a.z + (b.z * sign - a.z) * t, a.w + (b.w * sign - a.w) * t).normalize();
}
