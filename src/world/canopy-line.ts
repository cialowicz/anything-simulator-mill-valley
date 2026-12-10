// The Canopy Line (specs/55-muir-woods.md#the-canopy-line): twelve zip lines from a launch deck up
// a redwood on the ridge over the grove down to a landing deck by the entrance, between decks
// ringing the trunks of the tallest redwoods on the way. Laid out from the map's trees when the
// map loads: the anchors, each deck's height (tuned so a hands-off ride comes in at 5–11 m/s),
// the cables, the ladders, and the trees cleared off the lines. Riding is in
// src/gameplay/zipline.ts; drawing in canopy-line-mesh.ts.
import type { MillValley, ScannedTrees } from './map';
import type { GroundHit, Obstacle } from '../physics/world';
import { crownBottomAt, crownRadiusOf, placeTrunk, scannedTree, trunkReachAt, type Tree } from './trees';
import { handsOff, lineCable, linePar, ziplineRules, type Cable, type Point3 } from '../gameplay/zipline';
import { V3 } from '../physics/math';
import type { MeshData } from './lowpoly';
import { treeParts } from './models/nature';

export const canopyRules = {
  /** The stations, launch first and landing last: the course looks for an anchor near each between. */
  stations: <Station[]>[
    // Picked by a search over the map's tall redwoods (specs/55-muir-woods.md#the-course): up a
    // redwood on the ridge over the grove's east side, back and forth across the slope and over
    // the creek, to the ground by the entrance.
    { x: -2091, z: 1112, tree: true },
    { x: -1995, z: 1146 },
    { x: -2137, z: 1128 },
    { x: -2153, z: 1044 },
    { x: -2207, z: 1158 },
    { x: -2275, z: 1276 },
    { x: -2159, z: 1340 },
    { x: -2075, z: 1352 },
    { x: -2161, z: 1398 },
    { x: -2279, z: 1328 },
    { x: -2423, z: 1362 },
    { x: -2331, z: 1444 },
    { x: -2240, z: 1500 },
  ],
  /** An anchor: the tallest redwood of at least `least` m (the launch's, `launch` m) within `within` m, with no path within `path` m. */
  anchor: { least: 40, launch: 50, within: 30, path: 6 },
  /**
   * A ring deck: reaching out from the bark, m; between `low` m up and `high` of the tree (the
   * launch's no more than `launchUp` m up, for the climb, nor `launchHigh` of the tree, where the
   * lines from the decks below it don't raise its crown's trim), and with at least `tiers` of
   * its crown's tiers clear over the headroom, and
   * `headroom` m under its lowest foliage (for the post, you and the camera); in `step` m steps.
   */
  deck: { reach: 2.5, low: 12, high: 0.65, launchUp: 35, launchHigh: 0.45, headroom: 5, tiers: 3, step: 1, post: 1, rail: 1.1, thick: 0.25 },
  /**
   * A ground deck (the launch and the landing): its side, m; its floor this far over its highest
   * ground, standing on stilts where the ground falls away (at most `fall` m); its back edge, the
   * way on, no more than `step` m below the floor; and how far to look for a spot, m.
   */
  ground: { side: 7, over: 0.25, fall: 10, step: 0.7, search: 30 },
  /** Keeping clear: feet over the ground, and off every trunk, m; the most trees a line may clear. */
  clear: { ground: 1, trunk: 1.5, above: 2, most: 12 },
  /** A hands-off ride comes in between these, m/s, and the course aims for the middle. */
  arrival: [5, 11] as const,
  /** Rope ladders: down and up, m/s; E reaches one within `reach` m. */
  ladder: { down: 3, up: 1.5, reach: 1.2 },
  /** Gaps in a rail, m either side: for a line, and for a ladder or a way in. */
  gap: { line: 0.8, way: 0.7 },
};

const r = canopyRules;

