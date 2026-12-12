// Race day at the Dipsea (specs/60-dipsea.md): Marshal June by the trail at Cardiac Hill, the
// countdown, the race on your own feet, what's said on the way, the results, and giving you back
// yourself at the end. The race itself is in dipsea.ts; drawing it is src/engine/game-dipsea.ts.
import type { Season } from '../net/town-clock';
import type { Point } from '../world/map';
import { clockTime, type Medal } from './activities';
import type { Wildlife } from './animals';
import type { HeroId } from './heroes';
import type { Running } from './mission-end';
import type { Monsters } from './monsters';
import type { Route } from './navigation';
import type { Simulation } from './simulation';
import { distanceText } from './units';
import {
  bestPlace,
  DipseaRace,
  dipseaLegs,
  dipseaMedal,
  dipseaRules,
  loadDipseaBests,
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
  /** June: how far past Cardiac and to the left of the trail she stands, and how near she talks to you, m. */
  june: { on: 6, off: -3.5, reach: 2.6, go: 1.8 },
  /** How far ahead of you the beacon runs, and how tall it stands: short, so it doesn't hide the pack ahead, m. */
  beacon: 60,
  tall: 5,
  /** Monsters keep this far from you, m. */
  clear: 180,
  /** A bubble stays up for `bubble` s; the chatty ones come no more often than every `chat` s. */
  bubble: 1.8,
  chat: 5,
};

type Speech = { name: string; color: string; text: string };

const voices = { june: '#ffd23a', you: '#8fe8ff', them: '#ffe3b0' };

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface DipseaDaySetting {
  storage: StorageLike | undefined;
  /** The course, traced the first time it's asked for; null on a map without it. */
  course: () => DipseaCourse | null;
  day: () => { season: Season; hour: number; shared: boolean };
  /** What else is running, by name, which has to end first. */
  busy: () => string | null;
  /** The town's animals and monsters, kept off the course while you race. */
  wildlife?: Pick<Wildlife, 'shy'>;
  monsters?: Pick<Monsters, 'options' | 'clear'>;
  /** You're dressed as this runner now, or yourself again (null). */
  changed: (runner: Runner | null) => void;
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
}

export class DipseaDay {
  phase: 'off' | 'countdown' | 'run' | 'over' = 'off';
  race: DipseaRace | null = null;
  bests: DipseaBests;
  /** Opens June's board. */
  openBoard: () => void = () => {};
  private readonly leg = dipseaLegs[0];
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
  private marshal: (Point & { yaw: number }) | null | undefined;

  constructor(private readonly o: DipseaDaySetting) {
    this.bests = loadDipseaBests(o.storage);
  }

  // ---- June ----

  /** Whether June's out today. */
  get here() {
    return this.o.day().season === 'summer' && this.june !== null;
  }

  /** Where June stands, facing the trail; null on a map without the Dipsea. */
  get june() {
    if (this.marshal === undefined) {
      const c = this.o.course();
      if (!c) this.marshal = null;
      else {
        const s = c.cardiac + dayRules.june.on;
        const at = c.main.at(s, dayRules.june.off),
          on = c.main.at(s, 0);
        this.marshal = { ...at, yaw: Math.atan2(-(on.x - at.x), -(on.z - at.z)) };
      }
    }
    return this.marshal;
  }

  /** Where the Activities tab puts you: in front of June, facing her. */
  beside() {
    const j = this.june;
    if (!j) return null;
    const { go } = dayRules.june;
    return { x: j.x - Math.sin(j.yaw) * go, z: j.z - Math.cos(j.yaw) * go, yaw: j.yaw + Math.PI };
  }

  /** What E does: a call to the runner in your way during a race, or a word with June. */
  action(game: Simulation): { label: string; run: () => void } | null {
    const race = this.race;
    if (race && this.phase === 'run') return race.inTheWay() ? { label: '“On your left!”', run: () => void (race.call() && this.say(voices.you, race.runner.name, 'On your left!')) } : null;
    if (this.phase === 'countdown') return null;
    const j = this.here ? this.june : null,
      w = game.walker;
    if (!j || game.mode !== 'foot' || w.airborne || Math.hypot(w.x - j.x, w.z - j.z) > dayRules.june.reach) return null;
    return { label: 'Talk to Marshal June', run: () => this.talk() };
  }

