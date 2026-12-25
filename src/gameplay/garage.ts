// Garages at Mill Valley's real repair shops, tire shops and car dealers: pads in the street's
// parking lane where you stop to repair your car and fit weapons, a ram plate, armor and
// paint. Plus the car weapons themselves: twin machine guns and a rocket pod.
import { Kind, closestOnSegment, type MillValley } from '../world/map';
import type { VehicleSpec } from './vehicles';

export interface Garage {
  name: string;
  /** The pad, in the parking lane. */
  x: number;
  z: number;
  /** Along the street. */
  yaw: number;
  /** The wrench sign on the curb. */
  sign: { x: number; z: number };
  shop: { x: number; z: number };
}

const garageKinds = new Set(['car_repair', 'tyres', 'car']);

/** A garage pad on the street nearest each repair shop, tire shop and car dealer. */
export function garageSpots(world: MillValley): Garage[] {
  const out: Garage[] = [];
  for (const poi of world.pois) {
    if (!garageKinds.has(poi.kind)) continue;
    let best: { x: number; z: number; d: number; width: number; dx: number; dz: number } | null = null;
    for (const e of world.edges) {
      if (e.kind < Kind.Primary || e.kind > Kind.Service || e.deck) continue;
      if (!e.points.some((p) => Math.abs(p.x - poi.x) < 150 && Math.abs(p.z - poi.z) < 150)) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const c = closestOnSegment(poi.x, poi.z, a, b);
        if (!best || c.distance < best.d) best = { x: c.x, z: c.z, d: c.distance, width: e.width, dx: b.x - a.x, dz: b.z - a.z };
      }
    }
    if (!best) continue;
    const len = Math.hypot(best.dx, best.dz) || 1;
    const ax = best.dx / len,
      az = best.dz / len;
    // Toward the shop, across the street.
    let px = -az,
      pz = ax;
    if ((poi.x - best.x) * px + (poi.z - best.z) * pz < 0) (px = -px), (pz = -pz);
    const lane = Math.max(0, best.width / 2 - 1.3);
    let x = best.x + px * lane,
      z = best.z + pz * lane;
    // Keep the pad on the road surface.
    if (!world.roadAt(x, z)) (x = best.x), (z = best.z);
    out.push({
      name: poi.name,
      x,
      z,
      yaw: Math.atan2(-ax, -az),
      sign: { x: best.x + px * (best.width / 2 + 1.2), z: best.z + pz * (best.width / 2 + 1.2) },
      shop: { x: poi.x, z: poi.z },
    });
  }
  return out;
}

export const garageRules = {
  /** Stop within this distance of the pad… */
  reach: 5,
  /** …slower than this… */
  still: 1.5,
  /** …for this long. */
  wait: 1,
  /** Drive this far away before it opens again. */
  leave: 15,
};

export type MountId = 'guns' | 'rockets';

export interface MountStats {
  name: string;
  damage: number;
  /** Seconds between shots. */
  rate: number;
  ammo: number;
  range: number;
  /** Full cone angle in radians. */
  spread: number;
  /** Rockets: blast radius and flight speed. */
  radius?: number;
  speed?: number;
}

const degree = Math.PI / 180;
export const mountStats: Record<MountId, MountStats> = {
  guns: { name: 'Twin machine guns', damage: 14, rate: 1 / 11, ammo: 300, range: 150, spread: 1.2 * degree },
  rockets: { name: 'Rocket pod', damage: 90, rate: 0.6, ammo: 12, range: 300, spread: 0, radius: 5, speed: 70 },
};

/** Shots turn toward a target within this angle of the car's heading. */
export const autoAim = 8 * degree;

/** What a car has fitted. */
/**
 * Whether a vehicle carries a weapon you can fight with from it: one fitted at a garage, or its
 * own (a tank's or Humvee's turret, a fighter's missiles, a helicopter's rockets, a gunship's gun).
 */