export interface Deck {
  x: number;
  z: number;
  /** The floor, as a world height, and the ground under the deck's middle. */
  y: number;
  ground: number;
  /** The anchor (an index into the map's trees as they were when laid out, not as they end up), or null for a ground deck. */
  tree: number | null;
  /** The anchor's height, m (0 for a ground deck). */
  height: number;
  /**
   * The anchor as it stands (null for a ground deck), drawn by the course and not the forest, its
   * crown trimmed of every tier reaching below `crownCut`: the deck, its post, you and the camera
   * behind you, and the lines in and out, stay under the foliage.
   */
  anchor: Tree | null;
  crownCut: number;
  /** The bark's reach from the middle at the deck (0 for a ground deck), and the deck's outer edge from the middle: a ring's radius, or a ground deck's half side. */
  bark: number;
  outer: number;
  /** A ground deck's turn: its sides run along and across `yaw`. */
  yaw: number;
  /** The ladder from a ring deck: its top on the deck, its foot on the ground, and the way it faces out. */
  ladder: { top: Point3; foot: Point3; out: { x: number; z: number } } | null;
  /** Openings in the rail (angles round the middle, rad, and how far either side, m along the rail): the lines' and the ladder's, or a ground deck's way in. */
  gaps: { angle: number; half: number }[];
}

export interface CourseLine {
  /** The decks it runs from and to (indexes into `decks`). */
  from: number;
  to: number;
  cable: Cable;
  /** The post tops it hangs from, and the posts' feet on the decks. */
  start: Point3;
  end: Point3;
  /** Riding it upright with no braking: in at this speed, m/s. */
  handsOff: number;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const angleOf = (dx: number, dz: number) => Math.atan2(dz, dx);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where (x, z) is from segment ab in plan: how far, and how far along (0–1). */
function nearSegment(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const l = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l));
  return { d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t), t };
}

/** What the course needs to know of the place: how far a point is from the paths and the creek. */
export interface CourseSite {
  trailClearance(x: number, z: number, reach?: number): number;
  boardwalkClearance(x: number, z: number, reach?: number): number;
  creekDistance(x: number, z: number, reach?: number): number;
}

export class CanopyLine {
  readonly decks: Deck[] = [];
  readonly lines: CourseLine[] = [];
  /** The trees the lines clear, by where they stand (`treeAt`). */
  readonly cleared = new Set<string>();
  /** The anchors, by where they stand: the course draws them (trimmed), so the forest doesn't. */
  readonly drawn = new Set<string>();
  /** The trees each line clears, in line order. */
  readonly clearedPer: number[] = [];
  private parCache: { time: number; lines: { brakeAt: number; time: number }[] } | null = null;
  private readonly box: { minX: number; maxX: number; minZ: number; maxZ: number };

  constructor(decks: Deck[]) {
    this.decks = decks;
    for (let i = 0; i + 1 < decks.length; i++) this.lines.push(this.line(i, i + 1));
    const xs = decks.flatMap((d) => [d.x - d.outer - 2, d.x + d.outer + 2]),
      zs = decks.flatMap((d) => [d.z - d.outer - 2, d.z + d.outer + 2]);
    this.box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  }

  /** A deck's post for the line toward `to`: on the deck, between the bark and the edge, and its top. */
  post(deck: Deck, to: { x: number; z: number }): Point3 {
    const a = angleOf(to.x - deck.x, to.z - deck.z);
    const out = deck.tree === null ? deck.outer - r.deck.post : deck.bark + r.deck.post;
    return { x: deck.x + Math.cos(a) * out, y: deck.y + ziplineRules.post, z: deck.z + Math.sin(a) * out };
  }

  private line(from: number, to: number): CourseLine {
    const a = this.decks[from],
      b = this.decks[to];
    const start = this.post(a, b),
      end = this.post(b, a);
    const cable = lineCable(start, end);
    return { from, to, cable, start, end, handsOff: handsOff(cable) ?? 0 };
  }

