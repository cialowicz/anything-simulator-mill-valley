// Santa (specs/48-seasons.md#santa): his sleigh has crash-landed below Mt. Tam's West Peak and
// its eight reindeer have bolted in three groups close by. Juniper the elf, at Pantoll, asks for
// your help: dig Santa out, lead the groups home, meet Hal, who drives new runners up in his plow,
// fit them, and then fly the sleigh over Mill Valley flinging presents onto the houses lit for the
// holidays, before Santa flies off. It's night throughout. Progress is saved; bad data is dropped.
import type { Point } from '../world/map';
import { saveKeys } from './saves';
import { follow, type Follower } from './park-company';
import type { Season } from './seasons';
import type { PartySanta } from '../net/party';

export type SantaStep = 'meet' | 'santa' | 'reindeer' | 'runners' | 'fix' | 'ready';
export const santaSteps: readonly SantaStep[] = ['meet', 'santa', 'reindeer', 'runners', 'fix', 'ready'];
const steps = santaSteps;

export interface SantaProgress {
  step: SantaStep;
  /** The reindeer found, by their index. */
  found: number[];
  /** The best delivery round's score (0–100), how many rounds were flown, and each round's best. */
  best: number;
  rounds: number;
  bests: Partial<Record<RoundId, number>>;
}

export type RoundId = 'millValley';

/** A delivery round: where its target houses are (every lit one within `radius` of each place), its time (s), and how many houses make the goal. */
export interface RoundDef {
  id: RoundId;
  name: string;
  areas: { at: Point; radius: number }[];
  time: number;
  goal: number;
}

/** The round (specs/48-seasons.md#the-delivery-challenge): Mill Valley, every lit house within 1 km of Lytton Square. */
export const deliveryRounds: RoundDef[] = [{ id: 'millValley', name: 'Mill Valley', areas: [{ at: { x: 0, z: 0 }, radius: 1000 }], time: 300, goal: 180 }];

/** Whether round `id` is open: there's only the one, always open. */
export function roundUnlocked(_p: SantaProgress, id: RoundId) {
  return deliveryRounds.some((r) => r.id === id);
}

/** The round Santa offers. */
export function nextRound(_p: SantaProgress): RoundDef {
  return deliveryRounds[0];
}

/** A round's target houses: every lit house in its areas. */
export function roundTargets(def: RoundDef, houses: readonly { x: number; z: number }[]): Point[] {
  return houses.filter((h) => def.areas.some((a) => Math.hypot(h.x - a.at.x, h.z - a.at.z) <= a.radius)).map((h) => ({ x: h.x, z: h.z }));
}

/**
 * What Santa says starting a round (specs/48-seasons.md#the-delivery-challenge): where to deliver,
 * then how; on touch the second names the Presents button, and with a gamepad its `button`.
 */
export function roundBriefing(def: RoundDef, touch: boolean, button?: string): [string, string] {
  const hold = button !== undefined ? `Hold ${button}` : touch ? 'Hold Presents' : 'Hold Space or the mouse button';
  return [
    `Santa: Ho ho ho! Will you help me with my first stop tonight, ${def.name}? Every house with its holiday lights on gets a present: they're the red dots inside the gold ring on your map. Then I'm off to the rest of the world!`,
    `Santa: ${hold} over the rooftops, and out of the sack they go! One that lands on a lit house or right beside it counts, and a gold star twinkles over it. ${def.goal} houses in ${Math.round(def.time / 60)} minutes, and we'll be right on schedule!`,
  ];
}

/** Whether you're out of a round's town: more than `santaRules.edge` m past its ring, and, once out (`wasOut`), until back inside it. */
export function outsideRound(def: RoundDef, at: Point, wasOut: boolean) {
  const margin = wasOut ? 0 : santaRules.edge;
  return def.areas.every((a) => Math.hypot(at.x - a.at.x, at.z - a.at.z) > a.radius + margin);
}

