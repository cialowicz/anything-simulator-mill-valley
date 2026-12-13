// The Dipsea (specs/60-dipsea.md): the trail race over Mt. Tam to Stinson Beach, on summer
// mornings. The oldest and youngest start first and the first over the line wins, so you hunt the
// runners ahead and are hunted from behind. This module traces the course from the map, and runs
// the race: 150 runners who sit in packs, push, call and pass each other by the same rules as you.
// Nothing here draws or knows the game: src/engine/game-dipsea.ts does.
import type { Season } from '../net/town-clock';
import type { Edge, MillValley, Point } from '../world/map';
import { Kind } from '../world/map';
import { isStairs, onStreet } from '../world/stairs';
import type { Medal } from './activities';
import { Heap } from './navigation';
import { saveKeys } from './saves';

export const dipseaRules = {
  storageKey: saveKeys.dipsea.key,
  /** Runners besides you. */
  field: 150,
  /** When it may start, hours. */
  morning: { from: 6, to: 11 },
  /** The field's packs: the share who run alone, how many run together, how far apart they're paced (s over the race), and how many are round you. `rivals` of yours are quicker, paced for this far behind the winner, s. */
  packs: { alone: 0.25, size: [4, 9] as [number, number], apart: 1.6, yours: 7, rivals: 3, quick: [8, 26] as [number, number] },
  /** Your rivals race you: up to this much quicker the farther back they are (all of it at `over` m), and slower when clear, until `sprint` m from the sea. */
  rival: { gives: 0.05, over: 40, sprint: 500 },
  /** The share who take the steep shortcuts. */
  bold: 0.85,
  /** Your group lines up this far behind the start gate, to run out through it, m. */
  lineUp: 15,
  /** Those still to go wait behind you: this many across, the rows this far apart, m. You have the `yours`th place in the front one. */
  pen: { across: [-2.65, -1.6, -0.55, 0.5, 1.55, 2.6], apart: 0.98, yours: 3 },
  /** Minutes of day that go by per minute of racing. */
  dayPace: 4,
  /** Seconds here for each minute of head start in the table. */
  minute: 7.2,
  /** The scratch winner's time over the whole course, s, and how far behind it the last come in, s. */
  winner: 830,
  spread: 170,
  /** How quick you are, as the finish you're paced for behind the winner's, s. */
  par: 48,
  /** What a runner keeps up over a race, as a share of steady: pushes, less what passing costs. */
  average: 1.0,
  push: { you: 1.16, field: 1.13 },
  spent: { pace: 0.84, until: 0.25 },
  /** Legs: s to empty pushing on the flat, s to fill running steady, and how much faster in a pack. */
  legs: { empty: 22, fill: 45, pack: 2.4, climb: 4 },
  /**
   * Walking up what's steeper than `from` (all the way at `full`): this much slower than running
   * it, with legs coming back at `rest` of the flat's rate; and how much more of it pushing makes.
   */
  walk: { from: 0.16, full: 0.22, slower: 0.12, rest: 0.45, push: 1.08 },
  /** How much better or worse some are on the steep climbs, and the other way about on the rest. */
  hills: 0.06,
  /** In a pack: this far behind somebody (m), this much to the side, and going about as fast (m/s). */
  pack: { near: 0.8, far: 5, side: 1.3, speed: 2 },
  /** Going down steeper than `from`, pushing wobbles you over in `time` s at `at`; you stumble for `stumble` s at `slow` speed. */
  footing: { from: 0.22, at: 0.3, time: 3, settle: 1.5, stumble: 1.2, slow: 0.45 },
  /** Sideways pull held round a bend, m/s². */
  corner: 13,
  /** Getting up to speed and slowing, m/s². */
  gain: 5,
  lose: 9,
  /** Off the trail: this far past its edge (m) you're at `pace`; told at `warn` m, out at `out` m for `for` s. */
  off: { edge: 1.5, pace: 0.7, warn: 12, out: 60, for: 8 },
  call: { reach: 14, late: 2.5, yields: 3, after: 0.3, again: 1.2 },
  /** Closing this fast (m/s) on a back this near (m) clips heels. */
  heels: { speed: 2.5, gap: 0.8, side: 0.45, stumble: 0.8 },
  /** Around you, where runners have a place on the ground, m. */
  near: 130,
  retry: 30,
  /** Monsters keep this far from anybody racing, m. */
  wild: 180,
  ribbons: 40,
  /** Runners slow down over this far past the line, m. */
  beyond: 20,
  /** Shoulders, m. */
  radius: 0.28,
  medals: { gold: 3, silver: 10, bronze: 25 },
  /** A cup of water gives back this share of your legs, and this much of somebody else's; you must pass within `reach` m of the trail's edge on the table's side; and it's called from `warn` m off. */
  water: { gives: 0.3, field: 0.15, reach: 2, warn: 60 },
  /** How many home win a black shirt, and for how many races a win costs a minute of head start. */
  honors: { shirts: 35, races: 3 },
};

