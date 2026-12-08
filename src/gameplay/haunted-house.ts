// The haunted house at Mountain Home Inn (specs/52-autumn.md#r5--the-haunted-house): rebuilt on the
// inn's real OSM footprint (building #662, about 34 × 35 m), stepping down the hillside in two
// levels. You go in from Panoramic Highway on the uphill side, through six rooms on one route —
// foyer, hall of doors, dining room, library, cellar stair, crypt — and out over the back porch into
// the lower yard. Its walls are solid (segment contacts, as the corn maze's are) and its floors are
// walked on (`world.ground`), on every device and on the server alike; the inn's own box is taken
// out of `world.solid` in autumn. Each scare fires once per visit, and the giant skeleton in the
// crypt falls as a real rag doll.
import { V3 } from '../physics/math';
import type { Contact, GroundHit } from '../physics/world';
import { pointInRing, type Building, type MillValley, type Point } from '../world/map';
import { isMountainHomeInn } from './halloween';
import { Ragdoll, type DollWorld } from './ragdoll';

export type HauntedRoomId = 'foyer' | 'hall' | 'dining' | 'library' | 'cellar' | 'crypt';
/** What a scare plays: `organ` (the foyer), a door's creak and slam, the witch's cackle, the ghost's scream, the strobe, the skeleton. */
export type HauntedCue = 'organ' | 'doorCreak' | 'witchLaugh' | 'ghostScream' | 'strobe' | 'skeleton';

export const hauntedRoomOrder: readonly HauntedRoomId[] = ['foyer', 'hall', 'dining', 'library', 'cellar', 'crypt'];
export const hauntedRoomNames: Record<HauntedRoomId, string> = {
  foyer: 'Foyer',
  hall: 'Hall of doors',
  dining: 'Dining room',
  library: 'Library',
  cellar: 'Cellar stair',
  crypt: 'Crypt',
};

type Rect = [x0: number, x1: number, z0: number, z1: number];
/** A wall segment: from (x1, z1) to (x2, z2). */
type Seg = [x1: number, z1: number, x2: number, z2: number];

/**
 * The plan, in world meters. The upper level stands on the uphill (west) side, the lower on the
 * downhill (east and south) side; each floor is above the hillside everywhere under it.
 */
