// Burnover (specs/63-fire-season.md#burnover): a hotshot crew with fire on every side, to be closed
// in with retardant before it reaches them. It's scored by direction, looking out from the crew:
// any drop between `near` and `far` m out closes the directions it lies across, at whatever angle
// it was flown, so the sides suggested are only a place to start.
import type { MillValley, Point } from '../world/map';
import { clearWay, crewNames, dangerCloseRules, feet, gates, hillName, lineHeadings, lineUp, onMap, paintCrew, paintedCall, sayHeadings, walkCrew, type AirStart, type CrewMember, type Dropper, type DropScene, type Stretch } from './danger-close';
import type { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const burnoverRules = {
  /** Directions looked out in from the crew, all round; a side is closed with this share of its own closed. */
  directions: 72,
  enough: 0.8,
  /** Retardant counts from this near the crew to this far, m. */
  near: 50,
  far: 220,
  /** The suggested sides: how far from the crew, m, nearest to `ideal` first; and how far off square they may turn, radians. */
  offs: [110, 95, 125, 80, 140, 150] as const,
  turns: [0, 0.12, -0.12, 0.24, -0.24, 0.35, -0.35] as const,
  /** A suggested side's shortest and longest, m. */
  side: [140, 320] as const,
  /** No building within this of the crew, m. */
  homes: 400,
  /** Room to come round: no ground within this of the crew, m, is more than this over them, m; and Vindicators Viewtower, 250 m tall, is farther off than `tower`. */
  round: { within: 1500, over: 100, tower: 2200 },
  /** Places are at least this far apart, m. */
  apart: 1200,
  /** The start in the air, as Danger Close's, but nearer. */
  /** Slow, with the power that holds it there: the tanker turns a third tighter than at its cruise, and there isn't time otherwise. */
  start: { back: 2000, over: 180, clear: 130, most: 350, speed: 65, throttle: 0.52 },
  /** To close all four, s, from when you're this near them, m, or your first drop lands; and to open the way out. */
  clock: 240,
  arrive: 700,
  path: 90,
  /** The flames: how many patches round them; from how far off, m, to how near when the clock runs out; and how far across they creep at a time. */
  flames: 48,
  fire: { from: 260, to: 50, step: 14, size: 2 },
  /** The big column of smoke stands this far from them, m, off past a corner: over them, it hid them and everything to aim at. */
  column: 520,
  /** How fast they come on the far side from the worst, against the worst's 1; how far off retardant they stand, m; and, with them boxed in, how fast they close up to it, m/s. */
  slowest: 0.75,
  stand: 14,
  close: 8,
  /** The way out: from this far from the crew, m, this long; coated anywhere within `wide` of it, `share` of it will do. */
  out: { from: 40, length: 220, wide: 25, share: 0.6, every: 10, steep: 0.2 },
  /** How fast they run for it, m/s, and how far off they're safe, m. */
  run: 7,
  safe: 150,
  /** What was left on the clock for 3 stars, and 2, s. */
  stars: [60, 25] as const,
  /** Teo counts it down at these, s. */
  calls: [
    [120, 'Two minutes!'],
    [60, "One minute! It's getting close!"],
    [30, 'Thirty seconds!'],
  ] as const,
  /** Straight on as you're flying closes this share of a side: it's the one you're heading for, after `sure` s, within `ahead` m; within `close` m, even while you're still correcting. */
  heading: { share: 0.5, sure: 1.5, ahead: 2500, close: 600 },
  /** Turning faster than this, radians/s, you aren't heading for anywhere yet. */
  turning: 0.04,
  /** Teo steers you when you're within this of flying along a side, radians. */
  along: 0.6,
  /** They're in their shelters this long before the cut, s. */
  shelter: 4,
};

const B = burnoverRules;
const at = (p: Point, d: Point, s: number): Point => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const turn = (deg: number) => ((deg % 360) + 360) % 360;
/** The compass way from `a` to `b`, 0–360° (north −z, east +x). */
const bearing = (a: Point, b: Point) => turn((Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI);

/** Which directions round the crew have retardant across them, and so which of the four sides are closed. */
export class Enclosure {
  private readonly done = new Array<boolean>(B.directions).fill(false);
  /** Which sides are closed; a new list whenever that may have changed. */
  closed: readonly boolean[] = [false, false, false, false];
  /** Each direction's side. */
  private readonly sideOf: number[];

  /** `corners`: the directions between one side and the next, degrees, clockwise; side `i` runs from corner `i` to the next. */
  constructor(
    private readonly crew: Point,
    corners: readonly number[],
  ) {
    this.sideOf = this.done.map((_, k) => {
      const b = ((k + 0.5) * 360) / B.directions;
      return corners.findIndex((c, i) => turn(b - c) < (turn(corners[(i + 1) % corners.length] - c) || 360));
    });
  }

  /** The directions a burst landing at (x, z) and coating `radius` m lies across, if it's neither too near nor too far. */
  private across(x: number, z: number, radius: number) {
    const d = dist(this.crew, { x, z });
    if (d < B.near || d > B.far) return [];
    const b = bearing(this.crew, { x, z });
    const half = (Math.asin(Math.min(1, radius / d)) * 180) / Math.PI;
    return this.done.map((_, k) => k).filter((k) => Math.abs(turn(((k + 0.5) * 360) / B.directions - b + 180) - 180) <= half);
  }

  coat(x: number, z: number, radius: number) {
    const across = this.across(x, z, radius);
    if (across.some((k) => !this.done[k])) {
      for (const k of across) this.done[k] = true;
      this.closed = this.closed.map((_, i) => this.share(i) >= B.enough);
    }
    return across.length > 0;
  }

  /** Whether a burst landing at `p` would close a direction still open, on a side that still needs it. */
  useful(p: Point, radius = dangerCloseRules.reach) {
    return this.across(p.x, p.z, radius).some((k) => !this.done[k] && !this.closed[this.sideOf[k]]);
  }

  /** How much of side `i` is closed, 0–1. */
  share(i: number) {
    const mine = this.done.filter((_, k) => this.sideOf[k] === i);
    return mine.length ? mine.filter(Boolean).length / mine.length : 1;
  }

  /** How much of each side a drop along `points` would close that isn't yet; 0 for one already closed. */
  shares(points: readonly Point[], radius = dangerCloseRules.reach) {
    const would = new Set(points.flatMap((p) => this.across(p.x, p.z, radius)));
    return this.closed.map((closed, i) => {
      const open = closed ? [] : this.sideOf.flatMap((side, k) => (side === i && !this.done[k] ? [k] : []));
      return open.length ? open.filter((k) => would.has(k)).length / open.length : 0;
    });
  }

  get all() {
    return this.closed.every(Boolean);
  }
}

/** Where a pass may start: along a side, or the way out. */
export interface BurnoverStart {
  side: number | 'out';
  pose: AirStart;
}

/** A suggested side: from corner to corner, the way along it and out from the crew, and how far from them it passes, m. */
export interface Side extends Stretch {
  off: number;
}

export interface BurnoverSite {
  /** The named peak nearest it, for the title. */
  name: string;
  crew: Point;
  sides: Side[];
  /** The directions of the corners from the crew, degrees, clockwise; side `i` starts at corner `i`. */
  corners: number[];
  /** From beside them out through the flames. */
  out: Stretch;
  starts: BurnoverStart[];
}

/** Where two lines cross, each a point and a direction; null if they're near parallel. */
function cross(p: Point, d: Point, q: Point, e: Point): Point | null {
  const k = d.x * e.z - d.z * e.x;
  if (Math.abs(k) < 0.3) return null;
  return at(p, d, ((q.x - p.x) * e.z - (q.z - p.z) * e.x) / k);
}

/** Whether there's room to turn all round `crew`: no higher ground in the way, and not the Viewtower. */
function roomRound(world: MillValley, crew: Point) {
  const { within, over, tower } = B.round;
  if (world.hq && dist(world.hq, crew) < tower) return false;
  const t = world.terrain;
  const most = t.heightAt(crew.x, crew.z) + over;
  for (let r = 300; r <= within; r += 200)
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const x = crew.x + Math.cos(a) * r,
        z = crew.z + Math.sin(a) * r;
      if (x > t.minX && x < t.maxX && z > t.minZ && z < t.maxZ && t.heightAt(x, z) > most) return false;
    }
  return true;
}

/** The gentlest way out from `crew` that can be flown both ways, over open ground; null if there's none. */
function wayOut(world: MillValley, ground: WildGround, crew: Point, h: (p: Point) => number, clear: (from: Point, to: Point, dir: Point) => boolean): Stretch | null {
  const O = B.out;
  let best: { s: Stretch; climb: number } | null = null;
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12;
    const dir = { x: Math.cos(a), z: Math.sin(a) };
    const from = at(crew, dir, O.from),
      to = at(crew, dir, O.from + O.length);
    const climb = Math.abs(h(to) - h(from));
    if (climb > O.length * O.steep || (best && climb >= best.climb) || !onMap(world, to) || nearHome(world, to.x, to.z, dangerCloseRules.homes)) continue;
    const points = Array.from({ length: 23 }, (_, i) => at(from, dir, i * 10));
    const top = Math.max(h(from), h(to)) + dangerCloseRules.bump;
    if (points.some((p) => h(p) > top) || points.filter((p) => ground.burnable(p.x, p.z)).length < points.length * dangerCloseRules.grassy) continue;
    if (clear(from, to, dir)) best = { s: { from, to, dir, out: { x: -dir.z, z: dir.x } }, climb };
  }
  return best?.s ?? null;
}