// ---- The course ----

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How far a grade is one you walk up, 0–1 (specs/60-dipsea.md#fast-feet). */
export const walking = (grade: number) => clamp((grade - dipseaRules.walk.from) / (dipseaRules.walk.full - dipseaRules.walk.from), 0, 1);

/** The steady pace up or down a grade (up positive), as a share of the flat's: walking, where it's steep up. */
export function slopePace(grade: number) {
  if (grade >= 0) return (1 - dipseaRules.walk.slower * walking(grade)) / (1 + 2 * grade);
  const d = -grade;
  if (d <= 0.13) return 1 + 0.92 * d;
  if (d <= 0.25) return 1.12;
  return Math.max(0.7, 1.12 - 1.6 * (d - 0.25));
}

/** What pushing gains over steady on this grade: more where steady is walking. */
export const pushPace = (push: number, grade: number) => push * (1 + (dipseaRules.walk.push - 1) * walking(grade));

/** How fast legs come back on this grade, as a share of the flat's: not at all on a climb you can run, a little on one you walk. */
export const restPace = (grade: number) => Math.max(clamp(1 - Math.max(0, grade) / 0.12, 0, 1), dipseaRules.walk.rest * walking(grade));

/** A trail as points a meter apart, with what's needed to run along it: its way, slope, bends and width. */
export class TrailLine {
  readonly points: Point[];
  readonly length: number;
  private readonly dx: Float32Array;
  private readonly dz: Float32Array;
  private readonly slopes: Float32Array;
  private readonly bends: Float32Array;
  private readonly halves: Float32Array;
  /** Where rails shut it in: how far either side of the middle there's room for, m; 0 elsewhere. */
  private readonly rails: Float32Array;

  constructor(corners: readonly (Point & { half: number })[], height: (x: number, z: number) => number) {
    const pts: Point[] = [],
      half: number[] = [];
    let carry = 0;
    for (let i = 1; i < corners.length; i++) {
      const a = corners[i - 1],
        b = corners[i],
        l = Math.hypot(b.x - a.x, b.z - a.z);
      let d = carry;
      for (; d < l; d += 1) {
        pts.push({ x: a.x + ((b.x - a.x) * d) / l, z: a.z + ((b.z - a.z) * d) / l });
        half.push(b.half);
      }
      carry = d - l;
    }
    // Runners cut the map's corners a little: each point eased toward the middle of its neighbors.
    const eased = pts.map((_, i) => {
      const k = Math.min(3, i, pts.length - 1 - i);
      let x = 0,
        z = 0;
      for (let j = i - k; j <= i + k; j++) {
        x += pts[j].x;
        z += pts[j].z;
      }
      return { x: x / (2 * k + 1), z: z / (2 * k + 1) };
    });
    this.points = eased;
    const n = eased.length;
    this.length = n - 1;
    this.dx = new Float32Array(n);
    this.dz = new Float32Array(n);
    this.slopes = new Float32Array(n);
    this.bends = new Float32Array(n);
    this.halves = Float32Array.from(half);
    this.rails = new Float32Array(n);
    const y = eased.map((p) => height(p.x, p.z));
    const pick = (i: number) => clamp(i, 0, n - 1);
    for (let i = 0; i < n; i++) {
      const a = eased[pick(i - 2)],
        b = eased[pick(i + 2)],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      this.dx[i] = (b.x - a.x) / l;
      this.dz[i] = (b.z - a.z) / l;
      const lo = pick(i - 6),
        hi = pick(i + 6);
      this.slopes[i] = (y[hi] - y[lo]) / Math.max(1, hi - lo);
    }
    for (let i = 0; i < n; i++) {
      const a = pick(i - 5),
        b = pick(i + 5);
      const turn = Math.abs(Math.atan2(this.dx[a] * this.dz[b] - this.dz[a] * this.dx[b], this.dx[a] * this.dx[b] + this.dz[a] * this.dz[b]));
      this.bends[i] = (b - a) / Math.max(turn, 1e-3);
    }
  }

  private i(s: number) {
    return clamp(Math.round(s), 0, this.points.length - 1);
  }
  /** Up (positive) or down, rise over run. */
  grade(s: number) {
    return this.slopes[this.i(s)];
  }
  /** The bend's radius, m. */
  bend(s: number) {
    return this.bends[this.i(s)];
  }
  /** Half the trail's width, m. */
  half(s: number) {
    return this.halves[this.i(s)];
  }
  /** How far to either side runners use, m: the trail and a step beside it, or a street short of its curbs. */
  use(s: number) {
    const rails = this.rails[this.i(s)];
    if (rails) return rails;
    const h = this.half(s);
    return h > 2 ? h - 0.6 : Math.max(h + 0.35, 1.15);
  }
  /** Whether there's only room for one, between rails. */
  narrow(s: number) {
    return this.rails[this.i(s)] > 0;
  }
  /** Shuts it in to `room` m either side of its middle round `s`, and for a few steps before, to get over in. */
  rail(s: number, room = 0.45) {
    for (let i = this.i(s - 5); i <= this.i(s + 1); i++) this.rails[i] = room;
  }
  /** Which way it goes at `s`, a unit vector. */
  way(s: number) {
    const i = this.i(s);
    return { dx: this.dx[i], dz: this.dz[i] };
  }
  /** The point `s` m along and `off` m to the right. */
  at(s: number, off: number): Point {
    const t = clamp(s, 0, this.length);
    const i = Math.min(this.points.length - 2, Math.floor(t)),
      k = t - i;
    const a = this.points[i],
      b = this.points[i + 1];
    const dx = this.dx[i] + (this.dx[i + 1] - this.dx[i]) * k,
      dz = this.dz[i] + (this.dz[i + 1] - this.dz[i]) * k;
    return { x: a.x + (b.x - a.x) * k - dz * off, z: a.z + (b.z - a.z) * k + dx * off };
  }
  /** The nearest place on it to (x, z) from `lo` to `hi` m along: how far along, and how far to the right of it. */
  nearest(x: number, z: number, lo = 0, hi = this.length) {
    let best = Infinity,
      at = 0;
    for (let i = this.i(lo), end = this.i(hi); i <= end; i++) {
      const d = (this.points[i].x - x) ** 2 + (this.points[i].z - z) ** 2;
      if (d < best) {
        best = d;
        at = i;
      }
    }
    const p = this.points[at];
    const along = (x - p.x) * this.dx[at] + (z - p.z) * this.dz[at];
    return { s: clamp(at + clamp(along, -1, 1), 0, this.length), off: -(x - p.x) * this.dz[at] + (z - p.z) * this.dx[at], away: Math.sqrt(best) };
  }
}

/** A steep shortcut: from here to there along the course, by its own line, each meter of which is worth `stretch` of the course's. */
export interface Cut {
  id: 'plunge' | 'swoop';
  name: string;
  from: number;
  to: number;
  line: TrailLine;
  stretch: number;
}

/** A table of water beside the course: where, how far along, and to which side (1 right). */
export interface WaterTable extends Point {
  name: string;
  /** Turns its length along the trail and its front (−z) to it. */
  yaw: number;
  s: number;
  side: 1 | -1;
}

export interface DipseaCourse {
  main: TrailLine;
  length: number;
  /** How far along you line up, the start gate and its line, where it leaves Throckmorton Avenue for Old Mill Park, Muir Woods and Cardiac Hill, the top, are. */
  start: number;
  gate: number;
  park: number;
  woods: number;
  cardiac: number;
  /** The Plunge, then the Swoop. */
  cuts: Cut[];
  /** The three flights of stairs, from here to there along the course. */
  flights: { from: number; to: number }[];
  /** Places called out as you reach them, in order; at a `split`, with the place you're on course for. */
  marks: { s: number; text: string; split?: boolean }[];
  /** Where there's water, in order. */
  tables: WaterTable[];
  /** The ground's height, m. */
  height: (x: number, z: number) => number;
  /** Whether something stands within `radius` m of a place. */
  blocked: (x: number, z: number, radius: number) => boolean;
  /** The car streets within `radius` m of a place. */
  streets: (p: Point, radius: number) => Edge[];
  /** The flat meters each place along is worth to run, from the start: hills and bends counted. */
  worth: Float32Array;
}

/**
 * Where the course goes, in order: the map's trails and streets between are found by the shortest
 * way that keeps to the Dipsea Trail, or to the street named `by`.
 */
const places: (Point & { by?: string })[] = [
  // Lytton Square: from Corte Madera Avenue, where the crowd is, down the south side of the redwoods.
  { x: 39.3, z: -22.5 },
  { x: 10.5, z: 2.8, by: 'Throckmorton Avenue' },
  // Off Throckmorton by the crossing, into Old Mill Park.
  { x: -339.3, z: 157.1, by: 'Throckmorton Avenue' },
  { x: -467, z: 159 },
  // Cardiac Hill, then the foot of Arenal Avenue by the beach.
  { x: -4711, z: 1009 },
  { x: -8073, z: 950 },
];
/** The finish: on the last of Arenal Avenue's straight, so its gate is in sight from the top of it. */
const finish: Point = { x: -8046, z: 965 };
/** Places the course passes, on the map: the start gate by the redwoods, the top, and what's called out on the way. */
const spots = {
  gate: { x: 2.5, z: 9.4 },
  park: places[2],
  cardiac: places[4],
  woods: { x: -1847, z: 1650 },
  marks: [
    { x: -360, z: 164, text: 'Old Mill Park: the stairs are next' },
    { x: -1093, z: 1071, text: 'Windy Gap: down to Muir Woods' },
    { x: -1847, z: 1650, text: 'Muir Woods', split: true },
    { x: -1920, z: 1722, text: 'Dynamite: walk it, or burn' },
    { x: -2600, z: 1788, text: 'The Hogsback' },
    { x: -4424, z: 953, text: 'Cardiac Hill: the last climb' },
    { x: -4711, z: 1009, text: 'Cardiac! Downhill to the sea', split: true },
  ],
};
/** The Plunge's way down between the redwoods, its ends on the trail. */
const plunge: Point[] = [
  { x: -1636, z: 1625 },
  { x: -1642, z: 1625 },
  { x: -1664, z: 1636 },
  { x: -1713, z: 1636 },
  { x: -1747, z: 1635 },
  { x: -1757, z: 1640 },
];
/** The zigzag the Swoop cuts, as its ends on the map, and how near the course must pass them, m. */
const swoopEnds = { top: { x: -5712, z: 1562 }, foot: { x: -5735, z: 1526 }, within: 60 };

/**
 * Traces the Dipsea's course on the map, or null on a map without it. `blocked` says whether
 * something stands within `radius` m of a place: the Swoop finds its way between, and footbridges' rails are found by it.
 */
export function traceDipsea(world: Pick<MillValley, 'edges' | 'terrain'>, blocked: (x: number, z: number, radius: number) => boolean = () => false): DipseaCourse | null {
  const { minX, maxX, minZ, maxZ } = { minX: -8400, maxX: 300, minZ: -900, maxZ: 2500 };
  const by = new Map<number, Edge[]>();
  const spot = new Map<number, Point>();
  for (const e of world.edges) {
    if (e.kind === Kind.Motorway || e.kind === Kind.Runway || e.kind === Kind.Link) continue;
    const a = e.points[0],
      b = e.points[e.points.length - 1];
    if (a.x < minX || a.x > maxX || a.z < minZ || a.z > maxZ) continue;
    for (const [n, p] of [[e.a, a], [e.b, b]] as const) {
      const list = by.get(n);
      if (list) list.push(e);
      else by.set(n, [e]);
      spot.set(n, p);
    }
  }
  if (!world.edges.some((e) => e.name === 'Dipsea Trail') || !by.size) return null;
  const node = (p: Point) => {
    let best = -1,
      d = Infinity;
    for (const [n, q] of spot) {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < d) {
        d = l;
        best = n;
      }
    }
    return d < 100 ? best : -1;
  };
  const corners: (Point & { half: number })[] = [];
  const stairs: [Point, Point][] = [];
  const nodes = places.map(node);
  if (nodes.includes(-1)) return null;
  for (let k = 1; k < nodes.length; k++) {
    const [from, to] = [nodes[k - 1], nodes[k]];
    const cost = new Map([[from, 0]]);
    const via = new Map<number, { e: Edge; from: number }>();
    const open = new Heap();
    open.push(from, 0);
    while (open.size) {
      const { node: n, f } = open.pop();
      if (n === to) break;
      if (f > cost.get(n)!) continue;
      for (const e of by.get(n) ?? []) {
        const m = e.a === n ? e.b : e.a;
        const c = f + e.length * (e.name === (places[k].by ?? 'Dipsea Trail') ? 0.35 : 1);
        if (c < (cost.get(m) ?? Infinity)) {
          cost.set(m, c);
          via.set(m, { e, from: n });
          open.push(m, c);
        }
      }
    }
    const chain: { e: Edge; from: number }[] = [];
    for (let n = to; n !== from; ) {
      const v = via.get(n);
      if (!v) return null;
      chain.unshift(v);
      n = v.from;
    }
    for (const { e, from: n } of chain) {
      const ends: [Point, Point] = [e.points[0], e.points[e.points.length - 1]];
      if (isStairs(e)) stairs.push(e.a === n ? ends : [ends[1], ends[0]]);
      for (const p of e.a === n ? e.points : [...e.points].reverse()) {
        const last = corners[corners.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.05) corners.push({ x: p.x, z: p.z, half: e.width / 2 });
      }
    }
  }
  const height = (x: number, z: number) => world.terrain.heightAt(x, z);
  endAt(corners, finish);
  const main = new TrailLine(corners, height);
  const top = main.nearest(spots.cardiac.x, spots.cardiac.z).s;
  // Between a footbridge's rails there's only room for one.
  for (let i = 0; i < main.points.length; i++) {
    const [l, r] = [main.at(i, -0.8), main.at(i, 0.8)];
    if (blocked(l.x, l.z, 0.35) && blocked(r.x, r.z, 0.35)) main.rail(i);
  }
  const cuts: Cut[] = [];
  const cut = (id: Cut['id'], name: string, from: number, to: number, by: Point[]) => {
    const line = new TrailLine(by.map((p) => ({ x: p.x, z: p.z, half: 0.9 })), height);
    return { id, name, from, to, line, stretch: (to - from) / line.length };
  };
  const [drop, foot] = [plunge[0], plunge[plunge.length - 1]].map((p) => main.nearest(p.x, p.z, 0, top));
  if (drop.away < 3 && foot.away < 3 && foot.s - drop.s > 100) {
    const [a, b] = [Math.round(drop.s), Math.round(foot.s)];
    cuts.push(cut('plunge', 'The Plunge', a, b, [main.points[a], ...plunge.slice(1, -1), main.points[b]]));
  }
  // The straight line between the zigzag's two arms that saves 100 m, is clear, and is steepest short of 42%.
  const near = (p: Point) => main.nearest(p.x, p.z, top);
  if (near(swoopEnds.top).away < swoopEnds.within && near(swoopEnds.foot).away < swoopEnds.within) {
    const lo = Math.min(near(swoopEnds.top).s, near(swoopEnds.foot).s) - 120,
      hi = Math.max(near(swoopEnds.top).s, near(swoopEnds.foot).s) + 160;
    let best = 0,
      swoop: Cut | null = null;
    for (let a = Math.round(lo); a < hi - 120; a += 5)
      for (let b = a + 120; b < hi; b += 5) {
        const p = main.points[a],
          q = main.points[b];
        if (!p || !q) continue;
        const l = Math.hypot(q.x - p.x, q.z - p.z);
        const drop = height(p.x, p.z) - height(q.x, q.z);
        if (l < 25 || l > 70 || drop / l > 0.42 || drop < 5 || b - a - l < 100) continue;
        // Straight down is the point: a steeper line is worth a little more than a shorter one.
        const worth = (b - a - l) * (drop / l);
        if (worth > best) {
          let clear = true;
          for (let d = 0; d <= l && clear; d += 0.5) clear = !blocked(p.x + ((q.x - p.x) * d) / l, p.z + ((q.z - p.z) * d) / l, 1.1);
          if (!clear) continue;
          best = worth;
          swoop = cut('swoop', 'The Swoop', a, b, [p, q]);
        }
      }
    if (swoop) cuts.push(swoop);
  }
  const worth = new Float32Array(main.points.length);
  for (let s = 1; s < worth.length; s++) {
    const pace = Math.min(slopePace(main.grade(s)), Math.sqrt(dipseaRules.corner * main.bend(s)) / 13.5);
    worth[s] = worth[s - 1] + 1 / Math.max(0.2, pace);
  }
  const along = (p: Point) => main.nearest(p.x, p.z).s;
  const gate = Math.round(along(spots.gate));
  const flights = stairs.map(([a, b]) => ({ from: along(a), to: along(b) }));
  const marks = [
    ...flights.map((f, i) => ({ s: f.from, text: ['The stairs: the first flight', 'The second flight', 'The last flight'][i] ?? 'More stairs' })),
    ...spots.marks.map(({ text, split, ...at }) => ({ s: along(at), text, split })),
    ...cuts.map((c) => ({ s: c.from - 35, text: `${c.name}: steep!` })),
  ].sort((a, b) => a.s - b.s);
  const streets = (p: Point, radius: number) => world.edges.filter((e) => e.kind < Kind.Track && onStreet(p, e, radius));
  const woods = along(spots.woods);
  const tables = [
    ...(flights.length ? [{ name: 'Sequoia Valley Road', s: flights[flights.length - 1].to + 40 }] : []),
    { name: 'Muir Woods', s: woods + 30 },
    { name: 'Cardiac', s: top - 34 },
  ].flatMap(({ name, s }) => waterTable(main, name, s, height, blocked, streets) ?? []);
  return { main, length: main.length, start: gate - dipseaRules.lineUp, gate, park: along(spots.park), woods, cardiac: top, cuts, flights, marks, tables, height, blocked, streets, worth };
}

