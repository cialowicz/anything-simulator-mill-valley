// Red Flag Day (specs/63-fire-season.md#red-flag-day): six lightning fires over the hills and one
// tanker. Each grows until it gets away, at its own pace by what's burning, so it's all in which
// you go for first. Retardant counts for whatever flames it lands by, flown at any angle.
import { Cover, type MillValley, type Point } from '../world/map';
import { Forest } from '../world/trees';
import { clearWay, feet, hillsides, lineUp, onMap, sayHeadings, type AirStart, type Dropper, type Stretch } from './danger-close';
import { localityAt } from './localities';
import type { FireMark, FireObjective, FireRun, FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { Wildfire, wildfireRules, type WildGround } from './wildfire';
import { nearHome, wildGround } from './wildfire-map';

export type Fuel = 'grass' | 'brush' | 'timber';

export const redFlagRules = {
  fires: 6,
  /** When each is called in, s: three at first. */
  calls: [0, 0, 0, 40, 85, 130] as const,
  /** Fires are this far apart at least, and all within `within` of the first, m. */
  apart: 1200,
  within: 3600,
  /** No building within this of a fire, m; and homes are near with one within `near`. */
  homes: 150,
  near: 500,
  /** At most this many fires by homes. */
  most: 3,
  /** Trees within 40 m that make it brush, and timber. */
  wooded: [14, 45] as const,
  /** How far off Vindicators Viewtower, 250 m tall. */
  tower: 1500,
  /** Patches it starts with, and how many burning at once get away; left alone, this long after it starts, s, by what's burning. */
  start: 9,
  away: 45,
  pace: { grass: 150, brush: 225, timber: 300 } satisfies Record<Fuel, number>,
  /** A burst puts out flames within this many times the ground it coats. */
  reach: 1.5,
  /** After a drop, this few patches or fewer are the engines' to mop up. */
  mop: 3,
  /** With retardant all round it, s without spreading, and it's contained: that counts as out. */
  held: 10,
  /** A fire with homes near counts this many times. */
  worth: 2,
  /** The share put out for 3 stars, 2 and 1. */
  stars: [0.85, 0.6, 0.4] as const,
  /** In the air: this far short of the first, m; this high over it, and over the ground on the way; at most so high over it; and how fast, m/s. */
  begin: { back: 3500, over: 260, clear: 160, most: 450, speed: 80 },
  /** Straight at one, within `ahead` m and `aim` radians, for `sure` s: that's the one you're heading for. */
  heading: { ahead: 7000, aim: 0.35, sure: 1.2 },
  turning: 0.04,
  /** A pass is over once this long after its last burst, s, and this far off, m. */
  settle: 3,
  gone: 400,
  /** Vega's calls on the way in, by when the drop would reach the flames, s; she lines you up from `wide` m off. */
  talk: { steer: 9, ready: 3, drop: 0.5, wide: 350 },
  /** She warns of one about to get away at this, s. */
  warn: 30,
  /** Its flames are drawn this many times a wildfire's usual size. */
  size: 1.6,
};

const R = redFlagRules;
const at = (p: Point, d: Point, s: number): Point => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

/** One of the day's fires: where, what it's called, what's burning, and the easiest way to fly over it. */
export interface Start extends Point {
  name: string;
  fuel: Fuel;
  homes: boolean;
  line: Pick<Stretch, 'from' | 'to' | 'dir'>;
}

export interface RedFlagSite {
  fires: Start[];
  /** In the air, in line with the first. */
  start: AirStart;
}

const forests = new WeakMap<MillValley, Forest>();

/** What burns round `p`, within 40 m: timber under thick trees, brush with some or where it's mostly scrub, else grass. */
function fuelAt(world: MillValley, p: Point): Fuel {
  let forest = forests.get(world);
  if (!forest) forests.set(world, (forest = new Forest(world)));
  let trees = 0;
  for (const _ of forest.within(p.x - 40, p.z - 40, p.x + 40, p.z + 40)) if (++trees >= R.wooded[1]) return 'timber';
  let scrub = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((world.terrain.coverAt(p.x + i * 20, p.z + j * 20) & 15) === Cover.scrub) scrub++;
  return scrub >= 10 || trees >= R.wooded[0] ? 'brush' : 'grass';
}

/** The easiest way to fly over `p`, with a clear way in and out both ways; null if there's none. */
function lineOver(world: MillValley, ground: WildGround, p: Point): Start['line'] | null {
  let best: { line: Start['line']; climb: number } | null = null;
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 12;
    const dir = { x: Math.cos(a), z: Math.sin(a) };
    const from = at(p, dir, -80),
      to = at(p, dir, 80);
    const climb = Math.abs(ground.height(to.x, to.z) - ground.height(from.x, from.z));
    if ((best && climb >= best.climb) || climb > 60) continue;
    if (clearWay(world, ground, from, { x: -dir.x, z: -dir.z }) && clearWay(world, ground, to, dir)) best = { line: { from, to, dir }, climb };
  }
  return best?.line ?? null;
}

