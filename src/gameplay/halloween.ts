// Halloween in autumn (specs/52-autumn.md#halloween): Depot Plaza harvest display, Sycamore
// and Kay Park trick-or-treat neighborhoods, house decorations, trick-or-treater crowds,
// player trick-or-treat rounds with dusk shift & sugar rush, and the walk-through haunted house
// at Mountain Home Inn.
import { closestOnSegment, type Building, type MillValley, type Point } from '../world/map';
import { hash } from '../world/trees';
import { halloweenDusk, seasonDays, type Season } from '../net/town-clock';
import type { QualityLevel } from '../settings';
import { saveKeys } from './saves';
import { frontDoorWall } from '../world/building-mesh';

export const costumes = ['none', 'ghost', 'pumpkin', 'skeleton', 'witch', 'cat', 'vampire', 'superhero'] as const;
export type CostumeKind = (typeof costumes)[number];
export const activeCostumes = ['ghost', 'pumpkin', 'skeleton', 'witch', 'cat', 'vampire', 'superhero'] as const;
export type ActiveCostume = (typeof activeCostumes)[number];

export const candyBags = ['none', 'bucket', 'pillowcase', 'paper'] as const;
export type CandyBagKind = (typeof candyBags)[number];
export const activeCandyBags = ['bucket', 'pillowcase', 'paper'] as const;

export type DecorationKind = 'lights' | 'pumpkins' | 'inflatable' | 'skeleton' | 'gravestones' | 'cobwebs';
export type InflatableKind = 'ghost' | 'pumpkin' | 'cat';
export type NeighborhoodId = 'sycamore' | 'kayPark';

export const halloweenRules = {
  /** Depot Plaza harvest centerpiece. */
  depotPlaza: { x: 13, z: 64 },
  /** Mountain Home Inn walk-through haunted house (Panoramic Highway). */
  mountainHomeInn: { x: -2524, z: -395, halfW: 11, halfD: 9, yaw: 0.45 },
  /** Houses within this distance of a neighborhood's streets belong to that neighborhood. */
  streetReach: 40,
  /** Decoration rates: ~80% in the two Halloween neighborhoods, ~15% elsewhere. */
  neighborhoodDecorRate: 0.8,
  townDecorRate: 0.15,
  /** Neighborhood centers and radii (400 m activation radius for crowds). */
  neighborhoods: {
    sycamore: {
      name: 'Sycamore',
      center: { x: 1150, z: 800 },
      maxDist: 520,
      streets: ['Sycamore Avenue', 'Walnut Avenue', 'Fern Avenue', 'Locust Avenue'],
    },
    kayPark: {
      name: 'Tam Valley',
      center: { x: 1532, z: 3180 },
      maxDist: 480,
      streets: ['Linda Way', 'Jean Street', 'Ross Drive', 'Robin Road', 'Starling Road'],
    },
  } as Record<NeighborhoodId, { name: string; center: Point; maxDist: number; streets: string[] }>,
  /**
   * The crowd by graphics level, in the one neighborhood you're in (specs/52-autumn.md#r4--halloween-night):
   * trick-or-treaters in all, and how many of them are parents.
   */
  crowdCaps: {
    low: { total: 36, parents: 9 },
    medium: { total: 70, parents: 18 },
    high: { total: 120, parents: 30 },
    ultra: { total: 120, parents: 30 },
  } as Record<QualityLevel, { total: number; parents: number }>,
  /** Halloween evening hours: sunset (18:17) to 22:00 full, thinning to 22:30, empty by 23:00. */
  duskHour: halloweenDusk.hour,
  crowdFullEnd: 22.0,
  crowdEmptyAt: 22.5,
  /** Trick-or-treat round duration (s) and sugar rush boost duration (s) & multiplier. */
  roundDuration: 120,
  sugarRushDuration: 8,
  sugarRushBoost: 1.38,
  /** Candy points needed for gold / silver / bronze medals. */
  medals: { gold: 90, silver: 65, bronze: 40 },
  storageKey: saveKeys.halloween.key,
};