/** Four sides round `crew` that fit the ground there, or null. */
function siteAt(world: MillValley, ground: WildGround, crew: Point): BurnoverSite | null {
  const R = dangerCloseRules;
  if (nearHome(world, crew.x, crew.z, B.homes) || !roomRound(world, crew)) return null;
  const h = (p: Point) => ground.height(p.x, p.z);
  const clear = (from: Point, to: Point, dir: Point) => clearWay(world, ground, from, { x: -dir.x, z: -dir.z }) && clearWay(world, ground, to, dir);
  const out = wayOut(world, ground, crew, h, clear);
  if (!out) return null;
  /** The easiest line `toward` (an angle) from the crew: where it's nearest them, and its direction, clockwise round them. */
  const line = (toward: number) => {
    for (const off of B.offs)
      for (const twist of B.turns) {
        const a = toward + twist;
        const out = { x: Math.sin(a), z: -Math.cos(a) };
        const dir = { x: Math.cos(a), z: Math.sin(a) };
        const p = at(crew, out, off);
        const ends = [at(p, dir, -off), at(p, dir, off)];
        if (!clear(ends[0], ends[1], dir)) continue;
        const along = Array.from({ length: 13 }, (_, i) => at(p, dir, -120 + i * 20));
        if (along.filter((q) => ground.burnable(q.x, q.z)).length < along.length * R.grassy) continue;
        return { p, dir, out, off };
      }
    return null;
  };
  for (let k = 0; k < 6; k++) {
    const lines = [0, 1, 2, 3].map((i) => line((k * Math.PI) / 12 + (i * Math.PI) / 2));
    if (lines.some((l) => !l)) continue;
    const ls = lines as NonNullable<(typeof lines)[number]>[];
    const points = ls.map((l, i) => cross(ls[(i + 3) % 4].p, ls[(i + 3) % 4].dir, l.p, l.dir));
    if (points.some((p) => !p || !onMap(world, p) || dist(p, crew) > B.far)) continue;
    const ps = points as Point[];
    const sides = ls.map(({ dir, out, off }, i) => ({ from: ps[i], to: ps[(i + 1) % 4], dir, out, off }));
    if (sides.some((s) => dist(s.from, s.to) < B.side[0] || dist(s.from, s.to) > B.side[1])) continue;
    // From the corners themselves, where you really come in and go out.
    if (!sides.every((s) => clear(s.from, s.to, s.dir))) continue;
    const starts = [...sides.map((s, i) => [i, s] as const), ['out', out] as const].flatMap(([side, s]) =>
      [
        [s.from, s.dir],
        [s.to, { x: -s.dir.x, z: -s.dir.z }],
      ].flatMap(([from, dir]) => {
        const pose = lineUp(world, ground, from, dir, B.start);
        return pose ? [{ side, pose }] : [];
      }),
    );
    if (!starts.some((q) => q.side === 'out') || !starts.some((q) => q.side !== 'out')) continue;
    return { name: hillName(world, ground, crew), crew, sides, corners: ps.map((p) => bearing(crew, p)), out, starts };
  }
  return null;
}