  /** June on why there's no race now, or null when there is. */
  private refusal(): string | null {
    const d = this.o.day();
    const when = raceDay(d.season, d.hour, d.shared);
    if (when === 'shared') return 'We only run this one on your own for now. Start a game by yourself and come find me.';
    if (when === 'later') return 'The Dipsea goes off in the morning, 6 to 11. Come back then, or set Time of day to Morning.';
    if (when === 'season') return 'The Dipsea’s a summer race. See you then!';
    const busy = this.o.busy();
    return busy ? `One thing at a time! Finish ${busy} first, then come run.` : null;
  }

  private talk() {
    const no = this.refusal();
    if (no) this.say(voices.june, 'Marshal June', no, 6);
    else this.openBoard();
  }

  // ---- The race ----

  /** Puts you in the race as `id` and starts the countdown; false if there's no race now. */
  start(id: RunnerId, game: Simulation): boolean {
    if (this.refusal() || game.helpless || game.mode !== 'foot' || (game.wanted && game.wanted.state !== 'clear')) {
      if (game.wanted && game.wanted.state !== 'clear') this.say(voices.june, 'Marshal June', 'Not with the police after you, dear.', 4);
      return false;
    }
    this.from = this.o.day().hour;
    this.begin(id, game);
    return true;
  }

  private begin(id: RunnerId, game: Simulation) {
    const course = this.o.course()!;
    const fresh = this.phase === 'off';
    const race = (this.race = new DipseaRace(course, this.leg, id, ++this.runs + Math.floor(this.from * 60)));
    if (game.jetpack?.worn) game.setPackDown();
    if (fresh) this.hero = game.hero;
    game.hero = null;
    game.armory.select(null);
    game.placeWalker(race.start);
    const over = () => this.phase === 'over';
    game.footRace = { get over() { return over(); }, pace: (dt, moving, push, heading) => race.pace(dt, moving, push, heading), bodies: (x, z) => race.bodies(x, z) };
    this.phase = 'countdown';
    this.left = dayRules.countdown;
    this.shown = 0;
    this.says = null;
    this.result = null;
    this.bestPlaceYet = race.standing;
    this.way = this.route(course);
    this.hold(game, true);
    this.o.changed(race.runner);
  }

  /** The way on down the trail to the line, for the directions and the maps. */
  private route(course: DipseaCourse): Route {
    const points: Point[] = [],
      lengths: number[] = [];
    const from = Math.floor(this.leg.from(course)),
      to = this.leg.to(course);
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
    this.race = null;
    this.phase = 'off';
    this.result = null;
    game.hero = this.hero;
    this.o.changed(null);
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
    this.finish(game);
    if (hour !== null) this.o.ended(hour);
  }

  /** The race, for X and the pause menu's End button. */
  running(game: Simulation): Running | null {
    return this.phase === 'countdown' || this.phase === 'run' ? { name: 'the Dipsea', end: () => this.quit(game) } : null;
  }

  canRetry() {
    const d = this.o.day();
    return this.race !== null && d.season === 'summer' && !d.shared;
  }

  /** Delete: the same runner from the start, at the hour it was. */
  retry(game: Simulation) {
    if (!this.canRetry() || game.helpless || game.mode !== 'foot') return false;
    this.begin(this.race!.runner.id, game);
    return true;
  }

