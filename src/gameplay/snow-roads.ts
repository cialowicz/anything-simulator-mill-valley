// Snow on the roads (specs/48-seasons.md#snow-on-the-roads): each road cell's state from a rule
// that every device works out alike from the clock and the weather, with plowed cells kept as
// exceptions. Fresh snow builds while it snows; traffic packs it; low roads turn to slush and
// drain; shaded roads and bridge decks ice over at night; plowed roads are wet until it snows again.
import type { Snow } from '../physics/world';

export const roadSnowRules = {
  /** Roads with a snow share under this are low: slush while it snows and for `drain` h after, then wet. */
  low: 0.15,
  drain: 2,
  /** After snow stops, busy roads are packed within `busyPack` h, quiet ones within `quietPack` h. */
  busyPack: 1,
  quietPack: 3,
  /** Packed snow on a road is this deep at most (cm); fresh snow at most `freshMax` cm. */
  packed: 5,
  freshMax: 15,
  /** Black ice from `iceFrom` to `iceTo` o'clock where shaded, and on bridge decks; by day shaded snow is slush. */
  iceFrom: 21,
  iceTo: 9,
  /** A road cell's size (m), as the terrain's grid. */
  cell: 5,
  /** Snow refilling a plowed road: cm per hour while it snows. */
  refill: 8,
};

/** What a road cell is like: its own place, and the weather. */
export interface RoadCell {
  /** Its snow share (specs/48-seasons.md#where-snow-lies). */
  share: number;
  /** In shade by day: north-facing or under trees. */
  shaded: boolean;
  /** A bridge deck. */
  deck: boolean;
  /** A busy road (by class), packed sooner. */
  busy: boolean;
}

export interface RoadWeather {
  /** The town's snow (cm at share 1), 0 in summer. */
  town: number;
  /** How hard it snows or hails now, 0–1. */
  falling: number;
  /** Game hours since it last snowed or hailed. */
  since: number;
  /** The hour of the day. */
  hour: number;
  /** Fresh snow a plow run's storm has laid on every road it hasn't plowed (cm), 0 or none without one. */
  deep?: number;
}

/** A plowed cell: when it was plowed, and the snow since (cm), while it snows again. */
export interface Plowed {
  /** Game hours of the weather schedule when it was plowed. */
  at: number;
}

const night = (hour: number) => hour >= roadSnowRules.iceFrom || hour < roadSnowRules.iceTo;

/**
 * Snow, slush or ice on a road cell, or null where it's wet pavement. `plowed`, if the cell was
 * plowed, and `snowSince`, the cm that have fallen (at share 1) since then.
 */
export function roadSnow(c: RoadCell, w: RoadWeather, plowed: { snowSince: number } | null = null): Snow | null {
  const r = roadSnowRules;
  if (w.town <= 0) return null;
  if (c.deck && night(w.hour)) return { condition: 'ice', depth: 0 };
  if (plowed) {
    const cm = Math.min(plowed.snowSince * c.share, r.freshMax);
    if (cm < 1) return null;
    return { condition: w.falling > 0.1 ? 'powder' : 'packed', depth: cm / 100 };
  }
  const cm = c.share * w.town;
  // A plow run's storm: fresh powder on every road, low ones too.
  if ((w.deep ?? 0) >= 2) return { condition: 'powder', depth: Math.max(w.deep!, Math.min(cm, r.freshMax)) / 100 };
  if (c.share < r.low) {
    if (c.share <= 0) return null;
    const wet = w.falling > 0.1 || w.since < r.drain;
    if (c.shaded && night(w.hour) && w.since < 24) return { condition: 'ice', depth: 0 };
    return wet ? { condition: 'slush', depth: Math.min(cm, 3) / 100 } : null;
  }
  if (cm < 2) return null;
  // Snowing, or not long after: fresh snow, until traffic packs it.
  if (w.falling > 0.1 || w.since < (c.busy ? r.busyPack : r.quietPack)) return { condition: 'powder', depth: Math.min(cm, r.freshMax) / 100 };
  // In the shade it freezes hard at night and only softens to slush by day.
  if (c.shaded) return night(w.hour) ? { condition: 'ice', depth: 0 } : { condition: 'slush', depth: 0.02 };
  return { condition: 'packed', depth: Math.min(cm, r.packed) / 100 };
}

