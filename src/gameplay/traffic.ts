// NPC cars and pedestrians on the road graph. Cars follow lanes, slow for bends and
// junctions, keep their distance, stop for the player and for people in the road, and
// untangle gridlocks. People stroll sidewalks and trails and hop out of the way of
// vehicles. Both populations circulate around the player so the town stays busy.
import { V3 } from '../physics/math';
import type { KinematicBox } from '../physics/vehicle';
import { bodyCircles } from '../physics/car';
import type { PhysicsWorld } from '../physics/world';
import { Kind, type Edge, type Point } from '../world/map';
import type { Npcs, Simulation, Target } from './simulation';
import { specs, type CarStyle } from './vehicles';
import type { AirTraffic } from './air-traffic';
import { stopSetback, type TrafficControl } from './traffic-control';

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
  kind: 'walker' | 'vehicle' | 'person';
}

export interface NpcCar {
  id: number;
  edge: Edge;
  forward: boolean;
  /** Distance travelled along the edge in the direction of travel. */
  s: number;
  lane: number;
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
  waiting: number;
  ghost: number;
  blockedBy: NpcCar | null;
  next: Step | null;
  turning: boolean;
  turn: { p0: Point; c: Point; p2: Point; length: number; progress: number; lane: number; start: number } | null;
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
  /** Damage points left before the car stalls for good. */
  health: number;
  /** Shot until it stalled: it stays put, smoking, with nobody inside. */
  disabled: boolean;
  /** A police cruiser's lights and siren. */
  siren: boolean;
  /** Simulation time of this driver's last honk. */
  lastHonk: number;
}

/** A horn sounding somewhere in town. */
export interface Honk {
  car: number;
  x: number;
  z: number;
  /** Seconds the horn is held. */
  duration: number;
}

export interface Person {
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
  child: boolean;
  /** Index into the renderer's people looks. */
  look: number;
  push: { x: number; z: number };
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
  /** A visit to a park bench: walking over, sitting, or walking back to the path. */
  bench: { index: number; seat: number; phase: 'go' | 'sit' | 'back'; time: number } | null;
  /** Seconds before they look for a bench again. */
  rest: number;
  /** Seconds before they cry out again at a near miss. */
  hush: number;
  threat: Point;
}

/** A townsperson's cry or their dog's, for sound: hit, startled by a vehicle, or a yelp. */
export interface Cry {
  who: 'person' | 'dog';
  what: 'hurt' | 'startled' | 'yelp';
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
const limits: Partial<Record<Kind, number>> = {
  [Kind.Motorway]: 29,
  [Kind.Primary]: 18,
  [Kind.Secondary]: 15,
  [Kind.Tertiary]: 13,
  [Kind.Residential]: 10,
  [Kind.Link]: 14,
};
export const speedLimit = (kind: Kind) => limits[kind] ?? 8;

/** Lateral offset of a lane from the centerline, positive to the right of travel. */
export function laneOffset(edge: Pick<Edge, 'oneway' | 'width' | 'kind'>, lane: number) {
  if (!edge.oneway) return Math.min(1.8, edge.width / 4);
  const lanes = laneCount(edge);
  return (lane - (lanes - 1) / 2) * 3.6;
}
const laneCount = (edge: Pick<Edge, 'oneway' | 'width'>) =>
  edge.oneway ? Math.max(1, Math.round((edge.width - 1.5) / 3.6)) : 1;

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

export interface TrafficOptions {
  cars: number;
  people: number;
  seed: number;
  /** Edges NPCs never use, like the airfield's runway and taxiways. */
  offLimits?: (edge: Edge) => boolean;
  /** Park benches townspeople may sit on: where, and which way they face (yaw). */
  benches?: Bench[];
}

export interface Bench {
  x: number;
  z: number;
  yaw: number;
}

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
  /** Simulation seconds, for the signal cycle. */
  time = 0;
  /** Horns sounded since the audio last collected them. */
  readonly honks: Honk[] = [];
  /** Cries since the audio last collected them. */
  readonly cries: Cry[] = [];
  private readonly rand: () => number;
  private readonly adjacency: Step[][] = [];
  private readonly carEdges: Edge[];
  private readonly walkEdges: Edge[];
  private nextId = 0;
  private readonly allowed: (e: Edge) => boolean;
  private hash = new Map<number, NpcCar[]>();
  private boxes: (KinematicBox & { onHit?: () => void; car: NpcCar; police?: boolean })[] = [];
  readonly despawn = { cars: 900, people: 420 };
  readonly respawn = { cars: [250, 800] as [number, number], people: [110, 340] as [number, number] };

