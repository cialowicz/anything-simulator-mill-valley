// Where each rescue happens, on the real map (specs/57-rescues.md#the-rescues): its scene's
// people and things, and the landing spot the launcher aims for. Worked out once from the world,
// as the marinas' docks are, so they sit on whatever the map build made.
import type { PhysicsWorld } from '../physics/world';
import type { Building, Dock, Edge, Point, ScannedTrees } from '../world/map';
import type { CanopyLine } from '../world/canopy-line';
import { marinaDock, marinas, type Marina } from './marinas';
import type { RescueId } from './rescues';
import { along, nearestAlong, roadPath, type RoadPath } from './road-path';
import type { Cable } from './zipline';

/** The map a rescue's site is worked out on: the ground, its roads and its buildings. */
export type SiteWorld = PhysicsWorld & {
  readonly edges: readonly Edge[];
  readonly buildings: readonly Building[];
  streetNear?(x: number, z: number, r: number): Point | undefined;
  /** The LiDAR trees, for open ground and the treetops above Stinson. */
  readonly trees?: ScannedTrees | null;
  /** Muir Woods, for its Canopy Line. */
  readonly muirWoods?: { readonly course: CanopyLine | null } | null;
  /** Duxbury Point's lighthouse, for the reef beside it. */
  readonly lighthouse?: { readonly x: number; readonly z: number } | null;
  /** The stable at Horse Hill, for its loose horses. */
  readonly stable?: { readonly yard: Point } | null;
  /** The docks the game has laid out and draws, once it has. */
  readonly docks?: readonly Dock[];
};

/**
 * A marina's dock: the one the game draws, nearest its anchor, once the docks are laid out; laid
 * out here only on a map without them. Laid out again later, with the first docks solid in the
 * world, it would come out somewhere else, where nothing's drawn.
 */
function marinaDockOf(world: SiteWorld, marina: Marina): Dock | null {
  const near = (d: Dock) => Math.min(Math.hypot(d.a.x - marina.anchor.x, d.a.z - marina.anchor.z), Math.hypot(d.b.x - marina.anchor.x, d.b.z - marina.anchor.z));
  const drawn = (world.docks ?? []).filter((d) => d.solid && near(d) < 400);
  if (drawn.length) return drawn.reduce((a, b) => (near(b) < near(a) ? b : a));
  if (world.docks?.length) return null;
  return marinaDock(world, marina)?.dock ?? null;
}

export interface Spot extends Point {
  y: number;
}

export interface BaySite {
  name: string;
  /** Where the scene is, for the objective; and the landing spot the launcher aims for. */
  center: Point;
  landing: Spot;
  /** The capsized sailboat (its heading), and the three sailors in the water beside it. */
  boat: Point & { yaw: number };
  sailors: Point[];
  /** The dock the sailors go to: from its shore end `a` to its tip `b`, its deck's height. */
  dock: { a: Point; b: Point; y: number; width: number };
  /** The ambulance parked by the dock, facing `yaw`, and where the paramedics stand. */
  ambulance: Point & { yaw: number };
  medics: Point;
}

export interface QuakeSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The four cars tipped onto people: each car (facing `yaw`), and who's pinned beside it. */
  cars: (Point & { yaw: number; pinned: Point & { yaw: number } })[];
  /** The school's front steps, where the freed walk to. */
  steps: Point;
}

/** Runaway Truck: a stretch of road from the truck's start down to the junction at its foot. */
export interface TruckSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The road, from its foot up. */
  path: RoadPath;
  /** Where the truck starts, m up the road from its foot. */
  start: number;
  foot: Point;
}

/** Pile-up in the Smoke: three crashed cars on a highway, brush fire beside them. */
export interface PileupSite {
  name: string;
  center: Point;
  landing: Spot;
  path: RoadPath;
  cars: (Point & { yaw: number })[];
  /** The patches burning at the start, then those it spreads to, in turn. */
  fires: Point[];
  spread: Point[];
  ambulance: Point & { yaw: number };
}

/** Rockslide on the Grade: hikers on a trail between fallen boulders, more teetering above. */
export interface RockSite {
  name: string;
  center: Point;
  landing: Spot;
  path: RoadPath;
  hikers: Point[];
  /** The boulders across the trail on either side of them. */
  blocks: Spot[];
  /** Those teetering on the slope above, and where on the trail each comes to rest. */
  teeter: (Spot & { lands: Spot })[];
  trailhead: Point;
}

/** Fire on the Roof: people on a burning flat roof downtown. */
export interface RoofSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The roof: its middle, its height and its outline. */
  roof: Spot & { ring: Point[] };
  people: Point[];
  /** The patch burning at the start, then those it spreads to, in turn. */
  fires: Point[];
  spread: Point[];
  ambulance: Point & { yaw: number };
  /** A good spot on the street for the rescue line's foot (for tests and Nova's hint). */
  lineTo: Point;
}