/** How far past the trail's edge a water table's middle stands, m: room for a runner between. */
const tableOff = 0.95;

/** The nearest place to `wanted` m along where a table, its crew and a few people fit beside the course, on the level; the right side first. */
function waterTable(main: TrailLine, name: string, wanted: number, height: DipseaCourse['height'], blocked: DipseaCourse['blocked'], streets: DipseaCourse['streets']): WaterTable | null {
  for (let i = 0; i < 70; i++) {
    const s = wanted + (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    for (const side of [1, -1] as const) {
      const half = main.half(s),
        p = main.at(s, side * (half + tableOff));
      const near = streets(p, 10);
      const heights: number[] = [];
      const clear = [-1.6, -0.8, 0, 0.8, 1.6].every((d) =>
        [half + 0.6, half + tableOff + 0.5, half + tableOff + 1.2].every((off) => {
          const q = main.at(s + d, side * off);
          heights.push(height(q.x, q.z));
          return !blocked(q.x, q.z, 0.4) && main.nearest(q.x, q.z).away > half + 0.42 && !near.some((e) => onStreet(q, e, 0.1));
        }),
      );
      if (clear && Math.max(...heights) - Math.min(...heights) < 0.55) {
        const q = main.at(s, 0);
        return { ...p, yaw: Math.atan2(p.x - q.x, p.z - q.z), name, s, side };
      }
    }
  }
  return null;
}

/** Ends a way where it passes nearest `p`, on its last 200 m. */
function endAt(corners: (Point & { half: number })[], p: Point) {
  let best = Infinity,
    at = corners.length - 1,
    end = corners[at];
  for (let i = corners.length - 1, back = 0; i > 0 && back < 200; i--) {
    const a = corners[i - 1],
      b = corners[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz);
    const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (l * l), 0, 1);
    const q = { x: a.x + dx * t, z: a.z + dz * t, half: b.half };
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < best) {
      best = d;
      at = i;
      end = q;
    }
    back += l;
  }
  corners.splice(at, Infinity, end);
}

/**
 * The streets the race runs along, crosses or comes within `clear` m of, and the one the crowd at
 * the start stands in, held while it's run: no cars on them. A street that ends at the crossing counts, or a bus waits there with its
 * nose across the trail.
 */
export function courseRoads(world: Pick<MillValley, 'edges'>, course: DipseaCourse, clear = 12): Set<Edge> {
  const cell = 16,
    at = new Map<string, Point[]>();
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (let s = 0, end = course.length + dipseaRules.beyond; s <= end; s += 3) {
    const way = course.main.way(s),
      past = Math.max(0, s - course.length),
      q = course.main.at(s, 0);
    const p = { x: q.x + way.dx * past, z: q.z + way.dz * past };
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    const list = at.get(key);
    if (list) list.push(p);
    else at.set(key, [p]);
    minX = Math.min(minX, p.x - cell);
    maxX = Math.max(maxX, p.x + cell);
    minZ = Math.min(minZ, p.z - cell);
    maxZ = Math.max(maxZ, p.z + cell);
  }
  const near = (x: number, z: number) => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    const i = Math.floor(x / cell),
      j = Math.floor(z / cell);
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) for (const p of at.get(`${i + di},${j + dj}`) ?? []) if (Math.hypot(p.x - x, p.z - z) < clear) return true;
    return false;
  };
  const meets = (e: Edge) => {
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i],
        n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4));
      for (let k = 0; k <= n; k++) if (near(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return true;
    }
    return false;
  };
  return new Set(world.edges.filter((e) => (e.kind <= Kind.Service || e.kind === Kind.Link) && e.kind !== Kind.Motorway && meets(e)));
}

// ---- Race day ----

