// NPC cars and pedestrians on the road graph. Cars follow lanes, slow for bends and
// junctions, keep their distance, stop for the player and for people in the road, and
// untangle gridlocks. People stroll sidewalks and trails and hop out of the way of
// vehicles. Both populations circulate around the player so the town stays busy.
import { visibleDino } from './dino-encounters';
import { parkedStyles } from './parked';
import { crushable } from './crush';
import { V3 } from '../physics/math';
import type { KinematicBox } from '../physics/vehicle';
import { bodyCircles } from '../physics/car';
import { snowGrip, type PhysicsWorld } from '../physics/world';
import { Kind, type Edge, type Point } from '../world/map';
import type { RaceCourse } from './race-course';

type ClosedRoad = Pick<RaceCourse, 'run' | 'roads' | 'nodes' | 'onRoad'>;
import type { Boom, Carriable, Npcs, Target } from './simulation';
import { blastRules, burns, fate, toughnessOf } from './explosions';
import { farFromAll, townShare, type Town, type TownPlayer, type TownVehicle } from './town';
import { entryFacing, specs, type CarStyle } from './vehicles';
import type { AirTraffic } from './air-traffic';
import { stopSetback, type TrafficControl } from './traffic-control';
import { laneCenter, lanesFor } from '../world/lanes';
import { curbAt, insideDeck, sidewalkOffset } from '../world/bridges';
import { Ragdoll, type DollMover } from './ragdoll';
import { webRules } from './web';
import { gaitRate } from './animal-motion';
import { cycleRate } from './animation';
import { animalHip, dogKinds } from '../world/models/animals';
import { hash01 } from '../net/objects';
import type { RigidBody } from '../physics/rigid-body';

export interface RoadNetwork {
  nodes: Point[];
  edges: Edge[];
}

interface Step {
  edge: Edge;
  forward: boolean;
}

/** How a driver reacts to the player in the road: stop, swerve around, or floor it. */
export type Temper = 'cautious' | 'bold' | 'reckless';

interface Blocker {
  x: number;
  z: number;
  radius: number;
  kind: 'walker' | 'vehicle' | 'person' | 'animal';
  /** One of your vehicles standing empty, or a wreck: drivers go around it rather than wait. */
  parked?: boolean;
  /** One of your vehicles standing still with you in it: drivers go round it after a long wait. */
  stopped?: boolean;
  /** The wrecked NPC car this is part of. */
  wreck?: NpcCar;
  /** A player on foot who is down (tumbling or knocked out). */
  down?: boolean;
}

export interface NpcCar {
  id: number;
  edge: Edge;
  forward: boolean;
  /** Distance travelled along the edge in the direction of travel. */
  s: number;
  /** Sideways offset of the line it's driving, right of the centerline; eases toward `laneIndex`'s. */
  lane: number;
  /** Which lane it's in or moving to, numbered from 0 on the left in its direction. */
  laneIndex: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  style: CarStyle;
  paint: number;
  length: number;
  width: number;
  height: number;
  stunned: number;
  /** Bumped from behind: rolling on as it brakes rather than stopped dead. */
  rolling?: boolean;
  /** Seconds left webbed over by Webshot, stopped dead (specs/37-superheroes.md). */
  webbed: number;
  waiting: number;
  ghost: number;
  blockedBy: NpcCar | null;
  next: Step | null;
  turning: boolean;
  /** A turn under way along a curve from p0 to p2 (cubic with `c2`, a U-turn), and the lane and distance it ends at. */
  turn: { p0: Point; c: Point; c2?: Point; p2: Point; length: number; progress: number; lane: number; index: number; start: number; table: number[] } | null;
  /** Its rear axle's middle, trailing half its wheelbase behind: its heading points from there (specs/06-living-town.md#traffic). */
  trail: Point | null;
  travelled: number;
  temper: Temper;
  /** Sideways offset from the lane line while swerving, positive to the right. */
  avoid: number;
  /** Seconds a reckless driver behaves after hitting the player. */
  calm: number;
  /** Seconds stopped at the current stop sign. */
  stopWait: number;
  /** The approach this car has finished stopping at (or decided to go through). */
  cleared: Edge | null;
  /** Go or stop, decided when the light turned yellow, for this edge. */
  yellow: { edge: Edge; go: boolean } | null;
  /** Seconds the player has been in this driver's way. */
  annoyed: number;
  /** Damage points left before the car stalls for good (its toughness when new). */
  health: number;
  /** Shot until it stalled: it stays put, smoking, with nobody inside. */
  disabled: boolean;
  /** On fire: seconds until it explodes (0 when it isn't burning). */
  fire: number;
  /** Blown up: a charred shell. */
  burnt: boolean;
  /** A police cruiser's lights and siren. */
  siren: boolean;
  /** Simulation time of this driver's last honk. */
  lastHonk: number;
  /** Seconds waiting to turn left across oncoming traffic. */
  yieldWait: number;
  /** Seconds giving way to cross traffic at a junction without signs. */
  crossWait: number;
  /** Seconds stopped behind one of your empty vehicles. */
  parkedWait: number;
  /** At the end of a one-way street with no way on: it goes back to traffic somewhere else. */
  stranded: boolean;
  /** Seconds more pulled over to the right for a siren (specs/06-living-town.md#pulling-over). */
  pullOver: number;
  /** Seconds since stamping on the brakes for something close ahead (0 when not). */
  emergency: number;
  /** Seconds more creeping past a crash nearby. */
  shaken: number;
  /** A bus: seconds more waiting at its stop, and the stop it last served (specs/06-living-town.md#buses). */
  dwell: number;
  served: BusStop | null;
  /** Driven over by a tank: flattened and wrecked (specs/39-military-vehicles.md#crushing-things). */
  crushed: boolean;
  /** Pulling in to park at an empty spot ahead on this street, and the street it last looked for one on (specs/06-living-town.md#parking-and-pulling-out). */
  parkAt: Vacancy | null;
  lookedFor: Edge | null;
  /** A police blockade's cruiser, parked across the lane with its lights flashing: the blockade's number (specs/52-autumn.md#r4--halloween-night). */
  blockade?: number;
}

/**
 * Halloween night in the streets (specs/52-autumn.md#r4--halloween-night), once installed by
 * `src/gameplay/halloween-streets.ts`: the trick-or-treat neighborhoods' streets closed to cars,
 * the blockades and their officers, and the crowd of trick-or-treaters walking in groups.
 */
export interface TrafficEvening {
  /** Whether cars keep off this edge now. */
  closed(edge: Edge): boolean;
  /** Runs the crowd, the blockades and their officers for this step, before anyone walks. */
  step(dt: number, town: Town): void;
  /** Moves a crowd member who follows their group: true if it did, and the usual walk is skipped. */
  walk(p: Person, dt: number): boolean;
  /** Where a crowd member heads for next, or undefined for the usual places. */
  destination(p: Person): Point | null | undefined;
  /** How many times the usual pedestrians the roads round a point call for now. */
  people(at: Point): number;
  /** Someone just placed in town, new or come round again: dressed for where they are. */
  dress(p: Person): void;
}

/** A trick-or-treater's part in their group, or an officer standing at a blockade. */
export interface CrowdTag {
  role: 'leader' | 'kid' | 'parent' | 'post';
  /** Their group's number, or the blockade's. */
  group: number;
}

/** An empty parking spot by a street: its id, and where along the street (going `forward`) it is. */
export interface Vacancy {
  id: number;
  edge: Edge;
  forward: boolean;
  s: number;
  x: number;
  z: number;
}

/** Parking and pulling out (specs/06-living-town.md#parking-and-pulling-out). */
export const parkingRules = {
  /** Chance a car looks to park on a street with an empty spot ahead. */
  chance: 0.25,
  /** The spot must be at least this far ahead when it decides, m. */
  ahead: 30,
  /** How far over to the curb it pulls into a spot, m (just short of where a parked car sits). */
  over: 2,
};

/** Where a bus stops: at `s` along an edge, the way it's going, by the curb at (x, z); `school` for the school bus. */
export interface BusStop {
  edge: Edge;
  forward: boolean;
  s: number;
  x: number;
  z: number;
  school: boolean;
}

/** Townspeople going places (specs/06-living-town.md#people). */
export const pedestrianRules = {
  /** How fast someone drawn off their path after a turn eases back onto it, m/s. */
  ease: 2.5,
  /** Within this of where they're headed, m, they've got there; they pick places within `range` m. */
  arrive: 30,
  range: 500,
  /** Seconds they look around there before heading on. */
  linger: 4,
  /** Chance at a corner they take the way toward where they're headed (else any way), and that they cross the street. */
  aim: 0.85,
  cross: 0.2,
  /** Waiting to cross: a car within this, m, going faster than `moving` m/s. */
  clear: 18,
  moving: 1,
  /** Seconds they'll wait at a busy curb before staying on their side instead. */
  patience: 12,
  /** How fast they step across the street, m/s sideways. */
  crossSpeed: 1.6,
};

/** Buses (specs/06-living-town.md#buses). */
export const busRules = {
  /** City bus stops on the big roads, every `every` m, starting `first` m in. */
  every: 400,
  first: 150,
  /** No two stops the same way closer than this, m, and none on an edge shorter than `shortest`. */
  spacing: 300,
  shortest: 60,
  /** A school's stop is on the nearest road within this, m. */
  school: 60,
  /** Seconds at a stop: a city bus, and the school bus with its red lights flashing. */
  dwell: 6,
  schoolDwell: 10,
  /** How far over to the curb it pulls, m. */
  over: 1.2,
};

/** A siren on the road: where it is, which way it's headed, and how fast. */
interface Siren {
  x: number;
  z: number;
  fx: number;
  fz: number;
}

/** Emergency stops and crashes (specs/06-living-town.md#emergency-stops-and-crashes). */
export const reactionRules = {
  /** Braking, m/s²: as usual, and stamping on it when stopping in time needs more than `emergency`. */
  brake: 8,
  hard: 11,
  emergency: 6,
  calm: 2,
  /** A crash within `reach` m: creep past at `crawl` m/s for `shaken` s. */
  reach: 40,
  crawl: 2.5,
  shaken: 4,
};

/**
 * Waiting behind you sitting stopped in your vehicle (specs/06-living-town.md#your-cars): after
 * `wait` s any driver goes round on the left, as round an empty one, unless you're within
 * `junction` m of the end of the street (waiting your turn there) or a car stands within `queue`
 * m ahead of you (you're in a queue). Bold drivers go round at once, as before.
 */
export const yourCarRules = { wait: 10, junction: 25, queue: 20 };

export const pullOverRules = {
  /** A siren behind, going the same way, within this, m. */
  behind: 70,
  /** A siren ahead coming the other way, within this, m. */
  ahead: 45,
  /** Only a siren within this of the car's own line counts, m: not one on a parallel street. */
  lateral: 12,
  /** Approaching a junction within this, m, a driver stops for a siren on its way into it along a cross street… */
  junction: 45,
  /** …within this of it, m. */
  cross: 80,
  /** Seconds a driver stays pulled over after the last time they heard it close. */
  hold: 1.5,
  /** How far over to the right they pull, m. */
  over: 1.6,
};

/** A horn sounding somewhere in town. */
export interface Honk {
  car: number;
  x: number;
  z: number;
  /** Seconds the horn is held. */
  duration: number;
}

export interface Person {
  /** Fled on sight, still carrying lunch until the first roar. */
  startledByDino?: boolean;
  id: number;
  edge: Edge;
  forward: boolean;
  s: number;
  /** Lateral offset from the edge centerline, positive to the right of travel. */
  side: number;
  baseSide: number;
  pace: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Walk-cycle phase in radians. */
  phase: number;
  /** Their walk cycle (0–1), kept here for every device to step their legs by (docs/object-model-design.md). */
  gait?: number;
  child: boolean;
  /** Index into the renderer's people looks. */
  look: number;
  push: { x: number; z: number };
  /** Drawn this far from their path, easing to it after a turn onto a new one, m. */
  ease?: { x: number; z: number };
  hop: number;
  hopX: number;
  hopZ: number;
  lift: number;
  calm: number;
  waiting: number;
  dog: Dog | null;
  /** The bicycle a cyclist rides, or null on foot. */
  cycle: 'roadBike' | 'bmx' | 'mountainBike' | null;
  /** A police officer in uniform, walking the beat. */
  officer: boolean;
  /** Seconds left lying knocked over. */
  down: number;
  /** Seconds left running away from `threat`. */
  panic: number;
  /** Seconds left held up at gunpoint: standing still, hands up, facing `threat`. */
  held: number;
  /** Seconds left tied up in Webshot's web, standing still (specs/37-superheroes.md). */
  webbed: number;
  /** Held over Mr. Hangreen's head (specs/37-superheroes.md). */
  carried?: boolean;
  /** A visit to a park bench: walking over, sitting, or walking back to the path. */
  bench: { index: number; seat: number; phase: 'go' | 'sit' | 'back'; time: number } | null;
  /** Seconds before they look for a bench again. */
  rest: number;
  /** Seconds before they cry out again at a near miss. */
  hush: number;
  threat: Point;
  /** Knocked over: the rag doll they lie as until they get up (see specs/34-ragdolls.md). */
  doll: Ragdoll | null;
  /** Where they're headed (a shop, a café, a park, a school), or null to wander (specs/06-living-town.md#people). */
  dest: Point | null;
  /** About to cross the street at a corner: waiting at the curb for cars to pass, and for how long, s. */
  crossing: boolean;
  curb: number;
  /** Seconds more looking around where they got to, before heading on. */
  linger: number;
  /** Seconds this person takes to react to a vehicle coming at them. */
  react: number;
  /** Seconds they've seen or heard a vehicle coming. */
  alarm: number;
  /** A cyclist knocked off: where the bike lies on its side. */
  fallen: { x: number; y: number; z: number; yaw: number } | null;
  /** Halloween night: one of a group of trick-or-treaters, or an officer at a blockade (where the town is run; not on the wire). */
  crowd?: CrowdTag;
}

/** Cars and people: noticing, reacting, and getting knocked over. See specs/34-ragdolls.md. */
export const hitRules = {
  /** A vehicle closing faster than this knocks a person over; slower, it shoves them aside. */
  speed: 3,
  /** A vehicle is seen within this angle of where a person faces, in degrees… */
  sight: 100,
  /** …and otherwise heard within this distance, m. */
  hear: 10,
  /** Reaction times, s. */
  react: [0.25, 0.7] as [number, number],
  /** Seconds a person stays down after a hit (2 s after the bat)… */
  lie: 3,
  /** …and at least this long once the doll has come to rest. */
  rested: 0.5,
  /** Most rag dolls moving at once; knocking over another settles the oldest. */
  dolls: 8,
  /** Dolls this far from the player settle at once, m. */
  far: 150,
  /** A person's mass, kg (half for a child), for the jolt to the vehicle that hits them. */
  mass: 70,
};

/** A moving vehicle that can hit people: yours (`body`) or an NPC car (`car`). */
interface Hitter extends DollMover {
  /** The player driving it, if any. */
  driver: TownPlayer | null;
  body?: RigidBody;
  car?: NpcCar;
}

/** A townsperson's cry or their dog's, for sound: hit, startled by a vehicle, or a yelp. */
export interface Cry {
  who: 'person' | 'dog';
  what: 'hurt' | 'startled' | 'yelp';
  /** Which recording and pitch (0–1), the same on every device: from the server's event. */
  choice?: number;
  x: number;
  z: number;
  /** The person (or the dog's owner). */
  id: number;
  child: boolean;
  look: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const carKinds = new Set([Kind.Motorway, Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential, Kind.Link]);
const walkKinds = new Set([Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential, Kind.Service, Kind.Track, Kind.Path, Kind.Footway]);
/** Trick-or-treaters keep to the streets, with their sidewalks and front doors (specs/52-autumn.md#r4--halloween-night). */
const streetKinds = new Set([Kind.Primary, Kind.Secondary, Kind.Tertiary, Kind.Residential]);
const limits: Partial<Record<Kind, number>> = {
  [Kind.Motorway]: 29,
  [Kind.Primary]: 18,
  [Kind.Secondary]: 15,
  [Kind.Tertiary]: 13,
  [Kind.Residential]: 10,
  [Kind.Link]: 14,
};
/**
 * Traffic in winter (specs/48-seasons.md#traffic-and-townspeople): on snow, slush or ice, cars
 * drive at this share of the limit and leave this many times the gap, checking the road under
 * them every `every` s.
 */
export const winterTraffic = { speed: 0.7, gap: 1.6, every: 0.5 };

/**
 * A dry tire's grip as the hardest a traffic car can stop (m/s², its stamped braking), and how
 * much of it a driver plans to use slowing for a junction or a stop; turns' radii (m).
 */
export const gripBrakingRules = { full: 11, plan: 0.6, sharp: 8, gentle: 14, bend: 0.36, long: 5.5 };
/**
 * How a traffic car can slow and turn on a road with this grip (a share of dry, `snowGrip`):
 * its planned slowing for junctions and stops (m/s², 3 on a dry road), its braking and its
 * stamped braking, neither more than the grip allows, and its speed through a turn of `angle`
 * radians (5 m/s round a sharp corner, 7 round a gentle one, on a dry road), held to what the
 * grip allows on the turn's radius (specs/48-seasons.md#traffic-and-townspeople).
 */
export function trafficBraking(grip: number) {
  const g = gripBrakingRules;
  const most = grip * g.full;
  return {
    plan: Math.min(3, most * g.plan),
    brake: Math.min(reactionRules.brake, most),
    hard: Math.min(reactionRules.hard, most),
    /** Through a junction turn of `angle` radians; a vehicle longer than `long` m (a bus) slower, down to 60%, as it swings round. */
    turn: (angle: number, length = 0) => {
      const sharp = angle > 1.2;
      return Math.min(sharp ? 5 : 7, Math.sqrt(most * (sharp ? g.sharp : g.gentle))) * Math.max(0.6, Math.min(1, g.long / Math.max(length, 1)));
    },
    /** Round a bend between junctions of this radius (m), using a third of the grip sideways. */
    bend: (radius: number) => Math.sqrt(most * g.bend * radius),
  };
}
const dryBraking = trafficBraking(1);

/** The speed limit for a class of road, where the map posts none. */
export const speedLimit = (kind: Kind) => limits[kind] ?? 8;
/** The speed limit on an edge: its posted limit, or its class's. */
export const edgeLimit = (edge: Pick<Edge, 'kind' | 'limit'>) => edge.limit ?? speedLimit(edge.kind);

/** Lateral offset of lane `lane` (0 on the left) from the centerline, positive to the right of travel. */
export const laneOffset = (edge: Pick<Edge, 'lanes' | 'width'>, forward: boolean, lane: number) => laneCenter(edge, forward, lane);
/** Lanes for travel along an edge (`forward`) or against it; at least one. */
export const laneCount = (edge: Pick<Edge, 'lanes'>, forward: boolean) => Math.max(1, lanesFor(edge, forward));

/** Which way a car turns going from one edge onto the next: -1 left, 1 right, 0 about straight on. */
export type TurnSide = -1 | 0 | 1;

/** Giving way, in seconds. */
const yieldRules = {
  /** A left turn waits for oncoming cars due at the junction within this… */
  oncoming: 4.5,
  /** …for at most this long. */
  giveUp: 10,
  /** After a stop sign or on a right on red, cross traffic due this soon is waited for… */
  cross: 4,
  /** …and a stop sign for at most this long after its stop. */
  stopGiveUp: 6,
  /** The full stop before a right turn on red. */
  redRight: 2,
  /** The longest wait for cross traffic at a junction without signs. */
  crossGiveUp: 4,
};

const npcStyles: CarStyle[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'pickup', 'sedan', 'sport', 'suv', 'wagon', 'rs6'];
const npcMotorcycles: CarStyle[] = ['scooter', 'dirtBike', 'sportBike', 'cruiser'];
export const npcPaints = [0xd8d8d4, 0x2b2f36, 0x9aa3ab, 0xb33a35, 0x2f5f9e, 0xe6e0cf, 0x3f6b4c, 0xc9a24a, 0x6e4a7e, 0x5e86a8];

function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const bezier = (a: Point, c: Point, b: Point, t: number) => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
  z: (1 - t) ** 2 * a.z + 2 * (1 - t) * t * c.z + t * t * b.z,
});
/** A point along a turn's curve: quadratic, or cubic for a U-turn. */
const along = (turn: { p0: Point; c: Point; c2?: Point; p2: Point }, t: number) => {
  const { p0: a, c, c2, p2: b } = turn;
  if (!c2) return bezier(a, c, b, t);
  const u = 1 - t;
  return {
    x: u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * c2.x + t ** 3 * b.x,
    z: u ** 3 * a.z + 3 * u * u * t * c.z + 3 * u * t * t * c2.z + t ** 3 * b.z,
  };
};
/** How far along a curve each of sixteen even steps of its parameter is: its length is the last. */
const curveTable = (turn: { p0: Point; c: Point; c2?: Point; p2: Point }) => {
  const table = [0];
  let prev = turn.p0;
  for (let k = 1; k <= 16; k++) {
    const q = along(turn, k / 16);
    table.push(table[k - 1] + Math.hypot(q.x - prev.x, q.z - prev.z));
    prev = q;
  }
  return table;
};
/** The curve's parameter `progress` m along it, so a car goes round at the speed it's doing. */
const curveAt = (table: readonly number[], progress: number) => {
  const d = Math.max(0, Math.min(table[16], progress));
  let k = 1;
  while (k < 16 && table[k] < d) k++;
  const span = table[k] - table[k - 1];
  return (k - 1 + (span > 1e-9 ? (d - table[k - 1]) / span : 0)) / 16;
};