/** Stuck on the Canopy Line: riders hanging along the course's longest line, and the deck it runs to. */
export interface CanopySite {
  name: string;
  center: Point;
  landing: Spot;
  cable: Cable;
  /** How far along the cable each rider hangs, m. */
  riders: number[];
  /** The decks either end: where to set them down. */
  decks: (Spot & { outer: number })[];
}

/** Bus on the Brink: a bend on Panoramic Highway with a drop beside it. */
export interface BusSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The road's edge at the bend, and the way out over the drop. */
  edge: Spot;
  out: Point;
}

/** Crane Collapse: a tower crane by Magnolia Avenue, its jib out over the sidewalk. */
export interface CraneSite {
  name: string;
  center: Point;
  landing: Spot;
  /** The mast's foot and the jib's tip; its height. */
  mast: Spot;
  tip: Point;
  height: number;
  /** Where each beam slips from, along the jib, and lands on the sidewalk below. */
  drops: Spot[];
}

/** Fire at Redwood High: the gym, its four fire doors along one side, the field outside. */
export interface GymSite {
  name: string;
  center: Point;
  landing: Spot;
  ring: Point[];
  /** The roof's height. */
  top: number;
  /** The doors along the side, from the end the fire starts at; each with its way out. */
  doors: (Spot & { out: Point })[];
  field: Spot;
}

/** Lost in the Fog: three hikers on the ridge above Pantoll, and the trailhead. */
export interface FogSite {
  name: string;
  center: Point;
  landing: Spot;
  hikers: Point[];
  trailhead: Spot;
}

/** Snagged above Stinson: paragliders hanging in three tall trees, the beach below. */
export interface StinsonSite {
  name: string;
  center: Point;
  landing: Spot;
  /** Each glider: where they hang, and their lines' snag above them. */
  gliders: (Spot & { snag: Spot })[];
  beach: Spot;
}

/** Adrift off Duxbury Reef: the reef off the point, the yacht drifting for it, and its way clear. */
export interface DuxburySite {
  name: string;
  center: Point;
  landing: Spot;
  /** The reef, a line of rocks from `a` out to `b`. */
  reef: { a: Point; b: Point };
  /** The yacht, and the way it drifts (a unit vector, onto the reef). */
  yacht: Point & { yaw: number };
  drift: Point;
  lighthouse: Point;
}

/** Trees Down on Bolinas Road: the stretch of road, the trees across it, and the ambulance behind them. */
export interface TreesSite {
  name: string;
  center: Point;
  landing: Spot;
  path: RoadPath;
  /** Each tree's place along the road, m, from the far end to the near one; the ambulance waits at `ambulance`, below them all, facing up the road. */
  trees: number[];
  ambulance: number;
  /** Where it drives on to once the road is clear. */
  through: number;
}

/** Loose Horses: the stable yard, the road the horses wander toward, and each horse's way there. */
export interface HorsesSite {
  name: string;
  center: Point;
  landing: Spot;
  yard: Point;
  /** Each horse: where it starts, and the point on the road it's headed for. */
  horses: { from: Point; to: Point }[];
  road: string;
}

/** Tangled at the Marina: the dock, and the sea lions on it and in the water beside it. */
export interface MarinaSite {
  name: string;
  center: Point;
  landing: Spot;
  /** Each sea lion: where, its level, and whether it's in the water. */
  seaLions: (Spot & { wet: boolean })[];
  /** The way out into the bay from the dock. */
  out: Point;
  dock: { a: Point; b: Point; y: number; width: number };
}

/** Firebreak on Homestead Hill: the hilltop, and the fire's eight lanes up the slope toward it. */
export interface FirebreakSite {
  name: string;
  center: Point;
  landing: Spot;
  top: Spot;
  /** Each lane: its way up toward the top (a unit vector from the top, outward), and its marked tree. */
  lanes: { out: Point; tree: Spot }[];
}

/** Lights in the Dark: three hikers lost on Mt. Tam's north side, and the ridge above. */
export interface LightsSite {
  name: string;
  center: Point;
  landing: Spot;
  hikers: Spot[];
}

export interface RescueSites {
  capsized: BaySite;
  quake: QuakeSite;
  truck: TruckSite;
  pileup: PileupSite;
  rockslide: RockSite;
  roof: RoofSite;
  canopyLine: CanopySite;
  bus: BusSite;
  crane: CraneSite;
  gym: GymSite;
  fog: FogSite;
  stinson: StinsonSite;
  duxbury: DuxburySite;
  trees: TreesSite;
  horses: HorsesSite;
  marina: MarinaSite;
  firebreak: FirebreakSite;
  lights: LightsSite;
}

export type BuiltRescue = keyof RescueSites;
export const builtRescues: readonly RescueId[] = ['capsized', 'quake', 'truck', 'pileup', 'rockslide', 'roof', 'canopyLine', 'bus', 'crane', 'gym', 'fog', 'stinson', 'duxbury', 'trees', 'horses', 'marina', 'firebreak', 'lights'] satisfies BuiltRescue[];

