import { flatWorld, type FlatWorldOptions } from '../../src/physics/world';
import type { Layout, ParkingSpot } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';

export const dt = 1 / 60;

/** A small test town on a flat plane: start sidewalk, the fleet, a straight race and a runway. */
export function testLayout(vehicles?: ParkingSpot[]): Layout {
  return {
    start: { x: 5, z: 0, yaw: 0 },
    vehicles: vehicles ?? [
      { id: 'maluch', model: 'maluch', x: 2.5, z: 0, yaw: 0 },
      { id: 'pickup', model: 'pickup', x: 0, z: -40, yaw: 0 },
      { id: 'plane', model: 'plane', x: 30, z: -200, yaw: 0 },
      { id: 'jet', model: 'jet', x: 80, z: -200, yaw: Math.PI / 2 },
      ...(['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'sedan', 'sport', 'suv', 'wagon'] as const).map(
        (model, i) => ({ id: model, model, x: 150, z: i * 20, yaw: 0 }),
      ),
    ],
    gates: [-60, -90, -120, -150, -180].map((z, i) => ({ x: 0, z, dx: 0, dz: -1, halfWidth: 8, label: String(i) })),
    raceVehicle: 'pickup',
    yours: 'maluch',
    onRunway: (x, z) => Math.abs(x - 30) < 15 && z < -150 && z > -1500,
    bounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 },
    places: [{ name: 'Far away', place: { x: 400, z: 400, yaw: 0 } }],
  };
}

export function testGame(options: FlatWorldOptions = {}, vehicles?: ParkingSpot[]) {
  return new Simulation(flatWorld(options), testLayout(vehicles));
}

export function hold(game: Simulation, keys: string[], seconds: number) {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) game.step(dt, set);
}