/**
 * Bends between junctions are rounded from up to `reach` m before them to as far after, at most
 * half of either straight, and from `sharp` m at a right angle or sharper, so the inside lane
 * stays on the road. Drivers look `ahead` m along the road for them.
 */
export const bendRules = { reach: 10, sharp: 5, ahead: 60 };
/**
 * How far before and after each of an edge's points its lanes round the bend there (m), and the
 * radius of the curve through it along the middle of the road (m): 0 at the ends and where it
 * runs straight on.
 */
export function edgeBends(edge: Edge) {
  const p = edge.points;
  const cuts = new Float32Array(p.length);
  const radii = new Float32Array(p.length);
  for (let i = 1; i < p.length - 1; i++) {
    const before = edge.lengths[i] - edge.lengths[i - 1],
      after = edge.lengths[i + 1] - edge.lengths[i];
    if (before < 1e-6 || after < 1e-6) continue;
    const ax = (p[i].x - p[i - 1].x) / before,
      az = (p[i].z - p[i - 1].z) / before,
      bx = (p[i + 1].x - p[i].x) / after,
      bz = (p[i + 1].z - p[i].z) / after;
    const angle = Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz)));
    if (angle < 0.005) continue;
    cuts[i] = Math.min(bendRules.reach, bendRules.sharp / Math.sin(Math.min(angle, Math.PI / 2)), before / 2, after / 2);
    // A curve from `cut` before the corner to `cut` after, through it, is tightest halfway.
    radii[i] = (cuts[i] * Math.cos(angle / 2) ** 2) / Math.sin(angle / 2);
  }
  return { cuts, radii };
}

/**
 * Where a lane line `right` m to the right of `edge` (as drawn) meets itself at its point `k`:
 * square off the end at its ends, and on the bisector at a bend, where the lane lines either
 * side cross. Held to 3.3 times `right` out round a hairpin, so it stays near the road.
 */
