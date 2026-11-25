// Where everything starts: the player, the parked vehicles, the race gates and the airfield.
import type { MillValley, Place } from '../world/map';
import type { ModelId } from './vehicles';
import { policeStation } from './police';

/** Bushes and trunks, so nothing is parked in them. */
export interface Clutter {
  clutter(x: number, z: number, radius: number): boolean;
}

export interface ParkingSpot {
  id: string;
  model: ModelId;
  x: number;
  z: number;
  yaw: number;
  /** Road height, when the spot might be under a bridge. */
  y?: number;
}

export interface Gate {
  x: number;
  z: number;
  /** Unit direction of travel through the gate. */
  dx: number;
  dz: number;
  halfWidth: number;
  label: string;
}

export interface Layout {
  start: Place;
  vehicles: ParkingSpot[];
  gates: Gate[];
  /** The vehicle that runs the time trial. */
  raceVehicle: string;
  /** Your car: the one waiting at the start. */
  yours: string;
  onRunway(x: number, z: number): boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Named fast-travel destinations for the pause menu. */
  places: { name: string; place: Place }[];
}

export const passengerCars: ModelId[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'sedan', 'sport', 'suv', 'wagon'];
/** A car waiting in each town over the hill and across the bay, in town order. */
export const townCars: ModelId[] = ['wagon', 'offroad', 'coupe'];

/** Gate distances along the race course, as fractions of its length. */
export const gateFractions = [0.012, 0.25, 0.5, 0.75, 0.99];
export const gateLabels = ['START', '01', '02', '03', 'FINISH'];
/** The muddy stretch between checkpoints 1 and 2, as fractions of the course. */
export const mudFractions: [number, number] = [0.33, 0.42];

/**
 * Clear spots for bikes near a place: off the road, out of buildings and water, and at
 * least 1.8 m from every other parked vehicle.
 */
function bikeSpots(
  world: MillValley,
  near: { x: number; z: number },
  count: number,
  taken: { x: number; z: number }[],
  yaw: number,
  arrivals: { x: number; z: number }[],
  plants?: Clutter,
) {
  const out: Place[] = [];
  for (let r = 4.5; r < 40 && out.length < count; r += 1)
    for (let k = 0; k < 24 && out.length < count; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.3 || world.roadAt(x, z) || world.solid(x, z, 1.1, y + 0.2, y + 1.6)) continue;
      if (Math.abs(world.terrain.heightAt(x + 1, z) - world.terrain.heightAt(x - 1, z)) > 0.4) continue;
      if ([...taken, ...out].some((o) => Math.hypot(o.x - x, o.z - z) < 2.2)) continue;
      // Leave room where the player arrives, so the vehicle waiting there is the nearest.
      if (arrivals.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) continue;
      if (plants?.clutter(x, z, 1.2)) continue;
      out.push({ x, z, yaw });
    }
  return out;
}

/**
 * A clear spot for a car near a place: level, dry, off the road and runway, out of buildings,
 * 6–35 m from where the player arrives and at least 4.5 m from other vehicles.
 */
function carSpot(world: MillValley, near: Place, taken: { x: number; z: number }[], arrivals: { x: number; z: number }[], plants?: Clutter): Place | null {
  for (let r = 6; r < 35; r += 1)
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onRunway(x, z)) continue;
      if (world.solid(x, z, 2.6, y + 0.2, y + 1.8)) continue;
      let level = true;
      for (const dx of [-2.2, 2.2]) for (const dz of [-2.2, 2.2]) if (Math.abs(world.ground(x + dx, z + dz, 1e4).y - y) > 0.3) level = false;
      if (!level || world.roadAt(x + 2, z) || world.roadAt(x - 2, z) || world.roadAt(x, z + 2) || world.roadAt(x, z - 2)) continue;
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < 4.5)) continue;
      if (arrivals.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      if (plants?.clutter(x, z, 2.8)) continue;
      // Parked facing the place, so you see it as you arrive.
      return { x, z, yaw: Math.atan2(x - near.x, z - near.z) };
    }
  return null;
}

