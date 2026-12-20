// Runtime Mill Valley: terrain, road graph, bridge decks, buildings and land cover, parsed
// from the files that scripts/build-map.mjs writes. Implements the physics world queries.
import { richardsonBay } from './richardson-bay';
import { carWashes, washLift, washMargin } from './wash-sites';
import { scannedTree } from './trees';
import { archContact, inletArch } from './inlet-arch';
import { Lagunitas } from './lagunitas';
import { V3 } from '../physics/math';
import { gardnerLookout, mayorsLaunch, onLaunch, onSummit, type Launch, type Lookout } from './lookout';
import { horseHillStable, inStableYard, type Stable } from './stable';
import { inParkClearing, mesozoicMountain, onIsland, type MesozoicPark } from './mesozoic';
import { HeroHQ, type HQSite } from './hero-hq-place';
import { muirWoods, stretchGiants, type MuirWoods } from './muir-woods';
import { clearOfRoads, type RoadStretch } from './road-clearance';
import { inflate, terrainLayout, unpackTerrain } from './map-pack';
import { bridgePiers, bridgeRails, curbAt, deckHalf, fitDecks, railContact, spiralColumns, type Pier, type Rail, type SpiralColumn } from './bridges';
import { obstacleContact, obstacleSpans, type Contact, type GroundHit, type Obstacle, type PhysicsWorld, type Snow, type Surface } from '../physics/world';

export interface Airfield {
  name: string;
  centerline: [Point, Point];
  width: number;
  /** Height of the runway's middle. */
  elevation: number;
  /** Height of the level apron: the runway's height beside it. */
  apronElevation: number;
  /** Rise per meter along the runway toward its second end (0 on level fill). */
  grade: number;
  apron: Point[];
  /** Extended pavement and parking at the main field only. */
  richardson?: ReturnType<typeof richardsonBay>;
  taxiways: Point[][];
  /** A military base ([spec](../../specs/38-military-base.md)): its apron is the flight line. */
  military?: boolean;
  /** A base's grounds behind its flight line, level with it: the far edge (corners 2 and 3) has the gate. */
  grounds?: Point[];
}

export function onApronPavement(field: Airfield, x: number, z: number) {
  const plan = field.richardson;
  return pointInRing(plan?.apron ?? field.apron, x, z) || (!!plan && pointInRing(plan.bay, x, z));
}

export interface Place {
  x: number;
  z: number;
  yaw: number;
  street?: string;
}

export interface MapJson {
  version: number;
  /**
   * With `heightStep`, heights are Uint16 steps of that many meters up from `heightBase`;
   * without, Int16 decimeters.
   */
  terrain: { minX: number; minZ: number; cols: number; rows: number; cell: number; heightBase?: number; heightStep?: number };
  kinds: string[];
  buildingTypes: string[];
  /** Flat [x, z] pairs in decimeters. */
  nodes: number[];
  /** `d`: bridge deck heights in centimeters. */
  /** `l` lanes forward, backward and in all (when missing, `defaultLanes`); `s` the posted limit in dm/s. */
  edges: { a: number; b: number; k: number; w: number; p: number[]; o?: 1; n?: string; d?: number[]; u?: 1; l?: [number, number, number]; s?: number }[];
  /**
   * Type, eave height and footprint in decimeters; `m` 1 for a height from imagery, 2 for a roof
   * from LiDAR, with `r` its rise, `s` its shape (1 flat, 2 gable, 3 hip) and `d` its ridge in degrees.
   */
  buildings: { t: number; h: number; p: number[]; m?: number; r?: number; s?: number; d?: number }[];
  pools: number[][];
  /** Each pool's water surface in centimeters (when missing, 14 cm over its rim's highest point). */
  poolLevels?: number[];
  streams: number[][];
  race: number[];
  places: {
    start: Place;
    maluch: Place;
    parking: Place[];
    trailhead: Place;
    /** The sidewalk outside Tamalpais Valley Elementary School. */
    school: Place;
    /** Stinson Beach, Muir Beach and Sausalito: a sidewalk on each town's main street. */
    towns: (Place & { name: string })[];
    aircraft: Place[];
    airfield: Place;
    /** The other airfields: aircraft parked on each apron, and where you arrive. */
    airstrips?: { name: string; aircraft: Place[]; arrival: Place }[];
  };
  airfield: { centerline: number[]; width: number; elevation: number; apron: number[]; taxiways: number[][] };
  /** Every airfield, the main one first. Grade is rise per meter toward the centerline's second end, × 10⁵. */
  airfields?: {
    name: string;
    centerline: number[];
    width: number;
    elevation: number;
    grade: number;
    apron: number[];
    taxiways: number[][];
    military?: boolean;
    grounds?: number[];
  }[];
  /** Low walls along made roads' seaward sides: points (dm) and their tops (cm). */
  seawalls?: { p: number[]; t: number[] }[];
  /** The lighthouse's level pad above Duxbury Point: name, center (dm), level (cm), radius (dm). */
  lighthouse?: { n: string; x: number; z: number; y: number; r: number };
  /** Hero Headquarters' site, where the build made its earthworks (specs/53-hero-headquarters.md). */
  hq?: HQSite;
  /** Junction nodes with signals, and flat [node, edge] stop-sign approaches. */
  controls?: { signals: number[]; stops: number[] };
  /** Points of interest: kind (OSM amenity, shop, leisure or tourism value), name, x, z (dm). */
  pois?: { k: string; n: string; x: number; z: number }[];
  /** Trees found in the LiDAR scan, packed in the binary after the terrain (8 bytes each). */
  trees?: { offset: number; count: number; kinds: string[] };
  /** Sports pitches (sport, ring), playgrounds and park areas (name, ring), and mapped benches, tables and equipment. */
  parks?: {
    pitches: { s: string; p: number[] }[];
    playgrounds: { n: string; p: number[] }[];
    areas: { n: string; p: number[] }[];
    items: { k: string; x: number; z: number }[];
  };
}

export interface ParkData {
  pitches: { sport: string; ring: Point[] }[];
  playgrounds: { name: string; ring: Point[] }[];
  areas: { name: string; ring: Point[] }[];
  items: { kind: string; x: number; z: number }[];
}

/** Trees from the scan: positions, heights and crown radii in meters, and kind indexes. */
export interface ScannedTrees {
  count: number;
  kinds: string[];
  x: Float32Array;
  z: Float32Array;
  h: Float32Array;
  crown: Float32Array;
  kind: Uint8Array;
}

export interface Point {
  x: number;
  z: number;
}

/**
 * How far each kind of road is drawn above the terrain; bigger roads draw over smaller ones.
 * The physics ground includes it, so wheels and feet rest on the drawn surface.
 */
export const roadLift: Record<number, number> = {
  0: 0.16, // motorway
  1: 0.15, // primary
  2: 0.145, // secondary
  3: 0.14, // tertiary
  4: 0.135, // residential
  5: 0.12, // service
  6: 0.11, // track
  7: 0.1, // path
  8: 0.105, // footway
  9: 0.15, // link
  10: 0.2, // runway
};
/** Width of the gentle ramp from a road's edge down to the terrain. */
const rampWidth = 0.6;
/** How far the airfield apron is drawn above the pad. */
export const apronLift = 0.13;

export const enum Kind {
  Motorway = 0,
  Primary,
  Secondary,
  Tertiary,
  Residential,
  Service,
  Track,
  Path,
  Footway,
  Link,
  Runway,
}

