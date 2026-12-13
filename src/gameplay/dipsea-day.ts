// Race day at the Dipsea (specs/60-dipsea.md): Marshal June by the start at Lytton Square, the
// countdown, the race on your own feet, what's said on the way, the results, and giving you back
// yourself at the end. The race itself is in dipsea.ts; drawing it is src/engine/game-dipsea.ts.
import type { Season } from '../net/town-clock';
import type { Point } from '../world/map';
import { onStreet } from '../world/stairs';
import { clockTime, type Medal } from './activities';
import type { Wildlife } from './animals';
import { crowdRules, dipseaFans, gateTowers, waterCrew, type Fan, type KeptClear } from './dipsea-crowd';
import type { HeroId } from './heroes';
import type { Running } from './mission-end';
import type { Monsters } from './monsters';
import type { Route } from './navigation';
import type { Simulation } from './simulation';
import { distanceText } from './units';
import { SharedRace, type DipseaLink } from './dipsea-together';
import {
  bestPlace,
  blackShirt,
  DipseaRace,
  DipseaRun,
  dipseaMedal,
  dipseaRules,
  dipseaRunners,
  loadDipseaBests,
  minutesLost,
  ordinal,
  raceDay,
  recordDipsea,
  runnerById,
  saveDipseaBests,
  type DipseaBests,
  type DipseaCourse,
  type RaceEvent,
  type Racer,
  type Runner,
  type RunnerId,
} from './dipsea';

export const dayRules = {
  countdown: 3,
  /** How long the results stay up, and the field keeps coming in, s; you slow down over the first `coast`. */
  over: dipseaRules.retry,
  coast: 1.6,
  /** June: how far past the start gate and off the course she stands, first choice first, how near she talks to you, and how far in front of her Go puts you, m. */
  june: { on: [7, 10, 4, 13, 16], off: [-6.5, -7.5, -8.5, 6.5, 7.5], reach: 2.6, go: 1.8 },
  /** Delete asks first this far into a race, s, and waits this long for the second press. */
  sure: { after: 60, again: 4 },
  /** How far ahead of you the beacon runs, and how tall it stands: short, so it doesn't hide the pack ahead, m. */
  beacon: 60,
  tall: 5,
  /** In the last of it, m, the gate shows the way: the beacon's this tall, m, so it doesn't hide it. */
  gate: { from: 180, tall: 1.1 },
  /** Monsters keep this far from you, m. */
  clear: 180,
  /** A bubble stays up for `bubble` s; the chatty ones come no more often than every `chat` s. */
  bubble: 1.8,
  chat: 5,
  /** In the shared town: how long a race is kept for you with the connection gone, how long June waits to hear you're in, and no more than this often news of a friend going by, s. */
  adrift: 15,
  asked: 5,
  friends: 4,
  /** The most other players on the results card. */
  listed: 6,
};

type Speech = { name: string; color: string; text: string };

/** What people say as you go by each other: to Muir Woods, to Cardiac, and down to the sea. */
const chatter: Record<'out' | 'up' | 'down', { passed: string[]; passedBy: string[] }> = {
  out: {
    passed: ['Save some for Cardiac!', 'Nice running!', 'Good legs today!', 'Somebody’s in a hurry!', 'Oh no you don’t!'],
    passedBy: ['Good work!', 'Come with me!', 'Long way to go!', 'Pace yourself!'],
  },
  up: {
    passed: ['Go get ’em!', 'How are you still running?', 'Looking strong!', 'See you at the top!', 'Oh no you don’t!'],
    passedBy: ['Good work!', 'Come with me!', 'It goes up some more!', 'Hang in there!'],
  },
  down: {
    passed: ['Go get ’em!', 'Nice running!', 'Looking strong!', 'See you at the beach!', 'Oh no you don’t!'],
    passedBy: ['Good work!', 'Come with me!', 'Almost to the sea!', 'Hang in there!'],
  },
};

