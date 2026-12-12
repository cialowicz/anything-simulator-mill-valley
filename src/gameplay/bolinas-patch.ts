// Bolinas pumpkin patch, farm tractor hay-wagon, pumpkin cargo/physics, pumpkin haul,
// and solid-walled corn maze (specs/52-autumn.md#the-bolinas-pumpkin-patch), remade in the
// refinements (specs/52-autumn.md#r6--the-bolinas-farm): ~120 pumpkins of four varieties, the
// haul counted on the scale, and a 21 × 21 maze with punch stations and haunts after dark.
import { V3 } from '../physics/math';
import type { Contact } from '../physics/world';
import { seasonDays, type Season } from '../net/town-clock';
import { chunkinRules, cannonPoint } from './chunkin';
import type { ParkingSpot } from './fleet';
import { saveKeys } from './saves';
import { specs, type ModelId } from './vehicles';

/** A C-130 with a hold behind its ramp: Spooky at the air base, or the Cal Fire tanker at Richardson Bay. */
export const hasHold = (model: ModelId) => {
  const s = specs[model];
  return s.kind === 'plane' && Boolean(s.hold);
};
import type { Vec3 } from '../world/lowpoly';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type BolinasMedal = 'Bronze' | 'Silver' | 'Gold';

/**
 * Rules and the farm's layout on the open mesa north of Mesa Road (specs/52-autumn.md#r6--the-bolinas-farm),
 * >1.5 km east of Bolinas Mesa Air Base: the stand by its parking, the patch north of it, the
 * corn maze north of the patch, and the chunkin' field north of that (src/gameplay/chunkin.ts).
 */
export const bolinasRules = {
  /** Farm stand: the counter runs east–west, customers on its south side, the farmer behind it. */
  stand: { x: -13355, z: -400 },
  /** The weighing scale at the stand's south-east corner. */
  scale: { x: -13352.7, z: -397.9 },
  /** The farmer behind the counter, facing the customers. */
  farmer: { x: -13355, z: -401.35, yaw: Math.PI },
  /** Farm tractor parked beside the farm stand in autumn only. */
  tractor: { x: -13347, z: -393, yaw: Math.PI * 0.5 },
  /** Six rows of twenty running east–west north of the stand, among low vines. */
  patch: { x0: -13418, z0: -418, rows: 6, perRow: 20, dx: 2.6, dz: -5.5 },
  /** Scarecrow at the patch's west end. */
  scarecrow: { x: -13423, z: -431.75 },
  /** A pile of hay bales the kids climb, between the stand and the patch. */
  balePile: { x: -13371, z: -398 },
  /** Pumpkin haul timed run rules. */
  haul: {
    duration: 150,
    /** Unloaded from a vehicle within this of the stand counts. */
    dropRadius: 7.5,
    /** Set down within this of the scale's middle counts. */
    scaleRadius: 1.3,
    medals: { bronze: 120, silver: 260, gold: 450 },
    storageKey: saveKeys.pumpkinHaul.key,
  },
  /** Solid-walled corn maze north of the patch, its gate on the east side. */
  maze: {
    x0: -13440,
    z0: -527,
    cols: 21,
    rows: 21,
    cellSize: 3,
    wallHeight: 2.8,
    wallHalf: 0.32,
    jumpDisqualify: 2.25,
    /** The share of dead ends opened into a loop. */
    braid: 0.45,
    /** Half the middle clearing's width, in cells (a 3 × 3 clearing). */
    plaza: 1,
    /** The lookout platform's half width and height (m), and its steps' run east of it. */
    platform: { half: 1.2, height: 1.9, stairs: 2.4, stairWidth: 1.1, steps: 6 },
    stations: 5,
    /** Walking this near a station punches the card (m). */
    punch: 1.5,
    haunts: 6,
    /** A haunt lunges at you this near (m). */
    lunge: 3,
    medals: { gold: 135, silver: 210, bronze: 330 },
    storageKey: saveKeys.cornMaze.key,
  },
};

/**
 * With nothing carried and no haul on, which of the stand's offers E takes at (`x`, `z`): Farmer
 * Dale at the counter (within 2.2 m), starting the haul at the scale (2.2 m) or at the stand
 * (4.5 m of its middle), whichever is nearest; null out of reach of all three. Dale came first
 * however near the others were (audit C5).
 */
export function standOffer(x: number, z: number): 'dale' | 'scale' | 'stand' | null {
  const { stand, scale } = bolinasRules;
  const offers = [
    { kind: 'dale' as const, d: Math.hypot(x - (stand.x - 0.8), z - (stand.z + 1.4)), reach: 2.2 },
    { kind: 'scale' as const, d: Math.hypot(x - scale.x, z - scale.z), reach: 2.2 },
    { kind: 'stand' as const, d: Math.hypot(x - stand.x, z - stand.z), reach: 4.5 },
  ].filter((o) => o.d <= o.reach);
  offers.sort((a, b) => a.d - b.d);
  return offers[0]?.kind ?? null;
}

const hash32 = (n: number) => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0x100000000;
};

/** Walk-speed multiplier while carrying a pumpkin of `weight` kg: bigger pumpkins slow you more. */
export function carrySpeedFactor(weight: number): number {
  const slow = Math.max(0, Math.min(0.55, (weight - 5) / 240));
  return 1 - slow;
}

/** Dedicated pumpkin cargo slot offsets (model frame: +x right, +y up, -z forward) by vehicle model. */
export function vehicleCargoSlots(model: ModelId): Vec3[] {
  if (model === 'tractor') {
    // 6 slots across the flatbed hay-wagon deck between the front and rear hay bales.
    const out: Vec3[] = [];
    for (const z of [1.25, 2.05, 2.85]) {
      out.push([-0.5, 1.34, z], [0.5, 1.34, z]);
    }
    return out;
  }
  if (model === 'pickup') {
    return [
      [-0.4, 1.08, 1.05],
      [0.4, 1.08, 1.05],
      [0, 1.08, 1.85],
    ];
  }
  if (hasHold(model)) {
    // 12 slots along the C-130 Hercules cargo hold, Spooky's or the tanker's (loaded when the rear ramp is open).
    const out: Vec3[] = [];
    for (let i = 0; i < 6; i++) {
      const z = -2.4 + i * 1.4;
      out.push([-0.92, 1.68, z], [0.92, 1.68, z]);
    }
    return out;
  }
  const spec = specs[model];
  if (
    spec.kind === 'car' &&
    !spec.bike &&
    !spec.tracks &&
    spec.style !== 'snowmobile' &&
    spec.style !== 'bus' &&
    spec.style !== 'schoolBus' &&
    spec.style !== 'fireEngine' &&
    spec.style !== 'wildland' &&
    spec.style !== 'plow'
  ) {
    // 1 trunk / rear-deck slot on everyday cars, SUVs and trucks.
    return [[0, 0.96, spec.length * 0.34]];
  }
  return [];
}