  /** Each line's par and the run's, s: ridden as par rides, plus the walk to the next post at each deck between. Worked out when first asked. */
  get par() {
    if (!this.parCache) {
      const lines = this.lines.map((l) => linePar(l.cable));
      const time = lines.reduce((s, l) => s + l.time, 0) + ziplineRules.score.deck * (this.lines.length - 1);
      this.parCache = { time, lines };
    }
    return this.parCache;
  }

  /** The line whose post you'd clip onto from (x, y, z), standing on its deck, or -1. */
  clipAt(x: number, y: number, z: number) {
    let best = -1,
      near = ziplineRules.clip;
    this.lines.forEach((l, i) => {
      const d = this.decks[l.from];
      if (Math.abs(y - d.y) > 1.2) return;
      const p = this.post(d, this.decks[l.to]);
      const g = Math.hypot(p.x - x, p.z - z);
      if (g < near) {
        near = g;
        best = i;
      }
    });
    return best;
  }

  /** The ladder (a deck's index) you'd climb from (x, y, z): at its top on the deck, or its foot on the ground; or null. */
  ladderAt(x: number, y: number, z: number): { deck: number; down: boolean } | null {
    for (let i = 0; i < this.decks.length; i++) {
      const l = this.decks[i].ladder;
      if (!l) continue;
      if (Math.abs(y - l.top.y) < 1.2 && Math.hypot(x - l.top.x, z - l.top.z) < r.ladder.reach) return { deck: i, down: true };
      if (Math.abs(y - l.foot.y) < 1.5 && Math.hypot(x - l.foot.x, z - l.foot.z) < r.ladder.reach) return { deck: i, down: false };
    }
    return null;
  }

  /** Whether (x, z) is on deck `d`'s floor (inside its edge and outside its bark). */
  onDeck(d: Deck, x: number, z: number, margin = 0) {
    if (d.tree === null) {
      const c = Math.cos(d.yaw),
        s = Math.sin(d.yaw);
      const dx = x - d.x,
        dz = z - d.z;
      return Math.abs(dx * c + dz * s) <= d.outer + margin && Math.abs(-dx * s + dz * c) <= d.outer + margin;
    }
    const g = Math.hypot(x - d.x, z - d.z);
    return g <= d.outer + margin && g >= d.bark - 0.3;
  }

  /** The decks' floors, where they're the ground (or null). */
  ground(x: number, z: number, fromY: number): GroundHit | null {
    const b = this.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return null;
    let best: GroundHit | null = null;
    for (const d of this.decks) {
      if (d.y > fromY + 0.5 || (best && best.y >= d.y) || !this.onDeck(d, x, z)) continue;
      best = { y: d.y, normal: new V3(0, 1, 0), surface: 'pavement' };
    }
    return best;
  }

  /** How far in from a deck's edge its rail runs, m. */
  static readonly railIn = 0.16;

