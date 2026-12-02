// Hal's snowplow challenges (specs/48-seasons.md#the-snowplow): a route of streets to clear,
// scored to 100 by the share of it cleared and the time against par, with medals. The plowed
// cells it reads are the ones everyone sees (`PlowedRoads`).
import type { Edge, Point } from '../world/map';
import { Kind } from '../world/map';
import { saveKeys } from './saves';

export const plowRunRules = {
  /** Points along the route every this many m; each counts once a plowed cell covers it. */
  sample: 5,
  /** Par: the route at this speed (m/s), plus a start. */
  parSpeed: 6,
  parStart: 30,
  /** Points: share cleared, and time. */
  parts: { cleared: 75, time: 25 },
  /** A route is done at this share cleared; it gives up at twice par plus a minute. */
  done: 0.95,
  /** Arrows down the route's streets every this many m, pointing along them (drawn until cleared). */
  arrowEvery: 20,
  storageKey: saveKeys.plow.key,
};

export interface PlowRouteDef {
  id: 'morningRun' | 'schoolHill' | 'panoramic';
  name: string;
  /** The route's middle, and how far round it the streets count (m). */
  around: Point;
  reach: number;
  /** The most road it takes (m). */
  most: number;
}

export const plowRouteDefs: PlowRouteDef[] = [
  // Downtown's streets round Lytton Square.
  { id: 'morningRun', name: 'Morning Run', around: { x: 0, z: 0 }, reach: 260, most: 1600 },
  // Up the residential hill above downtown, toward the high school.
  { id: 'schoolHill', name: 'School Hill', around: { x: -420, z: 380 }, reach: 220, most: 1400 },
  // Up the Panoramic Highway toward Pantoll.
  { id: 'panoramic', name: 'Panoramic', around: { x: -3800, z: -200 }, reach: 700, most: 2200 },
];

/** An arrow on the road: where it lies, and the unit way along the street it points. */
export interface PlowArrow extends Point {
  dx: number;
  dz: number;
}

export interface PlowRoute extends PlowRouteDef {
  /** Sample points along its streets. */
  points: Point[];
  /** Arrows down its streets, each street's from its start (`arrowEvery` apart, half that in). */
  arrows: PlowArrow[];
  length: number;
  par: number;
}

/** The streets of a route: paved streets (not service lanes or paths) nearest its middle, up to its length. */
export function plowRoute(def: PlowRouteDef, edges: readonly Edge[]): PlowRoute {
  const r = plowRunRules;
  const near = edges
    .filter((e) => e.kind <= Kind.Residential && e.kind !== Kind.Motorway && !e.unpaved && !e.deck)
    .map((e) => ({ e, d: Math.min(...e.points.map((p) => Math.hypot(p.x - def.around.x, p.z - def.around.z))) }))
    .filter((x) => x.d <= def.reach)
    .sort((a, b) => a.d - b.d);
  const points: Point[] = [];
  const arrows: PlowArrow[] = [];
  let length = 0;
  for (const { e } of near) {
    if (length >= def.most) break;
    // The next arrow's distance along this street.
    let along = 0,
      next = r.arrowEvery / 2;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s < l; s += r.sample) points.push({ x: a.x + ((b.x - a.x) * s) / l, z: a.z + ((b.z - a.z) * s) / l });
      for (; l > 0 && next <= along + l; next += r.arrowEvery) {
        const t = (next - along) / l;
        arrows.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
      }
      along += l;
      length += l;
    }
  }
  return { ...def, points, arrows, length, par: Math.round(length / r.parSpeed + r.parStart) };
}

/** A timed run at a route: the share of it cleared, and the time. */
export class PlowTry {
  time = 0;
  done = false;
  cleared = 0;

  constructor(readonly route: PlowRoute) {}

  /** Steps `dt` s; `plowed(x, z)` says whether a point's road is clear. */
  step(dt: number, plowed: (x: number, z: number) => boolean) {
    if (this.done) return;
    this.time += dt;
    const pts = this.route.points;
    this.cleared = pts.length ? pts.filter((p) => plowed(p.x, p.z)).length / pts.length : 1;
    if (this.cleared >= plowRunRules.done || this.time > this.route.par * 2 + 60) this.done = true;
  }

  /** The nearest point still to clear from `at`, for the objective. */
  next(at: Point, plowed: (x: number, z: number) => boolean) {
    let best: Point | null = null,
      bd = Infinity;
    for (const p of this.route.points) {
      if (plowed(p.x, p.z)) continue;
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  score() {
    const r = plowRunRules;
    const time = this.cleared >= r.done ? Math.min(1, this.route.par / Math.max(1, this.time)) : 0;
    return Math.round(r.parts.cleared * Math.min(1, this.cleared / r.done) + r.parts.time * time);
  }
}

/** Saved bests, by route: checked, bad data dropped. */
export function loadPlowBests(storage: { getItem(k: string): string | null } | undefined): Record<string, number> {
  try {
    const raw = JSON.parse(storage?.getItem(plowRunRules.storageKey) ?? '{}');
    const out: Record<string, number> = {};
    for (const d of plowRouteDefs) if (typeof raw?.[d.id] === 'number' && raw[d.id] >= 0 && raw[d.id] <= 100) out[d.id] = Math.round(raw[d.id]);
    return out;
  } catch {
    return {};
  }
}