export interface Edge {
  /** Drawn by the Lagunitas profile, including the tunnel and viaducts. */
  ridge?: number[];
  /** Visible stretches of a trail interrupted by the circuit, in meters along the original edge. */
  trailSections?: { points: Point[]; from: number; to: number }[];
  index: number;
  a: number;
  b: number;
  kind: Kind;
  width: number;
  points: Point[];
  /** Cumulative distance at each point. */
  lengths: number[];
  length: number;
  oneway: boolean;
  /**
   * Lanes travelling a→b, lanes travelling b→a (0 on one-way edges), and lanes in all, which
   * may include a center turn lane besides the two.
   */
  lanes: [number, number, number];
  /** The posted speed limit in m/s, where the map has one. */
  limit?: number;
  name: string;
  unpaved: boolean;
  /** Deck heights per point for bridges. */
  deck?: number[];
  /** On a bridge: a paved shoulder each side of the lanes, and a sidewalk each side outside that (specs/03-mill-valley-map.md#bridge-decks). */
  shoulder?: number;
  sidewalk?: number;
}

export interface Building {
  ring: Point[];
  type: string;
  height: number;
  /** Lowest ground under the footprint. */
  base: number;
  /** Roof line (eaves). */
  top: number;
  /** The height came from real data (estimated from imagery), not a guess by type. */
  measured?: boolean;
  /** How far a pitched roof rises above the eaves, when known. */
  rise?: number;
  /** The roof's shape, when measured by LiDAR. */
  roof?: 'flat' | 'gable' | 'hip';
  /** The ridge's direction, radians from +x toward +z in [0, π), when measured. */
  ridge?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const Cover = {
  wild: 0,
  wood: 1,
  scrub: 2,
  grass: 3,
  wetland: 4,
  sand: 5,
  developed: 6,
  water: 7,
  rock: 8,
  park: 9,
} as const;
export const ROAD_BIT = 16;
export const BUILDING_BIT = 32;
/** Set where the LiDAR scan covers the ground (its trees replace the land-cover forest). */
export const LIDAR_BIT = 64;

export class Terrain {
  constructor(
    readonly minX: number,
    readonly minZ: number,
    readonly cols: number,
    readonly rows: number,
    readonly cell: number,
    /**
     * Heights row-major from north-west, as `heightBase + heightStep × value` meters: the map
     * file's 16-bit steps, kept as they are to halve the memory, or plain meters (step 1).
     */
    readonly heights: Float32Array | Uint16Array,
    readonly cover: Uint8Array,
    readonly heightBase = 0,
    readonly heightStep = 1,
  ) {}
  /** The least snow share at some grid points, by index: the ski runs' packed snow (`packSnow` in src/gameplay/snow.ts). */
  snowFloor: Map<number, number> | null = null;
  /** Where the snow floor changed since the renderer last looked. */
  readonly snowChanged: { x: number; z: number }[] = [];
  /** Height in meters of grid point `i`. */
  height(i: number) {
    return this.heightBase + this.heights[i] * this.heightStep;
  }
  get maxX() {
    return this.minX + (this.cols - 1) * this.cell;
  }
  get maxZ() {
    return this.minZ + (this.rows - 1) * this.cell;
  }
  /** Height on the two triangles of the cell, split from north-west to south-east. */
  heightAt(x: number, z: number) {
    const gx = Math.min(Math.max((x - this.minX) / this.cell, 0), this.cols - 1);
    const gz = Math.min(Math.max((z - this.minZ) / this.cell, 0), this.rows - 1);
    const c = Math.min(Math.floor(gx), this.cols - 2),
      r = Math.min(Math.floor(gz), this.rows - 2);
    const fx = gx - c,
      fz = gz - r;
    const h = this.heights,
      i = r * this.cols + c,
      b = this.heightBase,
      k = this.heightStep;
    const h00 = b + h[i] * k,
      h10 = b + h[i + 1] * k,
      h01 = b + h[i + this.cols] * k,
      h11 = b + h[i + this.cols + 1] * k;
    return fx >= fz
      ? h00 + (h10 - h00) * fx + (h11 - h10) * fz
      : h00 + (h11 - h01) * fx + (h01 - h00) * fz;
  }
  /** Face normal of the triangle under (x, z). */
  normalAt(x: number, z: number) {
    const gx = Math.min(Math.max((x - this.minX) / this.cell, 0), this.cols - 1);
    const gz = Math.min(Math.max((z - this.minZ) / this.cell, 0), this.rows - 1);
    const c = Math.min(Math.floor(gx), this.cols - 2),
      r = Math.min(Math.floor(gz), this.rows - 2);
    const h = this.heights,
      i = r * this.cols + c,
      s = this.cell,
      k = this.heightStep;
    // The base cancels out of the slopes.
    const h00 = h[i] * k,
      h10 = h[i + 1] * k,
      h01 = h[i + this.cols] * k,
      h11 = h[i + this.cols + 1] * k;
    const [dx, dz] = gx - c >= gz - r ? [h10 - h00, h11 - h10] : [h11 - h01, h01 - h00];
    return new V3(-dx / s, 1, -dz / s).normalize();
  }
  /** Land cover byte at the nearest grid point. */
  coverAt(x: number, z: number) {
    const c = Math.round(Math.min(Math.max((x - this.minX) / this.cell, 0), this.cols - 1));
    const r = Math.round(Math.min(Math.max((z - this.minZ) / this.cell, 0), this.rows - 1));
    return this.cover[r * this.cols + c];
  }
}

/** Buckets items by the grid cells their bounding boxes overlap. */
export class Grid<T> {
  private cells = new Map<number, T[]>();
  constructor(readonly size: number) {}
  private key(cx: number, cz: number) {
    return (cx + 32768) * 65536 + (cz + 32768);
  }
  add(item: T, minX: number, minZ: number, maxX: number, maxZ: number) {
    for (let cx = Math.floor(minX / this.size); cx <= Math.floor(maxX / this.size); cx++)
      for (let cz = Math.floor(minZ / this.size); cz <= Math.floor(maxZ / this.size); cz++) {
        const k = this.key(cx, cz);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(item);
      }
  }
  at(x: number, z: number): readonly T[] {
    return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? [];
  }
  /** Items in all cells overlapping the box; may contain duplicates. */
  *near(minX: number, minZ: number, maxX: number, maxZ: number) {
    for (let cx = Math.floor(minX / this.size); cx <= Math.floor(maxX / this.size); cx++)
      for (let cz = Math.floor(minZ / this.size); cz <= Math.floor(maxZ / this.size); cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (list) yield* list;
      }
  }
}

interface Segment {
  edge: Edge;
  i: number;
}

/** Two turns of one deck at least this far apart in height, m, are a ramp passing over itself. */
const storey = 1.5;

export type { Obstacle } from '../physics/world';

/** Lanes for an edge the map has no lane count for: one each way, or as many 3.6 m lanes as fit one way. */
export function defaultLanes(oneway: boolean, width: number): [number, number, number] {
  if (!oneway) return [1, 1, 2];
  const n = Math.max(1, Math.round((width - 1.5) / 3.6));
  return [n, 0, n];
}

/** Builds a graph edge with its cumulative lengths. */
export function buildEdge(
  index: number,
  a: number,
  b: number,
  points: Point[],
  kind: Kind,
  width: number,
  options: { oneway?: boolean; name?: string; unpaved?: boolean; deck?: number[]; lanes?: [number, number, number]; limit?: number } = {},
): Edge {
  const oneway = options.oneway ?? false;
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return {
    index,
    a,
    b,
    kind,
    width,
    points,
    lengths,
    length: lengths[lengths.length - 1],
    oneway,
    lanes: options.lanes ?? defaultLanes(oneway, width),
    limit: options.limit,
    name: options.name ?? '',
    unpaved: Boolean(options.unpaved) || kind === Kind.Track || kind === Kind.Path,
    deck: options.deck,
  };
}

const decode = (flat: number[]) => {
  const out: Point[] = [];
  for (let i = 0; i < flat.length; i += 2) out.push({ x: flat[i] / 10, z: flat[i + 1] / 10 });
  return out;
};

/** A straight walkway at height `y`, `width` wide, from `a` to `b`: a dock out over the water. */
/** What the map needs of the bay's ice (src/gameplay/ice.ts's IceField): where it is, how far to open water, and how high it stands. */
export interface FrozenWater {
  frozen(x: number, z: number): boolean;
  edge(x: number, z: number): number;
  readonly height: number;
}

export interface Dock {
  a: Point;
  b: Point;
  width: number;
  y: number;
  /**
   * Its sides stop vehicles: a marina's, which boats come alongside. The seaplane base's isn't,
   * since the airplanes moored at it reach in over its deck.
   */
  solid?: boolean;
  /** A seaplane base's main dock, from the shore to its fork: its beacon stands beside it (specs/61-airfield-lights.md#beacons). */
  seaplane?: boolean;
}

/**
 * Push-out for an upright cylinder against a dock's side: the deck and its pilings, from the
 * deck down 2.5 m. Null when clear, or when the cylinder is up on the deck.
 */
export function dockContact(d: Dock, x: number, z: number, radius: number, y0: number, y1: number) {
  if (y0 >= d.y - 0.02 || y1 <= d.y - 2.5) return null;
  const dx = d.b.x - d.a.x,
    dz = d.b.z - d.a.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return null;
  return obstacleContact(
    { x: (d.a.x + d.b.x) / 2, z: (d.a.z + d.b.z) / 2, radius: Math.hypot(d.width, length) / 2, height: d.y, box: { hx: d.width / 2, hz: length / 2, yaw: Math.atan2(dx / length, dz / length) } },
    x,
    z,
    radius,
  );
}

/** The highest dock deck at (x, z) no higher than `fromY` + 0.5 m, or null. */
export function dockGround(docks: readonly Dock[], x: number, z: number, fromY: number): number | null {
  let best: number | null = null;
  for (const d of docks) {
    if (d.y > fromY + 0.5) continue;
    const hit = closestOnSegment(x, z, d.a, d.b);
    if (hit.distance <= d.width / 2 && (best === null || d.y > best)) best = d.y;
  }
  return best;
}

/** The building types drawn with a pitched roof unless LiDAR measured it flat (src/world/building-mesh.ts). */
const pitchedTypes = new Set(['house', 'shed', 'garage', 'houseboat']);

/**
 * The roof's height at (x, z), inside the footprint: the eaves on a flat roof; on a pitched
 * one, rising from the eaves at about the drawn pitch (28°, or the measured rise over half
 * the width) up to the ridge. It follows the drawn roof to within about half a meter.
 */
export function roofHeight(b: Building, x: number, z: number) {
  const pitched = b.roof ? b.roof !== 'flat' : pitchedTypes.has(b.type);
  if (!pitched) return b.top;
  let edge = Infinity;
  for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) edge = Math.min(edge, closestOnSegment(x, z, b.ring[j], b.ring[i]).distance);
  const short = Math.min(b.maxX - b.minX, b.maxZ - b.minZ);
  const slope = b.rise !== undefined ? b.rise / Math.max(1, short / 2) : 0.53;
  return b.top + Math.min(b.rise ?? 5, edge * slope);
}