export const hauntedPlan = {
  /** Floor heights of the two levels, and the rooms' heights to the ceiling and to the eaves. */
  upper: 292.45,
  lower: 286.6,
  upperCeiling: 3.5,
  lowerCeiling: 4.0,
  upperEaves: 3.8,
  lowerEaves: 4.3,
  /** Wall half-thickness for contacts. */
  wallHalf: 0.15,
  /** Rooms as rectangles, each clipped to the inn's footprint. */
  rooms: {
    foyer: [
      [-2546, -2536.9, -404.5, -395],
      [-2536.9, -2535, -404.5, -396.4],
    ],
    hall: [[-2540, -2528.8, -412, -404.5]],
    dining: [[-2535, -2526.8, -404.5, -396.4]],
    library: [[-2540, -2524.2, -396.4, -383]],
    cellar: [[-2526.8, -2524.2, -406.8, -396.4]],
    crypt: [
      [-2528.8, -2515, -420, -406.8],
      [-2524.2, -2515, -406.8, -399.2],
    ],
  } as Record<HauntedRoomId, Rect[]>,
  /** The cellar stair: flat landings at both ends, a ramp of steps between, going down toward −z. */
  stair: { x0: -2526.8, x1: -2524.2, top: -396.4, rampTop: -397.4, rampEnd: -406.2, bottom: -406.8 },
  /** Interior walls on the upper level (floor to ceiling). */
  upperWalls: [
    // Foyer and library, round the ring's corner at T.
    [-2536.9, -395.6, -2536.9, -396.4],
    [-2536.9, -396.4, -2534.5, -396.4],
    // Dining room and library (the door from the dining room is at x −2534.5…−2532.7).
    [-2532.7, -396.4, -2526.8, -396.4],
    // Foyer and dining room: the portraits' wall.
    [-2535, -396.4, -2535, -404.5],
    // Foyer, dining room and the hall below (doors at x −2537.6…−2535.8 and −2531.2…−2529.4).
    [-2538.6, -404.5, -2537.6, -404.5],
    [-2535.8, -404.5, -2531.2, -404.5],
    [-2529.4, -404.5, -2526.8, -404.5],
  ] as Seg[],
  /** Walls between the levels, from the lower floor to the upper eaves. */
  stepWalls: [
    // The hall's east end, down to the ring.
    [-2528.8, -404.5, -2528.8, -411],
    // Shut-off space beside the stair, over the crypt.
    [-2528.8, -406.8, -2526.8, -406.8],
    // The stair's two sides; the east one runs on up as the library's east wall.
    [-2526.8, -396.4, -2526.8, -406.8],
    [-2524.2, -386, -2524.2, -406.8],
    // The crypt's east wing, closed off from the space north of it.
    [-2524.2, -399.2, -2522.8, -399.15],
  ] as Seg[],
  /** Doorways in the ring: the front door (west, on the highway) and the back door (east, to the porch). */
  frontDoor: { x: -2543.2, z: -400.6, width: 1.9 },
  backDoor: { x: -2518.2, z: -403.8, width: 1.8 },
  /** The doorways inside (drawn with a lintel over them), on the level each is on. */
  doorways: [
    [-2537.6, -404.5, -2535.8, -404.5, 'upper'],
    [-2531.2, -404.5, -2529.4, -404.5, 'upper'],
    [-2534.5, -396.4, -2532.7, -396.4, 'upper'],
    [-2526.8, -396.4, -2524.2, -396.4, 'upper'],
    [-2526.8, -406.8, -2524.2, -406.8, 'lower'],
  ] as [number, number, number, number, 'upper' | 'lower'][],
  /** The front porch on the highway, the back porch off the crypt, and the stair down from it to the yard. */
  frontPorch: [-2545, -2543.1, -403.4, -397.8] as Rect,
  backPorch: [-2518.7, -2513.6, -406.4, -400.4] as Rect,
  porchStair: { x0: -2517.6, x1: -2515.2, top: -406.4, bottom: -418.5 },
  /** The lower yard behind an iron fence, with its gate on the far (south) side. */
  yard: { rect: [-2518.6, -2504.5, -428, -412.5] as Rect, gate: [-2512.6, -2509.4] as [number, number] },
  /** Furniture you bump into: the dining table and the cauldron. */
  table: [-2533.7, -2531.5, -403.4, -399.4] as Rect,
  cauldron: { x: -2528.4, z: -398.4, r: 0.6 },
  /** The witch behind the cauldron, the ghost's way through the library, the skeleton's coffin. */
  witch: { x: -2527.6, z: -397.4 },
  ghost: { from: { x: -2530.6, z: -388.6 }, to: { x: -2528.6, z: -395.4 } },
  skeleton: { x: -2525.2, z: -415.4, yaw: Math.PI, height: 3.2 },
  /** The candy jackpot bowl on the back porch. */
  candyBowl: { x: -2514.5, z: -401.4 },
  /** A visit ends once you've been out of the house this long (s): then every scare is armed again. */
  visitGap: 12,
  /** Where the Activities tab brings you: the highway in front of the front door, facing it. */
  arrival: { x: -2547.6, z: -400.6, yaw: -Math.PI / 2 },
};

/** The scares, one a room, each fired once a visit within its radius (in its room). */
const scareList: { id: number; room: HauntedRoomId; cue: HauntedCue; x: number; z: number; radius: number }[] = [
  { id: 1, room: 'foyer', cue: 'organ', x: -2541, z: -400.6, radius: 2.4 },
  { id: 2, room: 'hall', cue: 'doorCreak', x: -2534.6, z: -406.8, radius: 2.6 },
  { id: 3, room: 'dining', cue: 'witchLaugh', x: -2530.2, z: -401.8, radius: 2.6 },
  { id: 4, room: 'library', cue: 'ghostScream', x: -2530, z: -394.2, radius: 2.8 },
  { id: 5, room: 'cellar', cue: 'strobe', x: -2525.5, z: -399.6, radius: 2.0 },
  { id: 6, room: 'crypt', cue: 'skeleton', x: -2525.5, z: -408.6, radius: 2.6 },
];
/** The `haunted` relay id for the skeleton knocked over. */
export const skeletonKnockId = 99;