const voices = { june: '#ffd23a', you: '#8fe8ff', them: '#ffe3b0' };

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface DipseaDaySetting {
  storage: StorageLike | undefined;
  /** The course, traced the first time it's asked for; null on a map without it. */
  course: () => DipseaCourse | null;
  day: () => { season: Season; hour: number; shared: boolean; match?: boolean };
  /** The shared town's race, while you're in that town (specs/60-dipsea.md#together). */
  town?: () => DipseaLink | null;
  /** The shared town's race is on, whether you're in it or not, or over. */
  raceDay?: (on: boolean) => void;
  /** What else is running, by name, which has to end first. */
  busy: () => string | null;
  /** The town's animals and monsters, kept off the course while you race. */
  wildlife?: Pick<Wildlife, 'shy'>;
  monsters?: Pick<Monsters, 'options' | 'clear'>;
  /** You're dressed as this runner now, or yourself again (null). */
  changed: (runner: Runner | null) => void;
  /** The spectators: how many come of all that could, 0–1, and where somebody or something else stands. */
  crowd?: () => { share: number; clear: KeptClear[] };
  /** The race is done at this hour. */
  ended: (hour: number) => void;
}

/** The results, as the card shows them. */
export interface DipseaCard {
  title: string;
  rows: [string, string][];
  total: string;
  medal: Medal | null;
  compare: string;
  /** Off to the side, so you can be seen with the trophy. */
  aside: boolean;
}

/** What the strip at the top of the screen shows during a race. */
export interface DipseaView {
  place: string;
  of: number;
  legs: number;
  spent: boolean;
  wobble: number;
  pack: boolean;
  ahead: string;
  /** Walking up something steep. */
  walking: boolean;
  /** Together, how long until your group goes, s; null once it has. */
  wait: number | null;
}

/** June by the start. */
export type June = Point & { yaw: number };

/** `far` m in front of somebody. */
const inFront = (p: Point & { yaw: number }, far: number): Point => ({ x: p.x - Math.sin(p.yaw) * far, z: p.z - Math.cos(p.yaw) * far });

export class DipseaDay {
  phase: 'off' | 'countdown' | 'run' | 'over' = 'off';
  /** The race you're in; or, in the shared town, the one that's on. */
  race: DipseaRun | null = null;
  bests: DipseaBests;
  /** The spectators out for this race. */
  fans: Fan[] = [];
  private solids = new Map<string, KeptClear[]>();
  /** Opens June's board. */
  openBoard: () => void = () => {};
  private left = 0;
  private shown = 0;
  /** The hour the race started at. */
  private from = 8;
  private hero: HeroId | null = null;
  private says: (Speech & { left: number }) | null = null;
  private chatted = 0;
  private runs = 0;
  private result: DipseaCard | null = null;
  private bestPlaceYet = Infinity;
  private way: Route | null = null;
  private keptOff: { x: number; z: number; radius: number } | null = null;
  private sweep = 0;
  private post: June | null | undefined;
  private asked = -Infinity;
  /** How long since you asked to run in the shared town's race, and since it was lost touch with, s. */
  private entering: number | null = null;
  private adrift = 0;
  /** The race you're done with: you only look on. */
  private retired: SharedRace | null = null;
  private friendly = 0;

  constructor(private readonly o: DipseaDaySetting) {
    this.bests = loadDipseaBests(o.storage);
  }

  // ---- June ----

  /** Where June stands by the start, facing the street; null on a map without the Dipsea. */
  private place(): June | null {
    if (this.post !== undefined) return this.post;
    const c = this.o.course();
    if (!c) return (this.post = null);
    const { on, off: sides, go } = dayRules.june;
    const at = (along: number, side: number): June => {
      const p = c.main.at(c.gate + along, side),
        q = c.main.at(c.gate + along, 0);
      return { ...p, yaw: Math.atan2(-(q.x - p.x), -(q.z - p.z)) };
    };
    const streets = c.streets(c.main.at(c.gate, 0), 40);
    const off = (p: Point) => !streets.some((e) => onStreet(p, e, 0.3));
    // The first place that's clear for her, and for you in front of her, and out of the street.
    for (const along of on)
      for (const side of sides) {
        const p = at(along, side),
          you = inFront(p, go);
        if (off(p) && off(you) && !c.blocked(p.x, p.z, 0.5) && !c.blocked(you.x, you.z, 0.4)) return (this.post = p);
      }
    return (this.post = at(on[0], sides[0]));
  }

  /** June, all summer; null the rest of the year. */
  june(): June | null {
    return this.o.day().season === 'summer' ? this.place() : null;
  }