/** Closest point on segment ab to p, with its parameter t and distance. */
export function closestOnSegment(px: number, pz: number, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1)));
  const x = a.x + dx * t,
    z = a.z + dz * t;
  return { t, x, z, distance: Math.hypot(px - x, pz - z) };
}

export function pointInRing(ring: Point[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/**
 * Playgrounds OpenStreetMap names but doesn't outline, with our own outline
 * (specs/23-parks-and-trees.md#parks): Old Mill Park's, in the clearing beside the path the Dipsea takes.
 */
const drawnPlaygrounds: { name: string; ring: Point[] }[] = [
  { name: 'Old Mill Park Playground', ring: [{ x: -428.5, z: 149.5 }, { x: -424, z: 148.5 }, { x: -411, z: 149 }, { x: -406, z: 151 }, { x: -405.5, z: 161 }, { x: -417, z: 160.6 }, { x: -428, z: 160.2 }] },
];

export class MillValley implements PhysicsWorld {
  readonly waterLevel = 0;
  /** The town's snow in winter, cm at a snow share of 1 (0 in summer): the game sets it from the weather (specs/48-seasons.md#how-deep-it-is). */
  snow = 0;
  /** Snow, slush or ice lying on the ground (specs/48-seasons.md#grip): the game sets it in winter. */
  snowAt?: (x: number, z: number, surface: Surface) => Snow | null;
  /** A share of the usual grip by place: the story's goo (specs/22-story.md#the-climb). */
  gripAt?: (x: number, z: number) => number;
  /** Ice over the bay in winter (specs/48-seasons.md#ice), or null: the game sets it. */
  ice: FrozenWater | null = null;

  /** The ice's top at (x, z) for something at `fromY`, or null where there's no ice or it's below it (a swimmer or a boat's hull). */
  private iceTop(x: number, z: number, groundY: number, fromY: number) {
    if (!this.ice || groundY >= this.waterLevel) return null;
    const top = this.waterLevel + this.ice.height;
    return fromY + 0.5 >= top && this.ice.frozen(x, z) ? top : null;
  }

  /**
   * The bay's ice round (x, z) for a hull `radius` across: which way the ice lies at that reach,
   * whether the middle is in it, and which way any open water within the reach (or half a grid
   * cell past it) lies.
   */
  private iceRound(ice: FrozenWater, x: number, z: number, radius: number) {
    const water = (px: number, pz: number) => this.terrain.heightAt(px, pz) < this.waterLevel;
    let sx = 0,
      sz = 0,
      n = 0,
      ox = 0,
      oz = 0,
      open = 0;
    const center = water(x, z) && ice.frozen(x, z);
    // Open water past the reach only matters to a middle in the ice.
    for (const reach of center ? [radius, radius + 5] : [radius])
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = x + Math.cos(a) * reach,
          pz = z + Math.sin(a) * reach;
        if (!water(px, pz)) continue;
        if (!ice.frozen(px, pz)) {
          ox += Math.cos(a);
          oz += Math.sin(a);
          open++;
        } else if (reach === radius) {
          sx += Math.cos(a);
          sz += Math.sin(a);
          n++;
        }
      }
    return { sx, sz, n, ox, oz, open, center };
  }

  /**
   * Whether a hull `radius` across afloat at (x, z) is frozen into the bay's ice: its middle in
   * it, with no open water in reach (specs/48-seasons.md#how-ice-behaves). The ice holds it fast.
   */
  frozenIn(x: number, z: number, radius: number) {
    if (!this.ice) return false;
    const round = this.iceRound(this.ice, x, z, radius);
    return round.center && !round.open;
  }

  /**
   * The ice's edge stops whatever's in the water at it, as a shore does: boats bump off it and
   * swimmers can't climb out onto it. Something whose middle is in the ice goes back out the way
   * the open water lies, by no more than its width; with none in reach it's frozen in, and
   * isn't pushed at all (pushed its whole way out, it was thrown into the shore and the sky).
   */
  private iceContact(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
    const ice = this.ice;
    if (!ice || y0 >= this.waterLevel + ice.height || y1 <= this.waterLevel - 0.3) return null;
    const { sx, sz, n, ox, oz, open, center } = this.iceRound(ice, x, z, radius);
    if (center) {
      if (!open) return null;
      // Open water on opposite sides at once (across a narrow lead) points no one way: away from the ice then.
      let nx = ox,
        nz = oz;
      if (Math.hypot(nx, nz) < 0.5) {
        nx = -sx;
        nz = -sz;
      }
      const l = Math.hypot(nx, nz);
      if (l < 1e-6) return null;
      return { nx: nx / l, nz: nz / l, depth: Math.min(ice.edge(x, z) + radius, 2 * radius) };
    }
    if (!n) return null;
    const l = Math.hypot(sx, sz) || 1;
    return { nx: -sx / l, nz: -sz / l, depth: radius * Math.min(1, n / 4) * 0.5 };
  }
  /** How wet the ground is from rain, 0 to 1: the game sets it from the weather. */
  wetness = 0;
  readonly nodes: Point[];
  readonly edges: Edge[];
  readonly buildings: Building[];
  readonly pools: Point[][];
  /** The height of each pool's (or pond's) water surface. */
  readonly poolLevels: number[];
  readonly streams: Point[][];
  readonly race: Point[];
  readonly places: MapJson['places'] & { airstrips: NonNullable<MapJson['places']['airstrips']> };
  /** Real traffic signals and stop signs from OpenStreetMap. */
  readonly controls: { signals: number[]; stops: number[] };
  /** Schools, shops and landmarks from OpenStreetMap. */
  readonly pois: { kind: string; name: string; x: number; z: number }[];
  /** The main airfield, on Richardson Bay. */
  readonly airfield: Airfield;
  /** Every airfield, the main one first. */
  readonly airfields: Airfield[];
  /** Low walls along Shore Drive's seaward side (specs/03-mill-valley-map.md#made-up-roads): points with their tops. */
  readonly seawalls: { x: number; z: number; top: number }[][];
  /** The lighthouse's level pad above Duxbury Point, if the map has it. */
  readonly lighthouse: { name: string; x: number; z: number; y: number; radius: number } | null;
  /** Stretches of the race course that are mud: [start, end] distances along it. */
  mud: [number, number][] = [];
  /** Pitches, playgrounds, park areas and their mapped furniture. */
  readonly parks: ParkData;
  /** Trees measured in the LiDAR scan, if the map has them. */
  trees: ScannedTrees | null = null;
  /** Hero Headquarters' floors and walls, if the map was built with its earthworks. */
  hq: HeroHQ | null = null;
  /** Gardner Lookout on the East Peak and its hang-glider launches, if the map has the peak. */
  lookout: Lookout | null = null;
  /** Mayor's Lookout's hang-glider launch (specs/43-flight-challenges.md#more-launches). */
  mayorsLaunch: Launch | null = null;
  /** Every cleared hang-glider launch: Gardner Lookout's two and Mayor's Lookout's. */
  launches: Launch[] = [];
  /** The stable at the foot of Horse Hill (specs/44-horses.md), if the map reaches it. */
  stable: Stable | null = null;
  /** Mesozoic Mountain on Angel Island (specs/45-mesozoic-mountain.md), if the map reaches it. */
  mesozoic: MesozoicPark | null = null;
  /** The concrete arch over the former Alpine Dam inlet, if present. */
  readonly inletArch;
  /** The circuit and grounds on maps with the Phoenix Ridge junction. */
  lagunitas: Lagunitas | null = null;
  /** Muir Woods' entrance, boardwalk, hollow redwood and logs (specs/55-muir-woods.md), if the map reaches it. */
  muirWoods: MuirWoods | null = null;
  /** Docks out over the water (the seaplane base's), walkable at their deck height. */
  docks: Dock[] = [];
  /** Extra obstacles such as tree trunks, provided by the scenery. */
  obstacles: (x: number, z: number, radius: number) => Obstacle[] = () => [];
  private roads = new Grid<Segment>(40);
  private decks = new Grid<Segment>(40);
  private rails = new Grid<Rail>(40);
  private railsByEdge = new Map<Edge, Rail[]>();
  private piersByEdge = new Map<Edge, Pier[]>();
  private spirals: Map<Edge, SpiralColumn[]> | undefined;
  /** Nodes where a deck ends with no other deck going on. */
  private openDeckEnds = new Set<number>();
  private blocks = new Grid<Building>(40);
  private raceGrid = new Grid<number>(40);
  readonly raceLengths: number[] = [];

  constructor(
    readonly terrain: Terrain,
    json: MapJson,
  ) {
    this.nodes = decode(json.nodes);
    const parks = json.parks;
    this.parks = {
      pitches: (parks?.pitches ?? []).map((p) => ({ sport: p.s, ring: decode(p.p) })),
      playgrounds: [...(parks?.playgrounds ?? []).map((p) => ({ name: p.n, ring: decode(p.p) })), ...drawnPlaygrounds.filter((g) => json.pois?.some((p) => p.n === g.name))],
      areas: (parks?.areas ?? []).map((p) => ({ name: p.n, ring: decode(p.p) })),
      items: (parks?.items ?? []).map((i) => ({ kind: i.k, x: i.x / 10, z: i.z / 10 })),
    };
    this.edges = json.edges.map((e, index) =>
      buildEdge(index, e.a, e.b, [this.nodes[e.a], ...decode(e.p), this.nodes[e.b]], e.k as Kind, e.w / 10, {
        oneway: Boolean(e.o),
        name: e.n,
        unpaved: Boolean(e.u),
        deck: e.d?.map((v) => v / 100),
        lanes: e.l,
        limit: e.s === undefined ? undefined : e.s / 10,
      }),
    );
    for (const ridge of this.edges) {
      if (ridge.name !== 'Phoenix Ridge Road') continue;
      const index = ridge.points.findIndex(p => p.x === -3612.7 && p.z === -4331.9);
      if (index <= 0 || index === ridge.points.length - 1) continue;
      this.lagunitas = new Lagunitas(terrain, this.edges, this.nodes, ridge, index);
      break;
    }
    fitDecks(this.edges, (x, z) => terrain.heightAt(x, z));
    this.inletArch = inletArch(this.edges, terrain);
    const decksAt = new Map<number, number>();
    for (const e of this.edges) if (e.deck) for (const n of [e.a, e.b]) decksAt.set(n, (decksAt.get(n) ?? 0) + 1);
    for (const [n, count] of decksAt) if (count === 1) this.openDeckEnds.add(n);
    for (const rail of bridgeRails(this.edges)) {
      const r = rail.half + 0.5;
      this.rails.add(rail, Math.min(rail.ax, rail.bx) - r, Math.min(rail.az, rail.bz) - r, Math.max(rail.ax, rail.bx) + r, Math.max(rail.az, rail.bz) + r);
      let list = this.railsByEdge.get(rail.edge);
      if (!list) this.railsByEdge.set(rail.edge, (list = []));
      list.push(rail);
    }
    for (const edge of this.edges) {
      for (let i = 1; i < edge.points.length; i++) {
        const a = edge.points[i - 1],
          b = edge.points[i],
          r = (edge.deck ? deckHalf(edge) : edge.width / 2) + 1;
        const grid = edge.deck ? this.decks : this.roads;
        grid.add({ edge, i }, Math.min(a.x, b.x) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.z, b.z) + r);
      }
    }
    const footprint = (b: MapJson['buildings'][number], ring: Point[]) => {
      let base = Infinity,
        high = -Infinity;
      for (const p of ring) {
        const h = terrain.heightAt(p.x, p.z);
        base = Math.min(base, h);
        high = Math.max(high, h);
      }
      const xs = ring.map((p) => p.x),
        zs = ring.map((p) => p.z);
      const building: Building = {
        ring,
        type: json.buildingTypes[b.t] ?? 'house',
        height: b.h / 10,
        base: Math.max(base, json.buildingTypes[b.t] === 'houseboat' ? -0.3 : -Infinity) - 0.3,
        top: Math.max(high, json.buildingTypes[b.t] === 'houseboat' ? 0.2 : -Infinity) + b.h / 10,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minZ: Math.min(...zs),
        maxZ: Math.max(...zs),
        ...(b.m ? { measured: true } : {}),
        ...(b.r !== undefined ? { rise: b.r / 10 } : {}),
        ...(b.s ? { roof: (['flat', 'gable', 'hip'] as const)[b.s - 1], ridge: ((b.d ?? 0) * Math.PI) / 180 } : {}),
      };
      this.blocks.add(building, building.minX, building.minZ, building.maxX, building.maxZ);
      return building;
    };
    // On Mesozoic Mountain, buildings give way to the roads you can drive (specs/45-mesozoic-mountain.md#the-island).
    const drivable = (e: Edge) => (e.kind <= Kind.Track || e.kind === Kind.Link) && !e.deck;
    this.buildings = json.buildings.flatMap((b) => {
      const ring = decode(b.p);
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
      for (const p of ring) (minX = Math.min(minX, p.x)), (maxX = Math.max(maxX, p.x)), (minZ = Math.min(minZ, p.z)), (maxZ = Math.max(maxZ, p.z));
      if (carWashes.some(s => s.x >= minX && s.x <= maxX && s.z >= minZ && s.z <= maxZ && pointInRing(ring, s.x, s.z))) return [];
      if (!onIsland((minX + maxX) / 2, (minZ + maxZ) / 2)) return [footprint(b, ring)];
      const roads: RoadStretch[] = [];
      const seen = new Set<string>();
      for (const { edge, i } of this.roads.near(minX - 12, minZ - 12, maxX + 12, maxZ + 12)) {
        const key = `${edge.index}:${i}`;
        if (seen.has(key) || !drivable(edge)) continue;
        seen.add(key);
        roads.push({ a: edge.points[i - 1], b: edge.points[i], half: edge.width / 2 });
      }
      return clearOfRoads(ring, roads).map((piece) => footprint(b, piece));
    });
    this.pools = json.pools.map(decode);
    this.poolLevels = this.pools.map((ring, i) =>
      json.poolLevels?.[i] !== undefined ? json.poolLevels[i] / 100 : Math.max(...ring.map((p) => terrain.heightAt(p.x, p.z))) + 0.14,
    );
    this.streams = json.streams.map(decode);
    this.race = decode(json.race);
    this.raceLengths.push(0);
    for (let i = 1; i < this.race.length; i++) {
      const a = this.race[i - 1],
        b = this.race[i];
      this.raceLengths.push(this.raceLengths[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
      this.raceGrid.add(i, Math.min(a.x, b.x) - 8, Math.min(a.z, b.z) - 8, Math.max(a.x, b.x) + 8, Math.max(a.z, b.z) + 8);
    }
    this.places = { ...json.places, airstrips: json.places.airstrips ?? [] };
    this.controls = json.controls ?? { signals: [], stops: [] };
    this.pois = (json.pois ?? []).map((p) => ({ kind: p.k, name: p.n, x: p.x / 10, z: p.z / 10 }));
    const field = (f: MapJson['airfield'] & { name?: string; grade?: number; military?: boolean; grounds?: number[] }): Airfield => {
      const line = decode(f.centerline);
      const [a, b] = line;
      const apron = decode(f.apron);
      const elevation = f.elevation / 10,
        grade = (f.grade ?? 0) / 1e5;
      // The apron's level: the runway's height beside the apron's middle.
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const cx = apron.reduce((t, p) => t + p.x, 0) / (apron.length || 1),
        cz = apron.reduce((t, p) => t + p.z, 0) / (apron.length || 1);
      const along = ((cx - (a.x + b.x) / 2) * (b.x - a.x) + (cz - (a.z + b.z) / 2) * (b.z - a.z)) / length;
      return {
        name: f.name ?? 'Richardson Bay Airfield',
        centerline: [a, b],
        width: f.width / 10,
        elevation,
        apronElevation: elevation + grade * along,
        grade,
        apron,
        taxiways: f.taxiways.map(decode),
        ...(f.military && { military: true }),
        ...(f.grounds && { grounds: decode(f.grounds) }),
      };
    };
    this.airfields = (json.airfields ?? [json.airfield]).map(field);
    this.airfield = this.airfields[0];
    if (this.airfield.name === 'Richardson Bay Airfield' && this.airfield.apron.length === 4) {
      const plan = richardsonBay(this.airfield);
      this.airfield.richardson = plan;
      this.places.aircraft = [plan.cessna, plan.jet, plan.secondJet];
    }
    this.seawalls = (json.seawalls ?? []).map((w) => decode(w.p).map((p, i) => ({ ...p, top: w.t[i] / 100 })));
    const l = json.lighthouse;
    this.lighthouse = l ? { name: l.n, x: l.x / 10, z: l.z / 10, y: l.y / 100, radius: l.r / 10 } : null;
  }

  /** The road segment under (x, z), if any. Higher road classes win. */
  roadAt(x: number, z: number): Edge | undefined {
    let best: Edge | undefined;
    for (const { edge, i } of this.roads.at(x, z)) {
      const hit = closestOnSegment(x, z, edge.points[i - 1], edge.points[i]);
      if (hit.distance <= edge.width / 2 && (!best || edge.kind < best.kind)) best = edge;
    }
    return best;
  }

  /**
   * Whether (x, z) is within `margin` of a bridge deck, sidewalks and shoulders included: on it or
   * on the ground beneath it. `roadAt` leaves bridges out, so this is how to keep things off them.
   */
  onDeck(x: number, z: number, margin = 0): boolean {
    for (const { edge, i } of this.decks.near(x - margin, z - margin, x + margin, z + margin))
      if (closestOnSegment(x, z, edge.points[i - 1], edge.points[i]).distance < deckHalf(edge) + margin) return true;
    return false;
  }

  /** The name of the road or trail nearest (x, z), within `radius`, if any has one. */
  nameNear(x: number, z: number, radius: number): string | undefined {
    let name: string | undefined,
      bestD = radius;
    for (const { edge, i } of this.roads.near(x - radius, z - radius, x + radius, z + radius)) {
      const d = Math.hypot(edge.points[i].x - x, edge.points[i].z - z);
      if (edge.name && d < bestD) (name = edge.name), (bestD = d);
    }
    return name;
  }

  /** The closest point on a street (not a trail or path) within `radius` of (x, z), if any. */
  streetNear(x: number, z: number, radius: number): Point | undefined {
    let best: Point | undefined,
      bestD = radius;
    for (const { edge, i } of this.roads.near(x - radius, z - radius, x + radius, z + radius)) {
      if (edge.kind > Kind.Service && edge.kind !== Kind.Link) continue;
      const a = edge.points[i - 1],
        b = edge.points[i];
      const hit = closestOnSegment(x, z, a, b);
      if (hit.distance < bestD) {
        bestD = hit.distance;
        best = { x: hit.x, z: hit.z };
      }
    }
    return best;
  }

  /** Distance along the race course if (x, z) is on it, within `margin` of the centerline. */
  raceDistance(x: number, z: number, margin = 6): number | undefined {
    let best: number | undefined,
      bestD = margin;
    for (const i of this.raceGrid.at(x, z)) {
      const hit = closestOnSegment(x, z, this.race[i - 1], this.race[i]);
      if (hit.distance <= bestD) {
        bestD = hit.distance;
        best = this.raceLengths[i - 1] + hit.t * (this.raceLengths[i] - this.raceLengths[i - 1]);
      }
    }
    return best;
  }

  surfaceAt(x: number, z: number, y: number): Surface {
    if (y < this.waterLevel - 0.05) return 'water';
    if (this.mud.length) {
      const d = this.raceDistance(x, z);
      if (d !== undefined && this.mud.some(([a, b]) => d >= a && d <= b)) return 'mud';
    }
    const road = this.roadAt(x, z);
    if (road) return road.unpaved ? 'dirt' : 'pavement';
    switch (this.terrain.coverAt(x, z) & 15) {
      case Cover.wetland:
        return 'mud';
      case Cover.sand:
        return 'sand';
      case Cover.rock:
        return 'dirt';
      case Cover.water:
        return 'water';
      default:
        return 'grass';
    }
  }

  ground(x: number, z: number, fromY: number): GroundHit {
    const track = this.lagunitas?.ground(x, z, fromY);
    if (track) return track;
    const hit = this.baseGround(x, z, fromY);
    const hq = this.hq?.ground(x, z, fromY);
    const best = hq && hq.y > hit.y ? hq : hit;
    const woods = this.muirWoods?.ground(x, z, fromY);
    return woods && woods.y > best.y ? woods : best;
  }

  private baseGround(x: number, z: number, fromY: number): GroundHit {
    let y = this.terrain.heightAt(x, z);
    // Each bridge's height where it's nearest (a humped deck's points are close together, so
    // its other pieces within reach are farther along, at other heights); then the highest
    // bridge, of those crossing here, at or below `fromY`. A spiral ramp passes over itself:
    // turns a story apart count as bridges of their own.
    let nearest: { edge: Edge; distance: number; h: number; a: Point; b: Point; rise: number; past: boolean; off: boolean }[] | undefined;
    for (const { edge, i } of this.decks.at(x, z)) {
      const a = edge.points[i - 1],
        b = edge.points[i];
      const hit = closestOnSegment(x, z, a, b);
      // Past a bridge's open end the road runs on over the ground: the deck stops there, rather than
      // holding up a level slab half its width long over a road that slopes away.
      const end = i === 1 && hit.t <= 0 && this.openDeckEnds.has(edge.a) ? a : i === edge.points.length - 1 && hit.t >= 1 && this.openDeckEnds.has(edge.b) ? b : null;
      const off = end !== null && Math.abs((x - end.x) * (b.x - a.x) + (z - end.z) * (b.z - a.z)) > 0.5 * Math.hypot(b.x - a.x, b.z - a.z);
      // Beside that end only the road's own width reaches: no sidewalk or curb runs on past it.
      const offEnd = this.pastOpenEnd(edge, x, z);
      if (hit.distance > (offEnd ? edge.width / 2 : deckHalf(edge)) + 0.3) continue;
      const rise = edge.deck![i] - edge.deck![i - 1];
      // Up on the curb on a sidewalk.
      const h = edge.deck![i - 1] + rise * hit.t + (offEnd ? 0 : curbAt(edge, hit.distance));
      nearest ??= [];
      const past = (i === 1 && hit.t <= 0) || (i === edge.points.length - 1 && hit.t >= 1);
      const best = nearest.find((d) => d.edge === edge && Math.abs(d.h - h) < storey);
      if (!best) nearest.push({ edge, distance: hit.distance, h, a, b, rise, past, off });
      else if (hit.distance < best.distance) Object.assign(best, { distance: hit.distance, h, a, b, rise, past, off });
    }
    // Just past the end of one piece, the next one it joins is the deck: the first's height there
    // is its end's, a step up before you reach a joint on a slope. The same once you're off the
    // bridge past the end of a short last piece.
    if (nearest && nearest.length > 1) {
      const all = nearest;
      nearest = all.filter(
        (d) => !d.past || !all.some((o) => (!o.past || o.off) && o.edge !== d.edge && Math.abs(o.h - d.h) < storey && (o.edge.a === d.edge.a || o.edge.a === d.edge.b || o.edge.b === d.edge.a || o.edge.b === d.edge.b)),
      );
    }
    let deck: { h: number; a: Point; b: Point; rise: number } | undefined;
    if (nearest) for (const d of nearest) if (!d.off && d.h <= fromY + 0.5 && d.h > y && (deck === undefined || d.h > deck.h)) deck = d;
    if (deck !== undefined) {
      // Tilted with the deck along the road, so a bridge's ramp is a climb like any hill.
      const dx = deck.b.x - deck.a.x,
        dz = deck.b.z - deck.a.z;
      const run = dx * dx + dz * dz || 1;
      return { y: deck.h, normal: new V3((-deck.rise * dx) / run, 1, (-deck.rise * dz) / run).normalize(), surface: 'pavement' };
    }
    const dock = this.docks.length ? dockGround(this.docks, x, z, fromY) : null;
    if (dock !== null && dock > y) return { y: dock, normal: new V3(0, 1, 0), surface: 'pavement' };
    const ice = this.iceTop(x, z, y, fromY);
    if (ice !== null) return { y: ice, normal: new V3(0, 1, 0), surface: 'ice' };
    const apron = this.onApron(x, z) || washMargin(x, z) >= 0;
    return { y: y + this.roadRaise(x, z, apron), normal: this.terrain.normalAt(x, z), surface: apron ? 'pavement' : this.surfaceAt(x, z, y) };
  }

  private onApron(x: number, z: number) {
    return this.airfields.some(field =>
      field.apron.length > 2 && field.apron.some(p => Math.abs(x - p.x) < 1000 && Math.abs(z - p.z) < 1000) && onApronPavement(field, x, z));
  }

  /** The drawn road's height above the terrain here, easing to 0 just past the road's edge. */
  roadRaise(x: number, z: number, apron = this.onApron(x, z)) {
    const edgeDistance = washMargin(x, z);
    let raise = edgeDistance >= -1 ? washLift * Math.min(1, 1 + edgeDistance) : apron ? apronLift : 0;
    for (const { edge, i } of this.roads.at(x, z)) {
      const lift = roadLift[edge.kind] ?? 0;
      if (lift <= raise) continue;
      const hit = closestOnSegment(x, z, edge.points[i - 1], edge.points[i]);
      const outside = hit.distance - edge.width / 2;
      if (outside >= rampWidth) continue;
      raise = Math.max(raise, outside <= 0 ? lift : lift * (1 - outside / rampWidth));
    }
    return raise;
  }

  /** The lowest underside over (x, z) at or above `fromY`: the ridge underpass, pit garages and Hero Headquarters. Infinity elsewhere. */
  ceiling(x: number, z: number, fromY: number): number {
    return Math.min(this.hq?.ceiling(x, z, fromY) ?? Infinity, this.lagunitas?.ceiling(x, z, fromY) ?? Infinity);
  }

  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
    let best: Contact | null = this.iceContact(x, z, radius, y0, y1);
    const arch = this.inletArch && archContact(this.inletArch, x, z, radius, y0, y1);
    if (arch && (!best || arch.depth > best.depth)) best = arch;
    const wall = this.lagunitas?.solid(x, z, radius, y0, y1);
    if (wall && (!best || wall.depth > best.depth)) best = wall;
    const hq = this.hq?.solid(x, z, radius, y0, y1);
    if (hq && (!best || hq.depth > best.depth)) best = hq;
    const seen = new Set<Building>();
    for (const b of this.blocks.near(x - radius, z - radius, x + radius, z + radius)) {
      if (seen.has(b)) continue;
      seen.add(b);
      if (y0 >= b.top || y1 <= b.base) continue;
      if (x + radius < b.minX || x - radius > b.maxX || z + radius < b.minZ || z - radius > b.maxZ) continue;
      const inside = pointInRing(b.ring, x, z);
      let nearest = Infinity,
        px = 0,
        pz = 0;
      for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) {
        const hit = closestOnSegment(x, z, b.ring[j], b.ring[i]);
        if (hit.distance < nearest) {
          nearest = hit.distance;
          px = hit.x;
          pz = hit.z;
        }
      }
      if (!inside && nearest >= radius) continue;
      let nx = (x - px) / (nearest || 1),
        nz = (z - pz) / (nearest || 1);
      if (inside) {
        nx = -nx;
        nz = -nz;
      }
      if (nearest < 1e-9) {
        // Exactly on the wall: push away from the footprint's center.
        const cx = (b.minX + b.maxX) / 2,
          cz = (b.minZ + b.maxZ) / 2;
        const l = Math.hypot(x - cx, z - cz) || 1;
        nx = (x - cx) / l;
        nz = (z - cz) / l;
      }
      const depth = inside ? nearest + radius : radius - nearest;
      if (!best || depth > best.depth) best = { nx, nz, depth };
    }
    // Bridge railings.
    for (const rail of this.rails.near(x - radius, z - radius, x + radius, z + radius)) {
      const contact = railContact(rail, x, z, radius, y0, y1);
      if (contact && (!best || contact.depth > best.depth)) best = contact;
    }
    for (const o of this.obstacles(x, z, radius)) {
      if (!obstacleSpans(o, y0, y1)) continue;
      const contact = obstacleContact(o, x, z, radius);
      if (contact && (!best || contact.depth > best.depth)) best = contact;
    }
    // Docks: their sides stop a boat alongside; you walk on top of them.
    for (const d of this.docks) {
      if (!d.solid) continue;
      const contact = dockContact(d, x, z, radius, y0, y1);
      if (contact && (!best || contact.depth > best.depth)) best = contact;
    }
    return best;
  }

  /**
   * The highest roof over (x, z) no higher than `fromY` + 0.5 m, or null: for people on foot,
   * so a parachute (or a superhero) lands on top of a building rather than inside it.
   */
  roof(x: number, z: number, fromY: number): number | null {
    let best: number | null = null;
    for (const b of this.blocks.near(x, z, x, z)) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || b.top > fromY + 0.5) continue;
      if (!pointInRing(b.ring, x, z)) continue;
      const y = roofHeight(b, x, z);
      if (y <= fromY + 0.5 && (best === null || y > best)) best = y;
    }
    return best;
  }

  /** Whether (x, z) lies beyond one of a deck's open ends (past the line square across its end). */
  private pastOpenEnd(edge: Edge, x: number, z: number) {
    const n = edge.points.length;
    const beyond = (end: Point, next: Point) => (x - end.x) * (next.x - end.x) + (z - end.z) * (next.z - end.z) < 0;
    return (this.openDeckEnds.has(edge.a) && beyond(edge.points[0], edge.points[1])) || (this.openDeckEnds.has(edge.b) && beyond(edge.points[n - 1], edge.points[n - 2]));
  }

  /** A bridge deck's railings along `edge` (none off bridges). */
  railsOf(edge: Edge): readonly Rail[] {
    return this.railsByEdge.get(edge) ?? [];
  }

  /** The piers under `edge`'s deck (none off bridges), clear of the roads and decks below it. */
  piersOf(edge: Edge): readonly Pier[] {
    let piers = this.piersByEdge.get(edge);
    if (!piers) {
      const near = (x: number, z: number, reach: number) => [...this.roads.near(x - reach, z - reach, x + reach, z + reach), ...this.decks.near(x - reach, z - reach, x + reach, z + reach)].filter((s) => s.edge !== edge);
      piers = bridgePiers(edge, near, (x, z) => this.terrain.heightAt(x, z));
      const arch = this.inletArch;
      if (arch?.edge === edge) piers = piers.filter(p => p.along < arch.first || p.along > arch.last);
      this.piersByEdge.set(edge, piers);
    }
    return piers;
  }

  /** The columns of the spiral ramps drawn with `edge`. */
  spiralsOf(edge: Edge): readonly SpiralColumn[] {
    this.spirals ??= spiralColumns(this.edges);
    return this.spirals.get(edge) ?? [];
  }

  /** True when (x, z) is inside a building footprint or within `margin` of one. */
  buildingNear(x: number, z: number, margin: number) {
    for (const b of this.blocks.near(x - margin, z - margin, x + margin, z + margin)) {
      if (x + margin < b.minX || x - margin > b.maxX || z + margin < b.minZ || z - margin > b.maxZ) continue;
      if (pointInRing(b.ring, x, z)) return true;
      for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++)
        if (closestOnSegment(x, z, b.ring[j], b.ring[i]).distance < margin) return true;
    }
    return false;
  }

  /** Point and heading at a distance along an edge, measured from its `a` end. */
  along(edge: Edge, distance: number) {
    const d = Math.max(0, Math.min(edge.length, distance));
    let i = 1;
    while (i < edge.lengths.length - 1 && edge.lengths[i] < d) i++;
    const a = edge.points[i - 1],
      b = edge.points[i];
    const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
    const t = (d - edge.lengths[i - 1]) / span;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / span, dz: (b.z - a.z) / span };
  }

  /** Point and direction at a distance along the race course. */
  raceAt(distance: number) {
    const L = this.raceLengths;
    let i = 1;
    while (i < L.length - 1 && L[i] < distance) i++;
    const a = this.race[i - 1],
      b = this.race[i];
    const span = L[i] - L[i - 1] || 1;
    const t = Math.max(0, Math.min(1, (distance - L[i - 1]) / span));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / span, dz: (b.z - a.z) / span };
  }

  get raceLength() {
    return this.raceLengths[this.raceLengths.length - 1];
  }

  /** True on any runway's surface. */
  onRunway(x: number, z: number) {
    return this.airfields.some((f) => {
      const hit = closestOnSegment(x, z, f.centerline[0], f.centerline[1]);
      return hit.distance <= f.width / 2 && hit.t > 0 && hit.t < 1;
    });
  }

  /** The airfield whose runway is nearest (x, z). */
  nearestAirfield(x: number, z: number) {
    let best = this.airfield,
      bestD = Infinity;
    for (const f of this.airfields) {
      const d = closestOnSegment(x, z, f.centerline[0], f.centerline[1]).distance;
      if (d < bestD) (best = f), (bestD = d);
    }
    return best;
  }
}

