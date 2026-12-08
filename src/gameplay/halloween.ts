// Halloween in autumn (specs/52-autumn.md#halloween): Depot Plaza harvest display, Sycamore
// and Kay Park trick-or-treat neighborhoods, house decorations, trick-or-treater crowds,
// player trick-or-treat rounds with dusk shift & sugar rush, and the walk-through haunted house
// at Mountain Home Inn.
import { closestOnSegment, type Building, type MillValley, type Point } from '../world/map';
import { hash } from '../world/trees';
import { seasonDays, type Season } from '../net/town-clock';
import type { QualityLevel } from '../settings';
import { saveKeys } from './saves';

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
      name: 'Kay Park',
      center: { x: 1532, z: 3180 },
      maxDist: 480,
      streets: ['Linda Way', 'Jean Street', 'Ross Drive', 'Robin Road', 'Starling Road'],
    },
  } as Record<NeighborhoodId, { name: string; center: Point; maxDist: number; streets: string[] }>,
  /** Crowd caps by graphics level (children + parents) in the one active neighborhood within 400 m. */
  crowdCaps: {
    low: { children: 12, parents: 4 },
    medium: { children: 24, parents: 8 },
    high: { children: 36, parents: 12 },
    ultra: { children: 36, parents: 12 },
  } as Record<QualityLevel, { children: number; parents: number }>,
  /** Neighborhood crowd activation distance (m). */
  crowdRange: 400,
  /** Halloween evening hours: sunset (18:17) to 22:00 full, thinning to 22:30, empty by 23:00. */
  duskHour: 18.75,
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
  /** Whether smashable props (pumpkins/inflatable/skeleton) have been smashed this evening. */
  smashed: boolean;
}

export interface TrickOrTreater {
  id: number;
  groupId: number;
  parent: boolean;
  costume: CostumeKind;
  bag: CandyBagKind;
  /** Bounded pool key index (0..11) so iPad caches only a small set of skinned meshes. */
  poolKey: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Current house index in the neighborhood being visited. */
  targetHouse: number;
  phase: 'walk' | 'door';
  wait: number;
  /** True if knocking/ringing just fired this frame (for audio cue within 25 m). */
  justKnocked: boolean;
  /** Parent accessory (witch hat or cat ears on 1 in 5 parents). */
  parentHat: 'none' | 'witch' | 'cat';
}

export interface HauntedTrigger {
  id: number;
  x: number;
  z: number;
  radius: number;
  cue: 'organShort' | 'doorCreak' | 'witchLaugh' | 'ghostScream';
  cooldown: number;
  lastFired: number;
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

/** Computes a deterministic front door on the ground-level wall facing `streetPoint`. */
function deriveHouseFront(
  world: MillValley,
  b: Building,
  streetPoint: Point,
): { door: { x: number; y: number; z: number; yaw: number }; yard: { x: number; y: number; z: number } } | null {
  const ring = b.ring;
  if (ring.length < 3) return null;
  let bestMid: Point | null = null;
  let bestNormal: Point | null = null;
  let bestDist = Infinity;

  // Determine ring winding so outward normal points away from building center.
  const cx = (b.minX + b.maxX) * 0.5,
    cz = (b.minZ + b.maxZ) * 0.5;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      c = ring[(i + 1) % ring.length];
    const ex = c.x - a.x,
      ez = c.z - a.z;
    const len = Math.hypot(ex, ez);
    if (len < 2.2) continue;
    const mx = (a.x + c.x) * 0.5,
      mz = (a.z + c.z) * 0.5;
    let nx = ez / len,
      nz = -ex / len;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const d = Math.hypot(streetPoint.x - mx, streetPoint.z - mz);
    if (d < bestDist) {
      bestDist = d;
      bestMid = { x: mx, z: mz };
      bestNormal = { x: nx, z: nz };
    }
  }
  if (!bestMid || !bestNormal) return null;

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

/** Classifies houses in Sycamore, Kay Park, and around town and assigns deterministic Halloween decorations. */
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
    let nearestStreetPt: Point | null = null;
    let bestD = Infinity;

