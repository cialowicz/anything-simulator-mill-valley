// Bolinas pumpkin patch, farm tractor hay-wagon, pumpkin cargo/physics, pumpkin haul,
// and solid-walled corn maze (specs/52-autumn.md#the-bolinas-pumpkin-patch).
import { V3 } from '../physics/math';
import type { Contact } from '../physics/world';
import type { ParkingSpot } from './fleet';
import { saveKeys } from './saves';
import { specs, type ModelId } from './vehicles';
import type { Vec3 } from '../world/lowpoly';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type BolinasMedal = 'Bronze' | 'Silver' | 'Gold';

/** Rules and Bolinas Mesa farmland layout (off Mesa Road, >2 km east of Bolinas Mesa Air Base). */
export const bolinasRules = {
  /** Farm stand & weighing scale beside Mesa Road on flat open Bolinas Mesa. */
  stand: { x: -13355, z: -400 },
  /** Farm tractor parked beside the farm stand in autumn only. */
  tractor: { x: -13347, z: -393, yaw: Math.PI * 0.5 },
  /** Cultivated pumpkin patch rows west of the farm stand (at least 11 m from the weighing stand). */
  patch: { x0: -13396, z0: -420, rows: 6, perRow: 8, dx: 4.1, dz: 6.2 },
  /** Scarecrow overlooking the patch. */
  scarecrow: { x: -13379, z: -400 },
  /** Pumpkin haul timed run rules. */
  haul: {
    duration: 150,
    dropRadius: 7.5,
    medals: { bronze: 120, silver: 260, gold: 450 },
    storageKey: saveKeys.pumpkinHaul.key,
  },
  /** Solid-walled corn maze immediately west of the pumpkin patch. */
  maze: {
    x0: -13432,
    z0: -416.2,
    cols: 9,
    rows: 9,
    cellSize: 3.6,
    wallHeight: 2.8,
    wallHalf: 0.36,
    jumpDisqualify: 2.25,
    medals: { gold: 45, silver: 70, bronze: 105 },
    storageKey: saveKeys.cornMaze.key,
  },
};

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
  if (model === 'spooky') {
    // 12 slots along the C-130 Hercules cargo hold (loaded when the rear ramp is open).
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
    spec.style !== 'plow'
  ) {
    // 1 trunk / rear-deck slot on everyday cars, SUVs and trucks.
    return [[0, 0.96, spec.length * 0.34]];
  }
  return [];
}

export interface Pumpkin {
  id: number;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  weight: number;
  color: number;
  carriedBy: 'player' | null;
  loadedIn: { vehicleId: string; slot: number } | null;
  smashed: boolean;
  /** World time or counter of smash for visual splat particles. */
  smashedAt: number;
}

export interface HayBale {
  x: number;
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

/** Deterministic 9x9 solid-walled corn maze beside the Bolinas pumpkin patch. */
export class CornMaze {
  readonly x0 = bolinasRules.maze.x0;
  readonly z0 = bolinasRules.maze.z0;
  readonly cols = bolinasRules.maze.cols;
  readonly rows = bolinasRules.maze.rows;
  readonly cellSize = bolinasRules.maze.cellSize;
  readonly wallHeight = bolinasRules.maze.wallHeight;
  readonly wallHalf = bolinasRules.maze.wallHalf;
  readonly walls: MazeWall[];
  readonly entrance: { x: number; z: number; col: number; row: number };
  readonly center: { x: number; z: number; col: number; row: number };
  /** Bitmask of open passages per cell: 1=N(-z), 2=E(+x), 4=S(+z), 8=W(-x). */
  private readonly open: Uint8Array;