export const rescueSiteRules = {
  /** The capsized sailboat: this far out from the dock's tip, m, along the dock's line. */
  bayOut: 300,
  /** How far apart the sailors are in the water round it, m. */
  sailorsApart: 5,
  /** Duxbury Reef: its rocks from `from` to `to` m out from the lighthouse at `bearing` (degrees from east, toward south); the yacht starts `yacht` m off its middle. */
  reef: { bearing: 160, from: 180, to: 620, yacht: 80 },
  /** Trees Down: the first tree this far along Bolinas Road from the tower's end, the rest `apart` m on, the ambulance `wait` m past the last. */
  trees: { first: 700, apart: 35, count: 5, wait: 30, through: 640 },
  /** Loose Horses: six horses start this far beyond the yard from the road, m, spread `apart` m across. */
  horses: { count: 6, behind: 25, apart: 8 },
  /** Firebreak: the hilltop, and the marked trees this far from it, m. */
  firebreak: { at: { x: -539, z: 1751 }, lanes: 8, tree: 50, probe: 110 },
  /** Lights in the Dark: near each of these the hikers are lost; the landing on the ridge above. */
  lights: { hikers: [{ x: -4400, z: -3700 }, { x: -4780, z: -3350 }, { x: -4050, z: -3080 }], ridge: { x: -4400, z: -2700 } },
};

const spot = (world: PhysicsWorld, p: Point): Spot => ({ ...p, y: world.ground(p.x, p.z, 1e4).y });

/**
 * The nearest open spot to `near` within `most` m, on a spiral of 5 m steps: dry, a slope under
 * 25%, no building and no scanned tree within 6 m, and `clear` m from each of `avoid` (a rescue's
 * people). The launcher lands you on these.
 */
export function openSpot(world: SiteWorld, near: Point, avoid: readonly Point[] = [], clear = 40, most = 400): Spot {
  const trees = world.trees;
  const close: Point[] = [];
  if (trees)
    for (let i = 0; i < trees.count; i++) if (Math.abs(trees.x[i] - near.x) < most + 10 && Math.abs(trees.z[i] - near.z) < most + 10) close.push({ x: trees.x[i], z: trees.z[i] });
  const h = (x: number, z: number) => world.ground(x, z, 1e4).y;
  const ok = (x: number, z: number) => {
    const y = h(x, z);
    if (y <= world.waterLevel + 0.5) return false;
    const slope = Math.max(Math.abs(h(x + 3, z) - h(x - 3, z)), Math.abs(h(x, z + 3) - h(x, z - 3))) / 6;
    if (slope > 0.25) return false;
    if (world.solid(x, z, 6, y, y + 4)) return false;
    if (close.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) return false;
    return avoid.every((a) => Math.hypot(a.x - x, a.z - z) >= clear);
  };
  for (let r = 0; r <= most; r += 5) {
    const n = Math.max(1, Math.round((2 * Math.PI * r) / 5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      if (ok(x, z)) return { x, z, y: h(x, z) };
    }
  }
  throw new Error(`No open ground within ${most} m of (${Math.round(near.x)}, ${Math.round(near.z)}) for a rescue's landing`);
}

/** The sites, worked out on `world`. */
export function rescueSites(world: SiteWorld): RescueSites {
  return {
    duxbury: duxburySite(world),
    trees: treesSite(world),
    horses: horsesSite(world),
    marina: marinaSite(world),
    firebreak: firebreakSite(world),
    lights: lightsSite(world),
    capsized: baySite(world),
    quake: quakeSite(world),
    truck: truckSite(world),
    pileup: pileupSite(world),
    rockslide: rockSite(world),
    roof: roofSite(world),
    canopyLine: canopySite(world),
    bus: busSite(world),
    crane: craneSite(world),
    gym: gymSite(world),
    fog: fogSite(world),
    stinson: stinsonSite(world),
  };
}

/**
 * Stuck on the Canopy Line: the line that runs highest over the ground where its four riders hang,
 * and the decks at either end to set them down on (specs/57-rescues.md#steelsuit--flying-and-carrying).
 */
function canopySite(world: SiteWorld): CanopySite {
  const course = world.muirWoods?.course;
  if (!course) throw new Error('No Canopy Line on the map for a rescue');
  const at = [0.3, 0.45, 0.6, 0.75];
  const lowest = (c: Cable) => Math.min(...at.map((f) => c.at(f * c.length)).map((p) => p.y - world.ground(p.x, p.z, 1e4).y));
  const line = course.lines.reduce((a, b) => (lowest(b.cable) > lowest(a.cable) ? b : a));
  const cable = line.cable;
  const riders = at.map((f) => f * cable.length);
  const mid = cable.at(cable.length / 2);
  const decks = [course.decks[line.from], course.decks[line.to]].map((d) => ({ x: d.x, y: d.y, z: d.z, outer: d.outer }));
  return { name: 'Stuck on the Canopy Line', center: mid, landing: openSpot(world, mid, riders.map((d) => cable.at(d))), cable, riders, decks };
}

/**
 * Bus on the Brink: the bend on Panoramic Highway 4 km from its Stinson end, where the ground
 * drops 15 m east of the road (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
 */
function busSite(world: SiteWorld): BusSite {
  const path = road(world, 'Panoramic Highway', { x: -4233, z: -640 });
  const a = along(path, 4000);
  // Out to the east, over the drop: to the right of the way the path runs here.
  const out = { x: -a.dz, z: a.dx };
  const half = 4.5;
  const edge = spot(world, { x: a.x + out.x * half, z: a.z + out.z * half });
  return { name: 'Bus on the Brink', center: edge, landing: spot(world, along(path, 4070)), edge, out };
}

/**
 * Crane Collapse: a building site on Magnolia Avenue by Larkspur's City Hall, the crane's jib out
 * over the sidewalk (specs/57-rescues.md#webshot--webbing-and-swinging).
 */
function craneSite(world: SiteWorld): CraneSite {
  const path = road(world, 'Magnolia Avenue', { x: 1109, z: -3172 });
  const d0 = nearestAlong(path, { x: 1109, z: -3172 });
  // The first open lot beside the road, 16 m off it, near City Hall.
  let lot: { d: number; side: number } | null = null;
  for (let k = 0; k < 60 && !lot; k++)
    for (const side of [1, -1]) {
      const d = d0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 5;
      const p = aside(path, d, side * 16);
      const y = world.ground(p.x, p.z, 1e4).y;
      if (!world.solid(p.x, p.z, 7, y, y + 30)) {
        lot = { d, side };
        break;
      }
    }
  if (!lot) throw new Error('No lot on Magnolia Avenue for Crane Collapse');
  const mast = spot(world, aside(path, lot.d, lot.side * 16));
  const tip = aside(path, lot.d, lot.side * -2);
  // Along the jib, over the sidewalk's 6 m strip and the road's edge.
  const drops = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => spot(world, aside(path, lot!.d - 10.5 + i * 3, lot!.side * (5 + (i % 3)))));
  return { name: 'Crane Collapse', center: mast, landing: openSpot(world, along(path, lot.d + 70), drops), mast, tip, height: 36, drops };
}

