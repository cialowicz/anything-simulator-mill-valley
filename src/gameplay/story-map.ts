// Where the story happens in the real Mill Valley: the people at their places, the sightings
// just outside downtown, a slime creek, the school and its attackers' starting points, the
// nest at the top of the Old Railroad Grade, and the discoveries, acorns and first-aid kits.
import { island } from '../world/mesozoic';
import { muirWoodsRules } from '../world/muir-woods';
import { Kind, type MillValley } from '../world/map';
import type { Layout } from './fleet';
import type { Garage } from './garage';
import type { SafeArea } from './monsters';
import { characterIds, type CharacterId, type Place, type StoryMap } from './story';
import { climbRules, type ClimbFight } from './climb';
import { alongRoute, drivePlans, driveRules, type Drive, type DriveStep } from './drives';
import { findRoute } from './navigation';
import { glowRules, type Glow } from './glow-watch';
import type { PoolsMap } from './tide-pools';
import type { BayMap } from './run-the-bay';
import { diveRules, type DiveMap } from './the-dive';
import type { MotherMap } from './tide-mother';
import { at as chart } from './marinas';

/** Downtown, the airfield, Tam Valley Elementary, the towns and Muir Woods: where monsters never go. */
export function townSafeAreas(world: MillValley): SafeArea[] {
  const apron = world.airfield.apron;
  return [
    { x: 0, z: 0, radius: 700 },
    { x: apron.reduce((t, p) => t + p.x, 0) / apron.length, z: apron.reduce((t, p) => t + p.z, 0) / apron.length, radius: 600 },
    { x: world.places.school.x, z: world.places.school.z, radius: 300 },
    // The other airfields' aprons.
    ...world.airfields.slice(1).map((f) => ({ x: f.apron.reduce((t, p) => t + p.x, 0) / f.apron.length, z: f.apron.reduce((t, p) => t + p.z, 0) / f.apron.length, radius: 400 })),
    // Mesozoic Mountain, where the dinosaurs are trouble enough.
    ...(world.mesozoic ? [{ x: island.x, z: island.z, radius: island.radius }] : []),
    // The towns of Stinson Beach, Muir Beach and Sausalito.
    ...world.places.towns.map((t, i) => ({ x: t.x, z: t.z, radius: [450, 250, 600][i] ?? 300 })),
    // Muir Woods: the entrance, the grove and the Canopy Line (specs/55-muir-woods.md#the-place).
    ...(world.muirWoods ? [{ ...muirWoodsRules.safe }] : []),
  ];
}

/**
 * The nearest open spot to `near`, between `min` and `max` meters away: dry, level enough,
 * off the road (unless allowed), out of buildings, clear of `taken`, and passing `ok`.
 */
export function clearSpot(
  world: MillValley,
  near: Place,
  taken: { x: number; z: number; r: number }[],
  options: { min?: number; max?: number; road?: boolean; ok?: (q: Place) => boolean } = {},
): Place | null {
  const { min = 2, max = 40, road = false, ok } = options;
  for (let r = min; r <= max; r += 1)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5) continue;
      if (!road && world.roadAt(x, z)) continue;
      if (world.solid(x, z, 0.8, y + 0.2, y + 1.8)) continue;
      if (Math.abs(world.terrain.heightAt(x + 1, z) - world.terrain.heightAt(x - 1, z)) > 0.8) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r)) continue;
      if (ok && !ok({ x, z })) continue;
      return { x, z };
    }
  return null;
}

/** Picks `count` points spread as far apart as possible, starting from the first. */
function spread<T extends Place>(candidates: T[], count: number) {
  if (!candidates.length) return [];
  const out = [candidates[0]];
  while (out.length < count) {
    let best: T | null = null,
      bestD = -1;
    for (const c of candidates) {
      const d = Math.min(...out.map((o) => Math.hypot(o.x - c.x, o.z - c.z)));
      if (d > bestD) (bestD = d), (best = c);
    }
    if (!best || bestD <= 0) break;
    out.push(best);
  }
  return out;
}

