// Ice on Richardson Bay in winter (specs/48-seasons.md#ice). Everything of the bay farther than
// 1,080 m from the middle of its mouth freezes, save an open channel up to the seaplane base, leads
// into the two marinas inside and open water round every dock. The ice is thin within 60 m of open
// water. It's worked out once on a 10 m grid: whether each cell is ice, and how far it is from open
// water, which the shaders read as a texture and the physics as solid ground.
import type { Point } from '../world/map';

export const iceRules = {
  /** The half-circle across the bay's mouth, Sausalito to Belvedere Island: open water within it. */
  center: { x: 5226, z: 5566 },
  radius: 1080,
  /**
   * The channel kept open from the seaplane base down the bay into the open half-circle, along the
   * water (a straight line would cross Sausalito), and its width (m). Its middle leg runs 1.2 km
   * straight, for a floatplane's takeoff.
   */
  channelTo: { x: 3041, z: 3068 },
  channelPath: [
    { x: 3041, z: 3068 },
    { x: 3650, z: 3300 },
    { x: 4800, z: 3650 },
    { x: 5226, z: 4500 },
  ] as Point[],
  channel: 80,
  /**
   * The marinas inside the ice, each with a lead this wide (m) to the channel: through its
   * basin's mouth (Clipper Yacht Harbor's opens round the east end of its breakwater), then straight on.
   */
  leadsFrom: { 'Clipper Yacht Harbor': [{ x: 4385, z: 3945 }, { x: 4445, z: 3905 }, { x: 4445, z: 3830 }], 'Richardson Bay Marina': [] } as Record<string, Point[]>,
  lead: 50,
  /** Open water kept round every dock (m). */
  dockClear: 60,
  /** Ice within this of open water is thin (m). */
  thin: 60,
  /** On thin ice: anything over `creak` kg makes it creak; over `heavy` kg it cracks after `crack` s and goes through. */
  creak: 400,
  heavy: 1500,
  crack: 2,
  /** Walkers, skaters and snowmobiles only go through in the last `light` m of it. */
  light: 20,
  /** A hole stays open for this many game hours, then refreezes. */
  holeHours: 10 / 60,
  /** How high the ice stands over the water (m). */
  top: 0.1,
  /** The grid's cell (m), and the area it covers. */
  cell: 10,
  minX: 900,
  minZ: 300,
  maxX: 7800,
  maxZ: 6200,
  /** Distance to open water is kept up to this far (m). */
  far: 120,
};

/** Richardson Bay's outline, as `waterName` knows it (src/gameplay/water.ts). */
export const richardsonBay: Point[] = [
  { x: 6236, z: 5954 },
  { x: 7641, z: 4953 },
  { x: 6851, z: 1503 },
  { x: 2460, z: 500 },
  { x: 1100, z: 1200 },
  { x: 1100, z: 3200 },
  { x: 2020, z: 3700 },
  { x: 4216, z: 5177 },
];