export interface DecoratedHouse {
  id: number;
  buildingIndex: number;
  neighborhood: NeighborhoodId | null;
  /** Front door world position facing the nearest street. */
  door: { x: number; y: number; z: number; yaw: number };
  /** Yard center just in front of the door for inflatables/gravestones. */
  yard: { x: number; y: number; z: number };
  decorations: DecorationKind[];
  inflatable?: InflatableKind;
  /** Whether this house gives out rare "Full-size candy bars!". */
  jackpot: boolean;
  /** One decorated house in five leaves a self-serve bowl on the porch with a "Please take one" sign instead of answering. */
  selfServe: boolean;
  /** Whether smashable props (pumpkins/inflatable/skeleton) have been smashed this evening. */
  smashed: boolean;
}

/** Share of Halloween crowd active at `hour` in `season` (0 outside autumn or after 22:30). */
export function halloweenCrowdShare(hour: number, season: Season): number {
  if (season !== 'autumn') return 0;
  const sunset = seasonDays.autumn.sunset;
  const h = ((hour % 24) + 24) % 24;
  if (h < sunset - 0.1 || h >= halloweenRules.crowdEmptyAt) return 0;
  if (h < sunset + 0.25) return Math.max(0, Math.min(1, (h - (sunset - 0.1)) / 0.35));
  if (h <= halloweenRules.crowdFullEnd) return 1;
  return Math.max(0, 1 - (h - halloweenRules.crowdFullEnd) / (halloweenRules.crowdEmptyAt - halloweenRules.crowdFullEnd));
}

/** Whether a building index is Mountain Home Inn (replaced by walk-through haunted house in autumn). */
export function isMountainHomeInn(b: Building): boolean {
  const cx = (b.minX + b.maxX) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;
  return Math.hypot(cx - halloweenRules.mountainHomeInn.x, cz - halloweenRules.mountainHomeInn.z) < 20;
}

/**
 * The house's front door: the middle of the wall its building draws the door on (the longest
 * wall facing the nearest street, `frontDoorWall`), so trick-or-treaters and the porch props
 * go where the door is.
 */
function deriveHouseFront(
  world: MillValley,
  b: Building,
): { door: { x: number; y: number; z: number; yaw: number }; yard: { x: number; y: number; z: number } } | null {
  const ring = b.ring;
  if (ring.length < 3) return null;
  // The same street point the detailed building is drawn toward (src/engine/world-render.ts).
  const wall = frontDoorWall(ring, world.streetNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 60));
  if (wall.index < 0) return null;
  const a = ring[wall.index],
    c = ring[(wall.index + 1) % ring.length];
  const bestMid = { x: (a.x + c.x) * 0.5, z: (a.z + c.z) * 0.5 };
  const bestNormal = { x: wall.out[0], z: wall.out[2] };

  const dx = bestMid.x + bestNormal.x * 1.1;
  const dz = bestMid.z + bestNormal.z * 1.1;
  const yx = bestMid.x + bestNormal.x * 3.8;
  const yz = bestMid.z + bestNormal.z * 3.8;
  const dy = world.terrain.heightAt(dx, dz);
  const yy = world.terrain.heightAt(yx, yz);
  // Skip fronts blocked by a cliff, steep unwalkable slope, water, or road right at the porch.
  if (dy < world.waterLevel + 0.5 || Math.abs(yy - dy) / 2.7 > 0.55) return null;
  if (Math.abs(dy - b.base) > 3.5) return null;
  const yaw = Math.atan2(-bestNormal.x, -bestNormal.z);
  return {
    door: { x: dx, y: dy, z: dz, yaw },
    yard: { x: yx, y: yy, z: yz },
  };
}