/** The sightings: this far from each other, m, picked from spots `thin` m apart, the best by road of the `tried` shortest as the crow flies. */
const loopRules = { apart: 500, thin: 120, tried: 80 };
const dist = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Three of the `spots`, in order, for the shortest loop by road from `from` round them and on to
 * `to`, no leg of it much longer than the others (specs/22-story.md#the-missions).
 */
function shortLoop<T extends Place>(world: MillValley, spots: T[], from: Place, to: Place): T[] {
  const { apart, thin, tried } = loopRules;
  const some: T[] = [];
  for (const q of spots) if (some.every((o) => dist(o, q) > thin)) some.push(q);
  const loops: { stops: T[]; line: number }[] = [];
  // Only those near the shortest seen so far: there are over a million in all.
  let shortest = Infinity;
  for (const a of some)
    for (const b of some) {
      if (dist(a, b) < apart) continue;
      const so = dist(from, a) + dist(a, b);
      if (so > shortest * 1.25) continue;
      for (const c of some) {
        const line = so + dist(b, c) + dist(c, to);
        if (line > shortest * 1.25 || dist(a, c) < apart || dist(b, c) < apart) continue;
        shortest = Math.min(shortest, line);
        loops.push({ stops: [a, b, c], line });
      }
    }
  if (!loops.length) return spread(spots, 3);
  loops.sort((a, b) => a.line - b.line);
  let best = loops[0].stops,
    least = Infinity;
  for (const { stops } of loops.slice(0, tried)) {
    const way = [from, ...stops, to];
    const legs = way.slice(1).map((q, i) => findRoute(world, way[i], q, 'drive')?.length ?? Infinity);
    const cost = legs.reduce((s, l) => s + l, 0) + Math.max(...legs);
    if (cost < least) [least, best] = [cost, stops];
  }
  return best;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const discoveryKinds = new Set(['park', 'playground', 'viewpoint', 'attraction', 'museum', 'library', 'townhall']);
const aidKinds = new Set(['fire_station', 'school', 'library', 'townhall']);

/** A latitude and longitude in map meters, as the map build projects them (scripts/map-area.mjs). */
function at(lat: number, lon: number): Place {
  const rad = Math.PI / 180;
  return { x: (lon + 122.54801) * rad * 6378137 * Math.cos(37.90649 * rad), z: -(lat - 37.90649) * rad * 6378137 };
}

/**
 * The second act's green glows (specs/49-the-tide-things.md#glow-watch): on dry sand at the water's
 * edge, outside every safe area, as near as can be to a spot on each beach.
 */
function coastGlows(world: MillValley, safe: SafeArea[]): Glow[] {
  const beaches: [name: string, lat: number, lon: number][] = [
    ['Muir Beach', 37.8605, -122.5765],
    ['Stinson Beach', 37.902, -122.652],
    ['Bolinas Lagoon', 37.91, -122.683],
  ];
  const dry = (x: number, z: number) => {
    const y = world.ground(x, z, 1e4).y;
    return y > world.waterLevel + 0.5 && y < world.waterLevel + 4;
  };
  const wet = (x: number, z: number) => world.ground(x, z, 1e4).y < world.waterLevel;
  const shore = (x: number, z: number) => {
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      if (wet(x + Math.cos(t) * glowRules.water, z + Math.sin(t) * glowRules.water)) return true;
    }
    return false;
  };
  const out: Glow[] = [];
  for (const [name, lat, lon] of beaches) {
    const c = at(lat, lon);
    search: for (let r = 0; r <= 900; r += 10)
      for (let k = 0; k < 64; k++) {
        const t = (k / 64) * Math.PI * 2;
        const x = c.x + Math.cos(t) * r,
          z = c.z + Math.sin(t) * r;
        if (!dry(x, z) || safe.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + glowRules.margin)) continue;
        if (!shore(x, z) || world.solid(x, z, 3, -1e4, 1e4)) continue;
        out.push({ name, x, z });
        break search;
      }
  }
  return out;
}

/**
 * Run the Bay (specs/49-the-tide-things.md#run-the-bay): three rafts out on Richardson Bay, each
 * the deep water nearest a point on the chart, well clear of the towns, the moored boats and each
 * other; and Kai's spot on the dock beside the Sea Pickle, facing her.
 */
