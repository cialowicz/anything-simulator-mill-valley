// First Smoke (specs/63-fire-season.md#first-smoke): from Gardner Lookout, find a thin gray smoke
// through the binoculars and call it in; then put it out with Hollis's engine.
import type { Lookout } from '../world/lookout';
import type { MillValley, Point } from '../world/map';
import type { ActivityHost } from './activities';
import { hillName, type Dropper, type DropScene } from './danger-close';
import type { FireObjective, FireRun, FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { findRoute } from './navigation';
import { Wildfire, type WildGround } from './wildfire';

export const smokeRules = {
  /** The smokes: this far off, m; at least so far apart to look at, radians; seen if the top of one, `tall` m up, clears the hills. */
  near: 1500,
  far: 3700,
  apart: (25 * Math.PI) / 180,
  tall: 60,
  /** The whole column, m: looking anywhere up it counts. */
  column: 150,
  /** In the glass: this near the middle, radians at 1×; for so long, s. */
  within: 0.1,
  hold: 1.2,
  /** A hint, and then the marker, s. */
  hint: 40,
  marker: 80,
  /** From the call to the engine, s; and how far down the road it starts, m. */
  roll: 5,
  road: [500, 700] as const,
  left: 150,
  /** How far out from the cabin's middle you look from, and how wide it is to look past, m. */
  round: 7,
  cabin: 3,
  quiet: 350,
};

const R = smokeRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, -(b.z - a.z));
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

const excuses = [
  "That's just the steam off the hatchery. Keep looking.",
  "That's a barbecue. Smells great from here. Keep looking.",
  "That's dust. Somebody's mowing. Keep looking.",
  "That's a hot tub, believe it or not. Keep looking.",
];
const ways = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const numbers = ['', 'a mile', 'two miles', 'three miles', 'four miles', 'five miles'];

export interface SmokeSite {
  /** Where you stand. */
  post: Point & { yaw: number };
  cabin: Point;
  smoke: Point;
  /** The two that are nothing. */
  others: Point[];
  /** Down the road from it, facing it. */
  engine: Point & { yaw: number };
  name: string;
}

/** Whether something `tall` m over the ground at `p` shows over the hills between from an eye at `from`, 1.7 m over the ground unless told. */
export function inSight(ground: WildGround, from: Point & { y?: number }, p: Point, tall = R.tall) {
  const y0 = from.y ?? ground.height(from.x, from.z) + 1.7,
    y1 = ground.height(p.x, p.z) + tall;
  const d = dist(from, p);
  for (let s = 2; s < d - 20; s += s < 60 ? 3 : 25) {
    const t = s / d;
    if (ground.height(from.x + (p.x - from.x) * t, from.z + (p.z - from.z) * t) > y0 + (y1 - y0) * t) return false;
  }
  return true;
}

/** Where round the cabin you'd stand to look toward `p`. */
export function postFor(lookout: Lookout, p: Point): Point {
  const { summit } = lookout;
  const d = dist(summit, p) || 1;
  return { x: summit.x + ((p.x - summit.x) / d) * R.round, z: summit.z + ((p.z - summit.z) / d) * R.round };
}

/** Whether the cabin's in the way of looking from `eye` toward `p`. */
export function behindCabin(cabin: Point, eye: Point, p: Point) {
  const d = dist(eye, p) || 1;
  const x = (p.x - eye.x) / d,
    z = (p.z - eye.z) / d;
  const along = (cabin.x - eye.x) * x + (cabin.z - eye.z) * z;
  return along > 0 && Math.abs((cabin.x - eye.x) * z - (cabin.z - eye.z) * x) < R.cabin;
}

const found = new WeakMap<readonly Point[], Point[]>();

/** The wildfire spots that show from the lookout. */
export function smokes(world: MillValley, ground: WildGround, spots: readonly Point[]): Point[] {
  const { lookout } = world;
  if (!lookout) return [];
  const at = lookout.arrival;
  let seen = found.get(spots);
  if (!seen) {
    seen = spots.filter((p) => dist(p, at) >= R.near && dist(p, at) <= R.far && inSight(ground, postFor(lookout, p), p));
    found.set(spots, seen);
  }
  return seen;
}

/** The last stretch of road to `smoke`: where the engine starts, or null if there's no such road. */
export function engineStart(world: MillValley, from: Point, smoke: Point): (Point & { yaw: number }) | null {
  const route = findRoute(world, from, smoke, 'drive');
  if (!route || dist(route.target, smoke) > 40 || route.length < R.road[0] + 50) return null;
  const back = Math.min(route.length - 20, (R.road[0] + R.road[1]) / 2);
  const s = route.length - back;
  let i = 1;
  while (i < route.points.length - 1 && route.lengths[i] < s) i++;
  const a = route.points[i - 1],
    b = route.points[i];
  const t = (s - route.lengths[i - 1]) / (route.lengths[i] - route.lengths[i - 1] || 1);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
}

