// You Have the Radio (specs/63-fire-season.md#you-have-the-radio): at dusk on the last ridge, you
// mark each drop with smoke, get the crew out from under it, and give Vega the word.
import type { MillValley, Point } from '../world/map';
import type { ActivityHost } from './activities';
import { burnLines, type BurnLine, type LinePiece } from './backburn';
import { crewNames, paintCrew, walkCrew, type CrewMember, type Dropper, type DropScene } from './danger-close';
import { fireRunRules, type FireMark, type FireObjective, type FireRun, type FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const radioRules = {
  /** Homes within this of the road's middle, m. */
  homes: 900,
  /** Each head: the piece of road it's making for (as a share of the way along), and when it gets there, s. */
  heads: [
    [0.375, 80],
    [0.875, 130],
    [0.125, 190],
    [0.625, 195],
  ] as const,
  /** A head is this many strips, so far apart, m; it's held once `hold` of them are. */
  strips: 7,
  apart: 8,
  hold: 5,
  /** From so far down the slope, m, at this speed, m/s; nothing burns nearer the road than `edge`. */
  far: 110,
  speed: 0.62,
  edge: 8,
  deep: 9,
  /** The smoke: thrown at most this far, m. Retardant counts up to `on` m into the flames, and no more than `ahead` m ahead of them. */
  smoke: 70,
  on: 5,
  ahead: 30,
  /** The drop: this long along the hill, m; and wide, for keeping clear of. */
  drop: { long: 120, wide: 18 },
  /** The tanker: over the smoke `out` s after it's thrown, at `speed` m/s; on final from `ask` s before; comes round again in `again` s; at least `over` m over the ground. */
  tanker: { out: 18, ask: 8, again: 20, speed: 78, over: 62, gone: 2600 },
  /** The crew: cutting line this far ahead of the flames, m, each a little farther, gone by when they're `off` m from the road, or `close` m from them; walking out, m/s; leaving up to `slow` s after the smoke; and the one who goes back for a saw, s; but all out this long after it, s, a moment before she'd need the word. */
  cut: { ahead: 16, each: 4, off: 32, close: 9 },
  jog: 2.8,
  slow: 4,
  saw: 10,
  out: 13.5,
  hit: 11,
  /** Afterwards they run to you, m/s, for up to `wait` s before it's called over; so far from each other and from you, m; and cheer, s. */
  join: { pace: 4.2, wait: 22, apart: 1.5, you: 1, cheer: 7 },
  /** Heads at the road that lose it. */
  lost: 2,
  left: 250,
  quiet: 350,
  /** Hours after sunset. */
  dusk: 0.15,
};

const R = radioRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Ridge roads with homes down the safe side. */
export const radioLines = (world: MillValley, ground: WildGround) => burnLines(world, ground).filter((l) => nearHome(world, l.pieces[16].x, l.pieces[16].z, R.homes));

export function pickRadioLine(world: MillValley, ground: WildGround, pick: number, done: readonly Point[] = [], near?: Point): BurnLine | null {
  const all = radioLines(world, ground);
  if (near) {
    const to = (l: BurnLine) => dist(l.pieces[Math.floor(l.pieces.length / 2)], near);
    return [...all].sort((a, b) => to(a) - to(b))[0] ?? null;
  }
  const fresh = all.filter((l) => !done.some((p) => dist(p, l.pieces[0]) < 400));
  const from = fresh.length ? fresh : all;
  return from[Math.floor(pick * from.length)] ?? null;
}

/** One strip of a head, up the slope to the road at `foot`. */
interface Strip {
  foot: Point;
  out: Point;
  /** Coated here, so it can come no nearer, m out; null while nothing's in its way. */
  stopped: number | null;
  patches: { x: number; z: number; out: number; key: string | null; done: boolean }[];
}

export interface Head {
  piece: LinePiece;
  arrive: number;
  strips: Strip[];
  state: 'burning' | 'held' | 'lost';
  crew: number[];
  /** When it was settled, s. */
  at: number;
}

interface Drop extends Point {
  /** Along the hill, the way she flies. */
  dir: Point;
  /** Seconds till she's over the smoke; less than none, since. */
  left: number;
  cleared: boolean;
  dropped: boolean;
  /** Retardant that's landed. */
  landed: number;
  passes: number;
  /** Her height, m over the sea. */
  y: number;
}

export interface TankerPose extends Point {
  y: number;
  yaw: number;
  vx: number;
  vz: number;
}

export class HaveTheRadio implements FireRun {
  readonly name = 'You Have the Radio';
  readonly tanker = false;
  readonly fire: Wildfire;
  readonly crew: CrewMember[];
  readonly heads: Head[];
  ended: FireRunEnd | null = null;
  drop: Drop | null = null;
  painted = false;
  private time = 0;
  private calls = 0;
  private clicked = false;
  /** Each of the crew's wait before walking out, s; null while they're working. */
  private readonly wait: (number | null)[];
  /** Who's gone back for a saw, till Teo shouts, s. */
  private saw: { who: number; at: number } | null = null;
  private seed: number;
  /** Since the crew set off to you at the end, and since they all got there, s; null before. */
  private joined: number | null = null;
  private here: number | null = null;
  private told = { start: false, all: 0, wasted: 0, saw: false };

  constructor(
    readonly line: BurnLine,
    private readonly ground: WildGround,
    fires: Fires,
    seed: number,
    private readonly say: (text: string, seconds?: number) => void,
  ) {
    this.seed = seed >>> 0 || 1;
    const { pieces } = line;
    const mid = pieces[Math.floor(pieces.length / 2)];
    this.fire = new Wildfire(fires, ground, mid, seed, { start: 0, chance: 0, wake: Infinity, fuel: Infinity });
    const squads = [[1, 2], [3, 4], [5, 6], [7]];
    const seen = new Set<string>();
    this.heads = R.heads.map(([share, arrive], h) => {
      const piece = pieces[Math.round(share * (pieces.length - 1))];
      const strips = Array.from({ length: R.strips }, (_, k): Strip => {
        const side = (k - (R.strips - 1) / 2) * R.apart;
        const foot = { x: piece.x + piece.dir.x * side, z: piece.z + piece.dir.z * side };
        const patches: Strip['patches'] = [];
        for (let o = R.edge; o <= R.far + R.deep; o += 4) {
          const { key, x, z } = this.fire.patchAt(foot.x + piece.out.x * o, foot.z + piece.out.z * o);
          // Where the hill bends, two strips can reach the same square: the first has it.
          if (seen.has(key)) continue;
          seen.add(key);
          patches.push({ x, z, out: (x - foot.x) * piece.out.x + (z - foot.z) * piece.out.z, key: null, done: false });
        }
        return { foot, out: piece.out, stopped: null, patches };
      });
      return { piece, arrive, strips, state: 'burning', crew: squads[h], at: 0 };
    });
    this.crew = crewNames.map((name, i) => {
      const at = this.work(i);
      return { name, ...at, yaw: 0, speed: 0, goal: at, down: 0, painted: false };
    });
    this.wait = this.crew.map(() => null);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  get start() {
    const p = this.line.pieces[Math.floor(this.line.pieces.length / 2)];
    return { x: p.x - p.out.x * 2, z: p.z - p.out.z * 2, yaw: Math.atan2(-p.out.x, -p.out.z) };
  }

  /** Where each works: just in front of their head's flames, cutting line; Teo on the road by the middle. */
  private work(i: number): Point {
    const h = this.heads.findIndex((q) => q.crew.includes(i));
    if (h < 0) {
      const p = this.line.pieces[Math.floor(this.line.pieces.length / 2)];
      return { x: p.x - p.out.x * 2.5 + p.dir.x * 3, z: p.z - p.out.z * 2.5 + p.dir.z * 3 };
    }
    const { piece, crew } = this.heads[h];
    const k = crew.indexOf(i);
    const side = (k - (crew.length - 1) / 2) * 16,
      out = Math.max(R.edge, this.front(this.heads[h]) - R.cut.ahead - k * R.cut.each);
    return { x: piece.x + piece.dir.x * side + piece.out.x * out, z: piece.z + piece.dir.z * side + piece.out.z * out };
  }

  /** The road just behind them, or as far past it as the drop needs. */
  private safe(c: Point): Point {
    const p = this.line.pieces.reduce((m, q) => (dist(q, c) < dist(m, c) ? q : m));
    const along = (c.x - p.x) * p.dir.x + (c.z - p.z) * p.dir.z;
    for (let back = 12; ; back += 3) {
      const q = { x: p.x + p.dir.x * along - p.out.x * back, z: p.z + p.dir.z * along - p.out.z * back };
      if (back > 60 || !this.drop || !this.under(q, this.drop, 2)) return q;
    }
  }

  /** How far out from the road a head's flames are, m, for one that nothing's stopped. */
  front(h: Head) {
    return R.edge + Math.min(R.far - R.edge, Math.max(0, (h.arrive - this.time) * R.speed));
  }

  /** Whether `p` is under the drop. */
  private under(p: Point, d: Point & { dir: Point }, spare = 0) {
    const along = Math.abs((p.x - d.x) * d.dir.x + (p.z - d.z) * d.dir.z),
      off = Math.abs((p.x - d.x) * d.dir.z - (p.z - d.z) * d.dir.x);
    return along <= R.drop.long / 2 + R.hit + spare && off <= R.drop.wide + spare;
  }

  /** How far `c` has to walk to be out from under `d`, m. */
  private wayOut(c: CrewMember, d: Drop) {
    const to = this.safe(c);
    const all = dist(c, to) || 1;
    let m = 0;
    while (m < all && this.under({ x: c.x + ((to.x - c.x) / all) * m, z: c.z + ((to.z - c.z) / all) * m }, d)) m++;
    return m;
  }

  private clearOf(c: CrewMember) {
    return !this.drop || this.drop.dropped || !this.under(c, this.drop);
  }

  /** Everyone's out from under it. */
  get allClear() {
    return this.crew.every((c) => this.clearOf(c));
  }

  /** The head a drop in the middle of `p` would hold, if any. */
  private holds(p: Point): Head | null {
    const near = this.line.pieces.reduce((m, q) => (dist(q, p) < dist(m, p) ? q : m));
    const { dir } = near;
    for (const h of this.heads) {
      if (h.state !== 'burning') continue;
      const front = this.front(h);
      const n = h.strips.filter((s) => {
        if (s.stopped !== null) return true;
        // Where the drop's line crosses this strip.
        const side = (s.foot.x - p.x) * dir.x + (s.foot.z - p.z) * dir.z;
        if (Math.abs(side) > R.drop.long / 2) return false;
        const out = (p.x + dir.x * side - s.foot.x) * s.out.x + (p.z + dir.z * side - s.foot.z) * s.out.z;
        return out <= front + R.on && out >= front - R.ahead;
      }).length;
      if (n >= R.hold) return h;
    }
    return null;
  }

  aimAt(p: Point): 'crew' | 'line' | 'off' {
    return this.holds(p) ? 'line' : 'off';
  }

  /** Whether the click would throw smoke now. */
  get ready() {
    return !this.drop && !this.ended && this.heads.some((h) => h.state === 'burning');
  }

  canGo(host: Pick<ActivityHost, 'mode'>) {
    return !!this.drop && this.drop.left > 1 && !this.drop.dropped && host.mode === 'foot';
  }

  get urgent() {
    return !!this.drop && this.drop.left < R.tanker.out - 4;
  }

  /** What the drop button says. */
  word() {
    return this.drop?.cleared ? 'Wave her off' : this.allClear ? 'Clear to drop' : 'Clear to drop (crew’s not out yet!)';
  }

  go(host: ActivityHost) {
    const d = this.drop;
    if (!d || !this.canGo(host)) return false;
    d.cleared = !d.cleared;
    this.say(d.cleared ? '📻 You: You’re clear to drop!' : '📻 You: Wave off! Wave off!', 2.5);
    return true;
  }

  private throw(at: Point) {
    const near = this.line.pieces.reduce((m, q) => (dist(q, at) < dist(m, at) ? q : m));
    const turn = this.calls % 2 ? -1 : 1;
    const dir = { x: near.dir.x * turn, z: near.dir.z * turn };
    this.calls++;
    const T = R.tanker;
    const d: Drop = { x: at.x, z: at.z, dir, left: T.out, cleared: false, dropped: false, landed: 0, passes: 1, y: 0 };
    d.y = this.height(d);
    this.drop = d;
    // Those under it pick up and go, some sooner than others; once, from the second time on, somebody goes back for a saw.
    const under = this.crew.flatMap((c, i) => (this.under(c, d, 6) ? [i] : []));
    // Everyone else stays where they are till it's down, rather than walk in under it.
    for (const [i, c] of this.crew.entries()) if (!under.includes(i)) c.goal = { x: c.x, z: c.z };
    const spare = (i: number) => R.out - this.wayOut(this.crew[i], d) / R.jog;
    for (const i of under) this.wait[i] = Math.max(0.3, Math.min(0.5 + this.random() * R.slow, spare(i)));
    if (this.calls > 1 && !this.told.saw && under.length) {
      const i = under.reduce((m, q) => (spare(q) > spare(m) ? q : m));
      // Only if there's time to.
      if (spare(i) > R.slow + 1) {
        this.told.saw = true;
        this.wait[i] = Math.min(R.saw, spare(i));
        this.saw = { who: i, at: this.time + 2.5 };
      }
    }
    this.say(`📻 Vega: Smoke in sight. ${T.out} seconds. Tell me when your people are clear.`, 5);
  }

  /** How high she flies: clear of everything along her way. */
  private height(d: Drop) {
    const T = R.tanker;
    let y = -Infinity;
    for (let s = -1400; s <= 1400; s += 40) y = Math.max(y, this.ground.height(d.x + d.dir.x * s, d.z + d.dir.z * s) + T.over - Math.max(0, Math.abs(s) - 150) * 0.12);
    return y;
  }

  /** Where Tanker 122 is, while she's anywhere near. */
  pose(): TankerPose | null {
    const d = this.drop;
    if (!d) return null;
    const T = R.tanker;
    const s = -d.left * T.speed;
    if (Math.abs(s) > T.gone) return null;
    return { x: d.x + d.dir.x * s, y: d.y + Math.max(0, Math.abs(s) - 150) * 0.12, z: d.z + d.dir.z * s, yaw: Math.atan2(-d.dir.x, -d.dir.z), vx: d.dir.x * T.speed, vz: d.dir.z * T.speed };
  }

  step(dt: number, _plane: Dropper | null, wind: Point, host: ActivityHost) {
    if (this.ended) return;
    this.time += dt;
    host.tool = 'smoke';
    if (!this.told.start) {
      this.told.start = true;
      this.say("📻 Vega: You have the radio. Throw your smoke just ahead of the flames, get your people clear, and give me the word.", 8);
    }
    const you = host.active;
    const { pieces } = this.line;
    if ((host.knockedOut ?? 0) > 0) return this.finish("Teo: That's enough for one night. I've got the radio.");
    if (Math.min(...pieces.map((p) => dist(p, you))) > R.left) return this.finish("Teo: Where'd you go? I'll take the radio.");
    const click = !!host.toolOn && host.mode === 'foot' && !host.helpless;
    if (click && !this.clicked && this.ready) {
      const at = host.throwAim?.();
      if (at) this.throw(at);
    }
    this.clicked = click;
    this.fly(dt, host);
    this.burn();
    if (this.joined === null) this.walk(dt);
    else this.joinYou(dt);
    this.fire.step(dt, wind);
    this.settle(host);
  }

  private fly(dt: number, host: ActivityHost) {
    const d = this.drop;
    const T = R.tanker;
    if (d) {
      d.left -= dt;
      const pose = this.pose();
      // Let go early: it carries on well ahead of her as it falls.
      const lead = this.lead(d);
      const before = d.left * T.speed - lead;
      if (!d.dropped && before <= R.drop.long / 2) {
        if (d.cleared) d.dropped = true;
        else {
          // No word: round again.
          d.passes++;
          d.left = T.again;
          d.dir = { x: -d.dir.x, z: -d.dir.z };
          this.say(d.passes > 2 ? "📻 Vega: Still nothing. Going around again." : "📻 Vega: I didn't hear you, 122. Going around.", 4);
        }
      }
      const pouring = d.dropped && before > -R.drop.long / 2;
      host.flyTanker?.(this.drop ? pose : null, pouring);
      // It's all down a few seconds after; then another can be called.
      if (d.dropped && d.left < -5) {
        if (!this.heads.some((h) => h.at >= this.time - 12 && h.state === 'held')) {
          this.told.wasted++;
          this.say("📻 Vega: That didn't catch it. Put your smoke just ahead of the flames.", 4);
        }
        this.drop = null;
        for (const i of this.wait.keys()) this.wait[i] = null;
        host.flyTanker?.(null, false);
      }
    }
  }

  /** How far ahead of her retardant lands, m. */
  private lead(d: Drop) {
    const fall = Math.max(1, d.y - this.ground.height(d.x, d.z)) / 25 + 1;
    return (R.tanker.speed / 0.6) * (1 - Math.exp(-0.6 * fall));
  }

  /** Retardant's down at (x, z). */
  retardant(x: number, z: number, radius: number) {
    if (this.ended) return;
    for (const h of this.heads) {
      if (h.state !== 'burning') continue;
      const front = this.front(h);
      for (const s of h.strips) {
        if (s.stopped !== null) continue;
        for (let o = front + R.on; o >= Math.max(R.edge - 2, front - R.ahead); o -= 2)
          if (Math.hypot(s.foot.x + s.out.x * o - x, s.foot.z + s.out.z * o - z) <= radius) {
            s.stopped = Math.min(front, o);
            break;
          }
      }
    }
    this.fire.coat(x, z, radius);
    const c = paintCrew(this.crew, { x, z }, R.hit);
    if (c && !this.painted) {
      this.painted = true;
      this.say(`${c.name}: Hey! We were still out here! I'm all red!`, 5);
    }
  }

  private burn() {
    for (const h of this.heads) {
      const front = this.front(h);
      if (h.state === 'burning') {
        if (h.strips.filter((s) => s.stopped !== null).length >= R.hold) {
          h.state = 'held';
          h.at = this.time;
          for (const s of h.strips) s.stopped ??= front;
          const left = this.heads.filter((q) => q.state === 'burning').length;
          this.say(left ? `📻 Vega: That's a hold! ${left} to go.` : "📻 Vega: That's a hold! That's the last of them!", 4);
        } else if (this.time >= h.arrive) {
          h.state = 'lost';
          h.at = this.time;
          if (this.heads.filter((q) => q.state === 'lost').length >= R.lost) return this.finish("Teo: Everybody off the ridge! We'll hold it at the bottom. The engines have the houses.");
          this.say("Teo: It's at the road! Engines, it's yours! Next one, let's go!", 5);
        }
      }
      for (const s of h.strips)
        for (const p of s.patches) {
          if (p.done) continue;
          const at = h.state === 'lost' ? R.edge - (this.time - h.at) * 2 : s.stopped ?? front;
          const past = p.out - at;
          if (past < 0) continue;
          p.key ??= this.fire.kindle(p.x, p.z) ?? '';
          // Burned through once the flames have moved on, or a while after they've been stopped.
          if (!p.key || past > R.deep || (h.state !== 'burning' && this.time - h.at > 4 + (p.out % 7))) {
            if (p.key) this.fire.finish(p.key);
            p.done = true;
          }
        }
    }
  }

  private walk(dt: number) {
    if (this.saw && this.time >= this.saw.at) {
      this.say(`Teo: ${this.crew[this.saw.who].name}! Leave the saw! Come on!`, 3.5);
      this.saw = null;
    }
    this.crew.forEach((c, i) => {
      const w = this.wait[i];
      const h = this.heads.find((q) => q.crew.includes(i));
      if (w !== null) {
        this.wait[i] = Math.max(0, w - dt);
        // From where they are, the way it was worked out.
        if (w > 0 && w - dt <= 0) c.goal = this.safe(c);
      } else if (this.drop && !this.drop.dropped) {
        // Waiting for it to go by, unless the flames are coming.
        if (h?.state === 'burning' && this.front(h) - ((c.x - h.piece.x) * h.piece.out.x + (c.z - h.piece.z) * h.piece.out.z) < R.cut.close) c.goal = this.safe(c);
      } else if (h && (h.state !== 'burning' || this.front(h) < R.cut.off)) c.goal = this.safe(this.work(i));
      else if (h) {
        // Backing up the hill as it comes, a few steps at a time.
        const at = this.work(i);
        if (dist(c.goal, at) > 3) c.goal = at;
      }
      const p = this.line.pieces.reduce((m, q) => (dist(q, c) < dist(m, c) ? q : m));
      walkCrew(c, dt, R.jog, Math.atan2(-p.out.x, -p.out.z));
    });
  }

  /** It's over: they come and stand along the road, either side of you. */
  private gather(you: Point) {
    this.joined = 0;
    const p = this.line.pieces.reduce((m, q) => (dist(q, you) < dist(m, you) ? q : m));
    // No farther off it than the road's edge, wherever you've got to.
    const along = Math.max(-20, Math.min(20, (you.x - p.x) * p.dir.x + (you.z - p.z) * p.dir.z));
    const order = [...this.crew].sort((a, b) => (a.x - b.x) * p.dir.x + (a.z - b.z) * p.dir.z);
    order.forEach((c, i) => {
      const k = i - (order.length - 1) / 2;
      const at = along + k * R.join.apart + Math.sign(k) * R.join.you;
      c.goal = { x: p.x + p.dir.x * at - p.out.x * (2 + (i % 2)), z: p.z + p.dir.z * at - p.out.z * (2 + (i % 2)) };
      c.down = Math.min(c.down, 1);
    });
  }

  private joinYou(dt: number) {
    this.joined = (this.joined ?? 0) + dt;
    const { out } = this.line.pieces[Math.floor(this.line.pieces.length / 2)];
    for (const c of this.crew) walkCrew(c, dt, R.join.pace, Math.atan2(out.x, out.z));
    if (this.here !== null) this.here += dt;
    else if (this.crew.every((c) => dist(c, c.goal) < 0.3)) this.here = 0;
  }

  private settle(host: ActivityHost) {
    if (this.ended || this.heads.some((h) => h.state === 'burning')) return;
    this.told.all ||= this.time;
    if (!this.drop && this.joined === null) this.gather(host.active);
    if (this.drop || this.time - this.told.all < 7 || (this.here === null && (this.joined ?? 0) < R.join.wait)) return;
    const lost = this.heads.filter((h) => h.state === 'lost').length;
    const stars = Math.max(1, 3 - lost - (this.painted ? 1 : 0));
    const how = [lost ? 'one at the road' : 'all four held', this.painted ? 'and somebody’s red' : 'and everybody clear'].join(', ');
    this.ended = { won: true, stars, said: `Teo: That's the last of it. Turn around. Look at all those lights. · ${stars} star${stars > 1 ? 's' : ''}: ${how}.`, seconds: 9 };
  }

  private finish(said: string) {
    this.ended = { won: false, stars: 0, said, seconds: 5 };
  }

  private next() {
    return this.heads.filter((h) => h.state === 'burning').sort((a, b) => a.arrive - b.arrive)[0] ?? null;
  }

  objective(): FireObjective {
    const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.ceil(s)) % 60).padStart(2, '0')}`;
    const marks = this.heads
      .filter((h) => h.state === 'burning')
      .map((h, i): FireMark => {
        const out = this.front(h);
        return { id: `head-${i}`, x: h.piece.x + h.piece.out.x * out, z: h.piece.z + h.piece.out.z * out, state: 'burning', homes: false, left: clock(h.arrive - this.time), urgent: 1 - Math.min(1, (h.arrive - this.time) / 120) };
      });
    const held = this.heads.filter((h) => h.state === 'held').length;
    const d = this.drop;
    const count = `${held} / ${this.heads.length} held`;
    const on = `You Have the Radio · ${count}`;
    if (d && !d.dropped && d.left > 0) {
      const to = this.crew.filter((c) => !this.clearOf(c)).length;
      const crew = to ? `${to} still under it` : 'everybody’s clear';
      return { text: `${count} · ${d.left <= R.tanker.ask ? 'on final' : 'tanker in'} 0:${String(Math.ceil(d.left)).padStart(2, '0')} · ${d.cleared ? 'cleared' : crew}`, target: { x: d.x, z: d.z, label: 'Smoke', top: this.ground.height(d.x, d.z) + 3 }, marks };
    }
    const h = this.next();
    if (!h) return { text: `${on} · Look at the lights`, target: { x: this.start.x, z: this.start.z, label: 'The road' }, marks };
    const out = this.front(h);
    return { text: `${on} · fire’s here in ${clock(h.arrive - this.time)}`, target: { x: h.piece.x + h.piece.out.x * out, z: h.piece.z + h.piece.out.z * out, label: 'Flames', top: this.ground.height(h.piece.x, h.piece.z) + 5 }, marks };
  }

  wildfires() {
    return [this.fire];
  }

  quiet() {
    const p = this.line.pieces[Math.floor(this.line.pieces.length / 2)];
    return { x: p.x, z: p.z, radius: R.quiet };
  }

  hour(sunset: number) {
    return sunset + R.dusk;
  }

  /** The crew stays till you've left them. */
  linger(dt: number, host: ActivityHost) {
    this.joinYou(dt);
    return dist(host.active, this.line.pieces[Math.floor(this.line.pieces.length / 2)]) < fireRunRules.linger;
  }

  scene(): DropScene {
    const d = this.drop;
    const live = !!d && !d.dropped;
    return {
      center: this.line.pieces[Math.floor(this.line.pieces.length / 2)],
      crew: this.crew,
      clear: (c) => this.clearOf(c),
      unmarked: !live,
      wave: false,
      cheer: this.here !== null && this.here < R.join.cheer,
      shelter: false,
      small: true,
      panels: live ? Array.from({ length: 7 }, (_, k) => ({ x: d.x + d.dir.x * (k - 3) * 20, z: d.z + d.dir.z * (k - 3) * 20, dir: d.dir })) : [],
      smoke: d && d.left > -4 ? [{ x: d.x, z: d.z, kind: 'orange' }] : [],
    };
  }

  stop(host: ActivityHost) {
    host.tool = null;
    host.flyTanker?.(null, false);
    this.fire.extinguish();
  }
}