  /** The hour the race holds the sky at, going on as you run; null with none on. */
  hour(): number | null {
    if (!this.race || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    return this.from + (this.race.time * dipseaRules.dayPace) / 3600;
  }

  step(dt: number, game: Simulation) {
    if (this.says && (this.says.left -= dt) <= 0) this.says = null;
    this.chatted = Math.max(0, this.chatted - dt);
    const race = this.race;
    if (!race) return;
    const d = this.o.day();
    if (this.phase === 'over') {
      // The rest of the field comes in behind you while the card is up.
      this.left -= dt;
      if (this.left < dayRules.over - dayRules.coast && game.footRace) this.release(game);
      race.step(dt, game.walker);
      race.events.length = 0;
      const end = race.course.main.at(race.to, 0);
      const off = Math.hypot(game.walker.x - end.x, game.walker.z - end.z) > 150;
      if (this.left <= 0 || game.mode !== 'foot' || game.knockedOut > 0 || off || d.shared || d.season !== 'summer') this.finish(game);
      return;
    }
    const why =
      d.season !== 'summer' ? 'The race is off: summer’s over'
      : d.shared ? 'The race is off: you’re in the shared town'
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
      this.left -= dt;
      const n = Math.ceil(this.left);
      if (n !== this.shown && n > 0) {
        this.shown = n;
        game.message(String(n), 1);
      }
      if (this.left > 0) return;
      race.go();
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

  /** Over the line: the place kept, the card up. */
  private home(game: Simulation) {
    const race = this.race!,
      r = race.result!;
    const hour = this.hour()!;
    const before = this.bests[this.leg.id]?.[race.runner.id];
    if (recordDipsea(this.bests, this.leg.id, race.runner.id, r)) saveDipseaBests(this.o.storage, this.bests);
    const medal = dipseaMedal(r.place);
    const first = race.runner.name.split(' ')[0];
    const compare = !before ? '' : r.place < before.place || (r.place === before.place && r.time < before.time) ? `Your best with ${first} yet · ` : `Best with ${first}: ${ordinal(before.place)} · `;
    this.result = {
      title: `The Dipsea · ${this.leg.name}`,
      rows: [
        ['Runner', race.runner.name],
        ['Time', clockTime(r.time)],
        ['You passed', String(r.passed)],
        ['Passed you', String(r.passedBy)],
      ],
      total: `${ordinal(r.place)} of ${dipseaRules.field + 1}${medal ? ` · ${medal[0].toUpperCase()}${medal.slice(1)}` : ''}`,
      medal,
      compare: `${compare}Delete to race again`,
    };
    this.phase = 'over';
    this.left = dayRules.over;
    this.o.ended(hour);
    game.message(r.place === 1 ? 'You won the Dipsea!' : `${ordinal(r.place)} over the line!`, 4);
  }

  /** News of your place as you reach each medal's. */
  private climb(game: Simulation) {
    const place = this.race!.standing;
    const { gold, silver, bronze } = dipseaRules.medals;
    for (const top of [1, gold, silver, bronze]) {
      if (place > top || this.bestPlaceYet <= top) continue;
      game.message(top === 1 ? 'You’re in the lead!' : `You’re in the top ${top}`, 2.5);
      break;
    }
    this.bestPlaceYet = Math.min(this.bestPlaceYet, place);
  }

  private say(color: string, name: string, text: string, seconds = dayRules.bubble) {
    this.says = { color, name, text, left: seconds };
  }

  /** What an event in the race says, in a bubble or at the top of the screen. */
  private tell(e: RaceEvent, game: Simulation) {
    const them = (r: Racer, text: string) => this.say(voices.them, r.name, text);
    /** The friendly ones, not too often. */
    const chat = (r: Racer, lines: string[]) => {
      if (this.chatted > 0 || this.says) return;
      this.chatted = dayRules.chat;
      them(r, lines[r.bib % lines.length]);
    };
    switch (e.kind) {
      case 'passed':
        return chat(e.racer, ['Go get ’em!', 'Nice running!', 'Looking strong!', 'See you at the beach!', 'Oh no you don’t!']);
      case 'passedBy':
        return chat(e.racer, ['Good work!', 'Come with me!', 'Almost to the sea!', 'Hang in there!']);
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
    return this.phase === 'over' ? this.result : null;
  }

  view(): DipseaView | null {
    const race = this.race;
    if (!race || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    const next = race.nextPack();
    return {
      place: ordinal(race.standing),
      of: dipseaRules.field + 1,
      legs: race.you.legs,
      spent: race.you.spent,
      wobble: race.wobble,
      pack: race.drafting,
      ahead: !next ? 'Nobody close ahead' : `${next.size > 1 ? `Pack of ${next.size}` : next.racer.name} · ${distanceText(next.gap)}`,
    };
  }

  objective(): { text: string; target: Point & { label: string; top: number }; note: string; way: Route; trace?: Point[] } | null {
    const race = this.race;
    if (!race || !this.way || (this.phase !== 'countdown' && this.phase !== 'run')) return null;
    const swoop = race.course.swoop,
      ahead = race.beacon(dayRules.beacon);
    return {
      text: `The Dipsea · ${distanceText(Math.max(0, race.to - race.you.s))} to the sea · ${clockTime(race.time)}`,
      target: { ...ahead, label: 'The course', top: race.course.height(ahead.x, ahead.z) + dayRules.tall },
      note: `You’ve passed ${race.passed} · ${race.passedBy} passed you`,
      way: this.way,
      ...(swoop && race.you.s < swoop.to ? { trace: swoop.line.points } : {}),
    };
  }

  /** What the Activities tab says. */
  status() {
    const best = bestPlace(this.bests, this.leg.id);
    return best ? `Best ${ordinal(best.place)} · ${runnerById.get(best.runner)!.name}` : 'Summer mornings, 6 to 11 am';
  }
}
