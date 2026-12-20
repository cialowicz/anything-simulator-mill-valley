// What stands solid in the world, besides the buildings: one list of sources that
// `world.obstacles` asks in turn, shared by every device and the home network's server
// (audit A2, docs/review-2026-12-08). It was wrapped seven times over, each wrapper copying
// every list into a new one on every query, and the server had only the trunks and the parks.
import { boxCollider, type Obstacle } from '../physics/world';
import { petShops } from './pet-sites';
import { carWashes, washLift, washPoint } from './wash-sites';
import { seaplaneBeaconPoles } from './airfield-lights';
import { lighthouseLayout, lighthouseObstacles } from './lighthouse';
import type { MillValley } from './map';
import { fenceObstacles } from './mesozoic';
import { muirWoodsObstacles } from './muir-woods';
import { seawallObstacles } from './seawall';
import { ObstacleGrid, allAirfieldProps, launchProps, lookoutProps, mesozoicProps, stableProps } from './solids';

/** Adds what a source has within `r` of (x, z) to `out`. */
export type ObstacleSource = (x: number, z: number, r: number, out: Obstacle[]) => void;

/** The sources `world.obstacles` asks, in the order they were added. */
export class ObstacleSources {
  private sources: ObstacleSource[] = [];

  add(source: ObstacleSource) {
    this.sources.push(source);
  }

  /** Every source's obstacles near (x, z), in one new list. */
  readonly near = (x: number, z: number, r: number): Obstacle[] => {
    const out: Obstacle[] = [];
    for (const source of this.sources) source(x, z, r, out);
    return out;
  };
}

/** `world.obstacles` from now on: the sources' (none yet). */
export function installWorldObstacles(world: { obstacles: (x: number, z: number, r: number) => Obstacle[] }) {
  const sources = new ObstacleSources();
  world.obstacles = sources.near;
  return sources;
}

/** A source from a query that returns its own list. */
export const listed =
  (query: (x: number, z: number, r: number) => readonly Obstacle[]): ObstacleSource =>
  (x, z, r, out) => {
    for (const o of query(x, z, r)) out.push(o);
  };

/**
 * Everything built into the map that stands solid: the airfields' buildings, the lookout, the
 * mayor's launch, the stable, Mesozoic Mountain's buildings and fences, Shore Drive's seawall,
 * Duxbury Point Light, and Muir Woods' arch, kiosk, tree slice and hollow redwood.
 */
export function fixedObstacles(world: MillValley): ObstacleGrid {
  const height = (x: number, z: number) => world.terrain.heightAt(x, z);
  const fixed = ObstacleGrid.ofProps([
    ...allAirfieldProps(world),
    ...(world.lookout ? lookoutProps(world.lookout, height) : []),
    ...(world.mayorsLaunch ? launchProps(world.mayorsLaunch, height) : []),
    ...(world.stable ? stableProps(world.stable, height) : []),
    ...(world.mesozoic ? mesozoicProps(world.mesozoic, height) : []),
  ]);
  for (const s of petShops) {
    const { x, z } = s.shop;
    const y = height(x, z);
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
    // Projecting window bays leave a recessed opening at the door.
    for (const side of [-2.38, 2.38]) {
      fixed.add(boxCollider(x+sn*0.55+cs*side, z+cs*0.55-sn*side, 3, 1.1, y+2.6, s.yaw));
    }
    fixed.add(boxCollider(x+sn*0.67, z+cs*0.67, 7.9, 1.34, y+3.55, s.yaw, y+2.45));
  }
  for (const s of carWashes) {
    const y = height(s.x, s.z) + washLift;
    for (const side of [-1, 1]) {
      const p = washPoint(s, 0, side * 2.85);
      fixed.add(boxCollider(p.x, p.z, 0.5, 14, y + 4, s.yaw));
    }
    fixed.add(boxCollider(s.x, s.z, 6.4, 14, y + 4.5, s.yaw, y + 3.7));
  }
  // Mesozoic Mountain's fences (specs/45-mesozoic-mountain.md#paddocks-and-fences).
  for (const runs of world.mesozoic?.fences ?? []) for (const o of fenceObstacles(runs, height)) fixed.add(o);
  // Shore Drive's seawall (specs/03-mill-valley-map.md#made-up-roads).
  for (const wall of world.seawalls) for (const o of seawallObstacles(wall)) fixed.add(o);
  // Duxbury Point Light's tower and keeper's cottage (specs/03-mill-valley-map.md#duxbury-point-light).
  const lighthouse = world.lighthouse ? lighthouseLayout(world.lighthouse, height) : null;
  if (lighthouse) for (const o of lighthouseObstacles(lighthouse)) fixed.add(o);
  // Muir Woods' arch, kiosk, tree slice and hollow redwood (specs/55-muir-woods.md#the-place).
  if (world.muirWoods) for (const o of muirWoodsObstacles(world.muirWoods)) fixed.add(o);
  return fixed;
}

/** What stands solid beside the docks, known once the layout has placed them: the seaplane bases' beacon poles. */
export const dockObstacles = (world: MillValley) => ObstacleGrid.ofProps(seaplaneBeaconPoles(world));