/** Open hillsides a crew could be on, all over the map. */
function hilltops(world: MillValley, ground: WildGround): Point[] {
  const t = world.terrain;
  const { search, height } = dangerCloseRules;
  const spots: Point[] = [];
  for (let x = t.minX + 600; x < t.maxX - 600; x += search) for (let z = t.minZ + 600; z < t.maxZ - 600; z += search) if (t.heightAt(x, z) >= height && ground.burnable(x, z)) spots.push({ x, z });
  return spots;
}

/** Everywhere Burnover can be: a search of the whole map, for tests; the game picks one at a time. */
export function burnoverSites(world: MillValley, ground: WildGround): BurnoverSite[] {
  const out: BurnoverSite[] = [];
  for (const crew of hilltops(world, ground)) {
    if (out.some((s) => dist(s.crew, crew) < B.apart)) continue;
    const site = siteAt(world, ground, crew);
    if (site) out.push(site);
  }
  return out;
}

/** Somewhere for Burnover, by `pick` (0–1), away from where it's already been while there's anywhere else. */
export function pickBurnoverSite(world: MillValley, ground: WildGround, pick: number, flown: readonly Point[] = []): BurnoverSite | null {
  const spots = hilltops(world, ground);
  for (const fresh of [true, false])
    for (let k = 0, i = Math.floor(pick * spots.length); k < spots.length; k++, i = (i + 37) % spots.length) {
      if (fresh && flown.some((f) => dist(f, spots[i]) < B.apart)) continue;
      const site = siteAt(world, ground, spots[i]);
      if (site) return site;
    }
  return null;
}