export function armed(spec: VehicleSpec, loadout?: { weapon: MountId | null } | null) {
  if (loadout?.weapon) return true;
  if (spec.kind === 'car') return Boolean(spec.turret);
  if (spec.kind === 'plane') return Boolean(spec.fighter || spec.rocketPods || spec.gun || spec.cannon);
  return false;
}

export interface Loadout {
  weapon: MountId | null;
  ram: boolean;
  armor: boolean;
  ammo: number;
  /** A job's sign on the roof (specs/21-garage.md#signs); left out for none. */
  badge?: Badge;
}

/** A taxi's sign, a checker cab's sign and stripe, or a pizza sign: a delivery box on a scooter. */
export const badges = ['taxi', 'checker', 'pizza'] as const;
export type Badge = (typeof badges)[number];
/** A checker cab's yellow: one of the garage's paints. */
export const cabYellow = 0xf2c230;

const signed: ReadonlySet<string> = new Set(['maluch', 'compact', 'coupe', 'hatchback', 'minivan', 'sedan', 'wagon', 'suv', 'sport', 'rs6', 'grpb', 'wrc', 'pickup', 'offroad', 'rstron']);

/** Whether `badge` fits a vehicle: signs on cars, trucks and SUVs with a plain roof, the delivery box on a scooter. */
export function takesBadge(spec: VehicleSpec, badge: Badge) {
  if (spec.kind !== 'car') return false;
  return spec.bike ? badge === 'pizza' && spec.style === 'scooter' : !spec.formula && signed.has(spec.style);
}

export const emptyLoadout = (): Loadout => ({ weapon: null, ram: false, armor: false, ammo: 0 });

/** Paint colors on offer. */
export const paints = [0xc8312c, 0x2c5fb8, 0xf2c230, 0x2f8f4e, 0x1d1f22, 0xf3f1ea, 0xe0782a, 0x7a3fa0];

/** How much of a crash the car takes: armor halves it, a ram plate takes most of a front hit. */
export function crashShare(loadout: Loadout | undefined, front: boolean) {
  let share = 1;
  if (loadout?.armor) share *= 0.5;
  if (loadout?.ram && front) share *= 0.25;
  return share;
}

/** A trigger for a car weapon: fires at its rate, carrying leftover time between frames. */
export class MountTrigger {
  private cooldown = 0;
  /** Alternates the machine guns' barrels. */
  barrel = 1;

  /** How many shots fire this step (ammo permitting), and whether the trigger clicked empty. */
  update(dt: number, held: boolean, loadout: Loadout): { shots: number; empty: boolean } {
    const id = loadout.weapon;
    this.cooldown = Math.max(-dt, this.cooldown - dt);
    if (!id || !held) {
      this.cooldown = Math.max(0, this.cooldown);
      return { shots: 0, empty: false };
    }
    const rate = mountStats[id].rate;
    let shots = 0;
    let empty = false;
    while (this.cooldown <= 1e-9) {
      if (loadout.ammo <= 0) {
        empty = true;
        this.cooldown = Math.max(this.cooldown, 0) + 0.4;
        break;
      }
      loadout.ammo--;
      shots++;
      this.cooldown += rate;
    }
    return { shots, empty };
  }
}

/** Where the weapon mount sits on a car (model frame: front is −z, y up from the ground). */
export function mountAt(spec: { height: number; eye: readonly [number, number, number] }) {
  return { y: spec.height + 0.02, z: spec.eye[2] - 0.1 };
}

/** A weapon's muzzle in the model frame; `side` picks a machine-gun barrel (−1 or 1). */
export function muzzleAt(spec: { height: number; eye: readonly [number, number, number] }, weapon: MountId, side: number) {
  const m = mountAt(spec);
  return weapon === 'guns' ? { x: side * 0.28, y: m.y + 0.16, z: m.z - 0.6 } : { x: 0, y: m.y + 0.22, z: m.z - 0.4 };
}
