// Where each rescue happens, on the real map (specs/57-rescues.md#the-rescues): its scene's
// people and things, and the landing spot the launcher aims for. Worked out once from the world,
// as the marinas' docks are, so they sit on whatever the map build made.
import type { PhysicsWorld } from '../physics/world';
import type { Point } from '../world/map';
import { marinaDock, marinas } from './marinas';
import type { RescueId } from './rescues';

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

export interface RescueSites {
  capsized: BaySite;
  quake: QuakeSite;
}

export type BuiltRescue = keyof RescueSites;
export const builtRescues: readonly RescueId[] = ['capsized', 'quake'] satisfies BuiltRescue[];

export const rescueSiteRules = {
  /** The capsized sailboat: this far out from the dock's tip, m, along the dock's line. */
  bayOut: 300,
  /** How far apart the sailors are in the water round it, m. */
  sailorsApart: 5,
};

const spot = (world: PhysicsWorld, p: Point): Spot => ({ ...p, y: world.ground(p.x, p.z, 1e4).y });

/** The sites, worked out on `world`. */
export function rescueSites(world: PhysicsWorld): RescueSites {
  return { capsized: baySite(world), quake: quakeSite(world) };
}

/** Capsized in the Bay: off the Sausalito Yacht Club's dock (specs/57-rescues.md#steelsuit--flying-and-carrying). */
function baySite(world: PhysicsWorld): BaySite {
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
  const street = (world as { streetNear?(x: number, z: number, r: number): Point | undefined }).streetNear?.(a.x, a.z, 150) ?? { x: a.x - u.x * 20, z: a.z - u.z * 20 };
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
function quakeSite(world: PhysicsWorld): QuakeSite {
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
