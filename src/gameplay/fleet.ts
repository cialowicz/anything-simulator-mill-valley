// Where everything starts: the player, the parked vehicles, the race gates and the airfield.
import type { MillValley, Place } from '../world/map';
import type { ModelId } from './vehicles';

export interface ParkingSpot {
  id: string;
  model: ModelId;
  x: number;
  z: number;
  yaw: number;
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
  onRunway(x: number, z: number): boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Named fast-travel destinations for the pause menu. */
  places: { name: string; place: Place }[];
}

export const passengerCars: ModelId[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'sedan', 'sport', 'suv', 'wagon'];

/** Gate distances along the race course, as fractions of its length. */
export const gateFractions = [0.012, 0.25, 0.5, 0.75, 0.99];
export const gateLabels = ['START', '01', '02', '03', 'FINISH'];
/** The muddy stretch between checkpoints 1 and 2, as fractions of the course. */
export const mudFractions: [number, number] = [0.33, 0.42];

export function millValleyLayout(world: MillValley): Layout {
  const p = world.places;
  const L = world.raceLength;
  world.mud = [[mudFractions[0] * L, mudFractions[1] * L]];
  const t = world.terrain;
  return {
    start: p.start,
    vehicles: [
      { id: 'maluch', model: 'maluch', ...p.maluch },
      { id: 'pickup', model: 'pickup', ...p.trailhead },
      { id: 'plane', model: 'plane', ...p.aircraft[0] },
      { id: 'jet', model: 'jet', ...p.aircraft[1] },
      ...passengerCars.map((model, i) => ({ id: model, model, ...p.parking[i % p.parking.length] })),
    ],
    gates: gateFractions.map((f, i) => {
      const g = world.raceAt(f * L);
      return { x: g.x, z: g.z, dx: g.dx, dz: g.dz, halfWidth: 8, label: gateLabels[i] };
    }),
    raceVehicle: 'pickup',
    onRunway: (x, z) => world.onRunway(x, z),
    bounds: { minX: t.minX + 20, maxX: t.maxX - 20, minZ: t.minZ + 20, maxZ: t.maxZ - 20 },
    places: [
      { name: 'Downtown Mill Valley', place: p.start },
      // Land beside the race pickup's door and the A-37's cockpit step.
      { name: 'Old Railroad Grade', place: offset(p.trailhead, 3.2) },
      { name: 'Richardson Bay Airfield', place: offset(p.aircraft[1], -2.6) },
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