function runTheBay(world: MillValley, layout: Layout, safe: SafeArea[]): BayMap {
  const pickle = layout.vehicles.find((v) => v.model === 'seaPickle');
  const boats = layout.vehicles.filter((v) => v.id.startsWith('marina-') || v.id.startsWith('anchored-'));
  const deep = (x: number, z: number) => world.ground(x, z, world.waterLevel - 1).y < world.waterLevel - 3;
  const rafts: Place[] = [];
  for (const c of [chart(37.88134, -122.48197), chart(37.87146, -122.48539), chart(37.86517, -122.47742)])
    search: for (let r = 0; r <= 600; r += 20)
      for (let k = 0; k < Math.max(1, Math.round(r / 10)); k++) {
        const t = (k / Math.max(1, Math.round(r / 10))) * Math.PI * 2;
        const x = c.x + Math.cos(t) * r,
          z = c.z + Math.sin(t) * r;
        if (!deep(x, z) || safe.some((s) => Math.hypot(s.x - x, s.z - z) <= s.radius + 320)) continue;
        if (boats.some((b) => Math.hypot(b.x - x, b.z - z) <= 80) || rafts.some((o) => Math.hypot(o.x - x, o.z - z) < 620)) continue;
        // Deep all round the mat, too.
        if (![0, 1, 2, 3, 4, 5].every((a) => deep(x + Math.cos(a) * 8, z + Math.sin(a) * 8))) continue;
        rafts.push({ x, z });
        break search;
      }
  if (!pickle) return { rafts, kai: { x: 0, z: 0, yaw: 0 }, pickle: 'marina-0-seaPickle' };
  // On the dock: the nearest point to her off the water.
  let kai = { x: pickle.x, z: pickle.z, d: Infinity };
  for (let r = 1.5; r <= 6; r += 0.25)
    for (let k = 0; k < 48; k++) {
      const t = (k / 48) * Math.PI * 2;
      const x = pickle.x + Math.cos(t) * r,
        z = pickle.z + Math.sin(t) * r;
      if (world.ground(x, z, 10).y > world.waterLevel + 0.2 && !layout.vehicles.some((v) => v !== pickle && Math.hypot(v.x - x, v.z - z) < 2.5) && r < kai.d) kai = { x, z, d: r };
    }
  return { rafts, kai: { x: kai.x, z: kai.z, yaw: Math.atan2(-(pickle.x - kai.x), -(pickle.z - kai.z)) }, pickle: pickle.id };
}

/**
 * The Dive (specs/49-the-tide-things.md#the-dive): three pods in a line on the floor at the mouth
 * of Horseshoe Cove, south of Travis Marina, in water deep enough to dive to on one breath; Dee on
 * Schoonmaker Point's dock where fast travel lands, and the wake-up on Travis Marina's.
 */
function theDive(world: MillValley, layout: Layout): DiveMap {
  const place = (name: string) => {
    const p = layout.places.find((q) => q.name === name)?.place ?? layout.start;
    return { x: p.x, z: p.z, yaw: p.yaw ?? 0 };
  };
  const dee = place('Schoonmaker Point Marina'),
    wake = place('Travis Marina');
  const travis = layout.marinas?.find((m) => m.name === 'Travis Marina');
  if (!travis) return { pods: [], dee, wake };
  const moored = layout.vehicles.filter((v) => v.id.startsWith('marina-') || v.id.startsWith('anchored-'));
  const [shallow, deep] = diveRules.depth;
  const floor = (x: number, z: number) => world.ground(x, z, world.waterLevel - 1).y;
  // Inside the range with a little to spare, all round, so it doesn't sit on a ledge.
  const ok = (x: number, z: number) =>
    [
      [0, 0],
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ].every(([dx, dz]) => {
      const d = world.waterLevel - floor(x + dx, z + dz);
      return d >= shallow + 0.3 && d <= deep - 0.3;
    }) &&
    Math.hypot(x - travis.x, z - travis.z) <= diveRules.reach - 20 &&
    moored.every((v) => Math.hypot(v.x - x, v.z - z) >= diveRules.boats + 5);
  const pods: Place[] = [];
  const c = chart(37.83125, -122.47685);
  first: for (let r = 0; r <= 300; r += 5)
    for (let k = 0, n = Math.max(1, Math.round(r / 4)); k < n; k++) {
      const t = (k / n) * Math.PI * 2;
      const x = c.x + Math.cos(t) * r,
        z = c.z + Math.sin(t) * r;
      if (!ok(x, z)) continue;
      pods.push({ x, z });
      break first;
    }
  while (pods.length && pods.length < 3) {
    const last = pods[pods.length - 1];
    let best: Place | null = null;
    for (let r = diveRules.gap[0] + 2; r <= diveRules.gap[1] - 2; r += 2)
      for (let k = 0; k < 36; k++) {
        const t = (k / 36) * Math.PI * 2;
        const x = last.x + Math.cos(t) * r,
          z = last.z + Math.sin(t) * r;
        if (!ok(x, z) || pods.some((q) => Math.hypot(q.x - x, q.z - z) < diveRules.gap[0])) continue;
        // On in a line, away from the first.
        if (!best || Math.hypot(x - pods[0].x, z - pods[0].z) > Math.hypot(best.x - pods[0].x, best.z - pods[0].z)) best = { x, z };
      }
    if (!best) break;
    pods.push(best);
  }
  return { pods: pods.map((q) => ({ x: q.x, y: floor(q.x, q.z) + diveRules.rise, z: q.z })), dee, wake };
}