/** The side to come in at first, where the fire's worst: the one most upwind that a pass can start at. */
export function firstSide(site: BurnoverSite, wind: Point): number {
  const sides = [...new Set(site.starts.flatMap((s) => (s.side === 'out' ? [] : [s.side])))];
  const upwind = (i: number) => -(site.sides[i].out.x * wind.x + site.sides[i].out.z * wind.z);
  return sides.sort((a, b) => upwind(b) - upwind(a) || a - b)[0];
}

export type BurnoverEnd = { won: boolean; stars: number; mistakes: number; why: 'done' | 'late' | 'hit' };

/** What was left on the clock when they were boxed in, s, and the times they'd been hit: all a run from the checkpoint needs. */
export interface Boxed {
  left: number;
  mistakes: number;
}

const compassNames = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'] as const;
const minutes = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

/** One direction the fire comes from: how near it is, m; the retardant that holds it there; and its patch burning. */
interface Front {
  dir: Point;
  /** How fast it comes, 0–1. */
  pace: number;
  at: number;
  held: number;
  key: string | null;
  lit: number;
}

export class Burnover {
  readonly crew: CrewMember[];
  readonly fire: Wildfire;
  readonly ring: Enclosure;
  phase: 'box' | 'out' | 'run' | 'shelter' = 'box';
  /** Seconds left, of the box's clock or the way out's. */
  left: number = B.clock;
  boxed: Boxed | null = null;
  mistakes = 0;
  ended: BurnoverEnd | null = null;
  /** The open side Teo's naming, or that you're heading for. */
  current: number;
  private readonly fronts: Front[];
  private readonly path: boolean[];
  private sinceHit = Infinity;
  private sheltered = 0;
  private begun = false;
  /** The clock's running: you're there. */
  private arrived = false;
  private sure = { side: -1, t: 0 };
  /** The way you were flying last step, and whether you're turning. */
  private track: number | null = null;
  private turning = false;
  /** How far through his talk-in Teo is, this run. */
  private talked = 0;
  /** This run's bursts that closed nothing: how many, how far from the crew in all, m, and since the last of any. */
  private wasted = { n: 0, off: 0, used: false, since: 0 };

