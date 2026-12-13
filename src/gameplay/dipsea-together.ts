// Racing the Dipsea together in the shared town (specs/60-dipsea.md#together). The server runs one
// race for everybody (TownDipsea): the field, when each player goes, and who came where. Each
// device has the runners near it from the server's snapshots (src/net/dipsea-kind.ts) and runs its
// own player's legs, footing and passing against them (SharedRace), as it does alone.
import type { Season } from '../net/town-clock';
import type { TownEvent } from '../net/town-net';
import type { Point } from '../world/map';
import { DipseaField, DipseaRun, dipseaRules, headStart, ordinal, raceDay, runnerById, type DipseaCourse, type Racer, type Runner, type RunnerId } from './dipsea';

export const togetherRules = {
  /** From the call to the race, s; and this soon once everyone in the town is in. */
  call: 45,
  soon: 6,
  /** You can join up to this long before your runner's group goes, s. */
  late: 1,
  /** Those playing stand in a file this far right of the middle, m, this far apart, beside the rest. */
  file: { off: 3.5, apart: 1 },
  /** Out of it: gone from the town this long, s; off your feet; or getting no further than `far` m in `for` s. */
  gone: 15,
  offFeet: 2,
  idle: { far: 20, for: 120 },
  /** Off the course this far, m, for this long, s: your device has you out well before. */
  off: { far: 80, for: 15 },
  /** This far from where they should be, m, after a lost connection, they're looked for as far on as they could have run, this many m for each second. */
  found: { near: 6, pace: 18 },
  /** Once the last of them is home it goes on this long, s; and it's over after this long whatever happens, s. */
  after: 30,
  longest: 2700,
  /** Runners this near a player are sent to them, m. */
  sent: 300,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Where the `seat`th of those playing lines up. */
const fileSpot = (course: DipseaCourse, seat: number) => {
  const { off, apart } = togetherRules.file;
  return { s: Math.max(1, course.start - seat * apart), off: Math.min(off, course.main.half(course.start) - 0.5) };
};

// ---- On the server ----

/** A player as the server has them: where they are, how fast, and whether they're on their feet. */
export interface TownRunner extends Point {
  id: string;
  speed: number;
  foot: boolean;
}

export interface Entrant {
  id: string;
  /** Their place in the file at the start, and their number in what's sent. */
  seat: number;
  racer: Racer;
  /** The number on their black shirt. */
  shirt: number | null;
  lost: number;
  /** Their place and time, once home; and whether they've put their runner's kit away since. */
  place: number | null;
  time: number;
  done: boolean;
  /** How long they've been gone, off their feet and off the course, s; and when they last got anywhere. */
  away: number;
  offFeet: number;
  off: number;
  /** How long since they were where they were expected, s. */
  lostFor: number;
  got: { s: number; at: number };
  /** Who's ahead of them, to tell who they pass. */
  ahead: Set<Racer>;
}

/** The one race, with everybody playing in it. */
export class TownRace extends DipseaField {
  stage: 'gather' | 'run' = 'gather';
  /** Until the first of them goes, s. */
  left = togetherRules.call;
  readonly entrants = new Map<string, Entrant>();
  /** Calls to a player, to be sent to them: whose, and who called (a runner's number, or a player's seat). */
  readonly calls: { to: Entrant; by: Racer }[] = [];
  /** Since the last of them got home, s. */
  over = 0;

  constructor(
    course: DipseaCourse,
    readonly seed: number,
  ) {
    super(course, seed);
    // Everybody's behind the line until it goes.
    this.populate(null);
    this.resort();
  }

  /** Those playing stand to one side: the rest have the whole width, from the line back. */
  protected override slot(i: number) {
    const { across, apart } = dipseaRules.pen;
    return { s: Math.max(1, this.course.start - Math.floor(i / across.length) * apart), off: across[i % across.length] };
  }

  /** Seconds until somebody with this head start goes. */
  until(minutes: number) {
    return this.stage === 'run' ? this.begins(minutes) - this.clock : this.left + (this.first() - minutes) * dipseaRules.minute;
  }
  /** The biggest head start of those playing, minutes. */
  private first() {
    return Math.max(...[...this.entrants.values()].map((e) => e.racer.minutes));
  }

  enter(id: string, runner: Runner, lost: number, shirt: number | null): boolean {
    if (this.entrants.has(id)) return false;
    const racer = this.racerAs(runner, lost);
    if (this.stage === 'run' && this.until(racer.minutes) < togetherRules.late) return false;
    const taken = new Set([...this.entrants.values()].map((e) => e.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    const at = fileSpot(this.course, seat);
    Object.assign(racer, { s: at.s, off: at.off, lane: at.off, waiting: true, player: id, bib: -1 - seat });
    const e: Entrant = { id, seat, racer, shirt, lost, place: null, time: 0, done: false, away: 0, offFeet: 0, off: 0, lostFor: 0, got: { s: at.s, at: 0 }, ahead: new Set() };
    this.entrants.set(id, e);
    this.players.push(racer);
    if (this.stage === 'run') this.accompany(e);
    this.resort();
    return true;
  }

  drop(id: string): boolean {
    const e = this.entrants.get(id);
    if (!e) return false;
    this.entrants.delete(id);
    this.players.splice(this.players.indexOf(e.racer), 1);
    for (const r of this.field) if (r.rival === e.racer) r.rival = null;
    this.resort();
    return true;
  }

  /** Gives a player their pack: those with the nearest head start to theirs, paced with them, three of them racing them in particular. */
  private accompany(e: Entrant) {
    const { yours, rivals, quick, apart } = dipseaRules.packs;
    const free = this.field.filter((r) => r.waiting && !this.company.has(r));
    const far = (r: Racer) => Math.abs(r.minutes - e.racer.minutes);
    free.sort((a, b) => far(a) - far(b) || a.bib - b.bib);
    free.slice(0, yours).forEach((r, k) => {
      this.company.add(r);
      r.rival = k < rivals ? e.racer : null;
      const behind = k < rivals ? quick[0] + this.rand() * (quick[1] - quick[0]) : dipseaRules.par - 1.5 + (this.rand() - 0.5) * apart * 2.5;
      r.ability = this.ability(r.minutes, behind);
    });
  }
  private readonly company = new Set<Racer>();

  /** It's on: everyone who'd have gone before the first of those playing is away up the course. */
  private begin() {
    this.stage = 'run';
    this.clock = this.begins(this.first()) - this.left;
    for (const e of this.entrants.values()) this.accompany(e);
    for (const r of this.field) {
      const gone = (this.clock - this.begins(r.minutes)) * r.ability * dipseaRules.average;
      if (gone <= 0.01) continue;
      r.waiting = false;
      r.s = this.placeAfter(gone);
      r.v = r.ability;
    }
    this.pen = this.pen.filter((r) => r.waiting);
    this.pen.forEach((r, i) => Object.assign(r, this.slot(i)));
    this.part();
    this.going = true;
  }

  /** Moves it on `dt` s with these players in the town; everyone's news goes to `tell`. */
  step(dt: number, here: readonly TownRunner[], tell: (id: string, did: string) => void) {
    const at = new Map(here.map((p) => [p.id, p]));
    for (const e of [...this.entrants.values()]) this.watch(e, at.get(e.id), dt, tell);
    if (this.stage === 'gather') {
      if (here.length > 0 && here.every((p) => this.entrants.has(p.id))) this.left = Math.min(this.left, togetherRules.soon);
      if (this.entrants.size && this.left <= togetherRules.soon) this.begin();
      else this.left = Math.max(0, this.left - dt);
      for (const r of this.field) this.stand(r);
      return;
    }
    this.clock += dt;
    this.time += dt;
    this.waiters(dt);
    for (const e of this.entrants.values()) {
      const p = at.get(e.id);
      if (e.racer.waiting) {
        if (this.until(e.racer.minutes) > 0) continue;
        e.racer.waiting = false;
        e.got = { s: e.racer.s, at: this.clock };
        e.ahead = new Set(this.field.filter((r) => !r.waiting && r.s > e.racer.s));
      }
      if (p && e.racer.finished === null) this.track(e, p, dt, tell);
    }
    this.runOn(dt);
    this.settle();
    for (const r of this.field) this.stand(r);
    for (const e of this.entrants.values()) if (!e.racer.waiting && e.racer.finished === null) this.passing(e);
    const running = [...this.entrants.values()].some((e) => e.place === null);
    this.over = running ? 0 : this.over + dt;
  }

  /** Whether it's done: everybody home a while ago, or gone. */
  get done() {
    return !this.entrants.size || this.over > togetherRules.after || this.time > togetherRules.longest;
  }

  /** Whether a player's still in it: here, on their feet, and getting somewhere. */
  private watch(e: Entrant, p: TownRunner | undefined, dt: number, tell: (id: string, did: string) => void) {
    const r = togetherRules;
    e.away = p ? 0 : e.away + dt;
    if (!p) e.lostFor += dt;
    e.offFeet = p && !p.foot ? e.offFeet + dt : 0;
    const running = e.place === null && !e.racer.waiting;
    if (running && e.racer.s > e.got.s + r.idle.far) e.got = { s: e.racer.s, at: this.clock };
    const out = e.away > r.gone || (e.place === null && e.offFeet > r.offFeet) || e.off > r.off.for || (running && this.clock - e.got.at > r.idle.for);
    if (!out) return;
    // Home is home: their place stands.
    if (e.place !== null) e.done = true;
    else if (this.drop(e.id)) tell(e.id, 'is out of the Dipsea');
  }

  private track(e: Entrant, p: TownRunner, dt: number, tell: (id: string, did: string) => void) {
    const r = e.racer;
    let away = this.follow(r, p);
    const { near, pace } = togetherRules.found;
    if (away > near) {
      // Back from a lost connection, they're farther on than anybody goes in a step.
      const back = this.course.main.nearest(p.x, p.z, r.s - 25, r.s + 25 + (e.lostFor + 1) * pace);
      if (back.away < near) {
        r.s = back.s;
        away = this.follow(r, p);
      }
    }
    e.lostFor = away > near ? e.lostFor + dt : 0;
    r.v = clamp(p.speed, 0, 25);
    e.off = away > togetherRules.off.far ? e.off + dt : 0;
    if (r.s < this.course.length - 1.5) return;
    e.place = this.placeOf(r);
    e.time = this.clock - this.begins(r.minutes);
    r.finished = this.clock;
    tell(e.id, `${e.place === 1 ? 'won the Dipsea' : `came ${ordinal(e.place)} in the Dipsea`} as ${r.name}`);
  }

  /** Those they pass may go with them. */
  private passing(e: Entrant) {
    for (const r of this.field) {
      if (r.waiting || r.finished !== null) continue;
      if (e.ahead.has(r)) {
        if (r.s >= e.racer.s - 1) continue;
        e.ahead.delete(r);
        this.tempt(r, e.racer);
      } else if (r.s > e.racer.s + 1) e.ahead.add(r);
    }
  }

  protected override hears(player: Racer, by: Racer) {
    const to = [...this.entrants.values()].find((e) => e.racer === player);
    if (to) this.calls.push({ to, by });
  }

  /** A player calls to runner number `to`, or (under 0) to the player in seat −1 − `to`. */
  call(id: string, to: number, late: boolean) {
    const e = this.entrants.get(id);
    if (!e || e.racer.waiting || e.racer.finished !== null) return;
    const near = (r: Racer) => r.s > e.racer.s - 4 && r.s - e.racer.s < dipseaRules.call.reach * 2;
    if (to < 0) {
      const friend = [...this.entrants.values()].find((o) => o.seat === -1 - to);
      if (friend && friend !== e && near(friend.racer)) this.calls.push({ to: friend, by: e.racer });
      return;
    }
    const r = this.field.find((q) => q.bib === to);
    if (r && !r.headphones && r.finished === null && near(r)) this.tell(r, late && r.skittish ? -1 : 1);
  }
  /** A player ran into the back of runner number `to`. */
  heels(id: string, to: number) {
    const e = this.entrants.get(id),
      r = this.field.find((q) => q.bib === to);
    if (e && r && !r.waiting && Math.abs(r.s - e.racer.s) < 8) r.stumble = dipseaRules.heels.stumble;
  }
}

/** The shared town's Dipsea, on the server: calling a race, and running it until it's over. */
export class TownDipsea {
  race: TownRace | null = null;
  /** What players did that everyone should hear of. */
  readonly news: { id: string; did: string }[] = [];
  private here: readonly TownRunner[] = [];

  constructor(
    private readonly o: {
      /** The course, traced the first time it's needed; null on a map without it. */
      course: () => DipseaCourse | null;
      /** The town's day, and whether a match is on. */
      day: () => { season: Season; hour: number; match: boolean };
      seed?: () => number;
    },
  ) {}

  /** What a player's device says they did. */
  heard(id: string, e: Extract<TownEvent, { k: 'dipsea' }>) {
    if (e.do === 'enter') this.enter(id, e.as, e.lost, e.shirt ?? null);
    else if (e.do === 'quit') {
      const entrant = this.race?.entrants.get(id);
      if (entrant && entrant.place !== null) entrant.done = true;
      else if (this.race?.drop(id)) this.news.push({ id, did: 'is out of the Dipsea' });
    } else if (e.do === 'call') this.race?.call(id, e.to, e.late);
    else this.race?.heels(id, e.to);
  }

  private enter(id: string, as: RunnerId, lost: number, shirt: number | null) {
    const runner = runnerById.get(as);
    const { season, hour, match } = this.o.day();
    const when = raceDay(season, hour, match);
    if (!runner || when === 'season' || when === 'match') return;
    const called = this.race === null;
    if (called) {
      const course = when === 'open' ? this.o.course() : null;
      if (!course) return;
      this.race = new TownRace(course, this.o.seed?.() ?? 1 + Math.floor(Math.random() * 1e6));
    }
    // The last one's still being cheered in.
    if (this.race!.over > 0 || !this.race!.enter(id, runner, lost, shirt)) return;
    const alone = this.here.length < 2;
    if (called && !alone) this.news.push({ id, did: `called the Dipsea as ${runner.name}! Marshal June at Lytton Square has a place for you` });
    else this.news.push({ id, did: `is running the Dipsea as ${runner.name}` });
  }

  step(dt: number, here: readonly TownRunner[]) {
    this.here = here;
    const race = this.race;
    if (!race) return;
    const { season, hour, match } = this.o.day();
    const when = raceDay(season, hour, match);
    race.step(dt, here, (id, did) => this.news.push({ id, did }));
    if (race.done || when === 'season' || when === 'match') this.race = null;
  }
}

// ---- On a device ----

/** A runner as sent: `i` their number, `x` how far along, `y` how far right of the middle (so both blend between snapshots). */
export interface RunnerNet {
  i: number;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  /** What they're at: waiting 1, walking 2, pushing 4, home 8, stumbling 16, stepping aside 32. */
  f?: number;
}

/**
 * The race itself, as number 0 of what's sent: `x` its clock, `y` seconds until the first player
 * goes, `sd` its seed, `sg` 1 once it's on. And the players in it, numbered by their place in the
 * file, from 1: where they are, who they are (`id`), as whom (`as`), their head start (`m`), state
 * (`st`: 0 waiting, 1 running, 2 home, 3 home and themselves again), place (`pl`), the place they're on course for (`cf`), time
 * once home (`t`) and black shirt (`sh`).
 */
export interface RaceNet extends RunnerNet {
  sd?: number;
  sg?: 0 | 1;
  id?: string;
  as?: RunnerId;
  m?: number;
  st?: 0 | 1 | 2 | 3;
  pl?: number;
  cf?: number;
  t?: number;
  sh?: number;
}

const home = (n: RaceNet) => n.st === 2 || n.st === 3;

const r2 = (v: number) => Math.round(v * 100) / 100;

export function runnerNet(r: Racer): RunnerNet {
  const f = (r.waiting ? 1 : 0) | (r.walking ? 2 : 0) | (r.pushing ? 4 : 0) | (r.finished !== null ? 8 : 0) | (r.stumble > 0 ? 16 : 0) | (r.yieldTime > 0 ? 32 : 0);
  return { i: r.bib, x: r2(r.s), y: r2(r.off), z: 0, h: 0, v: r2(r.v), ...(f ? { f } : {}) };
}

export function raceNet(race: TownRace): RaceNet[] {
  const on = race.stage === 'run';
  return [
    // (A long way off in z once it's on, so nothing blends the clock from before it started with the clock after.)
    { i: 0, x: r2(race.clock), y: r2(on ? 0 : race.left), z: on ? 1e4 : 0, h: 0, v: 0, sd: race.seed, sg: on ? 1 : 0 },
    ...[...race.entrants.values()].map((e): RaceNet => {
      const r = e.racer;
      return {
        i: e.seat + 1, x: r2(r.s), y: r2(r.off), z: 0, h: 0, v: r2(r.v), id: e.id, as: r.runner!.id, m: r.minutes, st: e.place !== null ? (e.done ? 3 : 2) : r.waiting ? 0 : 1,
        pl: e.place ?? (on ? race.placeOf(r) : 1), cf: e.place ?? (on ? race.dueOf(r) : 1), ...(e.place !== null ? { t: r2(e.time) } : {}), ...(e.shirt ? { sh: e.shirt } : {}),
      };
    }),
  ];
}

/** What a device says to the server about the race. */
type Send = (e: Extract<TownEvent, { k: 'dipsea' }>) => void;

/**
 * The town's race on a device: its runners and players as the server has them, carried on from the
 * newest snapshot to now, and this device's player racing them, if they're in it.
 */
export class SharedRace extends DipseaRun {
  stage: 'gather' | 'run' = 'gather';
  /** Whether you're in it. */
  joined = false;
  /** The other players in it. */
  friends: Racer[] = [];
  private list: RaceNet[] = [];
  private mine: RaceNet | null = null;
  private left = 0;
  private readonly seen = new Set<Racer>();
  private readonly byBib: Map<number, Racer>;
  /** When on the race clock the newest snapshot was. */
  private stamp = -Infinity;

  constructor(
    course: DipseaCourse,
    readonly seed: number,
    private readonly me: string,
    private readonly name: (id: string) => string,
    private readonly send: Send,
  ) {
    super(course, seed);
    // The same people as the server's, from the same seed.
    this.populate(null);
    this.byBib = new Map(this.field.map((r) => [r.bib, r]));
    this.watch(runnerById.get('nora')!);
  }

  /** You, on your feet somewhere, not in it. */
  private watch(runner: Runner) {
    this.joined = false;
    this.going = false;
    this.runner = runner;
    this.you = this.racerAs(runner, 0);
    this.you.s = 0;
    this.players.splice(0, Infinity, this.you);
  }

  override get others(): readonly Racer[] {
    return this.joined && this.friends.length ? [...this.field.filter((r) => this.seen.has(r)), ...this.friends] : this.field.filter((r) => this.seen.has(r));
  }
  override get total() {
    return this.field.length + Math.max(1, this.list.length - 1);
  }
  override get standing() {
    return this.mine?.pl ?? 1;
  }
  override get onCourseFor() {
    return this.mine?.cf ?? 1;
  }
  override get waitingRunners(): readonly Racer[] {
    return this.field.filter((r) => r.waiting && this.seen.has(r));
  }
  /** The whole field lines up, so the crowd stands behind all of it. */
  override get penBack() {
    const { across, apart } = dipseaRules.pen;
    return Math.max(1, this.course.start - Math.floor((this.field.length - 1) / across.length) * apart);
  }

  /** Seconds until somebody with this head start goes (under 0 once they have). */
  until(minutes: number) {
    if (this.stage === 'run') return this.begins(minutes) - this.clock;
    const first = Math.max(...this.list.map((n) => n.m ?? -Infinity));
    return this.left + (Number.isFinite(first) ? first - minutes : 0) * dipseaRules.minute;
  }
  /** Until the first player goes, s. */
  get toFirst() {
    return this.left;
  }
  override get moving() {
    return this.stage === 'run';
  }
  override get sinceStart() {
    if (this.joined) return this.time;
    // Looking on: since the first player's group went.
    return this.stage === 'run' ? Math.max(0, -this.until(Math.max(...this.list.map((n) => n.m ?? -Infinity)))) : 0;
  }
  override get wait() {
    return this.joined ? Math.max(0, this.until(this.you.minutes)) : 0;
  }
  /** Whether this runner's group has gone, so nobody can join as them. */
  gone(id: RunnerId, lost = 0) {
    const r = runnerById.get(id)!;
    return this.stage === 'run' && this.until(headStart(r.sex, r.age) - lost) < togetherRules.late + 0.5;
  }
  /** Whether it's only waiting for the last cheers: nobody's still running. */
  get finishing() {
    return this.stage === 'run' && this.list.length > 1 && this.list.every((n) => n.i === 0 || home(n));
  }
  /** Who has picked this runner. */
  pickedBy(id: RunnerId) {
    return this.list.flatMap((n) => (n.as === id ? [n.id === this.me ? 'You' : this.name(n.id!)] : []));
  }
  /** Who called it, or whoever's been in it longest. */
  get caller() {
    const n = this.list.find((q) => q.id !== undefined && q.id !== this.me);
    return n ? this.name(n.id!) : null;
  }
  /** What player `id` is running as. */
  runnerOf(id: string) {
    const n = this.list.find((q) => q.id === id);
    return (n?.st !== 3 && n?.as) || null;
  }
  shirtOf(id: string) {
    return this.list.find((q) => q.id === id)?.sh ?? null;
  }
  /** A player's place, once home. */
  placeHome(id: string) {
    const n = this.list.find((q) => q.id === id);
    return n && home(n) ? (n.pl ?? null) : null;
  }
  /** Who won it, if a player did, while they've the trophy up. */
  get champion() {
    return this.list.find((n) => n.st === 2 && n.pl === 1)?.id ?? null;
  }

  /** Where you line up. */
  spot(): Point & { yaw: number } {
    const at = fileSpot(this.course, (this.mine?.i ?? 1) - 1),
      way = this.course.main.way(at.s);
    return { ...this.course.main.at(at.s, at.off), yaw: Math.atan2(-way.dx, -way.dz) };
  }

  /** The nearest friend still running ahead of you and the nearest behind, and how far. */
  nearFriends() {
    let ahead: { racer: Racer; gap: number } | null = null,
      behind: { racer: Racer; gap: number } | null = null;
    for (const f of this.friends) {
      if (f.finished !== null || f.waiting) continue;
      const gap = f.s - this.you.s;
      if (gap >= 0 && (!ahead || gap < ahead.gap)) ahead = { racer: f, gap };
      else if (gap < 0 && (!behind || -gap < behind.gap)) behind = { racer: f, gap: -gap };
    }
    return { ahead, behind };
  }

  /** What the server sent, blended to a moment ago: everyone carried on to now at the pace they were going. */
  take(list: readonly RaceNet[], runners: readonly RunnerNet[], dt: number, delay: number) {
    const head = list.find((n) => n.i === 0)!;
    this.list = [...list].sort((a, b) => a.i - b.i);
    this.stage = head.sg === 1 ? 'run' : 'gather';
    // The clock runs on by itself, eased onto the server's: a late snapshot doesn't stop it.
    if (this.stage === 'run') {
      const now = head.x + delay;
      this.clock += dt;
      if (head.x !== this.stamp) this.clock += Math.abs(now - this.clock) > 0.5 ? now - this.clock : (now - this.clock) * Math.min(1, dt * 4);
      this.stamp = head.x;
      this.left = 0;
    } else this.left = Math.max(0, head.y - delay);
    const age = this.stage === 'run' ? clamp(this.clock - head.x, 0, 1) : 0;
    this.players.length = 0;
    this.enlist(age);
    const here = new Set<Racer>();
    for (const n of runners) {
      const r = this.byBib.get(n.i);
      if (!r) continue;
      here.add(r);
      this.write(r, n, age);
      const f = n.f ?? 0;
      r.pushing = Boolean(f & 4);
      r.walking = Boolean(f & 2);
      r.stumble = f & 16 ? 0.5 : 0;
      if (f & 32) r.yieldTime = Math.max(r.yieldTime, 0.3);
      r.finished = f & 8 ? (r.finished ?? this.clock) : null;
      if (!this.seen.has(r)) r.ahead = r.s > this.you.s;
    }
    this.seen.clear();
    for (const r of here) this.seen.add(r);
    for (const r of this.field) if (!here.has(r)) r.near = false;
  }

  private write(r: Racer, n: RunnerNet, age: number) {
    r.waiting = Boolean((n.f ?? 0) & 1);
    r.v = n.v;
    r.off = n.y;
    r.s = n.x;
    if (!r.waiting) r.s += n.v * age * (this.cutOf(r)?.stretch ?? 1);
  }

  /** The players in it: you, if you are, and the others. */
  private enlist(age: number) {
    const sent = this.list.find((n) => n.id === this.me) ?? null;
    if (!sent) this.leaving = false;
    const mine = this.leaving ? null : sent;
    if (mine && !this.joined) {
      const runner = runnerById.get(mine.as!)!;
      this.runner = runner;
      this.you = this.racerAs(runner, headStart(runner.sex, runner.age) - mine.m!);
      Object.assign(this.you, { s: mine.x, off: mine.y, waiting: true, player: this.me });
      this.mine = mine;
      this.start = this.spot();
      this.time = 0;
      this.marked = this.course.marks.findIndex((m) => m.s > mine.x);
      this.joined = true;
      this.result = null;
      this.out = null;
      this.passed = this.passedBy = 0;
    } else if (!mine && this.joined) this.watch(this.runner);
    this.mine = mine;
    this.players.push(this.you);
    if (mine && home(mine) && !this.result) this.result = { place: mine.pl!, time: mine.t ?? this.time, passed: this.passed, passedBy: this.passedBy };
    const had = new Map(this.friends.map((f) => [f.player!, f]));
    this.friends = this.list.flatMap((n) => {
      if (n.id === undefined || n.id === this.me) return [];
      let f = had.get(n.id);
      if (!f || f.runner!.id !== n.as) {
        f = { ...this.racerAs(runnerById.get(n.as!)!, 0), player: n.id, bib: -n.i };
        f.ahead = n.x > this.you.s;
      }
      f.name = this.name(n.id);
      f.minutes = n.m!;
      this.write(f, { ...n, f: n.st === 0 ? 1 : 0, v: home(n) ? 0 : n.v }, age);
      if (home(n) && f.finished === null) {
        f.finished = this.clock;
        if (this.joined) this.events.push({ kind: 'friendHome', racer: f, place: n.pl! });
      }
      return [f];
    });
  }

  /** You're out of it, before the server's heard. */
  leave() {
    this.leaving = true;
    this.mine = null;
    if (this.joined) this.watch(this.runner);
  }
  private leaving = false;

  /** Out of touch with the server for a moment: the clock runs on, and you with it. */
  drift(dt: number) {
    this.clock += this.stage === 'run' ? dt : 0;
    this.left = Math.max(0, this.left - dt);
  }

  /** Your part of the race on `dt` s, with you now at `at`. */
  step(dt: number, at: Point) {
    this.at = { x: at.x, z: at.z };
    for (const r of this.seen) r.yieldTime = Math.max(0, r.yieldTime - dt);
    if (!this.joined) {
      // Looking on: whereabouts on the course, for what's only put up along some of it.
      if ((this.looked -= dt) <= 0) {
        this.looked = 1;
        this.you.s = this.course.main.nearest(at.x, at.z).s;
      }
      return this.locate();
    }
    if (!this.going && this.stage === 'run' && this.wait <= 0) {
      this.going = true;
      this.you.waiting = false;
      for (const r of this.others) r.ahead = !r.waiting && r.s > this.you.s;
    }
    if (this.going) {
      this.time += dt;
      if (!this.out) this.track(dt);
      this.you.stumble = Math.max(0, this.you.stumble - dt);
    }
    this.locate();
    if (this.going && this.you.finished === null && !this.out) this.compare();
  }
  private looked = 0;

  protected override locate() {
    for (const r of this.seen) {
      this.stand(r);
      r.near = Math.hypot(r.x - this.at.x, r.z - this.at.z) < dipseaRules.near;
    }
  }

  /** Over the line, as far as you can tell: the server says where you came. */
  protected override home() {
    this.you.finished = this.clock;
  }

  /** The server's runners make up their own minds. */
  protected override tempt() {}
  protected override clip(r: Racer) {
    r.stumble = dipseaRules.heels.stumble;
    this.send({ k: 'dipsea', do: 'heels', to: r.bib });
  }
  protected override tell(r: Racer, way: 1 | -1) {
    super.tell(r, way);
    this.send({ k: 'dipsea', do: 'call', to: r.bib, late: way === -1 });
  }
  override call() {
    const r = this.inTheWay();
    if (!r?.runner) return super.call();
    if (!this.going || this.time - this.lastCall < dipseaRules.call.again) return false;
    this.lastCall = this.time;
    this.send({ k: 'dipsea', do: 'call', to: r.bib, late: false });
    return true;
  }

  /** Somebody called to you: runner number `by`, or (under 0) a friend. */
  called(by: number) {
    const r = by < 0 ? this.friends.find((f) => f.bib === by) : this.byBib.get(by);
    if (r && this.joined) this.hears(this.you, r);
  }
  /** Your number in what's sent, or null when you aren't in it. */
  get seat() {
    return this.mine?.i ?? null;
  }
}

/** This device's end of the town's race: what's on, and getting in and out of it. */
export class DipseaLink {
  race: SharedRace | null = null;
  /** You've been put on the line for the race you're in. */
  lined = false;

  constructor(
    private readonly o: {
      course: () => DipseaCourse | null;
      /** Your id and other players' names in the lobby. */
      me: () => string | null;
      name: (id: string) => string;
      send: Send;
    },
  ) {}

  enter(as: RunnerId, lost: number, shirt: number | null) {
    this.o.send({ k: 'dipsea', do: 'enter', as, lost, ...(shirt ? { shirt } : {}) });
  }
  quit() {
    this.race?.leave();
    this.o.send({ k: 'dipsea', do: 'quit' });
  }

  /** The newest snapshot's race, or (an empty list) that there's none. */
  take(list: readonly RaceNet[], runners: readonly RunnerNet[], dt: number, delay: number) {
    const head = list.find((n) => n.i === 0);
    if (!head) {
      this.race = null;
      this.lined = false;
      return;
    }
    const me = this.o.me();
    if (this.race?.seed !== head.sd) {
      const course = me ? this.o.course() : null;
      this.race = course && new SharedRace(course, head.sd!, me!, this.o.name, this.o.send);
      this.lined = false;
    }
    this.race?.take(list, runners, dt, delay);
    if (!this.race?.joined) this.lined = false;
  }

  /** The player this is drawn for wears their runner's kit: as whom, and the number on their black shirt. */
  kitOf(id: string): { runner: RunnerId; shirt: number | null; won: boolean } | null {
    const runner = this.race?.runnerOf(id);
    // Yourself again once the race is over for you.
    return runner ? { runner, shirt: this.race!.shirtOf(id), won: this.race!.champion === id } : null;
  }
}