export function inRing(ring: Point[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/** Distance from (x, z) to the segment a–b. */
function toSegment(x: number, z: number, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** Where the bay's water is: true where (x, z) is under water deep enough to freeze over. */
export type WaterAt = (x: number, z: number) => boolean;

export interface IceSetting {
  /** Water to keep open round: every dock's ends. */
  docks: Point[];
  /** The marinas inside the ice, each led to the channel: from the marina through any points on its way. */
  marinas: Point[][];
}

/** The ice's grid: 0 open water or land, else 1 + the distance to open water in m (to `far`), and holes broken in it. */
export class IceField {
  readonly cols: number;
  readonly rows: number;
  /** Per cell: 0 not ice, else min(255, 1 + 2 × distance to open water in m). */
  readonly cells: Uint8Array;
  /** Holes broken through, until the game hour they refreeze. */
  holes: { x: number; z: number; r: number; until: number }[] = [];
  /** How high the ice stands over the water (m). */
  readonly height = iceRules.top;

  constructor(water: WaterAt, setting: IceSetting) {
    const r = iceRules;
    this.cols = Math.ceil((r.maxX - r.minX) / r.cell) + 1;
    this.rows = Math.ceil((r.maxZ - r.minZ) / r.cell) + 1;
    const n = this.cols * this.rows;
    // 0 land, 1 open water, 2 ice.
    const kind = new Uint8Array(n);
    const path = r.channelPath;
    const legs = path.slice(1).map((b, k) => ({ a: path[k], b }));
    // Each lead runs from its marina through its points, then on to the channel's nearest point.
    const leads = setting.marinas.flatMap((way) => {
      const m = way[way.length - 1];
      let best = { a: m, b: path[0] },
        bd = Infinity;
      for (const { a, b } of legs) {
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((m.x - a.x) * dx + (m.z - a.z) * dz) / (dx * dx + dz * dz)));
        const p = { x: a.x + dx * t, z: a.z + dz * t };
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        if (d < bd) {
          bd = d;
          best = { a: m, b: p };
        }
      }
      return [...way.slice(1).map((b, k) => ({ a: way[k], b })), best];
    });
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) {
        const x = r.minX + i * r.cell,
          z = r.minZ + j * r.cell;
        if (!water(x, z)) continue;
        const open =
          !inRing(richardsonBay, x, z) ||
          Math.hypot(x - r.center.x, z - r.center.z) <= r.radius ||
          legs.some((l) => toSegment(x, z, l.a, l.b) <= r.channel / 2) ||
          Math.hypot(x - r.channelTo.x, z - r.channelTo.z) <= r.dockClear ||
          leads.some((l) => toSegment(x, z, l.a, l.b) <= r.lead / 2) ||
          setting.docks.some((d) => Math.hypot(x - d.x, z - d.z) <= r.dockClear);
        kind[j * this.cols + i] = open ? 1 : 2;
      }
    // Distance from open water through the ice: two chamfer passes over the grid.
    const far = 1e9;
    const dist = new Float32Array(n).fill(far);
    for (let k = 0; k < n; k++) if (kind[k] === 1) dist[k] = 0;
    const c = r.cell,
      d = c * Math.SQRT2;
    const relax = (k: number, other: number, step: number) => {
      if (dist[other] + step < dist[k]) dist[k] = dist[other] + step;
    };
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < this.cols; i++) {
        const k = j * this.cols + i;
        if (kind[k] !== 2) continue;
        if (i > 0) relax(k, k - 1, c);
        if (j > 0) {
          relax(k, k - this.cols, c);
          if (i > 0) relax(k, k - this.cols - 1, d);
          if (i < this.cols - 1) relax(k, k - this.cols + 1, d);
        }
      }
    for (let j = this.rows - 1; j >= 0; j--)
      for (let i = this.cols - 1; i >= 0; i--) {
        const k = j * this.cols + i;
        if (kind[k] !== 2) continue;
        if (i < this.cols - 1) relax(k, k + 1, c);
        if (j < this.rows - 1) {
          relax(k, k + this.cols, c);
          if (i < this.cols - 1) relax(k, k + this.cols + 1, d);
          if (i > 0) relax(k, k + this.cols - 1, d);
        }
      }
    this.cells = new Uint8Array(n);
    // Ice meets open water half a cell out from its first cell.
    for (let k = 0; k < n; k++) if (kind[k] === 2) this.cells[k] = Math.min(255, 1 + Math.round(2 * Math.max(0, Math.min(r.far, dist[k] - c / 2))));
  }

  private cell(x: number, z: number) {
    const r = iceRules;
    const i = Math.round((x - r.minX) / r.cell),
      j = Math.round((z - r.minZ) / r.cell);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return 0;
    return this.cells[j * this.cols + i];
  }

  /** Whether (x, z) is under a hole broken through the ice. */
  private inHole(x: number, z: number) {
    for (const h of this.holes) if (Math.hypot(x - h.x, z - h.z) < h.r) return true;
    return false;
  }

  /** Whether there's ice at (x, z). */
  frozen(x: number, z: number) {
    return this.cell(x, z) > 0 && !this.inHole(x, z);
  }

  /** How far (x, z) is from open water through the ice (m), or 0 where it isn't ice. */
  edge(x: number, z: number) {
    const v = this.cell(x, z);
    return v > 0 && !this.inHole(x, z) ? (v - 1) / 2 : 0;
  }

  /** Whether the ice at (x, z) is thin, within `iceRules.thin` of open water. */
  thin(x: number, z: number) {
    const e = this.edge(x, z);
    return e > 0 && e < iceRules.thin;
  }

  /** The grid for the shaders, with the holes opened in it. */
  picture() {
    const out = this.cells.slice();
    const r = iceRules;
    for (const h of this.holes) {
      const i0 = Math.floor((h.x - h.r - r.minX) / r.cell),
        i1 = Math.ceil((h.x + h.r - r.minX) / r.cell);
      const j0 = Math.floor((h.z - h.r - r.minZ) / r.cell),
        j1 = Math.ceil((h.z + h.r - r.minZ) / r.cell);
      for (let j = Math.max(0, j0); j <= Math.min(this.rows - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(this.cols - 1, i1); i++)
          if (Math.hypot(r.minX + i * r.cell - h.x, r.minZ + j * r.cell - h.z) < h.r + r.cell / 2) out[j * this.cols + i] = 0;
    }
    return out;
  }

  /** Breaks a hole `r` m across through the ice, open until game hour `until`. */
  breakThrough(x: number, z: number, r: number, until: number) {
    this.holes.push({ x, z, r, until });
  }

  /** Refreezes holes whose time is up: true if any did. */
  refreeze(hours: number) {
    const before = this.holes.length;
    this.holes = this.holes.filter((h) => h.until > hours);
    return this.holes.length !== before;
  }

  /** The way toward open water from (x, z) through the ice, as a unit vector, or null on open water. */
  outward(x: number, z: number) {
    const s = iceRules.cell;
    const gx = this.edge(x + s, z) - this.edge(x - s, z),
      gz = this.edge(x, z + s) - this.edge(x, z - s);
    const l = Math.hypot(gx, gz);
    return l > 1e-6 ? { x: -gx / l, z: -gz / l } : null;
  }
}

