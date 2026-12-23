// Where the activities happen: time-trial routes along real roads with their checkpoints and
// medal times, Maya's park and Biscuit's hiding spots, Chef Gio's pizza place and the houses
// that order from it, and the photo spots with what to photograph from each.
import { boatCourses, flightCourses, type Course } from './challenges';
import { Kind, type Edge, type MillValley, type Point } from '../world/map';
import { clearSpot } from './story-map';
import { jetpackRackRules, type Layout } from './fleet';
import { seaplaneAnchor } from './seaplane-base';
import { policeStation } from './police';
import { fireCrew, ridgeCrew, throckmortonStation } from './fire-stations';
import { airAttackSpots, brushFireSpots, wildfireSpots, wildGround } from './wildfire-map';
import { pickBurnoverSite, type BurnoverSite } from './burnover';
import { pickDangerSite, type DangerSite } from './danger-close';
import { pickRedFlagSite, type RedFlagSite } from './red-flag';
import { pickJumpSite, type JumpSite } from './smokejumpers';
import { pickBurnLine, type BurnLine } from './backburn';
import { pickRadioLine } from './have-the-radio';
import { pickSmokeSite, type SmokeSite } from './first-smoke';
import { homecomingSite, type HomecomingSite } from './homecoming';
import { paceNotes, stagePlan, stageRules, type PaceNote, type StagePlan } from './rally';

export interface Gate extends Point {
  /** Pass within this distance of the gate's center. */
  radius: number;
  /** Direction of travel. */
  dx: number;
  dz: number;
}

export interface Trial {
  id: string;
  name: string;
  road: string;
  points: RoutePoint[];
  length: number;
  start: Gate;
  /** Checkpoints in order; the last is the finish. */
  gates: Gate[];
  /** Seconds: the reference and the medal times. */
  reference: number;
  gold: number;
  silver: number;
  bronze: number;
  /** A rally stage's (specs/85-rally-stages.md#pace-notes). */
  notes?: PaceNote[];
}

export interface PhotoSpot extends Point {
  id: string;
  name: string;
  subject: { name: string; x: number; y: number; z: number };
}

