// When Mesozoic Mountain's people say what (specs/45-mesozoic-mountain.md#the-people): the
// captions, one line at a time, and the narrator that watches the tour and story for each
// moment. Each device runs its own, from the shared story and what's around its player.
import { chasing } from './blackout';
import { scenes, type Line, type Scene, type SceneId, type Speaker } from './park-script';

export const banterRules = {
  /** Seconds a line shows: a base, and so much a letter, to a most; and the pause between. */
  base: 1.6,
  letter: 0.055,
  most: 6,
  pause: 0.25,
  /** Seconds of quiet before more chatter: driving on the tour, and after the power cut. */
  chat: 14,
  idle: 24,
  /** Into the chase, they comment again. */
  chaseMid: 10,
};

export class Banter {
  private queue: (Line & { keep: boolean })[] = [];
  private current: Line | null = null;
  private left = 0;
  private time = 0;
  private readonly played = new Map<string, number>();
  /** Seconds since anyone spoke. */
  quiet = 0;

  /** Queues a scene, if it may play and anyone in it is there. */
  say(id: string, scene: Scene, present: ReadonlySet<Speaker>) {
    const last = this.played.get(id);
    if (last !== undefined && (scene.again === undefined || this.time - last < scene.again)) return false;
    const lines = scene.lines.filter((l) => present.has(l.who));
    if (!lines.length) return false;
    this.played.set(id, this.time);
    const queued = lines.map((l) => ({ ...l, keep: !!scene.keep }));
    if (scene.urgent) {
      // In ahead of everything; the chatter waiting is dropped.
      this.queue = [...queued, ...this.queue.filter((l) => l.keep)];
      this.current = null;
      this.left = 0;
    } else this.queue.push(...queued);
    this.quiet = 0;
    return true;
  }

  /** The line showing now, `dt` seconds on. */
  update(dt: number): Line | null {
    this.time += dt;
    this.left -= dt;
    if (this.current && this.left > 0) return this.current;
    if (this.left > -banterRules.pause && this.current) return null;
    const next = this.queue.shift() ?? null;
    this.current = next;
    if (next) {
      this.left = Math.min(banterRules.most, banterRules.base + next.text.length * banterRules.letter);
      this.quiet = 0;
    } else this.quiet += dt;
    return next;
  }

  /** Drops what's waiting to be said: the moment for it has passed. */
  moveOn() {
    this.queue = [];
  }

  /** Forgets everything said, for a new tour. */
  reset() {
    this.queue = [];
    this.current = null;
    this.left = 0;
    this.played.clear();
    this.quiet = 0;
  }
}

/** What the narrator sees each frame. */
export interface ParkContext {
  stage: string;
  /** Tour stops visited. */
  tourSeen: number;
  /** Which tour stops are visited, a bit each (`bo:tour`): they can be taken in any order. */
  tourMask: number;
  /** The chase: 0 not yet, 1 its first burst, 2 the lull, 3 its second burst, 4 over, 5 stopping short at the gate, 6 at its kill. */
  chase: number;
  /** The park's power is on. */
  power: boolean;
  /** The story's sightings shown so far: the T. rex twice on the crossing, then the raptors. */
  sight: number;
  riding: boolean;
  /** What's close by. */
  near: {
    post: boolean;
    gate: boolean;
    /** At the landing, by the ranger post. */
    landing: boolean;
    /** By one of the park's helicopters, or in it. */
    heli: boolean;
    /** The exhibit sign you're passing. */
    exhibit: string | null;
    /** The tour stop you're at, 0–2. */
    stop: number | null;
    ptero: boolean;
    brachio: boolean;
    rex: boolean;
    raptors: boolean;
    /** The stranded pair, waiting. */
    pair: boolean;
    /** The raptors' kill by the generator. */
    deer: boolean;
  };
  pair: 'stranded' | 'following' | 'safe';
  fuel: boolean;
  fill: boolean;
  prime: number;
  breakers: number;
  strays: number;
  /** Something just hurt you, or rammed your car. */
  hurt: boolean;
  rammed: boolean;
  /** Who's there to speak. */
  present: ReadonlySet<Speaker>;
}

const exhibitScenes: Record<string, SceneId> = {
  'Parasaur Hollow': 'hollow',
  'Ankylosaur Glen': 'ankylosaur',
  'Iguanodon Grove': 'iguanodon',
  'Rex Paddock': 'paddockRex',
  'Raptor Pen': 'paddockRaptor',
};
const stopScenes: SceneId[] = ['trikeStop', 'brachioStop', 'stegoStop'];
/** Where to next after a stop, by stop: with two to go, and with one. */
const nextScenes: SceneId[] = ['nextTrike', 'nextBrachio', 'nextStego'];
const lastScenes: SceneId[] = ['lastTrike', 'lastBrachio', 'lastStego'];
const tourChat: SceneId[] = ['chat1', 'chat2', 'chat3', 'chat4', 'chat5', 'chat6', 'chat7', 'chat8'];
const crossingChat: SceneId[] = ['crossing1', 'crossing2', 'crossing3', 'crossing4'];
const idleChat: SceneId[] = ['idle1', 'idle2', 'idle3', 'idle4', 'idle5', 'idle6'];
/** The stages after the power cut, when the scientist and the rest have more to say. */
const afterCut = ['crossing', 'generator', 'escape', 'roundup', 'radio', 'camp'];
const sightScenes: SceneId[] = ['sight1', 'sight2', 'shapes'];