/** Whether a fire at `p` has the ground to get away on: most of what's round it burns. */
function room(ground: WildGround, p: Point) {
  let n = 0;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (ground.burnable(p.x + i * wildfireRules.cell, p.z + j * wildfireRules.cell)) n++;
  return n >= 70;
}

/** A name for each of `spots` that none of the others has, or null: the peak nearest it, then the country round it, the trail by it, or which side of a peak it's on. */
function names(world: MillValley, ground: WildGround, spots: readonly Point[]): string[] | null {
  const peaks = world.pois.filter((q) => q.kind === 'peak' && q.name);
  const used = new Set<string>();
  const out: string[] = [];
  for (const p of spots) {
    const near = peaks.map((q) => ({ q, d: dist(q, p) })).filter(({ d }) => d < 2200).sort((a, b) => a.d - b.d);
    const side = (q: Point) => ['East', 'South', 'West', 'North'][(Math.round(Math.atan2(p.z - q.z, p.x - q.x) / (Math.PI / 2)) + 4) % 4];
    const area = localityAt(p.x, p.z, ground.height(p.x, p.z));
    // "Mount Tamalpais West Point" is a lot to say on the radio.
    const peak = (q: { name: string }) => q.name.replace(/^Mount Tamalpais /, '');
    // Named for the country it's in, unless that's no more than "Marin" or the whole mountain.
    const country = area === 'Marin' || area.startsWith('Mt. Tamalpais') ? [] : [/Ridge|Headlands|Hill|Point/.test(area) ? area : `${area} Ridge`];
    const trail = world.nameNear(p.x, p.z, 350);
    const choices = [...near.map(({ q }) => peak(q)), ...country, ...(trail ? [trail] : []), ...near.map(({ q }) => `${side(q)} of ${peak(q)}`)];
    const name = choices.find((c) => !used.has(c));
    if (!name) return null;
    used.add(name);
    out.push(name);
  }
  return out;
}