/** The nearest of a round's houses not yet reached, or null once all are. */
export function nearestWaiting(round: DeliveryRound, at: Point): Point | null {
  let best: Point | null = null;
  let bestD = Infinity;
  round.targets.forEach((t, i) => {
    if (round.reached[i]) return;
    const d = Math.hypot(t.x - at.x, t.z - at.z);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  });
  return best;
}

export const santaRules = {
  storageKey: saveKeys.santa.key,
  /** Juniper waits at Pantoll; Santa and his sleigh lie below the West Peak; Hal by the bank, unless told where the plow is. */
  juniper: { x: -4962, z: 326 } as Point,
  crash: { x: -4180, z: -1620 } as Point,
  hal: { x: 214, z: 82 } as Point,
  reindeer: 8,
  /** The reindeer wait in groups this big, the groups' middles this far from the sleigh (m), each reindeer within `huddle` m of its group's middle; led back, one counts home within `home` m of the sleigh. */
  groups: [3, 3, 2],
  scatter: [70, 130] as [number, number],
  huddle: 8,
  home: 15,
  /** Hal parks on the road nearest the crash, looking this far (m) for one. */
  roadReach: 400,
  /** E reaches this far (m). */
  reach: 3,
  /** A round: how near a present must land to a house's middle (m), and presents in the sack. */
  hit: 9,
  presents: 6000,
  /** Presents leave the sleigh this many a second while Space is held, thrown this hard (m/s) across its track, along it, and up. */
  rate: 25,
  spray: { side: 12, along: 3, up: 4 },
  /** Landed presents lie this long (s); at most this many are kept, the oldest going first. */
  linger: 15,
  shown: 1500,
  /** Santa laughs at every this many houses reached. */
  laughEvery: 25,
  /** In a round you've left town this far (m) past its ring, and are back once inside it; his second line comes this long (s) after the first. */
  edge: 50,
  briefingGap: 10,
  /** After the drop-off he's away from Pantoll until you've been this far (m) from it. */
  away: 600,
};

export function freshSanta(): SantaProgress {
  return { step: 'meet', found: [], best: 0, rounds: 0, bests: {} };
}

/** Saved progress, checked: a known step, real reindeer, a score in range. */
export function sanitizeSanta(raw: unknown): SantaProgress {
  const out = freshSanta();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (steps.includes(r.step as SantaStep)) out.step = r.step as SantaStep;
  if (Array.isArray(r.found)) out.found = [...new Set(r.found.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < santaRules.reindeer))].sort((a, b) => a - b);
  if (typeof r.best === 'number' && r.best >= 0 && r.best <= 100) out.best = Math.round(r.best);
  if (typeof r.rounds === 'number' && Number.isInteger(r.rounds) && r.rounds >= 0) out.rounds = r.rounds;
  if (r.bests && typeof r.bests === 'object')
    for (const d of deliveryRounds) {
      const v = (r.bests as Record<string, unknown>)[d.id];
      if (typeof v === 'number' && v >= 0 && v <= 100) out.bests[d.id] = Math.round(v);
    }
  // Past the roundup, every reindeer is home.
  if (steps.indexOf(out.step) > steps.indexOf('reindeer')) out.found = Array.from({ length: santaRules.reindeer }, (_, i) => i);
  return out;
}

export interface SantaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Where the reindeer bolted to: three groups close by the sleigh, roughly a third of the way round
 * from each other, each reindeer on open dry ground near its group's middle. `group` gives each
 * reindeer's group.
 */
