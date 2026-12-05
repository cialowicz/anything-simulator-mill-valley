// Where snow lies in winter (specs/48-seasons.md#where-snow-lies): each spot's snow share, from
// 0 (never any) to 1 (the most there is), art-directed from height, the shore, which way the ground
// faces, its slope and its cover. It's worked out from what the map already has, so nothing new
// ships. The terrain carries it per vertex; everything else (roofs, trees, cars) works it out in
// the shader from height and the normal, by the same recipe (`shapeShareGLSL`).
import { BUILDING_BIT, Cover, closestOnSegment, type Point, type Terrain } from '../world/map';
import type { Snow, Surface } from '../physics/world';

export const snowShape = {
  /** Bare below `bare` m, `low` at `lowAt` m, rising smoothly to 1 at `fullAt` m. */
  bare: 3,
  low: 0.12,
  lowAt: 20,
  fullAt: 500,
  /** North-facing slopes hold up to this much more, south-facing this much less. */
  facing: 0.3,
  /** How steep (the sine of the slope) before facing counts in full. */
  facingFrom: 0.02,
  facingFull: 0.25,
  /** Slopes over 35° hold less, and over 50° none (sines). */
  holdFrom: Math.sin((35 * Math.PI) / 180),
  holdNone: Math.sin((50 * Math.PI) / 180),
  /** Under tree canopy there's this share as much. */
  wood: 0.5,
  /** Bare within `shoreBare` m of the bay, fading in over `shore` m. Only ground lower than `shoreBelow` m looks for the shore. */
  shoreBare: 10,
  shore: 40,
  shoreBelow: 15,
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The share from height alone. */
export function heightShare(h: number) {
  const s = snowShape;
  return h < s.lowAt ? s.low * smoothstep(s.bare, s.lowAt, h) : s.low + (1 - s.low) * smoothstep(s.lowAt, s.fullAt, h);
}

/** The share from height and which way a surface faces (its unit normal's y and z): what the shader works out. */
export function shapeShare(h: number, ny: number, nz: number) {
  const s = snowShape;
  const steep = Math.sqrt(Math.max(0, 1 - ny * ny));
  // +z is south, so a north-facing slope's normal points toward −z.
  const north = steep > s.facingFrom ? -nz / steep : 0;
  const facing = 1 + s.facing * north * smoothstep(s.facingFrom, s.facingFull, steep);
  const hold = 1 - smoothstep(s.holdFrom, s.holdNone, steep);
  return Math.max(0, Math.min(1, heightShare(h) * facing * hold));
}

/** GLSL for `shapeShare`, from the same numbers. */
export function shapeShareGLSL() {
  const s = snowShape;
  const f = (v: number) => v.toFixed(6);
  return `
float snowHeightShare(float h) {
  return h < ${f(s.lowAt)} ? ${f(s.low)} * smoothstep(${f(s.bare)}, ${f(s.lowAt)}, h)
                           : ${f(s.low)} + ${f(1 - s.low)} * smoothstep(${f(s.lowAt)}, ${f(s.fullAt)}, h);
}
float snowShapeShare(float h, vec3 n) {
  float steep = sqrt(max(0.0, 1.0 - n.y * n.y));
  float north = steep > ${f(s.facingFrom)} ? -n.z / steep : 0.0;
  float facing = 1.0 + ${f(s.facing)} * north * smoothstep(${f(s.facingFrom)}, ${f(s.facingFull)}, steep);
  float hold = 1.0 - smoothstep(${f(s.holdFrom)}, ${f(s.holdNone)}, steep);
  return clamp(snowHeightShare(h) * facing * hold, 0.0, 1.0);
}
`;
}

/** Distance (m) from grid point (c, r) to the bay's water, up to `shoreBare + shore`, by rings of 5 m. */
function shoreDistance(t: Terrain, c: number, r: number) {
  const s = snowShape;
  const reach = s.shoreBare + s.shore;
  const cells = Math.ceil(reach / t.cell);
  for (let k = 1; k <= cells; k++) {
    for (let a = 0; a < 16; a++) {
      const angle = (a / 16) * Math.PI * 2;
      const cc = Math.round(c + Math.cos(angle) * k),
        rr = Math.round(r + Math.sin(angle) * k);
      if (cc < 0 || rr < 0 || cc >= t.cols || rr >= t.rows) continue;
      if (t.height(rr * t.cols + cc) < 0) return (k - 0.5) * t.cell;
    }
  }
  return Infinity;
}

/** The snow share at grid point (c, r) of the terrain: shape, cover and the shore. */
export function gridShare(t: Terrain, c: number, r: number) {
  const s = snowShape;
  const i = r * t.cols + c;
  const h = t.height(i);
  if (h < 0) return 0;
  const cover = t.cover[i];
  const kind = cover & 15;
  if (kind === Cover.wetland || kind === Cover.sand || kind === Cover.water) return 0;
  // The smooth normal the terrain mesh lights it by.
  const hl = t.height(r * t.cols + Math.max(0, c - 1)),
    hr = t.height(r * t.cols + Math.min(t.cols - 1, c + 1));
  const hu = t.height(Math.max(0, r - 1) * t.cols + c),
    hd = t.height(Math.min(t.rows - 1, r + 1) * t.cols + c);
  const nx = hl - hr,
    nz = hu - hd,
    ny = 2 * t.cell;
  const l = Math.hypot(nx, ny, nz);
  let share = shapeShare(h, ny / l, nz / l);
  if (kind === Cover.wood && !(cover & BUILDING_BIT)) share *= s.wood;
  if (share > 0 && h < s.shoreBelow) share *= smoothstep(s.shoreBare, s.shoreBare + s.shore, shoreDistance(t, c, r));
  const floor = t.snowFloor?.get(i);
  return floor !== undefined ? Math.max(share, floor) : share;
}

/**
 * Packs snow down `lines` (the ski runs, specs/48-seasons.md#skiing): every grid point within
 * `half` m of one holds at least `share`, whatever its height, so a run stays white and skiable
 * down through the town's dusting. The points are marked changed for the terrain to be redrawn.
 */
export function packSnow(t: Terrain, lines: readonly (readonly Point[])[], half: number, share: number) {
  const floor = (t.snowFloor ??= new Map());
  for (const line of lines)
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1],
        b = line[k];
      const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - half - t.minX) / t.cell)),
        c1 = Math.min(t.cols - 1, Math.ceil((Math.max(a.x, b.x) + half - t.minX) / t.cell));
      const r0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - half - t.minZ) / t.cell)),
        r1 = Math.min(t.rows - 1, Math.ceil((Math.max(a.z, b.z) + half - t.minZ) / t.cell));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const x = t.minX + c * t.cell,
            z = t.minZ + r * t.cell;
          if (closestOnSegment(x, z, a, b).distance > half) continue;
          const i = r * t.cols + c;
          if ((floor.get(i) ?? 0) >= share) continue;
          floor.set(i, share);
          t.snowChanged.push({ x, z });
        }
    }
}