/**
 * The way through, from the highway to the lower yard's gate: the scripted walk in the tests and
 * the e2e follows it.
 */
export const hauntedRoute: Point[] = [
  { x: -2547, z: -400.6 },
  { x: -2543.2, z: -400.6 },
  { x: -2539.4, z: -400.8 },
  { x: -2536.7, z: -403.2 },
  { x: -2536.7, z: -406.4 },
  { x: -2530.3, z: -406.6 },
  { x: -2530.3, z: -403.4 },
  { x: -2530.4, z: -399.4 },
  { x: -2533.6, z: -397.6 },
  { x: -2533.6, z: -394.8 },
  { x: -2525.5, z: -394.4 },
  { x: -2525.5, z: -397.2 },
  { x: -2525.5, z: -406.6 },
  { x: -2525.5, z: -409 },
  { x: -2520.5, z: -409 },
  { x: -2520.5, z: -403.8 },
  { x: -2518.2, z: -403.8 },
  { x: -2516.4, z: -403.6 },
  { x: -2516.4, z: -406.6 },
  { x: -2516.4, z: -418 },
  { x: -2511, z: -421 },
  { x: -2511, z: -429.5 },
];

export interface HauntedScare {
  id: number;
  room: HauntedRoomId;
  cue: HauntedCue;
  x: number;
  z: number;
  radius: number;
  /** Game time it fired this visit, or null while armed. */
  firedAt: number | null;
}

export interface HauntedWall {
  a: Point;
  b: Point;
  y0: number;
  y1: number;
  /** The inn's outline, a wall inside, one between the levels, furniture, a railing or the yard's fence. */
  kind: 'outline' | 'inner' | 'step' | 'furniture' | 'rail' | 'fence';
}

interface Piece {
  rect: Rect;
  /** Height at (x, z). */
  at: (x: number, z: number) => number;
  /** The ramp's rise per meter along +z (0 when flat). */
  slope: number;
}

/** Sutherland–Hodgman: the part of `ring` inside an axis-aligned rectangle. */
export function clipToRect(ring: Point[], [x0, x1, z0, z1]: Rect): Point[] {
  let out = ring;
  const edges: [(p: Point) => number, (a: Point, b: Point) => Point][] = [
    [(p) => p.x - x0, (a, b) => ({ x: x0, z: a.z + ((b.z - a.z) * (x0 - a.x)) / (b.x - a.x) })],
    [(p) => x1 - p.x, (a, b) => ({ x: x1, z: a.z + ((b.z - a.z) * (x1 - a.x)) / (b.x - a.x) })],
    [(p) => p.z - z0, (a, b) => ({ x: a.x + ((b.x - a.x) * (z0 - a.z)) / (b.z - a.z), z: z0 })],
    [(p) => z1 - p.z, (a, b) => ({ x: a.x + ((b.x - a.x) * (z1 - a.z)) / (b.z - a.z), z: z1 })],
  ];
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length],
        b = input[i];
      const ina = inside(a) >= 0,
        inb = inside(b) >= 0;
      if (inb) {
        if (!ina) out.push(cross(a, b));
        out.push(b);
      } else if (ina) out.push(cross(a, b));
    }
    if (out.length < 3) return [];
  }
  return out;
}

const inRect = (x: number, z: number, [x0, x1, z0, z1]: Rect, pad = 0) => x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad;

/** The contact pushing a circle at (x, z) of radius `reach` off segment a–b, or null. */
function segmentContact(x: number, z: number, reach: number, ax: number, az: number, bx: number, bz: number): Contact | null {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  const ox = x - (ax + dx * t),
    oz = z - (az + dz * t);
  const d = Math.hypot(ox, oz);
  if (d >= reach) return null;
  // Exactly on the line: out to the segment's left.
  const len = Math.hypot(dx, dz) || 1;
  return d > 1e-4 ? { nx: ox / d, nz: oz / d, depth: reach - d } : { nx: -dz / len, nz: dx / len, depth: reach };
}

