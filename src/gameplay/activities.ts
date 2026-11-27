// Things to do besides the story: time trials on real roads for medals, finding Maya's dog
// Biscuit, delivering pizzas for Chef Gio, and photographing the views. One runs at a time,
// and records, rescues, deliveries and photos are saved in the browser.
import { distanceText } from './units';
import type { Line } from './dialogue';
import type { ActivityMap, Gate, PhotoSpot } from './activity-map';

export type Medal = 'gold' | 'silver' | 'bronze';
export const giverIds = ['maya', 'gio', 'lou', 'dana'] as const;
export type GiverId = (typeof giverIds)[number];

export const giverNames: Record<GiverId, string> = { maya: 'Maya', gio: 'Chef Gio', lou: 'Lou', dana: 'Dana' };

/** Jobs that carry someone: a taxi fare, or a hurt hiker in the ambulance (specs/42-jobs.md). */
export type FareJob = 'taxi' | 'ambulance';

export const activityRules = {
  storageKey: 'anything-simulator.activities.v1',
  talk: 3,
  /** `again`: how long after a run ends R still races it again, s; `level`: a split this close is level, s. */
  trial: { stop: 1, stopSpeed: 1.5, countdown: 3, timeout: 60, again: 30, level: 0.05 },
  dog: { circle: 90, offset: 45, bark: 8, find: 3, follow: 8, behind: 2, home: 6 },
  pizza: { shift: 5, near: 400, far: 1800, speed: 9, extra: 25, reach: 10, stopSpeed: 2 },
  photo: { reach: 25, aim: (30 * Math.PI) / 180 },
  /** Fares: shift length, how far the pick-up is, m, the ride's length, m (taxi), the route speed and extra seconds of the limits, and how close and slow to stop, m and m/s. */
  taxi: { shift: 5, near: 300, far: 1200, trip: [500, 2500] as const, speed: 10, extra: 30, patience: 60, pick: 10, drop: 12, stopSpeed: 2 },
  ambulance: { shift: 3, near: 300, far: 2000, speed: 11, extra: 20, pick: 15, drop: 15, stopSpeed: 2 },
};

export interface ActivityHost {
  mode: string;
  time: number;
  helpless: boolean;
  /** Set while driving a car, truck or bike. */
  car: unknown;
  plane: unknown;
  active: { x: number; z: number; yaw: number; speed: number };
  message(text: string, seconds?: number): void;
  /** Passenger seats free in the car you drive (not a bike, boat or airplane); 1 with any car when not told. */
  seats?: number;
  /** Sets the vehicle you're driving down at rest at (x, z) facing `yaw`; false if it can't be. */
  placeVehicle(x: number, z: number, yaw: number): boolean;
}

export interface ActivityProgress {
  /** Per trial: the best time and medal, and the checkpoint times of the best run (the last is the finish). */
  trials: Record<string, { best: number; medal: Medal | null; splits?: number[] }>;
  rescues: number;
  pizzas: { delivered: number; stars: number; bestShift: number };
  /** Fares and calls taken in all, their stars, and the most in one shift. */
  taxi: ShiftTotals;
  ambulance: ShiftTotals;
  photos: string[];
}