/**
 * The Tide Mother's stages (specs/49-the-tide-things.md#the-tide-mother): deep water off Sausalito,
 * mid-bay, and 60–200 m off the Mill Valley shore by Bayfront Park, each well outside the safe
 * areas; the swims between them through water at least 1.5 m deep; and dry land on the shore by the
 * last, where a knockout wakes you.
 */
function tideMother(world: MillValley, safe: SafeArea[]): MotherMap {
  const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, world.waterLevel - 1).y;
  const clear = (x: number, z: number) => safe.every((a) => Math.hypot(x - a.x, z - a.z) >= a.radius + 220);
  /** The nearest dry land, m, out to `max`. */
  const land = (x: number, z: number, max: number) => {
    for (let r = 10; r <= max; r += 5)
      for (let k = 0; k < 72; k++) if (depth(x + Math.cos((k / 72) * Math.PI * 2) * r, z + Math.sin((k / 72) * Math.PI * 2) * r) <= 0) return r;
    return Infinity;
  };
  // Deep under her and all round her body.
  const roomy = (x: number, z: number) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => depth(x + Math.cos((k * Math.PI) / 4) * 10, z + Math.sin((k * Math.PI) / 4) * 10) >= 3) && depth(x, z) >= 3.5;
  const near = (c: Place, ok: (x: number, z: number) => boolean) => {
    for (let r = 0; r <= 800; r += 10)
      for (let k = 0, n = Math.max(1, Math.round(r / 8)); k < n; k++) {
        const t = (k / n) * Math.PI * 2;
        const x = c.x + Math.cos(t) * r,
          z = c.z + Math.sin(t) * r;
        if (ok(x, z)) return { x, z };
      }
    return null;
  };
  const shoreOk = (x: number, z: number) => {
    const d = land(x, z, 200);
    return d >= 70 && d <= 190;
  };
  const spots = [
    near(chart(37.86247, -122.47685), (x, z) => roomy(x, z) && clear(x, z)),
    near(chart(37.87729, -122.49108), (x, z) => roomy(x, z) && clear(x, z)),
    near(chart(37.88493, -122.51886), (x, z) => roomy(x, z) && clear(x, z) && shoreOk(x, z)),
  ];
  if (spots.some((p) => !p)) return { spots: [], paths: [], shore: { x: 0, z: 0, yaw: 0 } };
  const [a, b, c] = spots as Place[];
  // The shore: the nearest dry, open ground to the last spot, a few meters up the bank.
  let shore = { x: c.x, z: c.z, yaw: 0 };
  search: for (let r = 60; r <= 200; r += 2)
    for (let k = 0; k < 120; k++) {
      const t = (k / 120) * Math.PI * 2;
      const x = c.x + Math.cos(t) * (r + 6),
        z = c.z + Math.sin(t) * (r + 6);
      if (depth(c.x + Math.cos(t) * r, c.z + Math.sin(t) * r) > 0 || depth(x, z) > -0.3 || world.solid(x, z, 0.5, -1e4, 1e4) || r + 6 > 200) continue;
      shore = { x, z, yaw: Math.atan2(-(c.x - x), -(c.z - z)) };
      break search;
    }
  return { spots: [a, b, c], paths: [swimPath(depth, a, b), swimPath(depth, b, c)], shore };
}