  /**
   * The rail round deck `d`, as runs of points about `spacing` m apart between its gaps: round a
   * ring deck's edge, or a ground deck's four sides.
   */
  railRuns(d: Deck, spacing: number): { x: number; z: number }[][] {
    const loop: { x: number; z: number; gap: boolean }[] = [];
    const inset = CanopyLine.railIn;
    if (d.tree === null) {
      const c = Math.cos(d.yaw),
        s = Math.sin(d.yaw);
      const h = d.outer - inset;
      const n = Math.max(1, Math.round((h * 2) / spacing));
      const corners = [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ];
      for (let side = 0; side < 4; side++) {
        const [a0, b0] = corners[side],
          [a1, b1] = corners[(side + 1) % 4];
        for (let k = 0; k < n; k++) {
          const a = a0 + ((a1 - a0) * k) / n,
            b = b0 + ((b1 - b0) * k) / n;
          const x = d.x + a * c - b * s,
            z = d.z + a * s + b * c;
          loop.push({ x, z, gap: this.inGapSquare(d, x, z) });
        }
      }
    } else {
      const ring = d.outer - inset;
      const n = Math.max(8, Math.round((Math.PI * 2 * ring) / spacing));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        loop.push({ x: d.x + Math.cos(a) * ring, z: d.z + Math.sin(a) * ring, gap: d.gaps.some((g) => Math.abs(wrap(a - g.angle)) * d.outer < g.half) });
      }
    }
    // Split at the gaps, joining the last run to the first round the loop.
    const runs: { x: number; z: number }[][] = [];
    let run: { x: number; z: number }[] = [];
    for (const p of loop) {
      if (p.gap) {
        if (run.length) runs.push(run);
        run = [];
      } else run.push({ x: p.x, z: p.z });
    }
    if (run.length) {
      if (runs.length && !loop[0].gap) runs[0] = [...run, ...runs[0]];
      else runs.push(run);
    }
    // No gap at all: round and back to the start.
    if (runs.length === 1 && loop.every((p) => !p.gap)) runs[0].push(runs[0][0]);
    return runs;
  }

  /** The rails (posts close enough to stop a person) and the cable posts: solid. */
  obstacles(): Obstacle[] {
    const out: Obstacle[] = [];
    for (const d of this.decks) {
      const rail = { height: d.y + r.deck.rail, bottom: d.y - 0.3 };
      for (const run of this.railRuns(d, 0.45)) for (const p of run) out.push({ x: p.x, z: p.z, radius: CanopyLine.railIn, ...rail });
    }
    for (const l of this.lines)
      for (const p of [l.start, l.end]) out.push({ x: p.x, z: p.z, radius: 0.15, height: p.y + 0.2, bottom: p.y - ziplineRules.post - 0.3 });
    // The anchors' trunks, the forest no longer standing them.
    for (const d of this.decks) if (d.anchor) out.push(...placeTrunk(d.anchor));
    return out;
  }

  /** On a ground deck's edge, whether (x, z) is in a gap: where a line leaves, or the way on. */
  private inGapSquare(d: Deck, x: number, z: number) {
    const a = angleOf(x - d.x, z - d.z);
    return d.gaps.some((g) => {
      const ux = Math.cos(g.angle),
        uz = Math.sin(g.angle);
      const along = (x - d.x) * ux + (z - d.z) * uz;
      return along > 0 && Math.abs(-(x - d.x) * uz + (z - d.z) * ux) < g.half && Math.abs(wrap(a - g.angle)) < Math.PI / 2;
    });
  }

  /** Whether a tree reaching `trunk` m from (x, z) would stand in a line's way or on a deck or ladder (for planting); given its base, height and crown's reach (m), whether its crown would hang round a rider too. */
  blocks(x: number, z: number, trunk: number, tree?: { y: number; height: number; crown: number }) {
    for (const d of this.decks) {
      if (dist(d, { x, z }) < d.outer * (d.tree === null ? Math.SQRT2 : 1) + trunk + 1.5) return true;
      if (d.ladder && dist(d.ladder.foot, { x, z }) < trunk + 2) return true;
    }
    return this.lines.some((l) => {
      const near = nearSegment(x, z, l.start, l.end);
      if (near.d < trunk + r.clear.trunk + 0.5) return true;
      // Its crown (from about a quarter of the way up) round a rider or the camera over them.
      if (!tree || near.d > tree.crown + 1) return false;
      return tree.y + tree.height * 0.25 <= l.cable.at(near.t * l.cable.length).y + r.clear.above;
    });
  }

  /** The line's middle as a spot: for the safe area and the map. */
  get middle() {
    const a = this.decks[0],
      b = this.decks[this.decks.length - 1];
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  }
}

/** A station: where the course looks for a deck. The launch's may be a tree's. */
export interface Station {
  x: number;
  z: number;
  tree?: boolean;
}

/** Where a tree stands, as a key for `cleared`. */
export const treeAt = (x: number, z: number) => `${x},${z}`;