/**
 * Whether E at (x, z) means the cargo deck rather than the vehicle's door: within `reach` m of a
 * cargo slot (world positions) and nearer the deck than the door (`doorDistance`, Infinity when no
 * door is in reach). Keeps "Get in" working beside a loaded tractor, pickup or car.
 */
export function cargoAccess(slots: readonly { x: number; z: number }[], x: number, z: number, doorDistance: number, reach = 2.2): boolean {
  let best = Infinity;
  for (const s of slots) best = Math.min(best, Math.hypot(s.x - x, s.z - z));
  return best <= reach && best < doorDistance;
}

/** The patch's varieties: orange field pumpkins, flat red-orange Cinderellas, white Luminas and blue-green Jarrahdales. */
export const pumpkinVarieties = ['field', 'cinderella', 'lumina', 'jarrahdale'] as const;
export type PumpkinVariety = (typeof pumpkinVarieties)[number];

export interface Pumpkin {
  id: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  weight: number;
  variety: PumpkinVariety;
  /** Its turn about its stem, for drawing. */
  yaw: number;
  /** One of the chunkin' cannon's six in the crate at the breech. */
  crate: boolean;
  /** In the cannon or flying from it: the cannon moves it. */
  launched: boolean;
  carriedBy: 'player' | null;
  loadedIn: { vehicleId: string; slot: number } | null;
  smashed: boolean;
  /** World time or counter of smash for visual splat particles. */
  smashedAt: number;
}

export interface HayBale {
  x: number;
  /** Its bottom. */
  y: number;
  z: number;
  yaw: number;
}

export interface MazeWall {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface MazeCell {
  col: number;
  row: number;
  x: number;
  z: number;
}

/** A punch station or a haunt in a dead end: where it stands and which way it faces (toward the way in). */
export interface MazeSpot extends MazeCell {
  id: number;
  yaw: number;
  /** The cell's center, and the way out of the dead end (unit, in x and z). */
  cx: number;
  cz: number;
  ox: number;
  oz: number;
}

const mazeDirs: readonly { dc: number; dr: number; bit: number; opp: number }[] = [
  { dc: 0, dr: -1, bit: 1, opp: 4 },
  { dc: 1, dr: 0, bit: 2, opp: 8 },
  { dc: 0, dr: 1, bit: 4, opp: 1 },
  { dc: -1, dr: 0, bit: 8, opp: 2 },
];

/**
 * The corn maze: 21 × 21 cells of 3 m from a seeded walk (the same on every device), a 3 × 3
 * clearing in the middle with a lookout platform, five punch stations and six haunts in dead ends.
 */
export class CornMaze {
  readonly x0 = bolinasRules.maze.x0;
  readonly z0 = bolinasRules.maze.z0;
  readonly cols = bolinasRules.maze.cols;
  readonly rows = bolinasRules.maze.rows;
  readonly cellSize = bolinasRules.maze.cellSize;
  readonly wallHeight = bolinasRules.maze.wallHeight;
  readonly wallHalf = bolinasRules.maze.wallHalf;
  readonly walls: MazeWall[];
  readonly entrance: MazeCell;
  readonly center: MazeCell;
  readonly stations: MazeSpot[] = [];
  /** Dead ends beside the stations' round, where the haunts wait. */
  readonly alcoves: MazeSpot[];
  /** Bitmask of open passages per cell: 1=N(-z), 2=E(+x), 4=S(+z), 8=W(-x). */
  private readonly open: Uint8Array;
  /** The walls along each cell's sides, for collision. */
  private readonly cellWalls: number[][];
  private tourCache: MazeCell[] | null = null;

  constructor() {
    const { cols, rows } = this;
    const open = new Uint8Array(cols * rows);
    const visited = new Uint8Array(cols * rows);
    const idx = (c: number, r: number) => r * cols + c;
    const enterCol = cols - 1;
    const enterRow = Math.floor(rows / 2);
    const centerCol = Math.floor(cols / 2);
    const centerRow = Math.floor(rows / 2);

    // Deterministic seeded DFS starting from the entrance cell.
    const stack: [number, number][] = [[enterCol, enterRow]];
    visited[idx(enterCol, enterRow)] = 1;
    let rng = 1;
    while (stack.length) {
      const [c, r] = stack[stack.length - 1];
      const candidates: (typeof mazeDirs)[number][] = [];
      for (const d of mazeDirs) {
        const nc = c + d.dc;
        const nr = r + d.dr;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && !visited[idx(nc, nr)]) candidates.push(d);
      }
      if (!candidates.length) {
        stack.pop();
        continue;
      }
      const pick = candidates[Math.floor(hash32(rng++ * 131 + c * 17 + r * 31) * candidates.length)];
      const nc = c + pick.dc;
      const nr = r + pick.dr;
      open[idx(c, r)] |= pick.bit;
      open[idx(nc, nr)] |= pick.opp;
      visited[idx(nc, nr)] = 1;
      stack.push([nc, nr]);
    }
    // Loops, as a real corn maze has: some dead ends get a second way out, so the round through
    // the stations isn't one long winding corridor.
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = idx(c, r);
        if (open[k] & (open[k] - 1) || hash32(k * 977 + 13) >= bolinasRules.maze.braid) continue;
        const shut = mazeDirs.filter((d) => !(open[k] & d.bit) && c + d.dc >= 0 && c + d.dc < cols && r + d.dr >= 0 && r + d.dr < rows);
        const d = shut[Math.floor(hash32(k * 31 + 5) * shut.length)];
        if (!d) continue;
        open[k] |= d.bit;
        open[idx(c + d.dc, r + d.dr)] |= d.opp;
      }
    // The middle clearing: its cells open to each other.
    const p = bolinasRules.maze.plaza;
    for (let r = centerRow - p; r <= centerRow + p; r++)
      for (let c = centerCol - p; c <= centerCol + p; c++) {
        if (c < centerCol + p) {
          open[idx(c, r)] |= 2;
          open[idx(c + 1, r)] |= 8;
        }
        if (r < centerRow + p) {
          open[idx(c, r)] |= 4;
          open[idx(c, r + 1)] |= 1;
        }
      }
    // Open east entrance wall on (enterCol, enterRow).
    open[idx(enterCol, enterRow)] |= 2;
    this.open = open;