export interface ShiftTotals {
  runs: number;
  stars: number;
  bestShift: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Running =
  | {
      kind: 'trial';
      trial: number;
      phase: 'countdown' | 'run';
      clock: number;
      next: number;
      sinceGate: number;
      /** When each gate so far was passed, and the latest split against the best run (negative is ahead). */
      times: number[];
      split: number | null;
    }
  | { kind: 'dog'; found: boolean; circle: { x: number; z: number }; bark: number }
  | { kind: 'pizza'; target: { x: number; z: number }; left: number; limit: number; done: number; stars: number; orders: number }
  | {
      kind: 'fare';
      job: FareJob;
      /** Going to pick them up, or carrying them. */
      phase: 'pickup' | 'ride';
      pick: { x: number; z: number };
      drop: { x: number; z: number; name: string };
      left: number;
      limit: number;
      done: number;
      stars: number;
      orders: number;
    };

const freshProgress = (): ActivityProgress => ({
  trials: {},
  rescues: 0,
  pizzas: { delivered: 0, stars: 0, bestShift: 0 },
  taxi: { runs: 0, stars: 0, bestShift: 0 },
  ambulance: { runs: 0, stars: 0, bestShift: 0 },
  photos: [],
});
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e6;

/** Saved progress; anything unreadable or out of range is dropped, the rest kept. */
export function loadActivityProgress(storage: StorageLike | undefined, map?: ActivityMap): ActivityProgress {
  const out = freshProgress();
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(storage?.getItem(activityRules.storageKey) ?? 'null');
  } catch {
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  const trials = raw.trials as Record<string, { best?: unknown; medal?: unknown; splits?: unknown }> | undefined;
  if (trials && typeof trials === 'object')
    for (const [id, t] of Object.entries(trials)) {
      const trial = map?.trials.find((tr) => tr.id === id);
      if (map && !trial) continue;
      if (!t || typeof t.best !== 'number' || !(t.best > 0) || !Number.isFinite(t.best)) continue;
      const medal = ['gold', 'silver', 'bronze'].includes(t.medal as string) ? (t.medal as Medal) : null;
      out.trials[id] = { best: t.best, medal };
      // Splits must be one per gate, increasing, and end at the best time.
      const s = t.splits;
      const fits =
        Array.isArray(s) &&
        s.length > 0 &&
        (!trial || s.length === trial.gates.length) &&
        s.every((v, i) => typeof v === 'number' && Number.isFinite(v) && v > 0 && (i === 0 || v > s[i - 1])) &&
        Math.abs(s[s.length - 1] - t.best) < 1e-3;
      if (fits) out.trials[id].splits = s as number[];
    }
  if (isCount(raw.rescues)) out.rescues = raw.rescues as number;
  const p = raw.pizzas as Record<string, unknown> | undefined;
  if (p && isCount(p.delivered) && isCount(p.stars) && isCount(p.bestShift))
    out.pizzas = { delivered: p.delivered as number, stars: p.stars as number, bestShift: p.bestShift as number };
  for (const job of ['taxi', 'ambulance'] as const) {
    const t = raw[job] as Record<string, unknown> | undefined;
    if (t && isCount(t.runs) && isCount(t.stars) && isCount(t.bestShift)) out[job] = { runs: t.runs as number, stars: t.stars as number, bestShift: t.bestShift as number };
  }
  if (Array.isArray(raw.photos))
    out.photos = [...new Set(raw.photos.filter((id): id is string => typeof id === 'string' && (!map || map.photos.some((s) => s.id === id))))];
  return out;
}

const compass = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
/** Which way a point lies (+x east, +z south). */
const direction = (dx: number, dz: number) => compass[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];

/** A split against your best: "1.2 s ahead of your best", "0.4 s behind your best", or level. */
export function splitText(delta: number, short = false) {
  if (Math.abs(delta) < activityRules.trial.level) return short ? 'level' : 'level with your best';
  const way = delta < 0 ? 'ahead' : 'behind';
  return `${Math.abs(delta).toFixed(1)} s ${way}${short ? '' : way === 'ahead' ? ' of your best' : ' your best'}`;
}

export function clockTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/** A repeatable 0–1 value. */
function hashed(n: number) {
  let h = Math.imul(n + 17, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export class Activities {
  progress: ActivityProgress;
  running: Running | null = null;
  /** Biscuit, while lost or following you; null when he's home. */
  dog: { x: number; z: number; yaw: number; speed: number; riding: boolean } | null = null;
  onChange?: () => void;
  private storage?: StorageLike;
  private route: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null;
  private stopped = new Map<number, number>();
  private primed = new Set<number>();
  private countdownShown = 0;
  /** The trial R races again, and for how much longer once it's over. */
  private again: { trial: number; left: number } | null = null;

  constructor(
    readonly map: ActivityMap,
    options: { storage?: StorageLike; route?: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null } = {},
  ) {
    this.storage = options.storage;
    this.route = options.route ?? ((a, b) => Math.hypot(a.x - b.x, a.z - b.z) * 1.4);
    this.progress = loadActivityProgress(this.storage, map);
  }

  private save() {
    try {
      this.storage?.setItem(activityRules.storageKey, JSON.stringify(this.progress));
    } catch {
      // Storage blocked or full: carry on unsaved.
    }
    this.onChange?.();
  }

  /**
   * The trial gates standing in town (drawn and solid): the start gates while you're free to
   * race and not flying, else only the gate ahead in your trial. `finish` marks the last one;
   * `open` marks a start gate you could race from.
   */
  shownGates(host: Pick<ActivityHost, 'plane'>): { key: string; x: number; z: number; dx: number; dz: number; open: boolean; finish: boolean }[] {
    const r = this.running;
    if (r?.kind === 'trial') {
      const t = this.map.trials[r.trial];
      const g = r.phase === 'run' ? t.gates[r.next] : t.start;
      return [{ key: `${t.id}:${r.phase === 'run' ? r.next : 'start'}`, x: g.x, z: g.z, dx: g.dx, dz: g.dz, open: false, finish: r.next === t.gates.length - 1 }];
    }
    if (r || host.plane) return [];
    return this.map.trials.map((t) => ({ key: `${t.id}:start`, x: t.start.x, z: t.start.z, dx: t.start.dx, dz: t.start.dz, open: true, finish: false }));
  }

  // -------------------------------------------------------------------------------------
  // People

  talkable(host: ActivityHost): { id: GiverId; distance: number } | undefined {
    if (host.mode !== 'foot' || host.helpless) return;
    let best: { id: GiverId; distance: number } | undefined;
    for (const id of giverIds) {
      const p = this.map[id];
      const d = Math.hypot(p.x - host.active.x, p.z - host.active.z);
      if (d <= (best?.distance ?? activityRules.talk)) best = { id, distance: d };
    }
    return best;
  }

  /** Whether someone has something for you (a blue "?"). */
  hasNews(id: GiverId) {
    const r = this.running;
    if (id === 'maya') return r?.kind !== 'dog';
    if (id === 'gio') return r?.kind !== 'pizza';
    return !(r?.kind === 'fare' && r.job === (id === 'lou' ? 'taxi' : 'ambulance'));
  }

  conversation(id: GiverId, name: string): Line[] {
    const r = this.running;
    if (id === 'maya') {
      if (r?.kind === 'dog')
        return [{ text: r.found ? 'Biscuit! Come here, boy!' : `Biscuit is out there somewhere, ${name}. Listen for him barking!` }];
      const again = this.progress.rescues > 0;
      return [
        { text: again ? `Oh no, ${name}, Biscuit ran off AGAIN!` : `Hi! I'm Maya. Have you seen my dog Biscuit? He's fluffy and goofy and he ran away!` },
        {
          text: again ? `That's ${this.progress.rescues} time${this.progress.rescues > 1 ? 's' : ''} now. He just loves exploring.` : 'He chases squirrels and then forgets how to get home.',
          choices: [
            { label: "I'll find him!", next: 2 },
            { label: 'Not right now', next: 3 },
          ],
        },
        { text: "Thank you! I'll mark where people saw him. When you get close, listen for barking!" },
      ];
    }
    if (id === 'lou') {
      if (r?.kind === 'fare' && r.job === 'taxi') return [{ text: 'The meter is running, kid! Go, go!' }];
      const t = this.progress.taxi;
      return [
        { text: t.runs ? `${name}! My favorite driver. ${t.runs} fares so far!` : `Hey there, I'm Lou. I run the cabs in this town, and every one of my drivers is out sick.` },
        {
          text: `I've got ${activityRules.taxi.shift} fares waiting. Pick them up anywhere you like, as long as there's a seat for them. Can you drive?`,
          choices: [
            { label: "Let's roll!", next: 2 },
            { label: 'Not now', next: 3 },
          ],
        },
        { text: "Great! First fare is waiting at the curb. Pick them up, then take them where they say. Don't dawdle, they tip by the minute!" },
      ];
    }
    if (id === 'dana') {
      if (r?.kind === 'fare' && r.job === 'ambulance') return [{ text: 'Hurry, someone needs help out there!' }];
      const t = this.progress.ambulance;
      return [
        { text: t.runs ? `${name}, good to see you. ${t.runs} hikers rescued so far!` : `Hi, I'm Dana, a paramedic. Our ambulance is in the shop, and hikers keep twisting their ankles on the trails.` },
        {
          text: `I've got ${activityRules.ambulance.shift} calls. Find each hiker, get them in your car, and bring them back here to me. Will you help?`,
          choices: [
            { label: "I'm on it!", next: 2 },
            { label: 'Maybe later', next: 3 },
          ],
        },
        { text: "Thank you! The first one is on the map. Stop right beside them and they'll climb in." },
      ];
    }
    if (r?.kind === 'pizza') return [{ text: 'Go, go, go! The pizza is getting cold!' }];
    const p = this.progress.pizzas;
    return [
      {
        text: p.delivered ? `${name}! My best driver is back. ${p.delivered} pizzas delivered so far!` : `Ciao! I'm Gio. The orders are piling up and my delivery driver has the flu.`,
      },
      {
        text: `Can you deliver ${activityRules.pizza.shift} pizzas? Hot ones get the big tips.`,
        choices: [
          { label: "Let's go!", next: 2 },
          { label: 'Maybe later', next: 3 },
        ],
      },
      { text: 'Fantastico! Here is the first one. Stop right in front of the house. Drive fast, but not too fast!' },
    ];
  }

  /** A conversation ended; `agreed` if it went to its last line. */
  finishTalk(id: GiverId, host: ActivityHost, agreed: boolean) {
    if (!agreed) return;
    if (id === 'maya' && this.running?.kind !== 'dog') this.startDog(host);
    else if (id === 'gio' && this.running?.kind !== 'pizza') this.startPizza(host);
    else if ((id === 'lou' || id === 'dana') && this.hasNews(id)) this.startFares(id === 'lou' ? 'taxi' : 'ambulance', host);
  }

  // -------------------------------------------------------------------------------------
  // Starting and stopping

  /** Quits whatever is running. */
  quit(host: ActivityHost, why = 'Activity ended') {
    if (!this.running) return;
    const r = this.running;
    this.running = null;
    if (r.kind === 'pizza') this.endShift(r);
    if (r.kind === 'fare') this.endFares(r);
    if (r.kind === 'trial') this.again = { trial: r.trial, left: activityRules.trial.again };
    host.message(why, 3);
    this.onChange?.();
  }

  private begin(run: Running, host: ActivityHost) {
    if (this.running) this.quit(host, 'Activity ended');
    this.again = null;
    this.running = run;
    this.onChange?.();
  }

  // -------------------------------------------------------------------------------------
  // Each frame

  step(dt: number, host: ActivityHost) {
    if (this.again && (this.again.left -= dt) <= 0) this.again = null;
    const r = this.running;
    if (!r) this.armTrials(dt, host);
    else if (r.kind === 'trial') this.trial(dt, host, r);
    else if (r.kind === 'pizza') this.pizza(dt, host, r);
    else if (r.kind === 'fare') this.fare(dt, host, r);
    if (this.dog) this.biscuit(dt, host);
  }

  // Time trials -------------------------------------------------------------------------

  /** Stopping in a start gate in a car starts that trial. */
  private armTrials(dt: number, host: ActivityHost) {
    if (!host.car || host.plane || host.helpless) {
      this.stopped.clear();
      return;
    }
    const a = host.active;
    this.map.trials.forEach((t, i) => {
      // Only after driving in from outside, so a car parked in a gate doesn't start one.
      if (Math.hypot(t.start.x - a.x, t.start.z - a.z) > 20) this.primed.add(i);
      if (!this.primed.has(i)) return;
      const inside = Math.hypot(t.start.x - a.x, t.start.z - a.z) <= t.start.radius && Math.abs(a.speed) < activityRules.trial.stopSpeed;
      const held = inside ? (this.stopped.get(i) ?? 0) + dt : 0;
      this.stopped.set(i, held);
      if (held >= activityRules.trial.stop && !this.running) {
        this.stopped.clear();
        this.primed.delete(i);
        this.countdownShown = 0;
        this.startTrial(i, host);
      }
    });
  }

  private startTrial(i: number, host: ActivityHost) {
    this.countdownShown = 0;
    this.begin({ kind: 'trial', trial: i, phase: 'countdown', clock: 0, next: 0, sinceGate: 0, times: [], split: null }, host);
    host.message(`${this.map.trials[i].name}! Get ready…`, 1);
  }

  /** The trial R would race again: the one running, or the last one for a while after it ends. */
  private retryable(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless'>): number | null {
    if (!host.car || host.plane || host.helpless) return null;
    const r = this.running;
    if (r) return r.kind === 'trial' ? r.trial : null;
    return this.again?.trial ?? null;
  }

  /** Whether R would race a time trial again now. */
  canRetry(host: Pick<ActivityHost, 'car' | 'plane' | 'helpless'>) {
    return this.retryable(host) !== null;
  }

  /** R: back to the start gate, stopped and facing the route, and into the countdown. */
  retry(host: ActivityHost) {
    const i = this.retryable(host);
    if (i === null) return false;
    const s = this.map.trials[i].start;
    if (!host.placeVehicle(s.x, s.z, Math.atan2(-s.dx, -s.dz))) return false;
    // A restart, not an ending: no "abandoned" message.
    this.running = null;
    this.stopped.clear();
    this.primed.delete(i);
    this.startTrial(i, host);
    return true;
  }

  private trial(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'trial' }>) {
    const t = this.map.trials[r.trial];
    if (!host.car || host.plane) return this.quit(host, 'Time trial abandoned');
    r.clock += dt;
    if (r.phase === 'countdown') {
      const left = Math.ceil(activityRules.trial.countdown - r.clock);
      if (left > 0 && left !== this.countdownShown) {
        this.countdownShown = left;
        host.message(String(left), 0.9);
      }
      if (r.clock >= activityRules.trial.countdown) {
        r.phase = 'run';
        r.clock = 0;
        host.message('Go!', 1.2);
      }
      return;
    }
    r.sinceGate += dt;
    if (r.sinceGate > activityRules.trial.timeout) return this.quit(host, 'Time trial abandoned: too long without a checkpoint');
    const g = t.gates[r.next];
    if (Math.hypot(g.x - host.active.x, g.z - host.active.z) > g.radius) return;
    const record = this.progress.trials[t.id];
    const best = record?.splits?.[r.next];
    r.times.push(r.clock);
    r.split = best === undefined ? null : r.clock - best;
    r.next++;
    r.sinceGate = 0;
    if (r.next < t.gates.length) {
      host.message(`Checkpoint ${r.next} / ${t.gates.length} · ${clockTime(r.clock)}${r.split === null ? '' : ` · ${splitText(r.split)}`}`, 2.5);
      return;
    }
    // Finished.
    const time = r.clock;
    const medal: Medal | null = time <= t.gold ? 'gold' : time <= t.silver ? 'silver' : time <= t.bronze ? 'bronze' : null;
    const better = !record || time < record.best;
    const rank = (m: Medal | null) => (m ? ['bronze', 'silver', 'gold'].indexOf(m) : -1);
    const kept = rank(medal) > rank(record?.medal ?? null) ? medal : (record?.medal ?? null);
    this.progress.trials[t.id] = better ? { best: time, medal: kept, splits: r.times } : { ...record, medal: kept };
    this.running = null;
    this.again = { trial: r.trial, left: activityRules.trial.again };
    const won = medal ? `${medal[0].toUpperCase()}${medal.slice(1)} medal!` : 'No medal this time.';
    const versus = !record ? '' : better ? ` New record, ${(record.best - time).toFixed(1)} s faster!` : ` ${(time - record.best).toFixed(1)} s off your best.`;
    host.message(`${t.name}: ${clockTime(time)} · ${won}${versus} · R to race again`, 5);
    this.save();
  }

  // Biscuit ---------------------------------------------------------------------------

  private startDog(host: ActivityHost) {
    const spots = this.map.dogSpots;
    if (!spots.length) return;
    const spot = spots[(this.progress.rescues * 7 + 3) % spots.length];
    const angle = hashed(this.progress.rescues) * Math.PI * 2;
    const off = activityRules.dog.offset * (0.4 + 0.6 * hashed(this.progress.rescues + 100));
    this.dog = { x: spot.x, z: spot.z, yaw: angle, speed: 0, riding: false };
    this.begin({ kind: 'dog', found: false, circle: { x: spot.x + Math.cos(angle) * off, z: spot.z + Math.sin(angle) * off }, bark: activityRules.dog.bark }, host);
    host.message('New: find Biscuit!', 3);
  }

  private biscuit(dt: number, host: ActivityHost) {
    const dog = this.dog!;
    const r = this.running;
    const R = activityRules.dog;
    const a = host.active;
    if (r?.kind !== 'dog') {
      // Quit the search: he stays where he is until you come back for him.
      return;
    }
    const d = Math.hypot(dog.x - a.x, dog.z - a.z);
    if (!r.found) {
      dog.speed = 0;
      r.bark -= dt;
      if (r.bark <= 0) {
        r.bark = R.bark;
        const where = d < 15 ? 'right here!' : `${d < 120 ? 'close by' : 'far off'} to the ${direction(dog.x - a.x, dog.z - a.z)}`;
        host.message(`Woof! You hear Biscuit barking ${where}`, 2.5);
      }
      if (host.mode === 'foot' && d <= R.find) {
        r.found = true;
        host.message('You found Biscuit! Bring him back to Maya.', 3);
        this.onChange?.();
      }
      return;
    }
    // Following: riding along in a vehicle, trotting behind you on foot.
    dog.riding = host.mode !== 'foot';
    if (dog.riding) {
      dog.x = a.x;
      dog.z = a.z;
      dog.speed = 0;
    } else if (d > R.behind) {
      const step = Math.min(d - R.behind, R.follow * dt);
      dog.x += ((a.x - dog.x) / d) * step;
      dog.z += ((a.z - dog.z) / d) * step;
      dog.yaw = Math.atan2(-(a.x - dog.x), -(a.z - dog.z));
      dog.speed = step / dt;
    } else dog.speed = 0;
    if (Math.hypot(this.map.maya.x - a.x, this.map.maya.z - a.z) <= R.home) {
      this.progress.rescues++;
      this.dog = null;
      this.running = null;
      host.message(`Biscuit is home! Maya says thank you! (${this.progress.rescues} rescued)`, 4);
      this.save();
    }
  }

  // Pizza -----------------------------------------------------------------------------

  private order(host: ActivityHost, orders: number) {
    const P = activityRules.pizza;
    const a = host.active;
    const near = this.map.houses.filter((h) => {
      const d = Math.hypot(h.x - a.x, h.z - a.z);
      return d >= P.near && d <= P.far;
    });
    if (!near.length) return null;
    const target = near[Math.floor(hashed(this.progress.pizzas.delivered * 31 + orders * 7) * near.length)];
    const meters = this.route(a, target) ?? Math.hypot(target.x - a.x, target.z - a.z) * 1.4;
    const limit = Math.ceil((meters / P.speed + P.extra) / 5) * 5;
    return { target, limit };
  }

  private startPizza(host: ActivityHost) {
    const o = this.order(host, 0);
    if (!o) return;
    this.begin({ kind: 'pizza', target: o.target, left: o.limit, limit: o.limit, done: 0, stars: 0, orders: 1 }, host);
    host.message(`Pizza order! Deliver it in ${clockTime(o.limit).replace(/\.0$/, '')}`, 3);
  }

  private pizza(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'pizza' }>) {
    const P = activityRules.pizza;
    r.left -= dt;
    if (r.left <= 0) {
      this.running = null;
      host.message(`Oh no, the pizza got cold! Shift over: ${r.done} delivered.`, 4);
      this.endShift(r);
      return;
    }
    if (host.plane) return;
    const a = host.active;
    if (Math.hypot(r.target.x - a.x, r.target.z - a.z) > P.reach || Math.abs(a.speed) > P.stopSpeed) return;
    const stars = r.left >= r.limit / 2 ? 3 : r.left >= r.limit / 4 ? 2 : 1;
    r.done++;
    r.stars += stars;
    this.progress.pizzas.delivered++;
    this.progress.pizzas.stars += stars;
    const cheer = stars === 3 ? 'Piping hot!' : stars === 2 ? 'Still warm.' : 'A bit lukewarm…';
    if (r.done >= P.shift) {
      this.running = null;
      host.message(`Delivered! ${cheer} ${stars} stars. Shift complete: ${r.stars} stars!`, 4);
      this.endShift(r);
      return;
    }
    const next = this.order(host, r.orders);
    if (!next) {
      this.running = null;
      host.message(`Delivered! ${stars} stars. No more orders today.`, 4);
      this.endShift(r);
      return;
    }
    Object.assign(r, { target: next.target, left: next.limit, limit: next.limit, orders: r.orders + 1 });
    host.message(`Delivered! ${cheer} ${stars} stars. Next order: ${r.done + 1} / ${P.shift}`, 3.5);
    this.save();
  }

  private endShift(r: Extract<Running, { kind: 'pizza' }>) {
    this.progress.pizzas.bestShift = Math.max(this.progress.pizzas.bestShift, r.done);
    this.save();
  }

  // Taxi and ambulance -----------------------------------------------------------------

  /** The time limit for a leg of `meters` by road. */
  private limit(meters: number, job: FareJob) {
    const R = activityRules[job];
    return Math.ceil((meters / R.speed + R.extra) / 5) * 5;
  }

  private meters(a: { x: number; z: number }, b: { x: number; z: number }) {
    return this.route(a, b) ?? Math.hypot(a.x - b.x, a.z - b.z) * 1.4;
  }

  /** The next fare or call from where you are: where to pick them up, and where they're going. */
  private nextFare(job: FareJob, host: ActivityHost, orders: number) {
    const a = host.active;
    const pick = (list: { x: number; z: number }[], from: { x: number; z: number }, near: number, far: number, seed: number) => {
      const ok = list.filter((q) => {
        const d = Math.hypot(q.x - from.x, q.z - from.z);
        return d >= near && d <= far;
      });
      return ok.length ? ok[Math.floor(hashed(seed) * ok.length)] : null;
    };
    const p = this.progress[job];
    if (job === 'taxi') {
      const T = activityRules.taxi;
      const at = pick(this.map.houses, a, T.near, T.far, p.runs * 31 + orders * 7);
      if (!at) return null;
      const to = pick(this.map.places, at, T.trip[0], T.trip[1], p.runs * 17 + orders * 13 + 5) as { x: number; z: number; name: string } | null;
      if (!to) return null;
      return { pick: { x: at.x, z: at.z }, drop: to, limit: this.limit(this.meters(a, at), 'taxi') + T.patience };
    }
    const A = activityRules.ambulance;
    const d = this.map.dana;
    const hiker = pick(this.map.hikers, d, A.near, A.far, p.runs * 29 + orders * 11 + 3) as (typeof this.map.hikers)[number] | null;
    if (!hiker) return null;
    return { pick: { x: hiker.x, z: hiker.z }, drop: { x: d.x, z: d.z, name: 'Dana' }, limit: this.limit(this.meters(a, hiker.curb), 'ambulance') };
  }

  private startFares(job: FareJob, host: ActivityHost) {
    const f = this.nextFare(job, host, 0);
    if (!f) return;
    this.begin({ kind: 'fare', job, phase: 'pickup', pick: f.pick, drop: f.drop, left: f.limit, limit: f.limit, done: 0, stars: 0, orders: 1 }, host);
    host.message(job === 'taxi' ? 'A fare is waiting at the curb!' : 'A hiker needs help! Find them on the map.', 3);
  }

  private fare(dt: number, host: ActivityHost, r: Extract<Running, { kind: 'fare' }>) {
    const R = activityRules[r.job];
    r.left -= dt;
    if (r.left <= 0) {
      this.running = null;
      host.message(
        r.job === 'taxi'
          ? `Too slow! Your fare got out and walked. Shift over: ${r.done} fare${r.done === 1 ? '' : 's'}.`
          : `Too late: the hiker was picked up by a helicopter instead. Shift over: ${r.done} rescued.`,
        4,
      );
      this.endFares(r);
      return;
    }
    if (host.plane) return;
    const a = host.active;
    const slow = Math.abs(a.speed) <= R.stopSpeed;
    if (r.phase === 'pickup') {
      if (Math.hypot(r.pick.x - a.x, r.pick.z - a.z) > R.pick || !slow) return;
      const seats = host.car ? (host.seats ?? 1) : 0;
      if (seats < 1) {
        if (host.time - this.askedSeat > 5) {
          this.askedSeat = host.time;
          host.message(r.job === 'taxi' ? "You'll need a car with room for me!" : 'They need a car with a seat to lie back in!', 3);
        }
        return;
      }
      // Aboard: now to the drop-off, against a new clock.
      const limit = this.limit(this.meters(r.pick, r.drop), r.job);
      Object.assign(r, { phase: 'ride', left: limit, limit });
      host.message(r.job === 'taxi' ? `Hop in! To ${r.drop.name}, please.` : 'The hiker is aboard. Get them to Dana!', 3);
      this.onChange?.();
      return;
    }
    if (Math.hypot(r.drop.x - a.x, r.drop.z - a.z) > R.drop || !slow) return;
    const stars = r.left >= r.limit / 2 ? 3 : r.left >= r.limit / 4 ? 2 : 1;
    r.done++;
    r.stars += stars;
    const totals = this.progress[r.job];
    totals.runs++;
    totals.stars += stars;
    const thanks = r.job === 'taxi' ? (stars === 3 ? 'Great ride!' : stars === 2 ? 'Thanks!' : 'Finally…') : stars === 3 ? 'Just in time!' : stars === 2 ? 'Well done.' : 'Phew, made it.';
    if (r.done >= R.shift) {
      this.running = null;
      host.message(`${thanks} ${stars} stars. Shift complete: ${r.stars} stars!`, 4);
      this.endFares(r);
      return;
    }
    const next = this.nextFare(r.job, host, r.orders);
    if (!next) {
      this.running = null;
      host.message(`${thanks} ${stars} stars. That's all for today.`, 4);
      this.endFares(r);
      return;
    }
    Object.assign(r, { phase: 'pickup', pick: next.pick, drop: next.drop, left: next.limit, limit: next.limit, orders: r.orders + 1 });
    host.message(`${thanks} ${stars} stars. ${r.job === 'taxi' ? 'Next fare' : 'Next call'}: ${r.done + 1} / ${R.shift}`, 3.5);
    this.save();
  }

  private askedSeat = -Infinity;

  private endFares(r: Extract<Running, { kind: 'fare' }>) {
    const t = this.progress[r.job];
    t.bestShift = Math.max(t.bestShift, r.done);
    this.save();
  }

  // Photos ----------------------------------------------------------------------------

  /** P: a photo if you're at a spot facing its subject; otherwise a hint. */
  snap(host: ActivityHost, camera: { x: number; z: number; dx: number; dz: number }): PhotoSpot | null {
    const R = activityRules.photo;
    const a = host.active;
    const spot = this.map.photos.map((s) => ({ s, d: Math.hypot(s.x - a.x, s.z - a.z) })).sort((u, v) => u.d - v.d)[0];
    if (!spot || spot.d > R.reach) {
      const left = this.map.photos.filter((s) => !this.progress.photos.includes(s.id)).map((s) => ({ s, d: Math.hypot(s.x - a.x, s.z - a.z) }));
      left.sort((u, v) => u.d - v.d);
      if (left[0]) host.message(`No view here. Nearest photo spot: ${left[0].s.name}, ${distanceText(left[0].d)} ${direction(left[0].s.x - a.x, left[0].s.z - a.z)}`, 3);
      else host.message('No view here. You have photographed every spot!', 3);
      return null;
    }
    const s = spot.s;
    const tx = s.subject.x - camera.x,
      tz = s.subject.z - camera.z;
    const cos = (tx * camera.dx + tz * camera.dz) / (Math.hypot(tx, tz) * Math.hypot(camera.dx, camera.dz) || 1);
    if (cos < Math.cos(R.aim)) {
      host.message(`Turn toward ${s.subject.name} (to the ${direction(tx, tz)}) for the photo`, 2.5);
      return null;
    }
    const fresh = !this.progress.photos.includes(s.id);
    if (fresh) this.progress.photos.push(s.id);
    host.message(`Snap! ${s.subject.name} from ${s.name}${fresh ? ` · ${this.progress.photos.length} / ${this.map.photos.length} photos` : ''}`, 3);
    this.save();
    return s;
  }

  // -------------------------------------------------------------------------------------
  // What the HUD and journal show

  objective(host: ActivityHost): { text: string; target: { x: number; z: number; label: string; radius?: number } | null } | null {
    const r = this.running;
    if (!r) return null;
    if (r.kind === 'trial') {
      const t = this.map.trials[r.trial];
      if (r.phase === 'countdown') return { text: `${t.name} · get ready`, target: null };
      const g: Gate = t.gates[r.next];
      const goal = r.clock <= t.gold ? `gold ${clockTime(t.gold)}` : r.clock <= t.silver ? `silver ${clockTime(t.silver)}` : `bronze ${clockTime(t.bronze)}`;
      const split = r.split === null ? '' : ` · ${splitText(r.split, true)}`;
      return { text: `${t.name} · ${clockTime(r.clock)} · checkpoint ${r.next + 1} / ${t.gates.length} · ${goal}${split}`, target: { x: g.x, z: g.z, label: r.next === t.gates.length - 1 ? 'Finish' : 'Checkpoint' } };
    }
    if (r.kind === 'dog') {
      if (r.found) return { text: 'Bring Biscuit back to Maya', target: { ...this.map.maya, label: 'Maya' } };
      return { text: 'Find Biscuit · listen for barking', target: { ...r.circle, label: 'Search here', radius: activityRules.dog.circle } };
    }
    void host;
    if (r.kind === 'fare') {
      const R = activityRules[r.job];
      const clock = `${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${R.shift}`;
      if (r.phase === 'pickup')
        return r.job === 'taxi'
          ? { text: `Pick up your fare · ${clock}`, target: { ...r.pick, label: 'Fare' } }
          : { text: `Reach the hurt hiker · ${clock}`, target: { ...r.pick, label: 'Hiker' } };
      return r.job === 'taxi'
        ? { text: `Drive your fare to ${r.drop.name} · ${clock}`, target: { x: r.drop.x, z: r.drop.z, label: r.drop.name } }
        : { text: `Bring the hiker to Dana · ${clock}`, target: { x: r.drop.x, z: r.drop.z, label: 'Dana' } };
    }
    return {
      text: `Deliver the pizza · ${clockTime(Math.max(0, r.left)).replace(/\.\d$/, '')} left · ${r.done + 1} / ${activityRules.pizza.shift}`,
      target: { ...r.target, label: 'Delivery' },
    };
  }

  /** Map markers: trial starts, photo spots and the people with activities. */
  places() {
    return [
      ...this.map.trials.map((t) => ({ x: t.start.x, z: t.start.z, kind: 'trial' as const, done: Boolean(this.progress.trials[t.id]?.medal) })),
      ...this.map.photos.map((p) => ({ x: p.x, z: p.z, kind: 'photo' as const, done: this.progress.photos.includes(p.id) })),
      ...giverIds.map((id) => ({ x: this.map[id].x, z: this.map[id].z, kind: 'giver' as const, done: !this.hasNews(id) })),
    ];
  }

  journal() {
    const p = this.progress;
    return {
      trials: this.map.trials.map((t) => {
        const rec = p.trials[t.id];
        return rec ? `${t.name}: ${rec.medal ? rec.medal[0].toUpperCase() + rec.medal.slice(1) : 'no medal'} · best ${clockTime(rec.best)}` : `${t.name}: not raced yet`;
      }),
      rescues: p.rescues ? `Biscuit found ${p.rescues} time${p.rescues > 1 ? 's' : ''}` : 'Biscuit is safe at home (for now)',
      pizzas: p.pizzas.delivered ? `${p.pizzas.delivered} pizza${p.pizzas.delivered > 1 ? 's' : ''} delivered · ${p.pizzas.stars} stars · best shift ${p.pizzas.bestShift}` : 'No pizzas delivered yet',
      taxi: p.taxi.runs ? `${p.taxi.runs} fare${p.taxi.runs > 1 ? 's' : ''} driven · ${p.taxi.stars} stars · best shift ${p.taxi.bestShift}` : 'No fares driven yet',
      ambulance: p.ambulance.runs ? `${p.ambulance.runs} hiker${p.ambulance.runs > 1 ? 's' : ''} rescued · ${p.ambulance.stars} stars · best shift ${p.ambulance.bestShift}` : 'No hikers rescued yet',
      photos: `${p.photos.length} / ${this.map.photos.length}`,
    };
  }
}