export interface ActivityMap {
  trials: Trial[];
  maya: Point & { yaw: number; park: string };
  dogSpots: Point[];
  gio: Point & { yaw: number; shop: string };
  /** Where the pizza scooter parks, once it's earned (specs/42-jobs.md#what-stars-earn). */
  scooter: Point & { yaw: number };
  /** Curbside delivery points in front of houses. */
  houses: Point[];
  /** Lou the cab dispatcher at a gas station, and Dana the paramedic at a fire station (specs/42-jobs.md). */
  lou: Point & { yaw: number; shop: string };
  dana: Point & { yaw: number; shop: string };
  /** Named places in town a taxi fare goes to, at the curb in front. */
  places: (Point & { name: string })[];
  /** Where a hiker may be hurt: parks, playgrounds and trails a few meters off a street (`curb`). */
  hikers: (Point & { curb: Point })[];
  /** Where Chief Ruiz's brush fires burn: brush beside a street (`curb`), clear of every building (specs/42-jobs.md#no-home-ever-burns). */
  brushFires: (Point & { curb: Point })[];
  /** Captain Vanessa on the seaplane dock, and Jo beside the C-130 (specs/42-jobs.md). */
  mara: Point & { yaw: number; shop: string };
  jo: Point & { yaw: number; shop: string };
  /** Chief Ruiz beside Dana at the fire station (specs/42-jobs.md#fires). */
  ruiz: Point & { yaw: number; shop: string };
  /** Air Boss Vega beside Jo at the C-130 (specs/42-jobs.md#air-attack). */
  vega: Point & { yaw: number; shop: string };
  /** Where Tanker 122, the C-130, parks (specs/27-cargo-plane.md). */
  tanker: Point;
  /** Where an air attack's fire can start, on Mt. Tam's slopes (specs/42-jobs.md#air-attack). */
  airAttacks: Point[];
  /** Somewhere for Danger Close, by `pick` (0–1), away from where it's been this session (specs/63-fire-season.md#danger-close); looked for when asked. */
  /** By `pick`, 0–1; or the nearest to `near`. */
  dangerSite(pick: number, flown: readonly Point[], near?: Point): DangerSite | null;
  /** Somewhere for Burnover, the same way (specs/63-fire-season.md#burnover). */
  burnoverSite(pick: number, flown: readonly Point[]): BurnoverSite | null;
  /** Red Flag Day's six fires, the same way (specs/63-fire-season.md#red-flag-day). */
  redFlagSite(pick: number, flown: readonly Point[]): RedFlagSite | null;
  /** Smokejumpers' clearing, the same way (specs/63-fire-season.md#smokejumpers). */
  jumpSite(pick: number, flown: readonly Point[]): JumpSite | null;
  /** Backburn's stretch of fire road (specs/63-fire-season.md#backburn). */
  burnLine(pick: number, done: readonly Point[]): BurnLine | null;
  /** You Have the Radio's, with homes down the hill (specs/63-fire-season.md#you-have-the-radio). */
  radioLine(pick: number, done: readonly Point[], near?: Point): BurnLine | null;
  /** First Smoke's, as seen from Gardner Lookout (specs/63-fire-season.md#first-smoke). */
  smokeSite(pick: number, done: readonly Point[]): SmokeSite | null;
  /** Where Fire Season ends, the crew in Lytton Square (specs/63-fire-season.md#the-story). */
  homecoming(): HomecomingSite | null;
  /** Captain Hollis by Throckmorton Ridge Fire Station (specs/42-jobs.md#wildfires); far away without it. */
  hollis: Point & { yaw: number; shop: string };
  /** Where a wildfire can start: a drive from Throckmorton, near a road, on ground that burns. */
  wildfires: Point[];
  /** Sergeant Ogden just out from the police station's door (specs/42-jobs.md#the-sergeants-missions). */
  ortiz: Point & { yaw: number; shop: string };
  /** Named sights a seaplane tour flies past: peaks, viewpoints and attractions. */
  sights: (Point & { name: string })[];
  /** Cargo drop zones: parks, playgrounds and meadows on dry land, with names. */
  zones: (Point & { name: string })[];
  photos: PhotoSpot[];
  /** Wren the flight instructor at Gardner Lookout, and her challenges (specs/43-flight-challenges.md); far away and none without the lookout. */
  wren: Point & { yaw: number; shop: string };
  /** Kestrel the gyro instructor beside the gyrocopter on Richardson Bay Airfield's apron; far away without it. */
  kestrel: Point & { yaw: number; shop: string };
  /** Swift the jet pack instructor beside the rack at Richardson Bay Airfield; far away without it. */
  swift: Point & { yaw: number; shop: string };
  /** Grandma Dot at the end of her dock in Tiburon (specs/47-speedboat-challenges.md); far away without the docks. */
  dot: Point & { yaw: number; shop: string };
  ruth?: Point & { yaw: number };
  /** Every flight and speedboat challenge, the glider's first; each giver offers those for their craft. */
  courses: Course[];
  /** Ranger Ash by the kiosk at Muir Woods' entrance (specs/55-muir-woods.md#the-place); far away without it. */
  ash: Point & { yaw: number; shop: string };
  /** The Canopy Line's zip lines (specs/55-muir-woods.md#free-ride-and-the-timed-run), or none without it. */
  canopy?: CanopyMap | null;
  /** Ranger Ash's jobs (specs/55-muir-woods.md#ranger-jobs): redd spots up Redwood Creek in order upstream, and spots a lost hiker can sit. */
  redds?: (Point & { y: number; along: number; yaw: number })[];
  lostSpots?: (Point & { y: number; trail: string })[];
  /** How far upstream the Last Clutch lies, as the redds' `along` (specs/55-muir-woods.md#the-last-clutch). */
  clutchAlong?: number;
  /** How far (x, z) is from the middle of a creek at Muir Woods, m (Infinity far off). */
  creekDistance?: (x: number, z: number) => number;
}

/** What the timed run needs of the Canopy Line. */
export interface CanopyMap {
  /** Where Ash sends you: on the launch deck, facing the first post. */
  launch: Point & { y: number; yaw: number };
  /** Each line's post to clip onto, in order. */
  posts: (Point & { y: number })[];
  /** The landing deck. */
  landing: Point & { y: number };
  /** The run's par, s (worked out when first asked). */
  par(): number;
}

export const trialPlan = [
  { id: 'miller', name: 'Miller Avenue Sprint', road: 'Miller Avenue', start: 'downtown', max: 2400 },
  { id: 'panoramic', name: 'Panoramic Climb', road: 'Panoramic Highway', start: 'low', max: 3200 },
  { id: 'camino', name: 'Camino Alto Hill', road: 'Camino Alto', start: 'low', max: 2200 },
  { id: 'ridge', name: 'Blithedale Ridge Run', road: 'Blithedale Ridge Fire Road', start: 'low', max: 2600 },
] as const;