export function reindeerSpots(dry: (x: number, z: number) => boolean, crash: Point = santaRules.crash): { spots: Point[]; group: number[] } {
  const r = santaRules;
  const spots: Point[] = [];
  const group: number[] = [];
  let seed = 1225;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  r.groups.forEach((size, g) => {
    for (let tries = 0; tries < 60; tries++) {
      const a = (g / r.groups.length) * Math.PI * 2 + 0.4 + (random() - 0.5) * 0.5 + Math.floor(tries / 6) * 0.35 * (tries % 2 ? 1 : -1);
      const d = r.scatter[0] + random() * (r.scatter[1] - r.scatter[0]);
      const mid = { x: crash.x + Math.cos(a) * d, z: crash.z + Math.sin(a) * d };
      const members: Point[] = [];
      for (let k = 0; k < 80 && members.length < size; k++) {
        const b = random() * Math.PI * 2,
          e = 2 + random() * (r.huddle - 3);
        const p = { x: mid.x + Math.cos(b) * e, z: mid.z + Math.sin(b) * e };
        // Not on top of one another.
        if (dry(p.x, p.z) && members.every((m) => Math.hypot(m.x - p.x, m.z - p.z) > 2)) members.push(p);
      }
      if (members.length < size) continue;
      // Each within `huddle` of the group's own middle.
      const cx = members.reduce((s, p) => s + p.x, 0) / size,
        cz = members.reduce((s, p) => s + p.z, 0) / size;
      if (members.some((p) => Math.hypot(p.x - cx, p.z - cz) > r.huddle)) continue;
      for (const p of members) {
        spots.push(p);
        group.push(g);
      }
      return;
    }
  });
  return { spots, group };
}

/** Where Hal parks the plow: on the road nearest `from` within `reach` m, along it, and where he stands beside it. */
function roadside(from: Point, road: (x: number, z: number) => boolean, dry: (x: number, z: number) => boolean, reach: number): { plow: Point & { yaw: number }; hal: Point } | null {
  for (let d = 0; d <= reach; d += 2)
    for (let k = 0, n = Math.max(1, Math.round(d)); k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = from.x + Math.cos(a) * d,
        z = from.z + Math.sin(a) * d;
      if (!road(x, z)) continue;
      // Along the road: the heading with road ahead and behind, nudged into its middle.
      let best = { yaw: 0, run: -1 };
      for (let i = 0; i < 32; i++) {
        const yaw = (i / 32) * Math.PI;
        const fx = -Math.sin(yaw),
          fz = -Math.cos(yaw);
        let run = 0;
        for (const s of [-1, 1]) for (let t = 1; t <= 8 && road(x + fx * s * t, z + fz * s * t); t++) run++;
        if (run > best.run) best = { yaw, run };
      }
      if (best.run < 10) continue;
      // Hal stands off the road beside it.
      const hal = nearestDry({ x, z }, dry, 30);
      if (!dry(hal.x, hal.z)) continue;
      return { plow: { x, z, yaw: best.yaw }, hal };
    }
  return null;
}

/** Something to do with E nearby: what the prompt says, and what it does. */
export interface SantaAction {
  label: string;
  run: () => string;
}

/** The nearest point to `p` where `dry` holds, by rings of 2 m out to `reach` m (or `p` itself). */
function nearestDry(p: Point, dry: (x: number, z: number) => boolean, reach = 60): Point {
  for (let r = 0; r <= reach; r += 2)
    for (let k = 0; k < Math.max(1, r * 2); k++) {
      const a = (k / Math.max(1, r * 2)) * Math.PI * 2;
      const q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
      if (dry(q.x, q.z)) return q;
    }
  return p;
}

export class SantaQuest {
  progress: SantaProgress;
  readonly spots: Point[];
  /** Each reindeer's group: E by one of a group brings the whole group. */
  readonly groupOf: number[];
  /**
   * Where Juniper waits, Santa and his sleigh lie, and Hal stands (downtown, and up on the road
   * below the crash with the runners): on open dry ground by their places.
   */
  readonly places: { juniper: Point; crash: Point; hal: Point; halUp: Point; pantoll: Point };
  /** Where Hal parks the plow on the road below the crash, along it; null with no road near. */
  readonly plowUp: (Point & { yaw: number }) | null;
  /** Santa's off on his trip after a drop-off: back at Pantoll once you've been `away` m from it (not saved). */
  away = false;