    // Build wall segments from closed cell edges, and which cells each one borders.
    const walls: MazeWall[] = [];
    const cellWalls: number[][] = Array.from({ length: cols * rows }, () => []);
    const add = (w: MazeWall, ...cells: [number, number][]) => {
      for (const [c, r] of cells) if (c >= 0 && c < cols && r >= 0 && r < rows) cellWalls[idx(c, r)].push(walls.length);
      walls.push(w);
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = this.x0 + c * this.cellSize;
        const z0 = this.z0 + r * this.cellSize;
        const x1 = x0 + this.cellSize;
        const z1 = z0 + this.cellSize;
        const mask = open[idx(c, r)];
        if (r === 0 && !(mask & 1)) add({ x1: x0, z1: z0, x2: x1, z2: z0 }, [c, r]);
        if (c === 0 && !(mask & 8)) add({ x1: x0, z1: z0, x2: x0, z2: z1 }, [c, r]);
        if (!(mask & 4)) add({ x1: x0, z1: z1, x2: x1, z2: z1 }, [c, r], [c, r + 1]);
        if (!(mask & 2)) add({ x1: x1, z1: z0, x2: x1, z2: z1 }, [c, r], [c + 1, r]);
      }
    }
    this.walls = walls;
    this.cellWalls = cellWalls;
    this.entrance = this.cell(enterCol, enterRow);
    this.center = this.cell(centerCol, centerRow);

    // Five stations spread over the maze: the farthest dead end from the gate, then each next
    // the dead end farthest from those already picked; numbered clockwise from north.
    const ends: MazeCell[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (this.deadEnd(c, r)) ends.push(this.cell(c, r));
    const fromGate = this.distances(this.entrance);
    let first = ends[0];
    for (const e of ends) if (fromGate[idx(e.col, e.row)] > fromGate[idx(first.col, first.row)]) first = e;
    const picked = spread(ends, [first], bolinasRules.maze.stations);
    const clock = (e: MazeCell) => (Math.atan2(e.x - this.center.x, -(e.z - this.center.z)) + Math.PI * 2) % (Math.PI * 2);
    picked.sort((a, b) => clock(a) - clock(b));
    this.stations.push(...picked.map((e, i) => this.spot(e, i, -0.9)));

    // Six haunts in dead ends whose mouths open onto the stations' round.
    const route = new Set(this.tour().map((q) => idx(q.col, q.row)));
    const beside = ends.filter((e) => {
      if (picked.includes(e)) return false;
      const d = mazeDirs.find((q) => open[idx(e.col, e.row)] & q.bit)!;
      return route.has(idx(e.col + d.dc, e.row + d.dr)) && Math.hypot(e.x - this.entrance.x, e.z - this.entrance.z) > 8;
    });
    const haunts = beside.length ? spread(beside, [beside[0]], bolinasRules.maze.haunts) : [];
    this.alcoves = haunts.map((e, i) => this.spot(e, i, 0.9));
  }

  cell(col: number, row: number): MazeCell {
    return { col, row, x: this.x0 + (col + 0.5) * this.cellSize, z: this.z0 + (row + 0.5) * this.cellSize };
  }

  /** A spot in dead end `e`, `along` m from its middle toward its way out (negative: toward its back wall). */
  private spot(e: MazeCell, id: number, along: number): MazeSpot {
    const d = mazeDirs.find((q) => this.open[e.row * this.cols + e.col] & q.bit)!;
    return { ...e, id, x: e.x + d.dc * along, z: e.z + d.dr * along, cx: e.x, cz: e.z, ox: d.dc, oz: d.dr, yaw: Math.atan2(-d.dc, -d.dr) };
  }

  /** The cell holding (x, z), clamped to the maze. */
  cellAt(x: number, z: number) {
    const col = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.x0) / this.cellSize)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.z0) / this.cellSize)));
    return { col, row };
  }

  /** Which sides of a cell are open (1=N, 2=E, 4=S, 8=W). */
  openings(col: number, row: number) {
    return this.open[row * this.cols + col];
  }

  /** A dead end: a cell open on one side only (not the gate, nor the middle clearing). */
  deadEnd(col: number, row: number): boolean {
    let m = this.open[row * this.cols + col];
    let n = 0;
    for (; m; m &= m - 1) n++;
    return n === 1;
  }

  /** Steps (in cells) from `from` to every cell. */
  private distances(from: { col: number; row: number }) {
    const { cols, rows, open } = this;
    const dist = new Int32Array(cols * rows).fill(-1);
    const q = [from.row * cols + from.col];
    dist[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const k = q[i];
      const c = k % cols,
        r = Math.floor(k / cols);
      for (const d of mazeDirs) {
        if (!(open[k] & d.bit)) continue;
        const nc = c + d.dc,
          nr = r + d.dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const n = nr * cols + nc;
        if (dist[n] < 0) {
          dist[n] = dist[k] + 1;
          q.push(n);
        }
      }
    }
    return dist;
  }

  /** The cells along the shortest way from `from` to `to`, both included (empty if there's none). */
  path(from: { col: number; row: number }, to: { col: number; row: number }): MazeCell[] {
    const dist = this.distances(to);
    let c = from.col,
      r = from.row;
    if (dist[r * this.cols + c] < 0) return [];
    const out: MazeCell[] = [this.cell(c, r)];
    while (c !== to.col || r !== to.row) {
      const k = r * this.cols + c;
      const d = mazeDirs.find((q) => {
        if (!(this.open[k] & q.bit)) return false;
        const nc = c + q.dc,
          nr = r + q.dr;
        return nc >= 0 && nc < this.cols && nr >= 0 && nr < this.rows && dist[nr * this.cols + nc] === dist[k] - 1;
      })!;
      c += d.dc;
      r += d.dr;
      out.push(this.cell(c, r));
    }
    return out;
  }

  /** The shortest round from the gate through all five stations and back to the gate, cell by cell. */
  tour(): MazeCell[] {
    if (this.tourCache) return this.tourCache;
    const nodes = [this.entrance, ...this.stations];
    const dist = nodes.map((n) => this.distances(n));
    const at = (a: number, b: number) => dist[a][nodes[b].row * this.cols + nodes[b].col];
    let best: number[] = [];
    let bestLen = Infinity;
    const permute = (order: number[], left: number[]) => {
      if (!left.length) {
        let len = 0;
        let prev = 0;
        for (const o of order) {
          len += at(prev, o);
          prev = o;
        }
        len += at(prev, 0);
        if (len < bestLen) {
          bestLen = len;
          best = order.slice();
        }
        return;
      }
      for (const n of left) permute([...order, n], left.filter((q) => q !== n));
    };
    permute([], this.stations.map((_, i) => i + 1));
    const out: MazeCell[] = [];
    let prev = 0;
    for (const o of [...best, 0]) {
      const leg = this.path(nodes[prev], nodes[o]);
      out.push(...(out.length ? leg.slice(1) : leg));
      prev = o;
    }
    this.tourCache = out;
    return out;
  }

  /** True if (x, z) lies inside the corn maze footprint. */
  inside(x: number, z: number, margin = 0): boolean {
    const w = this.cols * this.cellSize;
    const h = this.rows * this.cellSize;
    return x >= this.x0 - margin && x <= this.x0 + w + margin && z >= this.z0 - margin && z <= this.z0 + h + margin;
  }

  /**
   * Height (m over the ground) of the lookout platform or its steps at (x, z), or 0. The steps
   * climb from the east in even rises a walker takes.
   */
  floorAt(x: number, z: number): number {
    const { half, height, stairs, stairWidth, steps } = bolinasRules.maze.platform;
    const dx = x - this.center.x,
      dz = z - this.center.z;
    if (Math.abs(dx) <= half && Math.abs(dz) <= half) return height;
    if (dx > half && dx <= half + stairs && Math.abs(dz) <= stairWidth / 2) {
      const step = Math.ceil(((half + stairs - dx) / stairs) * steps - 1e-9);
      return (height * Math.max(0, Math.min(steps, step))) / (steps + 1);
    }
    return 0;
  }

  /** A point on the steps' middle line, from their foot (0) to the platform's middle (1). */
  stairs(s: number) {
    const { half, stairs } = bolinasRules.maze.platform;
    return { x: this.center.x + (half + stairs + 0.4) * (1 - s), z: this.center.z };
  }

  /** Solid collision check against the 2.8 m tall corn-stalk walls, and the lookout's sides from below. */
  solidContact(x: number, z: number, radius: number, bottom: number, top: number, groundAt: (x: number, z: number) => number): Contact | null {
    if (!this.inside(x, z, radius + this.wallHalf + 0.5)) return null;
    const gy = groundAt(x, z);
    if (bottom >= gy + this.wallHeight || top <= gy - 0.5) return null;
    const reach = radius + this.wallHalf;
    let best: Contact | null = null;
    const { col, row } = this.cellAt(x, z);
    for (let r = row - 1; r <= row + 1; r++)
      for (let c = col - 1; c <= col + 1; c++) {
        if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) continue;
        for (const i of this.cellWalls[r * this.cols + c]) {
          const w = this.walls[i];
          const dx = w.x2 - w.x1;
          const dz = w.z2 - w.z1;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / len2));
          const ox = x - (w.x1 + dx * t);
          const oz = z - (w.z1 + dz * t);
          const d = Math.hypot(ox, oz);
          if (d < reach) {
            const depth = reach - d;
            if (!best || depth > best.depth) best = { nx: d > 1e-4 ? ox / d : 1, nz: d > 1e-4 ? oz / d : 0, depth };
          }
        }
      }
    if (best) return best;
    // Under the lookout's deck its skirt keeps you out; on top, or on the steps, you're above it.
    const { half, height, stairWidth } = bolinasRules.maze.platform;
    const dx = x - this.center.x,
      dz = z - this.center.z;
    if (bottom < gy + height - 0.6 && Math.abs(dx) < half + radius && Math.abs(dz) < half + radius && !(dx > 0 && Math.abs(dz) < stairWidth / 2 && bottom > gy + this.floorAt(x, z) - 0.6)) {
      const px = half + radius - Math.abs(dx),
        pz = half + radius - Math.abs(dz);
      return px < pz ? { nx: Math.sign(dx) || 1, nz: 0, depth: px } : { nx: 0, nz: Math.sign(dz) || 1, depth: pz };
    }
    return null;
  }

  /** BFS verification that the middle and every station are reachable from the entrance. */
  solvable(): boolean {
    return this.path(this.entrance, this.center).length > 0 && this.stations.every((s) => this.path(this.entrance, s).length > 0);
  }
}

