// Halloween night in the streets (specs/52-autumn.md#r4--halloween-night): from 17:45 to 22:30
// in autumn the trick-or-treat neighborhoods' streets are closed to cars, with a police blockade
// at every way in, and the crowd of trick-or-treaters are townspeople (traffic.people): groups of
// children in costume following a leader up the front paths to lit doors, a parent a few steps
// behind. Everything here comes from the map and the clock, so every device and the server agree
// on it; the costume rides in the look number, so nothing more goes on the wire.
import { Kind, closestOnSegment, type Edge, type MillValley, type Point } from '../world/map';
import { hash } from '../world/trees';
import type { Season } from '../net/town-clock';
import type { QualityLevel } from '../settings';
import {
  activeCandyBags,
  activeCostumes,
  buildHalloweenTown,
  costumedLook,
  halloweenCrowdShare,
  halloweenRules,
  plainLook,
  type CostumeHat,
  type DecoratedHouse,
  type LookCostume,
  type NeighborhoodId,
} from './halloween';
import { specs } from './vehicles';
import { toughnessOf } from './explosions';
import { farFromAll, type Town } from './town';
import type { Bench, NpcCar, Person, Traffic, TrafficEvening } from './traffic';
import type { ParkedSpot } from './parked';

export const halloweenStreetRules = {
  /** The streets are closed from 17:45 until 22:30, in autumn. */
  closeFrom: 17.75,
  closeUntil: 22.5,
  /** Residential streets with this share of their length within `areaReach` m of a neighborhood's named streets are its streets too. */
  areaReach: 60,
  areaShare: 0.7,
  /** The neighborhood you're in: its area (the houses within 40 m of its streets) and this much more, m. */
  zoneMargin: 150,
  /** Along the closed street from the junction: the sawhorses, the officer's post and the cruiser, m. */
  sawhorsesAt: 4,
  postAt: 6.5,
  cruiserAt: 10,
  /** Blockades are kept within this of a player, m. */
  blockadeRange: 350,
  /** A blockade's cruiser's number, apart from the town's own cars. */
  blockadeIds: 1_000_000_000,
  /** A group comes into being, or goes, only this far from every player, m. */
  unseen: 70,
  /** Groups gone after this long past the crowd's hours even if someone's still near, s. */
  lingerAfter: 60,
  /** Groups out on other streets with decorated houses, by graphics level, and how far from you, m. */
  elsewhere: { low: 1, medium: 2, high: 3, ultra: 3 } as Record<QualityLevel, number>,
  elsewhereRing: [100, 320] as [number, number],
  /** Seconds at a door, and how near the foot of its front path a leader must be to turn up it, m. */
  doorStay: [4, 8] as [number, number],
  doorReach: 3.5,
  /** A front path keeps this clear of every house along it, m. */
  pathClear: 0.9,
  /** A group looks for a door this often, s. */
  doorLook: 0.5,
  /** Children follow this far apart behind their leader, and the parent this much farther, m. */
  spacing: 1.1,
  doorSpacing: 0.75,
  parentGap: 2.5,
  /** The chance a second that a child runs ahead, how far, and for how long at most, s. */
  runAhead: 0.02,
  runAheadBy: 7,
  runAheadFor: 10,
  /** The neighborhood's ordinary pedestrians: this many times as many, and this share of the adults in costume. */
  peopleScale: 2,
  adultCostumes: 1 / 3,
  /** Doors visited by groups are this many times as likely to be heading for (m from the leader). */
  destinationReach: 260,
};

/** Whether the trick-or-treat neighborhoods' streets are closed to cars at `hour` in `season`. */
export function streetsClosed(hour: number, season: Season) {
  if (season !== 'autumn') return false;
  const h = ((hour % 24) + 24) % 24;
  return h >= halloweenStreetRules.closeFrom && h < halloweenStreetRules.closeUntil;
}

/** A police blockade where a closed street meets an open one. */
export interface Blockade {
  index: number;
  hood: NeighborhoodId;
  /** The closed street, and the junction node it's guarded from. */
  edge: Edge;
  node: number;
  /** Whether driving into the closed street from the junction goes the way the edge is drawn. */
  inward: boolean;
  /** The cruiser parked across the lane (its middle, and its heading), and the ROAD CLOSED sawhorses. */
  cruiser: { x: number; z: number; yaw: number; s: number };
  sawhorses: { x: number; z: number; yaw: number }[];
  /** Where the officer stands, facing the junction. */
  post: Bench;
}

/** A decorated house's door that groups can visit: the spot in front of it and the foot of its front path. */
export interface DoorSpot {
  house: DecoratedHouse;
  /** In front of the door, facing it: a spot traffic's visits go to (like a bench). */
  spot: Bench;
  /** The foot of the front path, on the sidewalk, and the street it's on (`s` along it as drawn, `side` to its right). */
  front: Point;
  edge: Edge;
  s: number;
  side: number;
  zone: NeighborhoodId | null;
}