/**
 * What a time trial's reference time allows (m/s² and m/s), and its medals as multiples of it: the
 * rally stages' driving (src/gameplay/rally.ts), with checkpoints closer together.
 */
export const medalRules = { lateral: 9, accel: 4.5, brake: 7, paved: 40, dirt: 28, gold: 1.2, silver: 1.4, bronze: 1.75, gateSpacing: 250, gateMargin: 6 };

const drivable = (e: Edge) => e.kind <= Kind.Track || e.kind === Kind.Link;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** A point on a route, with the road's width there. */
export type RoutePoint = Point & { width: number; unpaved: boolean };

/**
 * A route along the edges named `road`: from its end nearest downtown or its lowest end,
 * taking the straightest way on at each junction, up to `max` meters. Points carry the
 * road's width there and whether it's unpaved.
 */
export function trialRoute(world: MillValley, road: string, start: 'downtown' | 'low', max: number) {
  const edges = world.edges.filter((e) => e.name === road && drivable(e));
  if (!edges.length) return null;
  const at = new Map<number, Edge[]>();
  for (const e of edges)
    for (const n of [e.a, e.b]) {
      if (!at.has(n)) at.set(n, []);
      at.get(n)!.push(e);
    }
  const ends = [...at.entries()].filter(([, list]) => list.length === 1).map(([n]) => n);
  const candidates = ends.length ? ends : [...at.keys()];
  const score = (n: number) => (start === 'downtown' ? Math.hypot(world.nodes[n].x, world.nodes[n].z) : world.terrain.heightAt(world.nodes[n].x, world.nodes[n].z));
  let node = candidates.reduce((a, b) => (score(b) < score(a) ? b : a));
  const points: RoutePoint[] = [];
  const used = new Set<Edge>();
  let heading: Point | null = null;
  let length = 0;
  while (length < max) {
    let best: { e: Edge; pts: Point[]; turn: number } | null = null;
    for (const e of at.get(node) ?? []) {
      if (used.has(e)) continue;
      const pts = e.a === node ? e.points : [...e.points].reverse();
      const d = { x: pts[1].x - pts[0].x, z: pts[1].z - pts[0].z };
      const turn = heading ? Math.acos(Math.max(-1, Math.min(1, (d.x * heading.x + d.z * heading.z) / (Math.hypot(d.x, d.z) * Math.hypot(heading.x, heading.z) || 1)))) : 0;
      if (!best || turn < best.turn) best = { e, pts, turn };
    }
    if (!best || best.turn > Math.PI * 0.6) break;
    used.add(best.e);
    for (const p of best.pts) {
      const last = points[points.length - 1];
      if (last && dist(last, p) < 0.5) continue;
      if (last) {
        const step = dist(last, p);
        if (length + step > max) {
          const t = (max - length) / step;
          points.push({ x: last.x + (p.x - last.x) * t, z: last.z + (p.z - last.z) * t, width: best.e.width, unpaved: best.e.unpaved });
          length = max;
          break;
        }
        length += step;
      }
      points.push({ x: p.x, z: p.z, width: best.e.width, unpaved: best.e.unpaved });
    }
    const n = points.length;
    heading = { x: points[n - 1].x - points[n - 2].x, z: points[n - 1].z - points[n - 2].z };
    node = best.e.a === node ? best.e.b : best.e.a;
  }
  return points.length > 1 ? { points, length } : null;
}

/** Evenly spaced points `step` apart along a polyline, with cumulative distances. */
export function resample(points: Point[], step: number) {
  const out: Point[] = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const l = dist(a, b);
    let d = step - carry;
    while (d <= l) {
      out.push({ x: a.x + ((b.x - a.x) * d) / l, z: a.z + ((b.z - a.z) * d) / l });
      d += step;
    }
    carry = l - (d - step);
  }
  const last = points[points.length - 1];
  if (dist(out[out.length - 1], last) > 0.5) out.push(last);
  return out;
}

/**
 * Seconds to drive a route at its limits: bends cap the speed at √(lateral × radius), the
 * road at `top` (per point); a forward pass accelerates and a backward pass brakes.
 */