  private prize: June | null | undefined;
  /** June's little table with the trophy on it, beside her; null with no room for it. */
  table(): June | null {
    if (this.prize !== undefined) return this.prize;
    const j = this.place(),
      c = this.o.course();
    if (!j || !c) return (this.prize = null);
    const streets = c.streets(j, 12);
    for (const far of [1.15, 1.5, 0.95])
      for (const side of [1, -1]) {
        const p = { x: j.x + Math.cos(j.yaw) * far * side, z: j.z - Math.sin(j.yaw) * far * side };
        if (!c.blocked(p.x, p.z, 0.4) && !streets.some((e) => onStreet(p, e, 0.35))) return (this.prize = { ...p, yaw: j.yaw });
      }
    return (this.prize = null);
  }

  /** Where the trophy is: in your hands having won, on June's table, or (null) away, at the finish or till summer. */
  get trophy(): 'you' | 'june' | null {
    // Together, whoever's won it has it.
    if (this.race instanceof SharedRace && this.race.champion && !this.race.result) return null;
    if (this.phase === 'over') return this.race?.result?.place === 1 ? 'you' : null;
    return this.phase === 'off' && this.june() ? 'june' : null;
  }

  /** Minutes of head start `id` has lost for winning lately. */
  lost(id: RunnerId) {
    return minutesLost(this.bests[id]);
  }
  /** The number on `id`'s black shirt, or null. */
  shirt(id: RunnerId) {
    return blackShirt(this.bests[id]);
  }

  /** Whether the start gate stands: on race mornings, and as long as a race lasts. */
  gateUp() {
    const d = this.o.day();
    return this.race !== null || raceDay(d.season, d.hour, d.match) === 'open';
  }

  /** Where the Activities tab puts you: in front of June, facing her. */
  beside() {
    const j = this.place();
    return j ? { ...inFront(j, dayRules.june.go), yaw: j.yaw + Math.PI } : null;
  }

  /** What E does: a call to the runner in your way during a race, or a word with June. */
  action(game: Simulation): { label: string; run: () => void } | null {
    const race = this.race;
    if (race && this.phase === 'run') return race.inTheWay() ? { label: '“On your left!”', run: () => void (race.call() && this.say(voices.you, race.runner.name, 'On your left!')) } : null;
    if (this.phase === 'countdown') return null;
    const w = game.walker,
      j = this.june();
    if (!j || game.mode !== 'foot' || w.airborne || Math.hypot(w.x - j.x, w.z - j.z) > dayRules.june.reach) return null;
    return { label: 'Talk to Marshal June', run: () => this.talk() };
  }

  /** June on why there's no race now, or null when there is. */
  private refusal(): string | null {
    const d = this.o.day();
    const when = raceDay(d.season, d.hour, d.match);
    const on = this.link()?.race ?? null;
    if (when === 'season') return 'The Dipsea’s a summer race. See you then!';
    if (when === 'match') return 'Not in the middle of a match! Come and see me after.';
    if (on) {
      if (on.finishing) return 'They’re still coming in! Give me half a minute, then we’ll line up another.';
      if (dipseaRunners.every((r) => on.gone(r.id, this.lost(r.id)))) return 'They’ve all gone, over the mountain! I’ll start another when the last of them’s home.';
    } else if (when === 'later') return `The Dipsea goes off in the morning, 6 to 11. Come back then, or ${d.shared ? 'have the host ' : ''}set Time of day to Morning.`;
    const busy = this.o.busy();
    return busy ? `One thing at a time! Finish ${busy} first, then come run.` : null;
  }

  private talk() {
    const no = this.refusal();
    if (no) this.say(voices.june, 'Marshal June', no, 6);
    else this.openBoard();
  }

  // ---- The race ----

  /** Puts you on the start line as `id` and starts the countdown; false if there's no race now. */
  start(id: RunnerId, game: Simulation): boolean {
    if (this.refusal() || game.helpless || game.mode !== 'foot' || (game.wanted && game.wanted.state !== 'clear')) {
      if (game.wanted && game.wanted.state !== 'clear') this.say(voices.june, 'Marshal June', 'Not with the police after you, dear.', 4);
      return false;
    }
    const link = this.link();
    if (link) {
      // The server puts you in it: you line up when it says so.
      if (link.race?.gone(id, this.lost(id))) return false;
      link.enter(id, this.lost(id), this.shirt(id));
      this.entering = 0;
      return true;
    }
    this.from = this.o.day().hour;
    this.begin(id, game);
    return true;
  }

  /** The shared town's race, while you're in that town. */
  private link() {
    return this.o.day().shared ? (this.o.town?.() ?? null) : null;
  }