export interface HalloweenStreetMap {
  town: ReturnType<typeof buildHalloweenTown>;
  /** Every street closed during the evening, and each neighborhood's. */
  closed: Set<Edge>;
  byHood: Record<NeighborhoodId, Edge[]>;
  blockades: Blockade[];
  doors: DoorSpot[];
  /** The neighborhood whose area (plus `zoneMargin`) holds (x, z), or null. */
  zoneAt(x: number, z: number): NeighborhoodId | null;
}

const hoods: NeighborhoodId[] = ['sycamore', 'kayPark'];
const carStreet = (e: Edge) => e.kind <= Kind.Residential || e.kind === Kind.Link;
const maps = new WeakMap<MillValley, HalloweenStreetMap>();

/** The closed streets, the blockades and the doors, worked out once for a map. */
export function halloweenStreetMap(world: MillValley): HalloweenStreetMap {
  let map = maps.get(world);
  if (!map) maps.set(world, (map = buildStreetMap(world)));
  return map;
}

function buildStreetMap(world: MillValley): HalloweenStreetMap {
  const R = halloweenStreetRules;
  const town = buildHalloweenTown(world);
  const closed = new Set<Edge>();
  const byHood: Record<NeighborhoodId, Edge[]> = { sycamore: [], kayPark: [] };
  for (const id of hoods) {
    const def = halloweenRules.neighborhoods[id];
    const names = new Set(def.streets.map((s) => s.toLowerCase()));
    const near = (e: Edge, reach: number) => e.points.some((p) => Math.hypot(p.x - def.center.x, p.z - def.center.z) <= reach);
    // The named streets, as far as the neighborhood goes.
    const named = world.edges.filter((e) => !e.deck && (e.kind === Kind.Residential || e.kind === Kind.Tertiary) && names.has(e.name.toLowerCase()) && (() => {
      const mid = e.points[e.points.length >> 1];
      return Math.hypot(mid.x - def.center.x, mid.z - def.center.z) <= def.maxDist;
    })());
    const segs: [Point, Point][] = [];
    for (const e of named) for (let i = 1; i < e.points.length; i++) segs.push([e.points[i - 1], e.points[i]]);
    const within = (x: number, z: number, reach: number) => segs.some(([a, b]) => closestOnSegment(x, z, a, b).distance <= reach);
    const mine = new Set(named);
    // And the residential streets within their area: most of their length close by.
    for (const e of world.edges) {
      if (mine.has(e) || e.deck || e.kind !== Kind.Residential || !near(e, def.maxDist + 100)) continue;
      const n = Math.max(2, Math.ceil(e.length / 5));
      let inside = 0;
      for (let k = 0; k <= n; k++) {
        const p = world.along(e, (e.length * k) / n);
        if (within(p.x, p.z, R.areaReach)) inside++;
      }
      if (inside / (n + 1) >= R.areaShare) mine.add(e);
    }
    for (const e of mine) {
      if (closed.has(e)) continue;
      closed.add(e);
      byHood[id].push(e);
    }
  }

  // The zones, on a 25 m grid: within the area (40 m of the streets) and `zoneMargin` more.
  const G = 25;
  const zone = new Map<number, NeighborhoodId>();
  const cell = (i: number, j: number) => i * 100000 + j;
  for (const id of hoods) {
    const reach = halloweenRules.streetReach + R.zoneMargin;
    for (const e of byHood[id])
      for (let k = 1; k < e.points.length; k++) {
        const a = e.points[k - 1],
          b = e.points[k];
        for (let i = Math.floor((Math.min(a.x, b.x) - reach) / G); i <= Math.floor((Math.max(a.x, b.x) + reach) / G); i++)
          for (let j = Math.floor((Math.min(a.z, b.z) - reach) / G); j <= Math.floor((Math.max(a.z, b.z) + reach) / G); j++) {
            if (zone.has(cell(i, j))) continue;
            if (closestOnSegment((i + 0.5) * G, (j + 0.5) * G, a, b).distance <= reach) zone.set(cell(i, j), id);
          }
      }
  }
  const zoneAt = (x: number, z: number) => zone.get(cell(Math.floor(x / G), Math.floor(z / G))) ?? null;

  // Blockades: wherever a closed street meets a street cars may use, one on the closed street.
  const at = new Map<number, Edge[]>();
  for (const e of world.edges) for (const n of [e.a, e.b]) at.set(n, [...(at.get(n) ?? []), e]);
  const blockades: Blockade[] = [];
  for (const id of hoods)
    for (const e of byHood[id])
      for (const node of [e.a, e.b]) {
        if (e.a === e.b) continue;
        const open = (at.get(node) ?? []).some((o) => o !== e && carStreet(o) && o.length > 1 && !closed.has(o));
        if (!open) continue;
        const inward = node === e.a;
        const along = (d: number) => {
          const p = world.along(e, inward ? Math.min(e.length, d) : Math.max(0, e.length - d));
          // The way into the closed street, and its right.
          const fx = inward ? p.dx : -p.dx,
            fz = inward ? p.dz : -p.dz;
          return { x: p.x, z: p.z, fx, fz, rx: -fz, rz: fx };
        };
        const L = e.length;
        const w = e.width;
        const c = along(Math.min(R.cruiserAt, L * 0.6));
        // Across the lane coming in (on the right going in), nose to the curb.
        const cruiser = { x: c.x + c.rx * (w / 4), z: c.z + c.rz * (w / 4), yaw: Math.atan2(-c.rx, -c.rz), s: inward ? Math.min(R.cruiserAt, L * 0.6) : L - Math.min(R.cruiserAt, L * 0.6) };
        const h = along(Math.min(R.sawhorsesAt, L * 0.3));
        // Two sawhorses across the street, facing whoever drives up to them.
        const facing = Math.atan2(h.fx, h.fz);
        const sawhorses = [-1, 1].map((k) => ({ x: h.x + h.rx * k * (w / 4), z: h.z + h.rz * k * (w / 4), yaw: facing }));
        const o = along(Math.min(R.postAt, L * 0.45));
        const side = -(w / 2 - 0.6);
        const post: Bench = { x: o.x + o.rx * side, z: o.z + o.rz * side, yaw: facing, stand: true, kind: 'post', stay: [1e9, 1e9] };
        blockades.push({ index: blockades.length, hood: id, edge: e, node, inward, cruiser, sawhorses, post });
      }

  // Doors: each decorated house's, with a clear straight front path to the sidewalk of its street.
  const streets = world.edges.filter((e) => !e.deck && e.kind >= Kind.Primary && e.kind <= Kind.Residential && e.length > 5);
  const SG = 50;
  const streetGrid = new Map<number, Edge[]>();
  for (const e of streets) {
    const cells = new Set<number>();
    for (const p of e.points) cells.add(cell(Math.floor(p.x / SG), Math.floor(p.z / SG)));
    for (let k = 1; k < e.points.length; k++) {
      const a = e.points[k - 1],
        b = e.points[k];
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 20);
      for (let i = 1; i < n; i++) cells.add(cell(Math.floor((a.x + ((b.x - a.x) * i) / n) / SG), Math.floor((a.z + ((b.z - a.z) * i) / n) / SG)));
    }
    for (const c of cells) streetGrid.set(c, [...(streetGrid.get(c) ?? []), e]);
  }
  const doors: DoorSpot[] = [];
  for (const house of town.houses) {
    const d = house.door;
    let best: { e: Edge; x: number; z: number; distance: number; s: number; dx: number; dz: number } | null = null;
    const ci = Math.floor(d.x / SG),
      cj = Math.floor(d.z / SG);
    const seen = new Set<Edge>();
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const e of streetGrid.get(cell(i, j)) ?? []) {
          if (seen.has(e)) continue;
          seen.add(e);
          for (let k = 1; k < e.points.length; k++) {
            const a = e.points[k - 1],
              b = e.points[k];
            const hit = closestOnSegment(d.x, d.z, a, b);
            if (best && hit.distance >= best.distance) continue;
            const span = e.lengths[k] - e.lengths[k - 1] || 1;
            best = { e, x: hit.x, z: hit.z, distance: hit.distance, s: e.lengths[k - 1] + hit.t * span, dx: (b.x - a.x) / span, dz: (b.z - a.z) / span };
          }
        }
    if (!best) continue;
    const half = best.e.width / 2 + 1.5;
    if (best.distance < half + 0.8 || best.distance > 40) continue;
    const ux = (d.x - best.x) / best.distance,
      uz = (d.z - best.z) / best.distance;
    const front = { x: best.x + ux * half, z: best.z + uz * half };
    // Nobody walks through a house: the whole path from the sidewalk to the door is clear, with
    // room for a group walking it two abreast.
    const length = best.distance - half;
    let clear = true;
    for (let t = 0; t <= length && clear; t += 0.5) if (world.buildingNear(front.x + ux * t, front.z + uz * t, R.pathClear)) clear = false;
    if (!clear || world.buildingNear(d.x, d.z, R.pathClear)) continue;
    const side = Math.sign(ux * -best.dz + uz * best.dx) * half;
    const zone = house.neighborhood ?? zoneAt(d.x, d.z);
    // In front of the door facing it (the house's door faces out, toward the street).
    const spot: Bench = { x: d.x, z: d.z, yaw: d.yaw + Math.PI, stand: true, kind: 'door', stay: R.doorStay };
    doors.push({ house, spot, front, edge: best.e, s: best.s, side, zone });
  }
  return { town, closed, byHood, blockades, doors, zoneAt };
}