  constructor(
    readonly site: BurnoverSite,
    ground: WildGround,
    fires: Fires,
    first: number,
    private readonly say: (text: string, seconds?: number) => void,
    from?: Boxed,
  ) {
    this.current = first;
    this.ring = new Enclosure(site.crew, site.corners);
    this.crew = crewNames.map((name, i) => {
      const a = (i / crewNames.length) * Math.PI * 2;
      const p = { x: site.crew.x + Math.cos(a) * (3 + (i % 3) * 2), z: site.crew.z + Math.sin(a) * (3 + (i % 3) * 2) };
      return { name, ...p, yaw: Math.PI / 2 - a, speed: 0, goal: p, down: 0, painted: false };
    });
    this.path = Array.from({ length: Math.round(B.out.length / B.out.every) + 1 }, () => false);
    this.fire = new Wildfire(fires, ground, site.crew, 1, { start: 0, wake: Infinity, chance: 0, fuel: Infinity, limit: Infinity, size: B.fire.size });
    const worst = site.sides[first].out;
    this.fronts = Array.from({ length: B.flames }, (_, k) => {
      const a = ((k + 0.5) * 2 * Math.PI) / B.flames;
      const dir = { x: Math.sin(a), z: -Math.cos(a) };
      const facing = (1 + dir.x * worst.x + dir.z * worst.z) / 2;
      return { dir, pace: B.slowest + (1 - B.slowest) * facing, at: B.fire.from, held: 0, key: null, lit: Infinity };
    });
    if (from) {
      // From the checkpoint: all the way round already, as the sides suggested.
      for (const s of site.sides) for (let d = 0; d <= dist(s.from, s.to); d += 7) this.coat(at(s.from, s.dir, d), dangerCloseRules.reach);
      this.mistakes = from.mistakes;
      for (const f of this.fronts) f.at = Math.min(f.at, f.held + B.stand);
      this.box(from);
    }
    for (const f of this.fronts) this.burn(f);
  }

  step(dt: number, plane: Dropper | null, wind: Point) {
    if (this.ended) return;
    this.sinceHit += dt;
    this.creep(dt);
    this.fire.step(dt, wind);
    for (const c of this.crew) walkCrew(c, dt, B.run, Math.atan2(-(c.x - this.site.crew.x), -(c.z - this.site.crew.z)));
    if (this.phase === 'shelter') {
      this.sheltered += dt;
      if (this.sheltered >= B.shelter) this.ended = { won: false, stars: 0, mistakes: this.mistakes, why: 'late' };
      return;
    }
    if (this.phase === 'run') {
      if (this.crew.every((c) => dist(c, this.site.crew) >= B.safe)) this.win();
      return;
    }
    if (!this.begun) this.open();
    if (plane && dist(plane, this.site.crew) <= B.arrive) this.arrived = true;
    const was = this.left;
    if (this.arrived) this.left = Math.max(0, this.left - dt);
    if (this.left === 0) return this.late();
    for (const [at, text] of B.calls) if (was > at && this.left <= at) this.radio(text, 3);
    const track = plane && Math.atan2(plane.vz, plane.vx);
    const by = track === null || this.track === null ? 0 : Math.atan2(Math.sin(track - this.track), Math.cos(track - this.track));
    this.turning = Math.abs(by) > B.turning * dt;
    this.track = track;
    if (this.phase === 'box') this.follow(dt, plane);
    this.talkIn(plane);
    this.tellWasted(dt);
  }

  private radio(text: string, seconds = 4) {
    this.say(`📻 Teo: ${text}`, seconds);
  }

  private open() {
    this.begun = true;
    if (this.phase === 'box') this.radio(`It's all round us, 122! Anything between us and the fire helps. ${this.nameSide(this.current)} side's the worst! Try ${sayHeadings(this.site.sides[this.current])}!`, 7);
    else this.radio(this.outCall(), 7);
  }

  private outCall() {
    return `We can't stay here. Cut us a way out, between the smokes! Heading ${sayHeadings(this.site.out)}!`;
  }

  private nameSide(i: number) {
    const { out } = this.site.sides[i];
    return compassNames[Math.round(turn((Math.atan2(out.x, -out.z) * 180) / Math.PI) / 45) % 8];
  }

  // The fire -------------------------------------------------------------------------

  /** The flames come in on every side, as far as retardant lets them. */
  private creep(dt: number) {
    if (!this.arrived) return;
    const speed = (B.fire.from - B.fire.to) / B.clock;
    for (const f of this.fronts) {
      if (this.phase === 'box') f.at = Math.max(B.fire.to, f.at - speed * f.pace * dt);
      else if (this.phase === 'out' && f.held) f.at = Math.max(f.held + B.stand, f.at - B.close * dt);
      if (f.held) f.at = Math.max(f.at, f.held + B.stand);
      // Cut off from the rest inside the retardant, it's out; come far enough, it burns there instead.
      if (f.held && f.lit < f.held) this.burn(f, true);
      else if (f.lit - f.at >= B.fire.step) this.burn(f);
    }
  }