/** The race's 2026 head starts (https://www.dipsea.org/handicap.php): the oldest age each number of minutes goes to, up from 0. */
const table: Record<'m' | 'w', [number, number][]> = {
  m: [[6, 25], [7, 21], [8, 16], [9, 13], [10, 11], [11, 9], [12, 7], [13, 6], [14, 5], [15, 4], [16, 3], [17, 2], [19, 1], [25, 0], [32, 1], [41, 2], [44, 3], [47, 4], [49, 5], [53, 6], [55, 7], [56, 8], [57, 9], [59, 10], [60, 11], [61, 12], [62, 13], [64, 14], [65, 15], [66, 16], [67, 17], [68, 18], [69, 19], [70, 20], [71, 22], [72, 23], [73, 24], [Infinity, 25]],
  w: [[7, 25], [8, 23], [9, 20], [10, 16], [11, 14], [12, 13], [15, 12], [22, 11], [25, 10], [39, 9], [43, 10], [44, 11], [48, 12], [51, 13], [52, 14], [54, 15], [55, 16], [57, 17], [58, 18], [59, 19], [61, 20], [62, 21], [63, 22], [64, 23], [65, 24], [Infinity, 25]],
};

/** Minutes of head start for a man (`m`) or woman (`w`) of `age`. */
export const headStart = (sex: 'm' | 'w', age: number) => table[sex].find(([to]) => age <= to)![1];

/** Whether June can start a race: 'open', or why not (`match`: a deathmatch or capture the flag is on). */
export function raceDay(season: Season, hour: number, match = false): 'open' | 'season' | 'later' | 'match' {
  if (season !== 'summer') return 'season';
  if (match) return 'match';
  return hour >= dipseaRules.morning.from && hour < dipseaRules.morning.to ? 'open' : 'later';
}

export type RunnerId = 'winnie' | 'gus' | 'nora' | 'theo' | 'lena' | 'cole';

export interface Runner {
  id: RunnerId;
  name: string;
  sex: 'm' | 'w';
  age: number;
  /** What June's board says of them. */
  about: string;
  /** What sets them apart, each 1 unless given: how fast legs empty, how a pack helps, wobbling, pushing, hills, bends, and the room they need. */
  empties?: number;
  pack?: number;
  wobbles?: number;
  push?: number;
  hills?: number;
  bends?: number;
  width?: number;
  /** Seconds of par given (or, under 0, taken) so that the six are evenly matched. */
  even?: number;
}

export const dipseaRunners: Runner[] = [
  { id: 'winnie', name: 'Winnie Park', sex: 'w', age: 72, about: 'Forty Dipseas and counting. Starts first, and her legs outlast everyone’s. The whole race is coming after her.', empties: 0.67, even: -4 },
  { id: 'gus', name: 'Gus Moretti', sex: 'm', age: 67, about: 'Won it long ago and won’t let you forget. Knows every root: hard to knock off balance.', wobbles: 0.5 },
  { id: 'nora', name: 'Nora Quinn', sex: 'w', age: 52, about: 'Never runs alone. Sit her in a pack and her legs come back like nobody’s.', pack: 1.5 },
  { id: 'theo', name: 'Theo Banks', sex: 'm', age: 9, about: 'Nine, fearless, and half the width of everybody else. Squeezes through, whips round the bends.', bends: 1.5, width: 0.7 },
  { id: 'lena', name: 'Lena Ortiz', sex: 'w', age: 29, about: 'Grew up running these hills. Quick wherever it’s steep, up or down.', hills: 1.05, even: -15 },
  { id: 'cole', name: 'Cole Ramsey', sex: 'm', age: 23, about: 'Scratch. No head start at all, the fastest push on the mountain, and everybody to catch.', push: 1.04, empties: 1.2, even: 11 },
];
export const runnerById = new Map(dipseaRunners.map((r) => [r.id, r]));

export function dipseaMedal(place: number): Medal | null {
  const { gold, silver, bronze } = dipseaRules.medals;
  return place <= gold ? 'gold' : place <= silver ? 'silver' : place <= bronze ? 'bronze' : null;
}

/** 42 → "42nd". */
export function ordinal(n: number) {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}

// ---- The race ----

export interface Racer {
  bib: number;
  name: string;
  sex: 'm' | 'w';
  age: number;
  /** Head start, in the table's minutes. */
  minutes: number;
  /** Pace on the flat, m/s. */
  ability: number;
  /** How far along the course, speed, how far right of the trail's middle, and where they want to be. */
  s: number;
  v: number;
  off: number;
  lane: number;
  /** The side they drift back to on a trail, m, and on a street, as a share of its width either way. */
  home: number;
  wide: number;
  legs: number;
  spent: boolean;
  pushing: boolean;
  /** Seconds until they next think about pushing, and how long they've sat behind somebody. */
  think: number;
  sitting: number;
  /** How long they'll sit in a pack before going, s. */
  patience: number;
  stumble: number;
  /** Stepping aside for a call: how long still, how soon it begins, and which way. */
  yieldTime: number;
  yieldAfter: number;
  yieldWay: 1 | -1;
  called: number;
  headphones: boolean;
  skittish: boolean;
  /** Takes the steep shortcuts. */
  bold: boolean;
  /** Started with this player, and races them in particular; null with nobody to race. */
  rival: Racer | null;
  /** Better (1) or worse (-1) at walking the steep climbs than running the rest. */
  strong: number;
  /** At the square still, behind the line, until their group goes. */
  waiting: boolean;
  /** Walking up something steep. */
  walking: boolean;
  /** When they crossed the line, s of the race clock. */
  finished: number | null;
  /** Where they stop after it, m past it and to the side. */
  rest: { on: number; off: number };
  /** Whether they're ahead of you, as last counted. */
  ahead: boolean;
  /** On the ground, while near you. */
  x: number;
  z: number;
  yaw: number;
  near: boolean;
  /** A player: the runner they picked, and the shortcut they're on. */
  runner: Runner | null;
  cut: Cut | null;
  /** In the shared town, which player it is. */
  player?: string;
}

export type RaceEvent =
  | { kind: 'passed' | 'passedBy' | 'theirCall' | 'yield' | 'unheard' | 'startled' | 'heels'; racer: Racer }
  | { kind: 'stumble' | 'spent' | 'offCourse' | 'wobble' }
  | { kind: 'mark'; text: string; split: boolean }
  /** In the shared town, another player's home. */
  | { kind: 'friendHome'; racer: Racer; place: number }
  | { kind: 'water'; table: WaterTable }
  | { kind: 'out'; why: string };

const firstNames: Record<'m' | 'w', string[]> = {
  m: ['Walt', 'Hank', 'Ravi', 'Otis', 'Marco', 'Ben', 'Kenji', 'Luis', 'Pete', 'Andre', 'Sven', 'Rory', 'Milo', 'Frank', 'Jamal', 'Owen', 'Dev', 'Carl', 'Ezra', 'Tomas', 'Ned', 'Felix', 'Hugo', 'Ian'],
  w: ['Peg', 'Ruth', 'Anya', 'Mei', 'Clara', 'Joan', 'Sofia', 'Kay', 'Ingrid', 'Bette', 'Amara', 'Tess', 'Lucia', 'Greta', 'Naomi', 'Fern', 'Opal', 'Dana', 'Yuki', 'Iris', 'Roz', 'Elena', 'Hattie', 'Zoe'],
};
const lastNames = ['Abbott', 'Bell', 'Castro', 'Dunn', 'Ekberg', 'Flores', 'Grant', 'Hale', 'Ito', 'Jensen', 'Kerr', 'Lowe', 'Marsh', 'Novak', 'Osei', 'Pratt', 'Reyes', 'Shaw', 'Tran', 'Ueda', 'Vance', 'West', 'Yates', 'Zeller'];

/** A racer's numbers before they've gone anywhere. */
export const fresh = (): Omit<Racer, 'bib' | 'name' | 'sex' | 'age' | 'minutes' | 'ability'> => ({
  s: 0, v: 0, off: 0.4, lane: 0.4, home: 0.4, wide: 0, legs: 1, spent: false, pushing: false, think: 1, sitting: 0, patience: 10, stumble: 0,
  yieldTime: 0, yieldAfter: 0, yieldWay: 1, called: 0, headphones: false, skittish: false, bold: true, rival: null, strong: 0, waiting: false, walking: false, finished: null, rest: { on: 6, off: 0 },
  ahead: false, x: 0, z: 0, yaw: 0, near: false, runner: null, cut: null,
});

export interface RaceResult {
  place: number;
  time: number;
  passed: number;
  passedBy: number;
}

/**
 * The field, racing each other and whoever's playing: alone that's you, and on the shared town's
 * server everybody in the race (src/gameplay/dipsea-together.ts).
 */
export class DipseaField {
  readonly field: Racer[] = [];
  readonly players: Racer[] = [];
  /** The race clock, s since the first group left, and since this race began. */
  clock = 0;
  time = 0;
  going = false;
  protected order: Racer[] = [];
  protected pen: Racer[] = [];
  protected readonly rand: () => number;
  /** The course's worth up to the start, and from there to the sea, flat m. */
  private readonly before: number;
  private readonly whole: number;