/** One of them with two others to mistake for it, by `pick` (0–1), away from where it's been while there's anywhere else. */
export function pickSmokeSite(world: MillValley, ground: WildGround, spots: readonly Point[], station: Point, pick: number, done: readonly Point[] = []): SmokeSite | null {
  const { lookout } = world;
  if (!lookout) return null;
  const at = lookout.arrival;
  const all = smokes(world, ground, spots);
  for (const fresh of [true, false])
    for (let k = 0, i = Math.floor(pick * all.length); k < all.length; k++, i = (i + 7) % all.length) {
      const smoke = all[i];
      if (fresh && done.some((p) => dist(p, smoke) < 600)) continue;
      const engine = engineStart(world, station, smoke);
      if (!engine) continue;
      const others = nothings(world, ground, lookout, smoke, pick);
      if (others.length < 2) continue;
      return { post: { ...at }, cabin: lookout.cabin, smoke, others, engine, name: hillName(world, ground, smoke) };
    }
  return null;
}

/** Two places that aren't it, well apart to look at: on open ground anywhere that shows. */
function nothings(world: MillValley, ground: WildGround, lookout: Lookout, smoke: Point, pick: number) {
  const at = lookout.arrival;
  const out: Point[] = [];
  const t = world.terrain;
  for (let k = 0; k < 400 && out.length < 2; k++) {
    const a = (k * 2.4 + pick * 7) % (Math.PI * 2),
      r = R.near + 100 + ((k * 977) % (R.far - R.near - 200));
    const p = { x: at.x + Math.sin(a) * r, z: at.z - Math.cos(a) * r };
    if (p.x < t.minX + 100 || p.x > t.maxX - 100 || p.z < t.minZ + 100 || p.z > t.maxZ - 100 || ground.height(p.x, p.z) < 5) continue;
    if ([smoke, ...out].some((q) => turn(bearing(at, p), bearing(at, q)) < R.apart) || !inSight(ground, postFor(lookout, p), p)) continue;
    out.push(p);
  }
  return out;
}

type Phase = 'look' | 'called' | 'engine';

export class FirstSmoke implements FireRun {
  readonly name = 'First Smoke';
  readonly tanker = false;
  phase: Phase = 'look';
  ended: FireRunEnd | null = null;
  /** The fire, once you're at the wheel. */
  fire: Wildfire | null = null;
  /** The white ones crossed off. */
  readonly crossed = [false, false];
  /** It took the marker. */
  marked = false;
  private time = 0;
  private held = 0;
  private on = -1;
  private calledAt = 0;
  private hinted = false;

  constructor(
    readonly site: SmokeSite,
    private readonly ground: WildGround,
    private readonly fires: Fires,
    private readonly seed: number,
    private readonly say: (text: string, seconds?: number) => void,
    /** Starting from the engine: whether it had taken the marker. */
    from?: { marked: boolean },
  ) {
    if (!from) return;
    this.marked = from.marked;
    this.phase = 'called';
    this.calledAt = -Infinity;
  }

  private get all() {
    return [this.site.smoke, ...this.site.others];
  }

  step(dt: number, _plane: Dropper | null, wind: Point, host: ActivityHost) {
    if (this.ended) return;
    if (this.time === 0 && this.phase === 'look') this.say('📻 Hollis: Take your time. Walk round the cabin, get your binoculars up, and look for a thin gray smoke. White’s nothing.', 8);
    this.time += dt;
    if ((host.knockedOut ?? 0) > 0) return this.finish("📻 Hollis: You all right up there? Let's leave it for today.");
    if (this.phase === 'look') this.look(dt, host);
    else if (this.phase === 'called') {
      if (this.time - this.calledAt >= R.roll) this.roll(host);
    } else this.fight(dt, wind, host);
  }

  private look(dt: number, host: ActivityHost) {
    if (dist(host.active, this.site.post) > R.left) return this.finish("📻 Hollis: Who's watching the mountain? We'll send somebody else up.");
    if (!this.hinted && this.time >= R.hint) {
      this.hinted = true;
      const way = ways[Math.round((((bearing(this.site.post, this.site.smoke) * 180) / Math.PI + 360) % 360) / 45) % 8];
      this.say(`📻 Hollis: A hiker just called. They smell smoke, somewhere ${way} of you.`, 6);
    }
    if (!this.marked && this.time >= R.marker) {
      this.marked = true;
      this.say("📻 Hollis: I've got a rough fix on it. It's on your compass now.", 5);
    }
    const on = this.sighted(host);
    this.held = on >= 0 && on === this.on ? this.held + dt : 0;
    this.on = on;
    if (on < 0 || this.held < R.hold) return;
    this.held = 0;
    if (on > 0) {
      this.crossed[on - 1] = true;
      this.say(`📻 Hollis: ${excuses[(this.seed + on) % excuses.length]}`, 4.5);
      return;
    }
    const { post, smoke } = this.site;
    const degrees = Math.round(((bearing(post, smoke) * 180) / Math.PI + 360) % 360);
    const miles = Math.max(1, Math.min(5, Math.round(dist(post, smoke) / 1609)));
    this.say(`📻 You: Throckmorton, Gardner Lookout. Smoke, bearing ${String(degrees).padStart(3, '0')}, ${numbers[miles]} out. · Hollis: Good eyes! We're rolling.`, 6);
    this.phase = 'called';
    this.calledAt = this.time;
  }