export function referenceTime(points: Point[], top: (i: number) => number = () => medalRules.paved, R: { lateral: number; accel: number; brake: number } = medalRules) {
  const step = 10;
  const p = resample(points, step);
  const n = p.length;
  const limit = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = top(Math.min(points.length - 1, Math.round((i / Math.max(1, n - 1)) * (points.length - 1))));
    if (i >= 2 && i < n - 2) {
      // The circle through points 20 m either side.
      const a = p[i - 2],
        b = p[i],
        c = p[i + 2];
      const ab = dist(a, b),
        bc = dist(b, c),
        ca = dist(c, a);
      const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
      if (cross > 1e-6) v = Math.min(v, Math.sqrt(R.lateral * ((ab * bc * ca) / (2 * cross))));
    }
    limit[i] = v;
  }
  const v = new Float64Array(n);
  v[0] = 0;
  for (let i = 1; i < n; i++) v[i] = Math.min(limit[i], Math.sqrt(v[i - 1] ** 2 + 2 * R.accel * dist(p[i - 1], p[i])));
  for (let i = n - 2; i >= 1; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * R.brake * dist(p[i], p[i + 1])));
  let time = 0;
  for (let i = 1; i < n; i++) {
    const ds = dist(p[i - 1], p[i]);
    const a = v[i - 1],
      b = v[i];
    // Constant acceleration over the step.
    time += a + b > 1e-9 ? (2 * ds) / (a + b) : 0;
  }
  return time;
}

export function buildTrial(world: MillValley, plan: (typeof trialPlan)[number]): Trial | null {
  const route = trialRoute(world, plan.road, plan.start, plan.max);
  return route && trialAlong(plan, route.points, medalRules);
}

/** A rally stage: its legs end to end, each the way it's driven (specs/85-rally-stages.md). */
export function buildStage(world: MillValley, plan: StagePlan): Trial | null {
  const points: RoutePoint[] = [];
  for (const leg of plan.legs) {
    const road = trialRoute(world, leg.road, 'low', Infinity)?.points;
    if (!road) return null;
    const near = (p: Point) => road.reduce((best, q, i) => (dist(q, p) < dist(road[best], p) ? i : best), 0);
    const from = near(leg.from), to = near(leg.to);
    const part = from < to ? road.slice(from, to + 1) : road.slice(to, from + 1).reverse();
    for (const p of part) if (!points.length || dist(points[points.length - 1], p) > 0.5) points.push(p);
  }
  if (points.length < 2) return null;
  return { ...trialAlong({ id: plan.id, name: plan.name, road: plan.legs[0].road }, points, stageRules), notes: paceNotes(points) };
}

/** Every time trial and rally stage, with the plan each came from. */
export function allTrials(world: MillValley) {
  return [...trialPlan.map((plan) => ({ plan, trial: buildTrial(world, plan) })), ...stagePlan.map((plan) => ({ plan, trial: buildStage(world, plan) }))].flatMap(({ plan, trial }) => (trial ? [{ plan, trial }] : []));
}

function trialAlong(plan: { id: string; name: string; road: string }, points: RoutePoint[], R: typeof medalRules): Trial {
  const length = points.reduce((sum, p, i) => (i ? sum + dist(points[i - 1], p) : 0), 0);
  const along = (d: number) => {
    let acc = 0;
    for (let i = 1; i < points.length; i++) {
      const l = dist(points[i - 1], points[i]);
      if (acc + l >= d || i === points.length - 1) {
        const t = Math.max(0, Math.min(1, (d - acc) / (l || 1)));
        const a = points[i - 1],
          b = points[i];
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / (l || 1), dz: (b.z - a.z) / (l || 1), radius: b.width / 2 + R.gateMargin };
      }
      acc += l;
    }
    throw new Error('empty route');
  };
  const count = Math.ceil(length / R.gateSpacing);
  const gates = Array.from({ length: count }, (_, k) => along(((k + 1) * length) / count));
  const reference = referenceTime(points, (i) => (points[i].unpaved ? R.dirt : R.paved), R);
  const start = along(Math.min(10, length / 4));
  return {
    id: plan.id,
    name: plan.name,
    road: plan.road,
    points,
    length,
    start: { ...start, radius: 8 },
    gates,
    reference,
    gold: reference * R.gold,
    silver: reference * R.silver,
    bronze: reference * R.bronze,
  };
}

const lineOfSight = (world: MillValley, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) => {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  for (let s = 20; s < d - 20; s += 20) {
    const t = s / d;
    const x = from.x + (to.x - from.x) * t,
      z = from.z + (to.z - from.z) * t;
    if (world.terrain.heightAt(x, z) > from.y + (to.y - from.y) * t - 1) return false;
  }
  return true;
};

function nearestStreetName(world: MillValley, p: Point) {
  let best = '',
    bestD = 400;
  for (const e of world.edges) {
    if (!e.name || e.kind > Kind.Service) continue;
    for (const q of e.points) {
      const d = dist(p, q);
      if (d < bestD) (bestD = d), (best = e.name);
    }
  }
  return best;
}

