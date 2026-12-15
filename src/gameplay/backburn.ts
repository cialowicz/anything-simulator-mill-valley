// Backburn (specs/63-fire-season.md#backburn): on foot along a fire road with a drip torch, burning
// off the grass on the fire's side before the fire gets there, and beating out what jumps behind you.
import { Kind, type Edge, type MillValley, type Point } from '../world/map';
import { Forest } from '../world/trees';
import type { ActivityHost } from './activities';
import { crewNames, hillName, onMap, walkCrew, type CrewMember, type Dropper, type DropScene } from './danger-close';
import { fireRunRules, type FireMark, type FireObjective, type FireRun, type FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const backburnRules = {
  /** The road: this long, lit in pieces so far apart, m; this straight at least, end to end over length; this steep at most; and this far from homes, m. */
  line: { length: 256, every: 8, straight: 0.8, steep: 0.2, homes: 150 },
  /** The ground down the fire's side: out to `deep` m, this share of it has to burn; with this many trees near at most. */
  ground: { deep: 100, burns: 0.85, trees: 70 },
  apart: 400,
  /** Seconds of the torch within `reach` m of a piece to light it. A walk does it; a run doesn't. */
  torch: { reach: 7, dwell: 2 },
  /** The fire gets to the road's near end and its far end at these times, s, coming at `speed` m/s; `rush` times as fast once it's all lit. */
  front: { near: 48, far: 150, speed: 0.8, ragged: 5, rush: 4 },
  /** Nothing burns nearer the road than this, m; what you light burns away from it this fast, m/s, after `catch` s; and a strip this deep burns at a time, m. */
  edge: 8,
  burn: { speed: 1.1, catch: 2 },
  strip: 9,
  /** Pieces the fire reaches unlit that the crew can hold. */
  held: 3,
  /** Sparks: the first at `from` s, then every `every` s, over the road this far, m, landing between `near` and `far` m from you; beaten out in `beat` s within `reach` m; too big at `big` s. */
  spark: { from: 24, every: 13, over: [12, 20] as const, near: 16, far: 45, reach: 3.5, beat: 2.5, big: 35 },
  /** The crew: running to a spark, m/s; keeping up with you. */
  run: 4.5,
  jog: 3.4,
  /** Away from the road this far, it's over, m. No monsters within `quiet` m. */
  left: 250,
  quiet: 350,
};

const R = backburnRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** A piece of the road: where its middle is, the way along it, and the way out toward the fire. */
export interface LinePiece extends Point {
  dir: Point;
  out: Point;
}

export interface BurnLine {
  /** From the end the fire gets to first. */
  pieces: LinePiece[];
  name: string;
}

function alongEdge(e: Edge, s: number) {
  let i = 1;
  while (i < e.points.length - 1 && e.lengths[i] < s) i++;
  const a = e.points[i - 1],
    b = e.points[i];
  const len = e.lengths[i] - e.lengths[i - 1] || 1;
  const t = (s - e.lengths[i - 1]) / len;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

const lines = new WeakMap<MillValley, BurnLine[]>();

/** Every stretch of fire road and trail that'd do, `apart` m apart or more. */
export function burnLines(world: MillValley, ground: WildGround): BurnLine[] {
  const known = lines.get(world);
  if (known) return known;
  const L = R.line,
    G = R.ground;
  const forest = new Forest(world);
  const out: BurnLine[] = [];
  const n = L.length / L.every + 1;
  for (const e of world.edges) {
    if ((e.kind !== Kind.Track && e.kind !== Kind.Path) || e.deck || e.length < L.length) continue;
    for (let from = 0; from + L.length <= e.length; from += 60) {
      const at = Array.from({ length: n }, (_, i) => alongEdge(e, from + i * L.every));
      const [a, b, mid] = [at[0], at[n - 1], at[Math.floor(n / 2)]];
      if (dist(a, b) < L.length * L.straight || !at.every((p) => onMap(world, p))) continue;
      if (out.some((o) => dist(o.pieces[Math.floor(n / 2)], mid) < R.apart)) continue;
      if (Math.abs(ground.height(a.x, a.z) - ground.height(b.x, b.z)) > L.length * L.steep) continue;
      if (at.some((p) => nearHome(world, p.x, p.z, L.homes))) continue;
      for (const side of [1, -1]) {
        const pieces = at.map((p, i): LinePiece => {
          // The way along over a few pieces, so a kink doesn't cross the ground beside it over itself.
          const p0 = at[Math.max(0, i - 3)],
            p1 = at[Math.min(n - 1, i + 3)];
          const d = dist(p0, p1) || 1;
          const dir = { x: (p1.x - p0.x) / d, z: (p1.z - p0.z) / d };
          return { ...p, dir, out: { x: -dir.z * side, z: dir.x * side } };
        });
        const m = pieces[Math.floor(n / 2)];
        const down = ground.height(m.x, m.z) - ground.height(m.x + m.out.x * 60, m.z + m.out.z * 60);
        if (down < 2 || down > 30) continue;
        let burns = 0,
          all = 0;
        for (const p of pieces)
          for (let o = R.edge + 2; o <= G.deep; o += 10) {
            const q = { x: p.x + p.out.x * o, z: p.z + p.out.z * o };
            all++;
            if (ground.burnable(q.x, q.z) && !nearHome(world, q.x, q.z, L.homes)) burns++;
          }
        if (burns < all * G.burns) continue;
        let trees = 0;
        for (const t of forest.within(m.x - 110, m.z - 110, m.x + 110, m.z + 110)) if (dist(t, m) < 110) trees++;
        if (trees > G.trees) continue;
        out.push({ pieces, name: e.name || hillName(world, ground, m) });
        break;
      }
    }
  }
  lines.set(world, out);
  return out;
}

/** One of them, by `pick` (0–1), away from where you've been while there's anywhere else. */
export function pickBurnLine(world: MillValley, ground: WildGround, pick: number, done: readonly Point[] = []): BurnLine | null {
  const all = burnLines(world, ground);
  const fresh = all.filter((l) => !done.some((p) => dist(p, l.pieces[0]) < R.apart));
  const from = fresh.length ? fresh : all;
  return from[Math.floor(pick * from.length)] ?? null;
}

/** A square of hillside on the fire's side: the piece it's off, and how far out. */
interface Strip extends Point {
  piece: number;
  out: number;
  key: string | null;
  done: boolean;
}

export interface Spark extends Point {
  mine: boolean;
  age: number;
  /** Seconds it's been beaten for. */
  beaten: number;
  out: boolean;
  /** It got too big, and cost a star. */
  big: boolean;
  key: string;
}

export class Backburn implements FireRun {
  readonly name = 'Backburn';
  readonly tanker = false;
  readonly fire: Wildfire;
  /** Hollis, and two of the crew. */
  readonly crew: CrewMember[];
  readonly sparks: Spark[] = [];
  /** When each piece caught, s; null while it hasn't. */
  readonly lit: (number | null)[];
  /** Pieces the fire reached first, that the crew's holding. */
  readonly gaps: boolean[];
  ended: FireRunEnd | null = null;
  private readonly dwell: number[];
  /** When the fire gets to each piece, s by its own clock. */
  private readonly arrive: number[];
  private readonly strips: Strip[] = [];
  private time = 0;
  /** The fire's clock: it runs faster once everything's lit. */
  private clock = 0;
  private sparked = 0;
  private told = { start: false, half: false, near: false, all: 0 };
  private seed: number;

  constructor(
    readonly line: BurnLine,
    ground: WildGround,
    fires: Fires,
    seed: number,
    private readonly say: (text: string, seconds?: number) => void,
  ) {
    this.seed = seed >>> 0 || 1;
    const { pieces } = line;
    const n = pieces.length;
    this.lit = pieces.map(() => null);
    this.gaps = pieces.map(() => false);
    this.dwell = pieces.map(() => 0);
    const F = R.front;
    this.arrive = pieces.map((_, i) => F.near + ((F.far - F.near) * i) / (n - 1) + (i ? (this.random() * 2 - 1) * F.ragged : 0));
    const mid = pieces[Math.floor(n / 2)];
    this.fire = new Wildfire(fires, ground, mid, seed, { start: 0, chance: 0, wake: Infinity, fuel: Infinity });
    // Every square out there that burns, by the piece it's nearest.
    const seen = new Set<string>();
    const deep = (F.far + F.ragged) * F.speed + R.edge + R.strip;
    pieces.forEach((p) => {
      for (let o = R.edge; o <= deep; o += 4) {
        const { key, x, z } = this.fire.patchAt(p.x + p.out.x * o, p.z + p.out.z * o);
        if (seen.has(key)) continue;
        seen.add(key);
        const piece = pieces.reduce((best, q, i) => (dist(q, { x, z }) < dist(pieces[best], { x, z }) ? i : best), 0);
        const q = pieces[piece];
        const out = (x - q.x) * q.out.x + (z - q.z) * q.out.z;
        if (out < R.edge - 2) continue;
        this.strips.push({ x, z, piece, out, key: null, done: false });
      }
    });
    this.crew = [0, 1, 2].map((i) => {
      const at = this.post(i, 0);
      return { name: i ? crewNames[i] : 'Hollis', ...at, yaw: 0, speed: 0, goal: at, down: 0, painted: false };
    });
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Where you start: by the end the fire gets to first, looking along the road. */
  get start() {
    const p = this.line.pieces[0];
    return { x: p.x - p.dir.x * 4, z: p.z - p.dir.z * 4, yaw: Math.atan2(-p.dir.x, -p.dir.z) };
  }

  /** Where each of the crew stands when there's nothing to run to: Hollis by you, the others a third of the way from each end, on the safe side. */
  private post(i: number, you: number): Point {
    const { pieces } = this.line;
    const k = i === 0 ? you : i === 1 ? Math.round(pieces.length / 3) : Math.round((pieces.length * 2) / 3);
    const p = pieces[k];
    const back = i === 0 ? 2.6 : 2;
    return { x: p.x - p.out.x * back + (i ? 0 : p.dir.x * 3), z: p.z - p.out.z * back + (i ? 0 : p.dir.z * 3) };
  }

  private count(of: readonly unknown[]) {
    return of.reduce<number>((n, v) => n + (v !== null && v !== false ? 1 : 0), 0);
  }

  get done() {
    return this.count(this.lit);
  }

  /** The piece of the road nearest `p`. */
  private nearest(p: Point) {
    const { pieces } = this.line;
    return pieces.reduce((best, q, i) => (dist(q, p) < dist(pieces[best], p) ? i : best), 0);
  }

  /** How far out from piece `i` the fire is now, m. */
  front(i: number) {
    const left = (this.arrive[i] - this.clock) * R.front.speed;
    // Held at a gap, it burns itself out there.
    return (this.gaps[i] ? left : Math.max(0, left)) + R.edge;
  }

  /** How far out from it what you lit has burned, m; 0 if it's not lit. */
  private burned(i: number) {
    const t = this.lit[i];
    return t === null ? 0 : R.edge + Math.max(0, this.time - t - R.burn.catch) * R.burn.speed;
  }

  /** How long until the fire's at the first piece still to light, s; null when there's none. */
  ahead(): number | null {
    let least: number | null = null;
    this.lit.forEach((t, i) => {
      if (t !== null || this.gaps[i]) return;
      const left = this.arrive[i] - this.clock;
      if (least === null || left < least) least = left;
    });
    return least;
  }

  step(dt: number, _plane: Dropper | null, wind: Point, host: ActivityHost) {
    if (this.ended) return;
    const { pieces } = this.line;
    this.time += dt;
    const all = this.ahead() === null;
    this.clock += dt * (all ? R.front.rush : 1);
    host.tool = 'torch';
    const you = host.active;
    const near = this.nearest(you);
    if (!this.told.start) {
      this.told.start = true;
      this.say('Hollis: Walk the road and keep that torch dripping on the fire side. Walk, don’t run!', 6);
    }
    if ((host.knockedOut ?? 0) > 0) return this.finish("Hollis: That's enough for today. Let's get you out of here.");
    if (dist(you, pieces[near]) > R.left) return this.finish("Hollis: You can't light it from over there! We'll take it from here.");
    if (host.toolOn && host.mode === 'foot' && !host.helpless) this.light(dt, you);
    this.burn();
    if (this.ended) return;
    this.spark(dt, you, near);
    this.walk(dt, near);
    this.fire.step(dt, wind);
    this.call(all);
  }

  /** The torch is dripping where you stand. */
  private light(dt: number, you: Point) {
    const { pieces } = this.line;
    pieces.forEach((p, i) => {
      if (this.lit[i] !== null || this.gaps[i] || dist(p, you) > R.torch.reach) return;
      this.dwell[i] += dt;
      if (this.dwell[i] >= R.torch.dwell) this.lit[i] = this.time;
    });
  }

  /** The fire's front, and yours, burning toward each other. */
  private burn() {
    for (const [i, lit] of this.lit.entries())
      if (lit === null && !this.gaps[i] && this.clock >= this.arrive[i]) {
        this.gaps[i] = true;
        const n = this.count(this.gaps);
        if (n > R.held) return this.finish("Hollis: It's over the road! Fall back, everybody out! The engines have the houses.");
        this.say(n === 1 ? "Hollis: It's at the road where we didn't burn! Crew, hold that gap!" : 'Hollis: Another gap! Hold it!', 4);
      }
    for (const s of this.strips) {
      if (s.done) continue;
      const front = this.front(s.piece),
        mine = Math.min(this.burned(s.piece), front);
      const past = Math.max(s.out - front, this.lit[s.piece] === null ? -Infinity : mine - s.out);
      if (past < 0) continue;
      if (s.key === null) {
        s.key = this.fire.kindle(s.x, s.z) ?? '';
        if (!s.key) {
          s.done = true;
          continue;
        }
      }
      // Burned through once the flames have moved on; or, where the two have met, shortly after.
      const met = this.lit[s.piece] !== null && this.burned(s.piece) >= front;
      if (past > R.strip || (met && this.burned(s.piece) - front > R.strip)) {
        this.fire.finish(s.key);
        s.done = true;
      }
    }
  }

  private spark(dt: number, you: Point, near: number) {
    const S = R.spark;
    const { pieces } = this.line;
    const left = this.ahead() !== null;
    if (left && this.time >= S.from + this.sparked * S.every) {
      // Over a piece that's burning, a little way back from you; none yet, and this one never flew.
      const lit = pieces.flatMap((p, i) => (this.lit[i] !== null && dist(p, you) >= S.near && dist(p, you) <= S.far ? [i] : []));
      this.sparked++;
      if (lit.length) {
        const p = pieces[lit[Math.floor(this.random() * lit.length)]];
        const over = S.over[0] + this.random() * (S.over[1] - S.over[0]);
        const at = this.fire.patchAt(p.x - p.out.x * over, p.z - p.out.z * over);
        const key = this.sparks.some((s) => s.key === at.key) ? null : this.fire.kindle(at.x, at.z);
        if (key) {
          const mine = this.sparks.length % 2 === 0;
          this.sparks.push({ x: at.x, z: at.z, key, mine, age: 0, beaten: 0, out: false, big: false });
          const way = (p.x - you.x) * pieces[near].dir.x + (p.z - you.z) * pieces[near].dir.z < 0 ? 'back' : 'up';
          if (mine) this.say(`Hollis: Spot fire, over the road ${way} there! That one's yours, beat it out!`, 4.5);
          else this.say(`Hollis: Spot fire! ${this.crew[1 + (this.sparks.length % 2)].name}'s got it. Keep lighting!`, 3.5);
        }
      }
    }
    for (const s of this.sparks) {
      if (s.out) continue;
      s.age += dt;
      const here = (s.mine || s.big) && dist(you, s) <= S.reach ? 1 : 0;
      const hands = this.crew.filter((c) => dist(c, s) <= S.reach).length;
      s.beaten += dt * (here + hands);
      if (s.beaten >= S.beat) {
        s.out = true;
        this.fire.finish(s.key);
        if (here) this.say(this.ahead() === null ? "Hollis: That's out! Nice work." : "Hollis: That's out! Back to it.", 3);
      } else if (s.age >= S.big && !s.big) {
        s.big = true;
        this.say('Hollis: That spot’s getting away! Crew, get on it, now!', 4);
      }
    }
  }

  private walk(dt: number, near: number) {
    const { pieces } = this.line;
    const open = this.sparks.filter((s) => !s.out && (!s.mine || s.big));
    this.crew.forEach((c, i) => {
      // The two hands each take the nearest spark that's the crew's; Hollis stays by you.
      const job = i ? open.filter((_, k) => k % 2 === i - 1 || open.length === 1).sort((a, b) => dist(a, c) - dist(b, c))[0] : undefined;
      const gap = i ? this.gaps.findIndex((g, k) => g && (k + i) % 2 === 0) : -1;
      const g = gap >= 0 ? pieces[gap] : null;
      if (job) {
        const d = dist(job, c) || 1;
        const stop = Math.min(1, 1.8 / d);
        c.goal = { x: job.x + (c.x - job.x) * stop, z: job.z + (c.z - job.z) * stop };
      } else c.goal = g ? { x: g.x - g.out.x * 2, z: g.z - g.out.z * 2 } : this.post(i, near);
      const p = pieces[this.nearest(c)];
      const watch = job ? Math.atan2(-(job.x - c.x), -(job.z - c.z)) : Math.atan2(-p.out.x, -p.out.z);
      // Standing about, a step or two isn't worth taking.
      if (!job && dist(c, c.goal) < 1.5) c.goal = { x: c.x, z: c.z };
      walkCrew(c, dt, job || g ? R.run : R.jog, watch);
    });
  }

  private call(all: boolean) {
    const T = this.told;
    const n = this.lit.length;
    if (!all) {
      const left = this.ahead()!;
      if (!T.near && left < 20) {
        T.near = true;
        this.say("Hollis: It's getting close to the grass we haven't lit! Go!", 4);
      } else if (left > 30) T.near = false;
      if (!T.half && this.done >= n / 2) {
        T.half = true;
        this.say("Hollis: Halfway! See it lean? The big fire's pulling ours in.", 4);
      }
      return;
    }
    if (!T.all) {
      T.all = this.time;
      this.say("Hollis: That's all of it lit! Stand back and watch.", 4);
    }
    const over = this.strips.every((s) => s.done || s.key === null);
    if (!over || this.sparks.some((s) => !s.out) || this.time - T.all < 5) return;
    const gaps = this.count(this.gaps),
      away = this.sparks.filter((s) => s.big).length;
    const stars = Math.max(1, 3 - (gaps ? 1 : 0) - (away ? 1 : 0));
    const how = gaps || away ? [gaps ? `${gaps} gap${gaps > 1 ? 's' : ''} held by the crew` : '', away ? `${away} spark${away > 1 ? 's' : ''} got away` : ''].filter(Boolean).join(', ') : 'not a gap, and every spark out';
    this.ended = { won: true, stars, said: `Hollis: It's got nothing left to eat! · Backburn! ${stars} star${stars > 1 ? 's' : ''}: ${how}.`, seconds: 8 };
  }

  private finish(said: string) {
    this.ended = { won: false, stars: 0, said, seconds: 5 };
  }

  objective(): FireObjective {
    const { pieces } = this.line;
    const left = this.ahead();
    const marks = this.sparks.filter((s) => !s.out && (s.mine || s.big)).map((s): FireMark => ({ id: `spark-${s.key}`, x: s.x, z: s.z, state: 'burning', homes: false, left: s.big ? 'Big spot fire' : 'Spot fire', urgent: Math.min(1, s.age / R.spark.big) }));
    if (left === null) {
      // What's left to do, if anything, is a spark.
      const spark = this.sparks.find((s) => !s.out && (s.mine || s.big));
      const mid = pieces[Math.floor(pieces.length / 2)];
      if (spark) return { text: 'Backburn · All lit · Put out the last spark', target: { x: spark.x, z: spark.z, label: 'Spot fire' }, marks };
      return { text: 'Backburn · All lit · Watch them meet', target: { x: mid.x + mid.out.x * 30, z: mid.z + mid.out.z * 30, label: 'The fire' }, marks };
    }
    // The next of it: the first unlit piece from the end the fire gets to first.
    const next = pieces[this.lit.findIndex((t, i) => t === null && !this.gaps[i])];
    const s = Math.max(0, Math.ceil(left));
    return {
      text: `Backburn · ${this.done} / ${pieces.length} lit · fire’s here in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
      target: { x: next.x, z: next.z, label: 'Light here' },
      marks,
    };
  }

  wildfires() {
    return [this.fire];
  }

  quiet() {
    const p = this.line.pieces[Math.floor(this.line.pieces.length / 2)];
    return { x: p.x, z: p.z, radius: R.quiet };
  }

  /** The crew stays till you've left them. */
  linger(_dt: number, host: ActivityHost) {
    for (const m of this.crew) m.speed = 0;
    return dist(host.active, this.line.pieces[Math.floor(this.line.pieces.length / 2)]) < fireRunRules.linger;
  }

  scene(): DropScene {
    const { pieces } = this.line;
    return {
      center: pieces[Math.floor(pieces.length / 2)],
      crew: this.crew,
      clear: () => true,
      unmarked: true,
      wave: false,
      shelter: false,
      panels: pieces.flatMap((p, i) => (this.lit[i] !== null || this.gaps[i] ? [] : [{ x: p.x + p.out.x * 4, z: p.z + p.out.z * 4, dir: p.dir }])),
      small: true,
      smoke: [],
    };
  }

  stop(host: ActivityHost) {
    host.tool = null;
    this.fire.extinguish();
  }
}