/**
 * Fire at Redwood High: the flat-roofed gym at the campus's south-east corner, its four fire
 * doors along the east side, the playing field beyond (specs/57-rescues.md#wolfclaw--clawing-and-healing).
 */
function gymSite(world: SiteWorld): GymSite {
  const middle = (b: Building) => b.ring.reduce((s, p) => ({ x: s.x + p.x / b.ring.length, z: s.z + p.z / b.ring.length }), { x: 0, z: 0 });
  const gym = world.buildings.filter((q) => q.type === 'school').sort((p, q) => Math.hypot(middle(p).x - 2160, middle(p).z + 3465) - Math.hypot(middle(q).x - 2160, middle(q).z + 3465))[0];
  const c = middle(gym);
  // Its longest side, and the way out of it.
  let side = { a: gym.ring[0], b: gym.ring[1], len: 0 };
  for (let i = 0; i < gym.ring.length; i++) {
    const a = gym.ring[i],
      b = gym.ring[(i + 1) % gym.ring.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len > side.len) side = { a, b, len };
  }
  const u = { x: (side.b.x - side.a.x) / side.len, z: (side.b.z - side.a.z) / side.len };
  let out = { x: -u.z, z: u.x };
  const m = { x: (side.a.x + side.b.x) / 2, z: (side.a.z + side.b.z) / 2 };
  if ((m.x - c.x) * out.x + (m.z - c.z) * out.z < 0) out = { x: -out.x, z: -out.z };
  const doors = [0.15, 0.38, 0.62, 0.85].map((f) => ({ ...spot(world, { x: side.a.x + u.x * side.len * f + out.x * 0.6, z: side.a.z + u.z * side.len * f + out.z * 0.6 }), out }));
  const field = spot(world, { x: m.x + out.x * 28, z: m.z + out.z * 28 });
  return { name: 'Fire at Redwood High', center: m, landing: openSpot(world, { x: m.x + out.x * 60, z: m.z + out.z * 60 }, doors), ring: gym.ring, top: gym.base + gym.height, doors, field };
}

/**
 * Lost in the Fog: three hikers 110 m up the ridge west-southwest of Pantoll, the trailhead at
 * Pantoll (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim).
 */
function fogSite(world: SiteWorld): FogSite {
  const head = { x: -4918, z: 311 };
  const a = (240 * Math.PI) / 180;
  const at = { x: head.x + Math.cos(a) * 110, z: head.z + Math.sin(a) * 110 };
  const hikers = [
    { x: at.x, z: at.z },
    { x: at.x + 5, z: at.z + 3 },
    { x: at.x - 3, z: at.z + 6 },
  ];
  return { name: 'Lost in the Fog', center: at, landing: openSpot(world, head, hikers), hikers, trailhead: spot(world, head) };
}

/**
 * Snagged above Stinson: three paragliders hanging in the tallest redwoods on the slope 500 m
 * above the town, the beach below (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades).
 */