export function parseMap(json: MapJson, binary: ArrayBuffer) {
  const { cols, rows, minX, minZ, cell, heightBase = 0, heightStep } = json.terrain;
  // The map's 16-bit steps stay as they are (copied, so the file's buffer can go); an older
  // file's decimeters become meters.
  let terrain: Terrain;
  const cover = new Uint8Array(binary, cols * rows * 2, cols * rows).slice();
  if (heightStep) {
    terrain = new Terrain(minX, minZ, cols, rows, cell, new Uint16Array(binary, 0, cols * rows).slice(), cover, heightBase, heightStep);
  } else {
    const raw = new Int16Array(binary, 0, cols * rows);
    terrain = new Terrain(minX, minZ, cols, rows, cell, Float32Array.from(raw, (v) => v / 10), cover);
  }
  const world = new MillValley(terrain, json);
  if (json.trees && binary.byteLength >= json.trees.offset + json.trees.count * 8) {
    const { offset, count, kinds } = json.trees;
    const view = new DataView(binary, offset, count * 8);
    const trees: ScannedTrees = {
      count,
      kinds,
      x: new Float32Array(count),
      z: new Float32Array(count),
      h: new Float32Array(count),
      crown: new Float32Array(count),
      kind: new Uint8Array(count),
    };
    for (let i = 0; i < count; i++) {
      const o = i * 8;
      // Eighths of a meter from the corner: 16 bits, plus 4 more each in the last byte.
      const high = view.getUint8(o + 7);
      trees.x[i] = minX + (view.getUint16(o, true) + (high & 15) * 65536) / 8;
      trees.z[i] = minZ + (view.getUint16(o + 2, true) + (high >> 4) * 65536) / 8;
      trees.h[i] = view.getUint8(o + 4) / 3;
      trees.crown[i] = view.getUint8(o + 5) / 10;
      trees.kind[i] = view.getUint8(o + 6);
    }
    world.trees = withLandmarkTrees(trees);
  }
  const course = world.lagunitas;
  if (course && world.trees) world.trees = withoutTrees(world.trees, (x, z, i) => course.nearby(x, z) && (course.clears(x, z) || course.obstructs(scannedTree(world, i))));
  world.lookout = gardnerLookout(world);
  world.mayorsLaunch = mayorsLaunch(world);
  const launches = (world.launches = [...(world.lookout ? [world.lookout.east, world.lookout.west] : []), ...(world.mayorsLaunch ? [world.mayorsLaunch] : [])]);
  if (launches.length && world.trees) world.trees = withoutTrees(world.trees, (x, z) => onLaunch(launches, x, z) || onSummit(world.lookout, x, z));
  // The scan took the stable's barns for trees: none grow in its yard.
  const stable = (world.stable = horseHillStable(world));
  if (stable && world.trees) world.trees = withoutTrees(world.trees, (x, z) => inStableYard(stable, x, z));
  // And the park's fences and gate stand clear of them.
  const park = (world.mesozoic = mesozoicMountain(world));
  if (park && world.trees) world.trees = withoutTrees(world.trees, (x, z) => inParkClearing(park, x, z));
  // Hero Headquarters, where the map has its earthworks: none grow on its site or by its footings.
  if (json.hq) {
    const hq = (world.hq = new HeroHQ(json.hq, (x, z) => terrain.heightAt(x, z)));
    if (world.trees) world.trees = withoutTrees(world.trees, (x, z) => hq.clears(x, z));
  }
  // Muir Woods: the canyon's redwoods grown taller first, so the site sees them as they'll stand;
  // then the hollow giant is drawn by itself, nothing grows on the arch, kiosk or slice, and more
  // redwoods are planted in the gaps (specs/55-muir-woods.md#the-place).
  const woods = (world.muirWoods = muirWoods(world, (trees) => stretchGiants(world, trees)));
  if (woods && world.trees) world.trees = woods.plant(withoutTrees(world.trees, (x, z) => woods.clears(x, z)));
  return world;
}