  constructor(
    dry: (x: number, z: number) => boolean,
    private readonly storage?: SantaStorage,
    /** Open ground with nothing standing near: the sleigh lies out in the open, with room to take off. */
    open: (x: number, z: number) => boolean = () => true,
    /** Where Hal looks for ground to stand on: beside the plow, wherever it's parked (`besidePlow`). */
    halNear: Point = santaRules.hal,
    /** The roads, for where Hal parks below the crash; without them he waits downtown. */
    road?: (x: number, z: number) => boolean,
  ) {
    const r = santaRules;
    const crash = nearestDry(r.crash, (x, z) => dry(x, z) && open(x, z), 400);
    const hal = nearestDry(halNear, dry);
    const up = road ? roadside(crash, road, dry, r.roadReach) : null;
    this.places = {
      juniper: nearestDry(r.juniper, dry),
      crash,
      hal,
      halUp: up?.hal ?? hal,
      // After the first round the sleigh stays at Pantoll, on open ground near Juniper.
      pantoll: nearestDry(r.juniper, (x, z) => dry(x, z) && open(x, z), 380),
    };
    this.plowUp = up?.plow ?? null;
    this.progress = this.load();
    const deer = reindeerSpots(dry, this.places.crash);
    this.spots = deer.spots;
    this.groupOf = deer.group;
  }

  /** Where Hal is: up on the road below the crash with the runners until they're on, else downtown by the plow. */
  halAt(): Point {
    return this.halAway ? this.places.halUp : this.places.hal;
  }

  /** Whether Hal and his plow are up on the mountain. */
  get halAway() {
    const step = this.progress.step;
    return step === 'runners' || step === 'fix';
  }

  /**
   * Whether the night holds in `season` (specs/48-seasons.md#the-rescue): from Juniper's talk until
   * Santa's dropped off after his first round, and through any round or drop-off (`busy`).
   */
  nightHeld(season: Season, busy: boolean) {
    if (season !== 'winter') return false;
    const step = this.progress.step;
    return busy || (step !== 'meet' && (step !== 'ready' || this.progress.rounds === 0));
  }

  /** Back from his trip once you're `away` m from Pantoll. */
  comeBack(at: Point) {
    const p = this.places.pantoll;
    if (this.away && Math.hypot(at.x - p.x, at.z - p.z) >= santaRules.away) this.away = false;
  }

  /** Your own progress, as saved. */
  private load() {
    let raw: unknown = null;
    try {
      raw = JSON.parse(this.storage?.getItem(santaRules.storageKey) ?? 'null');
    } catch {
      raw = null;
    }
    return sanitizeSanta(raw);
  }

  /**
   * Saves your progress; in co-op, sends the party's rescue on instead and saves only your own
   * delivery rounds.
   */
  private save() {
    let own = this.progress;
    if (this.link) {
      this.link.send({ step: this.progress.step, found: [...this.progress.found] });
      own = { ...this.load(), best: this.progress.best, rounds: this.progress.rounds, bests: { ...this.progress.bests } };
    }
    try {
      this.storage?.setItem(santaRules.storageKey, JSON.stringify(own));
    } catch {
      // Storage full or blocked: this session only.
    }
  }

  /** Co-op: the party's rescue is shared through this; null alone. */
  private link: { send(rescue: PartySanta): void } | null = null;

  /** Playing the party's rescue in co-op (specs/48-seasons.md#santa). */
  get inParty() {
    return this.link !== null;
  }

  /**
   * Co-op starts: the rescue plays from the party's (fresh if nobody has started it), its changes
   * go through `link`, and your own save keeps your own rescue. Delivery rounds stay yours.
   * True if that changed where you are in it.
   */
  joinParty(rescue: PartySanta | undefined, link: { send(rescue: PartySanta): void }) {
    const before = JSON.stringify([this.progress.step, this.progress.found]);
    this.link = link;
    this.herd.clear();
    this.progress = this.withRescue(this.progress, rescue ?? { step: 'meet', found: [] }, true);
    return JSON.stringify([this.progress.step, this.progress.found]) !== before;
  }