/** The snow share at a spot, from the nearest grid point. */
export function snowShare(t: Terrain, x: number, z: number) {
  const c = Math.round(Math.min(Math.max((x - t.minX) / t.cell, 0), t.cols - 1));
  const r = Math.round(Math.min(Math.max((z - t.minZ) / t.cell, 0), t.rows - 1));
  return gridShare(t, c, r);
}

/** Snow depth (cm) at a spot for the town's snow (cm at share 1). */
export const snowDepthAt = (t: Terrain, x: number, z: number, townSnow: number) => (townSnow > 0 ? snowShare(t, x, z) * townSnow : 0);

/** What snow lies on the ground for wheels and feet (specs/48-seasons.md#grip), in cm and by share. */
export const snowGround = {
  /** Off the roads: bare under this, packed to `powderFrom`, powder deeper. */
  packedFrom: 2,
  powderFrom: 15,
  /** Roads with a snow share under this are low: wet, or slush while it snows. Higher ones are packed by traffic. */
  lowRoad: 0.15,
  /** How deep packed snow stays on a road (cm). */
  roadPacked: 5,
  /** How wet bare ground is in winter, at least (0–1). */
  damp: 0.6,
};

/**
 * Snow, slush or ice under a wheel or a foot on `surface` at (x, z), for the town's snow (cm at
 * share 1) and how hard it's snowing or hailing now (0–1), and at least `floor` cm (a plow run's
 * storm); null for bare ground. Phase 1's rule for
 * the roads; specs/48-seasons.md#snow-on-the-roads adds packing, black ice and plowing on top.
 */
export function snowUnder(t: Terrain, x: number, z: number, surface: Surface, townSnow: number, falling: number, floor = 0): Snow | null {
  if (townSnow <= 0 || surface === 'water') return null;
  const g = snowGround;
  const share = snowShare(t, x, z);
  // A plow run's storm lays at least `floor` cm everywhere (specs/48-seasons.md#the-snowplow).
  const cm = Math.max(share * townSnow, floor);
  if (surface === 'pavement') {
    if (floor >= g.packedFrom) return { condition: 'powder', depth: cm / 100 };
    if (share < g.lowRoad) return share > 0 && falling > 0.1 ? { condition: 'slush', depth: cm / 100 } : null;
    return cm >= g.packedFrom ? { condition: 'packed', depth: Math.min(cm, g.roadPacked) / 100 } : null;
  }
  if (cm < g.packedFrom) return null;
  return { condition: cm > g.powderFrom ? 'powder' : 'packed', depth: cm / 100 };
}

/**
 * Snow on vehicles (specs/48-seasons.md#snow-on-vehicles): it settles on them once it has been
 * snowing for `settleAfter` s, covering them over `settle` s, and stays once it stops, until the
 * sun is up or the sky is sunny, when it melts away over `melt` s. Never in summer.
 */
export const carSnowRules = { settleAfter: 30, settle: 20, melt: 90 };

/** How much of their snow vehicles wear (0–1), and how long it has been snowing (s). */
export interface CarSnow {
  amount: number;
  snowingFor: number;
}

export function stepCarSnow(s: CarSnow, w: { winter: boolean; falling: boolean; sunUp: boolean; sunny: boolean }, dt: number): CarSnow {
  const r = carSnowRules;
  if (!w.winter) return { amount: 0, snowingFor: 0 };
  if (w.falling) {
    const snowingFor = s.snowingFor + dt;
    return { amount: snowingFor >= r.settleAfter ? Math.min(1, s.amount + dt / r.settle) : s.amount, snowingFor };
  }
  return { amount: w.sunUp || w.sunny ? Math.max(0, s.amount - dt / r.melt) : s.amount, snowingFor: 0 };
}