/**
 * Trees the scan got wrong, set right by hand: each replaces any scanned tree within `replaces` m.
 * Lytton Square's divider holds tall coast redwoods; the scan took two of them for shorter
 * eucalyptus and missed a third (specs/48-seasons.md#lytton-squares-redwoods).
 */
export const landmarkTrees = [
  { x: -5, z: 7, h: 38, kind: 'redwood', replaces: 3 },
  { x: -11.5, z: 12, h: 34, kind: 'redwood', replaces: 3 },
  { x: -15.5, z: 15.5, h: 30, kind: 'redwood', replaces: 3 },
] as const;

function withLandmarkTrees(trees: ScannedTrees): ScannedTrees {
  const kinds = landmarkTrees.map((l) => trees.kinds.indexOf(l.kind));
  if (kinds.some((k) => k < 0)) return trees;
  // Each landmark takes the place of the first scanned tree it replaces, so every other tree keeps
  // its index (and the order it's drawn in); the rest it replaces are dropped, and one with none
  // to replace is added at the end.
  const takes = landmarkTrees.map(() => -1);
  const dropped = new Set<number>();
  for (let i = 0; i < trees.count; i++)
    landmarkTrees.forEach((l, k) => {
      if (Math.hypot(trees.x[i] - l.x, trees.z[i] - l.z) >= l.replaces) return;
      if (takes[k] < 0 && !takes.includes(i)) takes[k] = i;
      else if (!takes.includes(i)) dropped.add(i);
    });
  const added = takes.filter((t) => t < 0).length;
  const count = trees.count - dropped.size + added;
  const out: ScannedTrees = {
    count,
    kinds: trees.kinds,
    x: new Float32Array(count),
    z: new Float32Array(count),
    h: new Float32Array(count),
    crown: new Float32Array(count),
    kind: new Uint8Array(count),
  };
  const at = new Map<number, number>();
  let n = 0;
  for (let i = 0; i < trees.count; i++) {
    if (dropped.has(i)) continue;
    at.set(i, n);
    out.x[n] = trees.x[i];
    out.z[n] = trees.z[i];
    out.h[n] = trees.h[i];
    out.crown[n] = trees.crown[i];
    out.kind[n] = trees.kind[i];
    n++;
  }
  landmarkTrees.forEach((l, k) => {
    const m = takes[k] >= 0 ? at.get(takes[k])! : n++;
    out.x[m] = l.x;
    out.z[m] = l.z;
    out.h[m] = l.h;
    // A redwood's crown is narrow for its height: in the divider, narrower still.
    out.crown[m] = l.h * 0.14;
    out.kind[m] = kinds[k];
  });
  return out;
}

