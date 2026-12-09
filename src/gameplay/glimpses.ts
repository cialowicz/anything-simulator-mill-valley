// The T. rex glimpsed in the island storm's lightning (specs/45-mesozoic-mountain.md#glimpses):
// rare, out in the mist to one side and there for one flash, so it never seems to keep pace with you.
// The story's own sightings (#sightings) are placed the same way, nearer, and always.
import type { Point } from '../world/map';

export const glimpseRules = {
  /** Glimpses in a storm, and seconds at least between them. */
  most: 3,
  gap: 45,
  /** Spots tried in each flash for somewhere it may stand, in sight. */
  tries: 24,
  /**
   * How far off, m, out in the storm's mist but not lost in it, and how far to one side of where
   * you look, radians: ahead, but never dead ahead.
   */
  near: 38,
  far: 50,
  side: [0.15, 0.4] as [number, number],
  /** Never out in the open: at least `count` trees within `radius` m of it. */
  trees: { count: 2, radius: 12 },
  /** Not drawn within this of you; not stood within these of a road, or of the real T. rex, m. */
  hide: 35,
  road: 15,
  rex: 200,
  /**
   * The story's sightings: nearer, less to one side, nearer a road (gone with the flash, it's never
   * in the way), and so many tries to find somewhere it may stand; with nowhere in sight, looked
   * for again `every` s as you move on, for up to `wait` s.
   */
  sight: { near: 26, far: 42, side: [0.1, 0.33] as [number, number], road: 6, hide: 20, tries: 40, every: 0.25, wait: 10 },
  /**
   * A sighting's line of sight, m: from your eyes (above the ground) to its head, looked along
   * every `step`, leaving out what's within `near` of you or of it; a trunk or wall within `wide`
   * of the line hides it (as a tree's crown would).
   */
  view: { eye: 1.7, head: 4.5, step: 2, near: 3, far: 4, wide: 2 },
};

/**
 * Whether `spot` can be seen from `eye`: no ground rising over the line from your eyes to a T.
 * rex's head there, and nothing solid on it (`solid` says whether anything is at x, z between
 * the heights y0 and y1).
 */
export function clearView(eye: Point, spot: Point, ground: (x: number, z: number) => number, solid: (x: number, z: number, y0: number, y1: number) => boolean) {
  const v = glimpseRules.view;
  const d = Math.hypot(spot.x - eye.x, spot.z - eye.z);
  const from = ground(eye.x, eye.z) + v.eye,
    to = ground(spot.x, spot.z) + v.head;
  for (let s = v.near; s <= d - v.far; s += v.step) {
    const t = s / d;
    const x = eye.x + (spot.x - eye.x) * t,
      z = eye.z + (spot.z - eye.z) * t;
    const y = from + (to - from) * t;
    if (ground(x, z) > y || solid(x, z, y - 0.5, y + 0.5)) return false;
  }
  return true;
}

/** Whether (x, z) stands among trees (`count(x, z, r)` says how many stand within r m), not out in the open. */
export function amongTrees(x: number, z: number, count: (x: number, z: number, radius: number) => number) {
  const t = glimpseRules.trees;
  return count(x, z, t.radius) >= t.count;
}

export class Glimpses {
  private count = 0;
  private last = -Infinity;
  /** Where the one in this flash stands, and how near it may be drawn. */
  private at: Point | null = null;
  private hide: number = glimpseRules.hide;

  /** The story's sighting waiting for somewhere in sight: which, since when, and when to look next. */
  private wanted: { n: number; since: number; next: number; tries: number } | null = null;

  /** A new storm. */
  reset() {
    this.count = 0;
    this.last = -Infinity;
    this.at = null;
    this.wanted = null;
  }

  /** The story's sighting `n` has come at `time`: to be shown with `seek`, in place of any still waiting. */
  want(n: number, time: number) {
    this.wanted = { n, since: time, next: time, tries: 0 };
  }

  /** No sighting wanted any more. */
  forget() {
    this.wanted = null;
  }

  /**
   * Looks for where the wanted sighting stands, seen from `eye` along `facing`: somewhere `seen`
   * allows (in plain sight); or, the wait over, somewhere it may stand unseen (`anywhere`), not
   * drawn. Null while still looking, or with none wanted.
   */
  seek(time: number, eye: Point, facing: Point, seen: (x: number, z: number) => boolean, anywhere: (x: number, z: number) => boolean) {
    const w = this.wanted;
    const r = glimpseRules.sight;
    if (!w || time < w.next) return null;
    const random = mulberry(w.n * 7919 + w.tries++);
    let spot = this.sight(time, eye, facing, random, seen);
    const found = spot !== null;
    if (!found) {
      if (time - w.since < r.wait - 1e-9) {
        w.next = time + r.every;
        return null;
      }
      spot = this.sight(time, eye, facing, random, anywhere);
      this.at = null;
    }
    this.wanted = null;
    return { n: w.n, spot, seen: found };
  }

  /**
   * Lightning at `time`, seen from `eye` looking along `facing` (flat): where a glimpse stands
   * in this flash, or null. `clear` says whether one may stand at a spot.
   */
  strike(time: number, eye: Point, facing: Point, random: () => number, clear: (x: number, z: number) => boolean): Point | null {
    const r = glimpseRules;
    if (this.count >= r.most || time - this.last < r.gap) return null;
    let spot: Point | null = null;
    for (let i = 0; i < r.tries && !spot; i++) {
      const q = place(eye, facing, random, r);
      if (clear(q.x, q.z)) spot = q;
    }
    if (!spot) return null;
    this.count++;
    this.last = time;
    this.at = spot;
    this.hide = r.hide;
    return spot;
  }

  /**
   * The story's sighting at `time`: where it stands in this flash, nearer and less to one side
   * than a glimpse, whatever glimpses there have been; null only if it may stand nowhere about.
   */
  sight(time: number, eye: Point, facing: Point, random: () => number, clear: (x: number, z: number) => boolean): Point | null {
    const r = glimpseRules.sight;
    for (let i = 0; i < r.tries; i++) {
      const spot = place(eye, facing, random, r);
      if (!clear(spot.x, spot.z)) continue;
      this.last = time;
      this.at = spot;
      this.hide = r.hide;
      return spot;
    }
    return null;
  }

  /** Whether to draw it now, with the flash this bright; when the flash is over, it's gone. */
  visible(eye: Point, flash: number) {
    if (flash <= 0) this.at = null;
    return this.at !== null && flash > 0.2 && Math.hypot(this.at.x - eye.x, this.at.z - eye.z) >= this.hide;
  }
}

/** Somewhere `near`–`far` m off, `side` radians to either side of where `eye` looks. */
function place(eye: Point, facing: Point, random: () => number, r: { near: number; far: number; side: [number, number] }) {
  const side = (r.side[0] + random() * (r.side[1] - r.side[0])) * (random() < 0.5 ? -1 : 1);
  const a = Math.atan2(facing.x, facing.z) + side;
  const d = r.near + random() * (r.far - r.near);
  return { x: eye.x + Math.sin(a) * d, z: eye.z + Math.cos(a) * d };
}

/** A repeatable 0–1 sequence from a seed. */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