  /** Moves a front's flames to where it's got to. */
  private burn(f: Front, saved = false) {
    const old = f.key;
    f.lit = f.at;
    // Held, it burns along the edge of the retardant: there, or a little farther off if that's coated too.
    for (const more of f.held ? [0, 8, 16] : [0]) {
      const p = at(this.site.crew, f.dir, f.at + more);
      if ((f.key = this.fire.kindle(p.x, p.z, f.held > 0))) break;
    }
    if (old && old !== f.key) this.fire.finish(old, saved);
  }

  // Dropping -------------------------------------------------------------------------

  /** Retardant has landed, coating `radius` m round (x, z). */
  retardant(x: number, z: number, radius: number) {
    const p = { x, z };
    const open = this.ring.closed;
    const useful = this.coat(p, radius);
    if (this.ended) return;
    this.arrived = true;
    this.wasted.since = 0;
    if (useful) this.wasted.used = true;
    else {
      this.wasted.n++;
      this.wasted.off += dist(p, this.site.crew);
    }
    const struck = paintCrew(this.crew, p, radius);
    if (struck) {
      if (this.sinceHit > dangerCloseRules.together) {
        this.mistakes++;
        if (this.mistakes >= dangerCloseRules.mistakes) {
          this.radio('Get that tanker out of my sky!');
          this.ended = { won: false, stars: 0, mistakes: this.mistakes, why: 'hit' };
          return;
        }
        this.say(paintedCall(struck), 4);
      }
      this.sinceHit = 0;
    }
    if (this.phase === 'box') this.closing(open);
    else if (this.phase === 'out' && this.opened() >= B.out.share) this.go();
  }

  /** Coats the ground there; whether it helps. */
  private coat(p: Point, radius: number) {
    const useful = this.phase === 'out' ? this.onPath(p) : this.ring.useful(p, radius);
    this.fire.coat(p.x, p.z, radius);
    this.ring.coat(p.x, p.z, radius);
    const d = dist(p, this.site.crew);
    if (d >= B.near && d <= B.far && this.phase === 'box')
      for (const f of this.fronts) {
        const away = p.x - this.site.crew.x,
          down = p.z - this.site.crew.z;
        const ahead = away * f.dir.x + down * f.dir.z;
        if (ahead > 0 && Math.abs(away * f.dir.z - down * f.dir.x) <= radius + (ahead * Math.PI) / B.flames) f.held = Math.max(f.held, ahead);
      }
    if (this.phase === 'out') this.path.forEach((_, k) => (this.path[k] ||= dist(p, this.pathPoint(k)) <= B.out.wide));
    return useful;
  }

  private pathPoint(k: number) {
    return at(this.site.out.from, this.site.out.dir, k * B.out.every);
  }

  /** Whether a drop at `p` would open more of the way out. */
  private onPath(p: Point) {
    return this.path.some((done, k) => !done && dist(p, this.pathPoint(k)) <= B.out.wide);
  }

  private opened() {
    return this.path.filter(Boolean).length / this.path.length;
  }

  /** Any sides just closed: says so, and what's next; or that's all of them. */
  private closing(before: readonly boolean[]) {
    const now = this.ring.closed;
    const i = now.findIndex((c, k) => c && !before[k]);
    if (i < 0) return;
    this.talked = 0;
    if (now.every(Boolean)) {
      this.box({ left: this.left, mistakes: this.mistakes });
      this.radio(`That's all the way round! It's holding! ${this.outCall()}`, 8);
      this.begun = true;
      return;
    }
    const left = now.filter((c) => !c).length;
    if (now[this.current]) this.current = this.worst();
    this.radio(`${this.nameSide(i)} side's closed! ${left} to go. ${this.nameSide(this.current)}'s next: try ${sayHeadings(this.site.sides[this.current])}.`, 6);
  }

  private box(boxed: Boxed) {
    this.boxed = boxed;
    this.phase = 'out';
    this.left = B.path;
    this.talked = 0;
    // The rest of the drops that closed it are still falling.
    this.wasted = { n: 0, off: 0, used: true, since: 0 };
  }

  /** The open side the flames are nearest on. */
  private worst() {
    const open = this.ring.closed.flatMap((c, i) => (c ? [] : [i]));
    const near = (i: number) => {
      const o = this.site.sides[i].out;
      const facing = this.fronts.filter((f) => f.dir.x * o.x + f.dir.z * o.z > 0.7);
      return facing.reduce((t, f) => t + f.at, 0) / facing.length;
    };
    return open.sort((a, b) => near(a) - near(b))[0];
  }