/** Classifies houses in Sycamore, Tam Valley (around Kay Park), and around town and assigns deterministic Halloween decorations. */
export function buildHalloweenTown(world: MillValley): {
  houses: DecoratedHouse[];
  byNeighborhood: Record<NeighborhoodId, DecoratedHouse[]>;
  neighborhoodCounts: Record<NeighborhoodId, { total: number; decorated: number }>;
  townCounts: { total: number; decorated: number };
} {
  // Collect street segments for each Halloween neighborhood.
  const neighborhoodEdges: Record<NeighborhoodId, { a: Point; b: Point }[]> = { sycamore: [], kayPark: [] };
  for (const id of ['sycamore', 'kayPark'] as NeighborhoodId[]) {
    const def = halloweenRules.neighborhoods[id];
    const allowed = new Set(def.streets.map((s) => s.toLowerCase()));
    for (const e of world.edges) {
      if (!e.name || !allowed.has(e.name.toLowerCase())) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const mx = (a.x + b.x) * 0.5,
          mz = (a.z + b.z) * 0.5;
        if (Math.hypot(mx - def.center.x, mz - def.center.z) <= def.maxDist) {
          neighborhoodEdges[id].push({ a, b });
        }
      }
    }
  }

  const houses: DecoratedHouse[] = [];
  const byNeighborhood: Record<NeighborhoodId, DecoratedHouse[]> = { sycamore: [], kayPark: [] };
  const neighborhoodCounts: Record<NeighborhoodId, { total: number; decorated: number }> = {
    sycamore: { total: 0, decorated: 0 },
    kayPark: { total: 0, decorated: 0 },
  };
  const townCounts = { total: 0, decorated: 0 };

  const allDecors: DecorationKind[] = ['lights', 'pumpkins', 'inflatable', 'skeleton', 'gravestones', 'cobwebs'];
  const inflatables: InflatableKind[] = ['ghost', 'pumpkin', 'cat'];
  let nextId = 1;

  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    if (isMountainHomeInn(b)) continue;
    const cx = (b.minX + b.maxX) * 0.5,
      cz = (b.minZ + b.maxZ) * 0.5;

    let hood: NeighborhoodId | null = null;
    let bestD = Infinity;

    for (const id of ['sycamore', 'kayPark'] as NeighborhoodId[]) {
      const def = halloweenRules.neighborhoods[id];
      if (Math.hypot(cx - def.center.x, cz - def.center.z) > def.maxDist + 50) continue;
      for (const seg of neighborhoodEdges[id]) {
        const hit = closestOnSegment(cx, cz, seg.a, seg.b);
        if (hit.distance < bestD) {
          bestD = hit.distance;
          if (hit.distance <= halloweenRules.streetReach) hood = id;
        }
      }
    }

    if (hood) {
      neighborhoodCounts[hood].total++;
    } else {
      // Only consider Mill Valley & Tiburon town houses (keep distant Bolinas/Marin Headlands lightweight).
      if (cx < -2200 || cx > 4800 || cz < -1800 || cz > 4200) continue;
      townCounts.total++;
    }

    const rate = hood ? halloweenRules.neighborhoodDecorRate : halloweenRules.townDecorRate;
    const roll = hash(Math.round(cx * 2), Math.round(cz * 2), 51);
    if (roll >= rate) continue;

    if (hood) neighborhoodCounts[hood].decorated++;
    else townCounts.decorated++;

    // The front door, where the building draws it.
    const front = deriveHouseFront(world, b);
    if (!front) continue;

    // Pick 2 or 3 deterministic decorations.
    const count = hash(i, 3, 53) < 0.55 ? 3 : 2;
    const start = Math.floor(hash(i, 4, 53) * allDecors.length);
    const decorations: DecorationKind[] = [];
    for (let k = 0; k < count; k++) decorations.push(allDecors[(start + k * 2) % allDecors.length]);
    // Every decorated house in the trick-or-treat neighborhoods gets string lights or jack-o'-lanterns so it reads as lit.
    if (hood && !decorations.includes('lights') && !decorations.includes('pumpkins')) decorations[0] = 'pumpkins';

    const inflatable = decorations.includes('inflatable')
      ? inflatables[Math.floor(hash(i, 5, 53) * inflatables.length)]
      : undefined;
    const jackpot = hash(i, 6, 53) < 0.14;
    const selfServe = hash(i, 7, 53) < 0.2;

    const house: DecoratedHouse = {
      id: nextId++,
      buildingIndex: i,
      neighborhood: hood,
      door: front.door,
      yard: front.yard,
      decorations,
      inflatable,
      jackpot,
      selfServe,
      smashed: false,
    };
    houses.push(house);
    if (hood) byNeighborhood[hood].push(house);
  }

  return { houses, byNeighborhood, neighborhoodCounts, townCounts };
}

/** A parent's Halloween hat: one in five wears a witch hat or cat ears. */
export const costumeHats = ['none', 'witch', 'cat'] as const;
export type CostumeHat = (typeof costumeHats)[number];

/** What a townsperson in costume wears (specs/52-autumn.md#r4--halloween-night). Every costume comes in three colorways. */
export interface LookCostume {
  costume: CostumeKind;
  /** 0–2. */
  colorway: number;
  bag: CandyBagKind;
  hat: CostumeHat;
}

