// Where each rescue happens, on the real map (specs/57-rescues.md#the-rescues): its scene's
// people and things, and the landing spot the launcher aims for. Worked out once from the world,
// as the marinas' docks are, so they sit on whatever the map build made.
import type { PhysicsWorld } from '../physics/world';
import type { Building, Edge, Point } from '../world/map';
import { marinaDock, marinas } from './marinas';
import type { RescueId } from './rescues';
import { along, roadPath, type RoadPath } from './road-path';

/** The map a rescue's site is worked out on: the ground, its roads and its buildings. */
export type SiteWorld = PhysicsWorld & { readonly edges: readonly Edge[]; readonly buildings: readonly Building[]; streetNear?(x: number, z: number, r: number): Point | undefined };

export interface Spot extends Point {
  y: number;
}

export interface BaySite {
  name: string;
  /** Where the scene is, for the objective; and the landing spot the launcher aims for. */
  center: Point;
  landing: Spot;
  /** The capsized sailboat (its heading), and the three sailors in the water beside it. */
  boat: Point & { yaw: number };
  sailors: Point[];
  /** The dock the sailors go to: from its shore end `a` to its tip `b`, its deck's height. */
  dock: { a: Point; b: Point; y: number; width: number };
  /** The ambulance parked by the dock, facing `yaw`, and where the paramedics stand. */
  ambulance: Point & { yaw: number };
  medics: Point;
}

export interface QuakeSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The four cars tipped onto people: each car (facing `yaw`), and who's pinned beside it. */
  cars: (Point & { yaw: number; pinned: Point & { yaw: number } })[];
  /** The school's front steps, where the freed walk to. */
  steps: Point;
}

/** Runaway Truck: a stretch of road from the truck's start down to the junction at its foot. */
export interface TruckSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The road, from its foot up. */
  path: RoadPath;
  /** Where the truck starts, m up the road from its foot. */
  start: number;
  foot: Point;
}

/** Pile-up in the Smoke: three crashed cars on a highway, brush fire beside them. */
export interface PileupSite {
  name: string;
  center: Point;
  landing: Spot;
  path: RoadPath;
  cars: (Point & { yaw: number })[];
  /** The patches burning at the start, then those it spreads to, in turn. */
  fires: Point[];
  spread: Point[];
  ambulance: Point & { yaw: number };
}

/** Rockslide on the Grade: hikers on a trail between fallen boulders, more teetering above. */
export interface RockSite {
  name: string;
  center: Point;
  landing: Spot;
  path: RoadPath;
  hikers: Point[];
  /** The boulders across the trail on either side of them. */
  blocks: Spot[];
  /** Those teetering on the slope above, and where on the trail each comes to rest. */
  teeter: (Spot & { lands: Spot })[];
  trailhead: Point;
}

/** Fire on the Roof: people on a burning flat roof downtown. */
export interface RoofSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The roof: its middle, its height and its outline. */
  roof: Spot & { ring: Point[] };
  people: Point[];
  /** The patch burning at the start, then those it spreads to, in turn. */
  fires: Point[];
  spread: Point[];
  ambulance: Point & { yaw: number };
  /** A good spot on the street for the rescue line's foot (for tests and Nova's hint). */
  lineTo: Point;
}

export interface RescueSites {
  capsized: BaySite;
  quake: QuakeSite;
  truck: TruckSite;
  pileup: PileupSite;
  rockslide: RockSite;
  roof: RoofSite;
}

export type BuiltRescue = keyof RescueSites;
export const builtRescues: readonly RescueId[] = ['capsized', 'quake', 'truck', 'pileup', 'rockslide', 'roof'] satisfies BuiltRescue[];

export const rescueSiteRules = {
  /** The capsized sailboat: this far out from the dock's tip, m, along the dock's line. */
  bayOut: 300,
  /** How far apart the sailors are in the water round it, m. */
  sailorsApart: 5,
};

const spot = (world: PhysicsWorld, p: Point): Spot => ({ ...p, y: world.ground(p.x, p.z, 1e4).y });

/** The sites, worked out on `world`. */
export function rescueSites(world: SiteWorld): RescueSites {
  return { capsized: baySite(world), quake: quakeSite(world), truck: truckSite(world), pileup: pileupSite(world), rockslide: rockSite(world), roof: roofSite(world) };
}

/** A road the map must have, or the rescue can't be laid out. */
function road(world: SiteWorld, name: string, from: Point) {
  const p = roadPath(world.edges, name, from);
  if (!p) throw new Error(`No ${name} on the map for a rescue`);
  return p;
}