function stinsonSite(world: SiteWorld): StinsonSite {
  const t = world.trees;
  if (!t) throw new Error('No trees on the map for Snagged above Stinson');
  const near = { x: -8255, z: 285 };
  const tall: { x: number; z: number; h: number; crown: number }[] = [];
  for (let i = 0; i < t.count; i++) if (Math.hypot(t.x[i] - near.x, t.z[i] - near.z) < 150 && t.h[i] >= 30) tall.push({ x: t.x[i], z: t.z[i], h: t.h[i], crown: t.crown[i] });
  tall.sort((p, q) => q.h - p.h || p.x - q.x);
  const picked: typeof tall = [];
  for (const p of tall) if (picked.length < 3 && picked.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= 20)) picked.push(p);
  if (picked.length < 3) throw new Error('Not three tall trees above Stinson');
  const beach = spot(world, { x: -8470, z: 760 });
  const gliders = picked.map((p) => {
    const g = world.ground(p.x, p.z, 1e4).y;
    // Hanging just clear of the crown on the beach side, 60% of the way up, their lines up into it.
    const d = Math.hypot(beach.x - p.x, beach.z - p.z) || 1;
    const out = Math.max(3, p.crown) + 1.2;
    const x = p.x + ((beach.x - p.x) / d) * out,
      z = p.z + ((beach.z - p.z) / d) * out;
    const y = g + p.h * 0.6;
    return { x, y, z, snag: { x, y: y + 4, z } };
  });
  const mid = { x: (gliders[0].x + gliders[1].x + gliders[2].x) / 3, z: (gliders[0].z + gliders[1].z + gliders[2].z) / 3 };
  return { name: 'Snagged above Stinson', center: mid, landing: openSpot(world, mid, gliders), gliders, beach };
}

/** A road the map must have, or the rescue can't be laid out. */
function road(world: SiteWorld, name: string, from: Point) {
  const p = roadPath(world.edges, name, from);
  if (!p) throw new Error(`No ${name} on the map for a rescue`);
  return p;
}

/** A point `side` m to the right of the path's direction at `d` (negative for the left). */
function aside(path: RoadPath, d: number, side: number): Point {
  const a = along(path, d);
  return { x: a.x - a.dz * side, z: a.z + a.dx * side };
}

/**
 * Adrift off Duxbury Reef: the reef's rocks run out from the point below the lighthouse, and the
 * yacht drifts at them from the open sea (specs/57-rescues.md#steelsuit--flying-and-carrying).
 */
function duxburySite(world: SiteWorld): DuxburySite {
  const l = world.lighthouse;
  if (!l) throw new Error('No lighthouse on the map for Adrift off Duxbury Reef');
  const r = rescueSiteRules.reef;
  const t = (r.bearing * Math.PI) / 180;
  const u = { x: Math.cos(t), z: Math.sin(t) };
  const a = { x: l.x + u.x * r.from, z: l.z + u.z * r.from };
  const b = { x: l.x + u.x * r.to, z: l.z + u.z * r.to };
  // The open sea is on the reef's side away from the shore: whichever side is deeper.
  const n = { x: -u.z, z: u.x };
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const deep = (k: number) => world.ground(mid.x + n.x * k * 150, mid.z + n.z * k * 150, 1e4).y;
  const side = deep(1) < deep(-1) ? 1 : -1;
  const yacht = { x: mid.x + n.x * side * r.yacht, z: mid.z + n.z * side * r.yacht };
  const drift = { x: -n.x * side, z: -n.z * side };
  return {
    name: 'Adrift off Duxbury Reef',
    center: yacht,
    // The shore nearest the yacht.
    landing: openSpot(world, yacht, [l], 25, 600),
    reef: { a, b },
    yacht: { ...yacht, yaw: Math.atan2(-u.x, -u.z) },
    drift,
    lighthouse: { x: l.x, z: l.z },
  };
}

/**
 * Trees Down on Bolinas Road: five trees across Fairfax-Bolinas Road past the tower, toward
 * Fairfax, and the ambulance stopped behind them (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
 */
function treesSite(world: SiteWorld): TreesSite {
  const tower = { x: -6115, z: -7458 };
  const path = road(world, 'Fairfax-Bolinas Road', tower);
  const d0 = nearestAlong(path, tower);
  const r = rescueSiteRules.trees;
  // Toward Fairfax is down the path from the tower; the ambulance waits beyond the last tree, facing up it.
  const trees = Array.from({ length: r.count }, (_, i) => d0 - r.first - i * r.apart);
  const ambulance = trees[trees.length - 1] - r.wait;
  const mid = along(path, (trees[0] + trees[trees.length - 1]) / 2);
  const cleared = trees.map((d) => along(path, d));
  return { name: 'Trees Down on Bolinas Road', center: mid, landing: openSpot(world, along(path, trees[0] + 60), cleared, 15), path, trees, ambulance, through: d0 - r.through };
}

/**
 * Loose Horses: the fence is down at the stable on Horse Hill, and six horses wander from the
 * slope below the yard toward the nearest road (specs/57-rescues.md#webshot--webbing-and-swinging).
 */