  /** Which smoke's in the middle of the glass: 0 the gray one; -1 none. */
  private sighted(host: ActivityHost) {
    const zoom = host.binoculars ?? 0;
    const ray = host.aimRay;
    if (!zoom || !ray) return -1;
    const { origin, dir } = ray;
    const within = R.within / Math.max(1, zoom);
    let best = -1,
      least = Infinity;
    this.all.forEach((p, i) => {
      if (i && this.crossed[i - 1]) return;
      const x = p.x - origin.x,
        z = p.z - origin.z;
      const flat = Math.hypot(x, z) || 1;
      const base = this.ground.height(p.x, p.z) - origin.y;
      // Anywhere up the column counts.
      const up = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      const low = Math.atan2(base, flat),
        high = Math.atan2(base + R.column, flat);
      const off = Math.hypot(turn(Math.atan2(dir.x, -dir.z), Math.atan2(x, -z)), Math.max(0, low - up, up - high));
      if (off < within && off < least) [best, least] = [i, off];
    });
    if (best < 0) return best;
    // Not through the cabin, or the hilltop.
    const p = this.all[best];
    return behindCabin(this.site.cabin, origin, p) || !inSight(this.ground, origin, p, R.column) ? -1 : best;
  }

  /** At the wheel, down the road from it. */
  private roll(host: ActivityHost) {
    const { smoke, engine, name } = this.site;
    if (!host.startDrive?.('wildland-engine', engine)) return this.finish("📻 Hollis: The engine's stuck. We'll send another crew.");
    this.phase = 'engine';
    this.fire = new Wildfire(this.fires, this.ground, smoke, this.seed);
    host.cut?.(`Ten minutes later · ${name}`);
    this.say('📻 Hollis: There it is, up the road. Get alongside and knock it down before it runs.', 6);
  }

  private fight(dt: number, wind: Point, host: ActivityHost) {
    const fire = this.fire!;
    fire.step(dt, wind, host.active);
    if (fire.lost) return this.finish("📻 Hollis: It's past what one engine can hold. The air tankers have it. Good eyes, though.");
    if (!fire.contained) return;
    const stars = Math.max(1, fire.starsFor() - (this.marked ? 1 : 0));
    this.ended = { won: true, stars, said: `📻 Hollis: Good eyes, and good work. Something tells me that's not the last one. · First Smoke! ${stars} star${stars > 1 ? 's' : ''}.`, seconds: 8 };
  }

  private finish(said: string) {
    this.ended = { won: false, stars: 0, said, seconds: 5 };
  }

  checkpoint() {
    return this.phase === 'look' ? null : { marked: this.marked };
  }

  objective(): FireObjective {
    const { smoke } = this.site;
    if (this.phase === 'look') return { text: 'First Smoke · Find the gray smoke with your binoculars', target: this.marked ? { x: smoke.x, z: smoke.z, label: 'Smoke', top: this.ground.height(smoke.x, smoke.z) + R.column } : null, here: true };
    if (this.phase === 'called' || !this.fire) return { text: 'First Smoke · Called in', target: null, here: true };
    const n = this.fire.burning.length;
    const { x, z, radius } = this.fire.extent();
    return { text: `First Smoke · Put it out · ${n} patch${n === 1 ? '' : 'es'} burning`, target: { x, z, label: 'The fire', radius } };
  }

  wildfires() {
    return this.fire ? [this.fire] : [];
  }

  quiet() {
    const p = this.phase === 'engine' ? this.site.smoke : this.site.post;
    return { x: p.x, z: p.z, radius: R.quiet };
  }

  scene(): DropScene | null {
    if (this.phase === 'engine') return null;
    return {
      center: this.site.post,
      crew: [],
      clear: () => true,
      unmarked: true,
      wave: false,
      shelter: false,
      panels: [],
      smoke: this.all.flatMap((p, i) => (i && this.crossed[i - 1] ? [] : [{ x: p.x, z: p.z, kind: i ? ('white' as const) : ('gray' as const) }])),
    };
  }

  stop() {
    this.fire?.extinguish();
  }
}
