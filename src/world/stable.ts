// The stable at the foot of Horse Hill (specs/44-horses.md#the-stable): its barns, measured
// from the USGS LiDAR scan (OpenStreetMap has none of them), the yard's troughs, hay, rail and
// fence, and the hill's grazing ground for the herd.
import { BUILDING_BIT, Kind, ROAD_BIT, type MillValley, type Point } from './map';

export interface Spot {
  x: number;
  z: number;
  /** Forward is (−sin yaw, −cos yaw). */
  yaw: number;
}

export type StableKind = 'runInBarn' | 'stallBarn' | 'trough' | 'hayBales' | 'hitchRail' | 'railFence';

export interface StablePiece extends Spot {
  kind: StableKind;
}

export interface Paddock {
  name: string;
  /** The middle of the patch of hill this group keeps to, and how far from it they graze. */
  x: number;
  z: number;
  range: number;
}

export interface Stable {
  yard: { x: number; z: number };
  /** The barns, then the yard's pieces. A barn's front (its model's −z) is `yaw`'s way. */
  pieces: StablePiece[];
  /** Where fast travel sets you down, and where the off-road vehicle waits. */
  arrival: Spot;
  parking: Spot;
  /** Where tamed horses wait, inside the run-in barns, looking out. */
  stalls: Spot[];
  /** The groups' parts of the hill. */
  paddocks: Paddock[];
}

export const stableRules = {
  /** 37.90857, −122.51496: the middle of the yard, between the barns. */
  at: { x: 2903, z: -231.5 },
  yard: { x: 2896, z: -228 },
  /** No trees within this of the yard's middle: the scan took the barns for some. */
  clear: 30,
  /** Full sizes, m: width along the ridge, depth front to back, and the eaves. */
  runIn: { width: 9.5, depth: 5.5, eave: 2.4 },
  stall: { width: 11.2, depth: 7, eave: 2.7 },
  /** The jet pack rack on the summit (specs/43-flight-challenges.md#racks-around-town), and how far grazing keeps from it. */
  rack: { x: 2750, z: -842, keep: 150 },
  /** Grazing keeps this far from US 101, m. */
  freeway: 40,
  /** Steepest grass a horse grazes, degrees. */
  slope: 32,
};

/** Horse Hill Open Space Preserve's outline (OpenStreetMap), in world meters. */
const preserve: [number, number][] = [
  [2141, -508], [2122, -447], [2170, -421], [2189, -409], [2241, -409], [2301, -373], [2311, -333], [2306, -229],
  [2368, -172], [2368, -220], [2493, -216], [2490, -93], [2511, -100], [2627, -137], [2666, -151], [2682, -151],
  [2750, -225], [2924, -165], [2954, -251], [2874, -507], [2863, -555], [2676, -1049], [2635, -1035], [2661, -988],
  [2700, -866], [2695, -845], [2675, -824], [2680, -799], [2708, -767], [2739, -750], [2758, -727], [2793, -589],
  [2644, -512],
];