function horsesSite(world: SiteWorld): HorsesSite {
  const stable = world.stable;
  if (!stable) throw new Error('No stable on the map for Loose Horses');
  const yard = stable.yard;
  // The nearest point of a road with traffic, below the yard.
  let best: { p: Point; d: number; name: string } | null = null;
  for (const e of world.edges) {
    if (!e.name || !/Frontage Road|Lomita Drive/.test(e.name)) continue;
    for (const p of e.points) {
      const d = Math.hypot(p.x - yard.x, p.z - yard.z);
      if (!best || d < best.d) best = { p: { x: p.x, z: p.z }, d, name: e.name };
    }
  }
  if (!best) throw new Error('No road near the stable for Loose Horses');
  const to = best.p;
  const dx = (to.x - yard.x) / best.d,
    dz = (to.z - yard.z) / best.d;
  const across = { x: -dz, z: dx };
  const h = rescueSiteRules.horses;
  // Their ways to the road, nearest the middle first, keeping those that pass nothing solid.
  const clearWay = (a: Point, b: Point) => {
    for (let f = 0; f <= 1; f += 0.025) {
      const x = a.x + (b.x - a.x) * f,
        z = a.z + (b.z - a.z) * f;
      const y = world.ground(x, z, 1e4).y;
      if (world.solid(x, z, 1, y + 0.3, y + 2)) return false;
    }
    return true;
  };
  const horses: HorsesSite['horses'] = [];
  for (let k = 0; horses.length < h.count && k < 30; k++) {
    const lateral = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * h.apart;
    const back = h.behind + (k % 3) * 6;
    const from = { x: yard.x - dx * back + across.x * lateral, z: yard.z - dz * back + across.z * lateral };
    const way = { from, to: { x: to.x + across.x * lateral * 1.6, z: to.z + across.z * lateral * 1.6 } };
    if (clearWay(way.from, way.to)) horses.push(way);
  }
  if (horses.length < h.count) throw new Error('No clear ways to the road for Loose Horses');
  const center = { x: yard.x + dx * best.d * 0.5, z: yard.z + dz * best.d * 0.5 };
  return { name: 'Loose Horses', center, landing: openSpot(world, yard, horses.map((x) => x.from), 15), yard, horses, road: best.name };
}

/**
 * Tangled at the Marina: a torn net among Schoonmaker Point's docks, three sea lions on the dock
 * and two in the water off its end (specs/57-rescues.md#wolfclaw--clawing-and-healing).
 */
function marinaSite(world: SiteWorld): MarinaSite {
  const m = marinas.find((x) => x.name === 'Schoonmaker Point Marina')!;
  const laid = marinaDockOf(world, m);
  if (!laid) throw new Error('No dock at Schoonmaker Point for Tangled at the Marina');
  const { a, b, y, width } = laid;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  const n = { x: -u.z, z: u.x };
  // On the dock's shore half, clear of the boats moored in from its far end; and in the water past its end, off their bows.
  const on = [0.2, 0.45, 0.7].map((f) => ({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y, wet: false }));
  const wet = [1, -1].map((k) => ({ x: b.x + u.x * 6 + n.x * k * 2.5, z: b.z + u.z * 6 + n.z * k * 2.5, y: world.waterLevel, wet: true }));
  return { name: 'Tangled at the Marina', center: { x: b.x, z: b.z }, landing: openSpot(world, a, [], 0, 200), seaLions: [...on, ...wet], out: u, dock: { a, b, y, width } };
}

/**
 * Firebreak on Homestead Hill: the grass fire climbs toward the hilltop in eight lanes up its
 * steepest side, a marked tree in each (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim).
 */
function firebreakSite(world: SiteWorld): FirebreakSite {
  const f = rescueSiteRules.firebreak;
  const top = spot(world, f.at);
  // The eight neighboring ways out of twenty-four (15° apart) that drop the most, in order round the top.
  const n = 24;
  const ways = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 2 * Math.PI;
    const out = { x: Math.cos(t), z: Math.sin(t) };
    return { out, drop: top.y - world.ground(top.x + out.x * f.probe, top.z + out.z * f.probe, 1e4).y };
  });
  const arc = (j: number) => Array.from({ length: f.lanes }, (_, k) => ways[(j + k) % n]);
  const sum = (j: number) => arc(j).reduce((t, w) => t + w.drop, 0);
  const first = Array.from({ length: n }, (_, j) => j).reduce((a, b) => (sum(b) > sum(a) ? b : a));
  // Each lane's tree where nothing's built, as near `tree` m out as can be.
  const treeOn = (out: Point) => {
    for (const k of [0, 5, -5, 10, -10, 15]) {
      const p = spot(world, { x: top.x + out.x * (f.tree + k), z: top.z + out.z * (f.tree + k) });
      if (!world.solid(p.x, p.z, 2, p.y, p.y + 4)) return p;
    }
    return spot(world, { x: top.x + out.x * f.tree, z: top.z + out.z * f.tree });
  };
  const lanes = arc(first).map(({ out }) => ({ out, tree: treeOn(out) }));
  const away = lanes.reduce((s, l) => ({ x: s.x + l.out.x, z: s.z + l.out.z }), { x: 0, z: 0 });
  const k = Math.hypot(away.x, away.z) || 1;
  // Land behind the top, away from the fire.
  return { name: 'Firebreak on Homestead Hill', center: top, landing: openSpot(world, { x: top.x - (away.x / k) * 40, z: top.z - (away.z / k) * 40 }, lanes.map((l) => l.tree), 20), top, lanes };
}