  constructor() {
    const { cols, rows, cellSize, x0, z0 } = this;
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
    const dirs: readonly { dc: number; dr: number; bit: number; opp: number }[] = [
      { dc: 0, dr: -1, bit: 1, opp: 4 },
      { dc: 1, dr: 0, bit: 2, opp: 8 },
      { dc: 0, dr: 1, bit: 4, opp: 1 },
      { dc: -1, dr: 0, bit: 8, opp: 2 },
    ];
    while (stack.length) {
      const [c, r] = stack[stack.length - 1];
      const candidates: typeof dirs[number][] = [];
      for (const d of dirs) {
        const nc = c + d.dc;
        const nr = r + d.dr;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && !visited[idx(nc, nr)]) {
          candidates.push(d);
        }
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
    // Open east entrance wall on (enterCol, enterRow).
    open[idx(enterCol, enterRow)] |= 2;
    this.open = open;

    // Build wall segments from closed cell edges.
    const walls: MazeWall[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx0 = x0 + c * cellSize;
        const cz0 = z0 + r * cellSize;
        const cx1 = cx0 + cellSize;
        const cz1 = cz0 + cellSize;
        const mask = open[idx(c, r)];
        // North wall (only emit for top row or closed internal boundary).
        if (r === 0 && !(mask & 1)) walls.push({ x1: cx0, z1: cz0, x2: cx1, z2: cz0 });
        // West wall (only emit for left col).
        if (c === 0 && !(mask & 8)) walls.push({ x1: cx0, z1: cz0, x2: cx0, z2: cz1 });
        // South wall (every cell whose south neighbor isn't connected).
        if (!(mask & 4)) walls.push({ x1: cx0, z1: cz1, x2: cx1, z2: cz1 });
        // East wall (every cell whose east neighbor isn't connected, except entrance).
        if (!(mask & 2)) walls.push({ x1: cx1, z1: cz0, x2: cx1, z2: cz1 });
      }
    }
    this.walls = walls;
    this.entrance = {
      col: enterCol,
      row: enterRow,
      x: x0 + (enterCol + 0.5) * cellSize,
      z: z0 + (enterRow + 0.5) * cellSize,
    };
    this.center = {
      col: centerCol,
      row: centerRow,
      x: x0 + (centerCol + 0.5) * cellSize,
      z: z0 + (centerRow + 0.5) * cellSize,
    };
  }

  /** True if (x, z) lies inside the corn maze footprint. */
  inside(x: number, z: number, margin = 0): boolean {
    const w = this.cols * this.cellSize;
    const h = this.rows * this.cellSize;
    return x >= this.x0 - margin && x <= this.x0 + w + margin && z >= this.z0 - margin && z <= this.z0 + h + margin;
  }

  /** Solid collision check against the 2.8 m tall corn-stalk walls. */
  solidContact(x: number, z: number, radius: number, bottom: number, top: number, groundAt: (x: number, z: number) => number): Contact | null {
    if (!this.inside(x, z, radius + this.wallHalf + 0.5)) return null;
    const gy = groundAt(x, z);
    if (bottom >= gy + this.wallHeight || top <= gy - 0.5) return null;
    const reach = radius + this.wallHalf;
    let best: Contact | null = null;
    for (const w of this.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / len2));
      const px = w.x1 + dx * t;
      const pz = w.z1 + dz * t;
      const ox = x - px;
      const oz = z - pz;
      const d = Math.hypot(ox, oz);
      if (d < reach) {
        const depth = reach - d;
        if (!best || depth > best.depth) {
          const nx = d > 1e-4 ? ox / d : 1;
          const nz = d > 1e-4 ? oz / d : 0;
          best = { nx, nz, depth };
        }
      }
    }
    return best;
  }

  /** BFS verification that the center cell is reachable from the entrance. */
  solvable(): boolean {
    const { cols, rows, entrance, center, open } = this;
    const seen = new Uint8Array(cols * rows);
    const q: [number, number][] = [[entrance.col, entrance.row]];
    seen[entrance.row * cols + entrance.col] = 1;
    const dirs: readonly [number, number, number][] = [
      [0, -1, 1],
      [1, 0, 2],
      [0, 1, 4],
      [-1, 0, 8],
    ];
    while (q.length) {
      const [c, r] = q.shift()!;
      if (c === center.col && r === center.row) return true;
      const m = open[r * cols + c];
      for (const [dc, dr, bit] of dirs) {
        if (!(m & bit)) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const k = nr * cols + nc;
        if (!seen[k]) {
          seen[k] = 1;
          q.push([nc, nr]);
        }
      }
    }
    return false;
  }
}