/** Splits segment a–b around a doorway `width` wide centered nearest (x, z). */
function splitAround(a: Point, b: Point, door: { x: number; z: number; width: number } | null): [Point, Point][] {
  if (!door) return [[a, b]];
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const t = ((door.x - a.x) * dx + (door.z - a.z) * dz) / (len * len);
  const off = Math.hypot(door.x - (a.x + dx * t), door.z - (a.z + dz * t));
  if (t <= 0 || t >= 1 || off > 1.2) return [[a, b]];
  const h = door.width / 2 / len;
  const p = (k: number) => ({ x: a.x + dx * k, z: a.z + dz * k });
  return [
    [a, p(Math.max(0, t - h))],
    [p(Math.min(1, t + h)), b],
  ].filter(([u, v]) => Math.hypot(v.x - u.x, v.z - u.z) > 0.05) as [Point, Point][];
}

/** The haunted house's plan, collision, floors and scares, the same on every device and the server. */
export class HauntedHouse {
  /** Mountain Home Inn's building on the map (null if the map has none: then the house isn't there). */
  readonly inn: Building | null;
  /** Each room's floor plan: its rectangles clipped to the inn's outline. */
  readonly rooms: Record<HauntedRoomId, Point[][]>;
  readonly walls: HauntedWall[] = [];
  /** Furniture and railings: short walls of their own heights. */
  readonly scares: HauntedScare[];
  /** The giant pop-out skeleton: standing in its coffin until it pops, then knocked over as a rag doll. */
  readonly skeleton: { x: number; y: number; z: number; yaw: number; height: number; popped: boolean; poppedAt: number; knocked: boolean; doll: Ragdoll | null };
  readonly candyBowl: { x: number; y: number; z: number };
  bowlClaimed = false;
  /** The whole house's reach (the inn, its porches, stair and yard), for quick rejection. */
  readonly bounds: Rect;
  /** The middle of the inn's outline. */
  readonly center: Point;
  /** On a visit now, and when you were last inside. */
  private visiting = false;
  private lastInside = -Infinity;
  private readonly pieces: Piece[] = [];
  private readonly porchStairEnd: number;