  private begin(id: RunnerId, game: Simulation) {
    const course = this.o.course()!;
    const race = (this.race = new DipseaRace(course, id, ++this.runs + Math.floor(this.from * 60), course.start, this.lost(id)));
    this.gather(race, course);
    this.lineUp(race, game);
    this.left = dayRules.countdown;
    this.hold(game, true);
    this.o.changed(race.runner);
  }

  /** You on the line, as your runner, with only your feet. */
  private lineUp(race: DipseaRun, game: Simulation) {
    const fresh = this.phase === 'off';
    if (game.jetpack?.worn) game.setPackDown();
    if (fresh) this.hero = game.hero;
    game.hero = null;
    game.armory.select(null);
    game.placeWalker(race.start);
    const over = () => this.phase === 'over';
    game.footRace = { get over() { return over(); }, get walking() { return race.you.walking; }, pace: (dt, moving, push, heading) => race.pace(dt, moving, push, heading), bodies: (x, z) => [...race.bodies(x, z), ...this.standing(x, z)] };
    this.phase = 'countdown';
    this.shown = 0;
    this.says = null;
    this.result = null;
    this.bestPlaceYet = race.onCourseFor;
    this.asked = -Infinity;
    this.way = this.route(race.course);
  }

  /** The crowd comes out, round the runners waiting and whoever else is there. */
  private gather(race: DipseaRun, course: DipseaCourse) {
    const { share, clear } = this.o.crowd?.() ?? { share: 1, clear: [] };
    const june = this.place(),
      you = this.beside(),
      towers = gateTowers(course);
    const kept = [...clear, ...towers];
    if (june) kept.push({ ...june, radius: 1 });
    const prize = this.table();
    if (prize) kept.push({ ...prize, radius: 0.5 });
    if (you) kept.push({ ...you, radius: 0.7 });
    this.fans = dipseaFans(course, race.penBack, kept, share);
    this.solids = new Map();
    const water = course.tables.flatMap((t) => [...[-0.6, 0, 0.6].map((d) => ({ x: t.x + d * Math.cos(t.yaw), z: t.z - d * Math.sin(t.yaw), radius: 0.35 })), ...waterCrew(t).map((p) => ({ x: p.x, z: p.z, radius: crowdRules.radius }))]);
    for (const b of [...this.fans.map((f) => ({ x: f.x, z: f.z, radius: crowdRules.radius })), ...towers, ...water]) {
      const key = `${Math.floor(b.x / 4)},${Math.floor(b.z / 4)}`;
      const list = this.solids.get(key);
      if (list) list.push(b);
      else this.solids.set(key, [b]);
    }
  }