/** Whether a vehicle or person of `mass` kg at `edge` m from open water goes through the ice: `light` ones only near its very edge. */
export const breaksUnder = (mass: number, edge: number, light: boolean) =>
  edge > 0 && (light ? edge < iceRules.light : mass > iceRules.heavy && edge < iceRules.thin);

/** The ice for the map: its water from the terrain, open round its docks and led to its marinas inside the ice. */
export function iceFor(world: { terrain: { heightAt(x: number, z: number): number }; waterLevel: number; docks: readonly { a: Point; b: Point }[] }, marinas: readonly { name: string; anchor: Point }[]) {
  return new IceField((x, z) => world.terrain.heightAt(x, z) < world.waterLevel - 0.05, {
    docks: world.docks.flatMap((d) => [d.a, d.b, { x: (d.a.x + d.b.x) / 2, z: (d.a.z + d.b.z) / 2 }]),
    marinas: marinas.filter((m) => m.name in iceRules.leadsFrom).map((m) => [m.anchor, ...iceRules.leadsFrom[m.name]]),
  });
}

/** Something on the ice: a vehicle, a walker or a skater, by an id that stays the same while it's there. */
export interface OnIce {
  id: string;
  x: number;
  z: number;
  mass: number;
  /** Walkers, skaters and snowmobiles: safe until the last 20 m. */
  light: boolean;
  /** How big a hole it makes going through (m across). */
  size: number;
}

/**
 * Watches what's on thin ice (specs/48-seasons.md#how-ice-behaves): anything heavier than 400 kg
 * makes it creak, and what's too heavy for where it stands cracks it after 2 s and goes through.
 */
export class IceWatch {
  private time = new Map<string, number>();

  constructor(private readonly ice: IceField) {}

  /**
   * Steps `dt` s at game hour `hours`: which ids creak, which just started cracking it (the 2 s
   * before they go through), and which broke through (a hole is opened under them).
   */
  step(dt: number, hours: number, on: readonly OnIce[]) {
    const r = iceRules;
    const creaking: string[] = [];
    const cracking: OnIce[] = [];
    const broke: OnIce[] = [];
    const seen = new Set<string>();
    for (const o of on) {
      const edge = this.ice.edge(o.x, o.z);
      if (edge <= 0 || edge >= r.thin) continue;
      if (o.mass > r.creak) creaking.push(o.id);
      if (!breaksUnder(o.mass, edge, o.light)) continue;
      seen.add(o.id);
      if (!this.time.has(o.id)) cracking.push(o);
      const t = (this.time.get(o.id) ?? 0) + dt;
      if (t >= r.crack) {
        this.ice.breakThrough(o.x, o.z, Math.max(3, o.size), hours + r.holeHours);
        broke.push(o);
        this.time.delete(o.id);
      } else this.time.set(o.id, t);
    }
    // Stepping off the thin part lets it settle again.
    for (const id of this.time.keys()) if (!seen.has(id)) this.time.delete(id);
    this.ice.refreeze(hours);
    return { creaking, cracking, broke };
  }
}
