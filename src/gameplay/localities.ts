// What the location panel calls the land off the named roads (specs/03-mill-valley-map.md#naming-places):
// the towns, neighborhoods and open country of the map, each held by one or more real spots, and
// the name of whichever is nearest wins. Land too far from any of them is just Marin. Towns the
// made-up north coast drowned (San Rafael, San Anselmo, Fairfax, Ross's downtown, San Quentin)
// aren't here: there's no land left to name.

import type { Point } from '../world/map';

const rad = Math.PI / 180;
/** Lat/lon to world meters, as the map build projects them. */
const at = (lat: number, lon: number): Point => ({
  x: (lon + 122.54801) * rad * 6378137 * Math.cos(37.90649 * rad),
  z: -(lat - 37.90649) * rad * 6378137,
});

/** Each locality's name and the real spots (lat, lon) that hold it. */
const spots: [name: string, ...where: [lat: number, lon: number][]][] = [
  ['Mill Valley', [37.9065, -122.548], [37.9005, -122.528], [37.893, -122.53], [37.912, -122.556], [37.909, -122.567], [37.908, -122.52]],
  ['Homestead Valley', [37.886, -122.555]],
  ['Tamalpais Valley', [37.879, -122.543], [37.883, -122.527]],
  ['Strawberry', [37.8935, -122.508], [37.886, -122.505]],
  ['Marin City', [37.8685, -122.509]],
  ['Sausalito', [37.8591, -122.4853], [37.8475, -122.4805], [37.87, -122.5]],
  ['Belvedere', [37.8727, -122.4644]],
  ['Tiburon', [37.8735, -122.4566], [37.889, -122.47], [37.905, -122.475]],
  ['Corte Madera', [37.9255, -122.5275], [37.92, -122.51], [37.91, -122.5]],
  ['Larkspur', [37.9346, -122.5352], [37.932, -122.552]],
  ['Greenbrae', [37.947, -122.524]],
  ['Kentfield', [37.952, -122.557], [37.955, -122.575]],
  ['Stinson Beach', [37.9005, -122.6444], [37.9055, -122.668]],
  ['Bolinas', [37.9094, -122.6862], [37.915, -122.71]],
  ['Muir Beach', [37.8609, -122.5768]],
  ['Marin Headlands', [37.83, -122.51], [37.835, -122.53], [37.845, -122.54], [37.825, -122.525]],
  ['Fort Baker', [37.835, -122.477]],
  ['Alcatraz Island', [37.8267, -122.423]],
  ['Mt. Tamalpais', [37.9235, -122.5965], [37.905, -122.605], [37.925, -122.62], [37.905, -122.585]],
  ['Mt. Tamalpais Watershed', [37.945, -122.61], [37.955, -122.59]],
  ['Bolinas Ridge', [37.93, -122.665], [37.945, -122.69]],
];

/** Every spot that holds a locality, in world meters. */
export const localitySpots: (Point & { name: string })[] = [
  ...spots.flatMap(([name, ...where]) => where.map(([lat, lon]) => ({ name, ...at(lat, lon) }))),
  // The made-up coast's north-west tip, where Duxbury Point Light stands (specs/03-mill-valley-map.md#duxbury-point-light).
  { name: 'Duxbury Point', x: -16625, z: -2440 },
];

/** The island in Phoenix Inlet, left of Bald Hill when the north coast was drowned (src/gameplay/bald-hill.ts). */
const baldHillIsland = { x: -2880, z: -6800, radius: 950 };

/** Mt. Tamalpais's East Peak: high ground within `reach` of it is the mountain, whatever town lies below. */
const mountain = { ...at(37.9235, -122.5965), reach: 4000, above: 350 };

/** How far a spot's name carries: land farther than this from every spot is just Marin. */
export const localityReach = 2500;

/** The name of the land at (x, z), the ground `height` m up there: the nearest spot's locality, or Marin. */
export function localityAt(x: number, z: number, height: number) {
  if (Math.hypot(x - baldHillIsland.x, z - baldHillIsland.z) < baldHillIsland.radius) return 'Bald Hill';
  if (height > mountain.above && Math.hypot(x - mountain.x, z - mountain.z) < mountain.reach) return 'Mt. Tamalpais';
  let best = localitySpots[0],
    bestD = Infinity;
  for (const s of localitySpots) {
    const d = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (d < bestD) (best = s), (bestD = d);
  }
  return bestD < localityReach ** 2 ? best.name : 'Marin';
}