  constructor(
    readonly course: DipseaCourse,
    seed = 1,
  ) {
    let n = (seed * 2654435761) >>> 0 || 1;
    this.rand = () => {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      return n / 4294967296;
    };
    this.before = course.worth[course.start];
    this.whole = course.worth[course.worth.length - 1] - this.before;
  }

  /** When, on the race clock, those with this head start go, s. */
  begins(minutes: number) {
    return (25 - minutes) * dipseaRules.minute;
  }
  /** The pace on the flat that finishes `behind` s after the winner, with this head start. */
  protected ability(minutes: number, behind: number) {
    const r = dipseaRules;
    return this.whole / (r.average * (this.begins(0) + r.winner + behind - this.begins(minutes)));
  }
  /** How long somebody of this pace takes to get `s` m along, s. */
  protected takes(s: number, pace: number) {
    return (this.course.worth[Math.round(s)] - this.before) / (pace * dipseaRules.average);
  }

  /** A player as `runner`, who has lost `lost` minutes for winning lately: that costs head start, not pace. */
  protected racerAs(runner: Runner, lost: number): Racer {
    const r = dipseaRules,
      fair = headStart(runner.sex, runner.age);
    return { ...fresh(), bib: 0, name: runner.name, sex: runner.sex, age: runner.age, minutes: fair - lost, ability: this.ability(fair, r.par - (runner.even ?? 0)), s: this.course.start, off: r.pen.across[r.pen.yours], runner, cut: null };
  }

  /** Everybody else, where they'd be at this moment of the race clock: with `you`, one pack of them is round you. */
  protected populate(you: Racer | null, lost = 0) {
    const r = dipseaRules,
      rand = this.rand,
      gone = this.before;
    const bibs = Array.from({ length: r.field }, (_, i) => i + 1);
    for (let i = bibs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [bibs[i], bibs[j]] = [bibs[j], bibs[i]];
    }
    // They come in packs: people about as fast with about the same head start, who've run together
    // since the start. One is round you; some run alone.
    const anyone = () => {
      const sex: 'm' | 'w' = rand() < 0.45 ? 'w' : 'm';
      // Most are 20 to 70, with some children and some older still.
      const p = rand();
      const age = p < 0.12 ? 7 + Math.floor(rand() * 11) : p < 0.84 ? 19 + Math.floor(rand() * 50) : 69 + Math.floor(rand() * 12);
      return { sex, age, minutes: headStart(sex, age) };
    };
    const { alone, size, apart, yours: round, rivals, quick } = r.packs;
    while (this.field.length < r.field) {
      const begun = this.field.length;
      const mine = begun === 0 ? you : null;
      const lead = mine ? { sex: mine.sex, age: mine.age, minutes: mine.minutes + lost } : anyone();
      const many = mine ? round : rand() < alone ? 1 : size[0] + Math.floor(rand() * (size[1] - size[0] + 1));
      // Closest together at the front.
      const behind = mine ? r.par - 1.5 : r.spread * (begun / (r.field - 1)) ** 0.8;
      for (let k = 0; k < many && this.field.length < r.field; k++) {
        let who = k === 0 && !mine ? lead : anyone();
        for (let tries = 0; tries < 200 && Math.abs(who.minutes - lead.minutes) > 1; tries++) who = anyone();
        // Those who start with you have won lately too.
        const pays = mine ? lost : 0;
        const minutes = who.minutes - pays;
        const names = firstNames[who.sex];
        const home = 0.1 + rand() * 0.6;
        const racer: Racer = {
          ...fresh(),
          ...who,
          minutes,
          bib: bibs[this.field.length],
          name: `${names[Math.floor(rand() * names.length)]} ${lastNames[Math.floor(rand() * lastNames.length)]}`,
          ability: this.ability(who.minutes, mine && k < rivals ? quick[0] + rand() * (quick[1] - quick[0]) : Math.max(0, behind + (rand() - 0.5) * apart * (mine ? 2.5 : 1))),
          home,
          wide: rand() * 2 - 1,
          off: home,
          lane: home,
          legs: 0.4 + rand() * 0.6,
          think: rand() * 3,
          patience: 4 + rand() ** 2 * 40,
          headphones: rand() < 0.07,
          skittish: rand() < 0.5,
          rival: k < rivals ? mine : null,
          bold: rand() < r.bold,
          strong: rand() * 2 - 1,
          rest: { on: 5 + rand() * 12, off: (rand() - 0.5) * 6 },
        };
        const done = (this.clock - this.begins(minutes)) * racer.ability * r.average;
        racer.waiting = done <= 0.01;
        racer.s = racer.waiting ? 0 : this.place(gone + done);
        if (racer.s >= this.course.length) racer.s = this.course.length - 5 - rand() * 60;
        racer.v = racer.waiting ? 0 : racer.ability;
        this.field.push(racer);
      }
    }
    // Behind the line, those who go next at the front.
    this.pen = this.field.filter((q) => q.waiting).sort((a, b) => b.minutes - a.minutes || a.bib - b.bib);
    this.pen.forEach((q, i) => {
      const at = this.slot(i);
      q.s = at.s;
      q.off = q.lane = at.off;
    });
  }

  /** Nobody on top of a player, or of each other, as it begins. */
  protected part() {
    this.resort();
    for (let i = 1; i < this.order.length; i++) {
      const a = this.order[i - 1],
        b = this.order[i];
      if (a.waiting || b.waiting) continue;
      if (!b.runner && a.s - b.s < 1.2) b.s = a.s - 1.2;
      else if (b.runner && a.s - b.s < 1.2) a.s = b.s + 1.2;
    }
    this.resort();
  }

  /** Where the `i`th of those waiting stands: on the line beside you, then in rows behind it. */
  protected slot(i: number) {
    const { across, apart, yours } = dipseaRules.pen;
    const k = i < yours ? i : i + 1;
    return { s: Math.max(1, this.course.start - Math.floor(k / across.length) * apart), off: across[k % across.length] };
  }
  /** Those at the start: each group is let go on its time, and the rest move up. */
  protected waiters(dt: number) {
    if (!this.pen.length) return;
    const left = (25 - this.clock / dipseaRules.minute) - 1e-6;
    for (const r of this.pen) if (r.minutes >= left) r.waiting = false;
    this.pen = this.pen.filter((r) => r.waiting);
    this.pen.forEach((r, i) => {
      const at = this.slot(i);
      const step = clamp(at.s - r.s, 0, 1.6 * dt);
      r.s += step;
      r.v = step / dt;
      r.off += clamp(at.off - r.off, -dt, dt);
    });
  }