  /**
   * The party's rescue from the server, merged with this device's (which may be a step ahead, not
   * yet heard). Returns what to say if it moved on: a new step, or reindeer home.
   */
  partyUpdate(rescue: PartySanta | undefined): string | null {
    if (!this.link || !rescue) return null;
    const before = this.progress;
    this.progress = this.withRescue(before, rescue, false);
    for (const i of this.progress.found) this.herd.delete(i);
    if (this.progress.step !== before.step) return this.objective('winter')?.text ?? null;
    if (this.progress.found.length > before.found.length) return `Reindeer home: ${this.progress.found.length} of ${santaRules.reindeer}.`;
    return null;
  }

  /** Co-op ends: back to your own rescue, as saved. */
  leaveParty() {
    if (!this.link) return;
    this.link = null;
    this.herd.clear();
    this.progress = this.load();
  }

  /** `p` with the rescue's step and reindeer: taken as they are (`replace`), or merged, never going back. */
  private withRescue(p: SantaProgress, rescue: PartySanta, replace: boolean): SantaProgress {
    const later = replace || steps.indexOf(rescue.step) > steps.indexOf(p.step);
    const step = later ? rescue.step : p.step;
    const found = [...new Set([...(replace ? [] : p.found), ...rescue.found])].sort((a, b) => a - b);
    // Past the roundup, every reindeer is home.
    return { ...p, step, found: steps.indexOf(step) > steps.indexOf('reindeer') ? Array.from({ length: santaRules.reindeer }, (_, i) => i) : found };
  }

  private to(step: SantaStep) {
    this.progress.step = step;
    this.save();
  }

  /** Reindeer following you home, by index (not saved: on a reload they're back where they bolted to). */
  readonly herd = new Map<number, Follower>();

  /**
   * Steps the reindeer following you: each keeps its place behind you, and counts as home once
   * within `home` m of the sleigh. Returns what Santa says when the last comes home, or of each.
   */
  step(dt: number, leader: { x: number; z: number; yaw: number }, riding = false): string | null {
    const r = santaRules;
    const home = this.places.crash;
    let said: string | null = null;
    [...this.herd.entries()].forEach(([i, f], k) => {
      const side = (k % 2 ? 1 : -1) * (1.5 + Math.floor(k / 2) * 1.2);
      follow(f, leader, side, 3 + Math.floor(k / 2) * 2, dt, false);
      if (riding && Math.hypot(f.x - leader.x, f.z - leader.z) > 30) Object.assign(f, { x: leader.x, z: leader.z });
      if (Math.hypot(f.x - home.x, f.z - home.z) > r.home) return;
      this.herd.delete(i);
      const p = this.progress;
      p.found = [...p.found, i].sort((a, b) => a - b);
      if (p.found.length >= r.reindeer) {
        this.to('runners');
        said = "Santa: That's all eight! But the runners broke in the crash. I've radioed Hal at public works: he's driving a spare pair up in his plow. Meet him on the road just below!";
      } else {
        this.save();
        said = `Reindeer home: ${p.found.length} of ${r.reindeer}.`;
      }
    });
    return said;
  }

  /** The reindeer still out on the mountain, with their indices. */
  missing() {
    return this.spots.map((p, i) => ({ ...p, i })).filter((p) => !this.progress.found.includes(p.i) && !this.herd.has(p.i));
  }