const pumpkinColors = [0xd96b1e, 0xe47a24, 0xc95a18, 0xe8902a, 0xdd6f20, 0xce621a];

/** Runtime state for the Bolinas pumpkin patch, carried/loaded/rolling pumpkins, and corn maze. */
export class BolinasFarm {
  readonly stand: { x: number; y: number; z: number };
  readonly scarecrow: { x: number; y: number; z: number };
  readonly hayBales: HayBale[];
  readonly pumpkins: Pumpkin[];
  readonly maze: CornMaze;
  carried: Pumpkin | null = null;

  constructor(groundAt: (x: number, z: number) => number) {
    const sx = bolinasRules.stand.x;
    const sz = bolinasRules.stand.z;
    this.stand = { x: sx, y: groundAt(sx, sz), z: sz };
    const scx = bolinasRules.scarecrow.x;
    const scz = bolinasRules.scarecrow.z;
    this.scarecrow = { x: scx, y: groundAt(scx, scz), z: scz };

    const baleSpots: [number, number, number][] = [
      [sx - 4.2, sz - 4.8, 0.1],
      [sx - 4.2, sz + 4.8, -0.15],
      [sx + 3.5, sz - 5.2, 0.3],
      [sx - 10, sz - 18, 0.05],
      [sx - 24, sz + 18, -0.2],
      [sx - 38, sz - 19, 0.12],
    ];
    this.hayBales = baleSpots.map(([x, z, yaw]) => ({ x, y: groundAt(x, z), z, yaw }));

    const { x0, z0, rows, perRow, dx, dz } = bolinasRules.patch;
    const pumpkins: Pumpkin[] = [];
    let id = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < perRow; c++) {
        const jx = (hash32(id * 19 + 3) - 0.5) * 1.6;
        const jz = (hash32(id * 37 + 7) - 0.5) * 1.6;
        const x = x0 + c * dx + jx;
        const z = z0 + r * dz + jz;
        const roll = hash32(id * 53 + 11);
        // Varied sizes from small 6–12 kg up to giant 110–175 kg prize pumpkins.
        let radius: number;
        let weight: number;
        if (roll < 0.32) {
          radius = 0.24 + hash32(id * 71) * 0.08;
          weight = Math.round(6 + hash32(id * 73) * 8);
        } else if (roll < 0.68) {
          radius = 0.34 + hash32(id * 79) * 0.1;
          weight = Math.round(18 + hash32(id * 83) * 22);
        } else if (roll < 0.88) {
          radius = 0.48 + hash32(id * 89) * 0.12;
          weight = Math.round(48 + hash32(id * 97) * 38);
        } else {
          radius = 0.68 + hash32(id * 101) * 0.14;
          weight = Math.round(115 + hash32(id * 103) * 60);
        }
        const y = groundAt(x, z) + radius * 0.88;
        pumpkins.push({
          id,
          homeX: x,
          homeZ: z,
          x,
          y,
          z,
          vx: 0,
          vy: 0,
          vz: 0,
          radius,
          weight,
          color: pumpkinColors[id % pumpkinColors.length],
          carriedBy: null,
          loadedIn: null,
          smashed: false,
          smashedAt: 0,
        });
        id++;
      }
    }
    this.pumpkins = pumpkins;
    this.maze = new CornMaze();
  }

  /** Finds the nearest pickable unsmashed pumpkin within `reach` m of (x, z). */
  nearestPickable(x: number, z: number, reach = 2.6): Pumpkin | null {
    let best: Pumpkin | null = null;
    let bestD = reach;
    for (const p of this.pumpkins) {
      if (p.smashed || p.carriedBy || p.loadedIn) continue;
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
    if (!p || p.smashed || p.carriedBy || p.loadedIn) return false;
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
    if (model === 'spooky' && rampOpen <= 0.5) return false;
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

  /** Unloads the last-loaded pumpkin from `vehicleId` into the player's hands (or at (x, y, z)). */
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
        p.loadedIn = null;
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
    p.smashed = true;
    p.smashedAt = time;
    p.vx = p.vy = p.vz = 0;
    return true;
  }

  /** Applies an impact/blast at (x, z), knocking or smashing pumpkins within `radius`. */
  strikeAt(x: number, z: number, radius: number, speed: number, smashThreshold = 12, time = 0): number[] {
    const smashed: number[] = [];
    for (const p of this.pumpkins) {
      if (p.smashed || p.carriedBy || p.loadedIn) continue;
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
      if (p.smashed || p.carriedBy || p.loadedIn) continue;
      const moving = Math.abs(p.vx) > 0.04 || Math.abs(p.vy) > 0.04 || Math.abs(p.vz) > 0.04;
      const gy = groundAt(p.x, p.z) + p.radius * 0.88;
      if (!moving && Math.abs(p.y - gy) < 0.05) continue;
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

  /** Resets all pumpkins back to their rows for a fresh haul or new day. */
  resetPumpkins(groundAt: (x: number, z: number) => number) {
    this.carried = null;
    for (const p of this.pumpkins) {
      p.x = p.homeX;
      p.z = p.homeZ;
      p.y = groundAt(p.homeX, p.homeZ) + p.radius * 0.88;
      p.vx = p.vy = p.vz = 0;
      p.carriedBy = null;
      p.loadedIn = null;
      p.smashed = false;
      p.smashedAt = 0;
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

/** Timed pumpkin haul challenge: bring the heaviest pumpkins to the farm stand before time runs out. */
export class PumpkinHaulTry {
  readonly counted = new Set<number>();
  weight = 0;
  time = 0;
  done = false;
  readonly stand: { x: number; z: number };

  constructor(farm: BolinasFarm) {
    this.stand = { x: farm.stand.x, z: farm.stand.z };
  }

  get count() {
    return this.counted.size;
  }

  get remaining() {
    return Math.max(0, bolinasRules.haul.duration - this.time);
  }

  step(dt: number, farm: BolinasFarm): Pumpkin[] {
    if (this.done) return [];
    this.time += dt;
    const newlyWeighed: Pumpkin[] = [];
    for (const p of farm.pumpkins) {
      if (p.smashed || this.counted.has(p.id)) continue;
      if (Math.hypot(p.x - this.stand.x, p.z - this.stand.z) <= bolinasRules.haul.dropRadius) {
        this.counted.add(p.id);
        this.weight += p.weight;
        newlyWeighed.push(p);
      }
    }
    if (this.time >= bolinasRules.haul.duration) {
      this.done = true;
    }
    return newlyWeighed;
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
  groundY: number;
}

/** Timed on-foot run into the center of the Bolinas corn maze and back out the entrance. */
export class CornMazeTry {
  readonly maze: CornMaze;
  time = 0;
  reachedCenter = false;
  done = false;
  disqualified = false;
  reason = '';

  constructor(maze: CornMaze) {
    this.maze = maze;
  }

  step(dt: number, runner: MazeRunnerState): 'center' | 'finish' | 'disqualified' | null {
    if (this.done || this.disqualified) return null;
    if (!runner.onFoot) {
      this.disqualified = true;
      this.reason = 'Corn maze run ended: stay on foot!';
      return 'disqualified';
    }
    if (runner.flying || runner.y - runner.groundY > bolinasRules.maze.jumpDisqualify) {
      this.disqualified = true;
      this.reason = 'Corn maze run ended: no flying or jumping over the stalks!';
      return 'disqualified';
    }
    this.time += dt;
    if (!this.reachedCenter) {
      if (Math.hypot(runner.x - this.maze.center.x, runner.z - this.maze.center.z) <= 2.4) {
        this.reachedCenter = true;
        return 'center';
      }
    } else if (runner.x > this.maze.x0 + this.maze.cols * this.maze.cellSize) {
      this.done = true;
      return 'finish';
    }
    return null;
  }

  medal(): BolinasMedal | null {
    return this.done && !this.disqualified ? cornMazeMedal(this.time) : null;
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