export class Narrator {
  readonly banter = new Banter();
  private before: ParkContext | null = null;
  private chased = 0;

  /** The line showing now, after `dt` seconds of `ctx`. */
  step(dt: number, ctx: ParkContext): Line | null {
    const was = this.before;
    this.before = { ...ctx, near: { ...ctx.near } };
    const say = (id: SceneId) => this.banter.say(id, scenes[id], ctx.present);
    const changed = <K extends keyof ParkContext>(key: K) => was !== null && was[key] !== ctx[key];

    if (changed('stage')) {
      // What was waiting to be said is old news (but not the dawn's own lines).
      this.banter.moveOn();
      if (ctx.stage === 'tour') {
        this.banter.reset();
        say('welcome');
      } else if (ctx.stage === 'outage') {
        // Nothing yet: the bolt comes first.
      } else if (ctx.stage === 'crossing') say('crossingGo');
      else if (ctx.stage === 'generator') say('generator');
      else if (ctx.stage === 'escape') say('escape');
      else if (ctx.stage === 'roundup') say('roundup');
      else if (ctx.stage === 'radio') say('radio');
      else if (ctx.stage === 'camp') say('camp');
      else if (ctx.stage === 'done') say('dawn');
      else this.banter.reset();
    }

    // The bolt takes the power: what just happened (specs/45-mesozoic-mountain.md#the-power-cut).
    if (ctx.stage === 'outage' && was?.power && !ctx.power) say('blackout');

    // The pair, whatever else is going on.
    if (ctx.near.pair && ctx.pair === 'stranded') say('pairSpot');
    if (was?.pair === 'stranded' && ctx.pair === 'following') say('pairJoin');
    if (was?.pair === 'following' && ctx.pair === 'safe') say('pairHome');
    if (ctx.stage === 'off' || ctx.stage === 'done') {
      if (ctx.near.post && ctx.stage === 'off') say('greet');
      return this.banter.update(dt);
    }

    if (ctx.stage === 'tour') this.tour(ctx, was, say);
    // Each sighting as it's seen (not one already seen on joining).
    if (was && ctx.sight > was.sight) say(sightScenes[ctx.sight - 1]);
    const on = chasing(ctx.chase);
    if (on) {
      if (was && ctx.chase !== was.chase) {
        this.chased = 0;
        say(ctx.chase === 1 ? 'chaseStart' : 'burst');
      }
      this.chased += dt;
      if (ctx.chase === 1 && this.chased > banterRules.chaseMid) say('chaseMid');
      if (ctx.rammed) say('ram');
    } else if (was && chasing(was.chase) && ctx.chase === 2) say('lost');
    // It leaves you for a parasaurolophus; at the landing they talk it over; then it's at the gate.
    else if (was && chasing(was.chase) && ctx.chase === 6) say('kill');
    else if (was?.chase === 6 && ctx.chase === 5) say('gateLights');
    // It stops short at the gate (5), or turns back somewhere else (4).
    else if (was && chasing(was.chase) && (ctx.chase === 4 || ctx.chase === 5)) say('chaseEnd');

    if (ctx.stage === 'generator' && was) {
      if (ctx.fuel && !was.fuel) say('fuel');
      if (ctx.fill && !was.fill) say('fill');
      if (ctx.prime >= 2 && was.prime < 2) say('primed');
      if (ctx.breakers === 1 && was.breakers < 1) say('breaker1');
      if (ctx.breakers === 2 && was.breakers < 2) say('breaker2');
    }
    if (ctx.stage === 'roundup' && was && ctx.strays < was.strays) say('flare');
    if (ctx.near.deer && afterCut.includes(ctx.stage)) say('deer');

    // Danger.
    if (!on) {
      if (ctx.near.rex && !ctx.riding) say('rexStill');
      if (ctx.near.raptors && !ctx.riding) say('raptors');
      if (ctx.hurt) say('hurt');
    }
    if (ctx.near.brachio && !ctx.riding) say('brachio');
    if (ctx.stage === 'escape' && ctx.chase === 6 && ctx.near.landing) say('landingTalk');
    // Flying out in the storm: madness.
    if (ctx.near.heli && afterCut.includes(ctx.stage)) say('heli');

    // Something to say on a long quiet stretch.
    if (afterCut.includes(ctx.stage) && !on && this.banter.quiet > banterRules.idle)
      (ctx.stage === 'crossing' ? crossingChat : idleChat).some((id) => say(id));
    return this.banter.update(dt);
  }

  private tour(ctx: ParkContext, was: ParkContext | null, say: (id: SceneId) => boolean) {
    if (ctx.riding && !was?.riding) say('setOff');
    if (ctx.near.gate) say('gate');
    const exhibit = ctx.near.exhibit && exhibitScenes[ctx.near.exhibit];
    if (exhibit) say(exhibit);
    const at = ctx.near.stop;
    if (at !== null && say(stopScenes[at])) {
      // Then the next stop not yet seen (the one the objective points to), or none after the last.
      const left = stopScenes.map((_, i) => i).filter((i) => i !== at && !(ctx.tourMask & (1 << i)));
      if (left.length) say((left.length === 1 ? lastScenes : nextScenes)[left[0]]);
    }
    if (was && ctx.tourSeen > was.tourSeen) {
      if (ctx.tourSeen === 1) say('gather1');
      if (ctx.tourSeen === 2) say('gather2');
    }
    if (ctx.near.ptero) say('ptero');
    if (ctx.riding && this.banter.quiet > banterRules.chat) tourChat.some((id) => say(id));
  }
}