  /** What E does here on foot in `season`, if anything. */
  action(at: Point, season: Season): SantaAction | null {
    if (season !== 'winter') return null;
    const r = santaRules;
    const near = (p: Point) => Math.hypot(p.x - at.x, p.z - at.z) <= r.reach;
    const p = this.progress;
    if (p.step === 'meet' && near(this.places.juniper))
      return {
        label: 'Talk to Juniper',
        run: () => {
          this.to('santa');
          return "Juniper: Santa's sleigh came down below the West Peak and the reindeer ran off! Please find him. I've marked the spot.";
        },
      };
    if (p.step === 'santa' && near(this.places.crash))
      return {
        label: 'Dig Santa out',
        run: () => {
          this.to('reindeer');
          return `Santa: Ho ho! Thank you! Now, my reindeer: all ${r.reindeer} of them are out on the mountain somewhere. Walk up slowly and they'll follow you home.`;
        },
      };
    if (p.step === 'reindeer') {
      const deer = this.missing().find(near);
      if (deer)
        return {
          label: 'Lead the reindeer home',
          run: () => {
            // The whole group falls in behind you.
            const group = this.missing().filter((d) => this.groupOf[d.i] === this.groupOf[deer.i]);
            for (const d of group) this.herd.set(d.i, { x: d.x, z: d.z, yaw: 0, speed: 0 });
            const count = `${p.found.length + this.herd.size} of ${r.reindeer} found`;
            return group.length > 1 ? `All ${group.length} follow you. Lead them back to Santa's sleigh (${count}).` : `It follows you. Lead it back to Santa's sleigh (${count}).`;
          },
        };
    }
    if (p.step === 'runners' && near(this.places.halUp))
      return {
        label: 'Ask Hal for the runners',
        run: () => {
          this.to('fix');
          return "Hal: Santa's runners, hot off the truck! Take these up to him. Tell him the plow's on me if he ever needs one.";
        },
      };
    if (p.step === 'fix' && near(this.places.crash))
      return {
        label: 'Fit the new runners',
        run: () => {
          this.to('ready');
          return "Santa: Good as new! Now talk to me by the sleigh, and we'll take presents to all of Mill Valley.";
        },
      };
    return null;
  }

  /** Where to go next, for the objective, in winter. */
  objective(season: Season): { text: string; target: { x: number; z: number; label: string } } | null {
    if (season !== 'winter') return null;
    const r = santaRules;
    const p = this.progress;
    switch (p.step) {
      case 'meet':
        return null;
      case 'santa':
        return { text: 'Find Santa below the West Peak', target: { ...this.places.crash, label: 'Santa' } };
      case 'reindeer': {
        if (this.herd.size) return { text: `Lead the reindeer to the sleigh: ${p.found.length} of ${r.reindeer} home`, target: { ...this.places.crash, label: 'Sleigh' } };
        const next = this.missing()[0];
        return next ? { text: `Round up the reindeer: ${p.found.length} of ${r.reindeer}`, target: { x: next.x, z: next.z, label: 'Reindeer' } } : null;
      }
      case 'runners':
        return { text: 'Meet Hal and his plow on the road below the crash', target: { ...this.places.halUp, label: 'Hal' } };
      case 'fix':
        return { text: "Take the runners up to Santa's sleigh", target: { ...this.places.crash, label: 'Sleigh' } };
      default:
        return null;
    }
  }

  /** Records a delivery round's score. */
  finishRound(score: number, id: RoundId = 'millValley') {
    this.progress.rounds++;
    this.progress.best = Math.max(this.progress.best, Math.round(score));
    this.progress.bests[id] = Math.max(this.progress.bests[id] ?? 0, Math.round(score));
    this.save();
  }

  /** Where the sleigh waits with Santa: by the crash until the first round is flown, then at Pantoll. */
  home(): Point {
    return this.progress.rounds > 0 ? this.places.pantoll : this.places.crash;
  }
}

/** Flying a sleigh, Space or the primary fire button (the left mouse button) throws presents (specs/48-seasons.md#the-delivery-challenge). */
export const throwingPresents = (keys: { has(code: string): boolean }) => keys.has('Space') || keys.has('Mouse0');

/** A present falling from the sleigh, or lying where it landed. */
export interface Present {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: number;
  landed: boolean;
  /** The round's time it landed at (s). */
  at: number;
  /** How it tumbles as it falls (rad/s), and its turn now. */
  spin: number;
  turn: number;
}