/** Picks from `pool` until `count`: each next the one farthest from those already chosen. */
function spread<T extends { x: number; z: number }>(pool: T[], chosen: T[], count: number) {
  while (chosen.length < count && pool.length > chosen.length) {
    let best: T | null = null;
    let bestD = -1;
    for (const e of pool) {
      if (chosen.includes(e)) continue;
      const d = Math.min(...chosen.map((q) => Math.hypot(q.x - e.x, q.z - e.z)));
      if (d > bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen;
}

/** Whether the maze is haunted: autumn, from sunset to 23:00. */
export function mazeHaunted(season: Season, hour: number) {
  return season === 'autumn' && hour >= seasonDays.autumn.sunset && hour < 23;
}

export interface MazeHaunt {
  id: number;
  kind: 'scarecrow' | 'ghoul';
  col: number;
  row: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  x: number;
  z: number;
  yaw: number;
  state: 'wait' | 'lunge' | 'hold' | 'back';
  /** Seconds in this state. */
  t: number;
  /** Lunged already this run. */
  fired: boolean;
  /** Walking speed now, for the stride. */
  speed: number;
}

/**
 * The haunted maze's six costumed figures (specs/52-autumn.md#r6--the-bolinas-farm): each waits in
 * its alcove and lunges with a scream when you pass within 3 m, once per run, following a few
 * steps before it stops and goes back.
 */
export class MazeHaunts {
  readonly figures: MazeHaunt[];

  constructor(maze: CornMaze) {
    this.figures = maze.alcoves.map((a, i) => ({
      id: i,
      kind: i % 2 === 0 ? 'scarecrow' : 'ghoul',
      col: a.col,
      row: a.row,
      homeX: a.x,
      homeZ: a.z,
      homeYaw: a.yaw,
      x: a.x,
      z: a.z,
      yaw: a.yaw,
      state: 'wait',
      t: 0,
      fired: false,
      speed: 0,
    }));
  }

  /** A new run (or a new visit): every figure may scare once more. */
  reset() {
    for (const f of this.figures) Object.assign(f, { x: f.homeX, z: f.homeZ, yaw: f.homeYaw, state: 'wait', t: 0, fired: false, speed: 0 });
  }

  /** Moves the figures for one step with you at (px, pz); `active` while haunted. Returns those that lunged now. */
  step(dt: number, px: number, pz: number, active: boolean): MazeHaunt[] {
    const out: MazeHaunt[] = [];
    for (const f of this.figures) {
      f.t += dt;
      f.speed = 0;
      const dx = px - f.x,
        dz = pz - f.z;
      const d = Math.hypot(dx, dz);
      if (f.state === 'wait') {
        if (active && !f.fired && d <= bolinasRules.maze.lunge) {
          Object.assign(f, { state: 'lunge', fired: true, t: 0 });
          out.push(f);
        }
      } else if (f.state === 'lunge') {
        if (d > 1e-3) f.yaw = Math.atan2(-dx, -dz);
        if (d > 0.8 && f.t < 1.4) {
          const step = Math.min(d - 0.8, 2.6 * dt);
          f.x += (dx / d) * step;
          f.z += (dz / d) * step;
          f.speed = 2.6;
        } else Object.assign(f, { state: 'hold', t: 0 });
      } else if (f.state === 'hold') {
        if (f.t > 1.5) Object.assign(f, { state: 'back', t: 0 });
      } else {
        const hx = f.homeX - f.x,
          hz = f.homeZ - f.z;
        const h = Math.hypot(hx, hz);
        if (h < 0.05) Object.assign(f, { x: f.homeX, z: f.homeZ, yaw: f.homeYaw, state: 'wait', t: 0 });
        else {
          const step = Math.min(h, 1.2 * dt);
          f.x += (hx / h) * step;
          f.z += (hz / h) * step;
          f.yaw = Math.atan2(-hx, -hz);
          f.speed = 1.2;
        }
      }
    }
    return out;
  }
}

const pumpkinColors: Record<PumpkinVariety, number> = { field: 0xe0701e, cinderella: 0xc9481c, lumina: 0xeee6d2, jarrahdale: 0x8fa79c };

/** A variety's body color. */
export const pumpkinColor = (v: PumpkinVariety) => pumpkinColors[v];

/** The patch's pumpkin number `id`: its variety, size and weight, the same on every device. */
function patchPumpkin(id: number): { variety: PumpkinVariety; radius: number; weight: number } {
  const kind = hash32(id * 41 + 5);
  const variety: PumpkinVariety = kind < 0.5 ? 'field' : kind < 0.7 ? 'cinderella' : kind < 0.85 ? 'lumina' : 'jarrahdale';
  const roll = hash32(id * 53 + 11);
  // Small 6–14 kg up to giant 115–175 kg prize pumpkins (the giants are field pumpkins).
  if (variety === 'field' && roll > 0.8) return { variety, radius: 0.68 + hash32(id * 101) * 0.14, weight: Math.round(115 + hash32(id * 103) * 60) };
  if (roll < 0.34) return { variety, radius: 0.24 + hash32(id * 71) * 0.08, weight: Math.round(6 + hash32(id * 73) * 8) };
  if (roll < 0.72) return { variety, radius: 0.34 + hash32(id * 79) * 0.1, weight: Math.round(18 + hash32(id * 83) * 22) };
  return { variety, radius: 0.48 + hash32(id * 89) * 0.12, weight: Math.round(48 + hash32(id * 97) * 38) };
}

/** The crate at the cannon's breech: where its six sit. */
export function crateSlots() {
  const out: { x: number; z: number }[] = [];
  const { x, z } = chunkinRules.crate;
  for (let i = 0; i < chunkinRules.shots; i++) out.push(cannonPoint(x + ((i % 3) - 1) * 0.42, z + (Math.floor(i / 3) - 0.5) * 0.42));
  return out;
}

/** The crate's rim over the ground, where its pumpkins sit. */
const crateTop = 0.5;

/** Runtime state for the Bolinas pumpkin patch, carried/loaded/rolling pumpkins, and corn maze. */
export class BolinasFarm {
  readonly stand: { x: number; y: number; z: number };
  readonly scarecrow: { x: number; y: number; z: number };
  readonly hayBales: HayBale[];
  readonly pumpkins: Pumpkin[];
  readonly maze: CornMaze;
  carried: Pumpkin | null = null;

  constructor(readonly groundAt: (x: number, z: number) => number) {
    const sx = bolinasRules.stand.x;
    const sz = bolinasRules.stand.z;
    this.stand = { x: sx, y: groundAt(sx, sz), z: sz };
    const scx = bolinasRules.scarecrow.x;
    const scz = bolinasRules.scarecrow.z;
    this.scarecrow = { x: scx, y: groundAt(scx, scz), z: scz };

    // The kids' pile (three below, two on top), and a few to sit on by the stand.
    const { x: px, z: pz } = bolinasRules.balePile;
    const baleSpots: [number, number, number, number][] = [
      [px, pz - 1.1, 0, 0],
      [px, pz, 0, 0],
      [px, pz + 1.1, 0, 0],
      [px, pz - 0.55, 0, 1],
      [px, pz + 0.55, 0, 1],
      [sx - 4.6, sz + 3.2, 0.15, 0],
      [sx + 4.4, sz - 3.4, -0.25, 0],
    ];
    this.hayBales = baleSpots.map(([x, z, yaw, level]) => ({ x, y: groundAt(px, pz) + level * 0.9, z, yaw }));

    const { x0, z0, rows, perRow, dx, dz } = bolinasRules.patch;
    const pumpkins: Pumpkin[] = [];
    const make = (id: number, x: number, z: number, y: number, kind: { variety: PumpkinVariety; radius: number; weight: number }, crate: boolean): Pumpkin => ({
      id,
      homeX: x,
      homeY: y,
      homeZ: z,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      ...kind,
      yaw: hash32(id * 7 + 1) * Math.PI * 2,
      crate,
      launched: false,
      carriedBy: null,
      loadedIn: null,
      smashed: false,
      smashedAt: 0,
    });
    let id = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < perRow; c++) {
        const x = x0 + c * dx + (hash32(id * 19 + 3) - 0.5) * 1.0;
        const z = z0 + r * dz + (hash32(id * 37 + 7) - 0.5) * 0.7;
        const kind = patchPumpkin(id);
        pumpkins.push(make(id, x, z, groundAt(x, z) + kind.radius * 0.88, kind, false));
        id++;
      }
    }
    // The cannon's six: small field pumpkins in the crate at its breech.
    for (const slot of crateSlots()) {
      const radius = 0.19 + hash32(id * 13) * 0.04;
      const kind = { variety: 'field' as const, radius, weight: Math.round(5 + hash32(id * 17) * 3) };
      pumpkins.push(make(id++, slot.x, slot.z, groundAt(slot.x, slot.z) + crateTop + radius * 0.8, kind, true));
    }
    this.pumpkins = pumpkins;
    this.maze = new CornMaze();
  }

  /** Finds the nearest pickable unsmashed pumpkin within `reach` m of (x, z) (not the cannon's crate). */
  nearestPickable(x: number, z: number, reach = 2.6): Pumpkin | null {
    let best: Pumpkin | null = null;
    let bestD = reach;
    for (const p of this.pumpkins) {
      if (p.smashed || p.carriedBy || p.loadedIn || p.launched || p.crate) continue;
      const d = Math.hypot(p.x - x, p.z - z) - p.radius;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Picks up pumpkin `id` on foot. */
  pickUp(id: number): boolean {
    if (this.carried) return false;
    const p = this.pumpkins.find((x) => x.id === id);
    if (!p || p.smashed || p.carriedBy || p.loadedIn || p.launched) return false;
    p.carriedBy = 'player';
    p.vx = p.vy = p.vz = 0;
    this.carried = p;
    return true;
  }

  /** Sets down the carried pumpkin at (x, y, z). */
  setDown(x: number, y: number, z: number): Pumpkin | null {
    const p = this.carried;
    if (!p) return null;
    p.carriedBy = null;
    p.x = x;
    p.y = y + p.radius * 0.88;
    p.z = z;
    p.vx = p.vy = p.vz = 0;
    this.carried = null;
    return p;
  }

  /** Sets the carried pumpkin on the stand's scale (its top `groundY` + 0.2 m). */
  setOnScale(groundY: number): Pumpkin | null {
    const { x, z } = bolinasRules.scale;
    return this.setDown(x, groundY + 0.2, z);
  }

  /** Hurls the carried pumpkin (e.g. Mr. Hangreen). */
  hurl(x: number, y: number, z: number, vx: number, vy: number, vz: number): Pumpkin | null {
    const p = this.carried;
    if (!p) return null;
    p.carriedBy = null;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    this.carried = null;
    return p;
  }

  /** Snaps the carried pumpkin into the first free cargo slot on `vehicleId`. */
  loadIntoVehicle(vehicleId: string, model: ModelId, rampOpen = 0): boolean {
    const p = this.carried;
    if (!p) return false;
    if (hasHold(model) && rampOpen <= 0.5) return false;
    const slots = vehicleCargoSlots(model);
    if (!slots.length) return false;
    const taken = new Set<number>();
    for (const q of this.pumpkins) {
      if (q.loadedIn?.vehicleId === vehicleId) taken.add(q.loadedIn.slot);
    }
    let free = -1;
    for (let i = 0; i < slots.length; i++) {
      if (!taken.has(i)) {
        free = i;
        break;
      }
    }
    if (free < 0) return false;
    p.carriedBy = null;
    p.loadedIn = { vehicleId, slot: free };
    p.vx = p.vy = p.vz = 0;
    this.carried = null;
    return true;
  }

  /** Unloads the last-loaded pumpkin from `vehicleId` into the player's hands. */
  unloadFromVehicle(vehicleId: string): Pumpkin | null {
    if (this.carried) return null;
    let best: Pumpkin | null = null;
    for (const q of this.pumpkins) {
      if (q.loadedIn?.vehicleId === vehicleId) {
        if (!best || q.loadedIn.slot > best.loadedIn!.slot) best = q;
      }
    }
    if (!best) return null;
    best.loadedIn = null;
    best.carriedBy = 'player';
    this.carried = best;
    return best;
  }

  /** Releases one loaded pumpkin out the rear cargo ramp of a C-130 Hercules into free-fall. */
  dropFromRamp(
    vehicleId: string,
    vehiclePos: { x: number; y: number; z: number },
    vehicleVel: { x: number; y: number; z: number },
    toWorld: (v: V3) => V3,
  ): Pumpkin | null {
    let best: Pumpkin | null = null;
    for (const q of this.pumpkins) {
      if (q.loadedIn?.vehicleId === vehicleId) {
        if (!best || q.loadedIn.slot > best.loadedIn!.slot) best = q;
      }
    }
    if (!best) return null;
    best.loadedIn = null;
    const exit = toWorld(new V3(0, 1.4, 7.6));
    best.x = exit.x;
    best.y = exit.y;
    best.z = exit.z;
    const bx = exit.x - vehiclePos.x;
    const bz = exit.z - vehiclePos.z;
    const bl = Math.hypot(bx, bz) || 1;
    best.vx = vehicleVel.x + (bx / bl) * 4;
    best.vy = vehicleVel.y - 2;
    best.vz = vehicleVel.z + (bz / bl) * 4;
    return best;
  }

  /** Counts pumpkins currently loaded on `vehicleId`. */
  loadedCount(vehicleId: string): number {
    let n = 0;
    for (const p of this.pumpkins) if (p.loadedIn?.vehicleId === vehicleId) n++;
    return n;
  }

  /** Keeps loaded pumpkins locked cleanly onto their vehicle's cargo slots. */
  syncLoaded(vehicles: Iterable<{ id: string; model: ModelId; toWorld(v: V3): V3 }>) {
    const map = new Map<string, { model: ModelId; toWorld(v: V3): V3 }>();
    for (const v of vehicles) map.set(v.id, v);
    for (const p of this.pumpkins) {
      if (!p.loadedIn || p.smashed) continue;
      const v = map.get(p.loadedIn.vehicleId);
      if (!v) {
        // Its vehicle's gone: it drops where it was.
        p.loadedIn = null;
        p.vy = -0.1;
        continue;
      }
      const slots = vehicleCargoSlots(v.model);
      const off = slots[p.loadedIn.slot];
      if (!off) continue;
      const w = v.toWorld(new V3(off[0], off[1] + p.radius * 0.55, off[2]));
      p.x = w.x;
      p.y = w.y;
      p.z = w.z;
    }
  }

  /** Smashes pumpkin `id` in place. */
  smash(id: number, time = 0): boolean {
    const p = this.pumpkins.find((x) => x.id === id);
    if (!p || p.smashed) return false;
    if (this.carried === p) this.carried = null;
    p.carriedBy = null;
    p.loadedIn = null;
    p.launched = false;
    p.smashed = true;
    p.smashedAt = time;
    p.vx = p.vy = p.vz = 0;
    return true;
  }

  /** Applies an impact/blast at (x, z), knocking or smashing pumpkins within `radius`. */
  strikeAt(x: number, z: number, radius: number, speed: number, smashThreshold = 12, time = 0): number[] {
    const smashed: number[] = [];
    for (const p of this.pumpkins) {
      if (p.smashed || p.carriedBy || p.loadedIn || p.launched) continue;
      const dx = p.x - x;
      const dz = p.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius + p.radius) continue;
      if (speed >= smashThreshold) {
        if (this.smash(p.id, time)) smashed.push(p.id);
      } else {
        const inv = d > 1e-3 ? 1 / d : 1;
        const massScale = Math.max(0.3, 1 - p.weight / 260);
        p.vx += dx * inv * speed * 0.85 * massScale;
        p.vz += dz * inv * speed * 0.85 * massScale;
        p.vy = Math.max(p.vy, speed * 0.35 * massScale);
      }
    }
    return smashed;
  }

  /** Steps free-moving/falling pumpkins and returns IDs smashed on hard impact. */
  stepPumpkins(dt: number, groundAt: (x: number, z: number) => number, time = 0): number[] {
    const smashed: number[] = [];
    for (const p of this.pumpkins) {
      if (p.smashed || p.carriedBy || p.loadedIn || p.launched) continue;
      const moving = Math.abs(p.vx) > 0.04 || Math.abs(p.vy) > 0.04 || Math.abs(p.vz) > 0.04;
      if (!moving) continue;
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gNow = groundAt(p.x, p.z) + p.radius * 0.88;
      if (p.y <= gNow) {
        const impact = -p.vy;
        p.y = gNow;
        if (impact > 10.5) {
          if (this.smash(p.id, time)) smashed.push(p.id);
          continue;
        }
        p.vy = impact > 2.2 ? impact * 0.32 : 0;
        const drag = Math.exp(-3.5 * dt);
        p.vx *= drag;
        p.vz *= drag;
        if (Math.hypot(p.vx, p.vz) < 0.08 && p.vy === 0) {
          p.vx = p.vz = 0;
        }
      }
    }
    return smashed;
  }

  /** Puts the cannon's six back in their crate for a new round. */
  refillCrate() {
    for (const p of this.pumpkins) if (p.crate) this.home(p);
  }

  private home(p: Pumpkin) {
    if (this.carried === p) this.carried = null;
    Object.assign(p, { x: p.homeX, y: p.homeY, z: p.homeZ, vx: 0, vy: 0, vz: 0, carriedBy: null, loadedIn: null, smashed: false, smashedAt: 0, launched: false });
  }

  /** Resets all pumpkins back to their rows for a fresh haul or new day. */
  resetPumpkins(groundAt: (x: number, z: number) => number = this.groundAt) {
    this.carried = null;
    for (const p of this.pumpkins) {
      this.home(p);
      p.y = groundAt(p.homeX, p.homeZ) + (p.crate ? crateTop + p.radius * 0.8 : p.radius * 0.88);
    }
  }
}

export function buildBolinasFarm(groundAt: (x: number, z: number) => number): BolinasFarm {
  return new BolinasFarm(groundAt);
}

/** Parking spot for the autumn-only farm tractor beside the Bolinas farm stand. */
export function tractorSpot(_farm: BolinasFarm): ParkingSpot {
  return {
    id: 'tractor',
    model: 'tractor',
    x: bolinasRules.tractor.x,
    z: bolinasRules.tractor.z,
    yaw: bolinasRules.tractor.yaw,
  };
}

export function pumpkinHaulMedal(weightKg: number): BolinasMedal | null {
  if (weightKg >= bolinasRules.haul.medals.gold) return 'Gold';
  if (weightKg >= bolinasRules.haul.medals.silver) return 'Silver';
  if (weightKg >= bolinasRules.haul.medals.bronze) return 'Bronze';
  return null;
}

/**
 * Timed pumpkin haul: bring the heaviest pumpkins to the farm stand before time runs out. A
 * pumpkin counts once it's set on the scale (then it goes onto the stand's display) or unloaded
 * from a vehicle at the stand, never while it's carried past (specs/52-autumn.md#r6--the-bolinas-farm).
 */
export class PumpkinHaulTry {
  readonly counted = new Set<number>();
  weight = 0;
  time = 0;
  done = false;
  readonly stand: { x: number; z: number };
  private shown = 0;

  constructor(farm: BolinasFarm) {
    this.stand = { x: farm.stand.x, z: farm.stand.z };
  }

  get count() {
    return this.counted.size;
  }

  get remaining() {
    return Math.max(0, bolinasRules.haul.duration - this.time);
  }

  private count1(p: Pumpkin) {
    this.counted.add(p.id);
    this.weight += p.weight;
  }

  step(dt: number, farm: BolinasFarm): Pumpkin[] {
    if (this.done) return [];
    this.time += dt;
    const newlyWeighed: Pumpkin[] = [];
    const { x, z } = bolinasRules.scale;
    for (const p of farm.pumpkins) {
      if (p.smashed || p.crate || p.carriedBy || p.loadedIn || p.launched || this.counted.has(p.id)) continue;
      if (Math.hypot(p.x - x, p.z - z) > bolinasRules.haul.scaleRadius) continue;
      this.count1(p);
      newlyWeighed.push(p);
      this.display(p, farm);
    }
    if (this.time >= bolinasRules.haul.duration) {
      this.done = true;
    }
    return newlyWeighed;
  }

  /** Onto the stand's display along its front, clearing the scale for the next. */
  display(p: Pumpkin, farm: BolinasFarm) {
    const k = this.shown++;
    p.carriedBy = null;
    p.loadedIn = null;
    p.x = this.stand.x - 2.4 + (k % 5) * 0.95;
    p.z = this.stand.z + 1.55 + Math.floor(k / 5) * 1.0;
    p.y = farm.groundAt(p.x, p.z) + p.radius * 0.88;
    p.vx = p.vy = p.vz = 0;
    if (farm.carried === p) farm.carried = null;
  }

  /** A pumpkin just unloaded from a vehicle with you at (x, z): counted if that's at the stand. */
  unloaded(p: Pumpkin, x: number, z: number): boolean {
    if (this.done || p.crate || this.counted.has(p.id)) return false;
    if (Math.hypot(x - this.stand.x, z - this.stand.z) > bolinasRules.haul.dropRadius) return false;
    this.count1(p);
    return true;
  }

  medal(): BolinasMedal | null {
    return pumpkinHaulMedal(this.weight);
  }
}

export function loadPumpkinHaulBest(storage: StorageLike | null | undefined): number {
  try {
    const raw = storage?.getItem(bolinasRules.haul.storageKey);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function savePumpkinHaulBest(storage: StorageLike | null | undefined, weightKg: number) {
  try {
    storage?.setItem(bolinasRules.haul.storageKey, String(Math.round(weightKg)));
  } catch {
    // Session-only storage fallback.
  }
}

export function cornMazeMedal(seconds: number): BolinasMedal | null {
  if (seconds <= 0) return null;
  if (seconds <= bolinasRules.maze.medals.gold) return 'Gold';
  if (seconds <= bolinasRules.maze.medals.silver) return 'Silver';
  if (seconds <= bolinasRules.maze.medals.bronze) return 'Bronze';
  return null;
}

export interface MazeRunnerState {
  x: number;
  y: number;
  z: number;
  onFoot: boolean;
  flying: boolean;
  /** The terrain's height under the runner (the lookout platform is the maze's own). */
  groundY: number;
}

/**
 * Timed on-foot run through the corn maze: punch all five stations (walking up to one punches
 * it) and come back out. Vehicles, flying and jumping over the stalks end it; standing on the
 * lookout doesn't. After dark the maze is haunted and a finish is Brave.
 */
export class CornMazeTry {
  readonly maze: CornMaze;
  time = 0;
  readonly punched: boolean[];
  /** The station punched by the last step, if any. */
  lastPunch = -1;
  done = false;
  disqualified = false;
  reason = '';
  private wasInside = false;

  constructor(
    maze: CornMaze,
    readonly haunted = false,
  ) {
    this.maze = maze;
    this.punched = maze.stations.map(() => false);
  }

  get punches() {
    return this.punched.filter(Boolean).length;
  }

  step(dt: number, runner: MazeRunnerState): 'punch' | 'finish' | 'incomplete' | 'disqualified' | null {
    this.lastPunch = -1;
    if (this.done || this.disqualified) return null;
    if (!runner.onFoot) {
      this.disqualified = true;
      this.reason = 'Corn maze run ended: stay on foot!';
      return 'disqualified';
    }
    const floor = runner.groundY + this.maze.floorAt(runner.x, runner.z);
    if (runner.flying || runner.y - floor > bolinasRules.maze.jumpDisqualify) {
      this.disqualified = true;
      this.reason = 'Corn maze run ended: no flying or jumping over the stalks!';
      return 'disqualified';
    }
    this.time += dt;
    const inside = this.maze.inside(runner.x, runner.z, 0.5);
    if (inside) {
      this.wasInside = true;
      for (const s of this.maze.stations) {
        if (this.punched[s.id] || Math.hypot(runner.x - s.x, runner.z - s.z) > bolinasRules.maze.punch) continue;
        this.punched[s.id] = true;
        this.lastPunch = s.id;
        return 'punch';
      }
      return null;
    }
    if (!this.wasInside) return null;
    this.wasInside = false;
    if (this.punched.every(Boolean)) {
      this.done = true;
      return 'finish';
    }
    return 'incomplete';
  }

  medal(): BolinasMedal | null {
    return this.done && !this.disqualified && this.punched.every(Boolean) ? cornMazeMedal(this.time) : null;
  }
}

export function loadCornMazeBest(storage: StorageLike | null | undefined): number | null {
  try {
    const raw = storage?.getItem(bolinasRules.maze.storageKey);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveCornMazeBest(storage: StorageLike | null | undefined, seconds: number) {
  try {
    storage?.setItem(bolinasRules.maze.storageKey, seconds.toFixed(1));
  } catch {
    // Session-only storage fallback.
  }
}