    for (const id of ['sycamore', 'kayPark'] as NeighborhoodId[]) {
      const def = halloweenRules.neighborhoods[id];
      if (Math.hypot(cx - def.center.x, cz - def.center.z) > def.maxDist + 50) continue;
      for (const seg of neighborhoodEdges[id]) {
        const hit = closestOnSegment(cx, cz, seg.a, seg.b);
        if (hit.distance < bestD) {
          bestD = hit.distance;
          if (hit.distance <= halloweenRules.streetReach) {
            hood = id;
            nearestStreetPt = { x: hit.x, z: hit.z };
          }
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

    // Derive front door toward nearest street (for non-neighborhood houses, point toward town center or road).
    if (!nearestStreetPt) {
      nearestStreetPt = { x: cx + (hash(i, 1, 52) - 0.5) * 20, z: cz + (hash(i, 2, 52) - 0.5) * 20 };
    }
    const front = deriveHouseFront(world, b, nearestStreetPt);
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

    const house: DecoratedHouse = {
      id: nextId++,
      buildingIndex: i,
      neighborhood: hood,
      door: front.door,
      yard: front.yard,
      decorations,
      inflatable,
      jackpot,
      smashed: false,
    };
    houses.push(house);
    if (hood) byNeighborhood[hood].push(house);
  }

  return { houses, byNeighborhood, neighborhoodCounts, townCounts };
}

/** Manages trick-or-treater crowds in the nearest Halloween neighborhood within 400 m. */
export class TrickOrTreatCrowd {
  readonly actors: TrickOrTreater[] = [];
  activeNeighborhood: NeighborhoodId | null = null;
  private spawnedCap = { children: 0, parents: 0 };

  constructor(private readonly byNeighborhood: Record<NeighborhoodId, DecoratedHouse[]>) {}

  /** Updates the crowd for the current season, hour, camera/player position and graphics level. */
  step(dt: number, season: Season, hour: number, focus: Point, quality: QualityLevel, world: MillValley) {
    const share = halloweenCrowdShare(hour, season);
    if (share <= 0) {
      this.actors.length = 0;
      this.activeNeighborhood = null;
      return;
    }

    // Find the ONE neighborhood within 400 m of the player/camera.
    let nearest: NeighborhoodId | null = null;
    let bestD = halloweenRules.crowdRange;
    for (const id of ['sycamore', 'kayPark'] as NeighborhoodId[]) {
      const c = halloweenRules.neighborhoods[id].center;
      const d = Math.hypot(focus.x - c.x, focus.z - c.z);
      if (d <= bestD) {
        bestD = d;
        nearest = id;
      }
    }

    if (!nearest) {
      this.actors.length = 0;
      this.activeNeighborhood = null;
      return;
    }

    const cap = halloweenRules.crowdCaps[quality];
    const wantChildren = Math.round(cap.children * share);
    const wantParents = Math.round(cap.parents * share);

    if (nearest !== this.activeNeighborhood || wantChildren !== this.spawnedCap.children || wantParents !== this.spawnedCap.parents) {
      this.respawn(nearest, wantChildren, wantParents, world);
    }

    const list = this.byNeighborhood[nearest];
    if (!list.length) return;

    // Step each group along front paths from lit door to lit door.
    for (const a of this.actors) {
      a.justKnocked = false;
      const target = list[a.targetHouse % list.length];
      const goal = a.parent ? target.yard : target.door;
      const dx = goal.x - a.x,
        dz = goal.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (a.phase === 'walk') {
        if (dist <= (a.parent ? 2.4 : 1.1)) {
          a.phase = 'door';
          a.wait = 3.0 + hash(a.id, a.targetHouse, 61) * 2.5;
          a.speed = 0;
          if (!a.parent) a.justKnocked = true;
        } else {
          const stepSpeed = a.parent ? 1.55 : 1.75 + (a.id % 3) * 0.15;
          a.speed = stepSpeed;
          const move = Math.min(dist, stepSpeed * dt);
          a.x += (dx / dist) * move;
          a.z += (dz / dist) * move;
          a.y = world.terrain.heightAt(a.x, a.z);
          a.yaw = Math.atan2(-dx, -dz);
        }
      } else {
        a.wait -= dt;
        if (a.wait <= 0) {
          a.phase = 'walk';
          a.targetHouse = (a.targetHouse + 1) % list.length;
        }
      }
    }
  }

  private respawn(hood: NeighborhoodId, wantChildren: number, wantParents: number, world: MillValley) {
    this.activeNeighborhood = hood;
    this.spawnedCap = { children: wantChildren, parents: wantParents };
    this.actors.length = 0;
    const list = this.byNeighborhood[hood];
    if (!list.length || wantChildren <= 0) return;

    let id = 1;
    let groupId = 1;
    let madeChildren = 0;
    let madeParents = 0;

    while (madeChildren < wantChildren) {
      const groupSize = Math.min(wantChildren - madeChildren, 2 + (groupId % 3));
      const houseIdx = (groupId * 3) % list.length;
      const startHouse = list[houseIdx];
      const olderKids = groupId % 6 === 0;

      for (let k = 0; k < groupSize; k++) {
        const costume = activeCostumes[(id + k) % activeCostumes.length];
        const bag = activeCandyBags[(id + groupId) % activeCandyBags.length];
        const ox = (k - 1) * 0.85;
        const oz = ((k % 2) - 0.5) * 0.7;
        const x = startHouse.yard.x + ox;
        const z = startHouse.yard.z + oz;
        this.actors.push({
          id,
          groupId,
          parent: false,
          costume,
          bag,
          // Pooled into 7 costume × 3 bag bounded keys to keep iPad mesh cache tiny.
          poolKey: `tot-kid-${costume}-${bag}`,
          x,
          y: world.terrain.heightAt(x, z),
          z,
          yaw: startHouse.door.yaw,
          speed: 0,
          targetHouse: (houseIdx + 1) % list.length,
          phase: 'walk',
          wait: 0,
          justKnocked: false,
          parentHat: 'none',
        });
        id++;
        madeChildren++;
      }

      if (!olderKids && madeParents < wantParents) {
        const parentHat = madeParents % 5 === 0 ? (madeParents % 10 === 0 ? 'witch' : 'cat') : 'none';
        const px = startHouse.yard.x + 1.8;
        const pz = startHouse.yard.z + 1.8;
        this.actors.push({
          id,
          groupId,
          parent: true,
          costume: 'none',
          bag: 'none',
          poolKey: `tot-parent-${madeParents % 4}-${parentHat}`,
          x: px,
          y: world.terrain.heightAt(px, pz),
          z: pz,
          yaw: startHouse.door.yaw,
          speed: 0,
          targetHouse: (houseIdx + 1) % list.length,
          phase: 'walk',
          wait: 0,
          justKnocked: false,
          parentHat,
        });
        id++;
        madeParents++;
      }
      groupId++;
    }
  }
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

/** Walk-through haunted house state at Mountain Home Inn (specs/52-autumn.md#more-of-halloween). */
export class HauntedHouse {
  readonly center = { x: halloweenRules.mountainHomeInn.x, z: halloweenRules.mountainHomeInn.z };
  readonly triggers: HauntedTrigger[];
  /** Back porch candy jackpot bowl location. */
  readonly candyBowl: Point;
  /** Giant pop-out skeleton location & knocked-over state. */
  readonly skeleton: { x: number; z: number; popped: boolean; knocked: boolean };
  bowlClaimed = false;

  constructor() {
    const { x, z } = this.center;
    this.triggers = [
      { id: 1, x: x + 1, z: z + 7, radius: 3.5, cue: 'doorCreak', cooldown: 8, lastFired: -100 },
      { id: 2, x: x - 1, z: z + 2, radius: 3.5, cue: 'organShort', cooldown: 10, lastFired: -100 },
      { id: 3, x: x + 2, z: z - 2, radius: 3.5, cue: 'witchLaugh', cooldown: 9, lastFired: -100 },
      { id: 4, x: x - 2, z: z - 5, radius: 4.0, cue: 'ghostScream', cooldown: 9, lastFired: -100 },
    ];
    this.candyBowl = { x: x + 3, z: z - 8 };
    this.skeleton = { x: x - 2, z: z - 7, popped: false, knocked: false };
  }

  /** True if `(x, z)` is inside the open walk-through interior of Mountain Home Inn. */
  inside(x: number, z: number): boolean {
    const h = halloweenRules.mountainHomeInn;
    return Math.abs(x - h.x) <= h.halfW && Math.abs(z - h.z) <= h.halfD;
  }

  /** Checks proximity triggers as a player walks through; returns newly fired cues. */
  step(now: number, x: number, z: number): HauntedTrigger[] {
    const fired: HauntedTrigger[] = [];
    for (const t of this.triggers) {
      if (now - t.lastFired < t.cooldown) continue;
      if (Math.hypot(x - t.x, z - t.z) <= t.radius) {
        t.lastFired = now;
        fired.push(t);
      }
    }
    if (!this.skeleton.popped && Math.hypot(x - this.skeleton.x, z - this.skeleton.z) <= 5.5) {
      this.skeleton.popped = true;
    }
    return fired;
  }

  /** Knocks over the pop-out giant skeleton into a ragdoll. */
  knockSkeleton(): boolean {
    if (!this.skeleton.popped || this.skeleton.knocked) return false;
    this.skeleton.knocked = true;
    return true;
  }

  /** Claims the back-porch candy jackpot bowl. */
  claimBowl(): boolean {
    if (this.bowlClaimed) return false;
    this.bowlClaimed = true;
    return true;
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