/**
 * The course on this map, or null if it can't be laid out (an anchor missing). `trees` are the
 * map's trees as they stand before the course clears any.
 */
export function canopyLine(world: MillValley, site: CourseSite, trees: ScannedTrees, st: readonly Station[] = r.stations): CanopyLine | null {
  const terrain = world.terrain;
  const redwood = trees.kinds.indexOf('redwood');
  // The decks between: each round the tallest redwood near its station.
  // The trees round the course, gathered once.
  const pad = 40;
  const minX = Math.min(...st.map((p) => p.x)) - pad,
    maxX = Math.max(...st.map((p) => p.x)) + pad,
    minZ = Math.min(...st.map((p) => p.z)) - pad,
    maxZ = Math.max(...st.map((p) => p.z)) + pad;
  const local: number[] = [];
  for (let i = 0; i < trees.count; i++) if (trees.x[i] >= minX && trees.x[i] <= maxX && trees.z[i] >= minZ && trees.z[i] <= maxZ) local.push(i);
  const anchors: number[] = [];
  // The launch too, when it's a tree's (specs/55-muir-woods.md#the-course).
  const inTrees = st.filter((s, k) => (k > 0 && k < st.length - 1) || (k === 0 && s.tree));
  for (const s of inTrees) {
    let best = -1;
    const least = s === st[0] ? r.anchor.launch : r.anchor.least;
    for (const i of local) {
      if (trees.kind[i] !== redwood || trees.h[i] < least) continue;
      const x = trees.x[i],
        z = trees.z[i];
      if (Math.abs(x - s.x) > r.anchor.within || Math.abs(z - s.z) > r.anchor.within || Math.hypot(x - s.x, z - s.z) > r.anchor.within) continue;
      if (best >= 0 && trees.h[i] <= trees.h[best]) continue;
      if (site.trailClearance(x, z, r.anchor.path + 2) < r.anchor.path || site.boardwalkClearance(x, z, r.anchor.path + 2) < r.anchor.path || world.roadAt(x, z)) continue;
      best = i;
    }
    if (best < 0) return null;
    anchors.push(best);
  }
  const landing = groundDeck(world, site, st[st.length - 1], st[st.length - 2]);
  const launch = st[0].tree ? null : groundDeck(world, site, st[0], st[1]);
  if ((!launch && !st[0].tree) || !landing) return null;

  // The ring decks, at heights still to be tuned.
  const rings = anchors.map((i): Deck => {
    const t = scannedTree(world, i);
    return { x: t.x, z: t.z, y: t.y, ground: t.y, tree: i, height: t.height, anchor: t, crownCut: Infinity, bark: 0, outer: 0, yaw: 0, ladder: null, gaps: [] };
  });
  const decks = [...(launch ? [launch] : []), ...rings, landing];
  const setHeight = (d: Deck, y: number) => {
    const t = d.anchor!;
    // The bark where you'd stand and where the line hangs: the trunk's widest there.
    d.y = y;
    d.bark = Math.max(trunkReachAt(t, y + 0.1), trunkReachAt(t, y + 1), trunkReachAt(t, y + ziplineRules.post));
    d.outer = d.bark + r.deck.reach;
  };
  const course = new CanopyLine([]);
  const screen = { dt: 1 / 15, margin: 0.25 };
  /**
   * Line a→b as it would hang: its lowest clearance of the ground, m, and a quick look at its
   * hands-off arrival (0 if it stalls).
   */
  const look = (a: Deck, b: Deck, dt = screen.dt) => {
    const cable = lineCable(course.post(a, b), course.post(b, a));
    let low = Infinity;
    for (let s = 0; s <= cable.length; s += 2) {
      const p = cable.at(s);
      low = Math.min(low, p.y - ziplineRules.hang - terrain.heightAt(p.x, p.z));
    }
    return { low, v: handsOff(cable, dt) ?? 0 };
  };
  const band = [r.arrival[0] + screen.margin, r.arrival[1] - screen.margin] as const;
  const fits = (l: { low: number; v: number }) => l.low >= r.clear.ground && l.v >= band[0] && l.v <= band[1];
  const target = (r.arrival[0] + r.arrival[1]) / 2;
  const heights = (d: Deck) => {
    const t = d.anchor!;
    const out: number[] = [];
    const top = d === decks[0] ? Math.min(t.height * r.deck.launchHigh, r.deck.launchUp) : t.height * r.deck.high;
    // Under enough of its crown: at least `tiers` of them left over the headroom.
    const lows = crownLows(t);
    for (let h = r.deck.low; h <= top + 1e-6; h += r.deck.step) if (lows.filter((low) => low >= t.y + h + r.deck.headroom).length >= r.deck.tiers) out.push(t.y + h);
    return out;
  };
  /**
   * The heights for deck k that bring the line from deck k-1 in within the band, nearest the
   * middle first. The higher the deck, the slower the arrival: the band's ends are found by
   * halving, and only the heights between are looked at.
   */
  const choices = (k: number) => {
    const a = decks[k - 1],
      d = decks[k];
    const hs = heights(d);
    const seen = new Map<number, { low: number; v: number }>();
    const at = (i: number) => {
      let l = seen.get(i);
      if (!l) {
        setHeight(d, hs[i]);
        seen.set(i, (l = look(a, d)));
      }
      return l;
    };
    /** The first index where `yes` holds, `yes` false and then true along the list. */
    const first = (yes: (i: number) => boolean) => {
      let lo = 0,
        hi = hs.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (yes(mid)) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    };
    const from = first((i) => at(i).v <= band[1]);
    const to = first((i) => at(i).v < band[0]);
    const out: { y: number; v: number }[] = [];
    for (let i = from; i < to; i++) if (fits(at(i))) out.push({ y: hs[i], v: at(i).v });
    return out.sort((p, q) => Math.abs(p.v - target) - Math.abs(q.v - target));
  };
  // Each ring deck's height in turn, down the course: the one bringing the line before it in
  // nearest the middle of the arrivals, that leaves a way on; backing up if none does. What
  // follows deck k-1 depends only on its height, so each dead end is tried once.
  const dead = new Set<string>();
  const place = (k: number): boolean => {
    const d = decks[k];
    if (d.tree === null) return fits(look(decks[k - 1], d));
    const key = `${k}:${decks[k - 1].y}`;
    if (dead.has(key)) return false;
    for (const c of choices(k)) {
      setHeight(d, c.y);
      if (place(k + 1)) return true;
    }
    dead.add(key);
    return false;
  };
  // A launch in a tree goes as high as lets the course down from it, trying from the top.
  if (decks[0].tree !== null) {
    const tops = heights(decks[0]).reverse();
    let placed = false;
    for (const y of tops) {
      setHeight(decks[0], y);
      if ((placed = place(1))) break;
    }
    if (!placed) return null;
  } else if (!place(1)) return null;
  // The quick look's margin covers its error: each line as ridden must still be in.
  for (let k = 1; k < decks.length; k++) {
    const l = look(decks[k - 1], decks[k], ziplineRules.dt);
    if (l.low < r.clear.ground || l.v < r.arrival[0] || l.v > r.arrival[1]) return null;
  }
  for (const d of decks) d.ground = terrain.heightAt(d.x, d.z);
  const line = new CanopyLine(decks);
  // The gaps in the rails, and each ring deck's ladder, as far round as it goes from its lines.
  decks.forEach((d, k) => {
    const toward = [k > 0 ? decks[k - 1] : null, k + 1 < decks.length ? decks[k + 1] : null].filter((n): n is Deck => !!n);
    const angles = toward.map((n) => angleOf(n.x - d.x, n.z - d.z));
    d.gaps = angles.map((angle) => ({ angle, half: r.gap.line }));
    if (d.tree === null) {
      // The way on, at the back, away from the line.
      d.gaps.push({ angle: angles[0] + Math.PI, half: r.gap.way * 1.4 });
      return;
    }
    let best = 0,
      apart = -1;
    for (let s = 0; s < 36; s++) {
      const a = (s / 36) * Math.PI * 2;
      const off = Math.min(...angles.map((b) => Math.abs(wrap(a - b))));
      const x = d.x + Math.cos(a) * (d.outer + 0.3),
        z = d.z + Math.sin(a) * (d.outer + 0.3);
      // Off the paths and the creek at its foot.
      const ok = site.trailClearance(x, z, 2) > 0.5 && site.boardwalkClearance(x, z, 2) > 0.5 && site.creekDistance(x, z, 3) > 2.5;
      const score = off + (ok ? 10 : 0);
      if (score > apart) {
        apart = score;
        best = a;
      }
    }
    const ux = Math.cos(best),
      uz = Math.sin(best);
    const fx = d.x + ux * (d.outer + 0.3),
      fz = d.z + uz * (d.outer + 0.3);
    d.ladder = {
      top: { x: d.x + ux * (d.outer - 0.5), y: d.y, z: d.z + uz * (d.outer - 0.5) },
      foot: { x: fx, y: terrain.heightAt(fx, fz), z: fz },
      out: { x: ux, z: uz },
    };
    d.gaps.push({ angle: best, half: r.gap.way });
  });
  // The trees in the lines' way: any trunk a rider would pass within reach of, or crown they'd
  // pass through (with the camera just over them), short of the anchors (no line may need them gone).
  const anchorSet = new Set(anchors);
  for (const l of line.lines) {
    const a = l.start,
      b = l.end;
    let count = 0;
    const reach = 16;
    const x0 = Math.min(a.x, b.x) - reach,
      x1 = Math.max(a.x, b.x) + reach,
      z0 = Math.min(a.z, b.z) - reach,
      z1 = Math.max(a.z, b.z) + reach;
    for (const i of local) {
      const x = trees.x[i],
        z = trees.z[i];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const near = nearSegment(x, z, a, b);
      if (near.d > reach) continue;
      // A deck's own anchor is passed at its post, under its trimmed crown.
      if (decks[l.from].tree === i || decks[l.to].tree === i) continue;
      const t = scannedTree(world, i);
      if (!inTheWay(t, l.cable)) continue;
      // Another anchor in the way: no line may need it gone.
      if (anchorSet.has(i)) return null;
      const key = treeAt(x, z);
      if (!line.cleared.has(key)) count++;
      line.cleared.add(key);
    }
    line.clearedPer.push(count);
  }
  // Each anchor's crown, trimmed over its deck and over its lines as they pass under it.
  for (const d of decks) {
    if (!d.anchor) continue;
    const t = d.anchor;
    let cut = d.y + r.deck.headroom;
    const reach = crownRadiusOf(t) + 0.5;
    for (const l of line.lines) {
      if (decks[l.from] !== d && decks[l.to] !== d) continue;
      for (let s = 0; s <= l.cable.length; s += 0.5) {
        const p = l.cable.at(s);
        if (Math.hypot(p.x - t.x, p.z - t.z) <= reach) cut = Math.max(cut, p.y + r.clear.above + 0.5);
      }
    }
    d.crownCut = cut;
    line.drawn.add(treeAt(t.x, t.z));
  }
  return line;
}