const inPreserve = (x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = preserve.length - 1; i < preserve.length; j = i++) {
    const [ax, az] = preserve[i],
      [bx, bz] = preserve[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
};

/** The yaw that points a model's front (−z) along (dx, dz). */
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** A run-in barn whose ridge runs `axis` degrees round from east toward south, open on its south side. */
const runIn = (x: number, z: number, axis: number): StablePiece => ({ kind: 'runInBarn', x, z, yaw: facing(-Math.sin(radians(axis)), Math.cos(radians(axis))) });

const barns: StablePiece[] = [
  runIn(2902.3, -244.8, 25),
  runIn(2890.8, -240.6, 18),
  runIn(2882.9, -235.4, 22),
  runIn(2878.9, -227.6, 19),
  // The long barn, its stall doors toward the yard.
  { kind: 'stallBarn', x: 2909.9, z: -218.2, yaw: facing(-Math.sin(radians(63)), Math.cos(radians(63))) },
];

/** Post-and-rail along the yard's east side, in 3 m lengths. */
const fence = (): StablePiece[] => {
  const a = { x: 2908.5, z: -247 },
    b = { x: 2917.5, z: -231.4 };
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  return Array.from({ length: Math.round(length / 3) }, (_, k): StablePiece => ({
    kind: 'railFence',
    x: a.x + u.x * (3 * k + 1.5),
    z: a.z + u.z * (3 * k + 1.5),
    // The model runs along its x axis.
    yaw: Math.atan2(-u.z, u.x),
  }));
};

const yardPieces: StablePiece[] = [
  { kind: 'trough', x: 2896, z: -235.5, yaw: 0.35 },
  { kind: 'trough', x: 2884, z: -222, yaw: 1.2 },
  { kind: 'hayBales', x: 2912.5, z: -236, yaw: -1.05 },
  { kind: 'hayBales', x: 2886, z: -216, yaw: 0.5 },
  { kind: 'hitchRail', x: 2894.5, z: -220.5, yaw: 0.15 },
];

/** The stable on a map that has Horse Hill, or null. */
export function horseHillStable(world: MillValley): Stable | null {
  const { at, yard } = stableRules;
  const t = world.terrain;
  if (at.x < t.minX || at.x > t.maxX || at.z < t.minZ || at.z > t.maxZ || t.heightAt(at.x, at.z) < 1) return null;
  return {
    yard,
    pieces: [...barns, ...yardPieces, ...fence()],
    // In the yard, facing the barns.
    arrival: { x: 2899, z: -218.5, yaw: facing(-8.2, -22) },
    parking: { x: 2906, z: -204, yaw: 0 },
    stalls: barns.slice(0, 3).map((b) => ({ x: b.x, z: b.z, yaw: b.yaw })),
    paddocks: [
      { name: 'The stable yard', x: 2876, z: -207, range: 28 },
      { name: 'The lower slope', x: 2812, z: -315, range: 55 },
      { name: 'The north slope', x: 2765, z: -478, range: 70 },
      { name: 'The west slope', x: 2500, z: -462, range: 60 },
    ],
  };
}

/** Whether (x, z) is in the stable yard, where no trees grow. */
export function inStableYard(stable: Stable, x: number, z: number) {
  return Math.hypot(x - stable.yard.x, z - stable.yard.z) < stableRules.clear;
}

/** Whether a horse may wander to (x, z): on the preserve's dry grass, off roads, clear of the freeway, the summit rack and the barns. */
export function grazingGround(world: MillValley, stable: Stable): (x: number, z: number) => boolean {
  const freeway: [Point, Point][] = [];
  for (const e of world.edges)
    if (e.kind === Kind.Motorway || e.kind === Kind.Link)
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1];
        if (Math.hypot(a.x - stable.yard.x, a.z - stable.yard.z) < 1500) freeway.push([a, e.points[i]]);
      }
  const nearFreeway = (x: number, z: number) =>
    freeway.some(([a, b]) => {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < stableRules.freeway;
    });
  const flat = Math.cos(radians(stableRules.slope));
  const t = world.terrain;
  return (x, z) => {
    if (!inPreserve(x, z)) return false;
    const { rack } = stableRules;
    if (Math.hypot(x - rack.x, z - rack.z) < rack.keep) return false;
    if (t.heightAt(x, z) < 1 || t.normalAt(x, z).y < flat) return false;
    if (t.coverAt(x, z) & (ROAD_BIT | BUILDING_BIT)) return false;
    if (world.roadAt(x, z) || world.roadAt(x + 3, z) || world.roadAt(x - 3, z) || world.roadAt(x, z + 3) || world.roadAt(x, z - 3)) return false;
    if (stable.pieces.some((p) => (p.kind === 'runInBarn' || p.kind === 'stallBarn') && Math.hypot(x - p.x, z - p.z) < 6.5)) return false;
    return !nearFreeway(x, z);
  };
}