export function photoSpots(world: MillValley): PhotoSpot[] {
  const t = world.terrain;
  const tam = world.pois.find((p) => p.kind === 'peak' && /Tamalpais/.test(p.name));
  // The bay: the open water nearest the middle of all the water.
  const water: Point[] = [];
  for (let x = t.minX; x < t.maxX; x += 50) for (let z = t.minZ; z < t.maxZ; z += 50) if (t.heightAt(x, z) < -1) water.push({ x, z });
  const mid = { x: water.reduce((s, p) => s + p.x, 0) / water.length, z: water.reduce((s, p) => s + p.z, 0) / water.length };
  const bay = water.reduce((a, b) => (dist(b, mid) < dist(a, mid) ? b : a));
  const subjects = [
    ...(tam ? [{ name: 'Mt. Tamalpais', x: tam.x, z: tam.z, y: t.heightAt(tam.x, tam.z) + 5 }] : []),
    { name: 'Richardson Bay', x: bay.x, z: bay.z, y: 0.5 },
    { name: 'downtown Mill Valley', x: 0, z: 0, y: t.heightAt(0, 0) + 10 },
  ];
  const out: PhotoSpot[] = [];
  const used = new Set<string>();
  for (const poi of world.pois) {
    if (poi.kind !== 'peak' && poi.kind !== 'viewpoint') continue;
    const street = nearestStreetName(world, poi);
    const name = poi.name || (street ? `Lookout on ${street}` : 'Hilltop Lookout');
    const eye = { x: poi.x, z: poi.z, y: t.heightAt(poi.x, poi.z) + 2 };
    const seen = subjects
      .map((s) => ({ s, d: Math.hypot(s.x - eye.x, s.z - eye.z) }))
      .filter(({ s, d }) => d >= 600 && lineOfSight(world, eye, s))
      .sort((a, b) => b.d - a.d)[0];
    if (!seen) continue;
    let id = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    while (used.has(id)) id += '-2';
    used.add(id);
    out.push({ id, name, x: poi.x, z: poi.z, subject: seen.s });
  }
  return out;
}

/**
 * Everything the activities need from the map; `layout` places the jobs at the seaplane dock and
 * by the C-130 (without it, at the seaplane base's anchor and the airfield's apron).
 */
