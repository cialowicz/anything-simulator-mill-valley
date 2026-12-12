// Mesozoic Mountain's story, Blackout (specs/45-mesozoic-mountain.md#the-story-blackout): the
// tour, the storm that takes the power, the crossing to the generator at Fort McDowell, the
// escape back to the landing, the round-up of strays, the radio on the summit and the night at
// Camp Reynolds. Everything it
// knows is in shared values, so alone it's this device's and on the home network the
// server's, for everyone.
import type { SharedState, StateRule } from '../net/shared-state';
import { stormRules } from './storm';

export type Stage = 'off' | 'tour' | 'outage' | 'crossing' | 'generator' | 'escape' | 'roundup' | 'radio' | 'camp' | 'done';
export type Action = 'start' | 'fuel' | 'fill' | 'prime' | 'breaker' | 'radio' | 'flare';
export const actions: Action[] = ['start', 'fuel', 'fill', 'prime', 'breaker', 'radio', 'flare'];

export const blackoutRules = {
  /** Close enough to use something, and to count as visiting a tour stop or reaching the generator, m. */
  reach: 3.5,
  visit: 25,
  primes: 2,
  breakers: 3,
  /** Seconds sheltering at Camp Reynolds while the storm blows itself out. */
  rest: 15,
  /**
   * The escape ends within this of the ranger post at the landing (m), once whatever chased
   * you has turned back, or this long after someone got there anyway (s); `staged` s longer while
   * the T. rex is at its kill or stopping short at the gate (specs/45-mesozoic-mountain.md#the-chase).
   */
  home: 70,
  turnBack: 20,
  staged: 30,
  /**
   * The power cut (specs/45-mesozoic-mountain.md#the-power-cut): seconds after the last tour stop
   * until the bolt that takes the power, and then while everyone works out what happened, before
   * the drive to the fort.
   */
  outage: { cut: 2.5, talk: 14 },
};

type Point = { x: number; z: number };

export interface BlackoutSpots {
  /** The ranger's post at the landing, where it starts. */
  ranger: Point;
  /** The tour's three stops, by the paddocks. */
  tour: Point[];
  /** The fuel can and the generator (with its breakers) at Fort McDowell. */
  fuel: Point;
  generator: Point;
  /** The summit's radio mast, the hut at Camp Reynolds, and where the Apache waits. */
  radio: Point;
  camp: Point;
  apache: Point;
  /** The tour stops' names, for directions; numbered stops without them. */
  tourNames?: string[];
}

/** The story's shared values and the park's, at their start. */
export function blackoutState(): Record<string, StateRule> {
  return {
    'bo:stage': { initial: 'off' },
    /** Which tour stops are visited, a bit each. */
    'bo:tour': { initial: 0 },
    'bo:fuel': { initial: false },
    'bo:fill': { initial: false },
    'bo:prime': { initial: 0 },
    'bo:breakers': { initial: 0 },
    'bo:strays': { initial: 0 },
    'bo:rest': { initial: 0 },
    /** The T. rex's chase on the escape: 0 not yet, 1 its first burst, 2 the lull, 3 its second burst, 4 over. */
    'bo:chase': { initial: 0 },
    /** How many of the story's sightings have been shown: the T. rex twice on the crossing, then the raptors. */
    'bo:sight': { initial: 0 },
    /** The fences are live. */
    'park:power': { initial: true },
    'park:storm': { initial: false },
    /** The Apache at Point Blunt has been earned. */
    'park:apache': { initial: false },
    /**
     * Who Jamie and Officer Brooks are with, and who Dr. Vance is with ('' nobody): free to
     * take, and only the one who has them hands them on or lets them go (src/gameplay/park-cast.ts).
     */
    'park:guide': { initial: '', allow: held('park:guide') },
    'park:vance': { initial: '', allow: held('park:vance') },
    /** Jamie and Officer Brooks brought to the landing: for everyone, said by the one they were with. */
    'park:safe': { initial: false, allow: (value, by, state) => value === true && state.get('park:guide') === by.id },
  };
}

/**
 * Your place in the story, saved playing alone (specs/45-mesozoic-mountain.md#saving-your-place):
 * the step a reload picks up at, the tour stops seen, and the generator's tasks done.
 */