export function laneCorner(edge: Edge, k: number, right: number): Point {
  const p = edge.points;
  const n = p.length;
  const at = p[k];
  const seg = (i: number) => {
    const a = p[i],
      b = p[i + 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  };
  // Right of the drawn direction (x, z) is (−z, x).
  if (k === 0 || k === n - 1) {
    const d = seg(k === 0 ? 0 : n - 2);
    return { x: at.x - d.z * right, z: at.z + d.x * right };
  }
  const a = seg(k - 1),
    b = seg(k);
  const meet = Math.max(0.3, 1 + a.x * b.x + a.z * b.z);
  return { x: at.x + (right * (-a.z - b.z)) / meet, z: at.z + (right * (a.x + b.x)) / meet };
}

export interface TrafficOptions {
  cars: number;
  people: number;
  seed: number;
  /** Edges NPCs never use, like the airfield's runway and taxiways. */
  offLimits?: (edge: Edge) => boolean;
  /** Park benches townspeople may sit on: where, and which way they face (yaw). */
  benches?: Bench[];
  /**
   * Winter's crowds round the festive trees (specs/48-seasons.md#people-around-them): spots to
   * stand at (joined to the benches, so they're shared like them), the trees' places to head for,
   * and whether the crowd is out now.
   */
  festive?: { spots: Bench[]; places: Point[]; open: () => boolean };
  /** Places townspeople walk to: shops, cafés, restaurants, parks, schools (specs/06-living-town.md#people). */
  destinations?: Point[];
  /** City buses among the cars (on the big roads), and a school bus, and the schools it stops at (specs/06-living-town.md#buses). */
  buses?: number;
  schoolBus?: boolean;
  schools?: Point[];
  /**
   * As busy as downtown for its roads (specs/06-living-town.md#traffic): the km of road to drive
   * within the cars' respawn reach of a player, and to walk within the people's, that call for
   * the full `cars` and `people`; less road, proportionally fewer. Without it, always the full
   * numbers.
   */
  fullAt?: { cars: number; people: number };
}

/**
 * The real town's: a typical downtown street's road, 22 km to drive and 7 to walk, so nearly all
 * of downtown has the full town and not only its busiest spot (the start, with 31.5 and 14.3).
 */
export const townFullAt = { cars: 22, people: 7 };

export interface Bench {
  x: number;
  z: number;
  yaw: number;
  /** A spot to stand at round a festive tree rather than a seat, and a carolers' spot. */
  stand?: boolean;
  carol?: boolean;
  /**
   * Halloween night (specs/52-autumn.md#r4--halloween-night): a spot in front of a decorated
   * house's door, which only trick-or-treaters visit, or a blockade officer's post. Such spots say
   * when they're open, and how long a visit lasts (s).
   */
  kind?: 'door' | 'post';
  open?: () => boolean;
  stay?: [number, number];
}

/** Standing round a festive tree: drawn in from this far (m), most stopping, and staying this long (s). */
export const crowdVisit = { reach: 60, chance: 0.9, stay: [90, 200] as [number, number], toTree: 0.5 };

/** A bench seats two, side by side. */
const seatOffsets = [-0.42, 0.42];
/** Where someone sits on a bench (their feet's spot, on the ground under the seat). */
export function benchSeat(b: Bench, seat: number) {
  const lx = seatOffsets[seat];
  return { x: b.x + lx * Math.cos(b.yaw), z: b.z - lx * Math.sin(b.yaw) };
}

/** A dog on a leash, walking with its owner. */
export interface Dog {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Index into the dog looks. */
  look: number;
  /** Where it's wandering to, relative to its owner's side. */
  sniff: { side: number; back: number; time: number };
  /** Seconds left knocked over. */
  down: number;
  /** Seconds left tied up in a web. */
  webbed?: number;
  /** Held over Mr. Hangreen's head. */
  carried?: boolean;
  /** Its gait phase (0–1), kept here for every device to step its legs by (docs/object-model-design.md). */
  gait?: number;
}

const leash = 2.5;

export class Traffic implements Npcs {
  readonly cars: NpcCar[] = [];
  readonly people: Person[] = [];
  /** Park benches, and which 50 m grid cell holds which. */
  readonly benches: Bench[];
  private readonly benchGrid = new Map<string, number[]>();
  air?: AirTraffic;
  /** Signals and stop signs NPC drivers obey. */
  control?: TrafficControl;
  /**
   * Creatures drivers stop for (or steer round) rather than drive through: deer, monsters,
   * loose horses (specs/06-living-town.md#traffic). Each source lists them now.
   */
  creatures: (() => Iterable<{ x: number; z: number; radius: number }>)[] = [];
  /** Halloween night's closed streets and crowd, once autumn has come (specs/52-autumn.md#r4--halloween-night). */
  evening: TrafficEvening | null = null;
  /** Streets held for a race, which cars keep off as they do a closed one (specs/60-dipsea.md#the-mountain-on-race-day); null with none. */
  held: ReadonlySet<Edge> | null = null;
  /** Time trials' and rally stages' roads, by whoever's racing on them (specs/24-activities.md#a-clear-road). */
  private readonly courses = new Map<string, ClosedRoad>();
  /**
   * The players' vehicles this step, for right of way and lane changes: where each is, which way
   * it's going (its heading, or its motion when that's faster than 0.5 m/s), how fast and how long.
   */
  private theirs: { x: number; z: number; fx: number; fz: number; speed: number; length: number }[] = [];
  /** Simulation seconds, for the signal cycle. */
  time = 0;
  /** Horns sounded since the audio last collected them. */
  readonly honks: Honk[] = [];
  /** Cries since the audio last collected them. */
  readonly cries: Cry[] = [];
  /** Cars that blew up since the simulation (or the server) last took them. */
  readonly explosions: Boom[] = [];
  private readonly rand: () => number;
  private readonly adjacency: Step[][] = [];
  private readonly carEdges: Edge[];
  private readonly walkEdges: Edge[];
  private nextId = 0;
  private readonly allowed: (e: Edge) => boolean;
  private hash = new Map<number, NpcCar[]>();
  /** Your empty vehicles' footprints this step, which drivers route around. */
  private parked: Blocker[] = [];
  /** Lanes with one of your empty vehicles in them, by edge: "forward:lane" keys. */
  private readonly parkedLanes = new Map<Edge, Set<string>>();
  /** Where they were when their lanes were last found, to the meter: x, z, x, z... */
  private parkedAt: number[] = [];
  /**
   * Each car looks only at the blockers within reach of it, from a 30 m grid built each step,
   * rather than at every one in town (the players' whole fleet among them). Tests turn it off
   * to check drivers do exactly the same either way.
   */
  blockerGrid = true;
  private readonly blockerCells = new Map<number, number[]>();
  /** Blockers looked at wherever they are: players on foot (a reckless driver calms down when one is down anywhere). */
  private readonly everywhere: number[] = [];
  /** The widest blocker this step, m. */
  private blockerReach = 0;
  /** The blockers one car looks at, reused. */
  private readonly candidates: Blocker[] = [];
  private readonly candidateIndex: number[] = [];
  /** Car edges by 50 m grid cell. */
  private readonly edgeGrid = new Map<string, Edge[]>();
  /** Meters of road to drive and to walk in each 25 m grid cell, for the town's numbers. */
  private readonly roadCells = { cars: new Map<string, number>(), people: new Map<string, number>() };
  /** The km of road to drive and to walk round a spot, by its 50 m cell. */
  private readonly kmAt = new Map<string, { cars: number; people: number }>();
  private readonly headings = new Map<Edge, { first: { dx: number; dz: number }; last: { dx: number; dz: number } }>();
  private boxes: (KinematicBox & { onHit?: (from?: Point) => void; car: NpcCar; police?: boolean; crushed?: boolean; crush?: () => void })[] = [];
  readonly despawn = { cars: 900, people: 420 };
  /** Where searches for respawn spots lately came up empty, and when. */
  private failed: { kind: 'cars' | 'people'; x: number; z: number; at: number }[] = [];

  readonly respawn = { cars: [250, 800] as [number, number], people: [110, 340] as [number, number] };

  constructor(
    readonly network: RoadNetwork,
    readonly world: PhysicsWorld,
    readonly options: TrafficOptions,
  ) {
    this.rand = random(options.seed);
    this.benches = [];
    this.addSpots([...(options.benches ?? []), ...(options.festive?.spots ?? [])]);
    network.nodes.forEach(() => this.adjacency.push([]));
    for (const edge of network.edges) {
      this.adjacency[edge.a].push({ edge, forward: true });
      this.adjacency[edge.b].push({ edge, forward: false });
    }
    const open = (e: Edge) => !options.offLimits?.(e);
    this.allowed = open;
    this.carEdges = network.edges.filter((e) => carKinds.has(e.kind) && e.length > 8 && open(e));
    this.walkEdges = network.edges.filter((e) => walkKinds.has(e.kind) && e.length > 5 && open(e));
    for (const e of this.carEdges) {
      const cells = new Set<string>();
      for (const p of e.points) cells.add(`${Math.floor(p.x / 50)},${Math.floor(p.z / 50)}`);
      // Long straight segments cross cells between their points too.
      for (let k = 1; k < e.points.length; k++) {
        const a = e.points[k - 1],
          b = e.points[k];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 25);
        for (let i = 1; i < n; i++) cells.add(`${Math.floor((a.x + ((b.x - a.x) * i) / n) / 50)},${Math.floor((a.z + ((b.z - a.z) * i) / n) / 50)}`);
      }
      for (const c of cells) this.edgeGrid.set(c, [...(this.edgeGrid.get(c) ?? []), e]);
    }
    if (options.fullAt)
      for (const [edges, cells] of [
        [this.carEdges, this.roadCells.cars],
        [this.walkEdges, this.roadCells.people],
      ] as const)
        for (const e of edges)
          for (let k = 1; k < e.points.length; k++) {
            const a = e.points[k - 1],
              b = e.points[k];
            const length = Math.hypot(b.x - a.x, b.z - a.z);
            const n = Math.max(1, Math.ceil(length / 5));
            for (let i = 0; i < n; i++) {
              const t = (i + 0.5) / n;
              const key = `${Math.floor((a.x + (b.x - a.x) * t) / 25)},${Math.floor((a.z + (b.z - a.z) * t) / 25)}`;
              cells.set(key, (cells.get(key) ?? 0) + length / n);
            }
          }
    this.buildBusStops();
  }

  /**
   * More spots to sit or stand at, after those there are: their first index. Every device and
   * the server add the same ones in the same order, so a visit's spot number means one spot.
   */
  addSpots(spots: Bench[]) {
    const first = this.benches.length;
    for (const b of spots) {
      const i = this.benches.push(b) - 1;
      const key = `${Math.floor(b.x / 50)},${Math.floor(b.z / 50)}`;
      this.benchGrid.set(key, [...(this.benchGrid.get(key) ?? []), i]);
    }
    return first;
  }

  // ---------------------------------------------------------------------------------------
  // Population

  /**
   * Fills both populations at random within a ring around a point. Anyone too far from it to
   * be kept goes first, so after a fast trip the town is filled in where you arrive.
   */
  spawnAll(center: Point, min: number, max: number) {
    const far = (a: Point, r: number) => Math.hypot(a.x - center.x, a.z - center.z) > r;
    for (let i = this.cars.length - 1; i >= 0; i--) if (far(this.cars[i], this.despawn.cars)) this.cars.splice(i, 1);
    for (let i = this.people.length - 1; i >= 0; i--) if (far(this.people[i], this.despawn.people) && !this.people[i].carried) this.people.splice(i, 1);
    // Only as many as the roads there call for (specs/06-living-town.md#traffic).
    const room = this.room(center);
    while (this.cars.length < room.cars) {
      const spot = this.pick(this.carEdges, center, min, max, true);
      if (!spot) break;
      this.addCar(spot.edge, spot.forward, spot.s);
    }
    while (this.people.length < room.people) {
      const spot = this.pick(this.walkEdges, center, Math.min(min, 300), Math.min(max, 300), false);
      if (!spot) break;
      this.addPerson(spot.edge, spot.forward, spot.s);
    }
  }

  /** The edges that reach into the ring around a point. */
  private ring(edges: Edge[], center: Point, min: number, max: number) {
    return edges.filter((e) => {
      const mid = e.points[e.points.length >> 1];
      const d = Math.hypot(mid.x - center.x, mid.z - center.z);
      return d > min - e.length && d < max + e.length;
    });
  }

  /** A spot in the ring, on one of `candidates` (the ring's edges, if already known). */
  private pick(
    edges: Edge[],
    center: Point,
    min: number,
    max: number,
    cars: boolean,
    candidates = this.ring(edges, center, min, max),
    clear: (x: number, z: number) => boolean = () => true,
  ) {
    for (let tries = 0; tries < 40 && candidates.length; tries++) {
      const edge = candidates[Math.floor(this.rand() * candidates.length)];
      const forward = edge.oneway && cars ? true : this.rand() < 0.5;
      if (cars && this.parkedIn(edge, forward)) continue;
      // Never on a street closed for Halloween night (specs/52-autumn.md#r4--halloween-night), or for a race.
      if (cars ? this.shut(edge) : this.raced(edge)) continue;
      const s = 3 + this.rand() * Math.max(0, edge.length - 6);
      const p = this.pointAt(edge, forward, s, 0);
      const d = Math.hypot(p.x - center.x, p.z - center.z);
      if (d < min || d > max || !clear(p.x, p.z) || (!cars && !this.offCourse(p.x, p.z))) continue;
      if (cars && this.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 14)) continue;
      return { edge, forward, s };
    }
    return null;
  }

  addCar(edge: Edge, forward: boolean, s: number, temper?: Temper): NpcCar {
    const roll = this.rand();
    // About one vehicle in ten is a motorcycle, and one car in sixteen a police cruiser; the
    // town's buses come first, on the big roads, and its school bus anywhere.
    const kinds = this.rand() < 0.1 ? npcMotorcycles : npcStyles;
    // About one car in 64 is a patrol car (specs/29-police.md#police-in-town).
    const police = kinds === npcStyles && this.rand() < 1 / 64;
    const buses = this.cars.filter((c) => c.style === 'bus').length;
    const style: CarStyle =
      this.options.schoolBus && !this.cars.some((c) => c.style === 'schoolBus')
        ? 'schoolBus'
        : buses < (this.options.buses ?? 0) && edge.kind <= Kind.Tertiary
          ? 'bus'
          : police
            ? 'police'
            : kinds[Math.floor(this.rand() * kinds.length)];
    const spec = specs[style];
    const laneIndex = Math.floor(this.rand() * laneCount(edge, forward));
    const car: NpcCar = {
      id: this.nextId++,
      edge,
      forward,
      s,
      lane: laneOffset(edge, forward, laneIndex),
      laneIndex,
      speed: edgeLimit(edge) * 0.6,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      style,
      // The police, the buses and the school bus keep their own colors.
      paint: police || style === 'bus' || style === 'schoolBus' ? spec.paint : npcPaints[Math.floor(this.rand() * npcPaints.length)],
      length: spec.length,
      width: spec.width,
      height: spec.height,
      stunned: 0,
      webbed: 0,
      waiting: 0,
      ghost: 0,
      blockedBy: null,
      next: null,
      turning: false,
      turn: null,
      trail: null,
      travelled: 0,
      // Bus drivers are professionals: always cautious, never swerving round or charging anyone.
      temper: style === 'bus' || style === 'schoolBus' ? 'cautious' : (temper ?? (roll < 0.6 ? 'cautious' : roll < 0.9 ? 'bold' : 'reckless')),
      avoid: 0,
      calm: 0,
      stopWait: 0,
      cleared: null,
      yellow: null,
      annoyed: 0,
      lastHonk: -Infinity,
      health: toughnessOf[style],
      disabled: false,
      fire: 0,
      burnt: false,
      siren: false,
      yieldWait: 0,
      crossWait: 0,
      parkedWait: 0,
      stranded: false,
      pullOver: 0,
      emergency: 0,
      shaken: 0,
      dwell: 0,
      served: null,
      parkAt: null,
      lookedFor: null,
      crushed: false,
    };
    this.place(car);
    this.cars.push(car);
    return car;
  }

  addPerson(edge: Edge, forward: boolean, s: number): Person {
    const id = this.nextId++;
    const child = this.people.length % 6 === 5;
    // About one grown-up in 64 is a police officer walking the beat, alone and on foot (specs/29-police.md#police-in-town).
    const officer = !child && this.rand() < 1 / 64;
    // One in eight rides a bicycle: a mountain bike off-road, otherwise a road bike or BMX.
    const cycle = officer ? null : this.rand() < 0.125 ? (edge.kind >= Kind.Track && edge.kind <= Kind.Path ? 'mountainBike' : child ? 'bmx' : 'roadBike') : null;
    const pace = cycle ? 4 + this.rand() : child ? 1.05 + this.rand() * 0.25 : 1.2 + this.rand() * 0.4;
    const person: Person = {
      id,
      edge,
      forward,
      s,
      side: 0,
      baseSide: 0,
      pace,
      speed: pace,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      phase: this.rand() * Math.PI * 2,
      child,
      look: Math.floor(this.rand() * 1e6),
      push: { x: 0, z: 0 },
      hop: 0,
      hush: 0,
      hopX: 0,
      hopZ: 0,
      lift: 0,
      calm: 0,
      waiting: 0,
      dog: null,
      cycle,
      officer,
      down: 0,
      panic: 0,
      held: 0,
      webbed: 0,
      bench: null,
      rest: 5 + (id % 7) * 3,
      threat: { x: 0, z: 0 },
      dest: null,
      crossing: false,
      curb: 0,
      linger: 0,
      doll: null,
      // Spread by id rather than drawn, so the random sequence everything else uses is unchanged.
      react: hitRules.react[0] + ((id * 0.618034) % 1) * (hitRules.react[1] - hitRules.react[0]),
      alarm: 0,
      fallen: null,
    };
    // About a quarter of grown-ups on foot walk a dog.
    if (!child && !cycle && !officer && this.rand() < 0.25)
      person.dog = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, look: Math.floor(this.rand() * 4), sniff: { side: 0.8, back: 0.5, time: 0 }, down: 0 };
    person.baseSide = person.side = this.sidewalk(edge);
    this.placePerson(person);
    person.dest = this.destination(person);
    this.evening?.dress(person);
    this.people.push(person);
    return person;
  }

  /** Sidewalk offset for an edge: beside the carriageway on streets, near the middle of paths. */
  private sidewalk(edge: Edge) {
    const side = this.rand() < 0.5 ? -1 : 1;
    // A bridge's own sidewalk, on its deck inside the railing (specs/03-mill-valley-map.md#bridge-decks).
    const onDeck = edge.deck && sidewalkOffset(edge);
    if (onDeck) return side * onDeck;
    if (edge.kind <= Kind.Residential) return side * (edge.width / 2 + 1.5);
    if (edge.kind === Kind.Service) return side * (edge.width / 2 + 1);
    return (this.rand() - 0.5) * 0.6;
  }

  // ---------------------------------------------------------------------------------------
  // Geometry

  private readonly bends = new WeakMap<Edge, ReturnType<typeof edgeBends>>();
  private bendsOf(edge: Edge) {
    let b = this.bends.get(edge);
    if (!b) this.bends.set(edge, (b = edgeBends(edge)));
    return b;
  }

  /** No faster round the turn it's in than it slowed to for it: speeding up again once round. */
  private turnSpeed(car: NpcCar, braking: ReturnType<typeof trafficBraking>) {
    const t = car.turn!;
    const ax = t.c.x - t.p0.x,
      az = t.c.z - t.p0.z,
      bx = t.p2.x - (t.c2 ?? t.c).x,
      bz = t.p2.z - (t.c2 ?? t.c).z;
    const la = Math.hypot(ax, az),
      lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) return Infinity;
    const angle = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb))));
    return angle > 0.35 ? braking.turn(angle, car.length) : Infinity;
  }

  /** The speed to be doing now so as to be slow enough for every bend in the next `bendRules.ahead` m of the road. */
  private forBends(car: NpcCar, braking: ReturnType<typeof trafficBraking>) {
    const { cuts, radii } = this.bendsOf(car.edge);
    const e = car.edge;
    const d = car.forward ? car.s : e.length - car.s;
    let target = Infinity;
    for (let i = 1; i < cuts.length - 1; i++) {
      if (!cuts[i]) continue;
      const ahead = car.forward ? e.lengths[i] - d : d - e.lengths[i];
      // Behind it, or too far ahead to matter yet.
      if (ahead < -cuts[i] || ahead > bendRules.ahead) continue;
      const v = braking.bend(radii[i]);
      target = Math.min(target, Math.sqrt(v * v + 2 * braking.plan * Math.max(0, ahead - cuts[i])));
    }
    return target;
  }

  /**
   * Point on an edge `s` meters along the direction of travel, offset `side` to the right, and
   * the way along it there. A lane's line runs between the corners where it meets itself at
   * each of the edge's bends, so it never jumps across one, and it rounds each bend where
   * there's room (`edgeBends`), so nothing following it turns a corner in a step
   * (specs/06-living-town.md#traffic).
   */
  pointAt(edge: Edge, forward: boolean, s: number, side: number) {
    const d = forward ? s : edge.length - s;
    const clamped = Math.max(0, Math.min(edge.length, d));
    let i = 1;
    while (i < edge.lengths.length - 1 && edge.lengths[i] < clamped) i++;
    // Offsets are to the right of the way the edge is drawn: the left of travel going backward.
    const right = forward ? side : -side;
    const cuts = this.bendsOf(edge).cuts;
    const L = edge.lengths;
    // Rounding the bend at the point before this stretch, or the one after.
    const v = cuts[i - 1] > 0 && clamped - L[i - 1] < cuts[i - 1] ? i - 1 : cuts[i] > 0 && L[i] - clamped < cuts[i] ? i : -1;
    let x: number, z: number, dx: number, dz: number;
    if (v > 0) {
      const cut = cuts[v];
      const p0 = this.onLane(edge, v, L[v] - cut, right),
        c = laneCorner(edge, v, right),
        p2 = this.onLane(edge, v + 1, L[v] + cut, right);
      const t = (clamped - (L[v] - cut)) / (2 * cut);
      ({ x, z } = bezier(p0, c, p2, t));
      const tx = (1 - t) * (c.x - p0.x) + t * (p2.x - c.x),
        tz = (1 - t) * (c.z - p0.z) + t * (p2.z - c.z);
      const l = Math.hypot(tx, tz);
      const a = edge.points[v],
        b = edge.points[t < 0.5 ? v - 1 : v + 1];
      const span = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      // Degenerate only where the lane folds over itself inside a hairpin: along the road there.
      [dx, dz] = l > 1e-6 ? [tx / l, tz / l] : t < 0.5 ? [(a.x - b.x) / span, (a.z - b.z) / span] : [(b.x - a.x) / span, (b.z - a.z) / span];
    } else {
      ({ x, z } = this.onLane(edge, i, clamped, right));
      const a = edge.points[i - 1],
        b = edge.points[i];
      const span = L[i] - L[i - 1] || 1;
      dx = (b.x - a.x) / span;
      dz = (b.z - a.z) / span;
    }
    return forward ? { x, z, dx, dz } : { x, z, dx: -dx, dz: -dz };
  }

  /** The point `d` m along `edge` (as drawn) on stretch `i`, on the lane line `right` m to its right, which runs corner to corner. */
  private onLane(edge: Edge, i: number, d: number, right: number) {
    const a = laneCorner(edge, i - 1, right),
      b = laneCorner(edge, i, right);
    const L = edge.lengths;
    const t = Math.max(0, Math.min(1, (d - L[i - 1]) / (L[i] - L[i - 1] || 1)));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  /** Where a car would be on its lane line right now (for tests and debugging). */
  lanePoint(car: NpcCar) {
    return this.pointAt(car.edge, car.forward, car.s, car.lane);
  }

  private heightOn(edge: Edge, forward: boolean, s: number, x: number, z: number) {
    const deck = edge.deck ?? edge.ridge;
    if (deck) {
      const d = forward ? s : edge.length - s;
      let i = 1;
      while (i < edge.lengths.length - 1 && edge.lengths[i] < d) i++;
      const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
      const t = Math.max(0, Math.min(1, (d - edge.lengths[i - 1]) / span));
      return deck[i - 1] + (deck[i] - deck[i - 1]) * t;
    }
    return this.world.ground(x, z, -1e4).y;
  }

  /** Puts a car where its edge, distance and lane say (after moving it by hand, as tests do). */
  place(car: NpcCar) {
    let x: number, z: number, dx: number, dz: number;
    if (car.turn) {
      const t = curveAt(car.turn.table, car.turn.progress);
      const p = along(car.turn, t);
      // The way along the curve here, right to its ends.
      const o = along(car.turn, Math.max(0, t - 0.01)),
        q = along(car.turn, Math.min(1, t + 0.01));
      const l = Math.hypot(q.x - o.x, q.z - o.z);
      if (l > 1e-4) {
        dx = (q.x - o.x) / l;
        dz = (q.z - o.z) / l;
      } else {
        dx = -Math.sin(car.yaw);
        dz = -Math.cos(car.yaw);
      }
      // Still swerving as it turns: over by as much, as on the roads either side.
      x = p.x - dz * car.avoid;
      z = p.z + dx * car.avoid;
    } else {
      const p = this.pointAt(car.edge, car.forward, car.s, car.lane + car.avoid);
      ({ x, z, dx, dz } = p);
    }
    // Heading from the rear axle, which trails the middle by half the wheelbase as it's pulled
    // round, so a long vehicle's body swings into a turn over its length. Sliding sideways, as
    // changing lanes or swerving, carries the rear axle across too rather than turning the car.
    // Set straight on its lane where it can't have come from (placed by hand, or moved back).
    // Never reset for lagging far behind the lane: round a hairpin it can, and that flipped it round.
    const axle = specs[car.style].wheelbase / 2;
    const rear = car.trail;
    const across = (x - car.x) * -dz + (z - car.z) * dx;
    car.x = x;
    car.z = z;
    if (rear) {
      const hx = x - (rear.x - dz * across),
        hz = z - (rear.z + dx * across),
        l = Math.hypot(hx, hz);
      if (l > axle * 0.5 && l < axle + 2) {
        dx = hx / l;
        dz = hz / l;
      }
    }
    car.trail = { x: x - dx * axle, z: z - dz * axle };
    car.yaw = Math.atan2(-dx, -dz);
    // It stands on its wheels: the road's height under each axle.
    const front = this.heightOn(car.edge, car.forward, car.s + axle, x + dx * axle, z + dz * axle);
    const back = this.heightOn(car.edge, car.forward, car.s - axle, x - dx * axle, z - dz * axle);
    car.y = (front + back) / 2;
    // Never more than 25° nose up or down, even where a bridge meets the road.
    car.pitch = Math.max(-0.44, Math.min(0.44, Math.atan2(front - back, axle * 2)));
  }

  /** Puts someone where their path, side, push and easing say they are. */
  placePerson(p: Person, dt = 0) {
    const q = this.pointAt(p.edge, p.forward, p.s, p.side);
    const e = p.ease;
    if (e) {
      // Over at a brisk walk.
      const l = Math.hypot(e.x, e.z);
      const k = l > 0 ? Math.max(0, l - pedestrianRules.ease * dt) / l : 0;
      e.x *= k;
      e.z *= k;
      if (k === 0) p.ease = undefined;
    }
    p.x = q.x + p.push.x + (p.ease?.x ?? 0);
    p.z = q.z + p.push.z + (p.ease?.z ?? 0);
    p.yaw = Math.atan2(-q.dx, -q.dz);
    p.y = this.heightOn(p.edge, p.forward, p.s, p.x, p.z) + (p.edge.deck ? curbAt(p.edge, p.side) : 0) + p.lift;
    if (p.dog) this.walkDog(p, p.dog, dt);
  }

  /** The dog trots beside its owner, wanders to sniff, and never strays past its leash. */
  private walkDog(p: Person, dog: Dog, dt: number) {
    if (dog.webbed || dog.carried) {
      dog.speed = 0;
      return;
    }
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw);
    dog.sniff.time -= dt;
    if (dog.sniff.time <= 0) {
      dog.sniff = { side: (this.rand() < 0.5 ? -1 : 1) * (0.5 + this.rand() * 1.2), back: -0.6 + this.rand() * 1.8, time: 1.5 + this.rand() * 3 };
    }
    // Right of facing is (-fz, fx).
    const tx = p.x - fx * dog.sniff.back - fz * dog.sniff.side,
      tz = p.z - fz * dog.sniff.back + fx * dog.sniff.side;
    // dt 0 means the owner was just placed (spawned or respawned): the dog appears too.
    const first = dt === 0;
    let x = first ? tx : dog.x,
      z = first ? tz : dog.z;
    const dx = tx - x,
      dz = tz - z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, Math.max(p.speed * 1.6, 1.2) * dt);
    if (d > 1e-6) {
      x += (dx / d) * step;
      z += (dz / d) * step;
    }
    // The leash pulls it back in.
    const lx = x - p.x,
      lz = z - p.z;
    const l = Math.hypot(lx, lz);
    if (l > leash) {
      x = p.x + (lx / l) * leash;
      z = p.z + (lz / l) * leash;
    }
    // The ridge footpaths also carry railed spans above other walkable surfaces.
    if (p.edge.deck || (p.edge.ridge && p.edge.kind === Kind.Path)) ({ x, z } = insideDeck(p.edge, x, z, 0.3));
    const moved = Math.hypot(x - dog.x, z - dog.z);
    dog.speed = dt > 0 ? moved / dt : 0;
    // Its gait, from where its owner's id sets it.
    const gait = (dog.gait ?? hash01(`dog:${p.id}`, 0)) + gaitRate(animalHip(dogKinds[dog.look % dogKinds.length]), dog.speed) * dt;
    dog.gait = gait - Math.floor(gait);
    if (moved > 0.002) dog.yaw = Math.atan2(-(x - dog.x), -(z - dog.z));
    else if (first) dog.yaw = p.yaw;
    dog.x = x;
    dog.z = z;
    dog.y = this.world.ground(x, z, p.y + 1).y;
  }

  private exits(node: number, from: Edge, allowed: Set<Kind>, cars: boolean) {
    const options = this.adjacency[node].filter(
      (o) => allowed.has(o.edge.kind) && (!cars || !o.edge.oneway || o.forward) && o.edge.length > 1 && this.allowed(o.edge),
    );
    const onward = options.filter((o) => o.edge !== from);
    return onward.length ? onward : options;
  }

  /** Unit direction of travel arriving at the end of an edge (`arriving`) or leaving its start. */
  private heading(edge: Edge, forward: boolean, arriving: boolean) {
    let d = this.headings.get(edge);
    if (!d) {
      const p = edge.points,
        n = p.length;
      const unit = (a: Point, b: Point) => {
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
      };
      d = { first: unit(p[0], p[1]), last: unit(p[n - 2], p[n - 1]) };
      this.headings.set(edge, d);
    }
    // Forward, a car arrives along the last segment and leaves along the first; backward, the reverse.
    const seg = forward === arriving ? d.last : d.first;
    return forward ? seg : { dx: -seg.dx, dz: -seg.dz };
  }

  /** Which way the turn from `edge` onto `next` goes. */
  turnSide(edge: Edge, forward: boolean, next: Step): TurnSide {
    const a = this.heading(edge, forward, true),
      b = this.heading(next.edge, next.forward, false);
    const dot = a.dx * b.dx + a.dz * b.dz;
    if (dot > Math.cos(0.6)) return 0;
    // Right of (dx, dz) is (-dz, dx), so a right turn has a positive cross product.
    return a.dx * b.dz - a.dz * b.dx > 0 ? 1 : -1;
  }

  /** Every lane of an edge in this direction has one of your empty vehicles standing in it. */
  private parkedIn(edge: Edge, forward: boolean) {
    const lanes = this.parkedLanes.get(edge);
    if (!lanes) return false;
    for (let lane = 0; lane < laneCount(edge, forward); lane++) if (!lanes.has(`${forward}:${lane}`)) return false;
    return true;
  }

  /** Finds the lanes your empty vehicles stand in, from their footprints. */
  private findParkedLanes() {
    this.parkedLanes.clear();
    for (const b of this.parked) {
      const cx = Math.floor(b.x / 50),
        cz = Math.floor(b.z / 50);
      const near = new Set<Edge>();
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of this.edgeGrid.get(`${cx + i},${cz + j}`) ?? []) near.add(e);
      for (const e of near)
        for (let k = 1; k < e.points.length; k++) {
          const a = e.points[k - 1],
            c = e.points[k];
          const len = Math.hypot(c.x - a.x, c.z - a.z) || 1;
          const dx = (c.x - a.x) / len,
            dz = (c.z - a.z) / len;
          const along = (b.x - a.x) * dx + (b.z - a.z) * dz;
          if (along < -b.radius || along > len + b.radius) continue;
          // Right of the edge's own direction is (-dz, dx).
          const lateral = -(b.x - a.x) * dz + (b.z - a.z) * dx;
          if (Math.abs(lateral) > e.width / 2 + b.radius) continue;
          for (const forward of e.oneway ? [true] : [true, false])
            for (let lane = 0; lane < laneCount(e, forward); lane++) {
              const offset = laneOffset(e, forward, lane) * (forward ? 1 : -1);
              if (Math.abs(lateral - offset) < b.radius + 1.1) {
                let set = this.parkedLanes.get(e);
                if (!set) this.parkedLanes.set(e, (set = new Set()));
                set.add(`${forward}:${lane}`);
              }
            }
        }
    }
  }

  /**
   * Whether the road under a car is snowy, slushy or icy, and how it can brake and turn there,
   * looked at every `winterTraffic.every` s.
   */
  private slipperyAt = new WeakMap<NpcCar, { wait: number; slick: boolean; braking: ReturnType<typeof trafficBraking> }>();
  private slippery(car: NpcCar, dt: number) {
    if (!this.world.snowAt) return null;
    let s = this.slipperyAt.get(car);
    if (!s) this.slipperyAt.set(car, (s = { wait: 0, slick: false, braking: dryBraking }));
    if ((s.wait -= dt) <= 0) {
      s.wait = winterTraffic.every;
      const snow = this.world.snowAt(car.x, car.z, 'pavement');
      s.slick = snow !== null;
      s.braking = snow ? trafficBraking(snowGrip[snow.condition].standard) : dryBraking;
    }
    return s.slick ? s : null;
  }
  /** How a car can brake and turn on the road under it now. */
  private brakingOf(car: NpcCar) {
    const s = this.slipperyAt.get(car);
    return s?.slick ? s.braking : dryBraking;
  }

  /** Whether cars keep off `edge` now: closed for Halloween night, or held for a race. */
  private shut(edge: Edge) {
    if (this.held?.has(edge) || this.evening?.closed(edge)) return true;
    for (const c of this.courses.values()) if (c.roads.has(edge)) return true;
    return false;
  }

  /** Whether somebody's racing along `edge`. */
  private raced(edge: Edge) {
    for (const c of this.courses.values()) if (c.run.has(edge)) return true;
    return false;
  }

  /**
   * Closes a race's roads, for `who`: the cars there are gone, and whoever's out on the road itself.
   * People on its sidewalks stay on them, and nobody crosses, until it's given back.
   */
  holdCourse(who: string, course: ClosedRoad) {
    this.courses.set(who, course);
    for (const car of [...this.cars]) if (car.blockade === undefined && (course.roads.has(car.edge) || (car.turn && car.next && course.roads.has(car.next.edge)))) this.removeCar(car.id);
    for (let i = this.people.length - 1; i >= 0; i--) {
      const p = this.people[i];
      if (!p.crowd && !p.carried && course.onRoad(p.x, p.z, 0.4)) this.people.splice(i, 1);
    }
  }

  releaseCourse(who: string) {
    this.courses.delete(who);
  }

  /** On foot, about to step out into a race's road from a side street, a path or a crosswalk: not now. */
  private atCourse(p: Person) {
    if (!this.courses.size || this.raced(p.edge)) return false;
    const node = p.forward ? p.edge.b : p.edge.a;
    for (const c of this.courses.values()) if (c.nodes.has(node) && c.onRoad(p.x, p.z, 1)) return true;
    return false;
  }

  /** Whether someone could turn up at (x, z): not out on a race's road. */
  private offCourse(x: number, z: number) {
    for (const c of this.courses.values()) if (c.onRoad(x, z, 1)) return false;
    return true;
  }

  private chooseNext(car: NpcCar): Step | null {
    const node = car.forward ? car.edge.b : car.edge.a;
    let options = this.exits(node, car.edge, carKinds, true);
    if (!options.length) return null;
    // Never onto a street closed for Halloween night or a race: another way, or back the way it came if
    // there's no other (specs/52-autumn.md#r4--halloween-night).
    if (this.evening || this.held || this.courses.size) {
      const unclosed = this.adjacency[node].filter(
        (o) => carKinds.has(o.edge.kind) && (!o.edge.oneway || o.forward) && o.edge.length > 1 && this.allowed(o.edge) && !this.shut(o.edge),
      );
      const onward = unclosed.filter((o) => o.edge !== car.edge);
      if (onward.length || unclosed.length) options = onward.length ? onward : unclosed;
      // Only closed streets ahead of a one-way street: it goes back to traffic elsewhere.
      else if (!this.shut(car.edge)) return null;
    }
    // Not into a street with your empty vehicles standing in every lane its way, when there's another way.
    const open = options.filter((o) => !this.parkedIn(o.edge, o.forward));
    if (open.length) options = open;
    // Prefer staying on bigger roads a little, and buses a lot.
    const bus = car.style === 'bus';
    const weights = options.map((o) => (o.edge.kind <= Kind.Tertiary ? (bus ? 20 : 2.5) : 1));
    let r = this.rand() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) if ((r -= weights[i]) <= 0) return options[i];
    return options[options.length - 1];
  }

  // ---------------------------------------------------------------------------------------
  // Simulation

  /** The driver's door, on the left side, a little ahead of the middle. */
  driverDoor(car: NpcCar) {
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    // Left of travel (fx, fz) is (fz, -fx).
    const out = car.width / 2 + 0.6,
      ahead = car.length * 0.08;
    return { x: car.x + fz * out + fx * ahead, z: car.z - fx * out + fz * ahead };
  }

  carAt(x: number, z: number, reach: number, yaw?: number) {
    let best: { id: number; name: string; distance: number; facing: number } | undefined;
    for (const car of this.cars) {
      if (car.speed > 3 || Math.abs(car.x - x) > 8 || Math.abs(car.z - z) > 8) continue;
      const door = this.driverDoor(car);
      const distance = Math.hypot(door.x - x, door.z - z);
      if (distance > reach) continue;
      const facing = entryFacing(x, z, yaw, car);
      if (!best || facing > best.facing || (facing === best.facing && distance < best.distance)) {
        best = { id: car.id, name: specs[car.style].name, distance, facing };
      }
    }
    return best;
  }

  /** Removes a car from traffic for the player and puts its driver on the sidewalk. */
  takeCar(id: number) {
    const index = this.cars.findIndex((c) => c.id === id);
    if (index < 0) return undefined;
    const car = this.cars[index];
    this.cars.splice(index, 1);
    this.boxes = this.boxes.filter((b) => b.car !== car);
    const driver = this.addPerson(car.edge, car.forward, car.s);
    // Dragged out of the driver's door onto the road: down for a moment, then up and running.
    driver.side = car.lane + car.avoid - (car.width / 2 + 0.7);
    if (car.edge.kind <= Kind.Service) driver.baseSide = -Math.abs(driver.baseSide);
    driver.cycle = null;
    driver.dog = null;
    driver.down = 1;
    driver.threat = { x: car.x, z: car.z };
    this.placePerson(driver);
    this.cry({ who: 'person', what: 'startled', x: driver.x, z: driver.z, id: driver.id, child: driver.child, look: driver.look });
    return { style: car.style, paint: car.paint, x: car.x, y: car.y, z: car.z, yaw: car.yaw, speed: car.speed };
  }

  /**
   * Clears the held streets for a race within `radius` m of `p`: the cars on them are gone, and
   * whoever's walking where `stands` says the crowd is (specs/60-dipsea.md#the-start).
   */
  clearHeld(p: Point, radius: number, stands: (x: number, z: number) => boolean) {
    const near = (q: Point) => Math.hypot(q.x - p.x, q.z - p.z) < radius;
    for (const car of [...this.cars]) if (car.blockade === undefined && this.held?.has(car.edge) && near(car)) this.removeCar(car.id);
    for (let i = this.people.length - 1; i >= 0; i--) {
      const q = this.people[i];
      if (!q.crowd && !q.carried && near(q) && stands(q.x, q.z)) this.people.splice(i, 1);
    }
  }

  /** Takes a car out of traffic with its driver still inside (a patrol car joining a chase). */
  removeCar(id: number) {
    const index = this.cars.findIndex((c) => c.id === id);
    if (index < 0) return undefined;
    const car = this.cars[index];
    this.cars.splice(index, 1);
    this.boxes = this.boxes.filter((b) => b.car !== car);
    return { style: car.style, paint: car.paint, x: car.x, y: car.y, z: car.z, yaw: car.yaw, speed: car.speed };
  }

  /** The police in traffic: patrol cars still running, and officers on their feet. */
  cops() {
    const out: { x: number; y: number; z: number; car?: number }[] = [];
    for (const c of this.cars) if (c.style === 'police' && !c.disabled) out.push({ x: c.x, y: c.y, z: c.z, car: c.id });
    for (const p of this.people) if (p.officer && p.down <= 0) out.push({ x: p.x, y: p.y, z: p.z });
    return out;
  }

  /** Switches a patrol car's lights and siren on or off. */
  siren(id: number, on: boolean) {
    const car = this.cars.find((c) => c.id === id);
    if (car) car.siren = on;
  }

  obstacles(x: number, z: number, radius: number) {
    return this.boxes.filter((b) => Math.hypot(b.car.x - x, b.car.z - z) < radius + b.car.length);
  }

  /** Changes the number of NPC cars, removing the ones farthest from `center` first. */
  resize(cars: number, center: Point) {
    this.options.cars = cars;
    if (this.cars.length <= cars) return;
    const far = (a: Point) => Math.hypot(a.x - center.x, a.z - center.z);
    this.cars.sort((a, b) => far(a) - far(b));
    this.cars.length = cars;
    this.boxes = this.boxes.filter((b) => this.cars.includes(b.car));
  }

  private cry(c: Cry) {
    this.cries.push(c);
    // Nobody collects them in a headless game; keep only the latest.
    if (this.cries.length > 32) this.cries.shift();
  }

  /** Benches near (x, z), from a 50 m grid. */
  private benchesNear(x: number, z: number) {
    const out: number[] = [];
    const cx = Math.floor(x / 50),
      cz = Math.floor(z / 50);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) out.push(...(this.benchGrid.get(`${i},${j}`) ?? []));
    return out;
  }

  /** Whether the crowds are out round the festive trees. */
  private crowdOut() {
    return this.options.festive?.open() ?? false;
  }

  /**
   * Passing a bench with a free seat, one in three walks over to sit. When the crowds are out,
   * most passing a festive tree's free spot walk over to stand there.
   */
  private considerBench(p: Person) {
    const crowd = this.crowdOut();
    for (const index of this.benchesNear(p.x, p.z)) {
      const b = this.benches[index];
      // Doors and blockade posts are only for trick-or-treaters and officers (halloween-streets.ts).
      if (b.kind) continue;
      if (b.stand && !crowd) continue;
      if (Math.hypot(b.x - p.x, b.z - p.z) > (b.stand ? crowdVisit.reach : 12)) continue;
      if (b.stand) {
        const taken = new Set(this.people.filter((q) => q.bench?.index === index && q.bench.phase !== 'back').map((q) => q.bench!.seat));
        const free = seatOffsets.map((_, i) => i).filter((i) => !taken.has(i));
        if (!free.length) continue;
        if (this.rand() < crowdVisit.chance) {
          p.bench = { index, seat: free[Math.floor(this.rand() * free.length)], phase: 'go', time: 0 };
          return;
        }
        continue;
      }
      const taken = new Set(this.people.filter((q) => q.bench?.index === index && q.bench.phase !== 'back').map((q) => q.bench!.seat));
      const free = seatOffsets.map((_, i) => i).filter((i) => !taken.has(i));
      if (!free.length) continue;
      if (this.rand() < 1 / 3) p.bench = { index, seat: free[Math.floor(this.rand() * free.length)], phase: 'go', time: 0 };
      else p.rest = 60;
      return;
    }
  }

  /** Walks to a bench seat, sits a while, and walks back to the path. */
  private visitBench(p: Person, dt: number) {
    const visit = p.bench!;
    const b = this.benches[visit.index];
    const seat = benchSeat(b, visit.seat);
    if (visit.phase === 'sit') {
      p.speed = 0;
      [p.x, p.z, p.yaw] = [seat.x, seat.z, b.yaw];
      visit.time -= dt;
      // The crowd drifts home once it's over.
      if (visit.time <= 0 || (b.stand && !(b.open ? b.open() : this.crowdOut()))) visit.phase = 'back';
    } else {
      // Stand in front of the seat to sit down; return to where we left the path.
      // (Standing round a tree, the spot itself.)
    const front = b.stand ? seat : { x: seat.x - Math.sin(b.yaw) * 0.45, z: seat.z - Math.cos(b.yaw) * 0.45 };
      const path = this.pointAt(p.edge, p.forward, p.s, p.side);
      const target = visit.phase === 'go' ? front : { x: path.x + p.push.x, z: path.z + p.push.z };
      const dx = target.x - p.x,
        dz = target.z - p.z;
      const distance = Math.hypot(dx, dz);
      const pace = p.panic > 0 ? Math.max(p.pace, 3.6) : p.pace;
      p.panic = Math.max(0, p.panic - dt);
      if (distance < (visit.phase === 'go' ? 0.1 : 0.3)) {
        if (visit.phase === 'go') {
          visit.phase = 'sit';
          const stay = b.stay ?? crowdVisit.stay;
          visit.time = b.stand ? stay[0] + this.rand() * (stay[1] - stay[0]) : 15 + this.rand() * 25;
          [p.x, p.z, p.yaw, p.speed] = [seat.x, seat.z, b.yaw, 0];
        } else {
          p.bench = null;
          p.rest = 120 + (p.id % 5) * 10;
          this.placePerson(p, dt);
          return;
        }
      } else {
        const step = Math.min(distance, pace * dt);
        p.x += (dx / distance) * step;
        p.z += (dz / distance) * step;
        p.yaw = Math.atan2(-dx, -dz);
        p.speed = pace;
        p.phase += pace * dt * (p.child ? 7.5 : 6);
      }
    }
    p.y = this.world.ground(p.x, p.z, p.y + 2).y;
  }

  /** Scares pedestrians within `radius` of (x, z): they run away for 8 s. */
  alarm(x: number, z: number, radius: number) {
    for (const p of this.people)
      if (p.down <= 0 && Math.hypot(p.x - x, p.z - z) <= radius) {
        p.panic = 8;
        p.held = 0;
        p.threat = { x, z };
        if (p.bench) p.bench.phase = 'back';
      }
  }

  /**
   * Knocks a person over as a rag doll: pushed by a hit (`at` the part hit hardest), or swept
   * off their feet by a vehicle. They lie `lie` seconds once the doll settles, then get up and run.
   */
  knock(p: Person, velocity: V3, how: { vehicle?: boolean; away?: V3; at?: V3 } = {}, lie = hitRules.lie) {
    if (p.down <= 0) this.cry({ who: 'person', what: 'hurt', x: p.x, z: p.z, id: p.id, child: p.child, look: p.look });
    if (!p.doll) {
      // A cyclist comes off the saddle; the bike falls where it was.
      if (p.cycle) p.fallen = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
      p.doll = Ragdoll.standing(p.child ? 1.3 : 1.72, new V3(p.x, p.y + (p.cycle ? 0.45 : 0), p.z), p.yaw);
    }
    p.doll.launch(velocity, how);
    p.down = Math.max(p.down, lie);
    Object.assign(p, { panic: 0, held: 0, webbed: 0, hop: 0, lift: 0, alarm: 0, speed: 0, bench: null });
    p.threat = { x: p.x - velocity.x, z: p.z - velocity.z };
    // Only so many dolls tumble at once: the oldest come to rest where they are.
    const moving = this.people.filter((q) => q.doll && !q.doll.settled);
    if (moving.length > hitRules.dolls) {
      moving.sort((a, b) => b.doll!.time - a.doll!.time);
      for (const q of moving.slice(0, moving.length - hitRules.dolls)) q.doll!.settle();
    }
  }

  /** Vehicles that run into people knock them flying or, slowly, shove them aside. */
  private collide(hitters: Hitter[]) {
    for (const p of this.people) {
      if (p.doll || p.down > 0) continue;
      outer: for (const h of hitters) {
        const first = h.circles[0];
        if (!first || Math.abs(first.x - p.x) > 12 || Math.abs(first.z - p.z) > 12) continue;
        for (const c of h.circles) {
          if (p.y + 1.7 < c.y0 || p.y > c.y1) continue;
          const dx = p.x - c.x,
            dz = p.z - c.z;
          const d = Math.hypot(dx, dz);
          const overlap = c.radius + 0.35 - d;
          if (overlap <= 0) continue;
          const nx = d > 1e-6 ? dx / d : 1,
            nz = d > 1e-6 ? dz / d : 0;
          const toward = h.velocity.x * nx + h.velocity.z * nz;
          if (toward > hitRules.speed) {
            this.struck(p, h, nx, nz, toward);
            break outer;
          }
          p.push.x += nx * overlap;
          p.push.z += nz * overlap;
        }
      }
    }
  }

  private struck(p: Person, h: Hitter, nx: number, nz: number, toward: number) {
    const v = new V3(h.velocity.x, 0, h.velocity.z);
    const along = v.normalize();
    let away = new V3(nx, 0, nz).reject(along);
    if (away.length() < 0.2) away = new V3(-along.z, 0, along.x).scale(p.id % 2 ? 1 : -1);
    this.knock(p, v, { vehicle: true, away });
    h.driver?.offense(p.officer ? 'takedown' : 'person');
    // The vehicle loses the person's momentum, and its driver hears it.
    if (h.body) {
      const mass = hitRules.mass * (p.child ? 0.5 : 1);
      h.body.applyImpulse(along.scale(-mass * toward * 0.9), new V3(p.x, h.body.position.y, p.z));
    }
    h.driver?.thump(Math.min(7.5, 5.5 + toward * 0.1));
    // An NPC driver who hits someone stops.
    if (h.car && !h.car.disabled) {
      h.car.rolling = false;
      h.car.stunned = Math.max(h.car.stunned, 3);
      h.car.speed = Math.min(h.car.speed, toward * 0.5);
    }
  }

  /** Lying as a rag doll: it tumbles and settles, then they lie still, get up where they are and run. */
  private lieDown(p: Person, dt: number, town: Town, hitters: Hitter[]) {
    const doll = p.doll!;
    if (!doll.settled && farFromAll(town, p.x, p.z, hitRules.far)) doll.settle();
    const near = hitters.filter((h) => h.circles.length && Math.hypot(h.circles[0].x - p.x, h.circles[0].z - p.z) < 10);
    doll.step(dt, this.world, near);
    const c = doll.center;
    p.x = c.x;
    p.z = c.z;
    p.y = this.world.ground(c.x, c.z, c.y + 0.5).y;
    p.speed = 0;
    p.down = Math.max(0, p.down - dt);
    if (p.down > 0 || !doll.settled || doll.rested < hitRules.rested) return;
    // Up where they landed, then back to their path from there.
    const q = this.pointAt(p.edge, p.forward, p.s, p.side);
    p.push = { x: p.x - q.x, z: p.z - q.z };
    Object.assign(p, { doll: null, fallen: null, panic: 8 });
    this.placePerson(p, dt);
  }

  /**
   * A gun aimed from `origin` along `dir`: anyone within `range` and 1.2 m of the line is held
   * up for 3 s, then runs. Officers, riders, the knocked-over and the already fleeing aren't.
   */
  menace(origin: V3, dir: V3, range: number) {
    const d = dir.normalize();
    for (const p of this.people) {
      if (p.officer || p.cycle || p.down > 0 || p.panic > 0 || p.held > 0 || p.bench?.phase === 'sit') continue;
      const v = new V3(p.x, p.y + 1.2, p.z).sub(origin);
      const along = v.dot(d);
      if (along < 1 || along > range) continue;
      if (v.sub(d.scale(along)).length() > 1.2) continue;
      p.held = 3;
      p.threat = { x: origin.x, z: origin.z };
      if (p.bench) p.bench.phase = 'back';
    }
  }

  /** People, dogs and cars that shots and swings can hit, near (x, z). */
  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    const near = (a: { x: number; z: number }, extra: number) => Math.hypot(a.x - x, a.z - z) <= range + extra;
    for (const p of this.people) {
      if (p.carried) continue;
      if (near(p, 1))
        out.push({
          kind: 'person',
          x: p.x,
          z: p.z,
          y0: p.y,
          y1: p.y + (p.down > 0 ? 0.45 : 1.7),
          radius: p.down > 0 ? 0.8 : 0.35,
          police: p.officer,
          ref: { on: 'person', id: p.id },
          down: () => p.down > 0,
          hit: (_damage, push, point, melee, weapon) =>
            weapon === 'web' ? this.web(p, { x: p.x - push.x * 10, z: p.z - push.z * 10 }) : this.knock(p, new V3(push.x, 0, push.z), { at: point }, melee ? 2 : hitRules.lie),
        });
      const dog = p.dog;
      if (dog && !dog.carried && near(dog, 1))
        out.push({
          kind: 'animal',
          x: dog.x,
          z: dog.z,
          y0: dog.y,
          y1: dog.y + 0.6,
          radius: 0.3,
          ref: { on: 'dog', id: p.id },
          hit: (_damage, _push, _point, _melee, weapon) => {
            if (dog.down <= 0) this.cry({ who: 'dog', what: 'yelp', x: dog.x, z: dog.z, id: p.id, child: p.child, look: p.look });
            if (weapon === 'web') {
              // Tied up where it stands; its owner waits for it.
              dog.webbed = webRules.hold.animal;
              dog.down = 0;
              return;
            }
            dog.down = 2;
            dog.webbed = 0;
            // The owner grabs the leash and runs.
            p.panic = 8;
            p.threat = { x: dog.x, z: dog.z };
          },
        });
    }
    for (const b of this.boxes) {
      if (!near(b.car, b.car.length)) continue;
      for (const c of b.circles)
        out.push({ kind: 'car', x: c.x, z: c.z, y0: c.y0, y1: c.y1, radius: c.radius, police: b.car.style === 'police', townCar: b.car.style !== 'police', ref: { on: 'car', id: b.car.id }, down: () => b.car.health <= 0 || b.car.fire > 0 || b.car.burnt, hit: (damage, _push, _point, _melee, weapon) => (weapon === 'web' ? this.webCar(b.car) : this.damageCar(b.car, damage)) });
    }
    // The airplanes overhead (specs/06-living-town.md#aircraft-and-boats).
    if (this.air) out.push(...this.air.targets(x, z, range));
    return out;
  }

  /**
   * People (riders off their bikes) and dogs Mr. Hangreen could pick up near (x, z): a person lies
   * across his shoulders as a rag doll and is thrown as one; a dog is carried and thrown as a
   * point, landing knocked over (specs/37-superheroes.md).
   */
  carriables(x: number, z: number, range: number): Carriable[] {
    const out: Carriable[] = [];
    for (const p of this.people) {
      if (p.carried || Math.hypot(p.x - x, p.z - z) > range + 1) continue;
      const height = p.child ? 1.3 : 1.72;
      out.push({
        kind: 'person',
        x: p.x,
        z: p.z,
        y0: p.y,
        y1: p.y + 1.7,
        radius: 0.35,
        police: p.officer,
        ref: { on: 'person', id: p.id },
        hold: (at, yaw) => {
          if (!p.carried) {
            if (p.cycle) p.fallen = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
            this.cry({ who: 'person', what: 'startled', x: p.x, z: p.z, id: p.id, child: p.child, look: p.look });
            Object.assign(p, { carried: true, cycle: null, panic: 0, held: 0, webbed: 0, speed: 0, bench: null });
          }
          p.doll = Ragdoll.lying(height, at, yaw);
          Object.assign(p, { x: at.x, y: at.y - 0.9, z: at.z, down: hitRules.lie });
        },
        toss: (velocity) => {
          p.carried = false;
          this.knock(p, velocity);
          return true;
        },
      });
      const dog = p.dog;
      if (!dog || dog.carried || Math.hypot(dog.x - x, dog.z - z) > range + 1) continue;
      out.push({
        kind: 'animal',
        x: dog.x,
        z: dog.z,
        y0: dog.y,
        y1: dog.y + 0.6,
        radius: 0.3,
        ref: { on: 'dog', id: p.id },
        hold: (at) => {
          if (!dog.carried) this.cry({ who: 'dog', what: 'yelp', x: dog.x, z: dog.z, id: p.id, child: p.child, look: p.look });
          Object.assign(dog, { carried: true, down: 3, webbed: 0, x: at.x, y: at.y - 0.3, z: at.z });
          // Its owner panics.
          p.panic = 8;
          p.threat = { x: at.x, z: at.z };
        },
        toss: () => false,
        place: (at) => Object.assign(dog, { x: at.x, y: at.y - 0.3, z: at.z }),
        land: () => Object.assign(dog, { carried: false, down: 2.5, y: this.world.ground(dog.x, dog.z, dog.y + 2).y }),
      });
    }
    return out;
  }

  /** Webshot's web: tied up standing for 8 s, then they break free and run from `from`. */
  web(p: Person, from: Point) {
    if (p.doll || p.cycle) {
      // A rider or someone already down is knocked over instead (well, off the bike).
      if (p.cycle) this.knock(p, new V3(0, 0, 0), {}, hitRules.lie);
      return;
    }
    if (p.webbed <= 0) this.cry({ who: 'person', what: 'startled', x: p.x, z: p.z, id: p.id, child: p.child, look: p.look });
    Object.assign(p, { webbed: webRules.hold.person, held: 0, panic: 0, speed: 0, hop: 0, alarm: 0 });
    p.threat = { x: from.x, z: from.z };
    if (p.bench) p.bench.phase = 'back';
  }

  /** A web over an NPC car's windshield: it stops dead for 6 s. */
  webCar(car: NpcCar) {
    car.webbed = webRules.hold.car;
    car.rolling = false;
    car.stunned = Math.max(car.stunned, webRules.hold.car);
    car.speed = 0;
  }

  /**
   * Takes damage points off an NPC car. At zero it stalls for good, catches fire and the driver
   * runs; well past zero it explodes (specs/36-explosions.md).
   */
  damageCar(car: NpcCar, damage: number) {
    if (car.burnt) return;
    // Once stalled, each hit counts from zero again: only a big one sets it off early.
    const left = (car.disabled ? 0 : car.health) - damage;
    car.health = left;
    if (burns(specs[car.style])) {
      const next = fate(left, toughnessOf[car.style]);
      if (next === 'explode') car.fire = car.fire > 0 ? Math.min(car.fire, blastRules.chain) : blastRules.chain;
      else if (next === 'fire' && car.fire <= 0) car.fire = blastRules.fuse;
    }
    if (car.disabled || left > 0) return;
    this.abandon(car);
  }

  /** Driven over by a tank: flattened and wrecked, not set alight; its driver runs off. */
  crushCar(car: NpcCar) {
    if (car.crushed || car.burnt) return;
    car.crushed = true;
    car.health = Math.min(car.health, 0);
    if (!car.disabled) this.abandon(car);
  }

  /**
   * A player's vehicle (or Mr. Hangreen) runs into `car`, which stops for 3 s. Hit from
   * behind, by something at `from`, it rolls on as it brakes: stopping dead, it was a wall
   * that turned a nudge at speed into a crash.
   */
  bump(car: NpcCar, from?: Point) {
    if (car.disabled) {
      car.speed = 0;
      return;
    }
    const behind = from && -Math.sin(car.yaw) * (from.x - car.x) - Math.cos(car.yaw) * (from.z - car.z) < -car.length / 4;
    // Already stopping dead: a second touch doesn't set it rolling.
    car.rolling = Boolean(behind) && (car.stunned <= 0 || car.rolling === true);
    if (!car.rolling) car.speed = 0;
    car.stunned = 3;
  }

  /** A car that stops for good: its driver gets out and runs from it. */
  private abandon(car: NpcCar) {
    car.disabled = true;
    car.stunned = Infinity;
    car.speed = 0;
    const driver = this.addPerson(car.edge, car.forward, car.s);
    driver.cycle = null;
    driver.dog = null;
    driver.side = car.lane - (car.width / 2 + 0.7);
    driver.panic = 8;
    driver.threat = { x: car.x, z: car.z };
    this.placePerson(driver);
  }

  /** Burning cars count down; each one that goes up is left a burnt shell and reported. */
  private burn(dt: number) {
    for (const car of this.cars) {
      if (car.fire <= 0) continue;
      car.fire -= dt;
      if (car.fire > 0) continue;
      car.fire = 0;
      car.burnt = true;
      this.explosions.push({ x: car.x, y: car.y + car.height * 0.5, z: car.z });
    }
  }

  /** Removes every NPC car, pedestrian and airplane. */
  clear() {
    this.honks.length = 0;
    this.cries.length = 0;
    this.cars.length = 0;
    this.people.length = 0;
    this.boxes = [];
    this.hash.clear();
  }

  /** How many cars and people the town keeps for its players (see `townShare`). */
  private wanted(town: Town) {
    const share = townShare(town.players.length);
    // Halloween night doubles the pedestrians in the neighborhood you're in (specs/52-autumn.md#r4--halloween-night).
    const busier = this.evening ? Math.max(1, ...town.players.map((p) => this.evening!.people(p))) : 1;
    const most = { cars: Math.round(this.options.cars * share), people: Math.round(this.options.people * share * busier) };
    if (!this.options.fullAt) return most;
    // Each player's roads count (specs/06-living-town.md#traffic).
    const room = town.players.map((p) => this.room(p));
    return {
      cars: Math.min(most.cars, room.reduce((n, r) => n + r.cars, 0)),
      people: Math.min(most.people, room.reduce((n, r) => n + r.people, 0)),
    };
  }

  /**
   * How many cars and people the roads round (x, z) call for: the full numbers for `fullAt`'s
   * km of road to drive within the cars' respawn reach and to walk within the people's, and
   * proportionally fewer for less. The km are found once for each 50 m cell, from the road there
   * in 25 m cells.
   */
  room(at: Point) {
    const full = this.options.fullAt;
    const busier = this.evening?.people(at) ?? 1;
    if (!full) return { cars: this.options.cars, people: Math.round(this.options.people * busier) };
    const km = this.kmRound(at);
    return {
      cars: Math.round(this.options.cars * Math.min(1, km.cars / full.cars)),
      people: Math.round(this.options.people * busier * Math.min(1, km.people / full.people)),
    };
  }

  private kmRound(at: Point) {
    const key = `${Math.floor(at.x / 50)},${Math.floor(at.z / 50)}`;
    const known = this.kmAt.get(key);
    if (known) return known;
    const center = { x: (Math.floor(at.x / 50) + 0.5) * 50, z: (Math.floor(at.z / 50) + 0.5) * 50 };
    const km = (cells: Map<string, number>, reach: number) => {
      let meters = 0;
      const c0 = Math.floor((center.x - reach) / 25),
        c1 = Math.floor((center.x + reach) / 25),
        r0 = Math.floor((center.z - reach) / 25),
        r1 = Math.floor((center.z + reach) / 25);
      for (let c = c0; c <= c1; c++)
        for (let r = r0; r <= r1; r++) {
          const m = cells.get(`${c},${r}`);
          if (m && Math.hypot((c + 0.5) * 25 - center.x, (r + 0.5) * 25 - center.z) <= reach) meters += m;
        }
      return meters / 1000;
    };
    const found = { cars: km(this.roadCells.cars, this.respawn.cars[1]), people: km(this.roadCells.people, this.respawn.people[1]) };
    if (this.kmAt.size > 4096) this.kmAt.clear();
    this.kmAt.set(key, found);
    return found;
  }

  step(dt: number, town: Town) {
    this.time += dt;
    this.burn(dt);
    const players = town.players;
    if (!players.length) return;
    if (town.dinoThreats?.length) for (const p of this.people) {
      if (p.down > 0 || p.carried) continue;
      const danger = visibleDino(town, p);
      if (!danger) continue;
      if (p.panic <= 0) p.startledByDino = true;
      p.panic = Math.max(3, p.panic);
      p.held = 0;
      p.threat = danger;
      if (p.bench) p.bench.phase = 'back';
    }
    // Halloween night's crowd, blockades and their officers (specs/52-autumn.md#r4--halloween-night)
    // come and go by their own rules; the town's numbers count everyone else.
    const evening = this.evening;
    evening?.step(dt, town);
    let blockades = 0,
      crowd = 0;
    for (const c of this.cars) if (c.blockade !== undefined) blockades++;
    for (const p of this.people) if (p.crowd) crowd++;
    const wanted = this.wanted(town);
    // Respawn anything that fell too far behind every player, around whichever player has the
    // fewest near them. Each player's ring of roads is found once per step and shared. A search
    // that came up empty isn't made again for a second, unless the player has gone 50 m on:
    // out over the water, scanning the whole network each step slowed every step.
    this.failed = this.failed.filter((d) => this.time - d.at < 1);
    const respawner = (edges: Edge[], [min, max]: [number, number], cars: boolean, range: number, list: Point[]) => {
      const kind = cars ? 'cars' : 'people';
      const near = players.map((pl) => list.filter((q) => Math.hypot(q.x - pl.x, q.z - pl.z) <= range).length);
      const rings: (Edge[] | undefined)[] = [];
      const stuck = players.map((pl) => this.failed.some((d) => d.kind === kind && Math.hypot(d.x - pl.x, d.z - pl.z) < 50));
      /** A spot, or null if none was found. */
      return () => {
        let i = -1;
        for (let k = 0; k < players.length; k++) if (!stuck[k] && (i < 0 || near[k] < near[i])) i = k;
        if (i < 0) return null;
        const player = players[i];
        const spot = this.pick(edges, player, min, max, cars, (rings[i] ??= this.ring(edges, player, min, max)), (x, z) =>
          players.every((o) => o === player || Math.hypot(o.x - x, o.z - z) >= min),
        );
        if (!spot) {
          stuck[i] = true;
          this.failed.push({ kind, x: player.x, z: player.z, at: this.time });
        } else near[i]++;
        return spot;
      };
    };
    const carSpot = respawner(this.carEdges, this.respawn.cars, true, this.despawn.cars, this.cars);
    const personSpot = respawner(this.walkEdges, this.respawn.people, false, this.despawn.people, this.people);
    // Those left far behind with nowhere yet to go (out at sea, say) wait where they are rather
    // than drive on: twice the despawn range off, no one is near enough to see them.
    const waiting = new Set<NpcCar | Person>();
    const wait = (q: NpcCar | Person) => farFromAll(town, q.x, q.z, 2 * this.despawn.cars) && waiting.add(q);
    for (const car of [...this.cars]) {
      if (car.blockade !== undefined) continue;
      // Planned a turn into a street just closed for Halloween night: thinks again.
      if (car.next && !car.turn && this.shut(car.next.edge) && !this.shut(car.edge)) car.next = null;
      // Still on a closed street with nobody near enough to see it: gone, to come round elsewhere.
      const closedOn = this.shut(car.edge) && farFromAll(town, car.x, car.z, 80);
      if (car.stranded || closedOn || farFromAll(town, car.x, car.z, this.despawn.cars)) {
        // More than the players' roads call for: it goes rather than coming round again.
        if (this.options.fullAt && this.cars.length - blockades > wanted.cars) {
          this.cars.splice(this.cars.indexOf(car), 1);
          this.boxes = this.boxes.filter((b) => b.car !== car);
          continue;
        }
        const spot = carSpot();
        if (spot) this.reset(car, spot.edge, spot.forward, spot.s);
        else if (closedOn) {
          this.cars.splice(this.cars.indexOf(car), 1);
          this.boxes = this.boxes.filter((b) => b.car !== car);
        } else if (!car.stranded) wait(car);
      }
    }
    // Drivers whose cars were taken add to the crowd; let the extras go once out of range.
    for (let i = this.people.length - 1; i >= 0 && this.people.length - crowd > wanted.people; i--)
      if (!this.people[i].crowd && farFromAll(town, this.people[i].x, this.people[i].z, this.despawn.people)) this.people.splice(i, 1);
    for (const p of this.people)
      if (!p.crowd && farFromAll(town, p.x, p.z, this.despawn.people)) {
        const spot = personSpot();
        if (!spot) wait(p);
        else {
          // Someone new, as far as anyone can tell: nothing carried over from where they were.
          Object.assign(p, { edge: spot.edge, forward: spot.forward, s: spot.s, push: { x: 0, z: 0 }, hop: 0, lift: 0, doll: null, fallen: null, down: 0, bench: null, panic: 0, held: 0, webbed: 0, crossing: false, waiting: 0, ease: undefined });
          p.baseSide = p.side = this.sidewalk(spot.edge);
          this.placePerson(p);
          p.dest = this.destination(p);
          evening?.dress(p);
        }
      }
    // Fill up to the town's numbers (cars the players have taken, or players joining), one per step.
    if (this.cars.length - blockades < wanted.cars) {
      const spot = carSpot();
      if (spot) this.addCar(spot.edge, spot.forward, spot.s);
    }
    if (this.people.length - crowd < wanted.people) {
      const spot = personSpot();
      if (spot) this.addPerson(spot.edge, spot.forward, spot.s);
    }
    this.theirs = town.vehicles.map((v) => {
      const flat = Math.hypot(v.velocity.x, v.velocity.z);
      const way = flat > 0.5 ? { x: v.velocity.x / flat, z: v.velocity.z / flat } : { x: v.forward.x, z: v.forward.z };
      const l = Math.hypot(way.x, way.z) || 1;
      const reach = v.circles.reduce((m, c) => Math.max(m, Math.hypot(c.x - v.position.x, c.z - v.position.z) + c.radius), 1);
      return { x: v.position.x, z: v.position.z, fx: way.x / l, fz: way.z / l, speed: flat, length: 2 * reach };
    });
    // Things NPC cars stop for (or swerve around): the players' vehicles, players on foot and people.
    const blockers: Blocker[] = [];
    for (const v of town.vehicles) {
      const parked = !v.driver && Math.abs(v.speed) < 0.5;
      const stopped = !!v.driver && Math.abs(v.speed) < 0.5;
      for (const c of v.circles) blockers.push({ ...c, kind: 'vehicle', parked, stopped });
    }
    this.parked = blockers.filter((b) => b.parked);
    // Moved a meter or more, come or gone: their lanes are found again. (Compared as numbers: a
    // string of them all, built every step, cost more than the rest of this.)
    let moved = this.parked.length * 2 !== this.parkedAt.length;
    for (let i = 0; !moved && i < this.parked.length; i++) moved = Math.round(this.parked[i].x) !== this.parkedAt[2 * i] || Math.round(this.parked[i].z) !== this.parkedAt[2 * i + 1];
    if (moved) {
      this.parkedAt = this.parked.flatMap((b) => [Math.round(b.x), Math.round(b.z)]);
      this.findParkedLanes();
      // Plans made before: think again about turning into a street now blocked.
      for (const car of this.cars) if (car.next && !car.turn && this.parkedIn(car.next.edge, car.next.forward)) car.next = null;
    }
    for (const pl of players) if (pl.foot) blockers.push({ x: pl.foot.x, z: pl.foot.z, radius: 0.4, kind: 'walker', down: pl.helpless });
    for (const p of this.people) blockers.push({ x: p.x, z: p.z, radius: 0.35, kind: 'person' });
    // Deer, monsters and loose horses in the road: stopped for, or steered round, like people.
    for (const source of this.creatures) for (const c of source()) blockers.push({ x: c.x, z: c.z, radius: c.radius, kind: 'animal' });
    // A wrecked NPC car never moves again: it's in the way like an empty parked one.
    for (const box of this.boxes) if (box.car.disabled) for (const c of box.circles) blockers.push({ x: c.x, z: c.z, radius: c.radius, kind: 'vehicle', parked: true, wreck: box.car });
    // Sirens on the road: the players' and the town's own cruisers with their lights on.
    this.sirens = [];
    for (const v of town.vehicles) if (v.siren) this.sirens.push({ x: v.position.x, z: v.position.z, fx: v.forward.x, fz: v.forward.z });
    for (const c of this.cars) if (c.siren && !c.disabled) this.sirens.push({ x: c.x, z: c.z, fx: -Math.sin(c.yaw), fz: -Math.cos(c.yaw) });
    this.rebuildHash();
    this.gridBlockers(blockers);
    // (A blockade's cruiser stays parked across the lane.)
    for (const car of this.cars) if (!waiting.has(car) && car.blockade === undefined) this.drive(car, dt, blockers, town);
    this.rebuildBoxes();
    const movers = town.vehicles
      .filter((v) => !v.sleeping && Math.abs(v.speed) > 3)
      .map((v) => ({ body: v, width: v.width, speed: Math.abs(v.speed) }));
    // Everything moving that can run into people.
    const hitters: Hitter[] = [];
    hitters.push(...this.hitters(town.vehicles.filter((v) => !v.reported)));
    for (const box of this.boxes)
      if (Math.abs(box.car.speed) > 0.5) hitters.push({ circles: box.circles, velocity: box.velocity, driver: null, car: box.car });
    this.collide(hitters);
    for (const p of this.people) if (!waiting.has(p)) this.walk(p, dt, town, movers, hitters);
    // Everyone's walk cycle, from where their id sets it.
    for (const p of this.people) {
      const g = (p.gait ?? hash01(`person:${p.id}`, 0)) + cycleRate(p.speed, p.child ? 1.3 : 1.75) * dt;
      p.gait = g - Math.floor(g);
    }
    this.air?.step(dt, town);
    // An airplane shot down blew up where it came down.
    if (this.air?.explosions.length) this.explosions.push(...this.air.explosions.splice(0));
  }

  /** Kinematic boxes for collisions with the players' vehicles, from where the cars are now. */
  rebuildBoxes() {
    this.boxes = this.cars.map((car) => {
      const fx = -Math.sin(car.yaw),
        fz = -Math.cos(car.yaw);
      // Right is (-fz, fx); body circles run from the nose (z = 0) backward.
      const circles = bodyCircles(car.length, car.width).map((c) => {
        const t = car.length / 2 - c.z;
        return { x: car.x + fx * t - fz * c.x, z: car.z + fz * t + fx * c.x, radius: c.radius, y0: car.y + 0.15, y1: car.y + car.height };
      });
      return {
        car,
        circles,
        police: car.style === 'police',
        velocity: new V3(fx * car.speed, 0, fz * car.speed),
        // A tank drives over it (or through what's left).
        crushed: car.crushed,
        crush: crushable(specs[car.style]) ? () => this.crushCar(car) : undefined,
        onHit: (from?: Point) => this.bump(car, from),
        // Hit hard, a car with its driver still in it is thrown out of traffic as a real one
        // (specs/06-living-town.md#being-hit); a wreck or a shell stays where it is.
        ...(car.disabled || car.burnt || car.crushed || car.fire > 0 ? {} : { id: car.id, mass: specs[car.style].mass }),
      };
    });
  }

  /** Vehicles moving fast enough to run into people. */
  private hitters(vehicles: TownVehicle[]): Hitter[] {
    const out: Hitter[] = [];
    for (const v of vehicles) {
      if (v.sleeping || Math.hypot(v.velocity.x, v.velocity.z) < 0.5) continue;
      out.push({ circles: v.circles, velocity: v.velocity, driver: v.driver, body: v.body ?? undefined });
    }
    return out;
  }

  /**
   * In a shared town, this device's own vehicles against the people as drawn: those they run
   * into fall at once (and go to the server), rather than a moment later from its snapshots.
   * Returns the people knocked over.
   */
  runOver(vehicles: TownVehicle[]): Person[] {
    const before = new Set(this.people.filter((p) => p.doll));
    this.collide(this.hitters(vehicles));
    return this.people.filter((p) => p.doll && !before.has(p));
  }

  /** A player's vehicle ran into person `id` at `velocity`, as their device reports. */
  strikePerson(id: number, velocity: V3) {
    const p = this.people.find((q) => q.id === id);
    if (!p || p.doll || p.down > 0) return false;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (speed <= hitRules.speed) return false;
    this.struck(p, { circles: [], velocity, driver: null }, velocity.x / speed, velocity.z / speed, speed);
    return true;
  }

  private reset(car: NpcCar, edge: Edge, forward: boolean, s: number) {
    Object.assign(car, {
      edge,
      forward,
      s,
      laneIndex: 0,
      speed: edgeLimit(edge) * 0.6,
      stunned: 0,
      webbed: 0,
      waiting: 0,
      ghost: 0,
      blockedBy: null,
      next: null,
      turning: false,
      turn: null,
      avoid: 0,
      calm: 0,
      stopWait: 0,
      cleared: null,
      yellow: null,
      annoyed: 0,
      lastHonk: -Infinity,
      health: toughnessOf[car.style],
      disabled: false,
      fire: 0,
      burnt: false,
      crushed: false,
      yieldWait: 0,
      crossWait: 0,
      parkedWait: 0,
      stranded: false,
      pullOver: 0,
      emergency: 0,
      shaken: 0,
      dwell: 0,
      served: null,
      parkAt: null,
      lookedFor: null,
      // A school bus's flashing lights stayed on, and traffic kept pulling over for it.
      siren: false,
      rolling: false,
    });
    car.laneIndex = Math.floor(this.rand() * laneCount(edge, forward));
    car.lane = laneOffset(edge, forward, car.laneIndex);
    this.place(car);
  }

  private rebuildHash() {
    this.hash.clear();
    for (const car of this.cars) {
      const k = Math.floor(car.x / 30) * 65536 + Math.floor(car.z / 30);
      let list = this.hash.get(k);
      if (!list) this.hash.set(k, (list = []));
      list.push(car);
    }
  }

  /** Files this step's blockers by 30 m cell, for {@link blockersNear}. */
  private gridBlockers(blockers: Blocker[]) {
    for (const list of this.blockerCells.values()) list.length = 0;
    this.everywhere.length = 0;
    this.blockerReach = 0;
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      if (b.kind === 'walker') {
        this.everywhere.push(i);
        continue;
      }
      this.blockerReach = Math.max(this.blockerReach, b.radius);
      const k = Math.floor(b.x / 30) * 65536 + Math.floor(b.z / 30);
      let list = this.blockerCells.get(k);
      if (!list) this.blockerCells.set(k, (list = []));
      list.push(i);
    }
    // Cells left empty for a while are dropped, so the map doesn't grow along a long drive.
    if (this.blockerCells.size > 4096) for (const [k, list] of this.blockerCells) if (!list.length) this.blockerCells.delete(k);
  }

  /**
   * The blockers that can matter to `car`, in the order they came: any within `reach` of it,
   * and the players on foot. Reused between calls.
   */
  private blockersNear(car: NpcCar, reach: number, blockers: Blocker[]): Blocker[] {
    if (!this.blockerGrid) return blockers;
    const index = this.candidateIndex;
    index.length = 0;
    for (const i of this.everywhere) index.push(i);
    const r = reach + this.blockerReach;
    const x0 = Math.floor((car.x - r) / 30),
      x1 = Math.floor((car.x + r) / 30),
      z0 = Math.floor((car.z - r) / 30),
      z1 = Math.floor((car.z + r) / 30);
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const list = this.blockerCells.get(cx * 65536 + cz);
        if (list) for (const i of list) index.push(i);
      }
    index.sort((a, b) => a - b);
    const out = this.candidates;
    out.length = 0;
    for (const i of index) out.push(blockers[i]);
    return out;
  }

  private nearbyCars(x: number, z: number) {
    const out: NpcCar[] = [];
    const cx = Math.floor(x / 30),
      cz = Math.floor(z / 30);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const list = this.hash.get((cx + i) * 65536 + cz + j);
        if (list) out.push(...list);
      }
    return out;
  }

  private sirens: Siren[] = [];

  /** Empty parking spots along a street going one way, from the game (single player only). */
  vacancies?: (edge: Edge, forward: boolean) => Vacancy[];
  /** Chance a car looks to park on a street with an empty spot (tests set it to 1). */
  parkingChance = parkingRules.chance;
  /** Cars that have just parked: which car, which spot, and its model and color, for the game to draw it there. */
  readonly arrivals: { car: number; id: number; style: CarStyle; paint: number }[] = [];

  /** A car pulling in to park: the speed it may go and whether it's pulling over; null if it isn't parking. */
  private parking(car: NpcCar): { target: number; over: boolean } | null {
    if (car.turn || car.disabled || car.stranded || car.siren || !parkedStyles.includes(car.style)) return null;
    if (!car.parkAt && car.lookedFor !== car.edge) {
      car.lookedFor = car.edge;
      const front = car.s + car.length / 2;
      const ahead = (this.vacancies?.(car.edge, car.forward) ?? []).filter((v) => v.s - front > parkingRules.ahead).sort((a, b) => a.s - b.s)[0];
      if (ahead && this.rand() < this.parkingChance) car.parkAt = ahead;
    }
    const v = car.parkAt;
    if (!v) return null;
    if (v.edge !== car.edge || v.forward !== car.forward) {
      car.parkAt = null;
      return null;
    }
    const left = v.s - car.s;
    if (left < 1 && car.speed < 0.5) {
      // Parked: the game draws it there now; this car goes back to traffic elsewhere.
      this.arrivals.push({ car: car.id, id: v.id, style: car.style, paint: car.paint });
      car.parkAt = null;
      car.stranded = true;
      return { target: 0, over: true };
    }
    return { target: Math.sqrt(2 * 2.5 * Math.max(0, left - 0.5)), over: left < 20 };
  }

  /**
   * A parked car at `at` pulling out into traffic, as `style` in `paint`: the town's car farthest
   * from it (out of everyone's way) comes to life there instead, stopped at the curb, and eases
   * into the lane going the way it faces. Null if no street is near enough.
   */
  pullOut(at: { x: number; z: number; yaw: number }, style: CarStyle, paint: number): NpcCar | null {
    let best: { edge: Edge; along: number; d: number } | null = null;
    // The streets through its cell and the ones around it.
    const cx = Math.floor(at.x / 50),
      cz = Math.floor(at.z / 50);
    const edges = new Set<Edge>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of this.edgeGrid.get(`${cx + i},${cz + j}`) ?? []) edges.add(e);
    for (const e of edges) {
      let along = 0;
      for (let k = 1; k < e.points.length; k++) {
        const a = e.points[k - 1],
          b = e.points[k];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        const t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (len * len)));
        const d = Math.hypot(a.x + dx * t - at.x, a.z + dz * t - at.z);
        if (d < (best?.d ?? 12)) best = { edge: e, along: along + len * t, d };
        along += len;
      }
    }
    const car = [...this.cars].filter((c) => !c.disabled && c.style !== 'bus' && c.style !== 'schoolBus').sort((a, b) => Math.hypot(b.x - at.x, b.z - at.z) - Math.hypot(a.x - at.x, a.z - at.z))[0];
    if (!best || !car) return null;
    // The way it faces along the street.
    const e = best.edge;
    const ahead = this.pointAt(e, true, Math.min(e.length, best.along + 5), 0),
      behind = this.pointAt(e, true, Math.max(0, best.along - 5), 0);
    const along = (ahead.x - behind.x) * -Math.sin(at.yaw) + (ahead.z - behind.z) * -Math.cos(at.yaw);
    const forward = e.oneway ? true : along >= 0;
    const spec = specs[style];
    if (spec.kind !== 'car') return null;
    Object.assign(car, { style, paint, length: spec.length, width: spec.width, height: spec.height, health: toughnessOf[style], siren: false });
    this.reset(car, e, forward, forward ? best.along : e.length - best.along);
    car.laneIndex = laneCount(e, forward) - 1;
    car.lane = laneOffset(e, forward, car.laneIndex);
    // From the curb: it eases over into its lane as it sets off.
    const p = this.pointAt(e, forward, car.s, car.lane);
    const right = { x: Math.cos(at.yaw), z: -Math.sin(at.yaw) };
    car.avoid = Math.max(0, Math.min(2, (at.x - p.x) * right.x + (at.z - p.z) * right.z));
    car.speed = 0;
    this.place(car);
    return car;
  }

  /** Somewhere within walking distance of `from` for a townsperson to head for, other than `not`; null with nowhere to go. */
  private destination(from: Point, not?: Point | null): Point | null {
    const R = pedestrianRules;
    // A group of trick-or-treaters heads for the next lit door (specs/52-autumn.md#r4--halloween-night).
    if ((from as Partial<Person>).crowd) {
      const door = this.evening?.destination(from as Person);
      if (door !== undefined) return door;
    }
    // When the crowds are out, half head for a festive tree within reach.
    if (this.crowdOut() && this.rand() < crowdVisit.toTree) {
      const tree = (this.options.festive?.places ?? []).find((d) => d !== not && Math.hypot(d.x - from.x, d.z - from.z) <= R.range);
      if (tree) return tree;
    }
    const list = (this.options.destinations ?? []).filter((d) => d !== not && Math.hypot(d.x - from.x, d.z - from.z) <= R.range);
    return list.length ? list[Math.floor(this.rand() * list.length)] : null;
  }

  /** Bus stops: every 400 m along the big roads both ways, and by each school. */
  readonly busStops: BusStop[] = [];

  private buildBusStops() {
    const R = busRules;
    // Along the big roads, each way: every `every` m along a long edge, or in the middle of a
    // shorter one, as long as no stop the same way stands within `spacing` m.
    // Placed stops on a grid of `spacing`-sized cells, with the way each faces, to check nearby ones only.
    const grid = new Map<string, { x: number; z: number; fx: number; fz: number }[]>();
    const cell = (x: number, z: number) => `${Math.floor(x / R.spacing)},${Math.floor(z / R.spacing)}`;
    const taken = (x: number, z: number, fx: number, fz: number) => {
      const cx = Math.floor(x / R.spacing),
        cz = Math.floor(z / R.spacing);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const b of grid.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(b.x - x, b.z - z) < R.spacing && b.fx * fx + b.fz * fz > 0.3) return true;
      return false;
    };
    for (const e of this.carEdges) {
      if (e.kind > Kind.Tertiary || e.length < R.shortest) continue;
      for (const forward of e.oneway ? [true] : [true, false]) {
        const spots: number[] = [];
        if (e.length < R.first + 60) spots.push(e.length / 2);
        else for (let s = R.first; s < e.length - 60; s += R.every) spots.push(s);
        for (const s of spots) {
          const p = this.pointAt(e, forward, s, laneOffset(e, forward, laneCount(e, forward) - 1) + R.over + 1.4);
          const q = this.pointAt(e, forward, Math.min(e.length, s + 5), 0),
            o = this.pointAt(e, forward, Math.max(0, s - 5), 0);
          const l = Math.hypot(q.x - o.x, q.z - o.z) || 1;
          const fx = (q.x - o.x) / l,
            fz = (q.z - o.z) / l;
          if (taken(p.x, p.z, fx, fz)) continue;
          const k = cell(p.x, p.z);
          grid.set(k, [...(grid.get(k) ?? []), { x: p.x, z: p.z, fx, fz }]);
          this.busStops.push({ edge: e, forward, s, x: p.x, z: p.z, school: false });
        }
      }
    }
    for (const school of this.options.schools ?? []) {
      let best: { edge: Edge; along: number; d: number } | null = null;
      // The streets through the 50 m cells within reach of it.
      const cx = Math.floor(school.x / 50),
        cz = Math.floor(school.z / 50),
        reach = Math.ceil(R.school / 50);
      const near = new Set<Edge>();
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (const e of this.edgeGrid.get(`${cx + i},${cz + j}`) ?? []) near.add(e);
      for (const e of near) {
        let along = 0;
        for (let k = 1; k < e.points.length; k++) {
          const a = e.points[k - 1],
            b = e.points[k];
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const len = Math.hypot(dx, dz) || 1;
          const t = Math.max(0, Math.min(1, ((school.x - a.x) * dx + (school.z - a.z) * dz) / (len * len)));
          const d = Math.hypot(a.x + dx * t - school.x, a.z + dz * t - school.z);
          if (d < (best?.d ?? R.school)) best = { edge: e, along: along + len * t, d };
          along += len;
        }
      }
      if (!best) continue;
      for (const forward of best.edge.oneway ? [true] : [true, false]) {
        const s = Math.max(10, Math.min(best.edge.length - 10, forward ? best.along : best.edge.length - best.along));
        const p = this.pointAt(best.edge, forward, s, laneOffset(best.edge, forward, 0) + R.over + 1.4);
        this.busStops.push({ edge: best.edge, forward, s, x: p.x, z: p.z, school: true });
      }
    }
  }

  /**
   * A bus at or nearing its next stop: the speed it may go, and whether it's pulling in. A city
   * bus serves the city's stops, the school bus the schools'. Null for anything else.
   */
  private busStop(car: NpcCar, dt: number): { target: number; over: boolean } | null {
    const school = car.style === 'schoolBus';
    if ((car.style !== 'bus' && !school) || car.turn) return null;
    const R = busRules;
    if (car.dwell > 0) {
      car.dwell = Math.max(0, car.dwell - dt);
      car.siren = school && car.dwell > 0;
      return { target: 0, over: true };
    }
    const front = car.s + car.length / 2;
    let next: BusStop | null = null;
    for (const stop of this.busStops)
      if (stop.edge === car.edge && stop.forward === car.forward && stop.school === school && stop !== car.served && stop.s > front - 2 && (!next || stop.s < next.s)) next = stop;
    if (!next) return null;
    const ahead = next.s - front;
    if (ahead > 45) return null;
    if (ahead < 1.5 && car.speed < 0.5) {
      car.dwell = school ? R.schoolDwell : R.dwell;
      car.served = next;
      car.siren = school;
      return { target: 0, over: true };
    }
    return { target: Math.sqrt(2 * 2.5 * Math.max(0, ahead - 0.5)), over: ahead < 25 };
  }

  /** A crash at (x, z): drivers nearby slow to a crawl going past it, and honk. */
  crashed(x: number, z: number, impact: number) {
    if (impact <= 0) return;
    for (const c of this.cars) {
      if (c.disabled || Math.hypot(c.x - x, c.z - z) > reactionRules.reach) continue;
      c.shaken = reactionRules.shaken;
      if (this.time - c.lastHonk >= 1) {
        c.lastHonk = this.time;
        this.honks.push({ car: c.id, x: c.x, z: c.z, duration: 0.6 });
      }
    }
  }

  /**
   * A siren close behind going the same way, or just ahead coming the other way, on this street;
   * or on its way along a cross street into the junction just ahead: time to pull over.
   */
  private hearsSiren(car: NpcCar) {
    if (car.siren || car.turn) return false;
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    const R = pullOverRules;
    // The junction at the end of this street, if it's close.
    const left = car.edge.length - car.s;
    const end = left <= R.junction ? this.network.nodes[car.forward ? car.edge.b : car.edge.a] : null;
    return this.sirens.some((s) => {
      const rx = s.x - car.x,
        rz = s.z - car.z;
      const d = Math.hypot(rx, rz);
      if (d < 1) return false;
      const along = rx * fx + rz * fz;
      // Right of the car is (−fz, fx).
      const across = Math.abs(-rx * fz + rz * fx);
      const same = s.fx * fx + s.fz * fz;
      if (across <= R.lateral && ((along < 0 && d < R.behind && same > 0.3) || (along > 0 && d < R.ahead && same < -0.5))) return true;
      if (!end || Math.abs(same) > 0.7) return false;
      const jx = end.x - s.x,
        jz = end.z - s.z;
      const toJunction = Math.hypot(jx, jz);
      return toJunction < R.cross && jx * s.fx + jz * s.fz > toJunction * 0.5;
    });
  }

  private drive(car: NpcCar, dt: number, blockers: Blocker[], town: Town) {
    if (car.calm > 0) car.calm -= dt;
    if (car.webbed > 0) car.webbed = Math.max(0, car.webbed - dt);
    if (car.stunned > 0) {
      car.stunned -= dt;
      car.blockedBy = null;
      if (car.rolling) {
        car.speed = Math.max(0, car.speed - reactionRules.brake * dt);
        car.rolling = car.speed > 0;
        this.advance(car, car.speed * dt);
        this.place(car);
      } else car.speed = 0;
      return;
    }
    if (car.stranded) {
      car.speed = 0;
      return;
    }
    if (car.ghost > 0) car.ghost -= dt;
    // Driving for the conditions on a snowy road (checked now and then, not every step).
    const slick = this.slippery(car, dt);
    const wary = slick ? winterTraffic.gap : 1;
    const limit = edgeLimit(car.edge) * (wary > 1 ? winterTraffic.speed : 1);
    // Slowing and turning as the grip allows: 3 m/s² planned, and 5 or 7 m/s through a turn, on a dry road.
    const braking = slick?.braking ?? dryBraking;
    let target = limit;
    // Waiting at the line for a car already turning onto the same road: the car it's held up by,
    // so a ring of cars each waiting on the next is seen as a gridlock and broken.
    let merging: NpcCar | null = null;
    // Plan the next road and slow for the junction; on multi-lane roads, plan far enough ahead
    // to get into the right lane.
    const remaining = car.turn ? 0 : car.edge.length - car.s;
    const lanes = laneCount(car.edge, car.forward);
    if (!car.next && remaining < (lanes > 1 ? 100 : 60)) car.next = this.chooseNext(car);
    if (!car.turn) {
      if (car.next) {
        const out = this.heading(car.next.edge, car.next.forward, false);
        const here = this.heading(car.edge, car.forward, true);
        const angle = Math.acos(Math.max(-1, Math.min(1, out.dx * here.dx + out.dz * here.dz)));
        const atNode = angle > 0.35 ? braking.turn(angle, car.length) : Math.min(limit, edgeLimit(car.next.edge));
        target = Math.min(target, Math.sqrt(atNode * atNode + 2 * braking.plan * Math.max(0, remaining - 6)));
      } else target = Math.min(target, Math.sqrt(2 * braking.plan * Math.max(0, remaining - 4)));
      const merge = this.yieldMerge(car);
      if (merge < 0.3) merging = this.mergingWith;
      target = Math.min(target, this.forBends(car, braking), this.obey(car, dt), this.yieldLeft(car, dt), merge, this.yieldCross(car, dt));
      this.keepLane(car, lanes, dt);
    } else target = Math.min(target, this.turnSpeed(car, braking));
    // Look ahead for anything in the lane.
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    const look = 12 + car.speed * 2.5;
    let blocker: NpcCar | null = merging;
    // The nearest thing in the lane ahead, for deciding whether to stamp on the brakes.
    let nearest = Infinity;
    const consider = (x: number, z: number, radius: number, other: NpcCar | null, across = radius) => {
      const rx = x - car.x,
        rz = z - car.z;
      const along = rx * fx + rz * fz;
      if (along <= 0 || along > look) return;
      const lateral = Math.abs(-rx * fz + rz * fx);
      if (lateral > car.width / 2 + across + 0.35) return;
      const gap = along - car.length / 2 - radius;
      nearest = Math.min(nearest, gap);
      const allowed = Math.max(0, (gap - 5 * wary) / (1.2 * wary));
      if (allowed < target) {
        target = allowed;
        blocker = other;
      }
    };
    if (car.ghost <= 0)
      for (const other of this.nearbyCars(car.x, car.z)) {
        // A wreck is looked for with the blockers below; only mid-turn, along the path.
        if (other === car || (other.disabled && !car.turn)) continue;
        // Through junctions, measure along the path, which the straight look ahead can't follow
        // round a bend: a car further round the same turn, or already on the road we turn onto.
        const ahead = this.pathAhead(car, other);
        if (ahead !== null) {
          const gap = ahead - (car.length + other.length) / 2;
          const allowed = Math.max(0, (gap - 3 * wary) / (1.2 * wary));
          if (gap < look && allowed < target) {
            target = allowed;
            blocker = other;
          }
          if (car.turn) continue;
        }
        // Ignore oncoming cars on the same street.
        const ofx = -Math.sin(other.yaw),
          ofz = -Math.cos(other.yaw);
        const cos = ofx * fx + ofz * fz;
        if (cos < -0.7) continue;
        // Its reach along our way and across it, by how it's turned: a car in the next lane is clear.
        const c = Math.abs(cos),
          sin = Math.sqrt(Math.max(0, 1 - c * c));
        consider(other.x, other.z, c * other.length / 2 + sin * other.width / 2, other, c * other.width / 2 + sin * other.length / 2);
      }
    let swerve = 0;
    let charging = false;
    let annoyed = false;
    let rude = false;
    let heldByParked = false;
    let room: boolean | undefined;
    // Nothing further off than this can be in the lane ahead or in the way of a swerve: the look
    // ahead or the 25 m swerve, whichever is longer, plus the width either side.
    const reach = Math.max(look, 25, car.length / 2 + 1) + car.width / 2 + 1.6;
    for (const b of this.blockersNear(car, reach, blockers)) {
      // Mid-turn the look along the path finds wrecks (and gets through them when stuck).
      if (b.wreck && (car.turn || car.ghost > 0)) continue;
      // Getting through an empty vehicle of yours it was held behind mid-turn.
      if (b.parked && car.turn && car.ghost > 0) continue;
      const rx = b.x - car.x,
        rz = b.z - car.z;
      const along = rx * fx + rz * fz;
      const lateral = -rx * fz + rz * fx;
      // Reckless drivers floor it at a pedestrian player standing in front of them.
      if (car.temper === 'reckless' && b.kind === 'walker') {
        if (b.down) car.calm = 10;
        if (car.calm <= 0 && along > 0 && along < 15 && Math.abs(lateral) < 3) {
          charging = true;
          swerve = clamp(lateral, -2, 2);
          continue;
        }
      }
      // Steering around, passing on the left: bold drivers around people and your vehicles, and
      // anyone around a vehicle of yours left empty in their lane, once they've waited 2 s
      // behind it. Never in the middle of a turn, and never into oncoming traffic.
      // (On a road with more lanes, a wreck is passed by changing lane.)
      if ((car.temper === 'bold' || (b.parked && car.annoyed > 2) || (b.stopped && car.annoyed > yourCarRules.wait && this.passable(car, b, along))) && !car.turn && !(b.wreck && lanes > 1)) {
        const clear = car.width / 2 + b.radius + 1.05;
        if (along > -car.length / 2 - 1 && along < 25 && lateral > -clear && lateral < clear + 0.5 && (room ??= this.oncomingClear(car))) {
          const need = clear - lateral;
          swerve = Math.min(swerve, car.avoid - need);
          target = Math.min(target, 4);
          // Too close to get around safely yet: wait (behind an empty one of yours, that counts
          // toward going elsewhere once you can't see it).
          if (along > 0 && along < car.length / 2 + b.radius + 1.5 && Math.abs(lateral) < car.width / 2 + b.radius + 0.2) {
            target = 0;
            if (b.parked) heldByParked = true;
          }
          if (b.kind !== 'person' && b.kind !== 'animal') annoyed = true;
          if (b.kind !== 'person' && b.kind !== 'animal' && !b.parked) rude = true;
          continue;
        }
      }
      const before = target;
      consider(b.x, b.z, b.radius, b.wreck ?? null);
      if (b.kind !== 'person' && b.kind !== 'animal' && target < before - 0.01 && target < 2) {
        annoyed = true;
        if (!b.parked) rude = true;
        else heldByParked = true;
      }
    }
    // Parking: pulling in to an empty spot ahead, and gone once stopped in it.
    const parking = this.parking(car);
    if (parking !== null) {
      target = Math.min(target, parking.target);
      if (parking.over) swerve = Math.max(swerve, parkingRules.over);
    }
    // A bus pulls in at its stop and waits; the school bus with its red lights flashing.
    const atStop = this.busStop(car, dt);
    if (atStop !== null) {
      target = Math.min(target, atStop.target);
      if (atStop.over) swerve = Math.max(swerve, busRules.over);
    }
    // A siren coming: ease over to the right and stop until it has gone by.
    car.pullOver = this.hearsSiren(car) ? pullOverRules.hold : Math.max(0, car.pullOver - dt);
    if (car.pullOver > 0) {
      target = 0;
      swerve = pullOverRules.over;
      charging = false;
      annoyed = false;
      rude = false;
    }
    // Drivers honk at the player in their way (not at an empty car): bold ones sooner, reckless ones as they charge.
    car.annoyed = annoyed ? car.annoyed + dt : 0;
    const patience = car.temper === 'bold' ? 1 : 2;
    if ((charging || (rude && car.annoyed >= patience)) && this.time - car.lastHonk >= 4) {
      car.lastHonk = this.time;
      this.honks.push({ car: car.id, x: car.x, z: car.z, duration: charging ? 1.6 : 0.45 });
    }
    if (charging) target = Math.max(target, 9);
    // Ease toward the swerve, and back into the lane once clear; never more than a lane and a half over.
    car.avoid = clamp(car.avoid + clamp(swerve - car.avoid, -1.6 * dt, 1.6 * dt), -5.4, 2);
    car.blockedBy = target < 0.3 ? blocker : null;
    // Creeping past a crash.
    if (car.shaken > 0) {
      car.shaken = Math.max(0, car.shaken - dt);
      target = Math.min(target, reactionRules.crawl);
    }
    // Accelerate gently, brake firmly; stamp on it for something suddenly close ahead.
    const R = reactionRules;
    const need = (car.speed * car.speed) / (2 * Math.max(0.5, nearest - 1));
    // Once it's stamping, it keeps at it until the danger has clearly passed.
    const panic = car.emergency > 0 ? need > R.calm && car.speed > 1 : need > R.emergency && car.speed > 3;
    car.emergency = panic ? car.emergency + dt : 0;
    car.speed += Math.max(-(panic ? braking.hard : braking.brake) * dt, Math.min(2.5 * dt, target - car.speed));
    car.speed = Math.max(0, car.speed);
    if (car.speed < 0.1 && car.blockedBy) car.waiting += dt;
    else car.waiting = 0;
    // Held up for good by one of your empty vehicles where you can't see: back to traffic elsewhere.
    car.parkedWait = heldByParked && car.speed < 0.1 ? car.parkedWait + dt : 0;
    if (car.parkedWait > 10 && (town.unseen ? town.unseen(car.x, car.z) : farFromAll(town, car.x, car.z, 60))) car.stranded = true;
    // Stuck in a gridlock, or behind a wreck in a junction where there's no going round: through it.
    // Likewise mid-turn behind an empty vehicle of yours (it can't swerve in a turn), counting from
    // when it stopped for it.
    const heldInTurn = !!car.turn && car.parkedWait > 6;
    if ((car.waiting > 6 && (this.inCycle(car) || (car.turn && car.blockedBy?.disabled))) || heldInTurn) {
      car.parkedWait = 0;
      car.ghost = 4;
      car.waiting = 0;
    }
    this.advance(car, car.speed * dt);
    this.place(car);
  }

  /** The speed allowed by the signal or stop sign ahead, on this edge or the next. */
  private obey(car: NpcCar, dt: number) {
    const ctl = this.control;
    if (!ctl) return Infinity;
    const front = car.s + car.length / 2;
    let a = ctl.approach(car.edge, car.forward);
    let gap = a ? ctl.stopLine(a) - front : -Infinity;
    if (!a || gap < -0.5) {
      // Look ahead: the next edge may be a short stub into a controlled junction.
      a = car.next ? ctl.approach(car.next.edge, car.next.forward) : undefined;
      if (!a) return Infinity;
      const line = ctl.stopLine(a);
      // Too short to stop on: stop before turning onto it instead.
      gap = line < 12 ? car.edge.length - stopSetback(car.edge) - front : car.edge.length - front + line;
    }
    if (car.cleared === a.edge || gap < -0.5 || gap > 80) return Infinity;
    // Brake to a stop at the line: the same gentle curve as for junctions, gentler on snow and ice.
    const stopping = Math.sqrt(2 * this.brakingOf(car).plan * Math.max(0, gap - 0.3));
    if (a.kind === 'stop') {
      if (car.temper === 'reckless') {
        if (gap < 1) car.cleared = a.edge;
        return Math.max(3, stopping);
      }
      if (car.speed < 0.3 && gap < 3) car.stopWait += dt;
      const wait = car.temper === 'bold' ? 0.8 : 1.5;
      if (car.stopWait >= wait) {
        // Go once nothing is turning through, and no cross traffic that needn't stop is coming.
        if (car.stopWait >= wait + yieldRules.stopGiveUp || !this.junctionBusy(car, a.node)) {
          car.cleared = a.edge;
          car.stopWait = 0;
          return Infinity;
        }
      }
      return stopping;
    }
    const light = this.control!.light(a, this.time);
    if (light === 'green') {
      car.yellow = null;
      return Infinity;
    }
    if (light === 'yellow') {
      if (car.yellow?.edge !== a.edge) {
        const v = Math.max(car.speed, 0.1);
        const go =
          car.temper === 'reckless' ? true : car.temper === 'bold' ? gap / v < 2 : (v * v) / (2 * Math.max(gap, 0.01)) > 4;
        car.yellow = { edge: a.edge, go };
      }
      return car.yellow.go ? Infinity : stopping;
    }
    // Red: reckless drivers run it early on; anyone already committed on yellow carries on.
    if (car.yellow?.edge === a.edge && car.yellow.go && gap < 15) return Infinity;
    if (car.temper === 'reckless' && this.control!.redFor(a, this.time) < 1.5) return Infinity;
    // Right on red: a full stop at the line, then turn when it's clear.
    if (car.temper !== 'reckless' && car.next && this.turnSide(car.edge, car.forward, car.next) > 0) {
      if (car.speed < 0.3 && gap < 3) car.stopWait += dt;
      if (car.stopWait >= yieldRules.redRight && !this.junctionBusy(car, a.node)) {
        car.cleared = a.edge;
        car.stopWait = 0;
        return Infinity;
      }
    }
    return stopping;
  }

  /** Whether another car is turning through `node`, or cross traffic will reach it within a few seconds. */
  private junctionBusy(car: NpcCar, node: number) {
    const p = this.network.nodes[node];
    for (const o of this.nearbyCars(p.x, p.z)) {
      if (o === car || o.stunned > 0 || o.disabled || o.stranded) continue;
      if ((o.forward ? o.edge.b : o.edge.a) !== node) continue;
      if (o.turning) return true;
      if (o.edge === car.edge || o.speed < 0.5 || this.mustStop(o)) continue;
      if ((o.edge.length - o.s - o.length / 2) / o.speed < yieldRules.cross) return true;
    }
    // A player coming through from any other way.
    return this.playerDue(p, this.heading(car.edge, car.forward, true), (dot) => dot < 0.7) < yieldRules.cross;
  }

  /** Whether a car faces a stop sign it hasn't stopped at yet, or a red light. */
  private mustStop(o: NpcCar) {
    const a = this.control?.approach(o.edge, o.forward);
    if (!a || o.cleared === a.edge) return false;
    return a.kind === 'stop' ? o.temper !== 'reckless' : this.control!.light(a, this.time) === 'red';
  }

  /** Waiting before a left turn while oncoming traffic goes through: the speed it allows. */
  private yieldLeft(car: NpcCar, dt: number) {
    if (!car.next || this.turnSide(car.edge, car.forward, car.next) >= 0) return Infinity;
    const line = car.edge.length - stopSetback(car.edge);
    const gap = line - (car.s + car.length / 2);
    if (gap < -0.5 || gap > 40 || car.yieldWait > yieldRules.giveUp || !this.oncoming(car)) return Infinity;
    if (car.speed < 0.3) car.yieldWait += dt;
    return Math.sqrt(2 * 3 * Math.max(0, gap - 0.3));
  }

  /**
   * How far along the path `other` is ahead of `car` when both are headed onto the same road
   * through a junction, or null: further round the same turn, or on the road `car` turns onto.
   */
  private pathAhead(car: NpcCar, other: NpcCar): number | null {
    const next = car.next;
    if (!next) return null;
    if (car.turn && other.turn && other.edge === car.edge && other.forward === car.forward && other.next?.edge === next.edge)
      return other.turn.progress > car.turn.progress ? other.turn.progress - car.turn.progress : null;
    if (other.edge !== next.edge || other.forward !== next.forward) return null;
    const along = other.s + (other.turn ? other.turn.progress : 0);
    const d = car.turn ? car.turn.length - car.turn.progress + along - car.turn.start : car.edge.length - car.s + along;
    return d > 0 ? d : null;
  }

  /**
   * Giving way at a junction without signs or signals: to a car crossing our path that's in the
   * junction, or will get there first, or at the same time from our right. After 4 s it goes.
   */
  private yieldCross(car: NpcCar, dt: number) {
    const next = car.next;
    if (!next || this.control?.approach(car.edge, car.forward)) return Infinity;
    const gap = car.edge.length - stopSetback(car.edge) - (car.s + car.length / 2);
    if (gap < -0.5 || gap > 30 || car.crossWait > yieldRules.crossGiveUp) return Infinity;
    const node = car.forward ? car.edge.b : car.edge.a;
    const p = this.network.nodes[node];
    const dir = this.heading(car.edge, car.forward, true);
    const side = this.turnSide(car.edge, car.forward, next);
    const eta = Math.max(0, gap) / Math.max(car.speed, 1);
    let yieldTo = false;
    for (const o of this.nearbyCars(p.x, p.z)) {
      if (o === car || o.edge === car.edge || o.stunned > 0 || o.disabled || o.stranded) continue;
      if ((o.forward ? o.edge.b : o.edge.a) !== node) continue;
      const od = this.heading(o.edge, o.forward, true);
      const dot = od.dx * dir.dx + od.dz * dir.dz;
      if (dot > 0.7) continue;
      const merging = o.next?.edge === next.edge && o.next.forward === next.forward;
      if (dot < -0.7 && !merging) {
        // From the other side: only a left turn already under way crosses us here (left turns
        // that haven't started wait for us themselves).
        if (o.turn && (side < 0 || (o.next && this.turnSide(o.edge, o.forward, o.next) < 0))) yieldTo = true;
        continue;
      }
      if (o.turn) yieldTo = true;
      else if (o.speed >= 0.5 && !this.mustStop(o)) {
        const otherGap = o.edge.length - stopSetback(o.edge) - (o.s + o.length / 2);
        const otherEta = Math.max(0, otherGap) / Math.max(o.speed, 1);
        // Coming from our right: it heads toward our left, a negative cross product.
        const fromRight = dir.dx * od.dz - dir.dz * od.dx < 0;
        if (otherEta < 4 && (otherEta < eta - 0.5 || (Math.abs(otherEta - eta) <= 0.5 && fromRight))) yieldTo = true;
      }
      if (yieldTo) break;
    }
    // A player crossing our way, in the junction or getting there first (or about when we do).
    if (!yieldTo && this.playerDue(p, dir, (dot) => Math.abs(dot) <= 0.7) < Math.min(yieldRules.cross, eta + 0.5)) yieldTo = true;
    if (!yieldTo) return Infinity;
    if (car.speed < 0.3) car.crossWait += dt;
    return Math.sqrt(2 * 3 * Math.max(0, gap - 0.3));
  }

  /** Waiting at the line while another car is already turning into the road this one is turning into. */
  /** The car `yieldMerge` last waited for. */
  private mergingWith: NpcCar | null = null;

  private yieldMerge(car: NpcCar) {
    this.mergingWith = null;
    const next = car.next;
    if (!next) return Infinity;
    const gap = car.edge.length - stopSetback(car.edge) - (car.s + car.length / 2);
    if (gap < -0.5 || gap > 25) return Infinity;
    const node = car.forward ? car.edge.b : car.edge.a;
    const p = this.network.nodes[node];
    for (const o of this.nearbyCars(p.x, p.z)) {
      // A car stopped for good mid-turn isn't merging.
      if (o === car || o.stunned > 0 || o.disabled || o.stranded) continue;
      if (o.turn && o.edge !== car.edge && o.next?.edge === next.edge && o.next.forward === next.forward) {
        this.mergingWith = o;
        return Math.sqrt(2 * 3 * Math.max(0, gap - 0.3));
      }
    }
    return Infinity;
  }

  /**
   * The soonest a player's vehicle moving through the junction at `p` gets there, s (0 if it's in
   * it), coming along a heading that passes `way` (its dot with `dir`); Infinity if none.
   */
  private playerDue(p: Point, dir: { dx: number; dz: number }, way: (dot: number) => boolean) {
    let soonest = Infinity;
    for (const v of this.theirs) {
      if (v.speed < 0.5 || !way(v.fx * dir.dx + v.fz * dir.dz)) continue;
      const rx = p.x - v.x,
        rz = p.z - v.z;
      const d = Math.hypot(rx, rz);
      if (d < 6 + v.length / 2) return 0;
      // Headed for it: toward it, and passing within a road's width of it.
      const along = rx * v.fx + rz * v.fz;
      if (along <= 0 || Math.abs(-rx * v.fz + rz * v.fx) > 8) continue;
      soonest = Math.min(soonest, (along - v.length / 2) / v.speed);
    }
    return soonest;
  }

  /** An oncoming car going straight or right through the junction ahead, in it now or due within seconds. */
  private oncoming(car: NpcCar) {
    const node = car.forward ? car.edge.b : car.edge.a;
    const p = this.network.nodes[node];
    const dir = this.heading(car.edge, car.forward, true);
    for (const o of this.nearbyCars(p.x, p.z)) {
      if (o === car || o.edge === car.edge || o.stunned > 0 || o.disabled || o.stranded) continue;
      if ((o.forward ? o.edge.b : o.edge.a) !== node) continue;
      const od = this.heading(o.edge, o.forward, true);
      if (od.dx * dir.dx + od.dz * dir.dz > -0.7) continue;
      // Two left turns from opposite sides go together.
      if (o.next && this.turnSide(o.edge, o.forward, o.next) < 0) continue;
      if (o.turning) return true;
      if (o.speed < 0.5) continue;
      if ((o.edge.length - o.s - o.length / 2) / o.speed < yieldRules.oncoming) return true;
    }
    // A player coming the other way: it can't know they're not turning too, so it waits.
    return this.playerDue(p, dir, (dot) => dot < -0.7) < yieldRules.oncoming;
  }

  /**
   * Lane discipline on multi-lane roads: into the left lane to turn left and the right lane to
   * turn right, or the next lane over to pass a stopped car, when that lane is clear; then the
   * car slides over to its lane's line.
   */
  private keepLane(car: NpcCar, lanes: number, dt: number) {
    car.laneIndex = Math.min(car.laneIndex, lanes - 1);
    if (lanes > 1) {
      const side = car.next ? this.turnSide(car.edge, car.forward, car.next) : 0;
      let want = side < 0 ? 0 : side > 0 ? lanes - 1 : car.laneIndex;
      // Held up behind a stalled car (or in a long jam) with no turn needing this lane: pass, on the left if we can.
      const stuck = car.blockedBy && (car.blockedBy.stunned > 0 || car.blockedBy.disabled || car.waiting > 8);
      if (side === 0 && stuck) want = car.laneIndex > 0 ? car.laneIndex - 1 : car.laneIndex + 1;
      if (want !== car.laneIndex) {
        const to = car.laneIndex + Math.sign(want - car.laneIndex);
        if (this.laneClear(car, to)) car.laneIndex = to;
      }
    }
    const goal = laneOffset(car.edge, car.forward, car.laneIndex);
    car.lane += clamp(goal - car.lane, -1.2 * dt, 1.2 * dt);
  }

  /**
   * You, stopped in your vehicle `along` m ahead of `car`, are neither waiting at the end of the
   * street nor queued behind another car (`yourCarRules`): going round you won't take it up the
   * wrong side of a queue or into the junction.
   */
  private passable(car: NpcCar, b: Blocker, along: number) {
    if (car.edge.length - car.s - along < yourCarRules.junction) return false;
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    for (const o of this.nearbyCars(b.x, b.z)) {
      if (o === car || o.disabled) continue;
      const rx = o.x - b.x,
        rz = o.z - b.z;
      const ahead = rx * fx + rz * fz;
      if (ahead > 0 && ahead < yourCarRules.queue && Math.abs(-rx * fz + rz * fx) < 2) return false;
    }
    return true;
  }

  /** No oncoming car within 40 m ahead in the lanes to our left, so it's safe to pull out to pass. */
  private oncomingClear(car: NpcCar) {
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    for (const o of this.nearbyCars(car.x, car.z)) {
      if (o === car || -Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz > -0.7) continue;
      const rx = o.x - car.x,
        rz = o.z - car.z;
      const along = rx * fx + rz * fz,
        lateral = -rx * fz + rz * fx;
      // A wreck in our own lane, facing us, is what we're going round, not traffic coming.
      if (o.disabled && lateral > -1.5) continue;
      if (along > -2 && along < 40 + o.speed * 2 && lateral > -7 && lateral < 1) return false;
    }
    // Nor a player's vehicle coming the other way.
    for (const v of this.theirs) {
      if (v.fx * fx + v.fz * fz > -0.7) continue;
      const rx = v.x - car.x,
        rz = v.z - car.z;
      const along = rx * fx + rz * fz,
        lateral = -rx * fz + rz * fx;
      if (along > -2 && along < 40 + v.speed * 2 && lateral > -7 && lateral < 1) return false;
    }
    return true;
  }

  /** No other car heading our way in lane `lane` from 8 m behind us to 10 m ahead, bumper to bumper. */
  private laneClear(car: NpcCar, lane: number) {
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    const shift = laneOffset(car.edge, car.forward, lane) - (car.lane + car.avoid);
    const spacing = laneOffset(car.edge, car.forward, 1) - laneOffset(car.edge, car.forward, 0);
    for (const o of this.nearbyCars(car.x, car.z)) {
      if (o === car || -Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz < 0.7) continue;
      const rx = o.x - car.x,
        rz = o.z - car.z;
      const along = rx * fx + rz * fz,
        lateral = -rx * fz + rz * fx;
      if (Math.abs(lateral - shift) > spacing / 2 + 0.4) continue;
      const reach = (car.length + o.length) / 2;
      if (along > -(8 + reach) && along < 10 + reach) return false;
    }
    // Nor into a player's vehicle there, going our way or standing in it.
    for (const v of this.theirs) {
      if (v.speed >= 0.5 && v.fx * fx + v.fz * fz < 0.7) continue;
      const rx = v.x - car.x,
        rz = v.z - car.z;
      const along = rx * fx + rz * fz,
        lateral = -rx * fz + rz * fx;
      if (Math.abs(lateral - shift) > spacing / 2 + 0.4) continue;
      const reach = (car.length + v.length) / 2;
      if (along > -(8 + reach) && along < 10 + reach) return false;
    }
    return true;
  }

  /** True when following `blockedBy` links leads back to this car (a gridlock). */
  private inCycle(car: NpcCar) {
    let other = car.blockedBy;
    for (let i = 0; i < 8 && other; i++) {
      if (other === car) return true;
      other = other.blockedBy;
    }
    return false;
  }

  private advance(car: NpcCar, distance: number) {
    car.travelled += distance;
    while (distance > 0) {
      if (car.turn) {
        const t = car.turn;
        const use = Math.min(distance, t.length - t.progress);
        t.progress += use;
        distance -= use;
        if (t.progress >= t.length - 1e-6) {
          const next = car.next!;
          car.edge = next.edge;
          car.forward = next.forward;
          car.s = t.start;
          car.lane = t.lane;
          car.laneIndex = t.index;
          car.yieldWait = 0;
          car.crossWait = 0;
          car.stopWait = 0;
          car.turn = null;
          car.turning = false;
          car.next = null;
        }
        continue;
      }
      const radius = Math.min(7, car.edge.length * 0.45);
      const turnAt = car.edge.length - radius;
      if (car.s + distance < turnAt) {
        car.s += distance;
        return;
      }
      distance -= Math.max(0, turnAt - car.s);
      car.s = Math.max(car.s, turnAt);
      if (!car.next) car.next = this.chooseNext(car);
      if (!car.next) {
        // A one-way dead end: it can't turn around, so it goes back to traffic elsewhere.
        if (car.edge.oneway) {
          car.stranded = true;
          car.speed = 0;
          return;
        }
        // Dead end with no way out: back the way it came, round in a U-turn.
        car.next = { edge: car.edge, forward: !car.forward };
      }
      const next = car.next;
      const index = this.entryLane(car, next);
      const lane = laneOffset(next.edge, next.forward, index);
      const back = next.edge === car.edge && next.forward !== car.forward;
      // Turning back, it comes out where it turned, on the other side of the street.
      const start = back ? car.edge.length - car.s : Math.min(7, next.edge.length * 0.45);
      const p0 = this.pointAt(car.edge, car.forward, car.s, car.lane);
      const p2 = this.pointAt(next.edge, next.forward, start, lane);
      if (back || p0.dx * p2.dx + p0.dz * p2.dz < -0.8) {
        // A U-turn: a curve that leaves and joins the lanes straight, swinging out ahead,
        // rather than a corner between two opposite headings, which went straight across
        // the street sideways (specs/06-living-town.md#traffic).
        const reach = Math.min(radius / 0.75, Math.max(4, Math.hypot(p2.x - p0.x, p2.z - p0.z) * 1.5));
        const u = { p0, c: { x: p0.x + p0.dx * reach, z: p0.z + p0.dz * reach }, c2: { x: p2.x - p2.dx * reach, z: p2.z - p2.dz * reach }, p2 };
        const table = curveTable(u);
        car.turn = { ...u, length: Math.max(0.5, table[16]), progress: 0, lane, index, start, table };
        car.turning = true;
        continue;
      }
      // Corner where the two lane lines meet, or the midpoint when they're nearly parallel.
      const cross = p0.dx * p2.dz - p0.dz * p2.dx;
      let c: Point = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
      if (Math.abs(cross) > 0.2) {
        const t = ((p2.x - p0.x) * p2.dz - (p2.z - p0.z) * p2.dx) / cross;
        if (t > 0 && t < 30) c = { x: p0.x + p0.dx * t, z: p0.z + p0.dz * t };
      }
      const table = curveTable({ p0, c, p2 });
      car.turn = { p0, c, p2, length: Math.max(0.5, table[16]), progress: 0, lane, index, start, table };
      car.turning = true;
    }
  }

  /** The lane a car turns into: the nearest one to its turn, or its own going straight on. */
  private entryLane(car: NpcCar, next: Step) {
    const n = laneCount(next.edge, next.forward);
    const side = this.turnSide(car.edge, car.forward, next);
    if (side < 0) return 0;
    if (side > 0) return n - 1;
    if (n === laneCount(car.edge, car.forward)) return Math.min(car.laneIndex, n - 1);
    // Different lane counts: the lane nearest the line it's on, a coin toss between two as near.
    let best = 0,
      bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(laneOffset(next.edge, next.forward, i) - car.lane) + this.rand() * 0.01;
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  }

  private walk(
    p: Person,
    dt: number,
    town: Town,
    movers: { body: { position: V3; forward: V3; right: V3 }; width: number; speed: number }[],
    hitters: Hitter[] = [],
  ) {
    // Held over Mr. Hangreen's head: he moves them.
    if (p.carried) return;
    if (p.dog && p.dog.down > 0 && !p.dog.carried) p.dog.down = Math.max(0, p.dog.down - dt);
    if (p.doll) return this.lieDown(p, dt, town, hitters);
    // Tied up in a web: stand still, then break free and run.
    if (p.webbed > 0) {
      p.webbed = Math.max(0, p.webbed - dt);
      p.speed = 0;
      if (p.webbed === 0) p.panic = 8;
      if (!p.bench) this.placePerson(p, dt);
      return;
    }
    // Waiting for a webbed dog.
    if (p.dog?.webbed) {
      p.dog.webbed = Math.max(0, p.dog.webbed - dt);
      p.speed = 0;
      if (!p.bench) this.placePerson(p, dt);
      return;
    }
    // Knocked over: lie still, then get up and run.
    if (p.down > 0) {
      p.down = Math.max(0, p.down - dt);
      p.speed = 0;
      if (p.down === 0) p.panic = 8;
      // Off the path at a bench, they lie where they fell, then head back.
      if (p.bench) p.bench.phase = 'back';
      else this.placePerson(p, dt);
      return;
    }
    // Held up: stand still facing the gun, then run.
    if (p.held > 0) {
      p.held = Math.max(0, p.held - dt);
      p.speed = 0;
      if (p.held === 0) p.panic = 8;
      if (!p.bench) this.placePerson(p, dt);
      p.yaw = Math.atan2(-(p.threat.x - p.x), -(p.threat.z - p.z));
      return;
    }
    // Trick-or-treaters following their group, or one leading it up a front path (halloween-streets.ts).
    if (p.crowd && this.evening?.walk(p, dt)) return;
    if (p.bench) return this.visitBench(p, dt);
    if (this.benches.length && !p.dog && !p.cycle && !p.officer && !p.crowd && p.panic <= 0) {
      p.rest -= dt;
      if (p.rest <= 0) {
        p.rest = 2;
        this.considerBench(p);
        if (p.bench) return this.visitBench(p, dt);
      }
    }
    if (p.panic > 0) {
      p.panic = Math.max(0, p.panic - dt);
      // Run along the path, whichever way leads away from the threat.
      const here = this.pointAt(p.edge, p.forward, p.s, 0);
      if (here.dx * (p.x - p.threat.x) + here.dz * (p.z - p.threat.z) < 0) {
        p.forward = !p.forward;
        p.s = p.edge.length - p.s;
        p.side = -p.side;
        p.baseSide = -p.baseSide;
      }
    }
    // Hop away from vehicles bearing down on us: ones we see coming, or hear close behind,
    // once we've had time to react.
    let threatened = false;
    let aware = false;
    const facingX = -Math.sin(p.yaw),
      facingZ = -Math.cos(p.yaw);
    for (const m of movers) {
      const pos = m.body.position,
        f = m.body.forward,
        r = m.body.right;
      const rx = p.x - pos.x,
        rz = p.z - pos.z;
      const fl = Math.hypot(f.x, f.z) || 1;
      const along = (rx * f.x + rz * f.z) / fl;
      if (along < -1 || along > m.speed * 1.5 + 6) continue;
      const rl = Math.hypot(r.x, r.z) || 1;
      const lateral = (rx * r.x + rz * r.z) / rl;
      if (Math.abs(lateral) > m.width / 2 + 1.3) continue;
      threatened = true;
      const toX = -rx,
        toZ = -rz;
      const distance = Math.hypot(toX, toZ);
      const seen = toX * facingX + toZ * facingZ >= distance * Math.cos((hitRules.sight * Math.PI) / 180);
      if (!seen && distance > hitRules.hear) continue;
      aware = true;
      if (p.alarm < p.react) continue;
      if (p.hop <= 0) {
        if (p.down <= 0 && p.hush <= 0) {
          p.hush = 3;
          this.cry({ who: 'person', what: 'startled', x: p.x, z: p.z, id: p.id, child: p.child, look: p.look });
        }
        const away = Math.abs(lateral) > 0.1 ? Math.sign(lateral) : p.id % 2 ? 1 : -1;
        p.hop = 0.6;
        p.hopX = (away * r.x) / rl;
        p.hopZ = (away * r.z) / rl;
      }
    }
    p.alarm = aware ? p.alarm + dt : 0;
    p.hush = Math.max(0, p.hush - dt);
    if (p.hop > 0) {
      p.hop -= dt;
      p.push.x += p.hopX * 4.5 * dt;
      p.push.z += p.hopZ * 4.5 * dt;
      p.lift = Math.sin((Math.max(0, p.hop) / 0.6) * Math.PI) * 0.35;
      p.calm = 0;
    } else {
      p.lift = 0;
      p.calm = threatened ? 0 : p.calm + dt;
      if (p.calm > 1) {
        const l = Math.hypot(p.push.x, p.push.z);
        if (l > 0) {
          const k = Math.max(0, l - 0.6 * dt) / l;
          p.push.x *= k;
          p.push.z *= k;
        }
      }
    }
    // Got where they were going: a look around, then on to somewhere else.
    if (p.dest && p.panic <= 0 && Math.hypot(p.dest.x - p.x, p.dest.z - p.z) < pedestrianRules.arrive) {
      p.dest = this.destination(p, p.dest);
      p.linger = pedestrianRules.linger;
    }
    // At the curb about to cross: wait for the cars close by to pass.
    if (p.crossing && p.panic <= 0) {
      const R = pedestrianRules;
      const near = this.cars.some((c) => !c.disabled && Math.abs(c.speed) > R.moving && Math.hypot(c.x - p.x, c.z - p.z) < R.clear);
      p.curb = near ? p.curb + dt : 0;
      if (!near) p.crossing = false;
      else if (p.curb > R.patience) {
        // Too busy: they stay on this side after all.
        p.crossing = false;
        p.curb = 0;
        p.baseSide = -p.baseSide;
      }
    }
    if (p.linger > 0) p.linger = Math.max(0, p.linger - dt);
    // Wait for a player on foot rather than walk into them.
    let blocked = false;
    for (const pl of town.players) {
      const w = pl.foot;
      if (!w || blocked) continue;
      const fx = -Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      const rx = w.x - p.x,
        rz = w.z - p.z;
      const along = rx * fx + rz * fz;
      blocked = p.panic <= 0 && along > 0 && along < 1.4 && Math.abs(-rx * fz + rz * fx) < 0.7;
    }
    if (blocked || p.hop > 0 || (p.panic <= 0 && (p.crossing || p.linger > 0))) {
      p.speed = 0;
      p.waiting += blocked ? dt : 0;
      if (p.waiting > 3) {
        p.forward = !p.forward;
        p.s = p.edge.length - p.s;
        p.side = -p.side;
        p.baseSide = -p.baseSide;
        p.waiting = 0;
      }
    } else {
      p.waiting = 0;
      const pace = p.panic > 0 ? Math.max(p.pace, 3.6) : p.pace;
      p.speed = pace;
      p.s += pace * dt;
      p.phase += pace * dt * (p.child ? 7.5 : 6);
    }
    // Drift toward this path's walking line (crossing streets at junctions, briskly).
    // Waiting at the curb to cross, they hold there.
    const across = Math.sign(p.side) !== Math.sign(p.baseSide) ? pedestrianRules.crossSpeed : 1.2;
    if (!p.crossing || p.panic > 0) p.side += Math.max(-across * dt, Math.min(across * dt, p.baseSide - p.side));
    if (this.atCourse(p)) {
      p.forward = !p.forward;
      p.s = Math.max(0, p.edge.length - p.s);
      p.side = -p.side;
      p.baseSide = -p.baseSide;
    } else if (p.s >= p.edge.length) {
      const node = p.forward ? p.edge.b : p.edge.a;
      // Where they are, to step onto the next path from (not from its start line).
      const here = this.pointAt(p.edge, p.forward, p.s, p.side);
      const options = this.exits(node, p.edge, p.crowd ? streetKinds : walkKinds, false).filter((o) => !this.raced(p.edge) || this.raced(o.edge));
      if (options.length) {
        // The way toward where they're headed, mostly; otherwise any way.
        const R = pedestrianRules;
        const far = (o: { edge: Edge; forward: boolean }) => this.network.nodes[o.forward ? o.edge.b : o.edge.a];
        const dest = p.dest;
        const next =
          dest && this.rand() < R.aim
            ? options.reduce((a, b) => (Math.hypot(far(a).x - dest.x, far(a).z - dest.z) <= Math.hypot(far(b).x - dest.x, far(b).z - dest.z) ? a : b))
            : options[Math.floor(this.rand() * options.length)];
        p.edge = next.edge;
        p.forward = next.forward;
        p.s = 0;
        const base = this.sidewalk(next.edge);
        // Keep to the same side of the street mostly; now and then cross it, at the corner, once the cars have passed.
        const cross = carKinds.has(next.edge.kind) && this.rand() < R.cross && !this.raced(next.edge);
        p.baseSide = (cross ? -1 : 1) * (Math.sign(p.side) * Math.abs(base) || base);
        if (cross) p.crossing = true;
        // The new path's sidewalk starts some way from where they stand at a corner: they're
        // drawn easing over to it rather than jumping (about 7 m round a right angle).
        const start = this.pointAt(next.edge, next.forward, 0, p.side);
        p.ease = { x: here.x - start.x + (p.ease?.x ?? 0), z: here.z - start.z + (p.ease?.z ?? 0) };
      } else {
        // A dead end: back the way they came, on the same side of the street.
        p.forward = !p.forward;
        p.s = 0;
        p.side = -p.side;
        p.baseSide = -p.baseSide;
      }
    }
    this.placePerson(p, dt);
  }
}
