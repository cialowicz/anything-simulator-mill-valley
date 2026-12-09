// Mesozoic Mountain, the dinosaur park on Angel Island (specs/45-mesozoic-mountain.md): which
// land it is, and where its gate, garrisons, paddocks and electric fences stand. The models
// are in ./models/mesozoic.ts; the vehicles are parked by gameplay/fleet.ts.
import { closestOnSegment, type MillValley, type Point } from './map';
import { boxCollider, placeColliders, type Obstacle } from '../physics/world';

/** The island: everything within `radius` of its middle, m. */
export const island = { x: 10200, z: 4920, radius: 1750 };

export function onIsland(x: number, z: number) {
  return Math.hypot(x - island.x, z - island.z) < island.radius;
}

export const mesozoicRules = {
  /** The longest run of fence between two posts, m. */
  run: 6,
  fenceHeight: 4,
  /** No scanned or grown trees this close to a fence, or to the gate, m. */
  clear: 3.5,
  gateClear: 9,
  hutClear: 7,
  /** The gate stands on the road up from the cove, at the point nearest this. */
  gate: { x: 9961, z: 4401 },
  /** Where the landing's vehicles wait and you arrive, near the Ayala Cove dock. */
  landing: { x: 9966, z: 4322 },
};

/** Where the island story's fixed things stand (specs/45-mesozoic-mountain.md#the-story-blackout). */
export const storySpots = {
  /** The ranger post at the landing, the generator at Fort McDowell and the summit's radio mast. */
  ranger: { x: 9983, z: 4310 },
  generator: { x: 11185, z: 4996 },
  radio: { x: 10302, z: 4998 },
  /** The Apache's level spot above Point Blunt. */
  apache: { x: 11116, z: 5604 },
  /**
   * The fallen tree across Perimeter Road on the way from Fort McDowell back to the landing
   * (specs/45-mesozoic-mountain.md#the-storm): its root plate down the slope on the seaward
   * side, its crown short of the bank, leaving a gap a car squeezes through.
   */
  tree: { x: 10554.6, z: 4063.9, yaw: 2.3189 },
  /**
   * The fork on the crossing (specs/45-mesozoic-mountain.md#the-fork): where Perimeter Road, on its
   * way north to Fort McDowell, splits from the service road that climbs to the fort the other way,
   * the two barely 50° apart so both lie ahead as you drive up; and where the T. rex stands in
   * Perimeter Road's branch, 30 m down it, the way the directions first point.
   */
  fork: { x: 10993.7, z: 4740.5, rex: { x: 11011.3, z: 4764.6 } },
  /**
   * Where the road down to the landing passes Parasaur Hollow, about 180 m before the gate: on the
   * escape, the T. rex leaves your car for a parasaurolophus here (specs/45-mesozoic-mountain.md#the-chase).
   */
  kill: { x: 9975, z: 4587 },
  /** The raptors' kill beside the walk from the generator to the fuel can (specs/45-mesozoic-mountain.md#at-the-generator). */
  deer: [
    { kind: 'doe', x: 11221.3, z: 4966.1, yaw: 0.7 },
    { kind: 'buck', x: 11186.1, z: 4986.1, yaw: 2.4 },
  ] as const,
};

/** The road the T. rex stands in at the fork: the ways out of the junction that pass its spot. */
export function forkBranch(world: MillValley): MillValley['edges'] {
  const { fork } = storySpots;
  return world.edges.filter((e) => {
    const ends = [e.points[0], e.points[e.points.length - 1]];
    if (!ends.some((p) => Math.hypot(p.x - fork.x, p.z - fork.z) < 3)) return false;
    return e.points.slice(1).some((b, i) => closestOnSegment(fork.rex.x, fork.rex.z, e.points[i], b).distance < 4);
  });
}

/** Which way the ranger post's map faces, and how far in front of it to stand, m. */
export const storyPost = { yaw: 1.2, front: 2.2 };

export interface Spot {
  x: number;
  z: number;
  /** Forward is (−sin yaw, −cos yaw). */
  yaw: number;
}

export interface Paddock {
  name: string;
  x: number;
  z: number;
  /** About how far the fence stands from the middle, m. */
  radius: number;
}

export interface FenceRun {
  a: Point;
  b: Point;
}