/** A swim from `from` to `to` through water at least 1.5 m deep: a search over a 25 m grid, then pulled tight. */
function swimPath(depth: (x: number, z: number) => number, from: Place, to: Place): Place[] {
  const wet = (p: Place, q: Place) => {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 3));
    for (let j = 0; j <= n; j++) if (depth(p.x + ((q.x - p.x) * j) / n, p.z + ((q.z - p.z) * j) / n) < 1.6) return false;
    return true;
  };
  if (wet(from, to)) return [from, to];
  const cell = 25,
    margin = 1500;
  const x0 = Math.min(from.x, to.x) - margin,
    z0 = Math.min(from.z, to.z) - margin;
  const w = Math.ceil((Math.max(from.x, to.x) + margin - x0) / cell),
    h = Math.ceil((Math.max(from.z, to.z) + margin - z0) / cell);
  const centre = (i: number) => ({ x: x0 + (i % w) * cell, z: z0 + Math.floor(i / w) * cell });
  const index = (p: Place) => Math.round((p.z - z0) / cell) * w + Math.round((p.x - x0) / cell);
  const start = index(from),
    goal = index(to);
  const back = new Int32Array(w * h).fill(-1);
  back[start] = start;
  const queue = [start];
  for (let q = 0; q < queue.length && back[goal] < 0; q++) {
    const i = queue[q];
    const p = i === start ? from : centre(i);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const ix = (i % w) + dx,
        iz = Math.floor(i / w) + dz;
      if (ix < 0 || iz < 0 || ix >= w || iz >= h) continue;
      const j = iz * w + ix;
      if (back[j] >= 0) continue;
      const to2 = j === goal ? to : centre(j);
      if (!wet(p, to2)) continue;
      back[j] = i;
      queue.push(j);
    }
  }
  if (back[goal] < 0) return [from, to];
  const raw: Place[] = [to];
  for (let i = back[goal]; i !== start; i = back[i]) raw.push(centre(i));
  raw.push(from);
  raw.reverse();
  // Pulled tight: from each corner, straight on to the furthest point still in the water.
  const path = [from];
  for (let i = 0; i < raw.length - 1; ) {
    let j = raw.length - 1;
    while (j > i + 1 && !wet(raw[i], raw[j])) j--;
    path.push(raw[j]);
    i = j;
  }
  return path;
}

/**
 * Tide Pools' beach (specs/49-the-tide-things.md#tide-pools), from Muir Beach's glow: three
 * clusters on along the sand by the water, away from town; a surf point in the water off each;
 * and where a knockout wakes you, in the safe area nearest the eggs.
 */
function tidePools(world: MillValley, glow: Glow | undefined, safe: SafeArea[]): PoolsMap {
  if (!glow) return { eggs: [], surf: [], wake: { x: 0, z: 0, yaw: 0 } };
  const ground = (x: number, z: number) => world.ground(x, z, 1e4).y;
  const wet = (x: number, z: number, below = 0) => ground(x, z) < world.waterLevel - below;
  const shore = (x: number, z: number) => {
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      if (wet(x + Math.cos(t) * glowRules.water, z + Math.sin(t) * glowRules.water)) return true;
    }
    return false;
  };
  // How far outside the nearest safe area's edge.
  const clear = (x: number, z: number) => Math.min(...safe.map((s) => Math.hypot(s.x - x, s.z - z) - s.radius));
  const eggs: Place[] = [{ x: glow.x, z: glow.z }];
  while (eggs.length < 3) {
    const last = eggs[eggs.length - 1];
    let best: Place | null = null;
    for (let r = 18; r <= 30; r += 3)
      for (let k = 0; k < 32; k++) {
        const t = (k / 32) * Math.PI * 2;
        const x = last.x + Math.cos(t) * r,
          z = last.z + Math.sin(t) * r;
        const y = ground(x, z);
        if (y < world.waterLevel + 0.5 || y > world.waterLevel + 4 || !shore(x, z) || world.solid(x, z, 2, -1e4, 1e4)) continue;
        if (clear(x, z) <= glowRules.margin || eggs.some((e) => Math.hypot(e.x - x, e.z - z) < 15)) continue;
        // On down the beach, away from town.
        if (!best || clear(x, z) > clear(best.x, best.z)) best = { x, z };
      }
    if (!best) break;
    eggs.push(best);
  }
  // Off each, straight out to sea: the deepest water 40 m away (not along the shore, by the next cluster).
  const surf = eggs.map((e) => {
    let best = { x: e.x, z: e.z, y: Infinity };
    for (let k = 0; k < 48; k++) {
      const t = (k / 48) * Math.PI * 2;
      const x = e.x + Math.cos(t) * 40,
        z = e.z + Math.sin(t) * 40;
      const y = ground(x, z);
      if (y < best.y) best = { x, z, y };
    }
    return { x: best.x, z: best.z };
  });
  // Waking: open, dry ground just inside the safe area nearest the eggs, facing them.
  let wake = { x: glow.x, z: glow.z, yaw: 0 };
  search: for (let r = 20; r <= 300; r += 5)
    for (let k = 0; k < 48; k++) {
      const t = (k / 48) * Math.PI * 2;
      const x = glow.x + Math.cos(t) * r,
        z = glow.z + Math.sin(t) * r;
      if (clear(x, z) > -3 || ground(x, z) < world.waterLevel + 0.5 || world.solid(x, z, 2, -1e4, 1e4)) continue;
      // Forward is (−sin yaw, −cos yaw).
      wake = { x, z, yaw: Math.atan2(-(glow.x - x), -(glow.z - z)) };
      break search;
    }
  return { eggs, surf, wake };
}