/** The parked cars put away while the streets are closed: those at the curb of a closed street. */
export function closedParkedSpots(map: HalloweenStreetMap, spots: readonly ParkedSpot[]): Set<number> {
  const out = new Set<number>();
  const segs: { a: Point; b: Point; reach: number }[] = [];
  for (const e of map.closed) for (let i = 1; i < e.points.length; i++) segs.push({ a: e.points[i - 1], b: e.points[i], reach: e.width / 2 + 2.5 });
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const s of segs) {
    minX = Math.min(minX, s.a.x, s.b.x);
    maxX = Math.max(maxX, s.a.x, s.b.x);
    minZ = Math.min(minZ, s.a.z, s.b.z);
    maxZ = Math.max(maxZ, s.a.z, s.b.z);
  }
  for (const p of spots) {
    if (p.where !== 'curb' || p.x < minX - 10 || p.x > maxX + 10 || p.z < minZ - 10 || p.z > maxZ + 10) continue;
    if (segs.some((s) => closestOnSegment(p.x, p.z, s.a, s.b).distance <= s.reach)) out.add(p.id);
  }
  return out;
}

/** A costume for someone, from a seed: a child's with a candy bag, an adult's without. */
export function costumeFor(seed: number, plain: number, child: boolean, hat: CostumeHat = 'none'): LookCostume {
  if (hat !== 'none') return { costume: 'none', colorway: 0, bag: 'none', hat };
  const ci = Math.floor(hash(seed, 1, 211) * activeCostumes.length);
  const colorway = Math.floor(hash(seed, 2, 211) * 3);
  // The bag goes with the costume and the look, so the models stay a small set (person-models.ts).
  const bag = child ? activeCandyBags[(ci + colorway + (plain % 2)) % activeCandyBags.length] : 'none';
  return { costume: activeCostumes[ci], colorway, bag, hat: 'none' };
}

