type Eye = [x: number, y: number, z: number];

function vehicle(name: string, width: number, length: number, eye: Eye, wingspan = 0) {
  return { name, width, length, eye, wingspan };
}

// Local meters from the center of the wheel footprint. The nose faces -Z.
export const models = {
  maluch: vehicle('Fiat 126p · Maluch', 1.592, 3.08, [-0.29, 1.17, -0.14]),
  compact: vehicle('Compact', 1.81, 3.66, [-0.33, 1.18, -0.38]),
  coupe: vehicle('Coupe', 2.12, 4.77, [-0.38, 1.15, -0.11]),
  hatchback: vehicle('Hatchback', 1.96, 4.45, [-0.35, 1.22, -0.36]),
  minivan: vehicle('Minivan', 2.1, 5.19, [-0.38, 1.59, -0.83]),
  offroad: vehicle('Off-roader', 2.21, 4.43, [-0.4, 1.41, -0.22]),
  pickup: vehicle('Trail pickup', 2.33, 5.83, [-0.42, 1.53, -0.84]),
  sedan: vehicle('Sedan', 2.18, 4.91, [-0.39, 1.21, -0.31]),
  sport: vehicle('Sports car', 1.99, 4.4, [-0.36, 0.94, -0.32]),
  suv: vehicle('SUV', 2.33, 5.19, [-0.42, 1.56, -0.36]),
  wagon: vehicle('Wagon', 2.19, 4.93, [-0.39, 1.24, -0.32]),
  plane: vehicle('Cessna 172', 1.35, 8.23, [-0.24, 1.71, -1.79], 11),
  jet: vehicle('Cessna A-37B', 1.63, 9.27, [-0.24, 1.6, -2.46], 10.9),
};

export type ModelId = keyof typeof models;
export interface ParkingSpot {
  id: string;
  model: ModelId;
  x: number;
  z: number;
  yaw: number;
}

function park(model: ModelId, x: number, z: number, yaw = 0): ParkingSpot {
  return { id: model, model, x, z, yaw };
}

const east = -Math.PI / 2;
export const fleet: ParkingSpot[] = [
  park('maluch', 2.5, 0),
  park('pickup', 0, -42),
  park('plane', 15, -163),
  park('jet', 31, -189, Math.PI / 2),
  park('compact', 12, 29, east),
  park('coupe', 25, 29, east),
  park('hatchback', 40, 29, east),
  park('minivan', 55, 29, east),
  park('offroad', -17, 29, east),
  park('sedan', -33, 29, east),
  park('sport', 17, -35, -east),
  park('suv', 34, -35, -east),
  park('wagon', -20, -35, -east),
];