export function storyMap(world: MillValley, layout: Layout, garages: Garage[], safe: SafeArea[]): StoryMap {
  const p = world.places;
  const start = layout.start;
  const arrival = (name: string) => layout.places.find((pl) => pl.name === name)?.place ?? start;
  const taken: { x: number; z: number; r: number }[] = [
    ...layout.vehicles.map((v) => ({ x: v.x, z: v.z, r: 4 })),
    ...(layout.jetpackRacks ?? []).map((r) => ({ x: r.x, z: r.z, r: 4 })),
    // People stand back from where you arrive, so E there still means "get in".
    ...layout.places.map((pl) => ({ x: pl.place.x, z: pl.place.z, r: 5 })),
  ];
  const library = world.pois.filter((poi) => poi.kind === 'library').sort((a, b) => dist(a, start) - dist(b, start))[0] ?? start;
  const garage = [...garages].sort((a, b) => dist(a, start) - dist(b, start))[0];
  const homes: Record<CharacterId, Place> = {
    mayor: start,
    scientist: library,
    mechanic: garage ? garage.sign : start,
    coach: p.school,
    ranger: arrival('Old Railroad Grade'),
    pilot: arrival('Richardson Bay Airfield'),
  };
  const characters = {} as StoryMap['characters'];
  for (const id of characterIds) {
    const home = homes[id];
    const spot = clearSpot(world, home, taken, { min: 2.5, max: 40 }) ?? home;
    taken.push({ x: spot.x, z: spot.z, r: 2.5 });
    // Facing back toward their place, where you'll come from.
    characters[id] = { ...spot, yaw: Math.atan2(spot.x - home.x, spot.z - home.z) };
  }

  // The ending (specs/22-story.md#the-ending): the other five round Rosa, behind and beside her
  // (you come up in front of her to talk), facing her; the Golden Pickle a little way off.
  const rosa = characters.mayor;
  const gathering = { mayor: rosa } as StoryMap['gathering'];
  const others = characterIds.filter((id) => id !== 'mayor');
  others.forEach((id, k) => {
    // Rosa faces (−sin yaw, −cos yaw); round from 80° off that to 280°.
    const a = rosa.yaw + Math.PI + ((k - (others.length - 1) / 2) / (others.length - 1)) * ((200 * Math.PI) / 180);
    const want = { x: rosa.x - Math.sin(a) * 5, z: rosa.z - Math.cos(a) * 5 };
    const ok = (q: Place) => {
      const d = dist(q, rosa);
      return d >= 3 && d <= 9;
    };
    const spot = clearSpot(world, want, taken, { min: 0, max: 6, ok }) ?? clearSpot(world, rosa, taken, { min: 3, max: 9 }) ?? want;
    taken.push({ x: spot.x, z: spot.z, r: 2 });
    gathering[id] = { x: spot.x, z: spot.z, yaw: Math.atan2(spot.x - rosa.x, spot.z - rosa.z) };
  });
  const keepsake = clearSpot(world, rosa, [...taken.map((t) => ({ ...t, r: Math.max(t.r, 3.5) }))], { min: 8, max: 40 }) ?? { x: rosa.x + 10, z: rosa.z };

  const outside = (q: Place, margin: number) => safe.every((s) => dist(q, s) > s.radius + margin);
  const downtown = safe[0];

  // Sightings: on streets just outside downtown's safe area, one short loop from Rosa to the library.
  const roadside: (Place & { dx: number; dz: number })[] = [];
  for (const e of world.edges) {
    if (e.kind > Kind.Residential || e.deck) continue;
    for (let i = 0; i < e.points.length; i += 2) {
      const q = e.points[i];
      const a = e.points[Math.max(0, i - 1)],
        b = e.points[Math.min(e.points.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const d = dist(q, start);
      if (d < downtown.radius + 60 || d > 1200 || !outside(q, 20)) continue;
      if (world.ground(q.x, q.z, 1e4).y < world.waterLevel + 0.5) continue;
      roadside.push({ x: q.x, z: q.z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
    }
  }
  const names = ['Claw marks', 'A slime trail', 'A smashed fence'];
  const sightings = shortLoop(world, roadside, characters.mayor, characters.scientist).map((q, i) => ({ ...q, name: names[i] }));

  // The slime creek: the creek point outside every safe area nearest the library.
  let creek: Place | null = null;
  for (const s of world.streams)
    for (const q of s)
      if (outside(q, 30) && world.ground(q.x, q.z, 1e4).y > world.waterLevel + 0.5 && (!creek || dist(q, library) < dist(creek, library))) creek = q;
  const slimeCreek = clearSpot(world, creek ?? start, [], { min: 0, max: 40, road: true }) ?? creek ?? start;

  const schoolArea = safe.reduce((a, b) => (dist(b, p.school) < dist(a, p.school) ? b : a));
  const school = { x: p.school.x, z: p.school.z, radius: schoolArea.radius };
  const ring: Place[] = [];
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    const q = { x: school.x + Math.cos(a) * 150, z: school.z + Math.sin(a) * 150 };
    const spot = clearSpot(world, q, [], { min: 0, max: 20, road: true });
    if (spot) ring.push(spot);
  }
  const waveStarts = spread(ring, 3);

  // The nest: at the top of the Old Railroad Grade's time trial, just off the road.
  const top = world.raceAt(world.raceLength);
  const nest = clearSpot(world, top, [], { min: 6, max: 60 }) ?? top;

  // The fights on the way up (specs/22-story.md#the-climb): on the road, the Hairpin's
  // runners lurking in the woods on its uphill side.
  const climb: ClimbFight[] = climbRules.at.map((share, i) => {
    const q = world.raceAt(world.raceLength * share);
    const l = Math.hypot(q.dx, q.dz) || 1;
    const dx = q.dx / l,
      dz = q.dz / l;
    let lurk: Place = { x: q.x, z: q.z };
    if (i === 1) {
      const sides = [1, -1].map((k) => ({ x: q.x - dz * k * 30, z: q.z + dx * k * 30 }));
      const up = sides.reduce((a, b) => (world.terrain.heightAt(b.x, b.z) > world.terrain.heightAt(a.x, a.z) ? b : a));
      lurk = clearSpot(world, up, [], { min: 0, max: 12 }) ?? up;
    }
    // The Goo's slicks follow the road round its bends.
    const slicks =
      i === 2
        ? [-0.5, 0, 0.5].map((k) => {
            const s = world.raceAt(world.raceLength * share + climbRules.slick.spread * k);
            return { x: s.x, z: s.z };
          })
        : undefined;
    return { name: climbRules.names[i], x: q.x, z: q.z, dx, dz, lurk, ...(slicks ? { slicks } : {}) };
  });

  // The long drives' ambushes (specs/22-story.md#on-the-road): along the route by road, out of
  // every safe area, their lurkers in the trees on the uphill side.
  const legs: [DriveStep, Place, Place][] = [
    ['defend', characters.mechanic, characters.coach],
    ['source', characters.coach, characters.ranger],
    ['nest', characters.ranger, nest],
    ['home', nest, characters.mayor],
  ];
  const drives: Drive[] = legs.map(([step, from, to]) => {
    const route = findRoute(world, from, to, 'drive')?.points ?? [];
    const ambushes: Drive['ambushes'] = [];
    for (const plan of drivePlans[step].ambushes) {
      const ok = (q: Place) =>
        outside(q, driveRules.margin) &&
        !!world.roadAt(q.x, q.z) &&
        !world.roadAt(q.x, q.z)?.deck &&
        world.ground(q.x, q.z, 1e4).y > world.waterLevel + 0.5 &&
        ambushes.every((a) => dist(a, q) > driveRules.apart);
      const q = alongRoute(route, plan.at, ok);
      if (!q) continue;
      const sides = [1, -1].map((k) => ({ x: q.x - q.dz * k * driveRules.lurk, z: q.z + q.dx * k * driveRules.lurk }));
      const up = sides.reduce((a, b) => (world.terrain.heightAt(b.x, b.z) > world.terrain.heightAt(a.x, a.z) ? b : a));
      const lurk = clearSpot(world, up, [], { min: 0, max: 12 }) ?? up;
      ambushes.push({ kind: plan.kind, x: q.x, z: q.z, dx: q.dx, dz: q.dz, lurk });
    }
    return { step, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, ambushes };
  });

  const discoveries: StoryMap['discoveries'] = [];
  const add = (name: string, q: Place) => {
    const id = slug(name);
    if (!id || discoveries.some((d) => d.id === id)) return;
    discoveries.push({ id, name, x: q.x, z: q.z });
  };
  // Nothing where you arrive by fast travel: its message would hide the prompt to hop in.
  // Except at Mayor's Lookout: the viewpoint itself is the place to discover.
  const arrivals = layout.places.filter((pl) => pl.name !== "Mayor's Lookout").map((pl) => pl.place);
  for (const poi of world.pois)
    if (discoveryKinds.has(poi.kind) && poi.name && arrivals.every((a) => dist(poi, a) > 60)) add(poi.name, poi);

  // Golden acorns: 12 in parks, 8 along the fire roads, all within the original Mill Valley
  // map, so the acorns a saved game has found keep their places as the map grows.
  const inMillValley = (q: { x: number; z: number }) => q.x > -3245 && q.x < 4655 && q.z > -3170 && q.z < 3835;
  const acorns: Place[] = [];
  const parks = world.pois.filter((poi) => poi.kind === 'park' && poi.name && inMillValley(poi)).sort((a, b) => a.name.localeCompare(b.name));
  for (const park of parks) {
    if (acorns.length >= 12) break;
    const spot = clearSpot(world, park, acorns.map((a) => ({ ...a, r: 20 })), { min: 3, max: 25 });
    if (spot) acorns.push(spot);
  }
  const trails: Place[] = [];
  for (const e of world.edges) {
    if (e.kind !== Kind.Track || e.deck) continue;
    for (let i = 1; i < e.points.length - 1; i += 3) {
      const q = e.points[i];
      if (inMillValley(q) && world.ground(q.x, q.z, 1e4).y > world.waterLevel + 0.5 && !world.solid(q.x, q.z, 0.8, -1e4, 1e4)) trails.push(q);
    }
  }
  trails.sort((a, b) => dist(a, top) - dist(b, top));
  acorns.push(...spread(trails, 8));

  const aid: Place[] = [];
  for (const poi of world.pois) {
    if (!aidKinds.has(poi.kind)) continue;
    const spot = clearSpot(world, poi, [...taken, ...aid.map((a) => ({ ...a, r: 10 }))], { min: 3, max: 30 });
    if (spot) aid.push(spot);
  }

  const glows = coastGlows(world, safe);
  return { characters, sightings, slimeCreek, school, waveStarts, nest, climb, gathering, keepsake, glows, pools: tidePools(world, glows.find((g) => g.name === 'Muir Beach'), safe), bay: runTheBay(world, layout, safe), dive: theDive(world, layout), mother: tideMother(world, safe), drives, discoveries, acorns, aid, clutch: world.muirWoods?.clutch ? { x: world.muirWoods.clutch.x, z: world.muirWoods.clutch.z } : null };
}