/** The key of the road cell at (x, z). */
export const cellKey = (x: number, z: number) => {
  const c = roadSnowRules.cell;
  return Math.round(x / c) * 100003 + Math.round(z / c);
};

/**
 * The plowed road cells (specs/48-seasons.md#the-snowplow): the exceptions to the rule, each
 * kept until it snows again past `forget` cm. Everyone's plowing in the shared town goes through
 * the server, which relays it.
 */
export class PlowedRoads {
  readonly cells = new Map<number, Plowed>();
  /** Bumped whenever a cell is plowed or forgotten, for whoever draws them. */
  version = 0;

  /** Plows the cells under a blade from (ax, az) to (bx, bz), `width` m across, at game hour `at`: the keys newly plowed. */
  plow(ax: number, az: number, bx: number, bz: number, width: number, at: number, isRoad: (x: number, z: number) => boolean) {
    const c = roadSnowRules.cell;
    const out: number[] = [];
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / (c / 2)));
    const nx = len > 0 ? -(bz - az) / len : 1,
      nz = len > 0 ? (bx - ax) / len : 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      for (let s = -width / 2; s <= width / 2 + 1e-6; s += c / 2) {
        const x = ax + (bx - ax) * t + nx * s,
          z = az + (bz - az) * t + nz * s;
        if (!isRoad(x, z)) continue;
        const key = cellKey(x, z);
        const was = this.cells.get(key);
        if (was && was.at >= at) continue;
        this.cells.set(key, { at });
        out.push(key);
      }
    }
    if (out.length) this.version++;
    return out;
  }

  /** Takes another player's plowing (keys and when), as the server relays it. */
  take(keys: readonly number[], at: number) {
    for (const k of keys) {
      const was = this.cells.get(k);
      if (!was || was.at < at) this.cells.set(k, { at });
    }
    if (keys.length) this.version++;
  }

  /** The plowed cell at (x, z), or null. */
  at(x: number, z: number) {
    return this.cells.get(cellKey(x, z)) ?? null;
  }

  /** The cells still clear, as (i, j) cell indices: snow since they were plowed under `clear` cm (at share 1). */
  *open(snowSince: (at: number) => number, clear = 4): Iterable<[number, number]> {
    for (const [k, p] of this.cells) {
      if (snowSince(p.at) >= clear) continue;
      const i = Math.round(k / 100003);
      yield [i, k - i * 100003];
    }
  }

  /** Forgets cells that `snowSince(at)` says have filled up again past `full` cm (at share 1). */
  forget(snowSince: (at: number) => number, full = 30) {
    let n = 0;
    for (const [k, p] of this.cells)
      if (snowSince(p.at) > full) {
        this.cells.delete(k);
        n++;
      }
    if (n) this.version++;
  }

  /** Forgets the cells plowed before game hour `at`: a plow run's storm has snowed them over. */
  forgetBefore(at: number) {
    let n = 0;
    for (const [k, p] of this.cells)
      if (p.at < at) {
        this.cells.delete(k);
        n++;
      }
    if (n) this.version++;
  }

  /** Counts the cells plowed since game hour `from` as plowed at `to`: a plow run's storm over, they refill from then. */
  restamp(from: number, to: number) {
    let n = 0;
    for (const p of this.cells.values())
      if (p.at >= from && p.at < to) {
        p.at = to;
        n++;
      }
    if (n) this.version++;
  }

  clear() {
    if (this.cells.size) this.version++;
    this.cells.clear();
  }
}