/** The scanned trees, less those where `cleared` says none grow (the hang-glider launches, the stable yard). */
function withoutTrees(trees: ScannedTrees, cleared: (x: number, z: number, i: number) => boolean): ScannedTrees {
  const keep: number[] = [];
  for (let i = 0; i < trees.count; i++) if (!cleared(trees.x[i], trees.z[i], i)) keep.push(i);
  if (keep.length === trees.count) return trees;
  const pick = <T extends Float32Array | Uint8Array>(from: T, make: (n: number) => T) => {
    const out = make(keep.length);
    keep.forEach((i, k) => (out[k] = from[i]));
    return out;
  };
  return {
    count: keep.length,
    kinds: trees.kinds,
    x: pick(trees.x, (n) => new Float32Array(n)),
    z: pick(trees.z, (n) => new Float32Array(n)),
    h: pick(trees.h, (n) => new Float32Array(n)),
    crown: pick(trees.crown, (n) => new Float32Array(n)),
    kind: pick(trees.kind, (n) => new Uint8Array(n)),
  };
}

/** The map's JSON and packed terrain, in bytes, and a hash of both: put in by vite.config.ts. */
declare const __MAP_BYTES__: [number, number];
declare const __MAP_VERSION__: string;
/** The version of the map this code was built with. */
// Outside a Vite build (Node loading the module for a test runner) there's none.
export const mapVersion = typeof __MAP_VERSION__ === 'string' ? __MAP_VERSION__ : '';