export const presentColors = [0xc8362e, 0x2f8f4e, 0x2d6fb8, 0xe0a82a, 0x8a3fb0, 0xf2f0ea];

/** Houses in cells this big (m), to find the ones a present lands by. */
const CELL = 20;

/**
 * A delivery round (specs/48-seasons.md#the-delivery-challenge): presents flung from the sleigh in
 * a spray while Space is held (they fall with their throw and the sleigh's speed and drift with
 * the wind), each lit house reached by one landing within `hit` m of its middle, scored against
 * the goal, over a time limit. `DeliveryRound.free()` is the same sack in free flight, for fun.
 */
export class DeliveryRound {
  presents: Present[] = [];
  left: number;
  time = 0;
  done = false;
  private carry = 0;
  /** Presents thrown so far. */
  thrown = 0;
  private seed = 2512;
  /** Which targets have a present, how many, and those reached since last read (drain it). */
  readonly reached: boolean[];
  count = 0;
  readonly fresh: number[] = [];
  /** Targets by cell. */
  private readonly cells = new Map<number, number[]>();

  constructor(
    readonly targets: Point[],
    /** Seconds the round lasts. */
    readonly limit = deliveryRounds[0].time,
    /** Houses that make the goal: the score's 100. */
    readonly goal = deliveryRounds[0].goal,
    /** How hard each present is thrown (m/s): across the track, along it, and up. */
    private readonly spray = santaRules.spray,
    sack = santaRules.presents,
  ) {
    this.left = sack;
    this.reached = targets.map(() => false);
    targets.forEach((t, i) => {
      const k = cellKey(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
      const list = this.cells.get(k);
      if (list) list.push(i);
      else this.cells.set(k, [i]);
    });
  }

  /** The sack in free flight: no houses, no time limit, never empty. */
  static free() {
    return new DeliveryRound([], Infinity, Infinity, santaRules.spray, Infinity);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Flings presents from (x, y, z) moving at (vx, vy, vz) while `holding` Space, `rate` a second. */
  drop(dt: number, holding: boolean, at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) {
    if (!holding || this.left <= 0 || this.done) {
      this.carry = 0;
      return;
    }
    // Across the track, and along it.
    const h = Math.hypot(v.x, v.z);
    const ax = h > 0.5 ? v.x / h : 1,
      az = h > 0.5 ? v.z / h : 0;
    const sx = -az,
      sz = ax;
    const sp = this.spray;
    this.carry += dt * santaRules.rate;
    while (this.carry >= 1 && this.left > 0) {
      this.carry -= 1;
      this.left--;
      const side = (this.random() * 2 - 1) * sp.side,
        along = (this.random() * 2 - 1) * sp.along,
        up = this.random() * sp.up;
      this.presents.push({
        x: at.x,
        y: at.y - 0.5,
        z: at.z,
        vx: v.x + sx * side + ax * along,
        vy: Math.min(0, v.y) + up,
        vz: v.z + sz * side + az * along,
        color: presentColors[this.thrown++ % presentColors.length],
        landed: false,
        at: 0,
        spin: (this.random() * 2 - 1) * 6,
        turn: this.random() * Math.PI * 2,
      });
    }
  }

  /** Moves the falling presents: gravity, a little drag, and the wind; they land on the ground or float. Lets the oldest landed ones go. */
  step(dt: number, ground: (x: number, z: number, fromY: number) => number, wind: { x: number; z: number }) {
    if (!this.done) this.time += dt;
    const r = santaRules;
    for (const p of this.presents) {
      if (p.landed) continue;
      p.vy -= 9.81 * dt;
      // Air drag toward the wind's speed.
      const k = Math.min(1, 0.04 * dt);
      p.vx += (wind.x - p.vx) * k;
      p.vz += (wind.z - p.vz) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.turn += p.spin * dt;
      const g = ground(p.x, p.z, p.y + 1);
      if (p.y <= g) {
        p.y = g;
        p.landed = true;
        p.at = this.time;
        this.land(p);
      }
    }
    // Landed ones lie a while; past the most shown, the oldest go first.
    if (this.presents.some((p) => p.landed && this.time - p.at > r.linger)) this.presents = this.presents.filter((p) => !p.landed || this.time - p.at <= r.linger);
    if (this.presents.length > r.shown) this.presents.splice(0, this.presents.length - r.shown);
    if (!this.done && (this.time >= this.limit || this.count >= this.goal || (this.left <= 0 && this.presents.every((p) => p.landed)))) this.done = true;
  }

  /** Every house within `hit` m of where `p` landed is reached. */
  private land(p: Present) {
    const hit = santaRules.hit;
    const ci = Math.floor(p.x / CELL),
      cj = Math.floor(p.z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const k of this.cells.get(cellKey(i, j)) ?? []) {
          if (this.reached[k]) continue;
          const t = this.targets[k];
          if (Math.hypot(t.x - p.x, t.z - p.z) > hit) continue;
          this.reached[k] = true;
          this.count++;
          this.fresh.push(k);
        }
  }

  /** The score to 100: houses reached against the goal. */
  score() {
    const reached = this.reached.filter(Boolean).length;
    return Math.round(100 * Math.min(1, reached / this.goal));
  }
}

const cellKey = (i: number, j: number) => i * 100003 + j;

/** Where the departing sleigh is, and how it moves. */
export interface DepartingSleigh {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  airborne: boolean;
}

export const farewellRules = {
  /** Landed and slower than this (m/s) for `settle` s, you're set down. */
  still: 1,
  settle: 1,
  /** It runs along the ground this long (s) gathering speed, then climbs away at `climb` m/s and `rise` m/s up; gone after `gone` s. */
  run: 3,
  climb: 25,
  rise: 6,
  gone: 25,
};

/**
 * Santa's drop-off after a round (specs/48-seasons.md#the-delivery-challenge): land, and you're
 * set down beside the sleigh; then it runs ahead and climbs away with Santa aboard, and is gone.
 */
export class SantaFarewell {
  phase: 'land' | 'leaving' | 'gone' = 'land';
  sleigh: DepartingSleigh | null = null;
  private t = 0;
  private stillFor = 0;
  private base = 0;

  /** While landing: true once it's time to set you down (landed and nearly still a moment, or you're not aboard). */
  dropOff(dt: number, s: { aboard: boolean; airborne: boolean; speed: number }) {
    if (this.phase !== 'land') return false;
    if (!s.aboard) return true;
    this.stillFor = !s.airborne && Math.abs(s.speed) < farewellRules.still ? this.stillFor + dt : 0;
    return this.stillFor >= farewellRules.settle;
  }

  /** Off it goes, from where it stands. */
  leave(from: { x: number; y: number; z: number; yaw: number }) {
    this.phase = 'leaving';
    this.t = 0;
    this.base = from.y;
    this.sleigh = { ...from, speed: 0, airborne: false };
  }

  /** Moves the departing sleigh `dt` s on: along the ground, then up and away, keeping clear of the ground under it. */
  fly(dt: number, ground: (x: number, z: number) => number) {
    const s = this.sleigh;
    if (this.phase !== 'leaving' || !s) return;
    const r = farewellRules;
    this.t += dt;
    const up = this.t > r.run;
    s.speed = up ? Math.min(r.climb, s.speed + 6 * dt) : (r.climb * 0.6 * this.t) / r.run;
    s.x -= Math.sin(s.yaw) * s.speed * dt;
    s.z -= Math.cos(s.yaw) * s.speed * dt;
    const floor = ground(s.x, s.z);
    this.base = up ? this.base + r.rise * dt : floor;
    // Clear of the ground under it once up, easing into that clearance.
    s.y = Math.max(this.base, floor + (up ? Math.min(3, (this.t - r.run) * r.rise) : 0));
    s.airborne = up;
    if (this.t >= r.gone) {
      this.phase = 'gone';
      this.sleigh = null;
    }
  }
}