export interface EveningNow {
  hour: number;
  season: Season;
  /** The graphics level the crowd is sized for (the server's is Medium). */
  quality: QualityLevel;
}

interface Group {
  id: number;
  hood: NeighborhoodId | null;
  leader: Person;
  kids: Person[];
  parent: Person | null;
  /** Doors (spot numbers) already visited. */
  visited: Set<number>;
  /** Where the leader has walked, oldest first: x, z pairs. */
  trail: number[];
  look: number;
}

/**
 * Runs Halloween night for traffic: the closures, the blockades with their cruisers and officers,
 * and the crowd. Installed once on each device's traffic and the server's (`install`).
 */
export class HalloweenStreets implements TrafficEvening {
  /** Each door's spot number in traffic's spots, and each blockade post's. */
  private readonly doorAt = new Map<number, DoorSpot>();
  private readonly postIndex: number[] = [];
  private readonly doorGrid = new Map<number, DoorSpot[]>();
  readonly groups = new Map<number, Group>();
  private nextGroup = 1;
  /** Blockade cruisers and officers in town now, by blockade. */
  readonly cruisers = new Map<number, NpcCar>();
  readonly officers = new Map<number, Person>();
  /** Children running ahead: to where, and for how long more. */
  private readonly ahead = new Map<Person, { x: number; z: number; time: number }>();
  /** Doors with a group at them now, and who's knocking. */
  readonly knocking = new Map<number, Person>();
  private past = 0;
  private time = 0;
  private hood: NeighborhoodId | null = null;

  /** Puts Halloween night into `traffic` once (the same spots in the same order everywhere). */
  static install(traffic: Traffic, world: MillValley, now: () => EveningNow): HalloweenStreets {
    if (traffic.evening instanceof HalloweenStreets) {
      traffic.evening.now = now;
      return traffic.evening;
    }
    const streets = new HalloweenStreets(halloweenStreetMap(world), traffic, world, now);
    traffic.evening = streets;
    return streets;
  }

  constructor(
    readonly map: HalloweenStreetMap,
    private readonly traffic: Traffic,
    private readonly world: MillValley,
    public now: () => EveningNow,
  ) {
    const lit = (house: DecoratedHouse) => () => {
      const n = this.now();
      return !house.smashed && halloweenCrowdShare(n.hour, n.season) > 0;
    };
    const first = traffic.addSpots(map.doors.map((d) => ({ ...d.spot, open: lit(d.house) })));
    map.doors.forEach((d, i) => {
      this.doorAt.set(first + i, d);
      const key = Math.floor(d.front.x / 25) * 100000 + Math.floor(d.front.z / 25);
      this.doorGrid.set(key, [...(this.doorGrid.get(key) ?? []), d]);
    });
    const closedNow = () => {
      const n = this.now();
      return streetsClosed(n.hour, n.season);
    };
    const posts = traffic.addSpots(map.blockades.map((b) => ({ ...b.post, open: closedNow })));
    map.blockades.forEach((_, i) => this.postIndex.push(posts + i));
  }

  /** The door whose spot traffic numbers `index`, if it's one. */
  door(index: number) {
    return this.doorAt.get(index);
  }

