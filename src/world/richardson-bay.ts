// Richardson Bay Airfield (specs/80-richardson-bay-apron.md). Coordinates are meters
// along runway 31 from midfield, then out from the centerline toward Airfield Road.
import type { Airfield } from './map';
import { baseFrame } from './military-base';

export function richardsonBay(field: Airfield) {
  const { world, facing, u } = baseFrame(field);
  const spot = (t: number, s: number) => ({ ...world(t, s), yaw: facing });
  const front = 117, rear = 140;
  // Preserve the original apron corners as survey references for the hangar, tower
  // and gate. Lap the new concrete just under the raised asphalt at each join.
  const [, , c, d] = field.apron;
  const apron = [world(-90, 80.8), world(90, 80.8), c, d];
  const bay = [world(18, 163), world(65, 163), world(56, 171.5), world(26, 171.5)];
  return {
    apron, bay,
    tanker: spot(-62, 125),
    fighters: [spot(-32, front), spot(-13, front)],
    jet: spot(13, front),
    secondJet: spot(34, front),
    cessna: spot(54, front),
    humvees: [spot(-25, 145), spot(-19, 145)],
    suv: spot(-13, 145),
    rack: spot(-9, 138),
    apaches: [spot(15, rear), spot(34, rear)],
    heli: spot(53, rear),
    gyro: spot(71, rear),
    // The trailer extends about 18 m back from the tractor.
    transporter: { ...world(45, 168), yaw: Math.atan2(-u.x, -u.z) },
  };
}