/**
 * Lights in the Dark: three hikers lost in the woods on Mt. Tam's north side above Lake Lagunitas,
 * each in a clearing to land in; the launcher sets you down on the ridge above (specs/57-rescues.md#brooding-benevolent-billionaire--gliding-and-gadgets).
 */
function lightsSite(world: SiteWorld): LightsSite {
  const r = rescueSiteRules.lights;
  const hikers = r.hikers.map((p) => openSpot(world, p, [], 0, 300));
  const landing = openSpot(world, r.ridge, hikers, 150);
  // The search area's middle, between the ridge and the hikers, so you're there on landing.
  const mid = { x: hikers.reduce((s, h) => s + h.x, 0) / hikers.length, z: hikers.reduce((s, h) => s + h.z, 0) / hikers.length };
  const center = { x: (mid.x + landing.x) / 2, z: (mid.z + landing.z) / 2 };
  return { name: 'Lights in the Dark', center, landing, hikers };
}

/**
 * Runaway Truck: Summit Avenue, the steepest road down into Mill Valley, from 950 m up to its
 * foot at the junction by downtown; you land on the road above the truck (specs/57-rescues.md#webshot--webbing-and-swinging).
 */
function truckSite(world: SiteWorld): TruckSite {
  const path = road(world, 'Summit Avenue', { x: -388, z: 12 });
  const start = 950;
  return { name: 'Runaway Truck', center: along(path, start), landing: spot(world, along(path, start + 90)), path, start, foot: path.points[0] };
}

/**
 * Pile-up in the Smoke: the straight on Shoreline Highway 500 m west of Tam Junction, three cars
 * crashed across it, the brush burning on its south side and the wind from the east, where the
 * ambulance waits (specs/57-rescues.md#wolfclaw--clawing-and-healing).
 */
function pileupSite(world: SiteWorld): PileupSite {
  // The edge from (1549, 3054) west to (1322, 3050), as a path from its east end.
  const edge = world.edges.filter((e) => e.name === 'Shoreline Highway').sort((p, q) => Math.hypot(p.points[0].x - 1549, p.points[0].z - 3054) - Math.hypot(q.points[0].x - 1549, q.points[0].z - 3054))[0];
  const points = edge.points.map((p) => ({ x: p.x, z: p.z }));
  if (points[0].x < points[points.length - 1].x) points.reverse();
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const path: RoadPath = { name: 'Shoreline Highway', points, at, length: at[at.length - 1] };
  const heading = (d: number, skew: number) => {
    const a = along(path, d);
    return Math.atan2(-a.dx, -a.dz) + skew;
  };
  // South is to the left heading west.
  const cars = [
    { ...aside(path, 100, 1.5), yaw: heading(100, 0.5) },
    { ...aside(path, 112, -1.2), yaw: heading(112, -0.35) },
    { ...aside(path, 126, 1), yaw: heading(126, 0.25) },
  ];
  return {
    name: 'Pile-up in the Smoke',
    center: cars[1],
    landing: spot(world, along(path, 200)),
    path,
    cars,
    fires: [aside(path, 150, -12), aside(path, 138, -10)],
    spread: [aside(path, 128, -4.5), aside(path, 114, -4.5), aside(path, 101, -3), aside(path, 88, -9), aside(path, 76, -11)],
    ambulance: { ...aside(path, 30, 3), yaw: heading(30, 0) },
  };
}

/**
 * Rockslide on the Grade: 600 m up the Old Railroad Grade, four hikers between two boulders
 * across the trail, two more teetering on the slope above; the trailhead 205 m down; you land
 * 80 m below them (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim).
 */
function rockSite(world: SiteWorld): RockSite {
  const path = road(world, 'Old Railroad Grade Fire Road', { x: -652, z: -1620 });
  const at = 600;
  const h = (p: Point) => world.ground(p.x, p.z, 1e4).y;
  // Which side the slope rises on.
  const up = h(aside(path, at, 10)) > h(aside(path, at, -10)) ? 1 : -1;
  const hikers = [600, 605, 610, 615].map((d, i) => aside(path, d, (i % 2 ? 1 : -1) * 0.8));
  const blocks = [590, 626].map((d) => spot(world, along(path, d)));
  const teeter = [596, 584].map((d) => ({ ...spot(world, aside(path, d, up * 14)), lands: spot(world, along(path, d)) }));
  return { name: 'Rockslide on the Grade', center: along(path, at + 8), landing: spot(world, along(path, 520)), path, hikers, blocks, teeter, trailhead: along(path, at - 205) };
}

/**
 * Fire on the Roof: the flat-roofed block on Lytton Square's east side, four people on its roof
 * and an ambulance in the street; you land in the square (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades).
 */