  closed(edge: Edge) {
    if (!this.map.closed.has(edge)) return false;
    const n = this.now();
    return streetsClosed(n.hour, n.season);
  }

  people(at: Point) {
    const n = this.now();
    return halloweenCrowdShare(n.hour, n.season) > 0 && this.map.zoneAt(at.x, at.z) ? halloweenStreetRules.peopleScale : 1;
  }

  /** One adult in three in the neighborhood dresses up for the evening; anyone else in everyday clothes. */
  dress(p: Person) {
    if (p.crowd) return;
    const n = this.now();
    const out = halloweenCrowdShare(n.hour, n.season) > 0 && this.map.zoneAt(p.x, p.z) !== null;
    if (out && !p.child && !p.officer && !p.cycle && hash(p.id, 7, 212) < halloweenStreetRules.adultCostumes) {
      const plain = plainLook(p.look);
      p.look = costumedLook(plain, costumeFor(p.id, plain, false));
    } else p.look = plainLook(p.look);
  }

  destination(p: Person): Point | null | undefined {
    const g = p.crowd && p.crowd.role !== 'post' ? this.groups.get(p.crowd.group) : undefined;
    if (!g) return undefined;
    // The next door not yet visited, within a walk, in their own neighborhood.
    const R = halloweenStreetRules;
    const list = this.map.doors.filter((d) => d.zone === g.hood && !g.visited.has(this.spotOf(d)) && Math.hypot(d.front.x - p.x, d.front.z - p.z) < R.destinationReach && Math.hypot(d.front.x - p.x, d.front.z - p.z) > 20);
    if (!list.length) return null;
    const d = list[Math.floor(hash(g.id, (g.look += 1), 213) * list.length)];
    return { x: d.front.x, z: d.front.z };
  }

  private spotIndex = new Map<DoorSpot, number>();
  private spotOf(d: DoorSpot) {
    if (!this.spotIndex.size) for (const [i, door] of this.doorAt) this.spotIndex.set(door, i);
    return this.spotIndex.get(d) ?? -1;
  }

  step(dt: number, town: Town) {
    this.time += dt;
    const n = this.now();
    const share = halloweenCrowdShare(n.hour, n.season);
    this.past = share > 0 ? 0 : this.past + dt;
    const present = new Set(this.traffic.people);
    this.stepBlockades(town, streetsClosed(n.hour, n.season), present);
    // Who's at a door now (the leader of the group knocking).
    this.knocking.clear();
    for (const p of this.traffic.people) if (p.bench && p.bench.phase !== 'back' && this.doorAt.has(p.bench.index)) this.knocking.set(p.bench.index, p);
    this.stepCrowd(dt, town, n, share, present);
  }

  // ---------------------------------------------------------------------------------------
  // Blockades

  private stepBlockades(town: Town, on: boolean, present: Set<Person>) {
    const R = halloweenStreetRules;
    const cars = new Set(this.traffic.cars);
    for (const b of this.map.blockades) {
      const near = on && !farFromAll(town, b.cruiser.x, b.cruiser.z, R.blockadeRange);
      let car = this.cruisers.get(b.index);
      // Taken, chased off in a pursuit, or cleared away: back once nobody's looking.
      if (car && !cars.has(car)) {
        this.cruisers.delete(b.index);
        car = undefined;
        if (near && !farFromAll(town, b.cruiser.x, b.cruiser.z, R.unseen)) continue;
      }
      if (near && !car) this.cruisers.set(b.index, this.addCruiser(b));
      else if (!near && car) {
        this.traffic.removeCar(car.id);
        this.cruisers.delete(b.index);
      }
      let officer = this.officers.get(b.index);
      if (officer && !present.has(officer)) {
        this.officers.delete(b.index);
        officer = undefined;
      }
      if (near && !officer) this.officers.set(b.index, this.addOfficer(b));
      else if (!near && officer) {
        // Off duty: walks the beat like any officer, then goes like anyone out of range.
        officer.crowd = undefined;
        if (officer.bench) officer.bench.phase = 'back';
        this.officers.delete(b.index);
      }
    }
  }

  private addCruiser(b: Blockade): NpcCar {
    const car = this.traffic.addCar(b.edge, b.inward, b.inward ? b.cruiser.s : b.edge.length - b.cruiser.s, 'cautious');
    const spec = specs.police;
    Object.assign(car, {
      id: halloweenStreetRules.blockadeIds + b.index,
      blockade: b.index,
      style: 'police',
      paint: spec.paint,
      length: spec.length,
      width: spec.width,
      height: spec.height,
      health: toughnessOf.police,
      speed: 0,
      x: b.cruiser.x,
      z: b.cruiser.z,
      y: this.world.ground(b.cruiser.x, b.cruiser.z, Infinity).y,
      yaw: b.cruiser.yaw,
      pitch: 0,
      next: null,
      turn: null,
      turning: false,
    });
    return car;
  }

