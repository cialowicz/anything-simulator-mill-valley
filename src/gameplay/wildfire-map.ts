// Where wildfires burn on the real map (specs/42-jobs.md#wildfires): grass, scrub and wild land,
// never roads, town or water, or within 30 m of a building (no home ever burns); and where one can start, near a road or fire road the
// wildland engine can reach, well away from houses, a drive from Throckmorton Ridge.
import { BUILDING_BIT, type Building, Cover, Kind, ROAD_BIT, type MillValley, type Point } from '../world/map';
import type { WildGround } from './wildfire';
import { wildfireRules } from './wildfire';
import { fireRules } from './fires';

/**
 * How far from the station a wildfire starts, m; how far from buildings, m;
 * how far apart the spots are, m; how far off the road, m; and the steepest grade it starts on,
 * so the wildland engine can stop beside it and reach it.
 */
export const wildfireSpotRules = { near: 600, far: 3000, buildings: 80, apart: 150, off: 25, grade: 0.3 };

/**
 * No home ever burns (specs/42-jobs.md#no-home-ever-burns): nothing within `clear` m of any
 * building can catch. `cell` is the size of the squares buildings are looked up by, m.
 */
export const homeRules = { clear: 30, cell: 64 };

/** The buildings by the squares they stand in, for each map. */
const strips = new WeakMap<MillValley, Map<string, Building[]>>();

/** Whether (x, z) is within `clear` m of a building, by its bounds (so never too close). */
export function nearHome(world: MillValley, x: number, z: number, clear = homeRules.clear) {
  const { cell } = homeRules;
  const gap = (b: Building) => Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
  let grid = strips.get(world);
  if (!grid) {
    grid = new Map();
    for (const b of world.buildings)
      for (let i = Math.floor(b.minX / cell); i <= Math.floor(b.maxX / cell); i++)
        for (let j = Math.floor(b.minZ / cell); j <= Math.floor(b.maxZ / cell); j++) {
          const key = `${i},${j}`;
          const list = grid.get(key);
          if (list) list.push(b);
          else grid.set(key, [b]);
        }
    strips.set(world, grid);
  }
  for (let i = Math.floor((x - clear) / cell); i <= Math.floor((x + clear) / cell); i++)
    for (let j = Math.floor((z - clear) / cell); j <= Math.floor((z + clear) / cell); j++)
      if (grid.get(`${i},${j}`)?.some((b) => gap(b) < clear)) return true;
  return false;
}

const burns = new Set<number>([Cover.wild, Cover.scrub, Cover.grass]);

/** The ground a wildfire spreads over on the map. */
export function wildGround(world: MillValley, layer: 'survey' | 'current' = 'current'): WildGround {
  return {
    burnable(x, z) {
      const c = world.terrain.coverAt(x, z);
      if (c & (ROAD_BIT | BUILDING_BIT) || !burns.has(c & 15)) return false;
      if (world.terrain.heightAt(x, z) < world.waterLevel + 0.5 || nearHome(world, x, z)) return false;
      const road = world.roadAt(x, z);
      if (layer === 'survey' && world.lagunitas) return !road || road.index >= world.lagunitas.firstRoad;
      return !road && !world.lagunitas?.clears(x, z) && !world.lagunitas?.onCourse(x, z);
    },
    height: (x, z) => world.terrain.heightAt(x, z),
  };
}

/**
 * Where a wildfire can start, `near`–`far` m from `station`: a little off a road or fire road,
 * on ground that burns with burnable ground all round it, no steeper than `grade`, at least
 * `buildings` m from any building, the spots `apart` m apart.
 */