/** A point `side` m to the right of the path's direction at `d` (negative for the left). */
function aside(path: RoadPath, d: number, side: number): Point {
  const a = along(path, d);
  return { x: a.x - a.dz * side, z: a.z + a.dx * side };
}

/**
 * Runaway Truck: Summit Avenue, the steepest road down into Mill Valley, from 950 m up to its
 * foot at the junction by downtown; you land on the road above the truck (specs/57-rescues.md#webshot--webbing-and-swinging).
 */
function truckSite(world: SiteWorld): TruckSite {
  const path = road(world, 'Summit Avenue', { x: -388, z: 12 });
  const start = 950;
  return { name: 'Runaway Truck', center: along(path, start), landing: spot(world, along(path, start + 90)), path, start, foot: path.points[0] };
}

/**
 * Pile-up in the Smoke: the straight on Shoreline Highway 500 m west of Tam Junction, three cars
 * crashed across it, the brush burning on its south side and the wind from the east, where the
 * ambulance waits (specs/57-rescues.md#wolfclaw--clawing-and-healing).
 */
function pileupSite(world: SiteWorld): PileupSite {
  // The edge from (1549, 3054) west to (1322, 3050), as a path from its east end.
  const edge = world.edges.filter((e) => e.name === 'Shoreline Highway').sort((p, q) => Math.hypot(p.points[0].x - 1549, p.points[0].z - 3054) - Math.hypot(q.points[0].x - 1549, q.points[0].z - 3054))[0];
  const points = edge.points.map((p) => ({ x: p.x, z: p.z }));
  if (points[0].x < points[points.length - 1].x) points.reverse();
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const path: RoadPath = { name: 'Shoreline Highway', points, at, length: at[at.length - 1] };
  const heading = (d: number, skew: number) => {
    const a = along(path, d);
    return Math.atan2(-a.dx, -a.dz) + skew;
  };
  // South is to the left heading west.
  const cars = [
    { ...aside(path, 100, 1.5), yaw: heading(100, 0.5) },
    { ...aside(path, 112, -1.2), yaw: heading(112, -0.35) },
    { ...aside(path, 126, 1), yaw: heading(126, 0.25) },
  ];
  return {
    name: 'Pile-up in the Smoke',
    center: cars[1],
    landing: spot(world, along(path, 200)),
    path,
    cars,
    fires: [aside(path, 150, -12), aside(path, 138, -10)],
    spread: [aside(path, 128, -4.5), aside(path, 114, -4.5), aside(path, 101, -3), aside(path, 88, -9), aside(path, 76, -11)],
    ambulance: { ...aside(path, 30, 3), yaw: heading(30, 0) },
  };
}

/**
 * Rockslide on the Grade: 600 m up the Old Railroad Grade, four hikers between two boulders
 * across the trail, two more teetering on the slope above; the trailhead 205 m down; you land
 * 80 m below them (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim).
 */
function rockSite(world: SiteWorld): RockSite {
  const path = road(world, 'Old Railroad Grade Fire Road', { x: -652, z: -1620 });
  const at = 600;
  const h = (p: Point) => world.ground(p.x, p.z, 1e4).y;
  // Which side the slope rises on.
  const up = h(aside(path, at, 10)) > h(aside(path, at, -10)) ? 1 : -1;
  const hikers = [600, 605, 610, 615].map((d, i) => aside(path, d, (i % 2 ? 1 : -1) * 0.8));
  const blocks = [590, 626].map((d) => spot(world, along(path, d)));
  const teeter = [596, 584].map((d) => ({ ...spot(world, aside(path, d, up * 14)), lands: spot(world, along(path, d)) }));
  return { name: 'Rockslide on the Grade', center: along(path, at + 8), landing: spot(world, along(path, 520)), path, hikers, blocks, teeter, trailhead: along(path, at - 205) };
}

/**
 * Fire on the Roof: the flat-roofed block on Lytton Square's east side, four people on its roof
 * and an ambulance in the street; you land in the square (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades).
 */