/**
 * Townspeople's look numbers at or above this carry a costume: the costume, its colorway, the
 * candy bag and a parent's hat are in the number itself (over the plain look), so the shared
 * town sends nothing more than the look it always sent. Plain looks are below 1e6.
 */
export const costumedLookBase = 1 << 21;

/** A look number for `plain`'s look in costume `c`. */
export function costumedLook(plain: number, c: LookCostume): number {
  const costume = Math.max(0, costumes.indexOf(c.costume));
  const bag = Math.max(0, candyBags.indexOf(c.bag));
  const hat = Math.max(0, costumeHats.indexOf(c.hat));
  const colorway = Math.max(0, Math.min(2, Math.floor(c.colorway)));
  const code = costume + 8 * (colorway + 3 * (bag + 4 * hat));
  return costumedLookBase + code * 1000 + (Math.abs(Math.floor(plain)) % 1000);
}

/** The costume a look number carries, or null for everyday clothes. */
export function lookCostume(look: number): LookCostume | null {
  if (!(look >= costumedLookBase)) return null;
  const code = Math.floor((look - costumedLookBase) / 1000);
  return {
    costume: costumes[code % 8],
    colorway: Math.floor(code / 8) % 3,
    bag: candyBags[Math.floor(code / 24) % 4],
    hat: costumeHats[Math.floor(code / 96) % 3],
  };
}

/** The everyday look under a costume (the look itself when there's none). */
export function plainLook(look: number): number {
  return look >= costumedLookBase ? (look - costumedLookBase) % 1000 : look;
}

/** Player trick-or-treat round (specs/52-autumn.md#more-of-halloween). */
export class TrickOrTreatRound {
  readonly visited = new Set<number>();
  candy = 0;
  jackpots = 0;
  remaining = halloweenRules.roundDuration;
  sugarRushLeft = 0;
  finished = false;

  constructor(readonly neighborhood: NeighborhoodId) {}

  /** Knocks/rings at `house`, returning candy earned and message text (or null if already visited). */
  visit(house: DecoratedHouse, wearingSuit: boolean): { candy: number; jackpot: boolean; note: string } | null {
    if (this.finished || this.visited.has(house.id)) return null;
    this.visited.add(house.id);
    const base = house.decorations.length >= 3 ? 8 : 5;
    const bonus = house.jackpot ? 15 : 0;
    const earned = base + bonus;
    this.candy += earned;
    if (house.jackpot) {
      this.jackpots++;
      this.sugarRushLeft = halloweenRules.sugarRushDuration;
    } else if (this.visited.size % 3 === 0) {
      // Eating candy every few houses triggers a sugar rush too.
      this.sugarRushLeft = halloweenRules.sugarRushDuration * 0.7;
    }
    const suitLine = wearingSuit ? ' "Whoa, a real superhero?!" ' : ' ';
    const note = house.jackpot
      ? `Full-size candy bar!${suitLine}+${earned} candy · Sugar rush!`
      : `Trick or treat!${suitLine}+${earned} candy`;
    return { candy: earned, jackpot: house.jackpot, note };
  }

  /** Steps the round clock and sugar rush timer; returns true when time expires. */
  step(dt: number): boolean {
    if (this.finished) return false;
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.sugarRushLeft > 0) this.sugarRushLeft = Math.max(0, this.sugarRushLeft - dt);
    if (this.remaining <= 0) {
      this.finished = true;
      return true;
    }
    return false;
  }

  /** Sprint multiplier during sugar rush (1 when inactive). */
  get speedBoost(): number {
    return this.sugarRushLeft > 0 ? halloweenRules.sugarRushBoost : 1;
  }

  get medal(): 'gold' | 'silver' | 'bronze' | null {
    const m = halloweenRules.medals;
    return this.candy >= m.gold ? 'gold' : this.candy >= m.silver ? 'silver' : this.candy >= m.bronze ? 'bronze' : null;
  }
}

export interface HalloweenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadHalloweenBest(storage: HalloweenStorage | undefined): number {
  try {
    const v = Number(storage?.getItem(halloweenRules.storageKey));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function saveHalloweenBest(storage: HalloweenStorage | undefined, best: number) {
  try {
    storage?.setItem(halloweenRules.storageKey, String(Math.round(best)));
  } catch {
    // Storage blocked: carry on unsaved.
  }
}