  private go() {
    this.phase = 'run';
    this.radio("That's it! That's our way out! Go, go, go!", 5);
    const { to, dir } = this.site.out;
    this.crew.forEach((c, i) => (c.goal = at(at(to, dir, -i * 4), { x: -dir.z, z: dir.x }, (i % 2) * 3 - 1.5)));
  }

  private win() {
    const { left } = this.boxed!;
    const base = left >= B.stars[0] ? 3 : left >= B.stars[1] ? 2 : 1;
    this.ended = { won: true, stars: Math.max(1, base - this.mistakes), mistakes: this.mistakes, why: 'done' };
  }

  private late() {
    this.phase = 'shelter';
    this.radio('Shelters! Shelters! Everybody down!', 4);
  }

  // The talk-in ----------------------------------------------------------------------

  /** Flying straight on from where a drop would land now: how far till it helps, if it would, how far till it's nearest them, the open side it'd do most of, and how much of the marked one. */
  private ahead(plane: Dropper) {
    const speed = Math.hypot(plane.vx, plane.vz);
    if (!plane.aim || speed < 1) return null;
    const dir = { x: plane.vx / speed, z: plane.vz / speed };
    const { aim } = plane;
    const c = this.site.crew;
    const nearest = (c.x - aim.x) * dir.x + (c.z - aim.z) * dir.z;
    const points: { p: Point; s: number }[] = [];
    for (let s = Math.max(0, nearest - B.far - 20); s <= nearest + B.far + 20; s += 8) points.push({ p: at(aim, dir, s), s });
    const helps = points.find(({ p }) => this.helps(p));
    const shares = this.phase === 'box' ? this.ring.shares(points.map((q) => q.p)) : [];
    const side = shares.reduce((m, v, i) => (v > (shares[m] ?? 0) ? i : m), -1);
    return { speed, dir, nearest, helps: helps?.s ?? null, side, share: side < 0 ? 0 : shares[side], marked: shares[this.current] ?? 0 };
  }

  private helps(p: Point) {
    return this.phase === 'out' ? this.onPath(p) : this.ring.useful(p);
  }

  /** Head for another open side for long enough, and it's the one. */
  private follow(dt: number, plane: Dropper | null) {
    const H = B.heading;
    const a = plane && this.ahead(plane);
    // On a run at the marked side already, it stays, though going straight on would finish what's left of the next one too.
    if (!a || (this.turning && a.nearest > H.close) || a.share < H.share || a.marked >= H.share || a.nearest < 0 || a.nearest > H.ahead) return void (this.sure.t = 0);
    this.sure = { side: a.side, t: this.sure.side === a.side ? this.sure.t + dt : dt };
    if (this.sure.t >= H.sure) this.current = a.side;
  }

  /** Teo talks you in by where you're really flying: whether it'll do or which way to come, ready, drop, and stop. */
  private talkIn(plane: Dropper | null) {
    const T = dangerCloseRules.talk;
    const a = plane && this.ahead(plane);
    if (!a || !plane?.aim) return;
    const line = this.phase === 'out' ? this.site.out : this.site.sides[this.current];
    const good = this.phase === 'out' ? a.helps !== null && Math.abs(a.dir.x * line.dir.x + a.dir.z * line.dir.z) > 0.95 : a.share >= B.heading.share;
    const left = (good ? a.helps! : a.nearest - B.far / 2) / a.speed;
    if (this.talked === 3) {
      // Nothing more to close on the way you're going.
      if (a.helps === null || a.helps > a.speed * T.drop * 2) {
        this.talked = 4;
        this.radio("Let go! That's it!", 2);
      }
      return;
    }
    if (left > T.steer || a.nearest < -B.far) return void (this.talked = 0);
    if (this.talked < 1 && left > T.ready) {
      if (this.turning) return;
      // Only if you're flying more or less along it.
      const cross = a.dir.x * line.dir.z - a.dir.z * line.dir.x;
      if (!good && Math.abs(cross) > Math.sin(B.along)) return;
      this.talked = 1;
      const mid = at(line.from, line.dir, dist(line.from, line.to) / 2);
      const right = (mid.x - plane.aim.x) * -a.dir.z + (mid.z - plane.aim.z) * a.dir.x;
      this.radio(good ? 'Good line. Hold it there.' : `Come ${right > 0 ? 'right' : 'left'}, ${feet(right)} feet.`, 3);
    } else if (good && this.talked < 2 && left <= T.ready && left > T.drop) {
      this.talked = 2;
      this.radio('Ready… ready…', 2.5);
    } else if (good && this.talked < 3 && left <= T.drop) {
      this.talked = 3;
      this.radio('Drop, drop, drop!', 2.5);
    }
  }