/**
 * Downloads the map and reads it. `progress` hears the bytes received so far of both files, and
 * their total (0 if a file turns out another size than expected); `read` is called between the download and
 * reading it, so the page can say so.
 */
export async function loadMap(base: string, progress?: (received: number, total: number) => void, read?: () => Promise<void>, strict = !import.meta.env.DEV) {
  const received = [0, 0],
    // As the build saw them; the server may not say (GitHub Pages compresses both on the way).
    sizes = [...__MAP_BYTES__];
  // No total once a file turns out to be another size (a cached copy from before a deploy).
  const report = () => progress?.(received[0] + received[1], sizes[0] && sizes[1] ? sizes[0] + sizes[1] : 0);
  /** A file's bytes, read as they come so progress can be told. */
  const download = async (url: string, i: number, what: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(what + ': ' + r.status);
    if (!r.body || !progress) return new Uint8Array(await r.arrayBuffer());
    const reader = r.body.getReader();
    // Straight into one buffer of the expected size, so the map isn't held twice (the iPads are
    // short of memory); in pieces if the size turns out wrong.
    let into: Uint8Array | null = new Uint8Array(sizes[i]!);
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (into && received[i] + value.byteLength <= into.byteLength) into.set(value, received[i]);
      else {
        if (into) chunks.push(into.subarray(0, received[i]));
        into = null;
        sizes[i] = 0;
        chunks.push(value);
      }
      received[i] += value.byteLength;
      report();
    }
    if (into) return received[i] === into.byteLength ? into : into.slice(0, received[i]);
    const all = new Uint8Array(received[i]);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return all;
  };
  // Asked for by version, so no cache hands this code a map from before a deploy.
  const v = '?v=' + mapVersion;
  const [json, packed] = await Promise.all([download(base + 'data/mill-valley.json' + v, 0, 'Map data'), download(base + 'data/mill-valley.pack.bin' + v, 1, 'Map terrain')]);
  // Not the map this code was built with (the page itself from before a deploy): don't read it
  // wrong; the player reloads to get both new (specs/41-menus.md#loading). In
  // development a map rebuilt under a running server still loads.
  const expected = __MAP_BYTES__;
  if (strict && (json.byteLength !== expected[0] || packed.byteLength !== expected[1]))
    throw new Error(`Map version: ${json.byteLength} and ${packed.byteLength} bytes, expected ${expected[0]} and ${expected[1]}`);
  await read?.();
  const map = JSON.parse(new TextDecoder().decode(json)) as MapJson;
  const layout = terrainLayout(map);
  const terrain = unpackTerrain(await inflate(packed as Uint8Array<ArrayBuffer>, layout.treeOffset + layout.treeCount * 8), layout);
  return parseMap(map, terrain.buffer);
}