  constructor(world: MillValley) {
    const P = hauntedPlan;
    this.inn = world.buildings.find(isMountainHomeInn) ?? null;
    const ring = this.inn?.ring ?? [];
    this.rooms = Object.fromEntries(
      (Object.keys(P.rooms) as HauntedRoomId[]).map((id) => [id, P.rooms[id].map((r) => clipToRect(ring, r)).filter((p) => p.length >= 3)]),
    ) as Record<HauntedRoomId, Point[][]>;
    const ground = (x: number, z: number) => world.terrain.heightAt(x, z);
    const upperTop = P.upper + P.upperEaves,
      lowerTop = P.lower + P.lowerEaves;
    // The outline: from below the hillside to the eaves of the level it closes, with the two doorways.
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const low = this.lowerAt(mid.x, mid.z);
      let under = Infinity;
      for (let k = 0; k <= 4; k++) under = Math.min(under, ground(a.x + ((b.x - a.x) * k) / 4, a.z + ((b.z - a.z) * k) / 4));
      const door = Math.hypot(mid.x - P.frontDoor.x, mid.z - P.frontDoor.z) < 6 ? P.frontDoor : Math.hypot(mid.x - P.backDoor.x, mid.z - P.backDoor.z) < 8 ? P.backDoor : null;
      for (const [u, v] of splitAround(a, b, door)) this.walls.push({ a: u, b: v, y0: under - 1, y1: low ? lowerTop : upperTop, kind: 'outline' });
    }
    for (const [x1, z1, x2, z2] of P.upperWalls) this.walls.push({ a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, y0: P.upper - 0.4, y1: upperTop, kind: 'inner' });
    for (const [x1, z1, x2, z2] of P.stepWalls) this.walls.push({ a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, y0: P.lower - 0.6, y1: upperTop, kind: 'step' });
    // The dining table and the cauldron stand in the way.
    const [tx0, tx1, tz0, tz1] = P.table;
    for (const [x1, z1, x2, z2] of [
      [tx0, tz0, tx1, tz0],
      [tx1, tz0, tx1, tz1],
      [tx1, tz1, tx0, tz1],
      [tx0, tz1, tx0, tz0],
    ])
      this.walls.push({ a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, y0: P.upper, y1: P.upper + 0.85, kind: 'furniture' });
    const c = P.cauldron;
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
    ])
      this.walls.push({ a: { x: c.x - dx * (c.r - 0.15), z: c.z - dz * (c.r - 0.15) }, b: { x: c.x + dx * (c.r - 0.15), z: c.z + dz * (c.r - 0.15) }, y0: P.upper, y1: P.upper + 0.9, kind: 'furniture' });
    // Railings round the back porch (open toward the stair down) and along the stair.
    const [bx0, bx1, bz0, bz1] = P.backPorch;
    const S = P.porchStair;
    const rail = (x1: number, z1: number, x2: number, z2: number, y: number) => this.walls.push({ a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, y0: y - 0.3, y1: y + 1.1, kind: 'rail' });
    rail(bx0 + 0.6, bz1, bx1, bz1, P.lower);
    rail(bx1, bz1, bx1, bz0, P.lower);
    rail(bx1, bz0, S.x1, bz0, P.lower);
    rail(S.x0, bz0, bx0, bz0, P.lower);
    this.porchStairEnd = ground((S.x0 + S.x1) / 2, S.bottom) + 0.04;
    const stairAt = (z: number) => P.lower + ((this.porchStairEnd - P.lower) * (S.top - z)) / (S.top - S.bottom);
    for (let z = S.top; z > S.bottom + 0.01; z -= 1) {
      const z2 = Math.max(S.bottom, z - 1);
      const y = Math.min(stairAt(z), stairAt(z2));
      rail(S.x0, z, S.x0, z2, y);
      rail(S.x1, z, S.x1, z2, y);
    }
    // The yard's iron fence, in 2 m panels on the hillside, open at the gate.
    const [yx0, yx1, yz0, yz1] = P.yard.rect;
    const fence = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.max(1, Math.round(len / 2));
      for (let k = 0; k < n; k++) {
        const ax = x1 + ((x2 - x1) * k) / n,
          az = z1 + ((z2 - z1) * k) / n,
          bx = x1 + ((x2 - x1) * (k + 1)) / n,
          bz = z1 + ((z2 - z1) * (k + 1)) / n;
        const y = Math.min(ground(ax, az), ground(bx, bz));
        this.walls.push({ a: { x: ax, z: az }, b: { x: bx, z: bz }, y0: y - 0.4, y1: Math.max(ground(ax, az), ground(bx, bz)) + 1.5, kind: 'fence' });
      }
    };
    fence(yx0, yz1, yx1, yz1);
    fence(yx1, yz1, yx1, yz0);
    fence(yx1, yz0, P.yard.gate[1], yz0);
    fence(P.yard.gate[0], yz0, yx0, yz0);
    fence(yx0, yz0, yx0, yz1);

    // Floors: the cellar stair, the crypt, the rest of the inside, the porches and the stair down.
    const st = P.stair;
    const stairSlope = (P.upper - P.lower) / (st.rampTop - st.rampEnd);
    this.pieces.push({
      rect: [st.x0, st.x1, st.bottom, st.top],
      at: (_x, z) => (z >= st.rampTop ? P.upper : z <= st.rampEnd ? P.lower : P.lower + (z - st.rampEnd) * stairSlope),
      slope: stairSlope,
    });
    this.pieces.push({ rect: P.frontPorch, at: () => P.upper - 0.03, slope: 0 });
    this.pieces.push({ rect: P.backPorch, at: () => P.lower, slope: 0 });
    const porchSlope = (P.lower - this.porchStairEnd) / (S.top - S.bottom);
    this.pieces.push({ rect: [S.x0, S.x1, S.bottom, S.top], at: (_x, z) => stairAt(z), slope: porchSlope });

    this.scares = scareList.map((s) => ({ ...s, firedAt: null }));
    const sk = P.skeleton;
    this.skeleton = { x: sk.x, y: P.lower, z: sk.z, yaw: sk.yaw, height: sk.height, popped: false, poppedAt: -Infinity, knocked: false, doll: null };
    this.candyBowl = { x: P.candyBowl.x, y: P.lower + 0.82, z: P.candyBowl.z };
    this.center = this.inn ? { x: (this.inn.minX + this.inn.maxX) / 2, z: (this.inn.minZ + this.inn.maxZ) / 2 } : { x: 0, z: 0 };
    this.bounds = this.inn ? [Math.min(this.inn.minX, yx0) - 2, Math.max(this.inn.maxX, yx1) + 2, Math.min(this.inn.minZ, yz0) - 2, this.inn.maxZ + 2] : [0, 0, 0, 0];
  }

  /** In the crypt's part of the outline, on the lower level. */
  lowerAt(x: number, z: number) {
    return (x >= -2528.8 && z <= -406.8) || (x >= -2524.2 && z <= -399.1);
  }

  /** Inside the inn's outline. */
  inside(x: number, z: number): boolean {
    const inn = this.inn;
    if (!inn || x < inn.minX || x > inn.maxX || z < inn.minZ || z > inn.maxZ) return false;
    return pointInRing(inn.ring, x, z);
  }

  /** In the house or on its porches or the stair down (a visit lasts while you're here). */
  onPremises(x: number, z: number) {
    const P = hauntedPlan;
    const S = P.porchStair;
    return this.inside(x, z) || inRect(x, z, P.frontPorch, 0.5) || inRect(x, z, P.backPorch, 0.5) || inRect(x, z, [S.x0, S.x1, S.bottom, S.top], 0.5);
  }

  /** The room at (x, z), or null outside. */
  roomAt(x: number, z: number): HauntedRoomId | null {
    if (!this.inside(x, z)) return null;
    for (const id of hauntedRoomOrder) for (const poly of this.rooms[id]) if (pointInRing(poly, x, z)) return id;
    return null;
  }

  /** The level's floor height inside the outline (the stair's ramp on the stair). */
  floorAt(x: number, z: number): number {
    const st = this.pieces[0];
    if (inRect(x, z, st.rect)) return st.at(x, z);
    return this.lowerAt(x, z) ? hauntedPlan.lower : hauntedPlan.upper;
  }

  /** The ceiling over (x, z) inside the outline. */
  ceilingAt(x: number, z: number): number {
    const P = hauntedPlan;
    return this.lowerAt(x, z) && !inRect(x, z, this.pieces[0].rect) ? P.lower + P.lowerCeiling : P.upper + P.upperCeiling;
  }

  /** The house's floor under (x, z) at or below `fromY` + 0.5, or null (the hillside, as usual). */
  ground(x: number, z: number, fromY: number): GroundHit | null {
    if (!this.inn || !inRect(x, z, this.bounds)) return null;
    let y: number | null = null,
      slope = 0;
    if (this.inside(x, z)) {
      y = this.floorAt(x, z);
      if (inRect(x, z, this.pieces[0].rect)) slope = this.pieces[0].slope;
    } else
      for (const p of this.pieces.slice(1))
        if (inRect(x, z, p.rect)) {
          y = p.at(x, z);
          slope = p.slope;
          break;
        }
    if (y === null || y > fromY + 0.5) return null;
    return { y, normal: new V3(0, 1, -slope).normalize(), surface: 'pavement' };
  }

  /**
   * The deepest push out of the house's walls, railings and fence for a circle at (x, z) spanning
   * `bottom`…`top`. Inside the outline, anything reaching above the ceiling is blocked too (with
   * no push), so a camera can't rise into the attic.
   */
  solidContact(x: number, z: number, radius: number, bottom: number, top: number): Contact | null {
    if (!this.inn) return null;
    const [x0, x1, z0, z1] = this.bounds;
    if (x + radius < x0 || x - radius > x1 || z + radius < z0 || z - radius > z1) return null;
    const reach = radius + hauntedPlan.wallHalf;
    let best: Contact | null = null;
    for (const w of this.walls) {
      if (top <= w.y0 || bottom >= w.y1) continue;
      if (Math.min(w.a.x, w.b.x) - reach > x || Math.max(w.a.x, w.b.x) + reach < x || Math.min(w.a.z, w.b.z) - reach > z || Math.max(w.a.z, w.b.z) + reach < z) continue;
      const c = segmentContact(x, z, reach, w.a.x, w.a.z, w.b.x, w.b.z);
      if (c && (!best || c.depth > best.depth)) best = c;
    }
    if (!best && this.inside(x, z)) {
      const ceiling = this.ceilingAt(x, z);
      if (top > ceiling + 0.05 && bottom < hauntedPlan.upper + hauntedPlan.upperEaves + 4) best = { nx: 0, nz: 0, depth: 0 };
    }
    return best;
  }

  /**
   * Each frame for the player on foot at (x, z): starts a visit on the premises, ends it after
   * `visitGap` s away (arming every scare, the skeleton and the bowl again), and fires each armed
   * scare whose spot you're within, in its room. Returns those fired.
   */
  step(now: number, x: number, z: number): HauntedScare[] {
    if (!this.inn) return [];
    // A visit starts afresh (whatever fired while you weren't here), and ends after the gap away.
    if (this.onPremises(x, z)) {
      if (!this.visiting || now - this.lastInside > hauntedPlan.visitGap) this.rearm();
      this.visiting = true;
      this.lastInside = now;
    } else if (this.visiting && now - this.lastInside > hauntedPlan.visitGap) {
      this.visiting = false;
      this.rearm();
    }
    const fired: HauntedScare[] = [];
    const room = this.roomAt(x, z);
    if (!room) return fired;
    for (const s of this.scares) {
      if (s.firedAt !== null || s.room !== room || Math.hypot(x - s.x, z - s.z) > s.radius) continue;
      this.fire(s.id, now);
      fired.push(s);
    }
    return fired;
  }

  /** Fires scare `id` (here or relayed from another player); false if it already fired this visit. */
  fire(id: number, now: number): HauntedScare | null {
    const s = this.scares.find((q) => q.id === id);
    if (!s || s.firedAt !== null) return null;
    s.firedAt = now;
    if (s.cue === 'skeleton' && !this.skeleton.popped) {
      this.skeleton.popped = true;
      this.skeleton.poppedAt = now;
    }
    return s;
  }

  /** Arms the scares, the skeleton and the bowl for the next visit. */
  rearm() {
    for (const s of this.scares) s.firedAt = null;
    Object.assign(this.skeleton, { popped: false, poppedAt: -Infinity, knocked: false, doll: null });
    this.bowlClaimed = false;
  }

  /**
   * Knocks the giant skeleton over as a rag doll, pushed along `push` (m/s), popping it out first if
   * it hadn't yet (a friend's knock can arrive first). False if it's already down.
   */
  knockSkeleton(now: number, push: { x: number; z: number } = { x: 0, z: -4 }): boolean {
    const sk = this.skeleton;
    if (sk.knocked) return false;
    if (!sk.popped) {
      sk.popped = true;
      sk.poppedAt = now;
    }
    sk.knocked = true;
    sk.doll = Ragdoll.standing(sk.height, new V3(sk.x, sk.y, sk.z), sk.yaw);
    sk.doll.launch(new V3(push.x, 0, push.z));
    return true;
  }

  /** Steps the fallen skeleton's rag doll. */
  stepDoll(dt: number, world: DollWorld) {
    const d = this.skeleton.doll;
    if (d && !d.settled) d.step(dt, world);
  }

  /** Claims the back porch's candy jackpot bowl (once a visit). */
  claimBowl(): boolean {
    if (this.bowlClaimed) return false;
    this.bowlClaimed = true;
    return true;
  }
}