export interface MesozoicPark {
  /** The middle of the road under the gate, `yaw` the way the road runs. */
  gate: Spot;
  helipads: (Spot & { garrison: string })[];
  /** One by each helipad, in the same order. */
  watchtowers: Spot[];
  /** Ranger huts to hide in: by the landing, Fort McDowell, each paddock and Camp Reynolds, doors toward the road. */
  huts: Spot[];
  paddocks: Paddock[];
  /** Each paddock's fence, in the same order. */
  fences: FenceRun[][];
  /** The signs beside the road naming the exhibits (specs/45-mesozoic-mountain.md#the-tour). */
  exhibits?: Exhibit[];
}

export interface Exhibit {
  name: string;
  /** Its paddock, or null for one that never shows anything. */
  paddock: number | null;
  /** Where the road passes it. */
  road: Point;
  /** The sign: its face toward the road. */
  x: number;
  z: number;
  yaw: number;
}

/** Each in open ground between the roads and trails, which run past the fences, never through. */
const paddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10980, z: 5500, radius: 115 },
  { name: 'Triceratops Flats', x: 9716, z: 5300, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10868, z: 4948, radius: 85 },
  { name: 'Rex Paddock', x: 10148, z: 5196, radius: 80 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
  // Right by the road out of the landing, so the tour has something to see early on.
  { name: 'Parasaur Hollow', x: 9948, z: 4612, radius: 24 },
];

/** Where each exhibit sign stands by the road, in the order the tour passes the empty ones. */
const exhibitRoads: { name: string; paddock: number | null; x: number; z: number }[] = [
  { name: 'Parasaur Hollow', paddock: 5, x: 9971, z: 4584 },
  { name: 'Ankylosaur Glen', paddock: null, x: 9912, z: 4692 },
  { name: 'Iguanodon Grove', paddock: null, x: 9580, z: 4450 },
  { name: 'Triceratops Flats', paddock: 1, x: 9625, z: 5363 },
  { name: 'Brachiosaur Valley', paddock: 0, x: 10850, z: 5475 },
  { name: 'Stegosaur Ridge', paddock: 2, x: 10773, z: 4985 },
  { name: 'Rex Paddock', paddock: 3, x: 10059, z: 5236 },
  { name: 'Raptor Pen', paddock: 4, x: 10054, z: 5609 },
];

/** Signs stand this far off the road's edge, with no trees within `clear` of them or `view` of the way to the Hollow, m. */
export const exhibitRules = { off: 1.8, clear: 5, view: 7 };

/** Each sign snapped to its road and stood off it, on the side of what it names. */
function exhibitsOn(world: MillValley): Exhibit[] {
  return exhibitRoads.flatMap(({ name, paddock, x, z }) => {
    let best: { distance: number; x: number; z: number; dx: number; dz: number; width: number } | null = null;
    for (const e of world.edges)
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const c = closestOnSegment(x, z, a, b);
        if (c.distance > 25 || (best && c.distance >= best.distance)) continue;
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        best = { distance: c.distance, x: c.x, z: c.z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, width: e.width };
      }
    if (!best) return [];
    const out = best.width / 2 + exhibitRules.off;
    const side = (k: number) => ({ x: best.x - best.dz * k * out, z: best.z + best.dx * k * out });
    const pen = paddock === null ? null : paddocks[paddock];
    // Toward its pen, or, for an empty one, on the flatter side.
    const score = (p: Point) => (pen ? Math.hypot(p.x - pen.x, p.z - pen.z) : Math.abs(world.terrain.heightAt(p.x, p.z) - world.terrain.heightAt(best.x, best.z)));
    const at = score(side(1)) < score(side(-1)) ? side(1) : side(-1);
    return [{ name, paddock, road: { x: best.x, z: best.z }, ...at, yaw: Math.atan2(at.x - best.x, at.z - best.z) }];
  });
}

const helipads = [
  // The East Garrison's parade ground, and Camp Reynolds' by the water.
  { garrison: 'Fort McDowell', x: 11204, z: 4971, yaw: 0 },
  { garrison: 'Camp Reynolds', x: 9240, z: 5245, yaw: -0.7 },
];

/** Where the ranger huts stand (specs/45-mesozoic-mountain.md#shelters), clear of everything. */
const huts = [
  { x: 9964, z: 4277 },
  { x: 11226, z: 4955 },
  { x: 10827, z: 5477 },
  { x: 9617, z: 5377 },
  { x: 10772, z: 4840 },
  { x: 10052, z: 5236 },
  { x: 10094, z: 5490 },
  // Camp Reynolds, where the story rides out the storm.
  { x: 9272, z: 5232 },
];