/**
 * Whether tree `t` stands in the way of a rider on `cable`: its trunk within reach of their body
 * (from their feet up to the cable), or its crown round the body or the camera just over it.
 */
export function inTheWay(t: ReturnType<typeof scannedTree>, cable: Cable) {
  if (t.kind === 'bush') return false;
  const crown = crownRadiusOf(t),
    bottom = crownBottomAt(t),
    top = t.y + t.height;
  for (let s = 0; s <= cable.length; s += 1) {
    const p = cable.at(s);
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const feet = p.y - ziplineRules.hang;
    if (top < feet) continue;
    if (d <= t.trunk + r.clear.trunk && t.y <= p.y) return true;
    if (d <= crown && bottom <= p.y + r.clear.above) return true;
  }
  return false;
}

/**
 * A ground deck near `at`, its line running toward `toward`: the nearest spot off the paths and
 * the creek. It's turned to face downhill, its back edge (the way on) the uphill one, and the
 * line doesn't leave over the back.
 */
export function groundDeck(world: MillValley, site: CourseSite, at: { x: number; z: number }, toward: { x: number; z: number }): Deck | null {
  const g = r.ground;
  const half = g.side / 2;
  const h = (x: number, z: number) => world.terrain.heightAt(x, z);
  for (let ring = 0; ring <= g.search; ring += 2)
    for (let k = 0, n = Math.max(1, Math.round((Math.PI * 2 * ring) / 2)); k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = at.x + Math.cos(a) * ring,
        z = at.z + Math.sin(a) * ring;
      const yaw = angleOf(h(x - 4, z) - h(x + 4, z), h(x, z - 4) - h(x, z + 4));
      if (Math.abs(wrap(angleOf(toward.x - x, toward.z - z) - yaw)) > (110 * Math.PI) / 180) continue;
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      let lo = Infinity,
        hi = -Infinity,
        back = Infinity,
        ok = true;
      for (const u of [-half, 0, half])
        for (const v of [-half, 0, half]) {
          const px = x + u * c - v * s,
            pz = z + u * s + v * c;
          const y = world.terrain.heightAt(px, pz);
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
          // The back edge's middle, away from the line: the way on.
          if (u === -half && v === 0) back = y;
          if (site.trailClearance(px, pz, 3) < 1 || site.boardwalkClearance(px, pz, 3) < 1 || site.creekDistance(px, pz, 4) < 3 || world.roadAt(px, pz)) ok = false;
        }
      const y = hi + g.over;
      if (!ok || hi - lo > g.fall || y - back > g.step) continue;
      return { x, z, y, ground: world.terrain.heightAt(x, z), tree: null, height: 0, anchor: null, crownCut: Infinity, bark: 0, outer: half, yaw, ladder: null, gaps: [] };
    }
  return null;
}