/**
 * Puts the house into `world` while `on()` (autumn): its floors into `world.ground`, its walls into
 * `world.solid`, and the inn's own box out of it. The same on every device and on the server.
 */
export function installHauntedHouse(world: MillValley, house: HauntedHouse, on: () => boolean) {
  const inn = house.inn;
  if (!inn) return;
  const baseSolid = world.solid.bind(world);
  world.solid = (x, z, r, bottom, top) => {
    if (!on()) return baseSolid(x, z, r, bottom, top);
    const mine = house.solidContact(x, z, r, bottom, top);
    let other: Contact | null;
    if (x + r >= inn.minX && x - r <= inn.maxX && z + r >= inn.minZ && z - r <= inn.maxZ) {
      // The inn's box isn't there in autumn: skipped (by its top) for this one query.
      const was = inn.top;
      inn.top = -Infinity;
      try {
        other = baseSolid(x, z, r, bottom, top);
      } finally {
        inn.top = was;
      }
    } else other = baseSolid(x, z, r, bottom, top);
    if (!mine) return other;
    return other && other.depth > mine.depth ? other : mine;
  };
  const baseGround = world.ground.bind(world);
  world.ground = (x, z, fromY) => {
    if (on()) {
      const g = house.ground(x, z, fromY);
      if (g) return g;
    }
    return baseGround(x, z, fromY);
  };
}
