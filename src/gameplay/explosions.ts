// Vehicles that blow up: how many damage points each can take, the fire and fuse once one is
// wrecked, and blasts whose damage and shove fall off to nothing at their radius. Shared by
// the game and the shared town's server. See specs/36-explosions.md.
import type { V3 } from '../physics/math';
import type { BoatStyle, CarStyle, PlaneSpec, VehicleSpec } from './vehicles';
import type { HitWeapon } from './simulation';

export const blastRules = {
  /** Seconds a vehicle burns at 0% before it explodes. */
  fuse: 5,
  /** A vehicle left this share of its toughness below zero explodes without waiting. */
  overkill: 1 / 3,
  /** Seconds before a vehicle set off by a blast (or overkill) explodes: chains ripple. */
  chain: 0.2,
  /** A vehicle's explosion. */
  vehicle: { radius: 10, damage: 100, shove: 12 },
  /** How far around an explosion people run from it, m. */
  alarm: 60,
  /** How fast an exploding vehicle hops up, m/s. */
  hop: 5,
  /** Health lost when the vehicle you're in explodes under you. */
  eject: 50,
  /** Share of a blast's damage that reaches you through your vehicle's body. */
  cabin: 0.25,
  /** Blast damage on foot past which you're thrown in a tumble. */
  tumble: 10,
  /** Heavier vehicles than this (kg) are shoved less, in proportion. */
  shoveMass: 1500,
  /**
   * Where a blast lifts a vehicle: this share of the way from its middle to its near side, so
   * it rolls away from the blast as it's thrown (a tank shell's direct hit rolls a Humvee over).
   */
  lift: 0.3,
};

export interface BlastPower {
  radius: number;
  damage: number;
  /** Shove at the center, m/s. */
  shove: number;
}

/** Damage points each kind of vehicle can take: its condition is the share it has left. */
export const toughnessOf: Record<CarStyle | PlaneSpec['style'] | BoatStyle, number> = {
  bmx: 40,
  roadBike: 40,
  mountainBike: 40,
  scooter: 40,
  dirtBike: 50,
  snowmobile: 60,
  plow: 300,
  tractor: 220,
  sleigh: 400,
  sportBike: 50,
  cruiser: 60,
  maluch: 60,
  compact: 80,
  hatchback: 85,
  coupe: 90,
  sport: 90,
  sedan: 100,
  wagon: 100,
  minivan: 120,
  rs6: 120,
  // Armored.
  nightcar: 250,
  webcar: 160,
  suv: 130,
  offroad: 140,
  pickup: 140,
  // A chromoly roll cage (specs/51-rs-tron.md).
  rstron: 150,
  // Light, but caged too (specs/86-rally-cars.md).
  grpb: 110,
  wrc: 120,
  // Military: armored ([military vehicles](../../specs/39-military-vehicles.md)).
  // The Humvee takes two RPG rockets or tank shells before it burns; the tank is near
  // indestructible (about 13 rockets) and drives over smaller vehicles (specs/39-military-vehicles.md).
  humvee: 700,
  fireEngine: 260,
  wildland: 220,
  bus: 240,
  schoolBus: 220,
  transporter: 270,
  tank: 6000,
  apache: 400,
  f16: 200,
  police: 160,
  cub: 50,
  glider: 30,
  gyro: 70,
  cessna: 70,
  md500: 70,
  beaver: 90,
  iskra: 120,
  cargo: 300,
  // Watercraft ([watercraft](../../specs/40-watercraft.md)).
  jetski: 60,
  runabout: 90,
  speedboat: 140,
  sloop: 100,
  yacht: 300,
};

export const toughness = (spec: VehicleSpec) => toughnessOf[spec.style];

/** Everything with fuel burns; bicycles don't. */
export const burns = (spec: VehicleSpec) => spec.kind !== 'car' || spec.bike !== 'bicycle';

/** What a vehicle with `left` damage points left (below zero past 0%) should do now. */
export function fate(left: number, points: number): 'fine' | 'fire' | 'explode' {
  if (left <= -points * blastRules.overkill) return 'explode';
  return left <= 0 ? 'fire' : 'fine';
}

/** Share of a blast's full force at `distance` from its center. */
export const falloff = (distance: number, radius: number) => Math.max(0, 1 - distance / radius);

/** Distance from `point` to the nearest point of an upright cylinder. */
export function blastDistance(t: { x: number; z: number; y0: number; y1: number; radius: number }, point: V3) {
  const outside = Math.max(0, Math.hypot(t.x - point.x, t.z - point.z) - t.radius);
  const above = point.y < t.y0 ? t.y0 - point.y : point.y > t.y1 ? point.y - t.y1 : 0;
  return Math.hypot(outside, above);
}

/** Something a blast can hit: an upright cylinder, maybe one of several of the same thing. */
export interface BlastTarget {
  kind: string;
  x: number;
  z: number;
  y0: number;
  y1: number;
  radius: number;
  ref?: { on: string; id: number };
  hit(damage: number, push: { x: number; z: number }, point: V3, melee: boolean, weapon?: HitWeapon): void;
}

/**
 * Hits each thing near a blast once, by its nearest part (a car is several cylinders), with
 * damage and an outward shove falling off with distance. Monster weaknesses treat a blast
 * like a shotgun's; a rocket's blast is the RPG's, which they take the same way, and which a
 * deathmatch reaches farther with. `skip` leaves some targets out (those another device will handle).
 */
export function blastTargets(
  targets: readonly BlastTarget[],
  point: V3,
  power: BlastPower,
  skip?: (t: BlastTarget) => boolean,
  weapon: HitWeapon = 'shotgun',
) {
  const nearest = new Map<unknown, { t: BlastTarget; d: number }>();
  for (const t of targets) {
    if (skip?.(t)) continue;
    const d = blastDistance(t, point);
    if (d >= power.radius) continue;
    // Parts of one thing share a ref (NPCs) or a hit handler (another player's car).
    const key = t.ref ? `${t.ref.on}:${t.ref.id}` : t.hit;
    const best = nearest.get(key);
    if (!best || d < best.d) nearest.set(key, { t, d });
  }
  for (const { t, d } of nearest.values()) {
    const f = falloff(d, power.radius);
    const dx = t.x - point.x,
      dz = t.z - point.z;
    const l = Math.hypot(dx, dz) || 1;
    t.hit(power.damage * f, { x: (dx / l) * power.shove * f, z: (dz / l) * power.shove * f }, point, false, weapon);
  }
  return nearest.size;
}
