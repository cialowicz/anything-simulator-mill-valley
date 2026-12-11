// Festive towns in winter (specs/48-seasons.md#festive-towns): where the trees stand and when
// their lights shine. Mill Valley's fir in the Depot plaza, Tiburon's on Shoreline Park's green,
// and lights wound up Lytton Square's redwoods.
import type { Point } from '../world/map';
import type { ObstacleSource } from '../world/obstacle-sources';
import { landmarkTrees } from '../world/map';
import { holidayShare } from './night-lights';
import type { Season } from './seasons';
import { seasonDays } from '../net/town-clock';

export const festiveRules = {
  trees: [
    { name: "Mill Valley's tree", at: { x: 13, z: 64 } as Point, height: 12 },
    { name: "Tiburon's tree", at: { x: 8150, z: 3715 } as Point, height: 10 },
  ],
  /** A fir is solid this far round its trunk, as a share of its height (its lowest boughs). */
  solid: 0.2,
  /** Lytton Square's redwoods carry warm white lights up to this high (m). */
  redwoodLights: 12,
  colors: [0xff3b30, 0x34c759, 0x3d7bff, 0xffcc00, 0xff7ad9, 0xffffff],
  warm: 0xffd98a,
};

/** The redwoods in Lytton Square's divider that carry lights in winter. */
export const litRedwoods = (): Point[] => landmarkTrees.map((t) => ({ x: t.x, z: t.z }));

/** Whether the trees stand, and whether their lights are on: in winter, from the half hour before sunset until midnight. */
export function festiveLights(season: Season, hour: number) {
  const winter = season === 'winter';
  return { trees: winter, lit: winter && holidayShare(hour, season) > 0 && (hour >= 12 || hour < 0.01) };
}

/**
 * The crowds round the trees (specs/48-seasons.md#people-around-them): townspeople stand in loose
 * pairs round each tree from sunset until `hours` after, between `near` and `far` m out; four
 * carolers (two pairs) sing by Mill Valley's.
 */
export const crowdRules = { hours: 2.5, near: 5, far: 11, pairs: 12, carolers: 2 };

/** Whether the crowds are out: in winter, from sunset until 2½ hours after. */
export function crowdOpen(season: Season, hour: number) {
  if (season !== 'winter') return false;
  const { sunset } = seasonDays.winter;
  return hour >= sunset && hour < sunset + crowdRules.hours;
}

/** A place to stand round a tree, facing it: a pair stands there side by side. */
export interface CrowdSpot {
  x: number;
  z: number;
  yaw: number;
  stand: true;
  carol?: true;
}

/** What the spots need of the world: open ground, clear of buildings and roads (from the map alone, so every device lays out the same spots). */
export interface CrowdWorld {
  buildingNear(x: number, z: number, margin: number): boolean;
  roadAt(x: number, z: number): unknown;
}

/**
 * The spots round each tree, and each tree's place (where townspeople head for when the crowd is
 * out): in two rings, at angles spread by a fixed jitter, skipping any on a road or by a building.
 */
export function festiveSpots(world: CrowdWorld): { spots: CrowdSpot[]; places: Point[] } {
  const r = crowdRules;
  const spots: CrowdSpot[] = [];
  const clear = (x: number, z: number) => !world.buildingNear(x, z, 1.5) && !world.roadAt(x, z) && !world.roadAt(x + 1, z) && !world.roadAt(x - 1, z) && !world.roadAt(x, z + 1) && !world.roadAt(x, z - 1);
  festiveRules.trees.forEach((t, ti) => {
    const facing = (x: number, z: number) => Math.atan2(-(t.at.x - x), -(t.at.z - z));
    const mine: CrowdSpot[] = [];
    // Carolers first, by Mill Valley's tree: two pairs side by side, a little apart from the crowd.
    if (ti === 0) {
      for (let a = 0; a < 24 && mine.length < r.carolers; a++) {
        const angle = (a / 24) * Math.PI * 2 + 0.3;
        const d = r.near + 1;
        const x = t.at.x + Math.cos(angle) * d,
          z = t.at.z + Math.sin(angle) * d;
        const x2 = t.at.x + Math.cos(angle + 0.3) * d,
          z2 = t.at.z + Math.sin(angle + 0.3) * d;
        if (!clear(x, z) || !clear(x2, z2)) continue;
        mine.push({ x, z, yaw: facing(x, z), stand: true, carol: true }, { x: x2, z: z2, yaw: facing(x2, z2), stand: true, carol: true });
      }
    }
    const want = r.pairs - (ti === 0 ? 1 : 0);
    for (let k = 0; mine.filter((s) => !s.carol).length < want && k < 120; k++) {
      // Golden-angle steps round, alternating rings, with a little give.
      const angle = k * 2.39996 + ti;
      const d = r.near + 0.5 + ((k * 0.618) % 1) * (r.far - r.near - 0.5);
      const x = t.at.x + Math.cos(angle) * d,
        z = t.at.z + Math.sin(angle) * d;
      if (!clear(x, z)) continue;
      // Not on top of another pair.
      if (mine.some((s) => Math.hypot(s.x - x, s.z - z) < 1.8)) continue;
      mine.push({ x, z, yaw: facing(x, z), stand: true });
    }
    spots.push(...mine);
  });
  return { spots, places: festiveRules.trees.map((t) => ({ ...t.at })) };
}

/**
 * The festive firs are solid while they stand, in winter: their lowest boughs, round the trunk.
 * On every device and the home network's server alike.
 */
export function festiveFirObstacles(height: (x: number, z: number) => number, winter: () => boolean): ObstacleSource {
  return (x, z, r, out) => {
    if (!winter()) return;
    for (const t of festiveRules.trees)
      if (Math.hypot(t.at.x - x, t.at.z - z) < r + t.height) out.push({ x: t.at.x, z: t.at.z, radius: t.height * festiveRules.solid, height: height(t.at.x, t.at.z) + t.height });
  };
}