export interface BlackoutSave {
  stage: Resumable;
  tour: number;
  fuel: boolean;
  fill: boolean;
  prime: number;
  breakers: number;
}

/** The steps a reload picks up at: the power cut as the crossing, nothing before or after the story. */
const resumable = ['tour', 'crossing', 'generator', 'escape', 'roundup', 'radio', 'camp'] as const;
type Resumable = (typeof resumable)[number];

/** Where the story is now, as a reload would pick it up; null before it starts and once it's done. */
export function blackoutSave(state: SharedState): BlackoutSave | null {
  const now = state.get('bo:stage') as Stage;
  const stage: Stage = now === 'outage' ? 'crossing' : now;
  if (!(resumable as readonly string[]).includes(stage)) return null;
  const at = stage === 'generator';
  return {
    stage: stage as Resumable,
    tour: state.get('bo:tour') as number,
    fuel: at && state.get('bo:fuel') === true,
    fill: at && state.get('bo:fill') === true,
    prime: at ? (state.get('bo:prime') as number) : 0,
    breakers: at ? (state.get('bo:breakers') as number) : 0,
  };
}

/** A saved place read back, or null for anything unreadable or out of range. */
export function readBlackoutSave(text: string | null): BlackoutSave | null {
  let v: unknown;
  try {
    v = JSON.parse(text ?? '');
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const count = (n: unknown, most: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= most;
  if (typeof o.stage !== 'string' || !(resumable as readonly string[]).includes(o.stage)) return null;
  if (!count(o.tour, 7) || !count(o.prime, blackoutRules.primes) || !count(o.breakers, blackoutRules.breakers - 1)) return null;
  if (typeof o.fuel !== 'boolean' || typeof o.fill !== 'boolean') return null;
  return { stage: o.stage as Resumable, tour: o.tour as number, fuel: o.fuel, fill: o.fill, prime: o.prime as number, breakers: o.breakers as number };
}

/** A companion's holder: anyone takes them while nobody has; the holder hands them on or lets go. */
export function held(name: string): NonNullable<StateRule['allow']> {
  return (value, by, state) => {
    const holder = state.get(name);
    if (typeof value !== 'string') return false;
    return holder === '' ? value === by.id : holder === by.id;
  };
}

const within = (a: Point, b: Point, r: number) => Math.hypot(a.x - b.x, a.z - b.z) <= r;

export interface StoryPlayer extends Point {
  sheltered: boolean;
  /** Which player; how fast they're driving a car (or bike), if they are; or, out of any vehicle on land (on foot, a horse, a hero), how fast they're going (m/s). */
  id?: string;
  driving?: number;
  going?: number;
}

export interface StoryWorldView {
  /** Predators out of their paddocks, to bring back. */
  strays(): number;
  /** Whether a flare thrown from `at` would lure one home, and throwing it. */
  flare?(at: Point): boolean;
  lure?(at: Point): void;
  /** Whether nothing that chased you is still close: the escape can end. */
  calm?(): boolean;
  /** Whether the T. rex is busy at its kill or stopping short at the gate: the escape waits a while longer. */
  staged?(): boolean;
}

/** Whether `chase` (the shared 'bo:chase') has the T. rex right behind someone. */
export const chasing = (chase: unknown) => chase === 1 || chase === 3;

export class Blackout {
  /** Seconds sheltered at the camp, and since someone reached the landing on the escape. */
  private rested = 0;
  private landed = -1;
  /** Seconds since the last tour stop was seen, through the power cut. */
  private dark = 0;

  constructor(
    readonly spots: BlackoutSpots,
    private readonly state: SharedState,
  ) {}

  get stage() {
    return this.state.get('bo:stage') as Stage;
  }

  private number(name: string) {
    return this.state.get(name) as number;
  }

  /** What a player at `at` could do now with E, or null. */
  offer(at: Point, world?: StoryWorldView): Action | null {
    const near = (p: Point) => within(at, p, blackoutRules.reach);
    const stage = this.stage;
    if ((stage === 'off' || stage === 'done') && near(this.spots.ranger)) return 'start';
    if (stage === 'generator') {
      if (!this.state.get('bo:fuel') && near(this.spots.fuel)) return 'fuel';
      if (!near(this.spots.generator) || !this.state.get('bo:fuel')) return null;
      if (!this.state.get('bo:fill')) return 'fill';
      return this.number('bo:prime') < blackoutRules.primes ? 'prime' : 'breaker';
    }
    if (stage === 'radio' && near(this.spots.radio)) return 'radio';
    if (stage === 'roundup' && world?.flare?.(at)) return 'flare';
    return null;
  }

  /** Does `action` for a player at `at`, if they may. */
  act(action: Action, at: Point, world?: StoryWorldView) {
    if (this.offer(at, world) !== action) return false;
    const s = this.state;
    switch (action) {
      case 'start': {
        this.quit();
        s.set('bo:stage', 'tour');
        return true;
      }
      case 'fuel':
        s.set('bo:fuel', true);
        return true;
      case 'fill':
        s.set('bo:fill', true);
        return true;
      case 'prime':
        s.set('bo:prime', this.number('bo:prime') + 1);
        return true;
      case 'breaker': {
        const n = this.number('bo:breakers') + 1;
        s.set('bo:breakers', n);
        if (n >= blackoutRules.breakers) {
          s.set('park:power', true);
          s.set('bo:stage', 'escape');
        }
        return true;
      }
      case 'radio':
        s.set('bo:stage', 'camp');
        return true;
      case 'flare':
        world?.lure?.(at);
        return true;
    }
  }

  /** Moves the story on by where the players are. */
  step(dt: number, players: StoryPlayer[], world: StoryWorldView) {
    const s = this.state;
    switch (this.stage) {
      case 'tour': {
        let mask = this.number('bo:tour');
        this.spots.tour.forEach((stop, i) => {
          if (players.some((p) => within(p, stop, blackoutRules.visit))) mask |= 1 << i;
        });
        s.set('bo:tour', mask);
        if (mask === (1 << this.spots.tour.length) - 1) {
          // The storm breaks; a moment later a bolt takes the power.
          s.set('park:storm', true);
          s.set('bo:stage', 'outage');
          this.dark = 0;
        }
        return;
      }
      case 'outage': {
        // The lamps die with the strike, the fences drop, and once it sinks in, the drive to the fort.
        const { cut, talk } = blackoutRules.outage;
        this.dark += dt;
        if (this.dark >= cut && s.get('park:power')) s.set('park:power', false);
        if (this.dark >= cut + talk) s.set('bo:stage', 'crossing');
        return;
      }
      case 'crossing':
        if (players.some((p) => within(p, this.spots.generator, blackoutRules.visit))) s.set('bo:stage', 'generator');
        return;
      case 'escape': {
        // Back at the landing: over once the danger has turned back, or after a while anyway.
        if (this.landed < 0 && players.some((p) => within(p, this.spots.ranger, blackoutRules.home))) this.landed = 0;
        if (this.landed < 0) return;
        this.landed += dt;
        if ((world.calm?.() ?? true) || this.landed >= blackoutRules.turnBack + (world.staged?.() ? blackoutRules.staged : 0)) {
          this.landed = -1;
          s.set('bo:stage', 'roundup');
        }
        return;
      }
      case 'roundup': {
        const out = world.strays();
        s.set('bo:strays', out);
        if (out === 0) s.set('bo:stage', 'radio');
        return;
      }
      case 'camp': {
        const sheltering = players.some((p) => p.sheltered && within(p, this.spots.camp, blackoutRules.visit));
        this.rested = sheltering ? this.rested + dt : 0;
        s.set('bo:rest', Math.floor(this.rested));
        if (this.rested >= blackoutRules.rest) {
          s.set('park:storm', false);
          s.set('park:apache', true);
          s.set('bo:stage', 'done');
        }
        return;
      }
      default:
        return;
    }
  }

  /**
   * Picks the story up from a save (specs/45-mesozoic-mountain.md#saving-your-place): at the start
   * of its step, with the storm and the power as that step has them.
   */
  resume(save: BlackoutSave) {
    this.quit();
    const s = this.state;
    const { stage } = save;
    const at = (...stages: Stage[]) => stages.includes(stage);
    s.set('bo:tour', save.tour);
    if (stage === 'generator') {
      s.set('bo:fuel', save.fuel);
      s.set('bo:fill', save.fill);
      s.set('bo:prime', save.prime);
      s.set('bo:breakers', save.breakers);
    }
    if (stage !== 'tour') s.set('park:storm', true);
    if (at('crossing', 'generator')) s.set('park:power', false);
    // The sightings are past once at the escape; the chase once at the round-up.
    if (!at('tour', 'crossing', 'generator')) s.set('bo:sight', 3);
    if (at('roundup', 'radio', 'camp')) s.set('bo:chase', 4);
    s.set('bo:stage', stage);
  }

  /** Gives it up (or starts over): the park as it was, keeping an Apache already earned. */
  quit() {
    const apache = this.state.get('park:apache') as boolean;
    const start = blackoutState();
    for (const [name, rule] of Object.entries(start)) this.state.set(name, rule.initial);
    if (apache) this.state.set('park:apache', true);
    this.rested = 0;
    this.landed = -1;
    this.dark = 0;
  }

  /** How fierce the storm is at this step (specs/45-mesozoic-mountain.md#how-fierce): 0 calm, 1 at its height. */
  fierceness() {
    const stage = this.stage;
    if (stage === 'tour') {
      const mask = this.number('bo:tour');
      const seen = this.spots.tour.filter((_, i) => mask & (1 << i)).length;
      return stormRules.gather[Math.min(seen, stormRules.gather.length - 1)];
    }
    return stage === 'off' || stage === 'done' ? 0 : stormRules.stages[stage];
  }

  /** What to do now, and where: the place's name labels it in the directions (specs/45-mesozoic-mountain.md#directions). */
  objective(): { text: string; target: Point | null; label?: string } {
    const s = this.state;
    const { spots } = this;
    switch (this.stage) {
      case 'off':
        return { text: 'Start the island story at the ranger post', target: spots.ranger, label: 'Ranger post' };
      case 'tour': {
        const mask = this.number('bo:tour');
        const next = spots.tour.findIndex((_, i) => !(mask & (1 << i)));
        const label = next < 0 ? undefined : (spots.tourNames?.[next] ?? `Tour stop ${next + 1}`);
        // Where to go, said plainly; the line under it names the place and how far.
        return { text: `Opening night: drive to tour stop ${next + 1} of ${spots.tour.length}`, target: spots.tour[next] ?? null, label };
      }
      case 'outage':
        return { text: s.get('park:power') ? 'Opening night: all three stops seen' : 'The lights just went out…', target: null };
      case 'crossing':
        return { text: 'The power is out! Get to Fort McDowell', target: spots.generator, label: 'Fort McDowell' };
      case 'generator': {
        if (!s.get('bo:fuel')) return { text: 'Get the fuel can by the hut · press E', target: spots.fuel, label: 'Fuel can' };
        const label = 'Generator';
        if (!s.get('bo:fill')) return { text: 'Fill the generator · press E', target: spots.generator, label };
        if (this.number('bo:prime') < blackoutRules.primes) return { text: `Prime the generator · press E (${this.number('bo:prime')} / ${blackoutRules.primes})`, target: spots.generator, label };
        return { text: `Throw the breakers · press E (${this.number('bo:breakers')} / ${blackoutRules.breakers})`, target: spots.generator, label };
      }
      case 'escape': {
        const chase = s.get('bo:chase');
        const text = chasing(chase) ? "The T. rex is behind you! Don't stop!" : chase === 2 || chase === 6 ? 'Keep going! Get to the landing' : 'Drive back to the landing at Ayala Cove';
        return { text, target: spots.ranger, label: 'Ayala Cove landing' };
      }
      case 'roundup':
        return { text: `Strays out: ${this.number('bo:strays')} · flare at their own pens`, target: null };
      case 'radio':
        return { text: 'Restore the radio on the summit', target: spots.radio, label: 'Radio mast' };
      case 'camp':
        return { text: `Ride out the storm in the hut at Camp Reynolds (${this.number('bo:rest')} / ${blackoutRules.rest} s)`, target: spots.camp, label: 'Camp Reynolds' };
      case 'done':
        return { text: 'The storm has passed. Your Apache waits at Point Blunt.', target: spots.apache, label: 'Point Blunt' };
    }
  }
}