/** A number 0–1 for `i`, the same each time. */
const mix = (i: number, k: number) => {
  let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function nearCircuit(world: MillValley, p: Point) {
  return world.lagunitas?.lap.points.some(q => Math.abs(p.x - q.x) < R.homes && dist(p, q) < R.homes);
}

type Spot = Omit<Start, 'name'>;

/** The spots a fire can be on, worked out as they're asked about. */
class Spots {
  private readonly known = new Map<number, Spot | null>();
  constructor(
    private readonly world: MillValley,
    private readonly ground: WildGround,
    readonly all: readonly Point[],
  ) {}

  get(i: number): Spot | null {
    let s = this.known.get(i);
    if (s !== undefined) return s;
    const { world, ground } = this;
    const p = this.all[i];
    const ok = !nearCircuit(world, p) && ground.burnable(p.x, p.z) && onMap(world, p) && (!world.hq || dist(world.hq, p) >= R.tower) && !nearHome(world, p.x, p.z, R.homes) && room(ground, p);
    const line = ok ? lineOver(world, ground, p) : null;
    s = line ? { x: p.x, z: p.z, fuel: fuelAt(world, p), homes: nearHome(world, p.x, p.z, R.near), line } : null;
    this.known.set(i, s);
    return s;
  }
}

/** Six fires round spot `first`, some by homes and some not, on more than one kind of ground; or null. */
function siteAt(world: MillValley, ground: WildGround, spots: Spots, first: number): RedFlagSite | null {
  const one = spots.get(first);
  if (!one) return null;
  const start = [one.line.dir, { x: -one.line.dir.x, z: -one.line.dir.z }].map((dir) => lineUp(world, ground, at(one, dir, -80), dir, R.begin)).find((s) => s);
  if (!start) return null;
  const chosen: Spot[] = [one];
  const round = spots.all.map((p, i) => ({ i, d: dist(p, one) })).filter(({ i, d }) => i !== first && d <= R.within).sort((a, b) => mix(a.i, first) - mix(b.i, first));
  // What it still needs comes first, then anything that fits.
  const wants: ((s: Spot) => boolean)[] = [
    (s) => s.homes !== one.homes,
    (s) => s.fuel === 'grass',
    (s) => s.fuel !== 'grass',
    () => true,
  ];
  for (const want of wants)
    for (const { i } of round) {
      if (chosen.length >= R.fires || (want !== wants[3] && chosen.some(want))) break;
      if (chosen.some((c) => dist(c, spots.all[i]) < R.apart)) continue;
      const s = spots.get(i);
      if (s && want(s) && !(s.homes && chosen.filter((c) => c.homes).length >= R.most)) chosen.push(s);
    }
  if (chosen.length < R.fires || !wants.every((want) => chosen.some(want))) return null;
  const called = names(world, ground, chosen);
  if (!called) return null;
  return { fires: chosen.map((s, i) => ({ ...s, name: called[i] })), start };
}

// The hillside indices seed the other five calls. Keep the original survey
// order when adding the circuit, then validate each site on today's ground.
function survey(world: MillValley, ground: WildGround) {
  if (!world.lagunitas) return hillsides(world, ground);
  const places = hillsides(world, wildGround(world, 'survey'));
  // Move a displaced call to the nearest surveyed hillside outside the
  // spectator buffer. The usual spacing checks still apply to that point.
  const spots = new Spots(world, ground, places);
  const displaced = places.map(p => nearCircuit(world, p));
  return places.map((p, i) => {
    if (!displaced[i]) return p;
    const nearest = places.map((q, j) => ({ j, d: dist(p, q) })).filter(o => !displaced[o.j]).sort((a, b) => a.d - b.d);
    const replacement = nearest.find(o => spots.get(o.j));
    return replacement ? places[replacement.j] : p;
  });
}

/** Everywhere Red Flag Day can be: for tests; the game picks one at a time. */
export function redFlagSites(world: MillValley, ground: WildGround): RedFlagSite[] {
  const places = survey(world, ground);
  const spots = new Spots(world, ground, places);
  const out: RedFlagSite[] = [];
  places.forEach((p, i) => {
    if (out.some((s) => dist(s.fires[0], p) < R.apart)) return;
    const site = siteAt(world, ground, spots, i);
    if (site) out.push(site);
  });
  return out;
}

/** Six fires, by `pick` (0–1), starting away from where it's started before while there's anywhere else. */
export function pickRedFlagSite(world: MillValley, ground: WildGround, pick: number, flown: readonly Point[] = []): RedFlagSite | null {
  const places = survey(world, ground);
  const spots = new Spots(world, ground, places);
  for (const fresh of [true, false])
    for (let k = 0, i = Math.floor(pick * places.length); k < places.length; k++, i = (i + 37) % places.length) {
      if (fresh && flown.some((f) => dist(f, places[i]) < R.apart)) continue;
      const site = siteAt(world, ground, spots, i);
      if (site) return site;
    }
  return null;
}

export type BlazeState = 'later' | 'burning' | 'out' | 'away';

/** One of the fires, as it goes. */
export interface Blaze {
  start: Start;
  fire: Wildfire | null;
  state: BlazeState;
  /** New patches due, the last of them in part. */
  due: number;
  /** How long it's had nowhere to spread, s. */
  held: number;
  warned: boolean;
}

export interface RedFlagEnd extends FireRunEnd {
  out: number;
}

export class RedFlag implements FireRun {
  readonly name = 'Red Flag Day';
  readonly tanker = true;
  readonly blazes: Blaze[];
  /** The one you're heading for, or the most pressing. */
  current = 0;
  ended: RedFlagEnd | null = null;
  private time = 0;
  /** Which you've been pointing at, and for how long, s; and whether it's your choice. */
  private pointed = { i: -1, t: 0 };
  private chosen = false;
  private yaw: number | null = null;
  private turn = 0;
  private talked = 0;
  /** This pass: the fire dropped on, and how long since, s. */
  private pass: { i: number; since: number } | null = null;

  constructor(
    readonly site: RedFlagSite,
    private readonly ground: WildGround,
    private readonly fires: Fires,
    private readonly seed: number,
    private readonly say: (text: string, seconds?: number) => void,
  ) {
    this.blazes = site.fires.map((start) => ({ start, fire: null, state: 'later', due: 0, held: 0, warned: false }));
  }

  private radio(text: string, seconds = 5) {
    this.say(`📻 Vega: ${text}`, seconds);
  }

  private count(state: BlazeState) {
    return this.blazes.filter((b) => b.state === state).length;
  }

  /** How fast a blaze spreads: new patches a second for each one burning. */
  private rate(b: Blaze) {
    return Math.log(R.away / R.start) / R.pace[b.start.fuel];
  }

  /** How long until it gets away, left alone, s. */
  left(b: Blaze) {
    const n = b.fire?.burning.length ?? 0;
    return n ? Math.max(0, Math.log(R.away / (n + Math.min(1, b.due))) / this.rate(b)) : Infinity;
  }

  step(dt: number, plane: Dropper | null, wind: Point) {
    if (this.ended) return;
    const first = this.time === 0;
    this.time += dt;
    const fresh: Blaze[] = [];
    this.blazes.forEach((b, i) => {
      if (b.state === 'later' && this.time >= R.calls[i]) {
        b.state = 'burning';
        b.fire = new Wildfire(this.fires, this.ground, b.start, this.seed + i * 7919, { start: 9, wake: Infinity, chance: 0, fuel: Infinity, size: R.size });
        fresh.push(b);
      }
      if (b.state === 'burning') this.grow(b, dt, wind);
      else b.fire?.step(0, wind);
    });
    if (first) this.radio(`Three fires, and more lightning on the way. Closest is ${this.blazes[0].start.name}. You pick, 122: the ones by homes, and the grass, that's what runs.`, 8);
    else for (const b of fresh) this.radio(`New start! ${this.describe(b.start)}`, 6);
    this.choose(dt, plane);
    if (this.pass) {
      this.pass.since += dt;
      const b = this.blazes[this.pass.i];
      if (b.state !== 'burning') this.pass = null;
      else if (this.pass.since >= R.settle && (!plane || dist(plane, b.start) > R.gone)) {
        this.pass = null;
        this.radio(`That slowed ${b.start.name} down. ${clock(this.left(b))} before it gets away. Come around, or leave it for now.`);
      }
    }
    this.talkIn(plane);
    if (this.blazes.every((b) => b.state === 'out' || b.state === 'away')) this.finish();
  }

  private describe(s: Start) {
    const what = { grass: "Grass, and it's running", brush: 'Brush, coming along', timber: 'Timber, slow so far' }[s.fuel];
    return `${what}: ${s.name}.${s.homes ? ' Homes close by.' : ''}`;
  }

  /** A burning fire's next `dt` s: what's due to catch, and whether it's got away. */
  private grow(b: Blaze, dt: number, wind: Point) {
    const fire = b.fire!;
    fire.step(dt, wind);
    const n = fire.burning.length;
    if (!n) return this.putOut(b);
    b.due += n * this.rate(b) * dt;
    if (b.due >= 1) {
      const caught = fire.spreadTo(Math.floor(b.due), wind);
      // Coated all round, or at the edge of what burns: it isn't going anywhere.
      b.due = caught ? b.due - caught : 1;
      b.held = caught ? 0 : b.held + dt;
      if (b.held >= R.held) return this.putOut(b);
    }
    const left = this.left(b);
    if (fire.burning.length >= R.away) {
      b.state = 'away';
      this.radio(b.start.homes ? `${b.start.name}'s got away from us. Engines are in every driveway up there. The houses are fine, but it's out of our hands.` : `${b.start.name}'s got away from us. The ground crews have it now.`, 6);
      this.reconsider();
    } else if (!b.warned && left <= R.warn) {
      b.warned = true;
      this.radio(`${b.start.name}'s about to get away! ${R.warn} seconds!`, 4);
    }
  }

  private putOut(b: Blaze) {
    b.fire?.extinguish();
    b.state = 'out';
    const to = this.blazes.length - this.count('out') - this.count('away');
    this.radio(to ? `${b.start.name}'s out! ${['', 'One', 'Two', 'Three', 'Four', 'Five'][to]} to go.` : `${b.start.name}'s out!`, 4);
    this.reconsider();
  }

  /** The one you were after is done with: on to whichever gets away soonest, until you head for another. */
  private reconsider() {
    if (this.blazes[this.current].state === 'burning') return;
    this.chosen = false;
    this.pointed = { i: -1, t: 0 };
    this.talked = 0;
  }

  /** The fire you've rolled out toward, or else the one that gets away soonest. */
  private choose(dt: number, plane: Dropper | null) {
    const H = R.heading;
    if (plane && dt > 0) {
      const yaw = Math.atan2(plane.vz, plane.vx);
      if (this.yaw !== null) this.turn = Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))) / dt;
      this.yaw = yaw;
      let best = -1,
        off: number = H.aim;
      if (this.turn < R.turning)
        this.blazes.forEach((b, i) => {
          const d = dist(plane, b.start);
          if (b.state !== 'burning' || d > H.ahead) return;
          const a = Math.atan2(b.start.z - plane.z, b.start.x - plane.x) - yaw;
          const o = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
          if (o < off) (best = i), (off = o);
        });
      this.pointed = best >= 0 && best === this.pointed.i ? { i: best, t: this.pointed.t + dt } : { i: best, t: 0 };
      if (best >= 0 && this.pointed.t >= H.sure && best !== this.current) {
        this.current = best;
        this.talked = 0;
      }
      if (best >= 0 && this.pointed.t >= H.sure) this.chosen = true;
    }
    if (this.chosen && this.blazes[this.current].state === 'burning') return;
    const soonest = this.blazes.reduce((m, b, i) => (b.state === 'burning' && (m < 0 || this.left(b) < this.left(this.blazes[m])) ? i : m), -1);
    if (soonest >= 0) this.current = soonest;
  }

  /** Vega talks you in over the one you're heading for: which way to come, ready, and drop. */
  private talkIn(plane: Dropper | null) {
    const b = this.blazes[this.current];
    if (!plane?.aim || b.state !== 'burning') return;
    const T = R.talk;
    const speed = Math.hypot(plane.vx, plane.vz);
    if (speed < 1) return;
    const d = { x: plane.vx / speed, z: plane.vz / speed };
    const { x, z, radius } = b.fire!.extent();
    const to = { x: x - plane.aim.x, z: z - plane.aim.z };
    const along = to.x * d.x + to.z * d.z;
    const right = to.z * d.x - to.x * d.z;
    const left = (along - radius) / speed;
    if (along < -radius || Math.abs(right) > T.wide || left > T.steer) {
      this.talked = 0;
      return;
    }
    const on = Math.abs(right) <= radius + 6;
    if (this.talked < 1 && left > T.ready) {
      this.talked = 1;
      this.radio(on ? 'Lined up. Hold it there.' : `Come ${right > 0 ? 'right' : 'left'}, ${feet(right)} feet.`, 3);
    } else if (this.talked < 2 && left <= T.ready && left > T.drop && on) {
      this.talked = 2;
      this.radio('Ready… ready…', 2.5);
    } else if (this.talked < 3 && left <= T.drop && on) {
      this.talked = 3;
      this.radio('Drop, drop, drop!', 2.5);
    }
  }

  /** What a drop landing at `p` now would do: hit flames, or not. */
  aimAt(p: Point): 'crew' | 'line' | 'off' {
    const near = 12 * R.reach;
    for (const b of this.blazes) if (b.state === 'burning' && dist(b.start, p) < 400 && b.fire!.burning.some((q) => dist(q, p) <= near)) return 'line';
    return 'off';
  }

  /** Retardant has landed, coating `radius` m round (x, z). */
  retardant(x: number, z: number, radius: number) {
    if (this.ended) return;
    this.blazes.forEach((b, i) => {
      if (b.state !== 'burning' || Math.hypot(b.start.x - x, b.start.z - z) > 500) return;
      const fire = b.fire!;
      const before = fire.burning.length;
      fire.coat(x, z, radius * R.reach);
      // What it cooled goes out now, to be counted.
      fire.step(0, { x: 0, z: 0 });
      const after = fire.burning.length;
      if (after < before) {
        this.pass = { i, since: 0 };
        if (after <= R.mop) this.putOut(b);
      }
    });
  }

  private finish() {
    const worth = (b: Blaze) => (b.start.homes ? R.worth : 1);
    const all = this.blazes.reduce((t, b) => t + worth(b), 0);
    const share = this.blazes.reduce((t, b) => t + (b.state === 'out' ? worth(b) : 0), 0) / all;
    const n = R.stars.findIndex((s) => share >= s);
    const stars = n >= 0 ? 3 - n : 0;
    const out = this.count('out');
    const what = out === this.blazes.length ? 'all six out' : `${['none', 'one', 'two', 'three', 'four', 'five'][out]} of six out`;
    this.ended = { won: n >= 0, stars, out, said: stars ? `Red Flag Day! ${stars} star${stars > 1 ? 's' : ''}: ${what}.` : "📻 Vega: Too many got away. We'll get them tomorrow.", seconds: 6 };
  }

  objective(): FireObjective {
    const b = this.blazes[this.current];
    const going = b.state === 'burning';
    return {
      text: `Red Flag Day ${this.count('out')} / ${this.blazes.length} out${going ? ` · ${b.start.name} · ${clock(this.left(b))} left${b.start.homes ? ' · homes near' : ''}` : ' · waiting on the next call'}`,
      target: going ? { x: b.start.x, z: b.start.z, label: b.start.name } : null,
      headings: going ? this.headings(b.start) : [],
      marks: this.marks(),
    };
  }

  private headings(s: Start) {
    return sayHeadings(s.line).split(' or ').map(Number);
  }

  /** Every fire called in, for the maps. */
  marks(): FireMark[] {
    return this.blazes.flatMap((b, i) => {
      if (b.state === 'later') return [];
      const left = b.state === 'burning' ? this.left(b) : 0;
      return [{ id: `fire-${i}`, x: b.start.x, z: b.start.z, state: b.state, homes: b.start.homes, left: b.state === 'burning' ? clock(left) : '', urgent: b.state === 'burning' ? Math.max(0, Math.min(1, 1 - left / R.pace.brush)) : 0 }];
    });
  }

  wildfires() {
    return this.blazes.flatMap((b) => (b.fire ? [b.fire] : []));
  }

  stop() {
    for (const b of this.blazes) b.fire?.extinguish();
  }
}