function roofSite(world: SiteWorld): RoofSite {
  const middle = (b: Building) => b.ring.reduce((s, p) => ({ x: s.x + p.x / b.ring.length, z: s.z + p.z / b.ring.length }), { x: 0, z: 0 });
  const b = world.buildings.filter((q) => q.roof === 'flat').sort((p, q) => Math.hypot(middle(p).x - 42, middle(p).z - 31) - Math.hypot(middle(q).x - 42, middle(q).z - 31))[0];
  const c = middle(b);
  const y = world.roof?.(c.x, c.z, 1e4) ?? world.ground(c.x, c.z, 1e4).y;
  const toward = (k: number, i: number) => ({ x: c.x + (b.ring[i % b.ring.length].x - c.x) * k, z: c.z + (b.ring[i % b.ring.length].z - c.z) * k });
  const n = b.ring.length;
  const people = [0, 1, 2, 3].map((i) => toward(0.45, Math.round((i * n) / 4)));
  const street = world.streetNear?.(c.x, c.z, 80) ?? { x: c.x - 25, z: c.z };
  const d = Math.hypot(street.x - c.x, street.z - c.z) || 1;
  // The line's foot: out past the wall toward the street, about 20 m from it.
  const reach = Math.max(...b.ring.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
  const lineTo = { x: c.x + ((street.x - c.x) / d) * (reach + 18), z: c.z + ((street.z - c.z) / d) * (reach + 18) };
  return {
    name: 'Fire on the Roof',
    center: c,
    landing: spot(world, { x: -9, z: 10 }),
    roof: { ...c, y, ring: b.ring },
    people,
    fires: [toward(0.6, Math.round(n / 8))],
    spread: [toward(0.6, Math.round((3 * n) / 8)), c, toward(0.6, Math.round((5 * n) / 8)), toward(0.6, Math.round((7 * n) / 8)), toward(0.3, 0)],
    ambulance: { ...street, yaw: Math.atan2(-(c.x - street.x), -(c.z - street.z)) + Math.PI / 2 },
    lineTo,
  };
}

/** Capsized in the Bay: off the Sausalito Yacht Club's dock (specs/57-rescues.md#steelsuit--flying-and-carrying). */
function baySite(world: SiteWorld): BaySite {
  const club = marinas.find((m) => m.name === 'Sausalito Yacht Club')!;
  const laid = marinaDock(world, club);
  if (!laid) throw new Error('No dock at the Sausalito Yacht Club for Capsized in the Bay');
  const { a, b, y, width } = laid.dock;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  const out = rescueSiteRules.bayOut;
  const boat = { x: b.x + u.x * out, z: b.z + u.z * out, yaw: Math.atan2(-u.z, u.x) };
  // The sailors round the hull: one off each end, one off its side toward the dock.
  const n = { x: -u.z, z: u.x };
  const k = rescueSiteRules.sailorsApart;
  const sailors = [
    { x: boat.x + n.x * k, z: boat.z + n.z * k },
    { x: boat.x - n.x * k, z: boat.z - n.z * k },
    { x: boat.x - u.x * k, z: boat.z - u.z * k },
  ];
  // The ambulance on the street nearest the dock's shore end, the paramedics beside it toward the dock.
  const street = world.streetNear?.(a.x, a.z, 150) ?? { x: a.x - u.x * 20, z: a.z - u.z * 20 };
  const toDock = Math.atan2(-(a.x - street.x), -(a.z - street.z));
  const d = Math.hypot(a.x - street.x, a.z - street.z) || 1;
  const medics = { x: street.x + ((a.x - street.x) / d) * 4, z: street.z + ((a.z - street.z) / d) * 4 };
  return {
    name: 'Capsized in the Bay',
    center: { x: boat.x, z: boat.z },
    // The dock's shore end, up the bank.
    landing: spot(world, a),
    boat,
    sailors,
    dock: { a, b, y, width },
    ambulance: { ...street, yaw: toDock + Math.PI / 2 },
    medics,
  };
}

/**
 * Earthquake at Tam High: four cars on the flat ground east of the school's buildings, tipped onto
 * people, their noses to the school; the freed walk to the doors by the north-west corner; the
 * launcher lands you on the playing field to the east (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
 */
function quakeSite(world: SiteWorld): QuakeSite {
  const yaw = Math.PI / 2; // Facing west, toward the school.
  const cars = [1684, 1700, 1716, 1732].map((z, i) => {
    const x = 1672 + (i % 2) * 6;
    // Pinned along the car's south side, lying across under its door.
    return { x, z, yaw, pinned: { x: x + 0.4, z: z + 1.6, yaw: yaw + Math.PI / 2 } };
  });
  return {
    name: 'Earthquake at Tam High',
    center: { x: 1676, z: 1708 },
    landing: spot(world, { x: 1790, z: 1700 }),
    cars,
    steps: { x: 1652, z: 1752 },
  };
}
