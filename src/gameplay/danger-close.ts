// Danger Close (specs/63-fire-season.md#danger-close): laying a line of retardant from Tanker 122
// beside a hotshot crew on the ground, who talk you in. The line is three straight stretches bent
// round a fire; the crew works on the next one, jogs clear to the far side as you come in, and
// stands nearer each time. Retardant that lands on them knocks them over and paints them red.
import type { MillValley, Point } from '../world/map';
import { localityAt } from './localities';
import { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const dangerCloseRules = {
  /** Each stretch's length, m; how far each end one bends toward the fire, radians; and the line's distance from the fire's middle, m. */
  length: 220,
  bend: 0.35,
  away: 110,
  /** The fire burns within this of its middle, m, and never within `gap` m of the line. */
  fire: 75,
  gap: 25,
  /** No building within this of the line, the crew or the fire, m. */
  homes: 150,
  /** At least this share of the line and where the crew stands is open grass or scrub. */
  grassy: 0.85,
  /** On the way in and out, this far, m, nothing rises more than `grade` × the distance over the stretch's end, plus `bump` m. */
  approach: 1500,
  grade: 0.12,
  bump: 15,
  /** The start in the air: this far back along the first stretch, m; this high over it and over everything on the way, and at most so high over the line, m; its speed, m/s. */
  start: { back: 4000, over: 220, clear: 150, most: 350, speed: 80 },
  /** Places are looked for this far apart, m, at least this high, m; those taken are at least `apart` m from each other. */
  search: 150,
  height: 120,
  apart: 1200,
  /** How far from the line the crew stands at each drop, m; how far apart, m; and their jog, m/s. */
  offsets: [70, 45, 30] as const,
  spacing: 5,
  jog: 4,
  /** They start clearing the line once you're this near, m, and coming; after a drop, once you've been `turn` m off and turned back. */
  call: 5000,
  turn: 1200,
  /** On this drop (0 the first) one of them goes back, once you're cleared and this near, m; and is off again once you're this far past. */
  back: { drop: 1, near: 1200, past: 500, longest: 40 },
  /** A point of the line is checked every `every` m: coated with retardant landing within its own radius. */
  every: 10,
  /** Done at once at `full`; taken at `enough` once judged; below it you go round again, `passes` in all. */
  full: 0.9,
  enough: 0.6,
  passes: 3,
  /** A pass is judged this long after the last burst landed on the stretch, s, and this far from it, m. */
  settle: 4,
  gone: 500,
  /** People hit within this of each other, s, are one mistake; the third ends it. A painted one is down for `down` s. */
  together: 6,
  mistakes: 3,
  down: 4,
  /** The average coated for 3 stars, and 2; under `least` the line doesn't hold. */
  stars: [0.85, 0.65] as const,
  least: 0.4,
  /**
   * Teo's talk-in, by when the drop would reach the line, s: which way to come, ready, and drop
   * (and stop, as much before its end). On the line is within `on` m of it; he won't call a drop
   * from more than `wide` m off.
   */
  talk: { steer: 9, ready: 3, drop: 0.5, on: 8, wide: 25 },
  /** Retardant lands this far round where it falls, m. A burst beside the line, up to `beside` m off, is one meant for it. */
  reach: 12,
  beside: 150,
  /** Out of the tanker this long, s, ends it. */
  out: 5,
  /** The aiming ring shows within this of the fire, m. */
  aim: 2000,
};

export interface Stretch {
  from: Point;
  to: Point;
  /** The way you fly it, and the way out from the fire, unit vectors. */
  dir: Point;
  out: Point;
}

/** Put in the air there, flying at `speed`, m/s, with the power at `throttle` (cruise if it isn't given). */
export type AirStart = Point & { y: number; yaw: number; speed: number; throttle?: number };

export interface DangerSite {
  /** The named peak nearest it, for the title. */
  name: string;
  fire: Point;
  stretches: Stretch[];
  /** In the air, in line with the first stretch. */
  start: AirStart;
}

const R = dangerCloseRules;
const at = (p: Point, d: Point, s: number): Point => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** The line round a fire at `fire`, its middle stretch off along `u` (a unit vector), flown one way round or the other (`turn` ±1). */
function lineRound(fire: Point, u: Point, turn: 1 | -1): Stretch[] {
  const along = { x: -u.z * turn, z: u.x * turn };
  const bent = (a: number) => ({ x: along.x * Math.cos(a) + u.x * Math.sin(a), z: along.z * Math.cos(a) + u.z * Math.sin(a) });
  // In toward the line's height, straight across, and back in round the fire.
  const dirs = [bent(R.bend), along, bent(-R.bend)];
  const mid = at(fire, u, R.away);
  const p1 = at(mid, along, -R.length / 2),
    p2 = at(mid, along, R.length / 2);
  const ends = [at(p1, dirs[0], -R.length), p1, p2, at(p2, dirs[2], R.length)];
  return dirs.map((dir, i) => {
    const side = { x: dir.z, z: -dir.x };
    const out = side.x * u.x + side.z * u.z > 0 ? side : { x: -side.x, z: -side.z };
    return { from: ends[i], to: ends[i + 1], dir, out };
  });
}

/** Where the crew (the `i`th of them) stands clear of a stretch, `off` m out from it. */
export function standOff(s: Stretch, i: number, off: number): Point {
  const along = R.length / 2 + (i - 3.5) * R.spacing;
  return at(at(s.from, s.dir, along), s.out, off + (i % 2) * 2);
}

/** Where the `i`th of them works, on the stretch itself. */
export function workSpot(s: Stretch, i: number): Point {
  return at(s.from, s.dir, R.length * (0.2 + (i / 7) * 0.6));
}

/** How far `p` is from a stretch, m. */
export function offLine(s: Stretch, p: Point) {
  const k = Math.max(0, Math.min(R.length, (p.x - s.from.x) * s.dir.x + (p.z - s.from.z) * s.dir.z));
  return dist(p, at(s.from, s.dir, k));
}

/** The points of a stretch that count toward its coat. */
export function checkPoints(s: Stretch): Point[] {
  return Array.from({ length: Math.round(R.length / R.every) + 1 }, (_, i) => at(s.from, s.dir, i * R.every));
}

/** Hillsides a fire could start on, `search` m apart over the whole map. */
export function hillsides(world: MillValley, ground: WildGround): Point[] {
  const t = world.terrain;
  const spots: Point[] = [];
  for (let x = t.minX + 600; x < t.maxX - 600; x += R.search)
    for (let z = t.minZ + 600; z < t.maxZ - 600; z += R.search) if (t.heightAt(x, z) >= R.height) spots.push({ x, z });
  return spots.filter((p) => [0, -8, 8].every((i) => [0, -8, 8].every((j) => ground.burnable(p.x + i, p.z + j))));
}

/** Whether an airplane can fly in to `end` from (or out along) `dir`: nothing that way rises above a gentle slope, or is off the map. */
export function clearWay(world: MillValley, ground: WildGround, end: Point, dir: Point) {
  const h = ground.height(end.x, end.z);
  for (let d = 50; d <= R.approach; d += 50) {
    const p = at(end, dir, d);
    if (!onMap(world, p) || ground.height(p.x, p.z) > h + R.bump + R.grade * d) return false;
  }
  return true;
}

/** Whether `p` is on the map, well in from its edge. */
export function onMap(world: MillValley, p: Point) {
  const t = world.terrain;
  return p.x > t.minX + 100 && p.x < t.maxX - 100 && p.z > t.minZ + 100 && p.z < t.maxZ - 100;
}

/** In the air, `back` m short of `line` and in line with it, clear of the ground on the way but not so high that it's a dive; null if there's no such place. */
export function lineUp(world: MillValley, ground: WildGround, from: Point, dir: Point, start: { back: number; over: number; clear: number; most: number; speed: number; throttle?: number }): AirStart | null {
  const h = (p: Point) => ground.height(p.x, p.z);
  const p = at(from, dir, -start.back);
  if (!onMap(world, p)) return null;
  let y = h(from) + start.over;
  for (let d = 0; d <= start.back; d += 50) y = Math.max(y, h(at(from, dir, -d)) + start.clear);
  if (y > h(from) + start.most) return null;
  return { ...p, y, yaw: Math.atan2(-dir.x, -dir.z), speed: start.speed, ...(start.throttle ? { throttle: start.throttle } : {}) };
}

/** What a place is called in a title: the named peak nearest it, or where it is. */
export function hillName(world: MillValley, ground: WildGround, p: Point) {
  const peaks = world.pois.filter((q) => q.kind === 'peak' && q.name).sort((q, r) => dist(q, p) - dist(r, p));
  return peaks[0] && dist(peaks[0], p) < 2500 ? peaks[0].name : `the hills by ${localityAt(p.x, p.z, ground.height(p.x, p.z))}`;
}

/** The line round a fire at `fire`, if there's room for it and the crew, a clear way in and out for the tanker, and no building anywhere near. */
function siteAt(world: MillValley, ground: WildGround, fire: Point): DangerSite | null {
  if (nearHome(world, fire.x, fire.z, R.homes + R.fire)) return null;
  const t = world.terrain;
  const open = (p: Point) => onMap(world, p) && t.heightAt(p.x, p.z) > world.waterLevel + 2 && !nearHome(world, p.x, p.z, R.homes);
  const h = (p: Point) => ground.height(p.x, p.z);
  for (let k = 0; k < 16; k++)
    for (const turn of [1, -1] as const) {
      const a = (k * Math.PI) / 8;
      const stretches = lineRound(fire, { x: Math.cos(a), z: Math.sin(a) }, turn);
      const fits = stretches.every((s, i) => {
        // As even as a hillside gets: room to fly along it, and for the crew beside it.
        const h0 = h(s.from),
          h1 = h(s.to);
        if (Math.abs(h1 - h0) > R.length * 0.15) return false;
        if (!checkPoints(s).every((p) => open(p) && h(p) <= Math.max(h0, h1) + R.bump)) return false;
        for (let n = 0; n < 8; n++) {
          const p = standOff(s, n, R.offsets[i]);
          if (!open(p) || Math.abs(h(p) - (h0 + h1) / 2) > 45) return false;
        }
        // Out on open grass and scrub, not under trees, so you can see it all from the air.
        const all = [...checkPoints(s), ...crewNames.map((_, n) => standOff(s, n, R.offsets[i]))];
        if (all.filter((p) => ground.burnable(p.x, p.z)).length < all.length * R.grassy) return false;
        return clearWay(world, ground, s.from, { x: -s.dir.x, z: -s.dir.z }) && clearWay(world, ground, s.to, s.dir);
      });
      if (!fits) continue;
      const start = lineUp(world, ground, stretches[0].from, stretches[0].dir, R.start);
      if (!start) continue;
      return { name: hillName(world, ground, fire), fire, stretches, start };
    }
  return null;
}

/** Everywhere Danger Close can be. A search of the whole map: for tests; the game picks one at a time. */
export function dangerCloseSites(world: MillValley, ground: WildGround): DangerSite[] {
  const out: DangerSite[] = [];
  for (const fire of hillsides(world, ground)) {
    if (out.some((s) => dist(s.fire, fire) < R.apart)) continue;
    const site = siteAt(world, ground, fire);
    if (site) out.push(site);
  }
  return out;
}

/** Somewhere for Danger Close, by `pick` (0–1), away from where it's already been (`flown`) while there's anywhere else; or the nearest to `near`. */
export function pickDangerSite(world: MillValley, ground: WildGround, pick: number, flown: readonly Point[] = [], near?: Point): DangerSite | null {
  const spots = hillsides(world, ground);
  if (near) {
    for (const p of spots.sort((a, b) => dist(a, near) - dist(b, near))) {
      const site = siteAt(world, ground, p);
      if (site) return site;
    }
    return null;
  }
  for (const fresh of [true, false])
    // A stride that lands all over the map before it comes back to the same hill.
    for (let k = 0, i = Math.floor(pick * spots.length); k < spots.length; k++, i = (i + 37) % spots.length) {
      if (fresh && flown.some((f) => dist(f, spots[i]) < R.apart)) continue;
      const site = siteAt(world, ground, spots[i]);
      if (site) return site;
    }
  return null;
}

/** The hotshots (specs/63-fire-season.md#the-people): Superintendent Tran first. */
export const crewNames = ['Teo', 'Pike', 'Marlow', 'Ines', 'Cruz', 'Bird', 'Wells', 'Juno'] as const;

/** The two ways to fly a stretch, compass headings, 0–360°: orange to blue, and back. */
export function lineHeadings(s: Pick<Stretch, 'dir'>): [number, number] {
  const h = ((Math.atan2(s.dir.x, -s.dir.z) * 180) / Math.PI + 360) % 360;
  return [h, (h + 180) % 360];
}

/** A line's two headings as Teo says them, to the nearest 5°: "060 or 240". */
export const sayHeadings = (s: Pick<Stretch, 'dir'>) =>
  lineHeadings(s)
    .map((h) => String((Math.round(h / 5) * 5) % 360 || 360).padStart(3, '0'))
    .join(' or ');

/** A distance as Teo calls it, to the nearest 50 feet and never none. */
export const feet = (m: number) => Math.max(50, Math.round((Math.abs(m) * 3.281) / 50) * 50);

export interface CrewMember extends Point {
  name: (typeof crewNames)[number] | 'Hollis';
  yaw: number;
  speed: number;
  /** Where they're going. */
  goal: Point;
  /** Knocked over: seconds till they're up; and painted red for the rest of the run. */
  down: number;
  painted: boolean;
}

/** The tanker, as Danger Close needs it: where, its velocity, and where a drop let go now would land. */
export interface Dropper extends Point {
  vx: number;
  vz: number;
  aim?: Point | null;
}

/** One of the crew's next `dt` s: on the ground if they've been hit, else toward their goal at `pace` m/s, and there, turned to `watch` (a yaw). */
export function walkCrew(c: CrewMember, dt: number, pace: number, watch: number) {
  c.speed = 0;
  if (c.down > 0) {
    c.down = Math.max(0, c.down - dt);
    return;
  }
  const d = dist(c, c.goal);
  if (d < 0.3) {
    c.yaw = watch;
    return;
  }
  const step = Math.min(d, pace * dt);
  c.yaw = Math.atan2(-(c.goal.x - c.x), -(c.goal.z - c.z));
  c.x += ((c.goal.x - c.x) / d) * step;
  c.z += ((c.goal.z - c.z) / d) * step;
  c.speed = pace;
}

/** Retardant has landed at `p`: anyone within `radius` m goes down, painted. Who Teo shouts about, or null if it hit nobody. */
export function paintCrew(crew: CrewMember[], p: Point, radius: number): CrewMember | null {
  const struck = crew.filter((c) => dist(c, p) <= radius && c.down <= 0);
  if (!struck.length) return null;
  const fresh = struck.find((c) => !c.painted) ?? struck[0];
  for (const c of struck) {
    c.down = R.down;
    c.painted = true;
  }
  return fresh;
}

export const paintedCall = (who: CrewMember) => (who.name === 'Teo' ? '📻 Teo: Hey! You just painted ME!' : `📻 Teo: Hey! You just painted ${who.name}! Watch the crew!`);

/** What's on the ground to draw, for Danger Close and Burnover alike. */
export interface DropScene {
  /** Where it all is. */
  center: Point;
  /** Each by their place in `crewNames`, null for one who isn't out there; with `y` while they're up under a parachute (or, `state` 'falling', before it opens). */
  crew: readonly ((CrewMember & { y?: number; state?: string; aboard?: Point & { yaw: number } }) | null)[];
  /** The airplane's hold with people in it (those with `aboard`, in her own frame): the loadmaster, and the jump light. */
  hold?: { mate: Point & { yaw: number; wave: boolean }; lamp: 'red' | 'green' };
  /** Whether each is clear of where you're to drop. */
  clear: (c: CrewMember) => boolean;
  /** You're among them, with no need of a marker over each (Smokejumpers). */
  unmarked?: boolean;
  /** Teo waves you in; and they're all under their fire shelters. */
  wave: boolean;
  /** All of them cheer, once they've stopped walking. */
  cheer?: boolean;
  shelter: boolean;
  /** The panels still to coat (or, `small`, to light), and the way each lies. */
  small?: boolean;
  panels: (Point & { dir: Point })[];
  /** Columns of marker smoke, up to four; or First Smoke's, gray and white. */
  smoke: (Point & { kind: 'orange' | 'blue' | 'gray' | 'white' })[];
}

/** How far either side of a line the two columns of a gate stand, m. */
const gate = 22;

/** The four columns at a line's two gates: orange at its start, blue at its end. */
export const gates = (s: Stretch): DropScene['smoke'] =>
  ([['from', 'orange'], ['to', 'blue']] as const).flatMap(([end, kind]) => [-gate, gate].map((side) => ({ ...at(s[end], s.out, side), kind })));

export type DangerEnd = { won: boolean; stars: number; share: number; mistakes: number; why: 'done' | 'thin' | 'hit' };

export class DangerClose {
  readonly crew: CrewMember[];
  readonly fire: Wildfire;
  /** Which drop you're on (0–2); 3 once they're all done. */
  drop = 0;
  /** Whether you may drop now. */
  cleared = false;
  mistakes = 0;
  /** How much of each stretch is coated, its points in order. */
  readonly coat: boolean[][];
  ended: DangerEnd | null = null;
  private pass = 0;
  /** Seconds since the last burst on this stretch this pass; null before one. */
  private since: number | null = null;
  private sinceHit = Infinity;
  /** Pike's run back for her saw: not yet, on now (its seconds), or over. */
  private saw: 'later' | 'over' | { t: number; nearest: number } = 'later';
  private told = '';
  /** This drop: you've been far enough off to come round; and you're on your way in, so they're coming off the line. */
  private gone = true;
  private coming = false;
  /** How far through his talk-in Teo is, this run: which way, ready, drop, stop. */
  private talked = 0;
  /** Which way you last flew along the line: 1 from orange to blue, −1 from blue to orange. */
  private way: 1 | -1 = 1;
  /** Which end its marker stands at: the one you'd next come in at. */
  private end: 'from' | 'to' = 'from';
  /** This run's bursts beside the line: how many, and how far right of it they fell in all, m. */
  private bursts = { n: 0, side: 0 };

  constructor(
    readonly site: DangerSite,
    ground: WildGround,
    fires: Fires,
    seed: number,
    private readonly say: (text: string, seconds?: number) => void,
  ) {
    const s = site.stretches[0];
    this.crew = crewNames.map((name, i) => {
      const p = workSpot(s, i);
      return { name, ...p, yaw: Math.atan2(-s.out.x, -s.out.z), speed: 0, goal: p, down: 0, painted: false };
    });
    this.coat = site.stretches.map((q) => checkPoints(q).map(() => false));
    // On its own side of the line, and it doesn't burn itself out or get away.
    const near = (x: number, z: number) => dist(site.fire, { x, z }) <= R.fire && site.stretches.every((q) => offLine(q, { x, z }) >= R.gap);
    this.fire = new Wildfire(fires, { burnable: (x, z) => near(x, z) && ground.burnable(x, z), height: ground.height }, site.fire, seed, { start: 9, wake: Infinity, chance: 0.1, fuel: Infinity });
  }

  get stretch() {
    return this.site.stretches[Math.min(this.drop, this.site.stretches.length - 1)];
  }

  /** How much of stretch `i` is coated, 0–1. */
  share(i: number) {
    const c = this.coat[i];
    return c.filter(Boolean).length / c.length;
  }

  private wideBy() {
    const side = this.bursts.side / this.bursts.n;
    return `${feet(side)} feet ${side > 0 ? 'right' : 'left'}`;
  }

  private radio(text: string, seconds = 4, again = false) {
    // Not the same call twice running.
    if (text === this.told && !again) return;
    this.told = text;
    this.say(`📻 Teo: ${text}`, seconds);
  }

  step(dt: number, plane: Dropper | null, wind: Point) {
    if (this.ended) return;
    this.fire.step(dt, wind);
    this.sinceHit += dt;
    if (this.since !== null) this.since += dt;
    const s = this.stretch;
    const mid = at(s.from, s.dir, R.length / 2);
    const away = plane ? dist(plane, mid) : Infinity;
    this.sendCrew(dt, plane, away, mid);
    const watch = Math.atan2(this.stretch.out.x, this.stretch.out.z);
    for (const c of this.crew) walkCrew(c, dt, R.jog, watch);
    this.call();
    this.talkIn(plane);
    if (plane) {
      const { along } = this.onLine(plane);
      if (along < 0) this.end = 'from';
      else if (along > R.length) this.end = 'to';
    }
    // Every burst wide of it: say so, rather than nothing, and it doesn't count as a pass.
    if (this.since === null && this.bursts.n > 0 && away > R.length / 2 + R.gone) {
      if (this.bursts.n > 2) this.radio(`That went wide, ${this.wideBy()} of the line. Put it between the smokes.`, 5, true);
      this.bursts = { n: 0, side: 0 };
    }
    if (this.since !== null && this.since >= R.settle && away > R.length / 2 + R.gone) this.judge();
  }

  /** Where everyone should be: on the stretch until you're near, then clear of it, with Pike going back once. */
  private sendCrew(dt: number, plane: Dropper | null, away: number, mid: Point) {
    const s = this.stretch;
    const off = R.offsets[Math.min(this.drop, R.offsets.length - 1)];
    const toward = plane !== null && (mid.x - plane.x) * plane.vx + (mid.z - plane.z) * plane.vz > 0;
    if (away > R.turn) this.gone = true;
    if (this.gone && toward && away <= R.call) this.coming = true;
    this.crew.forEach((c, i) => (c.goal = this.coming ? standOff(s, i, off) : workSpot(s, i)));
    const b = R.back;
    if (this.drop !== b.drop || this.saw === 'over') return;
    // Pike (the second) runs back for her saw as you run in, flying toward them and cleared.
    if (this.saw === 'later') {
      if (!this.cleared || !toward || away > b.near || this.since !== null) return;
      this.saw = { t: 0, nearest: away };
    }
    const saw = this.saw;
    saw.t += dt;
    saw.nearest = Math.min(saw.nearest, away);
    this.crew[1].goal = at(s.from, s.dir, R.length / 2);
    // Gone by (or long enough): she has it, and she's off the line again.
    if ((away > saw.nearest + b.past && saw.t > 3) || saw.t > b.longest) this.saw = 'over';
  }

  /** What Teo says as things change, and whether you're cleared. */
  private call() {
    const off = R.offsets[this.drop];
    const was = this.cleared;
    const pike = typeof this.saw === 'object';
    this.cleared = this.coming && !pike && this.crew.every((c) => offLine(this.stretch, c) >= off - 3);
    if (pike && was) return this.radio("Go around! Go around! Pike's gone back for her saw!", 5);
    const way = `Heading ${this.fly()}, between the smokes. Cleared to drop!`;
    if (this.cleared && !was) return this.radio(this.drop === 2 ? `Line's clear, and we're close this time, 100 feet. ${way}` : `Line's clear. ${way}`, 6);
    if (!this.cleared && this.coming && this.told === '') this.radio("Tanker 122, we've got you in sight. Hold your drop, we're coming off the line.", 5);
  }

  /** Teo talks you in, from either end, by where the drop would land now: which way to come, ready, drop, and stop. */
  private talkIn(plane: Dropper | null) {
    const T = R.talk;
    const s = this.stretch;
    const speed = plane ? Math.hypot(plane.vx, plane.vz) : 0;
    const v = plane ? plane.vx * s.dir.x + plane.vz * s.dir.z : 0;
    // Which way along the line you're flying, for which side of it is your left.
    if (v) this.way = v < 0 ? -1 : 1;
    if (!plane?.aim || !this.cleared || speed < 1 || Math.abs(v) < 0.9 * speed) return;
    const spot = this.onLine(plane.aim);
    // From the end you come in at.
    const along = this.way > 0 ? spot.along : R.length - spot.along;
    const left = -along / Math.abs(v);
    if (left > T.steer) {
      this.talked = 0;
      return;
    }
    const wide = Math.abs(spot.side) > T.wide;
    if (this.talked < 1 && left > T.ready) {
      this.talked = 1;
      this.radio(Math.abs(spot.side) <= T.on ? 'Lined up. Hold it there.' : `Come ${spot.side > 0 ? 'left' : 'right'}, ${feet(spot.side)} feet.`, 3);
    } else if (this.talked < 2 && left <= T.ready && left > T.drop && !wide) {
      this.talked = 2;
      this.radio('Ready… ready…', 2.5);
    } else if (this.talked < 3 && left <= T.drop && along < R.length / 2 && !wide) {
      this.talked = 3;
      this.radio('Drop, drop, drop!', 2.5);
    } else if (this.talked === 3 && (R.length - along) / Math.abs(v) <= T.drop) {
      this.talked = 4;
      this.radio("That's the end! Let go!", 2);
    }
  }

  /** How far along the stretch `p` is from its orange end, and how far to the right of it the way you last flew it, m. */
  private onLine(p: Point) {
    const { from, dir } = this.stretch;
    const x = p.x - from.x,
      z = p.z - from.z;
    return { along: x * dir.x + z * dir.z, side: (z * dir.x - x * dir.z) * this.way };
  }

  /** What a drop landing at `p` now would do: fall on the crew (or on the line before they're clear of it), coat the line, or neither. */
  aimAt(p: Point): 'crew' | 'line' | 'off' {
    if (this.crew.some((c) => dist(c, p) <= R.reach)) return 'crew';
    const { along, side } = this.onLine(p);
    if (Math.abs(side) > R.talk.on || along < -R.talk.on || along > R.length + R.talk.on) return 'off';
    return this.cleared ? 'line' : 'crew';
  }

  /** Retardant has landed, coating `radius` m round (x, z). */
  retardant(x: number, z: number, radius: number) {
    this.fire.coat(x, z, radius);
    if (this.ended || this.drop >= this.site.stretches.length) return;
    const p = { x, z };
    const { along, side } = this.onLine(p);
    if (this.gone && along > -radius && along < R.length + radius && Math.abs(side) <= R.beside) {
      this.bursts.n++;
      this.bursts.side += side;
    }
    // It all counts, whichever stretch it's on.
    this.site.stretches.forEach((s, i) => {
      let hit = false;
      checkPoints(s).forEach((q, k) => {
        if (dist(q, p) <= radius) hit = this.coat[i][k] = true;
      });
      // What runs on from the stretch before isn't a pass at this one: only once you've come round.
      if (hit && i === this.drop && this.gone) this.since = 0;
    });
    const struck = paintCrew(this.crew, p, radius);
    if (struck) {
      if (this.sinceHit > R.together) {
        this.mistakes++;
        if (this.mistakes >= R.mistakes) {
          this.say('📻 Teo: Get that tanker out of my sky!', 4);
          this.ended = { won: false, stars: 0, share: this.average(), mistakes: this.mistakes, why: 'hit' };
          return;
        }
        this.say(paintedCall(struck), 4);
      }
      this.sinceHit = 0;
    }
    if (this.share(this.drop) >= R.full) this.finish();
  }

  private average() {
    return this.coat.reduce((t, _, i) => t + this.share(i), 0) / this.coat.length;
  }

  /** A pass is over: taken, or round again. */
  private judge() {
    this.since = null;
    this.pass++;
    if (this.share(this.drop) >= R.enough || this.pass >= R.passes) return this.finish();
    const off = this.bursts.n && Math.abs(this.bursts.side / this.bursts.n) > R.talk.on ? `, ${this.wideBy()}` : '';
    this.bursts = { n: 0, side: 0 };
    this.radio(`That's thin, only ${Math.round(this.share(this.drop) * 100)}%${off}. Come around, either way, and fill it in.`, 5);
  }

  /** On to the next stretch, or the end. */
  private finish() {
    const share = this.share(this.drop);
    this.drop++;
    this.pass = 0;
    this.since = null;
    this.cleared = this.coming = this.gone = false;
    this.talked = 0;
    this.bursts = { n: 0, side: 0 };
    if (this.drop < this.site.stretches.length) {
      this.radio(`${share >= R.full ? 'Right on the line!' : share >= R.enough ? "That'll hold." : "We'll make it work."} Next one's heading ${this.fly()}. Come around.`, 6);
      return;
    }
    const total = this.average();
    if (total < R.least) {
      this.ended = { won: false, stars: 0, share: total, mistakes: this.mistakes, why: 'thin' };
      return;
    }
    const base = total >= R.stars[0] ? 3 : total >= R.stars[1] ? 2 : 1;
    this.ended = { won: true, stars: Math.max(1, base - this.mistakes), share: total, mistakes: this.mistakes, why: 'done' };
  }

  /** The stretch's two headings as Teo says them: "060 or 240". */
  private fly() {
    return sayHeadings(this.stretch);
  }

  /** The HUD's line; its marker, in the middle of the gate you'd next come in by; and the headings and the line itself for the compass and the maps. */
  objective() {
    const n = Math.min(this.drop, this.site.stretches.length - 1);
    const done = this.share(n);
    const s = this.stretch;
    const what = this.cleared ? `CLEARED, fly ${this.fly()}` : 'HOLD, crew on the line';
    const end = s[this.end];
    return {
      text: `Danger Close ${n + 1} / ${this.site.stretches.length} · ${what}${done > 0 ? ` · ${Math.round(done * 100)}%` : ''}`,
      target: { x: end.x, z: end.z, label: this.end === 'from' ? 'Orange smoke' : 'Blue smoke' },
      headings: lineHeadings(s),
      line: [s.from, s.to] as [Point, Point],
    };
  }

  scene(): DropScene {
    const s = this.stretch;
    const n = Math.min(this.drop, this.site.stretches.length - 1);
    const off = R.offsets[n];
    return {
      center: this.site.fire,
      crew: this.crew,
      clear: (c) => offLine(s, c) >= off - 3,
      wave: this.cleared,
      shelter: false,
      panels: checkPoints(s).flatMap((p, k) => (k % 2 === 0 && !this.coat[n][k] ? [{ ...p, dir: s.dir }] : [])),
      smoke: gates(s),
    };
  }

  stop() {
    this.fire.extinguish();
  }
}