const watchtowers = [
  { x: 11226, z: 4981, yaw: 0 },
  { x: 9259, z: 5256, yaw: -0.7 },
];

/**
 * The fence round a paddock: straight runs, no longer than `mesozoicRules.run`, that join into
 * a ring. The ring is a circle gently pushed in and out, each paddock its own way.
 */
export function fenceSegments(p: Paddock): FenceRun[] {
  const turn = (p.x + p.z) % (Math.PI * 2);
  const at = (k: number, n: number): Point => {
    const a = (k / n) * Math.PI * 2;
    const r = p.radius * (1 + 0.05 * Math.sin(3 * a + turn) + 0.03 * Math.sin(5 * a + 2 * turn));
    return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
  };
  // Room for the wobble, which stretches some runs.
  const n = Math.ceil((2 * Math.PI * p.radius * 1.25) / mesozoicRules.run);
  const posts = Array.from({ length: n }, (_, k) => at(k, n));
  return posts.map((a, k) => ({ a, b: posts[(k + 1) % n] }));
}

/** Whether (x, z) is too near a fence or the gate for a tree. */
export function inParkClearing(park: MesozoicPark, x: number, z: number) {
  if (Math.hypot(x - park.gate.x, z - park.gate.z) < mesozoicRules.gateClear) return true;
  if (park.huts.some((h) => Math.hypot(x - h.x, z - h.z) < mesozoicRules.hutClear)) return true;
  for (const e of park.exhibits ?? []) {
    if (Math.hypot(x - e.x, z - e.z) < exhibitRules.clear) return true;
    // Nothing between the road and Parasaur Hollow.
    if (e.name === 'Parasaur Hollow' && e.paddock !== null && closestOnSegment(x, z, e.road, park.paddocks[e.paddock]).distance < exhibitRules.view) return true;
  }
  return park.paddocks.some(
    (p, i) =>
      // The fence wanders no more than 8% in or out.
      Math.abs(Math.hypot(x - p.x, z - p.z) - p.radius) <= p.radius * 0.08 + mesozoicRules.clear &&
      park.fences[i].some((s) => closestOnSegment(x, z, s.a, s.b).distance < mesozoicRules.clear),
  );
}

/** The park on a map that reaches Angel Island, or null. */
export function mesozoicMountain(world: MillValley): MesozoicPark | null {
  const t = world.terrain;
  if (island.x < t.minX || island.x > t.maxX || island.z < t.minZ || island.z > t.maxZ || t.heightAt(island.x, island.z) < 1) return null;
  // The gate goes across whichever road runs nearest its spot.
  const want = mesozoicRules.gate;
  let gate: Spot | null = null,
    nearest = 30;
  for (const e of world.edges)
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const c = closestOnSegment(want.x, want.z, a, b);
      if (c.distance >= nearest) continue;
      nearest = c.distance;
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const k = Math.max(0, Math.min(1, ((want.x - a.x) * (b.x - a.x) + (want.z - a.z) * (b.z - a.z)) / (length * length)));
      gate = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
    }
  if (!gate) return null;
  // Each hut's door faces the nearest road or trail.
  const facing = huts.map((h) => {
    let best = { distance: Infinity, x: h.x, z: h.z - 1 };
    for (const e of world.edges)
      for (let i = 1; i < e.points.length; i++) {
        const c = closestOnSegment(h.x, h.z, e.points[i - 1], e.points[i]);
        if (c.distance < best.distance) best = c;
      }
    return { ...h, yaw: Math.atan2(h.x - best.x, h.z - best.z) };
  });
  return { gate, helipads, watchtowers, huts: facing, paddocks, fences: paddocks.map(fenceSegments), exhibits: exhibitsOn(world) };
}

/**
 * The fences' solid parts: an upright slab along each run, from below the lower post's foot to
 * the top of the higher one's.
 */
export function fenceObstacles(runs: FenceRun[], groundAt: (x: number, z: number) => number): Obstacle[] {
  return runs.flatMap(({ a, b }) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const low = Math.min(groundAt(a.x, a.z), groundAt(b.x, b.z)),
      high = Math.max(groundAt(a.x, a.z), groundAt(b.x, b.z));
    // A box's width runs along its x axis.
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    return placeColliders([boxCollider(0, 0, length + 0.2, 0.3, high - low + mesozoicRules.fenceHeight)], (a.x + b.x) / 2, (a.z + b.z) / 2, yaw, low);
  });
}