export function wildfireSpots(world: MillValley, station: Point, ground = wildGround(world)): Point[] {
  const R = wildfireSpotRules;
  const cell = wildfireRules.cell;
  const far = (p: Point) => Math.hypot(p.x - station.x, p.z - station.z);
  const near = world.buildings.filter((b) => Math.hypot((b.minX + b.maxX) / 2 - station.x, (b.minZ + b.maxZ) / 2 - station.z) < R.far + R.buildings + 200);
  const clearOfBuildings = (p: Point) =>
    near.every((b) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ)) >= R.buildings);
  const h = (x: number, z: number) => world.terrain.heightAt(x, z);
  const steepness = (p: Point) => Math.max(Math.abs(h(p.x + cell, p.z) - h(p.x - cell, p.z)), Math.abs(h(p.x, p.z + cell) - h(p.x, p.z - cell))) / (2 * cell);
  const spots: Point[] = [];
  for (const e of world.edges) {
    if (e.kind > Kind.Track) continue;
    for (let i = 1; i < e.points.length; i += 3) {
      const a = e.points[i - 1],
        b = e.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      // Off to either side of the road, square to it.
      for (const side of [-1, 1]) {
        const p = { x: b.x + (-(b.z - a.z) / len) * R.off * side, z: b.z + ((b.x - a.x) / len) * R.off * side };
        const d = far(p);
        if (d < R.near || d > R.far || spots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < R.apart)) continue;
        if (![[0, 0], [cell, 0], [-cell, 0], [0, cell], [0, -cell]].every(([dx, dz]) => ground.burnable(p.x + dx, p.z + dz))) continue;
        if (steepness(p) > R.grade || !clearOfBuildings(p)) continue;
        spots.push(p);
      }
    }
  }
  return spots;
}

/**
 * Where Chief Ruiz's brush fires start: how far from the station, m; how far off the street, m;
 * how far up or down from it, m, so the engine's cannon reaches them; and how far apart, m.
 */
export const brushFireSpotRules = { near: 500, far: 2500, off: 20, rise: 8, apart: 90 };

/** Brush beside the streets round the station, every patch of a fire there clear of every building (specs/42-jobs.md#fires). */
export function brushFireSpots(world: MillValley, station: Point, ground = wildGround(world)): (Point & { curb: Point })[] {
  const R = brushFireSpotRules;
  const spots: (Point & { curb: Point })[] = [];
  for (const e of world.edges) {
    if (e.kind > Kind.Service) continue;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const side of [-1, 1]) {
        const p = { x: b.x + (-(b.z - a.z) / len) * R.off * side, z: b.z + ((b.x - a.x) / len) * R.off * side };
        const d = Math.hypot(p.x - station.x, p.z - station.z);
        if (d < R.near || d > R.far || spots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < R.apart)) continue;
        if (!ground.burnable(p.x, p.z) || nearHome(world, p.x, p.z, homeRules.clear + fireRules.spread)) continue;
        const curb = world.streetNear(p.x, p.z, 30);
        if (!curb || Math.abs(world.terrain.heightAt(p.x, p.z) - world.terrain.heightAt(curb.x, curb.z)) > R.rise) continue;
        spots.push({ ...p, curb: { x: curb.x, z: curb.z } });
      }
    }
  }
  return spots;
}

/** Where the air attack's fire can start: how far from the field, m; how high, m; how far from buildings, m; how far apart, m; the grid searched, m. */
export const airAttackSpotRules = { near: 3000, far: 9000, height: 250, buildings: 150, apart: 400, grid: 150 };

/**
 * Where an air attack's wildfire can start ([air attack](../../specs/42-jobs.md#air-attack)):
 * on Mt. Tam's slopes and the ridges, `height` m up or more, `near`–`far` m from the field, on
 * ground that burns with the 3 × 3 block round it burnable too, `buildings` m from any building,
 * the spots `apart` m apart. No road needed: it's fought from the air.
 */
export function airAttackSpots(world: MillValley, field: Point, ground = wildGround(world)): Point[] {
  const R = airAttackSpotRules;
  const cell = wildfireRules.cell;
  const high = world.buildings.filter((b) => world.terrain.heightAt((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) > R.height - R.buildings);
  const spots: Point[] = [];
  for (let x = field.x - R.far; x <= field.x + R.far; x += R.grid)
    for (let z = field.z - R.far; z <= field.z + R.far; z += R.grid) {
      const d = Math.hypot(x - field.x, z - field.z);
      if (d < R.near || d > R.far || world.terrain.heightAt(x, z) < R.height) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < R.apart)) continue;
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) ok = ground.burnable(x + i * cell, z + j * cell);
      if (!ok) continue;
      if (high.some((b) => Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ)) < R.buildings)) continue;
      spots.push({ x, z });
    }
  return spots;
}