  /** A run of drops that closed nothing: why, rather than nothing said. */
  private tellWasted(dt: number) {
    const w = this.wasted;
    w.since += dt;
    if (w.since < dangerCloseRules.settle) return;
    if (w.n > 2 && !w.used) {
      const off = w.off / w.n;
      if (this.phase === 'out') this.radio("That's not on our way out. Put it between the smokes!", 5);
      else if (off > B.far) this.radio("That's too far out to help us! Closer in!", 5);
      else if (off < B.near) this.radio("That's right on top of us! Farther out!", 5);
      else this.radio("We've got plenty there! Somewhere it's still open!", 5);
    }
    this.wasted = { n: 0, off: 0, used: false, since: 0 };
  }

  /** What a drop landing at `p` now would do: fall on them, help, or neither. */
  aimAt(p: Point): 'crew' | 'line' | 'off' {
    if (this.crew.some((c) => dist(c, p) <= dangerCloseRules.reach + 6)) return 'crew';
    return (this.phase === 'box' || this.phase === 'out') && this.helps(p) ? 'line' : 'off';
  }

  // What's shown -----------------------------------------------------------------------

  /** Where the big column of smoke stands: off past the corner most downwind as you started, clear of every side. */
  column(wind: Point): Point {
    return (this.columnAt ??= this.downwindOf(wind));
  }

  private columnAt: Point | null = null;

  private downwindOf(wind: Point): Point {
    const ways = this.site.corners.map((c) => ({ x: Math.sin((c * Math.PI) / 180), z: -Math.cos((c * Math.PI) / 180) }));
    const by = ways.reduce((m, w) => (w.x * wind.x + w.z * wind.z > m.x * wind.x + m.z * wind.z ? w : m));
    return at(this.site.crew, by, B.column);
  }

  objective() {
    if (this.phase === 'run' || this.phase === 'shelter')
      return { text: this.phase === 'run' ? "Burnover · They're coming out!" : "Burnover · They're in their shelters", target: { ...this.site.crew, label: "Teo's crew" } };
    const out = this.phase === 'out';
    const s = out ? this.site.out : this.site.sides[this.current];
    const ways = sayHeadings(s);
    const closed = this.ring.closed.filter(Boolean).length;
    const opened = this.opened();
    const name = `${this.nameSide(this.current)} side`;
    return {
      text: out ? `Burnover · The way out · ${minutes(this.left)} · Fly ${ways}${opened ? ` · ${Math.round(opened * 100)}%` : ''}` : `Burnover ${closed} / 4 closed · ${minutes(this.left)} · ${name}, try ${ways}`,
      target: { ...at(s.from, s.dir, dist(s.from, s.to) / 2), label: out ? 'Way out' : name },
      headings: lineHeadings(s),
      line: [s.from, s.to] as [Point, Point],
    };
  }

  scene(): DropScene {
    const box = this.phase === 'box';
    const panels = box
      ? this.site.sides.flatMap((s) =>
          Array.from({ length: Math.floor(dist(s.from, s.to) / 20) }, (_, k) => ({ ...at(s.from, s.dir, 10 + k * 20), dir: s.dir })).filter((p) => this.ring.useful(p)),
        )
      : this.phase === 'out'
        ? this.path.flatMap((done, k) => (done || k % 2 ? [] : [{ ...this.pathPoint(k), dir: this.site.out.dir }]))
        : [];
    return {
      center: this.site.crew,
      crew: this.crew,
      clear: () => true,
      wave: this.phase === 'box' || this.phase === 'out',
      shelter: this.phase === 'shelter',
      panels,
      smoke: box ? this.site.sides.map((s) => ({ ...s.from, kind: 'orange' as const })) : this.phase === 'out' ? gates(this.site.out) : [],
    };
  }

  stop() {
    this.fire.extinguish();
  }
}