function roofSite(world: SiteWorld): RoofSite {
  const middle = (b: Building) => b.ring.reduce((s, p) => ({ x: s.x + p.x / b.ring.length, z: s.z + p.z / b.ring.length }), { x: 0, z: 0 });
  const b = world.buildings.filter((q) => q.roof === 'flat').sort((p, q) => Math.hypot(middle(p).x - 42, middle(p).z - 31) - Math.hypot(middle(q).x - 42, middle(q).z - 31))[0];
  const c = middle(b);
  const y = world.roof?.(c.x, c.z, 1e4) ?? world.ground(c.x, c.z, 1e4).y;
  const toward = (k: number, i: number) => ({ x: c.x + (b.ring[i % b.ring.length].x - c.x) * k, z: c.z + (b.ring[i % b.ring.length].z - c.z) * k });
  const n = b.ring.length;
  const people = [0, 1, 2, 3].map((i) => toward(0.45, Math.round((i * n) / 4)));
  const street = world.streetNear?.(c.x, c.z, 80) ?? { x: c.x - 25, z: c.z };
  const d = Math.hypot(street.x - c.x, street.z - c.z) || 1;
  // The line's foot: out past the wall toward the street, about 20 m from it.
  const reach = Math.max(...b.ring.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
  const lineTo = { x: c.x + ((street.x - c.x) / d) * (reach + 18), z: c.z + ((street.z - c.z) / d) * (reach + 18) };
  return {
    name: 'Fire on the Roof',
    center: c,
    landing: spot(world, { x: -9, z: 10 }),
    roof: { ...c, y, ring: b.ring },
    people,
    fires: [toward(0.6, Math.round(n / 8))],
    spread: [toward(0.6, Math.round((3 * n) / 8)), c, toward(0.6, Math.round((5 * n) / 8)), toward(0.6, Math.round((7 * n) / 8)), toward(0.3, 0)],
    ambulance: { ...street, yaw: Math.atan2(-(c.x - street.x), -(c.z - street.z)) + Math.PI / 2 },
    lineTo,
  };
}

/** Capsized in the Bay: off the Sausalito Yacht Club's dock (specs/57-rescues.md#steelsuit--flying-and-carrying). */
function baySite(world: SiteWorld): BaySite {
  const club = marinas.find((m) => m.name === 'Sausalito Yacht Club')!;
  const laid = marinaDockOf(world, club);
  if (!laid) throw new Error('No dock at the Sausalito Yacht Club for Capsized in the Bay');
  const { a, b, y, width } = laid;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  const out = rescueSiteRules.bayOut;
  const boat = { x: b.x + u.x * out, z: b.z + u.z * out, yaw: Math.atan2(-u.z, u.x) };
  // The sailors round the hull: one off each end, one off its side toward the dock.
  const n = { x: -u.z, z: u.x };
  const k = rescueSiteRules.sailorsApart;
  const sailors = [
    { x: boat.x + n.x * k, z: boat.z + n.z * k },
    { x: boat.x - n.x * k, z: boat.z - n.z * k },
    { x: boat.x - u.x * k, z: boat.z - u.z * k },
  ];
  // The ambulance on the street nearest the dock's shore end, the paramedics beside it toward the dock.
  const street = world.streetNear?.(a.x, a.z, 150) ?? { x: a.x - u.x * 20, z: a.z - u.z * 20 };
  const toDock = Math.atan2(-(a.x - street.x), -(a.z - street.z));
  const d = Math.hypot(a.x - street.x, a.z - street.z) || 1;
  const medics = { x: street.x + ((a.x - street.x) / d) * 4, z: street.z + ((a.z - street.z) / d) * 4 };
  return {
    name: 'Capsized in the Bay',
    center: { x: boat.x, z: boat.z },
    // The dock's shore end, up the bank.
    landing: spot(world, a),
    boat,
    sailors,
    dock: { a, b, y, width },
    ambulance: { ...street, yaw: toDock + Math.PI / 2 },
    medics,
  };
}

/**
 * Earthquake at Tam High: four cars on the flat ground east of the school's buildings, tipped onto
 * people, their noses to the school; the freed walk to the doors by the north-west corner; the
 * launcher lands you on the playing field to the east (specs/57-rescues.md#mr-hangreen--lifting-and-smashing).
 */
function quakeSite(world: SiteWorld): QuakeSite {
  const yaw = Math.PI / 2; // Facing west, toward the school.
  const cars = [1684, 1700, 1716, 1732].map((z, i) => {
    const x = 1672 + (i % 2) * 6;
    // Pinned along the car's south side, lying across under its door.
    return { x, z, yaw, pinned: { x: x + 0.4, z: z + 1.6, yaw: yaw + Math.PI / 2 } };
  });
  return {
    name: 'Earthquake at Tam High',
    center: { x: 1676, z: 1708 },
    landing: spot(world, { x: 1790, z: 1700 }),
    cars,
    steps: { x: 1652, z: 1752 },
  };
}