  private addOfficer(b: Blockade): Person {
    const p = this.traffic.addPerson(b.edge, b.inward, b.inward ? halloweenStreetRules.postAt : b.edge.length - halloweenStreetRules.postAt);
    Object.assign(p, { child: false, officer: true, cycle: null, dog: null, dest: null, look: Math.floor(hash(b.index, 3, 214) * 1e6) });
    p.crowd = { role: 'post', group: b.index };
    p.bench = { index: this.postIndex[b.index], seat: 0, phase: 'go', time: 0 };
    return p;
  }

  // ---------------------------------------------------------------------------------------
  // The crowd

  private stepCrowd(dt: number, town: Town, n: EveningNow, share: number, present: Set<Person>) {
    const R = halloweenStreetRules;
    const players = town.players;
    // The neighborhood someone's in: the first player's to be in one, never both at once.
    let hood: NeighborhoodId | null = null;
    for (const p of players) if ((hood = this.map.zoneAt(p.x, p.z))) break;
    this.hood = hood;
    const caps = halloweenRules.crowdCaps[n.quality];
    const total = hood ? Math.round(caps.total * share) : 0;
    const parents = hood ? Math.round(caps.parents * share) : 0;
    const inTown = players.some((p) => p.x > -2200 && p.x < 4800 && p.z > -1800 && p.z < 4200);
    const elsewhere = !hood && share > 0 && inTown ? R.elsewhere[n.quality] : 0;

    // Those who've gone (knocked off the map, cleared, out of range) leave their group.
    for (const g of [...this.groups.values()]) {
      const mine = (m: Person) => present.has(m) && m.crowd?.group === g.id;
      g.kids = g.kids.filter(mine);
      if (g.parent && !mine(g.parent)) g.parent = null;
      if (!mine(g.leader)) {
        const next = g.kids.shift();
        if (!next) {
          if (g.parent) g.parent.crowd = undefined;
          this.groups.delete(g.id);
          continue;
        }
        g.leader = next;
        next.crowd = { role: 'leader', group: g.id };
        g.trail = [];
      }
    }

    // Groups that should go: out of their neighborhood, of the wrong kind now, too many, or past the hours.
    const unseen = (g: Group) => this.members(g).every((m) => farFromAll(town, m.x, m.z, R.unseen));
    const count = { members: 0, parents: 0, elsewhere: 0 };
    for (const g of this.groups.values()) {
      const far = this.members(g).every((m) => farFromAll(town, m.x, m.z, this.traffic.despawn.people));
      const wrong = g.hood !== null ? g.hood !== hood || this.map.zoneAt(g.leader.x, g.leader.z) !== g.hood : hood !== null || elsewhere === 0;
      if (far || (wrong && unseen(g)) || this.past > R.lingerAfter) {
        this.retire(g);
        continue;
      }
      if (g.hood) {
        count.members += this.members(g).length;
        if (g.parent) count.parents++;
      } else count.elsewhere++;
    }
    // More than wanted (the evening thinning out): the farthest unseen group goes.
    if (hood && count.members > total) {
      const extra = [...this.groups.values()].filter((g) => g.hood === hood && unseen(g));
      const farthest = extra.sort((a, b) => this.nearest(players, b.leader) - this.nearest(players, a.leader))[0];
      if (farthest && count.members - this.members(farthest).length >= total - 1) {
        count.members -= this.members(farthest).length;
        this.retire(farthest);
      }
    }
    // Fewer than wanted: a new group, somewhere out of sight, one a step.
    if (hood && count.members < total) this.spawnGroup(hood, total - count.members, count.parents < parents, town);
    else if (!hood && count.elsewhere < elsewhere) this.spawnGroup(null, 2 + Math.floor(hash(this.nextGroup, 5, 215) * 3), true, town);

    // The trail each leader leaves for the rest to follow.
    for (const g of this.groups.values()) {
      const t = g.trail;
      const lx = t[t.length - 2],
        lz = t[t.length - 1];
      if (!t.length || Math.hypot(g.leader.x - lx, g.leader.z - lz) > 0.3) {
        t.push(g.leader.x, g.leader.z);
        if (t.length > 160) t.splice(0, t.length - 160);
      }
    }
    for (const [kid, run] of this.ahead) if ((run.time -= dt) <= 0 || !present.has(kid)) this.ahead.delete(kid);
  }

  private members(g: Group) {
    return [g.leader, ...g.kids, ...(g.parent ? [g.parent] : [])];
  }