export function activityMap(world: MillValley, layout?: Pick<Layout, 'vehicles' | 'seaplaneBase'> & Partial<Pick<Layout, 'places' | 'jetpackRacks' | 'marinas'>>): ActivityMap {
  const trials = allTrials(world).map((t) => t.trial);
  const centroid = (ring: Point[]) => ({ x: ring.reduce((s, p) => s + p.x, 0) / ring.length, z: ring.reduce((s, p) => s + p.z, 0) / ring.length });
  // Maya: by the playground nearest downtown (but not right where you start).
  const playgrounds = world.parks.playgrounds.map((g) => ({ ...centroid(g.ring), name: g.name })).filter((g) => Math.hypot(g.x, g.z) > 150);
  playgrounds.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const home = playgrounds[0] ?? { x: 200, z: 0, name: '' };
  const park = world.pois.filter((p) => p.kind === 'park').sort((a, b) => dist(a, home) - dist(b, home))[0];
  const mayaSpot = clearSpot(world, home, [], { min: 4, max: 40 }) ?? home;
  const maya = { ...mayaSpot, yaw: Math.atan2(mayaSpot.x - home.x, mayaSpot.z - home.z), park: park?.name || home.name || 'the park' };
  // Biscuit's hiding spots: parks, playgrounds and trails a walk away from Maya.
  const raw: Point[] = [...world.parks.areas.map((a) => centroid(a.ring)), ...playgrounds];
  for (const e of world.edges) if (e.kind === Kind.Path || e.kind === Kind.Footway || e.kind === Kind.Track) for (let i = 0; i < e.points.length; i += 6) raw.push(e.points[i]);
  const dogSpots: Point[] = [];
  for (const q of raw) {
    const d = dist(q, maya);
    if (d < 250 || d > 1500 || dogSpots.some((s) => dist(s, q) < 60)) continue;
    const spot = clearSpot(world, q, [], { min: 0, max: 10, road: true });
    if (spot && !world.roadAt(spot.x, spot.z)) dogSpots.push(spot);
  }
  dogSpots.sort((a, b) => Math.atan2(a.z - maya.z, a.x - maya.x) - Math.atan2(b.z - maya.z, b.x - maya.x));
  // Chef Gio at the pizza place nearest downtown.
  const shop = world.pois.filter((p) => p.kind === 'pizza').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? { x: 60, z: 60, name: 'the pizzeria' };
  // Out by the street and in sight of it: behind the shop is a wooded pocket walled in by
  // its neighbors.
  const seesStreet = (q: Point) => {
    const curb = world.streetNear(q.x, q.z, 12);
    if (!curb) return false;
    const d = dist(q, curb);
    for (let s = 0; s < d; s += 0.5) {
      const x = q.x + ((curb.x - q.x) * s) / d,
        z = q.z + ((curb.z - q.z) * s) / d,
        y = world.ground(x, z, 1e4).y;
      if (world.solid(x, z, 0.5, y + 1, y + 1.8)) return false;
    }
    return true;
  };
  const gioSpot = clearSpot(world, shop, [], { min: 2, max: 30, ok: seesStreet }) ?? clearSpot(world, shop, [], { min: 2, max: 30 }) ?? shop;
  const street = world.streetNear(gioSpot.x, gioSpot.z, 40);
  const beside = clearSpot(world, gioSpot, [{ ...gioSpot, r: 2.5 }], { min: 3.5, max: 14, ok: seesStreet }) ?? clearSpot(world, gioSpot, [{ ...gioSpot, r: 2.5 }], { min: 3.5, max: 25 }) ?? { x: gioSpot.x + 4, z: gioSpot.z };
  const gio = { ...gioSpot, yaw: street ? Math.atan2(gioSpot.x - street.x, gioSpot.z - street.z) : 0, shop: shop.name || 'the pizzeria' };
  // Side-on to the street, beside him.
  const scooter = { ...beside, yaw: gio.yaw + Math.PI / 2 };
  // Houses that order pizza: the street point in front of each.
  const houses: Point[] = [];
  world.buildings.forEach((b, i) => {
    if (b.type !== 'house' || i % 3) return;
    const c = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
    const curb = world.streetNear(c.x, c.z, 35);
    if (curb && world.terrain.heightAt(curb.x, curb.z) > 0.5) houses.push(curb);
  });
  // Job givers by the real places nearest downtown, facing the street.
  const giver = (kind: string, fallback: string) => {
    const poi = world.pois.filter((p) => p.kind === kind).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? { x: -60, z: 60, name: fallback };
    const spot = clearSpot(world, poi, [], { min: 2, max: 30 }) ?? poi;
    const curb = world.streetNear(spot.x, spot.z, 40);
    return { ...spot, yaw: curb ? Math.atan2(spot.x - curb.x, spot.z - curb.z) : 0, shop: poi.name || fallback };
  };
  const lou = giver('fuel', 'the gas station');
  const { dana, ruiz } = fireCrew(world);
  // Where fares go: named places, at the curb in front.
  const destinations = new Set(['cafe', 'restaurant', 'school', 'library', 'park', 'post_office', 'museum', 'townhall']);
  const places: (Point & { name: string })[] = [];
  for (const poi of world.pois) {
    if (!destinations.has(poi.kind) || !poi.name) continue;
    const curb = world.streetNear(poi.x, poi.z, 60);
    if (curb && world.terrain.heightAt(curb.x, curb.z) > 0.5 && !places.some((q) => q.name === poi.name)) places.push({ x: curb.x, z: curb.z, name: poi.name });
  }
  // Hurt hikers: off the road but within a few meters of a street a car can stop on.
  const hikers: (Point & { curb: Point })[] = [];
  for (const q of raw) {
    const curb = world.streetNear(q.x, q.z, 12);
    if (!curb || hikers.some((h) => dist(h, q) < 60) || world.roadAt(q.x, q.z) || world.terrain.heightAt(q.x, q.z) < 0.5) continue;
    hikers.push({ x: q.x, z: q.z, curb: { x: curb.x, z: curb.z } });
  }
  const brushFires = brushFireSpots(world, dana);
  // Captain Vanessa on the seaplane dock; Jo beside the C-130.
  const dock = layout?.seaplaneBase ?? seaplaneAnchor;
  const mara = { x: dock.x, z: dock.z, yaw: 0, shop: 'the seaplane base' };
  const herc = layout?.vehicles.find((v) => v.id === 'cargo') ?? world.places.aircraft[0];
  const jo = { x: herc.x + Math.cos(herc.yaw) * 22, z: herc.z - Math.sin(herc.yaw) * 22, yaw: herc.yaw, shop: 'the C-130' };
  // Air Boss Vega shoulder to shoulder with Jo, the same way round, on the side away from the airplane.
  const vega = { x: jo.x + Math.cos(herc.yaw) * 2.4, z: jo.z - Math.sin(herc.yaw) * 2.4, yaw: herc.yaw, shop: 'Tanker 122' };
  const airAttacks = airAttackSpots(world, jo);
  const sights: (Point & { name: string })[] = [];
  for (const poi of world.pois)
    if ((poi.kind === 'peak' || poi.kind === 'viewpoint' || poi.kind === 'attraction') && poi.name && !sights.some((q) => q.name === poi.name)) sights.push({ x: poi.x, z: poi.z, name: poi.name });
  // Drop zones: named parks first, then playgrounds, on dry, open land.
  const zones: (Point & { name: string })[] = [];
  for (const a of world.parks.areas) {
    const c = centroid(a.ring);
    if (!a.name || world.terrain.heightAt(c.x, c.z) < 1 || zones.some((z) => dist(z, c) < 300)) continue;
    zones.push({ ...c, name: a.name });
  }
  for (const g of playgrounds) if (g.name && world.terrain.heightAt(g.x, g.z) > 1 && !zones.some((z) => dist(z, g) < 300)) zones.push({ x: g.x, z: g.z, name: g.name });
  // Sergeant Ogden a few steps out from the station's door, facing the street.
  const station = policeStation(world);
  const door = station?.door ?? { x: 40, z: -40, yaw: 0 };
  const ortiz = { x: door.x - Math.sin(door.yaw) * 3, z: door.z - Math.cos(door.yaw) * 3, yaw: door.yaw, shop: station?.name ?? 'the police station' };
  // Captain Hollis on Throckmorton Ridge Fire Station's west side, by the wildland engine's tail (specs/42-jobs.md#wildfires);
  // on a map without the building, anywhere clear of the engine near the station, facing the street.
  const ridge = throckmortonStation(world);
  const engines = (layout?.vehicles ?? []).filter((v) => v.id === 'wildland-engine').map((v) => ({ x: v.x, z: v.z, r: 6 }));
  const crew = ridgeCrew(world);
  const hollisSpot = crew ? null : ridge ? (clearSpot(world, ridge, engines, { min: 3, max: 40 }) ?? ridge) : null;
  const ridgeCurb = hollisSpot ? world.streetNear(hollisSpot.x, hollisSpot.z, 60) : undefined;
  const hollis = crew
    ? crew.hollis
    : hollisSpot
    ? { x: hollisSpot.x, z: hollisSpot.z, yaw: ridgeCurb ? Math.atan2(hollisSpot.x - ridgeCurb.x, hollisSpot.z - ridgeCurb.z) : 0, shop: 'Throckmorton Ridge Fire Station' }
    : { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  const wildfires = ridge ? wildfireSpots(world, ridge) : [];
  const lookout = world.lookout;
  const wren = lookout ? { ...lookout.wren, shop: 'Gardner Lookout' } : { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  const courses = flightCourses(world, lookout);
  // Kestrel stands just clear of the gyrocopter's rotor, on the side you arrive from, facing you.
  const gyro = layout?.vehicles.find((v) => v.model === 'gyro');
  const arrival = layout?.places?.find((p) => p.name === 'Richardson Bay Airfield')?.place;
  let kestrel = { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  if (gyro && arrival) {
    const d = Math.max(1, dist(gyro, arrival));
    const x = gyro.x + ((arrival.x - gyro.x) / d) * 6.5,
      z = gyro.z + ((arrival.z - gyro.z) / d) * 6.5;
    kestrel = { x, z, yaw: Math.atan2(-(arrival.x - x), -(arrival.z - z)), shop: 'Richardson Bay Airfield' };
  }
  // Swift beside the airfield's jet pack rack, toward where you arrive, facing you.
  const rack = layout?.jetpackRacks?.[0];
  let swift = { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  if (rack && arrival) {
    const d = Math.max(1, dist(rack, arrival));
    const x = rack.x + ((arrival.x - rack.x) / d) * jetpackRackRules.swift + ((arrival.z - rack.z) / d) * 1.5,
      z = rack.z + ((arrival.z - rack.z) / d) * jetpackRackRules.swift - ((arrival.x - rack.x) / d) * 1.5;
    swift = { x, z, yaw: Math.atan2(-(arrival.x - x), -(arrival.z - z)), shop: 'Richardson Bay Airfield' };
  }
  // Grandma Dot at the end of the Corinthian Yacht Club's dock, and the speedboat at Richardson
  // Bay Marina that her challenges start in.
  const marina = (name: string) => layout?.marinas?.find((m) => m.name === name);
  const hers = marina('Corinthian Yacht Club'),
    home2 = marina('Richardson Bay Marina');
  const pier = hers && world.docks?.find((d) => Math.hypot(d.b.x - hers.x, d.b.z - hers.z) < 0.5);
  const speedboat = home2 && layout?.vehicles.filter((v) => v.model === 'speedboat').sort((a, b) => dist(a, home2) - dist(b, home2))[0];
  let dot = { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  const ayala = marina('Ayala Cove Marina');
  const ruth = ayala && { x: ayala.x, z: ayala.z, yaw: Math.atan2(36, -12) };
  if (pier && speedboat && dist(speedboat, home2) < 100) {
    const length = dist(pier.a, pier.b);
    const ux = (pier.b.x - pier.a.x) / length,
      uz = (pier.b.z - pier.a.z) / length;
    // At the very end, clear of the doors of the boats moored alongside (E would board one
    // nearer than her), looking out over the water for her sugar.
    dot = { x: pier.b.x - ux * 0.6, z: pier.b.z - uz * 0.6, yaw: Math.atan2(-ux, -uz), shop: 'the Corinthian Yacht Club' };
    courses.push(...boatCourses(world, { vehicle: speedboat.id, ayala, dock: { x: pier.b.x, z: pier.b.z, ux, uz } }));
  }
  const woods = world.muirWoods;
  const ash = woods ? { x: woods.ash.x, z: woods.ash.z, yaw: woods.ash.yaw, shop: 'Muir Woods' } : { x: 1e7, z: 1e7, yaw: 0, shop: '' };
  const line = woods?.course;
  let canopy: CanopyMap | null = null;
  if (line) {
    const launch = line.decks[0],
      landing = line.decks[line.decks.length - 1];
    const first = line.lines[0].start;
    // Round a launch tree you stand on its deck a step along from the first post, away from the
    // ladder; on a ground deck, in its middle.
    let stand = { x: launch.x, z: launch.z };
    if (launch.tree !== null) {
      const mid = (launch.bark + launch.outer) / 2;
      const post = Math.atan2(first.z - launch.z, first.x - launch.x);
      const ladder = launch.ladder ? Math.atan2(launch.ladder.out.z, launch.ladder.out.x) : post + Math.PI;
      const side = Math.sin(ladder - post) > 0 ? -1 : 1;
      const a = post + (side * 1.3) / mid;
      stand = { x: launch.x + Math.cos(a) * mid, z: launch.z + Math.sin(a) * mid };
    }
    canopy = {
      launch: { x: stand.x, z: stand.z, y: launch.y, yaw: Math.atan2(-(first.x - stand.x), -(first.z - stand.z)) },
      posts: line.lines.map((l) => ({ x: l.start.x, z: l.start.z, y: line.decks[l.from].y })),
      landing: { x: landing.x, z: landing.z, y: landing.y },
      par: () => line.par.time,
    };
  }
  const woodsJobs = woods
    ? { redds: woods.redds, lostSpots: woods.lostSpots, creekDistance: (x: number, z: number) => woods.creekDistance(x, z, 12), ...(woods.clutch ? { clutchAlong: woods.clutch.along } : {}) }
    : {};
  return { dangerSite: (pick, flown, near) => pickDangerSite(world, wildGround(world), pick, flown, near), burnoverSite: (pick, flown) => pickBurnoverSite(world, wildGround(world), pick, flown), redFlagSite: (pick, flown) => pickRedFlagSite(world, wildGround(world), pick, flown), jumpSite: (pick, flown) => pickJumpSite(world, wildGround(world), pick, flown), burnLine: (pick, done) => pickBurnLine(world, wildGround(world), pick, done), radioLine: (pick, done, near) => pickRadioLine(world, wildGround(world), pick, done, near), smokeSite: (pick, done) => (ridge ? pickSmokeSite(world, wildGround(world), wildfires, ridge, pick, done) : null), homecoming: () => homecomingSite(world, layout?.places?.find((p) => p.name === 'Downtown Mill Valley')?.place ?? null), trials, maya, dogSpots, gio, scooter, houses, photos: photoSpots(world), lou, dana, places, hikers, brushFires, mara, jo, sights, zones, ortiz, ruiz, hollis, wildfires, vega, airAttacks, tanker: { x: herc.x, z: herc.z }, wren, kestrel, swift, dot, ruth, courses, ash, canopy, ...woodsJobs };
}
