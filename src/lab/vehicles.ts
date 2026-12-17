// The vehicles the lab measures: every wheeled one, including the Formula 88. The tank steers its
// tracks, not its wheels, so it's left out (specs/67-dynamics-lab.md#maneuvers).
import { modelIds, specs, type CarSpec, type ModelId } from '../gameplay/vehicles';

export function labVehicles(): [ModelId, CarSpec][] {
  const cars: [ModelId, CarSpec][] = [];
  for (const id of modelIds) {
    const spec = specs[id];
    if (spec.kind === 'car' && !spec.tracks) cars.push([id, spec]);
  }
  return cars;
}