  private nearest(players: Town['players'], p: Point) {
    return Math.min(...players.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
  }

  private retire(g: Group) {
    const gone = new Set(this.members(g));
    for (let i = this.traffic.people.length - 1; i >= 0; i--) if (gone.has(this.traffic.people[i])) this.traffic.people.splice(i, 1);
    for (const m of gone) this.ahead.delete(m);
    this.groups.delete(g.id);
  }

  /** A new group at the foot of a door's path out of everyone's sight: `room` more at most. */
  private spawnGroup(hood: NeighborhoodId | null, room: number, withParent: boolean, town: Town) {
    const R = halloweenStreetRules;
    const id = this.nextGroup++;
    const players = town.players;
    const fits = (d: DoorSpot) => {
      if (d.zone !== hood) return false;
      const near = this.nearest(players, d.front);
      return hood ? near >= R.unseen : near >= R.elsewhereRing[0] && near <= R.elsewhereRing[1];
    };
    let door: DoorSpot | undefined;
    const doors = this.map.doors;
    for (let k = 0; k < 24 && !door; k++) {
      const d = doors[Math.floor(hash(id, k, 216) * doors.length)];
      if (fits(d)) door = d;
    }
    if (!door) {
      const list = doors.filter(fits);
      door = list[Math.floor(hash(id, 99, 216) * list.length)];
    }
    if (!door) return;
    // Two to four children (one group in six older kids on their own), and a parent.
    const r = hash(id, 1, 217);
    const want = r < 0.4 ? 2 : r < 0.85 ? 3 : 4;
    const alone = id % 6 === 5 || !withParent;
    const kids = Math.max(1, Math.min(want, room - (alone ? 0 : 1)));
    const parent = !alone && room > kids;
    const forward = hash(id, 2, 217) < 0.5;
    const s = forward ? door.s : door.edge.length - door.s;
    const side = forward ? door.side : -door.side;
    const plainBase = Math.floor(hash(id, 3, 217) * 1e6);
    const make = (k: number, role: 'leader' | 'kid' | 'parent') => {
      const p = this.traffic.addPerson(door!.edge, forward, Math.max(0, s - k * R.spacing));
      const child = role !== 'parent';
      const older = alone && child;
      const plain = (plainBase + k * 7919) % 1e6;
      const hat: CostumeHat = role === 'parent' && hash(id, 4, 217) < 0.2 ? (hash(id, 5, 217) < 0.5 ? 'witch' : 'cat') : 'none';
      const look = role === 'parent' ? (hat === 'none' ? plain : costumedLook(plain, costumeFor(id * 8 + k, plain, false, hat))) : costumedLook(plain, costumeFor(id * 8 + k, plain, true));
      const pace = child ? (older ? 1.3 : 1.15) + hash(id, k, 218) * 0.15 : 1.3;
      Object.assign(p, { child, officer: false, cycle: null, dog: null, look, pace, speed: pace, bench: null, side, baseSide: side, crowd: { role, group: id } });
      this.traffic.placePerson(p);
      return p;
    };
    const leader = make(0, 'leader');
    const g: Group = { id, hood, leader, kids: [], parent: null, visited: new Set(), trail: [], look: 0 };
    for (let k = 1; k < kids; k++) g.kids.push(make(k, 'kid'));
    if (parent) g.parent = make(kids + 1, 'parent');
    this.groups.set(id, g);
    leader.dest = this.destination(leader) ?? null;
    for (const m of [...g.kids, ...(g.parent ? [g.parent] : [])]) m.dest = null;
  }

  // ---------------------------------------------------------------------------------------
  // Walking

  walk(p: Person, dt: number): boolean {
    const tag = p.crowd!;
    if (tag.role === 'post') {
      // Back to the post once up and calm again.
      if (!p.bench && p.panic <= 0 && p.down <= 0 && this.postIndex[tag.group] !== undefined) p.bench = { index: this.postIndex[tag.group], seat: 0, phase: 'go', time: 0 };
      return false;
    }
    const g = this.groups.get(tag.group);
    if (!g) {
      p.crowd = undefined;
      return false;
    }
    if (tag.role === 'leader') {
      this.lead(g, p);
      return false;
    }
    if (p.panic > 0 || p.hop > 0) return false;
    return this.follow(g, p, dt);
  }

  /** The leader walks the sidewalk as anyone does, turning up the front path of each lit door it passes. */
  private lead(g: Group, p: Person) {
    const R = halloweenStreetRules;
    if (p.bench || p.panic > 0) return;
    if ((Math.floor(this.time / R.doorLook) + g.id) % 2 !== 0) return;
    const ci = Math.floor(p.x / 25),
      cj = Math.floor(p.z / 25);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const d of this.doorGrid.get(i * 100000 + j) ?? []) {
          if (Math.hypot(d.front.x - p.x, d.front.z - p.z) > R.doorReach) continue;
          const index = this.spotOf(d);
          if (g.visited.has(index) || this.knocking.has(index) || !this.traffic.benches[index]?.open?.()) continue;
          if (!this.clearTo(p.x, p.z, d.spot.x, d.spot.z)) continue;
          g.visited.add(index);
          this.knocking.set(index, p);
          p.bench = { index, seat: 0, phase: 'go', time: 0 };
          return;
        }
  }