  /** How far along the course `worth` flat meters go. */
  private place(worth: number) {
    const w = this.course.worth;
    let lo = 0,
      hi = w.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (w[mid] < worth) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Where running `flat` meters' worth from the start gets to, m along. */
  protected placeAfter(flat: number) {
    return Math.min(this.course.length - 5 - this.rand() * 60, this.place(this.before + flat));
  }

  /** Puts the running order right, farthest along first. */
  resort() {
    this.order = [...this.field, ...this.players].sort((a, b) => b.s - a.s);
  }
  /** The same, nearly sorted already: a runner or two change places. */
  protected settle() {
    const o = this.order;
    for (let i = 1; i < o.length; i++)
      for (let j = i; j > 0 && o[j].s > o[j - 1].s; j--) [o[j], o[j - 1]] = [o[j - 1], o[j]];
  }

  /** The shortcut somebody's on now, or null. */
  cutOf(r: Racer): Cut | null {
    if (r.runner) return r.cut && r.s > r.cut.from && r.s < r.cut.to ? r.cut : null;
    if (r.bold) for (const c of this.course.cuts) if (r.s > c.from && r.s < c.to) return c;
    return null;
  }
  /** The trail somebody's on: the course, or a shortcut. */
  lineOf(r: Racer) {
    return this.cutOf(r)?.line ?? this.course.main;
  }
  /** How far along that trail they are. */
  along(r: Racer) {
    const c = this.cutOf(r);
    return c ? (r.s - c.from) / c.stretch : r.s;
  }
  sameLine(a: Racer, b: Racer) {
    return this.cutOf(a) === this.cutOf(b);
  }
  /** Meters from `a` forward to `b`, both on the same trail. */
  gap(a: Racer, b: Racer) {
    return (b.s - a.s) / (this.cutOf(a)?.stretch ?? 1);
  }

  /** `r`'s place: one more than those ahead and home already. */
  placeOf(r: Racer) {
    let n = 1;
    for (const o of this.order) if (o !== r && (o.finished !== null || o.s > r.s)) n++;
    return n;
  }

  /**
   * The place `r` would take at the sea if everyone ran on from here at their own steady pace
   * (specs/60-dipsea.md#on-course-for).
   */
  dueOf(r: Racer) {
    const { worth, length } = this.course;
    const end = worth[worth.length - 1];
    const left = (r: Racer) => {
      if (r.finished !== null) return r.finished - this.clock;
      const i = clamp(r.s, 0, length),
        a = Math.floor(i);
      const done = worth[a] + ((worth[a + 1] ?? end) - worth[a]) * (i - a);
      return r.waiting ? (25 - r.minutes) * dipseaRules.minute - this.clock + (end - worth[this.course.start]) / r.ability : (end - done) / r.ability;
    };
    const theirs = left(r);
    let n = 1;
    for (const o of this.order) if (o !== r && left(o) < theirs) n++;
    return n;
  }

  /** Whether somebody `off` m to the right is near enough to take a cup. */
  protected reaches(t: WaterTable, off: number) {
    const half = this.course.main.half(t.s),
      out = off * t.side;
    return out > Math.max(0.05, half - dipseaRules.water.reach) && out < half + 1.5;
  }

  /** Puts a player at `at` on the course, from where they were: how far along, which side, and which shortcut. How far off it they are, m. */
  protected follow(you: Racer, at: Point) {
    const { main, cuts } = this.course;
    const on = main.nearest(at.x, at.z, you.s - 25, you.s + 25);
    let s = on.s,
      off = on.off,
      away = on.away;
    you.cut = null;
    for (const c of cuts) {
      if (you.s <= c.from - 4 || you.s >= c.to) continue;
      const w = c.line.nearest(at.x, at.z);
      // At its top both are underfoot: you're on it once it's the nearer.
      if (w.away < on.away - 0.3 && w.s > 1 && w.s < c.line.length - 0.5) {
        s = Math.max(you.s - 2, c.from + w.s * c.stretch);
        off = w.off;
        away = w.away;
        you.cut = c;
      } else if (w.s >= c.line.length - 2 && w.away < 4) {
        const foot = main.nearest(at.x, at.z, c.to - 10, c.to + 20);
        if (foot.away < 4) ({ s, off, away } = foot);
      }
    }
    you.s = s;
    you.off = off;
    return away;
  }

  /** `r` steps aside, after a moment. */
  protected tell(r: Racer, way: 1 | -1) {
    r.yieldTime = dipseaRules.call.yields;
    r.yieldAfter = dipseaRules.call.after;
    r.yieldWay = way;
  }

  /** `by` calls to a player in their way. */
  protected hears(_player: Racer, _by: Racer) {}

  /** A runner about as fast as the player who just passed them may go with them. */
  protected tempt(r: Racer, player: Racer) {
    if (r.legs > 0.35 && Math.abs(r.v - player.v) < 2 && this.rand() < 0.4) {
      r.pushing = true;
      r.think = 4;
    }
  }

  /** Everybody but the players runs on `dt` s. */
  protected runOn(dt: number) {
    for (let i = 0; i < this.order.length; i++) if (!this.order[i].runner) this.move(this.order[i], i, dt);
  }

  /** One runner's step: their legs, who's ahead of them, and which side to go. `i` is their place in the order. */
  protected move(r: Racer, i: number, dt: number) {
    const R = dipseaRules;
    if (r.finished !== null) {
      // Over the line: slowing to a stop beyond it.
      const end = this.course.length + r.rest.on;
      r.v = Math.max(0, Math.min(r.v, (end - r.s) * 1.5));
      r.s += r.v * dt;
      r.off += clamp(r.rest.off - r.off, -1.5 * dt, 1.5 * dt);
      return;
    }
    if (r.waiting) return;
    const line = this.lineOf(r),
      s = this.along(r),
      scale = this.cutOf(r)?.stretch ?? 1,
      use = line.use(s),
      grade = line.grade(s);
    r.stumble = Math.max(0, r.stumble - dt);
    r.called = Math.max(0, r.called - dt);
    if (r.yieldAfter > 0) r.yieldAfter -= dt;
    else if (r.yieldTime > 0) r.yieldTime -= dt;
    // Their legs, and whether to push.
    const toGo = this.course.length - r.s;
    r.think -= dt;
    if (r.think <= 0) {
      r.think = 1 + this.rand();
      const kick = toGo < 700 && r.legs > 0.15;
      if (!r.pushing) r.pushing = kick || (r.legs > 0.55 && this.rand() < 0.07);
      else if (!kick && this.rand() < 0.06) r.pushing = false;
    }
    if (r.legs <= 0.05) r.pushing = false;
    // Who's ahead, and alongside.
    let blocker: Racer | null = null,
      gap = Infinity,
      tucked = false;
    let leftShut = false,
      rightShut = false;
    const wide = (o: Racer) => (o.runner?.width ?? 1) * 0.62;
    for (let j = i - 1; j >= 0 && (this.order[j].s - r.s) / scale < 9; j--) {
      const o = this.order[j];
      if (o.finished !== null || !this.sameLine(o, r)) continue;
      const g = (o.s - r.s) / scale,
        side = o.off - r.off;
      if (g > R.pack.near && g < R.pack.far && Math.abs(side) < R.pack.side) tucked = true;
      if (Math.abs(side) < wide(o) && g < gap) {
        gap = g;
        blocker = o;
      }
    }
    const level = (o: Racer) => {
      if (o.finished !== null || !this.sameLine(o, r)) return;
      const side = o.off - r.off;
      if (side < 0) leftShut ||= side > -1.5;
      else rightShut ||= side < 1.5;
      // Shoulder to shoulder: they ease apart.
      if (Math.abs(side) < 0.6) r.off -= (side < 0 ? -1 : side > 0 ? 1 : r.bib > o.bib ? 1 : -1) * 0.9 * dt;
    };
    for (let j = i - 1; j >= 0 && (this.order[j].s - r.s) / scale < 1; j--) level(this.order[j]);
    for (let j = i + 1; j < this.order.length && (r.s - this.order[j].s) / scale < 1.3; j++) level(this.order[j]);

    const steep = grade < -R.footing.from;
    const push = r.pushing && !r.spent && !steep;
    if (push) r.legs -= (dt / R.legs.empty) * (1 + R.legs.climb * Math.max(0, grade));
    else r.legs += (dt / R.legs.fill) * (tucked ? R.legs.pack : 1) * restPace(grade);
    r.legs = clamp(r.legs, 0, 1);
    r.walking = !push && walking(grade) > 0.5;
    // Some are better up what's steep, and the others on the climbs you can run.
    const hills = grade > 0.05 ? 1 + R.hills * r.strong * (2 * walking(grade) - 1) : 1;
    // A player's rivals keep them in their sights.
    const { gives, over, sprint } = R.rival;
    const race = r.rival && r.rival.finished === null && toGo > sprint ? 1 + gives * clamp((r.rival.s - r.s) / over, -1, 1) : 1;
    let want = Math.min(r.ability * race * slopePace(grade) * hills * (push ? pushPace(R.push.field, grade) : 1), Math.sqrt(R.corner * Math.min(line.bend(s), line.bend(s + 4))));
    if (r.stumble > 0) want *= R.footing.slow;

    const yielding = r.yieldTime > 0 && r.yieldAfter <= 0;
    // On a street they spread over its width.
    let lane = yielding ? r.yieldWay * use : line.half(s) > 2 ? r.wide * (use - 0.3) : r.home;
    if (blocker) {
      const closing = want - blocker.v;
      // Sitting in: about the same pace, they tuck in behind for a while before going by.
      const sit = closing < 1.1 && !r.pushing && toGo > 700;
      if (gap < 5) r.sitting += dt;
      if (sit && r.sitting < r.patience) lane = blocker.off;
      else if (closing > -0.3 && !yielding) {
        if (sit) {
          // Had enough of this: off they go, legs willing.
          r.pushing = r.legs > 0.2;
        }
        const left = blocker.off - 0.85,
          right = blocker.off + 0.85;
        const edge = line.narrow(s) ? -1 : use + (gap < 2.5 && r.sitting > 2 ? 0.5 : 0);
        if (left >= -edge && !leftShut) lane = left;
        else if (right <= edge && !rightShut) lane = right;
        else lane = r.off;
        // No room on the left: they call, and whoever it is steps right.
        if (gap < 7 && r.called <= 0 && left < -use + 0.15 && !line.narrow(s)) {
          r.called = 5;
          if (blocker.runner) this.hears(blocker, r);
          else if (!blocker.headphones) this.tell(blocker, 1);
        }
      }
      // Never through them.
      if (Math.abs(blocker.off - r.off) < wide(blocker)) want = Math.min(want, Math.max(0, blocker.v + (gap - 1.5) * 1.6));
    } else {
      r.sitting = Math.max(0, r.sitting - dt * 2);
      // Back over to the right once clear of whoever they passed.
      if (!yielding && ((lane < r.off && leftShut) || (lane > r.off && rightShut))) lane = r.off;
    }
    const reach = line.narrow(s) ? use : use + 0.5;
    r.lane = clamp(lane, -reach, reach);
    r.off += clamp(r.lane - r.off, -1.9 * dt, 1.9 * dt);
    r.v += clamp(want - r.v, -R.lose * dt, R.gain * dt);
    const before = r.s;
    r.s += r.v * dt * scale;
    for (const t of this.course.tables) if (t.s > before && t.s <= r.s && this.reaches(t, r.off)) r.legs = Math.min(1, r.legs + R.water.field);
    if (r.s >= this.course.length) r.finished = this.clock;
  }

  /** Puts somebody on the ground where they are along the course. */
  protected stand(r: Racer) {
    const line = this.lineOf(r),
      s = this.along(r);
    let p = line.at(Math.min(s, line.length), r.off);
    const way = line.way(s);
    // Past the end of the line they run on the way it went.
    if (s > line.length) p = { x: p.x + way.dx * (s - line.length), z: p.z + way.dz * (s - line.length) };
    r.x = p.x;
    r.z = p.z;
    r.yaw = Math.atan2(-way.dx, -way.dz);
  }
}

/** The race as you run it: your legs, footing and pace, who's round you, and what happens to you. */
export abstract class DipseaRun extends DipseaField {
  /** How far along you began, and where you finish. */
  from: number;
  readonly to: number;
  /** Where you began. */
  start: Point & { yaw: number } = { x: 0, z: 0, yaw: 0 };
  runner!: Runner;
  you!: Racer;
  /** Where you are on the ground. */
  at: Point = { x: 0, z: 0 };
  passed = 0;
  passedBy = 0;
  wobble = 0;
  /** Sitting in a pack now: your legs are coming back fast. */
  drafting = false;
  result: RaceResult | null = null;
  /** You're out of it: why. */
  out: string | null = null;
  readonly events: RaceEvent[] = [];
  protected lastCall = -10;
  protected marked = 0;
  private heading: number | null = null;
  private turning = 0;
  private lost = 0;
  private warned = -100;
  private heelsAt = -10;
  private wasWobbling = false;