  /** The spectators and the gates' towers round a place, solid. */
  private standing(x: number, z: number): KeptClear[] {
    const [i, j] = [Math.floor(x / 4), Math.floor(z / 4)];
    const out: KeptClear[] = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) out.push(...(this.solids.get(`${i + di},${j + dj}`) ?? []));
    return out;
  }

  /** The way on down the trail to the line, for the directions and the maps. */
  private route(course: DipseaCourse): Route {
    const points: Point[] = [],
      lengths: number[] = [];
    const from = Math.floor(course.start),
      to = course.length;
    for (let s = from; s < to; s += 6) points.push(course.main.at(s, 0));
    points.push(course.main.at(to, 0));
    let length = 0;
    points.forEach((p, i) => {
      if (i) length += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      lengths.push(length);
    });
    return { points, lengths, length, legs: [], turns: [], target: points[points.length - 1] };
  }

  /** Keeps monsters, coyotes and lions off the course while the race is on. */
  private hold(game: Simulation, on: boolean) {
    const { wildlife, monsters } = this.o;
    if (wildlife) wildlife.shy = on;
    if (!monsters) return;
    const safe = monsters.options.safe;
    if (this.keptOff) safe.splice(safe.indexOf(this.keptOff), 1);
    this.keptOff = null;
    if (!on) return;
    const w = game.walker;
    safe.push((this.keptOff = { x: w.x, z: w.z, radius: dayRules.clear }));
    monsters.clear((x, z) => Math.hypot(x - w.x, z - w.z) < dayRules.clear);
  }

  /** You're yourself again, and the race is gone. */
  private finish(game: Simulation) {
    this.release(game);
    // The town's race goes on without you, for you to watch.
    if (this.race instanceof SharedRace) this.retired = this.race;
    else this.clear();
    this.phase = 'off';
    this.result = null;
    game.hero = this.hero;
    this.o.changed(null);
  }

  /** No race: the crowd goes home. */
  private clear() {
    this.race = null;
    this.fans = [];
    this.solids.clear();
  }

  /** Off the course: your own pace again, and the mountain back to normal. */
  private release(game: Simulation) {
    game.footRace = null;
    this.hold(game, false);
  }

  /** X twice, or fast travel: out of it. */
  quit(game: Simulation) {
    if (this.phase === 'off') return;
    const hour = this.hour();
    if (this.race instanceof SharedRace) this.o.town?.()?.quit();
    this.finish(game);
    if (hour !== null) this.o.ended(hour);
  }

  /** The race, for X and the pause menu's End button. */
  running(game: Simulation): Running | null {
    return this.phase === 'countdown' || this.phase === 'run' ? { name: 'the Dipsea', end: () => this.quit(game) } : null;
  }

  canRetry() {
    const d = this.o.day();
    return this.race instanceof DipseaRace && d.season === 'summer' && !d.shared;
  }

  /** Delete: the same runner from the start, at the hour it was. Well into a race, only the second press of two. */
  retry(game: Simulation) {
    if (!this.canRetry() || game.helpless || game.mode !== 'foot') return false;
    const { after, again } = dayRules.sure;
    if (this.phase === 'run' && this.race!.time > after && game.time - this.asked > again) {
      this.asked = game.time;
      game.message('Start the race again? Once more to be sure', again);
      return false;
    }
    this.begin(this.race!.runner.id, game);
    return true;
  }

  /** The hour the race holds the sky at, going on as you run; null with none on. */
  hour(): number | null {
    if (!(this.race instanceof DipseaRace) || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    return this.from + (this.race.time * dipseaRules.dayPace) / 3600;
  }

  step(dt: number, game: Simulation) {
    if (this.says && (this.says.left -= dt) <= 0) this.says = null;
    this.chatted = Math.max(0, this.chatted - dt);
    this.friendly = Math.max(0, this.friendly - dt);
    if (this.together(dt, game)) return;
    const race = this.race;
    if (!race) return;
    const shared = race instanceof SharedRace;
    const d = this.o.day();
    if (this.phase === 'over') {
      // The rest of the field comes in behind you while the card is up.
      this.left -= dt;
      if (this.left < dayRules.over - dayRules.coast && game.footRace) this.release(game);
      race.step(dt, game.walker);
      race.events.length = 0;
      const end = race.course.main.at(race.to, 0);
      const off = Math.hypot(game.walker.x - end.x, game.walker.z - end.z) > 150;
      if (this.left <= 0 || game.mode !== 'foot' || game.knockedOut > 0 || off || (d.shared && !shared) || d.season !== 'summer') {
        // The others see you as yourself again.
        if (shared) this.o.town?.()?.quit();
        this.finish(game);
      }
      return;
    }
    const why =
      d.season !== 'summer' ? 'The race is off: summer’s over'
      : d.shared && !shared ? 'The race is off: you’re in the shared town'
      : game.mode !== 'foot' || game.horses?.riding ? 'You’re out of the race: no rides!'
      : game.knockedOut > 0 ? ''
      : null;
    if (why !== null) {
      this.quit(game);
      if (why) game.message(why, 4);
      return;
    }
    // Powers and weapons stay out of it.
    if (game.hero) {
      this.hero = game.hero;
      game.hero = null;
    }
    if (game.armory.current) game.armory.select(null);
    if (this.phase === 'countdown') {
      if (shared) race.step(dt, game.walker);
      this.left = shared ? race.wait : this.left - dt;
      const n = Math.ceil(this.left);
      if (n !== this.shown && n > 0 && n <= dayRules.countdown) {
        this.shown = n;
        game.message(String(n), 1);
      }
      if (shared ? !race.going : this.left > 0) return;
      race.go();
      this.bestPlaceYet = race.onCourseFor;
      this.phase = 'run';
      game.message('Go! Hold Shift to push', 2.5);
      return;
    }
    if (this.keptOff) {
      this.keptOff.x = game.walker.x;
      this.keptOff.z = game.walker.z;
      if ((this.sweep -= dt) <= 0) {
        this.sweep = 1;
        const { x, z } = this.keptOff;
        this.o.monsters?.clear((mx, mz) => Math.hypot(mx - x, mz - z) < dayRules.clear);
      }
    }
    race.step(dt, game.walker);
    for (const e of race.events.splice(0)) this.tell(e, game);
    this.climb(game);
    if (race.out) {
      const out = race.out;
      this.quit(game);
      game.message(`${out}: you’re out of the race`, 5);
    } else if (race.result) this.home(game);
  }

  /**
   * The shared town's race (specs/60-dipsea.md#together): keeps up with the server's, puts you on
   * the line once you're in it, and looks on while you aren't. True if that's all there is to do.
   */
  private together(dt: number, game: Simulation): boolean {
    const d = this.o.day(),
      link = this.o.town?.() ?? null;
    const mine = this.race instanceof SharedRace ? this.race : null;
    if (!link || !d.shared) {
      this.entering = null;
      if (!mine) return false;
      // The connection may come back: your place is kept a while.
      const running = this.phase === 'countdown' || this.phase === 'run';
      if (running && (this.adrift += dt) < dayRules.adrift) {
        mine.drift(dt);
        return false;
      }
      if (running) game.message('You lost the others: the race is off', 4);
      if (this.phase !== 'off') this.finish(game);
      if (link) link.race = null;
      this.over();
      return false;
    }
    this.adrift = 0;
    // A race alone, brought into the town: that one's over (step() says so).
    if (this.race && !mine) return false;
    if (link.race !== mine) {
      if (this.phase === 'countdown' || this.phase === 'run') game.message('The race is off', 4);
      if (this.phase !== 'off') this.finish(game);
      if (mine) this.over();
      const on = link.race;
      if (on) {
        this.race = on;
        this.o.raceDay?.(true);
        this.gather(on, on.course);
        if (on.stage === 'gather' && !on.joined && on.caller && this.entering === null) game.message(`${on.caller} called the Dipsea! Marshal June at Lytton Square has a place for you`, 6);
      }
    }
    const race = link.race;
    if (this.entering !== null && (this.entering += dt) > dayRules.asked) {
      this.entering = null;
      if (!race?.joined) this.say(voices.june, 'Marshal June', 'Too late for that one, dear! Pick another.', 4);
    }
    if (!race) return true;
    if (race.joined && !link.lined) {
      this.entering = null;
      link.lined = true;
      if (game.helpless || game.mode !== 'foot') {
        link.quit();
        return true;
      }
      this.retired = null;
      this.lineUp(race, game);
      this.o.changed(race.runner);
    }
    if (race.joined && this.retired !== race) return false;
    if (this.phase !== 'off') {
      // The server has you out of it.
      this.finish(game);
      game.message('You’re out of the race', 4);
    }
    race.step(dt, game.walker);
    race.events.length = 0;
    return true;
  }

  /** The town's race is over. */
  private over() {
    this.clear();
    this.retired = null;
    this.o.raceDay?.(false);
  }

  /** Over the line: the place kept, the card up. */
  private home(game: Simulation) {
    const race = this.race!,
      r = race.result!;
    const hour = this.hour();
    const before = this.bests[race.runner.id];
    recordDipsea(this.bests, race.runner.id, { place: r.place, time: r.time });
    saveDipseaBests(this.o.storage, this.bests);
    const later = this.lost(race.runner.id);
    const medal = dipseaMedal(r.place);
    const first = race.runner.name.split(' ')[0];
    const compare = !before ? '' : r.place < before.place || (r.place === before.place && r.time < before.time) ? `Your best with ${first} yet · ` : `Best with ${first}: ${ordinal(before.place)} · `;
    this.result = {
      title: 'The Dipsea',
      rows: [
        ['Runner', race.runner.name],
        ['Time', clockTime(r.time)],
        ['You passed', String(r.passed)],
        ['Passed you', String(r.passedBy)],
        ...(r.place <= dipseaRules.honors.shirts ? [['Black shirt', `No. ${r.place}`] as [string, string]] : []),
        ...(r.place === 1 ? [['Next start', `${later} minute${later > 1 ? 's' : ''} later`] as [string, string]] : []),
      ],
      total: `${ordinal(r.place)} of ${race.total}${medal ? ` · ${medal[0].toUpperCase()}${medal.slice(1)}` : ''}`,
      medal,
      compare: race instanceof SharedRace ? compare.replace(/ · $/, '') || 'June starts the next one once everybody’s home' : `${compare}Delete to race again`,
      aside: r.place === 1,
    };
    this.phase = 'over';
    this.left = dayRules.over;
    if (hour !== null) this.o.ended(hour);
    game.message(r.place === 1 ? 'You won the Dipsea!' : `${ordinal(r.place)} over the line${r.place <= dipseaRules.honors.shirts ? ': a black shirt' : ''}!`, 4);
  }

  /** News of your place as you reach each medal's. */
  private climb(game: Simulation) {
    const race = this.race!,
      place = race.onCourseFor;
    const { gold, silver, bronze } = dipseaRules.medals;
    for (const top of [1, gold, silver, bronze]) {
      if (place > top || this.bestPlaceYet <= top) continue;
      game.message(top > 1 ? `On course for the top ${top}` : race.standing === 1 ? 'You’re in the lead!' : 'On course to win!', 2.5);
      break;
    }
    this.bestPlaceYet = Math.min(this.bestPlaceYet, place);
  }

  private say(color: string, name: string, text: string, seconds = dayRules.bubble) {
    this.says = { color, name, text, left: seconds };
  }

  /** What an event in the race says, in a bubble or at the top of the screen. */
  private tell(e: RaceEvent, game: Simulation) {
    const { course, you } = this.race!;
    const lines = chatter[you.s < course.woods ? 'out' : you.s < course.cardiac ? 'up' : 'down'];
    const them = (r: Racer, text: string) => this.say(voices.them, r.name, text);
    /** The friendly ones, not too often. */
    const chat = (r: Racer, words: string[]) => {
      if (this.chatted > 0 || this.says) return;
      this.chatted = dayRules.chat;
      them(r, words[r.bib % words.length]);
    };
    /** A friend going by is news, not chatter. */
    const friend = (words: string) => {
      if (this.friendly > 0) return;
      this.friendly = dayRules.friends;
      game.message(words, 2.5);
    };
    switch (e.kind) {
      case 'passed':
        return e.racer.player ? friend(`You passed ${e.racer.name}!`) : chat(e.racer, lines.passed);
      case 'passedBy':
        return e.racer.player ? friend(`${e.racer.name} passed you!`) : chat(e.racer, lines.passedBy);
      case 'friendHome':
        return game.message(`${e.racer.name} is home: ${ordinal(e.place)}`, 3);
      case 'theirCall':
        return them(e.racer, 'On your left!');
      case 'yield':
        return them(e.racer, ['Go ahead!', 'All yours!', 'Go for it!'][e.racer.bib % 3]);
      case 'startled':
        return them(e.racer, 'Whoa!');
      case 'unheard':
        return them(e.racer, '(Headphones in.)');
      case 'heels':
        return them(e.racer, 'Hey, my heels!');
      case 'wobble':
        return game.message('You’re wobbling: ease off!', 1.5);
      case 'stumble':
        return game.message('You stumbled!', 1.5);
      case 'spent':
        return game.message('Your legs are gone: sit in a pack', 2.5);
      case 'offCourse':
        return game.message('Off the course: back to the ribbons!', 3);
      case 'water':
        return this.say(voices.them, 'Volunteer', ['Water! Good job!', 'Here you go!', 'Drink up, keep moving!'][course.tables.indexOf(e.table) % 3]);
      case 'mark':
        return game.message(e.split ? `${e.text} · on course for ${ordinal(this.race!.onCourseFor)}` : e.text, e.split ? 4 : 2.5);
      case 'out':
        // Said once you're yourself again, in step().
        return;
    }
  }

  // ---- For the screen ----

  speech(): Speech | null {
    return this.says;
  }

  card() {
    if (this.phase !== 'over' || !this.result) return null;
    const race = this.race;
    if (!(race instanceof SharedRace) || !race.friends.length) return this.result;
    // The other players as they come in: the same card until something on it changes.
    const rank = (id: string) => race.placeHome(id) ?? Infinity;
    const list = [...race.friends].sort((a, b) => rank(a.player!) - rank(b.player!) || b.s - a.s);
    const rows = list.slice(0, dayRules.listed).map((f): [string, string] => [f.name, Number.isFinite(rank(f.player!)) ? ordinal(rank(f.player!)) : f.waiting ? 'Yet to start' : 'Still running']);
    if (list.length > rows.length) rows.push(['And', `${list.length - rows.length} more`]);
    const key = JSON.stringify(rows);
    if (this.listed?.of !== this.result || this.listed.key !== key) this.listed = { of: this.result, key, card: { ...this.result, rows: [...this.result.rows, ...rows] } };
    return this.listed.card;
  }
  private listed: { of: DipseaCard; key: string; card: DipseaCard } | null = null;

  view(): DipseaView | null {
    const race = this.race;
    if (!race || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    const next = race.nextPack(),
      behind = next ? null : race.chaser(),
      water = race.nextTable();
    return {
      wait: race instanceof SharedRace && this.phase === 'countdown' ? race.wait : null,
      place: ordinal(race.standing),
      of: race.total,
      legs: race.you.legs,
      spent: race.you.spent,
      wobble: race.wobble,
      pack: race.drafting,
      walking: race.you.walking,
      ahead: water ? `Water ahead: keep ${water.side > 0 ? 'right' : 'left'}` : !next ? (behind ? `${behind.racer.name} · ${distanceText(behind.gap)} behind` : 'Nobody close by') : `${next.size > 1 ? `Pack of ${next.size}` : next.racer.name} · ${distanceText(next.gap)}`,
    };
  }

  objective(): { text: string; target: Point & { label: string; top: number }; note: string; way: Route; trace?: Point[] } | null {
    const race = this.race;
    if (!race || !this.way || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    if (race instanceof SharedRace && this.phase === 'countdown') {
      const gate = race.course.main.at(race.course.gate, 0);
      return { text: `You go in ${clockTime(Math.ceil(race.wait)).replace(/\.\d+$/, '')}`, target: { ...gate, label: 'Start', top: race.course.height(gate.x, gate.z) + dayRules.tall }, note: this.others(race), way: this.way };
    }
    const cut = race.course.cuts.find((c) => race.you.s < c.to && c.to < race.to),
      ahead = race.beacon(dayRules.beacon);
    return {
      text: `${distanceText(Math.max(0, race.to - race.you.s))} to the sea · ${clockTime(race.time)}`,
      target: { ...ahead, label: 'The course', top: race.course.height(ahead.x, ahead.z) + (race.to - race.you.s < dayRules.gate.from ? dayRules.gate.tall : dayRules.tall) },
      note: `On course for ${ordinal(race.onCourseFor)} · ${(race instanceof SharedRace && this.others(race)) || `passed ${race.passed} · ${race.passedBy} passed you`}`,
      way: this.way,
      ...(cut ? { trace: cut.line.points } : {}),
    };
  }

  /** Where the other players in your race are: who goes when while you wait, and then the nearest ahead and behind. */
  private others(race: SharedRace) {
    if (this.phase === 'countdown')
      return race.friends
        .slice(0, 3)
        .map((f) => {
          const after = Math.round(race.until(f.minutes) - race.wait);
          return !f.waiting ? `${f.name} is away` : after === 0 ? `${f.name} goes with you` : `${f.name} goes ${Math.abs(after)} s ${after > 0 ? 'after' : 'before'} you`;
        })
        .join(' · ');
    const { ahead, behind } = race.nearFriends();
    return [ahead && `${ahead.racer.name} ${distanceText(ahead.gap)} ahead`, behind && `${behind.racer.name} ${distanceText(behind.gap)} behind`].filter(Boolean).join(' · ');
  }

  /** For June's board, with the shared town's race called: what it says, who's running as whom, and whose groups have gone. */
  lineup(): { words: string; by: (id: RunnerId) => string[]; gone: (id: RunnerId) => boolean } | null {
    const race = this.link()?.race;
    if (!race) return null;
    const first = Math.max(0, Math.ceil(race.toFirst));
    const words = race.stage === 'run' ? '“They’re off! There’s still time to run as anyone whose group hasn’t gone.”' : `“${race.caller ?? 'You'} called it! The first group goes in ${first} second${first === 1 ? '' : 's'}. Who’s running?”`;
    return { words, by: (id) => race.pickedBy(id), gone: (id) => race.gone(id, this.lost(id)) };
  }

  /** What the Activities tab says. */
  status() {
    if (this.phase === 'off' && this.race instanceof SharedRace && this.race.stage === 'gather') return 'Lining up now: see Marshal June';
    const best = bestPlace(this.bests);
    return best ? `Best ${ordinal(best.place)} · ${runnerById.get(best.runner)!.name}` : 'Summer mornings, 6 to 11 am';
  }
}