  /** Whether the straight way from (x0, z0) to (x1, z1) misses every house. */
  private clearTo(x0: number, z0: number, x1: number, z1: number) {
    const l = Math.hypot(x1 - x0, z1 - z0);
    for (let t = 0; t <= l; t += 0.5) if (this.world.buildingNear(x0 + ((x1 - x0) * t) / l, z0 + ((z1 - z0) * t) / l, 0.4)) return false;
    return true;
  }

  /** A child or parent following the leader's trail, gathering at the door, or running ahead. */
  private follow(g: Group, p: Person, dt: number) {
    const R = halloweenStreetRules;
    const leader = g.leader;
    const k = p === g.parent ? g.kids.length + 1 : g.kids.indexOf(p) + 1;
    const visit = leader.bench;
    const door = visit && visit.phase === 'sit' ? this.doorAt.get(visit.index) : undefined;
    // At the door they close up behind the leader on the front path, the parent waiting farther back.
    const gap = k * (door ? R.doorSpacing : R.spacing) + (p === g.parent ? R.parentGap : 0);
    let tx: number, tz: number;
    let run = false;
    const ahead = this.ahead.get(p);
    if (ahead && !leader.bench) {
      tx = ahead.x;
      tz = ahead.z;
      run = true;
      // Caught up with: falls in behind again.
      if (Math.hypot(leader.x - ahead.x, leader.z - ahead.z) < 1.5) this.ahead.delete(p);
    } else {
      const at = this.trailPoint(g, gap);
      tx = at.x + at.rx * (k % 2 ? 0.35 : -0.35);
      tz = at.z + at.rz * (k % 2 ? 0.35 : -0.35);
      if (this.world.buildingNear(tx, tz, 0.4)) [tx, tz] = [at.x, at.z];
      // Now and then a child runs on ahead along the sidewalk, and waits there.
      if (p !== g.parent && !leader.bench && leader.speed > 0.5 && hash(p.id, Math.floor(this.time * 2), 219) < R.runAhead / 2) {
        const s = leader.s + R.runAheadBy;
        if (s < leader.edge.length) {
          const q = this.traffic.pointAt(leader.edge, leader.forward, s, leader.side);
          if (!this.world.buildingNear(q.x, q.z, 0.3) && this.clearTo(p.x, p.z, q.x, q.z)) this.ahead.set(p, { x: q.x, z: q.z, time: R.runAheadFor });
        }
      }
    }
    const dx = tx - p.x,
      dz = tz - p.z;
    const distance = Math.hypot(dx, dz);
    const pace = run ? 3 : Math.max(p.pace, leader.speed) * (distance > 2 ? 1.6 : distance > 0.6 ? 1.15 : 0.9);
    const step = Math.min(distance, pace * dt);
    const nx = p.x + (dx / (distance || 1)) * step,
      nz = p.z + (dz / (distance || 1)) * step;
    if (distance > 0.15 && !this.world.buildingNear(nx, nz, 0.1)) {
      p.x = nx;
      p.z = nz;
      p.yaw = Math.atan2(-dx, -dz);
      p.speed = dt > 0 ? step / dt : 0;
      p.waiting = 0;
    } else {
      // There, or a wall in the way: waiting, facing the leader. Kept from the group long enough, they go their own way.
      p.speed = 0;
      p.yaw = Math.atan2(-(leader.x - p.x), -(leader.z - p.z));
      if (distance > 0.15 && (p.waiting += dt) > 3) {
        p.crowd = undefined;
        p.waiting = 0;
      }
    }
    p.y = this.world.ground(p.x, p.z, p.y + 2).y;
    // Where the usual walk would have them, for when it takes over (running off, knocked down).
    p.edge = leader.edge;
    p.forward = leader.forward;
    p.s = Math.max(0, leader.s - gap);
    p.side = p.baseSide = leader.side;
    const q = this.traffic.pointAt(p.edge, p.forward, p.s, p.side);
    p.push = { x: p.x - q.x, z: p.z - q.z };
    p.ease = undefined;
    p.dest = null;
    return true;
  }

  /** The point `gap` m back along the leader's trail, and its right (perpendicular to the way they walked). */
  private trailPoint(g: Group, gap: number) {
    const t = g.trail;
    let x = g.leader.x,
      z = g.leader.z,
      left = gap;
    let dx = -Math.sin(g.leader.yaw),
      dz = -Math.cos(g.leader.yaw);
    for (let i = t.length - 2; i >= 0; i -= 2) {
      const px = t[i],
        pz = t[i + 1];
      const l = Math.hypot(px - x, pz - z);
      if (l < 1e-6) continue;
      dx = (x - px) / l;
      dz = (z - pz) / l;
      if (l >= left) return { x: x - dx * left, z: z - dz * left, rx: -dz, rz: dx };
      left -= l;
      x = px;
      z = pz;
    }
    return { x, z, rx: -dz, rz: dx };
  }

  /** The neighborhood whose crowd is out now, if any. */
  activeHood() {
    return this.hood;
  }
}