export function millValleyLayout(world: MillValley, plants?: Clutter): Layout {
  const p = world.places;
  const L = world.raceLength;
  world.mud = [[mudFractions[0] * L, mudFractions[1] * L]];
  const t = world.terrain;
  const vehicles: ParkingSpot[] = [
    { id: 'mine', model: 'maluch', ...p.maluch },
    { id: 'pickup', model: 'pickup', ...p.trailhead },
    { id: 'plane', model: 'plane', ...p.aircraft[0] },
    { id: 'jet', model: 'jet', ...p.aircraft[1] },
    // The Hercules, past the Cessna along the apron, wingtips well clear.
    { id: 'cargo', model: 'cargo', ...beyond(p.aircraft[0], p.aircraft[1], -37) },
    ...passengerCars.map((model, i) => ({ id: model, model, ...p.parking[i % p.parking.length] })),
  ];
  // Bikes: downtown by the start, at the trailhead, and outside the motorcycle shop.
  const shop = world.pois.find((poi) => poi.kind === 'motorcycle') ?? p.start;
  // A Cessna on each of the other airfields' aprons.
  p.airstrips.forEach((strip, i) => strip.aircraft.forEach((spot, j) => vehicles.push({ id: `strip-${i}-plane-${j}`, model: 'plane', ...spot })));
  const arrivals = [p.start, offset(p.trailhead, 3.2), offset(p.aircraft[1], -2.6), p.school, ...p.towns, ...p.airstrips.map((s) => s.arrival)];
  // One more car in each town, and at each of the other airfields.
  for (const [i, town] of p.towns.entries()) {
    const id = `town-${i}`;
    const spot = carSpot(world, town, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id, model: townCars[i % townCars.length], ...spot });
  }
  // Two police cruisers outside the Mill Valley Police Department.
  const station = policeStation(world);
  if (station)
    for (let i = 0; i < 2; i++) {
      const spot = carSpot(world, station.door, vehicles, [...arrivals, ...station.posts], plants);
      if (spot) vehicles.push({ id: `police-${i}`, model: 'police', ...spot });
    }
  for (const [i, strip] of p.airstrips.entries()) {
    const spot = carSpot(world, strip.arrival, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id: `strip-${i}-car`, model: 'hatchback', ...spot });
  }
  // A car waits at the airfield and at the school too, so every start has one.
  for (const [id, near] of [
    ['suv', arrivals[2]],
    ['compact', p.school],
  ] as [ModelId, Place][]) {
    const spot = carSpot(world, near, vehicles.filter((v) => v.id !== id), arrivals, plants);
    const v = vehicles.find((v) => v.id === id);
    if (spot && v) Object.assign(v, spot, { y: undefined });
  }
  for (const [models, near] of [
    [['bmx', 'roadBike', 'scooter'], p.start],
    [['mountainBike', 'dirtBike'], p.trailhead],
    [['sportBike', 'cruiser'], shop],
  ] as [ModelId[], { x: number; z: number; yaw?: number }][]) {
    const spots = bikeSpots(world, near, models.length, vehicles, near.yaw ?? 0, arrivals, plants);
    models.forEach((model, i) => spots[i] && vehicles.push({ id: model, model, ...spots[i] }));
  }
  // The Audi RS 6 waits downtown, off the street near where you start (or by a curb spot), clear of the bikes.
  for (const near of [p.start, ...p.parking]) {
    const spot = carSpot(world, near, vehicles, arrivals, plants);
    if (!spot) continue;
    vehicles.push({ id: 'rs6', model: 'rs6', ...spot });
    break;
  }
  return {
    start: p.start,
    vehicles,
    gates: gateFractions.map((f, i) => {
      const g = world.raceAt(f * L);
      return { x: g.x, z: g.z, dx: g.dx, dz: g.dz, halfWidth: 8, label: gateLabels[i] };
    }),
    raceVehicle: 'pickup',
    yours: 'mine',
    onRunway: (x, z) => world.onRunway(x, z),
    bounds: { minX: t.minX + 20, maxX: t.maxX - 20, minZ: t.minZ + 20, maxZ: t.maxZ - 20 },
    places: [
      { name: 'Downtown Mill Valley', place: p.start },
      // Land beside the race pickup's door and the A-37's cockpit step.
      { name: 'Old Railroad Grade', place: offset(p.trailhead, 3.2) },
      { name: 'Richardson Bay Airfield', place: offset(p.aircraft[1], -2.6) },
      { name: 'Tam Valley Elementary', place: p.school },
      ...p.towns.map((t) => ({ name: t.name, place: t })),
      ...p.airstrips.map((s) => ({ name: s.name, place: s.arrival })),
    ],
  };
}

/** A point beside a place, to the right of its heading. */
function offset(place: Place, distance: number): Place {
  return {
    x: place.x + Math.cos(place.yaw) * distance,
    z: place.z - Math.sin(place.yaw) * distance,
    yaw: place.yaw,
  };
}

/** A spot along the line from `a` to `b`, `distance` past `a` (negative: back past it), facing as `a`. */
function beyond(a: Place, b: Place, distance: number): Place {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: a.x + ((b.x - a.x) / l) * distance, z: a.z + ((b.z - a.z) / l) * distance, yaw: a.yaw };
}