/**
 * The tiers of a crown: its triangles grouped by the corners they share (each tier a closed form
 * of its own), each with its lowest point.
 */
export function crownTiers(crown: MeshData): { triangles: number[]; low: number }[] {
  const p = crown.positions;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const key = (v: number) => `${p[v * 3].toFixed(4)},${p[v * 3 + 1].toFixed(4)},${p[v * 3 + 2].toFixed(4)}`;
  const n = crown.triangleCount;
  for (let t = 0; t < n; t++) {
    const ks = [key(t * 3), key(t * 3 + 1), key(t * 3 + 2)];
    for (const k of ks) if (!parent.has(k)) parent.set(k, k);
    for (const k of ks.slice(1)) parent.set(find(k), find(ks[0]));
  }
  const tiers = new Map<string, { triangles: number[]; low: number }>();
  for (let t = 0; t < n; t++) {
    const root = find(key(t * 3));
    let tier = tiers.get(root);
    if (!tier) tiers.set(root, (tier = { triangles: [], low: Infinity }));
    tier.triangles.push(t);
    for (let c = 0; c < 3; c++) tier.low = Math.min(tier.low, p[(t * 3 + c) * 3 + 1]);
  }
  return [...tiers.values()];
}

const tierLows = new Map<string, number[]>();
/** The low points of tree `t`'s crown tiers, as world heights. */
export function crownLows(t: Tree): number[] {
  const key = `${t.kind}:${t.variant}`;
  let lows = tierLows.get(key);
  if (!lows) tierLows.set(key, (lows = crownTiers(treeParts(t.kind, t.variant, true).crown).map((tier) => tier.low)));
  return lows.map((low) => t.y - 0.2 + low * t.scale);
}