  constructor(course: DipseaCourse, seed = 1) {
    super(course, seed);
    this.from = course.start;
    this.to = course.length;
  }

  /** Whether anybody's running yet, and how long since the first of you went, s. */
  get moving() {
    return this.going;
  }
  get sinceStart() {
    return this.time;
  }

  /** Off you all go. */
  go() {
    this.going = true;
  }
  /** Moves the race on `dt` s, with you now at `at`. */
  abstract step(dt: number, at: Point): void;

  /** Everybody you're racing. */
  get others(): readonly Racer[] {
    return this.field;
  }
  /** How many are in it, you too. */
  get total() {
    return this.field.length + 1;
  }
  /** Seconds until you go; 0 once you have. */
  get wait() {
    return 0;
  }

  /** Those still behind the line. */
  get waitingRunners(): readonly Racer[] {
    return this.pen;
  }
  /** How far back those waiting stand, m along: the crowd is behind them. */
  get penBack() {
    return this.pen.length ? this.slot(this.pen.length - 1).s : this.course.start;
  }

  /** Your place: one more than those ahead of you and home already. */
  get standing() {
    return this.placeOf(this.you);
  }
  /** The place you're on course for; home, the one you took, whoever was a step from the line. */
  get onCourseFor() {
    return this.result ? this.result.place : this.dueOf(this.you);
  }

  protected override hears(_player: Racer, by: Racer) {
    this.events.push({ kind: 'theirCall', racer: by });
  }
  /** Whoever's heels you clipped stumbles too. */
  protected clip(r: Racer) {
    r.stumble = dipseaRules.heels.stumble;
  }

  /** The water table coming up, within `warn` m; null with none. */
  nextTable(): WaterTable | null {
    const s = this.you.s;
    return this.course.tables.find((t) => t.s > s && t.s - s < dipseaRules.water.warn) ?? null;
  }

  /** The next runners ahead: how many run together there, and how far off, m. Null with nobody within 300 m. */
  nextPack() {
    const ahead = this.others.filter((r) => r.finished === null && r.s > this.you.s + 0.5).sort((a, b) => a.s - b.s);
    if (!ahead.length || ahead[0].s - this.you.s > 300) return null;
    let size = 1;
    while (size < ahead.length && ahead[size].s - ahead[size - 1].s < 7) size++;
    return { size, gap: ahead[0].s - this.you.s, racer: ahead[0] };
  }

  /** The nearest runner behind, within 300 m: who to hold off with nobody ahead to chase. */
  chaser() {
    let best: Racer | null = null;
    for (const r of this.others) if (r.finished === null && r.s <= this.you.s && this.you.s - r.s < 300 && (!best || r.s > best.s)) best = r;
    return best && { racer: best, gap: this.you.s - best.s };
  }

  // ---- You ----

  /** Your pace as a share of steady, pushing this hard (1 steady), on this grade. */
  effort(push: number, grade: number) {
    const hills = Math.abs(grade) > 0.06 ? (this.runner.hills ?? 1) : 1;
    return slopePace(grade) * hills * (this.you.spent ? dipseaRules.spent.pace : push === 1 ? 1 : pushPace(push, grade));
  }

  /** Your legs after `dt` s pushing or not on this grade, in a pack or not. */
  tire(dt: number, push: boolean, grade: number, pack: boolean) {
    const r = dipseaRules.legs,
      you = this.you;
    if (push && !you.spent) you.legs -= (dt / r.empty) * (this.runner.empties ?? 1) * (1 + r.climb * Math.max(0, grade));
    else {
      you.legs += (dt / r.fill) * restPace(grade) * (pack ? r.pack * (this.runner.pack ?? 1) : 1);
    }
    you.legs = clamp(you.legs, 0, 1);
    if (you.legs === 0 && !you.spent) {
      you.spent = true;
      this.events.push({ kind: 'spent' });
    } else if (you.spent && you.legs >= dipseaRules.spent.until) you.spent = false;
  }

  /** Your footing: pushing down somewhere steep builds a wobble, then a stumble. */
  balance(dt: number, push: boolean, grade: number) {
    const f = dipseaRules.footing;
    if (push && grade < -f.from) this.wobble += (dt / f.time) * (-grade / f.at) * (this.runner.wobbles ?? 1);
    else this.wobble = Math.max(0, this.wobble - dt / f.settle);
    const shaky = this.wobble > 0.45;
    if (shaky && !this.wasWobbling) this.events.push({ kind: 'wobble' });
    this.wasWobbling = shaky;
    if (this.wobble >= 1) {
      this.wobble = 0.2;
      this.you.stumble = f.stumble;
      this.events.push({ kind: 'stumble' });
    }
  }

  /**
   * How fast you go now, m/s: whether you're running at all, pushing, and the way you're headed
   * (rad, any fixed zero). `straight` leaves the bends out of it.
   */
  pace(dt: number, moving: boolean, push: boolean, heading: number, straight = false) {
    const r = dipseaRules,
      you = this.you;
    if (!this.going) return (you.v = 0);
    // Over the line, you slow to a walk.
    if (you.finished !== null) return (you.v = Math.max(4, you.v - r.lose * dt));
    const line = this.lineOf(you),
      s = this.along(you),
      grade = line.grade(s);
    push = push && moving && !you.spent && you.stumble <= 0;
    you.walking = moving && !push && walking(grade) > 0.5;
    this.tire(dt, push, grade, this.drafting && moving);
    this.balance(dt, push, grade);
    let want = moving ? you.ability * this.effort(push ? r.push.you * (this.runner.push ?? 1) : 1, grade) : 0;
    if (moving && !straight) {
      if (this.heading !== null) {
        const turned = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
        this.turning += (turned / dt - this.turning) * Math.min(1, dt / 0.25);
      }
      this.heading = heading;
      want = Math.min(want, Math.max(want * 0.45, (r.corner * 1.25 * (this.runner.bends ?? 1)) / Math.max(0.1, Math.abs(this.turning))));
    } else if (!moving) this.heading = null;
    if (Math.abs(you.off) > line.half(s) + r.off.edge) want *= r.off.pace;
    if (you.stumble > 0) want *= r.footing.slow;
    you.v += clamp(want - you.v, -(moving ? r.lose : 20) * dt, r.gain * dt);
    return you.v;
  }

  /** "On your left!" to whoever is ahead in your way: false with nobody there, or just after the last call. */
  call() {
    if (!this.going || this.time - this.lastCall < dipseaRules.call.again) return false;
    const r = this.inTheWay();
    if (!r) return false;
    this.lastCall = this.time;
    if (r.headphones) {
      this.events.push({ kind: 'unheard', racer: r });
      return true;
    }
    const late = this.gap(this.you, r) < dipseaRules.call.late;
    // Startled, some jump the wrong way: right into your path.
    const wrong = late && r.skittish;
    this.tell(r, wrong ? -1 : 1);
    this.events.push({ kind: wrong ? 'startled' : 'yield', racer: r });
    return true;
  }

  /** The runner E would call to: the nearest ahead on your line, within reach. */
  inTheWay(): Racer | null {
    let best: Racer | null = null,
      near = dipseaRules.call.reach;
    for (const r of this.others) {
      if (r.finished !== null || r.yieldTime > 0 || !this.sameLine(r, this.you)) continue;
      const g = this.gap(this.you, r);
      if (g > 0.4 && g < near && Math.abs(r.off - this.you.off) < 1) {
        near = g;
        best = r;
      }
    }
    return best;
  }