  constructor(
    readonly network: RoadNetwork,
    readonly world: PhysicsWorld,
    readonly options: TrafficOptions,
  ) {
    this.rand = random(options.seed);
    this.benches = options.benches ?? [];
    this.benches.forEach((b, i) => {
      const key = `${Math.floor(b.x / 50)},${Math.floor(b.z / 50)}`;
      this.benchGrid.set(key, [...(this.benchGrid.get(key) ?? []), i]);
    });
    network.nodes.forEach(() => this.adjacency.push([]));
    for (const edge of network.edges) {
      this.adjacency[edge.a].push({ edge, forward: true });
      this.adjacency[edge.b].push({ edge, forward: false });
    }
    const open = (e: Edge) => !options.offLimits?.(e);
    this.allowed = open;
    this.carEdges = network.edges.filter((e) => carKinds.has(e.kind) && e.length > 8 && open(e));
    this.walkEdges = network.edges.filter((e) => walkKinds.has(e.kind) && e.length > 5 && open(e));
  }

  // ---------------------------------------------------------------------------------------
  // Population

  /** Fills both populations at random within a ring around a point. */
  spawnAll(center: Point, min: number, max: number) {
    while (this.cars.length < this.options.cars) {
      const spot = this.pick(this.carEdges, center, min, max, true);
      if (!spot) break;
      this.addCar(spot.edge, spot.forward, spot.s);
    }
    while (this.people.length < this.options.people) {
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
  private pick(edges: Edge[], center: Point, min: number, max: number, cars: boolean, candidates = this.ring(edges, center, min, max)) {
    for (let tries = 0; tries < 40 && candidates.length; tries++) {
      const edge = candidates[Math.floor(this.rand() * candidates.length)];
      const forward = edge.oneway && cars ? true : this.rand() < 0.5;
      const s = 3 + this.rand() * Math.max(0, edge.length - 6);
      const p = this.pointAt(edge, forward, s, 0);
      const d = Math.hypot(p.x - center.x, p.z - center.z);
      if (d < min || d > max) continue;
      if (cars && this.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 14)) continue;
      return { edge, forward, s };
    }
    return null;
  }

  addCar(edge: Edge, forward: boolean, s: number, temper?: Temper): NpcCar {
    const roll = this.rand();
    // About one vehicle in ten is a motorcycle, and one car in sixteen a police cruiser.
    const kinds = this.rand() < 0.1 ? npcMotorcycles : npcStyles;
    const police = kinds === npcStyles && this.rand() < 1 / 16;
    const style: CarStyle = police ? 'police' : kinds[Math.floor(this.rand() * kinds.length)];
    const spec = specs[style];
    const lanes = laneCount(edge);
    const car: NpcCar = {
      id: this.nextId++,
      edge,
      forward,
      s,
      lane: laneOffset(edge, Math.floor(this.rand() * lanes)),
      speed: speedLimit(edge.kind) * 0.6,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      style,
      paint: police ? spec.paint : npcPaints[Math.floor(this.rand() * npcPaints.length)],
      length: spec.length,
      width: spec.width,
      height: spec.height,
      stunned: 0,
      waiting: 0,
      ghost: 0,
      blockedBy: null,
      next: null,
      turning: false,
      turn: null,
      travelled: 0,
      temper: temper ?? (roll < 0.6 ? 'cautious' : roll < 0.9 ? 'bold' : 'reckless'),
      avoid: 0,
      calm: 0,
      stopWait: 0,
      cleared: null,
      yellow: null,
      annoyed: 0,
      lastHonk: -Infinity,
      health: 100,
      disabled: false,
      siren: false,
    };
    this.place(car);
    this.cars.push(car);
    return car;
  }

  addPerson(edge: Edge, forward: boolean, s: number): Person {
    const id = this.nextId++;
    const child = this.people.length % 6 === 5;
    // About one grown-up in sixteen is a police officer walking the beat, alone and on foot.
    const officer = !child && this.rand() < 1 / 16;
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
      bench: null,
      rest: 5 + (id % 7) * 3,
      threat: { x: 0, z: 0 },
    };
    // About a quarter of grown-ups on foot walk a dog.
    if (!child && !cycle && !officer && this.rand() < 0.25)
      person.dog = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, look: Math.floor(this.rand() * 4), sniff: { side: 0.8, back: 0.5, time: 0 }, down: 0 };
    person.baseSide = person.side = this.sidewalk(edge);
    this.placePerson(person);
    this.people.push(person);
    return person;
  }

  /** Sidewalk offset for an edge: beside the carriageway on streets, near the middle of paths. */
  private sidewalk(edge: Edge) {
    const side = this.rand() < 0.5 ? -1 : 1;
    if (edge.kind <= Kind.Residential) return side * (edge.width / 2 + 1.5);
    if (edge.kind === Kind.Service) return side * (edge.width / 2 + 1);
    return (this.rand() - 0.5) * 0.6;
  }

  // ---------------------------------------------------------------------------------------
  // Geometry

  /** Point on an edge `s` meters along the direction of travel, offset `side` to the right. */
  pointAt(edge: Edge, forward: boolean, s: number, side: number) {
    const d = forward ? s : edge.length - s;
    const clamped = Math.max(0, Math.min(edge.length, d));
    let i = 1;
    while (i < edge.lengths.length - 1 && edge.lengths[i] < clamped) i++;
    const a = edge.points[i - 1],
      b = edge.points[i];
    const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
    const t = (clamped - edge.lengths[i - 1]) / span;
    let dx = (b.x - a.x) / span,
      dz = (b.z - a.z) / span;
    if (!forward) {
      dx = -dx;
      dz = -dz;
    }
    // Right of travel direction (dx, dz) is (-dz, dx).
    return { x: a.x + (b.x - a.x) * t - dz * side, z: a.z + (b.z - a.z) * t + dx * side, dx, dz };
  }

  /** Where a car would be on its lane line right now (for tests and debugging). */
  lanePoint(car: NpcCar) {
    return this.pointAt(car.edge, car.forward, car.s, car.lane);
  }

  private heightOn(edge: Edge, forward: boolean, s: number, x: number, z: number) {
    if (edge.deck) {
      const d = forward ? s : edge.length - s;
      let i = 1;
      while (i < edge.lengths.length - 1 && edge.lengths[i] < d) i++;
      const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
      const t = Math.max(0, Math.min(1, (d - edge.lengths[i - 1]) / span));
      return edge.deck[i - 1] + (edge.deck[i] - edge.deck[i - 1]) * t;
    }
    return this.world.ground(x, z, -1e4).y;
  }

  private place(car: NpcCar) {
    let x: number, z: number, dx: number, dz: number;
    if (car.turn) {
      const t = Math.min(1, car.turn.progress / car.turn.length);
      const p = bezier(car.turn.p0, car.turn.c, car.turn.p2, t);
      const q = bezier(car.turn.p0, car.turn.c, car.turn.p2, Math.min(1, t + 0.02));
      x = p.x;
      z = p.z;
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l > 1e-4) {
        dx = (q.x - p.x) / l;
        dz = (q.z - p.z) / l;
      } else {
        dx = -Math.sin(car.yaw);
        dz = -Math.cos(car.yaw);
      }
    } else {
      const p = this.pointAt(car.edge, car.forward, car.s, car.lane + car.avoid);
      ({ x, z, dx, dz } = p);
    }
    car.x = x;
    car.z = z;
    car.yaw = Math.atan2(-dx, -dz);
    const half = car.length / 2;
    const front = this.heightOn(car.edge, car.forward, car.s + half, x + dx * half, z + dz * half);
    const back = this.heightOn(car.edge, car.forward, car.s - half, x - dx * half, z - dz * half);
    car.y = (front + back) / 2;
    // Never more than 25° nose up or down, even where a bridge meets the road.
    car.pitch = Math.max(-0.44, Math.min(0.44, Math.atan2(front - back, car.length)));
  }

  private placePerson(p: Person, dt = 0) {
    const q = this.pointAt(p.edge, p.forward, p.s, p.side);
    p.x = q.x + p.push.x;
    p.z = q.z + p.push.z;
    p.yaw = Math.atan2(-q.dx, -q.dz);
    p.y = this.heightOn(p.edge, p.forward, p.s, p.x, p.z) + p.lift;
    if (p.dog) this.walkDog(p, p.dog, dt);
  }

  /** The dog trots beside its owner, wanders to sniff, and never strays past its leash. */
  private walkDog(p: Person, dog: Dog, dt: number) {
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
    const moved = Math.hypot(x - dog.x, z - dog.z);
    dog.speed = dt > 0 ? moved / dt : 0;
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

  private chooseNext(car: NpcCar): Step | null {
    const node = car.forward ? car.edge.b : car.edge.a;
    const options = this.exits(node, car.edge, carKinds, true);
    if (!options.length) return null;
    // Prefer staying on bigger roads a little.
    const weights = options.map((o) => (o.edge.kind <= Kind.Tertiary ? 2.5 : 1));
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

  carAt(x: number, z: number, reach: number) {
    let best: { id: number; name: string; distance: number } | undefined;
    for (const car of this.cars) {
      if (car.speed > 3 || Math.abs(car.x - x) > 8 || Math.abs(car.z - z) > 8) continue;
      const door = this.driverDoor(car);
      const distance = Math.hypot(door.x - x, door.z - z);
      if (distance <= reach && (!best || distance < best.distance)) best = { id: car.id, name: specs[car.style].name, distance };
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

  /** Passing a bench with a free seat, one in three walks over to sit. */
  private considerBench(p: Person) {
    for (const index of this.benchesNear(p.x, p.z)) {
      const b = this.benches[index];
      if (Math.hypot(b.x - p.x, b.z - p.z) > 12) continue;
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
      if (visit.time <= 0) visit.phase = 'back';
    } else {
      // Stand in front of the seat to sit down; return to where we left the path.
      const front = { x: seat.x - Math.sin(b.yaw) * 0.45, z: seat.z - Math.cos(b.yaw) * 0.45 };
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
          visit.time = 15 + this.rand() * 25;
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
      if (near(p, 1))
        out.push({
          kind: 'person',
          x: p.x,
          z: p.z,
          y0: p.y,
          y1: p.y + (p.down > 0 ? 0.45 : 1.7),
          radius: p.down > 0 ? 0.8 : 0.35,
          police: p.officer,
          hit: (_damage, push, _point, melee) => {
            if (p.down <= 0) this.cry({ who: 'person', what: 'hurt', x: p.x, z: p.z, id: p.id, child: p.child, look: p.look });
            p.down = melee ? 2 : 3;
            p.panic = 0;
            p.held = 0;
            p.threat = { x: p.x - push.x, z: p.z - push.z };
            p.push.x += push.x * 0.25;
            p.push.z += push.z * 0.25;
          },
        });
      const dog = p.dog;
      if (dog && near(dog, 1))
        out.push({
          kind: 'animal',
          x: dog.x,
          z: dog.z,
          y0: dog.y,
          y1: dog.y + 0.6,
          radius: 0.3,
          hit: () => {
            if (dog.down <= 0) this.cry({ who: 'dog', what: 'yelp', x: dog.x, z: dog.z, id: p.id, child: p.child, look: p.look });
            dog.down = 2;
            // The owner grabs the leash and runs.
            p.panic = 8;
            p.threat = { x: dog.x, z: dog.z };
          },
        });
    }
    for (const b of this.boxes) {
      if (!near(b.car, b.car.length)) continue;
      for (const c of b.circles)
        out.push({ kind: 'car', x: c.x, z: c.z, y0: c.y0, y1: c.y1, radius: c.radius, police: b.car.style === 'police', hit: (damage) => this.damageCar(b.car, damage) });
    }
    return out;
  }

  /** Takes damage points off an NPC car; at zero it stalls for good and the driver runs. */
  damageCar(car: NpcCar, damage: number) {
    if (car.disabled) return;
    car.health -= damage;
    if (car.health > 0) return;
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

  /** Removes every NPC car, pedestrian and airplane. */
  clear() {
    this.honks.length = 0;
    this.cries.length = 0;
    this.cars.length = 0;
    this.people.length = 0;
    this.boxes = [];
    this.hash.clear();
  }

  step(dt: number, sim: Simulation) {
    this.time += dt;
    const player = sim.active;
    // Respawn anything that fell too far behind. The ring of roads around the player is found
    // once per step and shared; once a search comes up empty (out over the water, say), the
    // rest wait for the next step rather than each scanning the whole network again.
    const respawner = (edges: Edge[], [min, max]: [number, number], cars: boolean) => {
      let candidates: Edge[] | undefined;
      let stuck = false;
      return () => {
        if (stuck) return null;
        const spot = this.pick(edges, player, min, max, cars, (candidates ??= this.ring(edges, player, min, max)));
        stuck = !spot;
        return spot;
      };
    };
    const carSpot = respawner(this.carEdges, this.respawn.cars, true);
    const personSpot = respawner(this.walkEdges, this.respawn.people, false);
    for (const car of this.cars)
      if (Math.hypot(car.x - player.x, car.z - player.z) > this.despawn.cars) {
        const spot = carSpot();
        if (spot) this.reset(car, spot.edge, spot.forward, spot.s);
      }
    // Drivers whose cars were taken add to the crowd; let the extras go once out of range.
    for (let i = this.people.length - 1; i >= 0 && this.people.length > this.options.people; i--)
      if (Math.hypot(this.people[i].x - player.x, this.people[i].z - player.z) > this.despawn.people) this.people.splice(i, 1);
    for (const p of this.people)
      if (Math.hypot(p.x - player.x, p.z - player.z) > this.despawn.people) {
        const spot = personSpot();
        if (spot) {
          Object.assign(p, { edge: spot.edge, forward: spot.forward, s: spot.s, push: { x: 0, z: 0 }, hop: 0, lift: 0 });
          p.baseSide = p.side = this.sidewalk(spot.edge);
          this.placePerson(p);
        }
      }
    // Replace cars the player has taken, one per step.
    if (this.cars.length < this.options.cars) {
      const spot = carSpot();
      if (spot) this.addCar(spot.edge, spot.forward, spot.s);
    }
    // Things NPC cars stop for (or swerve around): the player's vehicles, the walker and people.
    const blockers: Blocker[] = [];
    for (const e of sim.vehicles) for (const c of e.physics.footprint()) blockers.push({ ...c, kind: 'vehicle' });
    if (sim.mode === 'foot') blockers.push({ x: sim.walker.x, z: sim.walker.z, radius: 0.4, kind: 'walker' });
    for (const p of this.people) blockers.push({ x: p.x, z: p.z, radius: 0.35, kind: 'person' });
    this.rebuildHash();
    const walkerDown = sim.helpless;
    for (const car of this.cars) this.drive(car, dt, blockers, walkerDown);
    // Kinematic boxes for collisions with the player's vehicle.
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
        onHit: () => {
          if (!car.disabled) car.stunned = 3;
          car.speed = 0;
        },
      };
    });
    const movers = sim.vehicles
      .filter((e) => !e.physics.body.sleeping && Math.abs(e.physics.speed) > 3)
      .map((e) => ({ body: e.physics.body, width: e.spec.kind === 'car' ? e.spec.width : e.spec.wingspan, speed: Math.abs(e.physics.speed) }));
    for (const p of this.people) this.walk(p, dt, sim, movers);
    this.air?.step(dt, sim);
  }

  private reset(car: NpcCar, edge: Edge, forward: boolean, s: number) {
    Object.assign(car, {
      edge,
      forward,
      s,
      lane: laneOffset(edge, Math.floor(this.rand() * laneCount(edge))),
      speed: speedLimit(edge.kind) * 0.6,
      stunned: 0,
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
      health: 100,
      disabled: false,
    });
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

  private drive(car: NpcCar, dt: number, blockers: Blocker[], walkerDown: boolean) {
    if (car.calm > 0) car.calm -= dt;
    if (car.stunned > 0) {
      car.stunned -= dt;
      car.speed = 0;
      car.blockedBy = null;
      return;
    }
    if (car.ghost > 0) car.ghost -= dt;
    const limit = speedLimit(car.edge.kind);
    let target = limit;
    // Plan the next road and slow for the junction.
    const remaining = car.turn ? 0 : car.edge.length - car.s;
    if (!car.next && remaining < 60) car.next = this.chooseNext(car);
    if (!car.turn) {
      if (car.next) {
        const out = this.pointAt(car.next.edge, car.next.forward, 0, 0);
        const here = this.pointAt(car.edge, car.forward, car.edge.length, 0);
        const angle = Math.acos(Math.max(-1, Math.min(1, out.dx * here.dx + out.dz * here.dz)));
        const atNode = angle > 0.35 ? (angle > 1.2 ? 5 : 7) : Math.min(limit, speedLimit(car.next.edge.kind));
        target = Math.min(target, Math.sqrt(atNode * atNode + 2 * 3 * Math.max(0, remaining - 6)));
      } else target = Math.min(target, Math.sqrt(2 * 3 * Math.max(0, remaining - 4)));
    }
    if (!car.turn) target = Math.min(target, this.obey(car, dt));
    // Look ahead for anything in the lane.
    const fx = -Math.sin(car.yaw),
      fz = -Math.cos(car.yaw);
    const look = 12 + car.speed * 2.5;
    let blocker: NpcCar | null = null;
    const consider = (x: number, z: number, radius: number, other: NpcCar | null) => {
      const rx = x - car.x,
        rz = z - car.z;
      const along = rx * fx + rz * fz;
      if (along <= 0 || along > look) return;
      const lateral = Math.abs(-rx * fz + rz * fx);
      if (lateral > car.width / 2 + radius + 0.35) return;
      const gap = along - car.length / 2 - radius;
      const allowed = Math.max(0, (gap - 5) / 1.2);
      if (allowed < target) {
        target = allowed;
        blocker = other;
      }
    };
    if (car.ghost <= 0)
      for (const other of this.nearbyCars(car.x, car.z)) {
        if (other === car) continue;
        // Ignore oncoming cars on the same street.
        const ofx = -Math.sin(other.yaw),
          ofz = -Math.cos(other.yaw);
        if (ofx * fx + ofz * fz < -0.7) continue;
        consider(other.x, other.z, other.length / 2, other);
      }
    let swerve = 0;
    let charging = false;
    let annoyed = false;
    for (const b of blockers) {
      const rx = b.x - car.x,
        rz = b.z - car.z;
      const along = rx * fx + rz * fz;
      const lateral = -rx * fz + rz * fx;
      // Reckless drivers floor it at a pedestrian player standing in front of them.
      if (car.temper === 'reckless' && b.kind === 'walker') {
        if (walkerDown) car.calm = 10;
        if (car.calm <= 0 && along > 0 && along < 15 && Math.abs(lateral) < 3) {
          charging = true;
          swerve = clamp(lateral, -2, 2);
          continue;
        }
      }
      // Bold drivers steer around people and parked player vehicles, passing on the left.
      if (car.temper === 'bold') {
        const clear = car.width / 2 + b.radius + 1.05;
        if (along > -car.length / 2 - 1 && along < 25 && lateral > -clear && lateral < clear + 0.5) {
          const need = clear - lateral;
          swerve = Math.min(swerve, car.avoid - need);
          target = Math.min(target, 4);
          // Too close to get around safely yet: wait.
          if (along > 0 && along < car.length / 2 + b.radius + 1.5 && Math.abs(lateral) < car.width / 2 + b.radius + 0.2) target = 0;
          if (b.kind !== 'person') annoyed = true;
          continue;
        }
      }
      const before = target;
      consider(b.x, b.z, b.radius, null);
      if (b.kind !== 'person' && target < before - 0.01 && target < 2) annoyed = true;
    }
    // Drivers honk at the player in their way: bold ones sooner, reckless ones as they charge.
    car.annoyed = annoyed ? car.annoyed + dt : 0;
    const patience = car.temper === 'bold' ? 1 : 2;
    if ((charging || car.annoyed >= patience) && this.time - car.lastHonk >= 4) {
      car.lastHonk = this.time;
      this.honks.push({ car: car.id, x: car.x, z: car.z, duration: charging ? 1.6 : 0.45 });
    }
    if (charging) target = Math.max(target, 9);
    // Ease toward the swerve, and back into the lane once clear.
    car.avoid += clamp(swerve - car.avoid, -1.6 * dt, 1.6 * dt);
    car.blockedBy = target < 0.3 ? blocker : null;
    // Accelerate gently, brake firmly.
    car.speed += Math.max(-8 * dt, Math.min(2.5 * dt, target - car.speed));
    car.speed = Math.max(0, car.speed);
    if (car.speed < 0.1 && car.blockedBy) car.waiting += dt;
    else car.waiting = 0;
    if (car.waiting > 6 && this.inCycle(car)) {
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
    // Brake to a stop at the line: the same gentle curve as for junctions.
    const stopping = Math.sqrt(2 * 3 * Math.max(0, gap - 0.3));
    if (a.kind === 'stop') {
      if (car.temper === 'reckless') {
        if (gap < 1) car.cleared = a.edge;
        return Math.max(3, stopping);
      }
      if (car.speed < 0.3 && gap < 3) car.stopWait += dt;
      const wait = car.temper === 'bold' ? 0.8 : 1.5;
      if (car.stopWait >= wait) {
        const busy = this.cars.some((o) => o !== car && o.turning && (o.forward ? o.edge.b : o.edge.a) === a.node);
        if (!busy || car.stopWait >= wait + 4) {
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
    return stopping;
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
        // Dead end with no way out: turn around in place.
        car.forward = car.edge.oneway ? car.forward : !car.forward;
        car.s = car.edge.length - car.s;
        return;
      }
      const next = car.next;
      const lane =
        next.edge.oneway && car.edge.oneway && laneCount(next.edge) === laneCount(car.edge) ? car.lane : laneOffset(next.edge, Math.floor(this.rand() * laneCount(next.edge)));
      const start = Math.min(7, next.edge.length * 0.45);
      const p0 = this.pointAt(car.edge, car.forward, car.s, car.lane);
      const p2 = this.pointAt(next.edge, next.forward, start, lane);
      // Corner where the two lane lines meet, or the midpoint when they're nearly parallel.
      const cross = p0.dx * p2.dz - p0.dz * p2.dx;
      let c: Point = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
      if (Math.abs(cross) > 0.2) {
        const t = ((p2.x - p0.x) * p2.dz - (p2.z - p0.z) * p2.dx) / cross;
        if (t > 0 && t < 30) c = { x: p0.x + p0.dx * t, z: p0.z + p0.dz * t };
      }
      let length = 0,
        prev: Point = p0;
      for (let k = 1; k <= 8; k++) {
        const q = bezier(p0, c, p2, k / 8);
        length += Math.hypot(q.x - prev.x, q.z - prev.z);
        prev = q;
      }
      car.turn = { p0, c, p2, length: Math.max(0.5, length), progress: 0, lane, start };
      car.turning = true;
    }
  }

  private walk(p: Person, dt: number, sim: Simulation, movers: { body: { position: V3; forward: V3; right: V3 }; width: number; speed: number }[]) {
    if (p.dog && p.dog.down > 0) p.dog.down = Math.max(0, p.dog.down - dt);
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
    if (p.bench) return this.visitBench(p, dt);
    if (this.benches.length && !p.dog && !p.cycle && !p.officer && p.panic <= 0) {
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
    // Hop away from vehicles bearing down on us.
    let threatened = false;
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
    // Wait for the player rather than walk into them.
    const w = sim.mode === 'foot' ? sim.walker : null;
    let blocked = false;
    if (w) {
      const fx = -Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      const rx = w.x - p.x,
        rz = w.z - p.z;
      const along = rx * fx + rz * fz;
      blocked = p.panic <= 0 && along > 0 && along < 1.4 && Math.abs(-rx * fz + rz * fx) < 0.7;
    }
    if (blocked || p.hop > 0) {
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
    // Drift toward this path's walking line (crossing streets at junctions).
    p.side += Math.max(-1.2 * dt, Math.min(1.2 * dt, p.baseSide - p.side));
    if (p.s >= p.edge.length) {
      const node = p.forward ? p.edge.b : p.edge.a;
      const options = this.exits(node, p.edge, walkKinds, false);
      if (options.length) {
        const next = options[Math.floor(this.rand() * options.length)];
        p.edge = next.edge;
        p.forward = next.forward;
        p.s = 0;
        const base = this.sidewalk(next.edge);
        // Keep to the same side of the street when we can.
        p.baseSide = Math.sign(p.side) * Math.abs(base) || base;
      } else {
        p.forward = !p.forward;
        p.s = 0;
      }
    }
    this.placePerson(p, dt);
  }
}