  /** Where you are along the course, whether you're on it, and whether you're home. */
  protected track(dt: number) {
    const you = this.you,
      r = dipseaRules;
    const before = you.s;
    const away = this.follow(you, this.at);
    const { s, off } = you;
    // Home already: you're only in the way of those still running.
    if (you.finished !== null) {
      you.v = Math.max(0, s - before) / dt;
      return;
    }
    const mark = this.course.marks[this.marked];
    if (mark && you.s >= mark.s) {
      this.marked++;
      if (mark.s < this.to - 30) this.events.push({ kind: 'mark', text: mark.text, split: mark.split ?? false });
    }
    for (const t of this.course.tables) {
      if (t.s <= before || t.s > s || !this.reaches(t, off)) continue;
      you.legs = Math.min(1, you.legs + r.water.gives);
      if (you.legs >= r.spent.until) you.spent = false;
      this.events.push({ kind: 'water', table: t });
    }
    if (away > r.off.warn && this.time - this.warned > 6) {
      this.warned = this.time;
      this.events.push({ kind: 'offCourse' });
    }
    this.lost = away > r.off.out ? this.lost + dt : 0;
    if (this.lost > r.off.for) this.drop('You left the course');
    if (you.s >= this.to - 1.5) {
      this.home();
    }
  }

  /** Over the line. */
  protected home() {
    // Your place first: everyone level with you now is behind.
    const place = this.standing;
    this.you.finished = this.clock;
    this.result = { place, time: this.time, passed: this.passed, passedBy: this.passedBy };
  }

  /** You're out of the race. */
  drop(why: string) {
    if (this.out || this.result) return;
    this.out = why;
    this.events.push({ kind: 'out', why });
  }

  /** Puts those near you on the ground. */
  protected locate() {
    for (const r of this.field) {
      r.near = Math.abs(r.s - this.you.s) < dipseaRules.near * 2;
      if (!r.near) continue;
      this.stand(r);
      r.near = Math.hypot(r.x - this.at.x, r.z - this.at.z) < dipseaRules.near;
    }
  }

  /** Who passed whom, whether you're in a pack, and heels clipped. */
  protected compare() {
    const R = dipseaRules,
      you = this.you;
    this.drafting = false;
    for (const r of this.others) {
      if (r.ahead ? r.s < you.s - 1 : r.s > you.s + 1) {
        r.ahead = !r.ahead;
        if (r.ahead) {
          this.passedBy++;
          this.events.push({ kind: 'passedBy', racer: r });
        } else {
          this.passed++;
          this.events.push({ kind: 'passed', racer: r });
          this.tempt(r, you);
        }
      }
      if (r.finished !== null || !this.sameLine(r, you)) continue;
      const g = this.gap(you, r),
        side = Math.abs(r.off - you.off);
      if (g > R.pack.near && g < R.pack.far && side < R.pack.side && Math.abs(r.v - you.v) < R.pack.speed) this.drafting = true;
      if (!r.runner && g > 0 && g < R.heels.gap && side < R.heels.side * (this.runner.width ?? 1) && you.v - r.v > R.heels.speed && this.time - this.heelsAt > 2) {
        this.heelsAt = this.time;
        you.stumble = R.heels.stumble;
        this.clip(r);
        this.events.push({ kind: 'heels', racer: r });
      }
    }
  }

  /** The runners round (x, z) as circles to keep you out of. */
  bodies(x: number, z: number) {
    const out: { x: number; z: number; radius: number }[] = [];
    const radius = dipseaRules.radius * (this.runner.width ?? 1);
    for (const r of this.field) if (r.near && Math.abs(r.x - x) < 3 && Math.abs(r.z - z) < 3) out.push({ x: r.x, z: r.z, radius });
    return out;
  }

  /** The point `ahead` m on along the course from you, by the trail you're on. */
  beacon(ahead: number): Point {
    return this.course.main.at(Math.min(this.to, this.you.s + ahead), 0);
  }
}

/** The race alone: you among the field, all of it run here. */
export class DipseaRace extends DipseaRun {
  constructor(
    course: DipseaCourse,
    id: RunnerId,
    seed = 1,
    /** Joining it on the way, as your runner gets to here, m along. */
    from = course.start,
    /** Minutes of head start lost for winning lately (`minutesLost`). */
    lost = 0,
  ) {
    super(course, seed);
    this.from = from;
    this.runner = runnerById.get(id)!;
    this.you = this.racerAs(this.runner, lost);
    this.you.s = from;
    this.players.push(this.you);
    // As your runner starts, or gets to here, where everybody else would be by then.
    this.clock = this.begins(this.you.minutes) + this.takes(from, this.you.ability);
    this.marked = course.marks.findIndex((m) => m.s > from);
    this.populate(this.you, lost);
    this.part();
    for (const f of this.field) f.ahead = f.s > this.you.s;
    const p = course.main.at(from, this.you.off),
      way = course.main.way(from);
    this.at = p;
    this.start = { ...p, yaw: Math.atan2(-way.dx, -way.dz) };
    this.locate();
  }

  step(dt: number, at: Point) {
    this.at = { x: at.x, z: at.z };
    if (!this.going) return;
    this.clock += dt;
    this.time += dt;
    this.waiters(dt);
    if (!this.out) this.track(dt);
    this.runOn(dt);
    this.you.stumble = Math.max(0, this.you.stumble - dt);
    this.settle();
    this.locate();
    if (this.you.finished === null && !this.out) this.compare();
  }
}

// ---- Saving ----

export interface DipseaBest {
  place: number;
  time: number;
  /** How many times they've won, and their places in their last few races, the latest first. */
  wins: number;
  last: number[];
}
export type DipseaBests = Partial<Record<RunnerId, DipseaBest>>;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The most who could be in a race: the field, and a whole town of players (specs/60-dipsea.md#together). */
const mostInIt = dipseaRules.field + 12;

export function loadDipseaBests(storage: StorageLike | undefined): DipseaBests {
  const out: DipseaBests = {};
  let raw: unknown;
  try {
    raw = JSON.parse(storage?.getItem(dipseaRules.storageKey) ?? 'null');
  } catch {
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  for (const { id } of dipseaRunners) {
    const b = (raw as Record<string, { place?: unknown; time?: unknown; wins?: unknown; last?: unknown } | undefined>)[id];
    if (!b || typeof b.place !== 'number' || typeof b.time !== 'number') continue;
    if (!Number.isInteger(b.place) || b.place < 1 || b.place > mostInIt || !(b.time > 0) || !Number.isFinite(b.time)) continue;
    const { wins, last } = b;
    // Saves from before wins were counted: a best of 1st is one.
    const won = typeof wins === 'number' && Number.isInteger(wins) && wins >= 0 ? wins : wins === undefined && b.place === 1 ? 1 : 0;
    const places = Array.isArray(last) ? last.filter((p): p is number => Number.isInteger(p) && p >= 1 && p <= mostInIt).slice(0, dipseaRules.honors.races) : [b.place];
    out[id] = { place: b.place, time: b.time, wins: won, last: places };
  }
  return out;
}

/** Minutes of head start a runner's wins cost in the next race: one for each in their last three. */
export const minutesLost = (b: DipseaBest | undefined) => b?.last.filter((p) => p === 1).length ?? 0;

/** The number on a runner's black shirt: the best place they've taken of the first 35, or null. */
export const blackShirt = (b: DipseaBest | undefined) => (b && b.place <= dipseaRules.honors.shirts ? b.place : null);

/** Counts a race: the win, the last three places, and the result itself if it's the runner's best, a better place or the same one faster. Says whether it was. */
export function recordDipsea(bests: DipseaBests, runner: RunnerId, r: { place: number; time: number }) {
  const old = bests[runner];
  const better = !old || r.place < old.place || (r.place === old.place && r.time < old.time);
  const { place, time } = better ? r : old;
  bests[runner] = { place, time, wins: (old?.wins ?? 0) + (r.place === 1 ? 1 : 0), last: [r.place, ...(old?.last ?? [])].slice(0, dipseaRules.honors.races) };
  return better;
}

export function saveDipseaBests(storage: StorageLike | undefined, bests: DipseaBests) {
  try {
    storage?.setItem(dipseaRules.storageKey, JSON.stringify(bests));
  } catch {
    // Storage full or blocked: the race still counted for this visit.
  }
}

/** The best place with any runner, and who ran it. */
export function bestPlace(bests: DipseaBests): (DipseaBest & { runner: RunnerId }) | null {
  let best: (DipseaBest & { runner: RunnerId }) | null = null;
  for (const [runner, b] of Object.entries(bests) as [RunnerId, DipseaBest][]) if (!best || b.place < best.place || (b.place === best.place && b.time < best.time)) best = { ...b, runner };
  return best;
}
