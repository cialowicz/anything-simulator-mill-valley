// Santa (specs/48-seasons.md#santa): his sleigh has crash-landed below Mt. Tam's West Peak and
// its eight reindeer have bolted across the mountain. Juniper the elf, at Pantoll, asks for your
// help: dig Santa out, round up the reindeer, bring new runners from Hal at public works, fit
// them, and then fly the sleigh over the towns after sunset, dropping presents on the houses lit
// for the holidays. Progress is saved; bad data is dropped.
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

export type RoundId = 'millValley' | 'bay' | 'storm';

/** A delivery round: where its target houses are (lit ones within `radius` of each place, those above `above` m only), its time, and any wind (m/s) it flies in. */
export interface RoundDef {
  id: RoundId;
  name: string;
  areas: { at: Point; radius: number; above?: number }[];
  time: number;
  wind?: number;
}

/** The three rounds (specs/48-seasons.md#the-delivery-challenge), each unlocked by a bronze (50) in the one before. */
export const deliveryRounds: RoundDef[] = [
  { id: 'millValley', name: 'Mill Valley', areas: [{ at: { x: 0, z: 0 }, radius: 1400 }], time: 300 },
  {
    id: 'bay',
    name: 'Strawberry and Belvedere',
    areas: [
      { at: { x: 3780, z: 1040 }, radius: 900 },
      { at: { x: 7300, z: 3550 }, radius: 800 },
    ],
    time: 420,
  },
  { id: 'storm', name: 'The hills in a storm', areas: [{ at: { x: 0, z: 0 }, radius: 2200, above: 80 }], time: 360, wind: 14 },
];

/** Whether round `id` is open: the first always, each other once the one before has a bronze. */
export function roundUnlocked(p: SantaProgress, id: RoundId) {
  const i = deliveryRounds.findIndex((r) => r.id === id);
  return i === 0 || (p.bests[deliveryRounds[i - 1].id] ?? 0) >= 50;
}

/** The round Santa offers: the first open one without gold, or the first again once all have it. */
export function nextRound(p: SantaProgress): RoundDef {
  return deliveryRounds.find((r) => roundUnlocked(p, r.id) && (p.bests[r.id] ?? 0) < 90) ?? deliveryRounds[0];
}

/**
 * A round's target houses: lit houses in its areas (shared out evenly between them), at least
 * 120 m apart, a different set for each `turn`.
 */
export function roundTargets(def: RoundDef, houses: readonly { x: number; z: number; base: number }[], turn: number): Point[] {
  const picked: Point[] = [];
  let seed = 77 + turn * 131 + def.id.length * 977;
  const pools = def.areas.map((a) => houses.filter((h) => Math.hypot(h.x - a.at.x, h.z - a.at.z) <= a.radius && h.base >= (a.above ?? -Infinity)));
  for (let k = 0; k < 2000 && picked.length < santaRules.targets; k++) {
    const pool = pools[picked.length % pools.length];
    if (!pool.length) continue;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const h = pool[seed % pool.length];
    if (picked.every((p) => Math.hypot(p.x - h.x, p.z - h.z) > 120)) picked.push({ x: h.x, z: h.z });
  }
  return picked;
}

export const santaRules = {
  storageKey: saveKeys.santa.key,
  /** Juniper waits at Pantoll; Santa and his sleigh lie below the West Peak; Hal by the bank, unless told where the plow is. */
  juniper: { x: -4962, z: 326 } as Point,
  crash: { x: -4180, z: -1620 } as Point,
  hal: { x: 214, z: 82 } as Point,
  reindeer: 8,
  /** The reindeer bolted this far from the sleigh (m); led back, one counts home within `home` m of it. */
  scatter: [300, 1100] as [number, number],
  home: 15,
  /** E reaches this far (m). */
  reach: 3,
  /** A round: target houses, presents, seconds, and how near a present must land to a target's middle (m). */
  targets: 10,
  presents: 120,
  time: 300,
  hit: 9,
  /** Presents leave the sleigh this many a second while Space is held. */
  rate: 6,
  /** Points: houses reached, presents on target, time left. */
  parts: { houses: 60, aim: 25, time: 15 },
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

/** Where the reindeer bolted to: spread round the mountain from the sleigh, on open dry ground. */
export function reindeerSpots(dry: (x: number, z: number) => boolean, crash: Point = santaRules.crash): Point[] {
  const r = santaRules;
  const out: Point[] = [];
  let seed = 1225;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 400 && out.length < r.reindeer; k++) {
    const a = (out.length / r.reindeer) * Math.PI * 2 + random() * 0.6;
    const d = r.scatter[0] + random() * (r.scatter[1] - r.scatter[0]);
    const p = { x: crash.x + Math.cos(a) * d, z: crash.z + Math.sin(a) * d };
    if (dry(p.x, p.z)) out.push(p);
  }
  return out;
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
  /** Where Juniper waits, Santa and his sleigh lie, and Hal stands: on open dry ground by their places. */
  readonly places: { juniper: Point; crash: Point; hal: Point; pantoll: Point };

  constructor(
    dry: (x: number, z: number) => boolean,
    private readonly storage?: SantaStorage,
    /** Open ground with nothing standing near: the sleigh lies out in the open, with room to take off. */
    open: (x: number, z: number) => boolean = () => true,
    /** Where Hal looks for ground to stand on: beside the plow, wherever it's parked (`besidePlow`). */
    halNear: Point = santaRules.hal,
  ) {
    const r = santaRules;
    this.places = {
      juniper: nearestDry(r.juniper, dry),
      crash: nearestDry(r.crash, (x, z) => dry(x, z) && open(x, z), 400),
      hal: nearestDry(halNear, dry),
      // After the first round the sleigh stays at Pantoll, on open ground near Juniper.
      pantoll: nearestDry(r.juniper, (x, z) => dry(x, z) && open(x, z), 380),
    };
    this.progress = this.load();
    this.spots = reindeerSpots(dry, this.places.crash);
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
        said = "Santa: That's all eight! But the runners broke in the crash. Hal at public works, by the Westamerica Bank, has a spare pair.";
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
            this.herd.set(deer.i, { x: deer.x, z: deer.z, yaw: 0, speed: 0 });
            return `It follows you. Lead it back to Santa's sleigh (${p.found.length + this.herd.size} of ${r.reindeer} found).`;
          },
        };
    }
    if (p.step === 'runners' && near(this.places.hal))
      return {
        label: 'Ask Hal for the runners',
        run: () => {
          this.to('fix');
          return "Hal: Santa's runners? Sure, take these. Tell him the plow's on me if he ever needs one.";
        },
      };
    if (p.step === 'fix' && near(this.places.crash))
      return {
        label: 'Fit the new runners',
        run: () => {
          this.to('ready');
          return 'Santa: Good as new! After sunset, climb aboard and we will deliver the presents. Space drops them.';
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
        return { text: 'Get new runners from Hal at public works', target: { ...this.places.hal, label: 'Hal' } };
      case 'fix':
        return { text: "Fit the runners to Santa's sleigh", target: { ...this.places.crash, label: 'Sleigh' } };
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
  /** The target it landed on, or -1. */
  on: number;
}

const presentColors = [0xc8362e, 0x2f8f4e, 0x2d6fb8, 0xe0a82a, 0x8a3fb0, 0xf2f0ea];

/**
 * A delivery round (specs/48-seasons.md#the-delivery-challenge): target houses to reach, presents
 * to drop on them (they fall with the sleigh's speed and drift with the wind), and a time limit.
 */
export class DeliveryRound {
  readonly presents: Present[] = [];
  left = santaRules.presents;
  time = 0;
  done = false;
  private carry = 0;
  /** Which targets have a present. */
  readonly reached: boolean[];

  constructor(
    readonly targets: Point[],
    /** Seconds the round lasts. */
    readonly limit = santaRules.time,
  ) {
    this.reached = targets.map(() => false);
  }

  /** Drops presents from (x, y, z) moving at (vx, vy, vz) while `holding` Space, about 6 a second. */
  drop(dt: number, holding: boolean, at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) {
    if (!holding || this.left <= 0 || this.done) {
      this.carry = 0;
      return;
    }
    this.carry += dt * santaRules.rate;
    while (this.carry >= 1 && this.left > 0) {
      this.carry -= 1;
      this.left--;
      const n = santaRules.presents - this.left;
      this.presents.push({ x: at.x, y: at.y - 0.5, z: at.z, vx: v.x, vy: Math.min(0, v.y), vz: v.z, color: presentColors[n % presentColors.length], landed: false, on: -1 });
    }
  }

  /** Moves the falling presents: gravity, a little drag, and the wind; they land on the ground or float. */
  step(dt: number, ground: (x: number, z: number, fromY: number) => number, wind: { x: number; z: number }) {
    if (!this.done) this.time += dt;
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
      const g = ground(p.x, p.z, p.y + 1);
      if (p.y <= g) {
        p.y = g;
        p.landed = true;
        const hit = this.targets.findIndex((t) => Math.hypot(t.x - p.x, t.z - p.z) <= santaRules.hit);
        p.on = hit;
        if (hit >= 0) this.reached[hit] = true;
      }
    }
    if (!this.done && (this.time >= this.limit || this.reached.every(Boolean) || (this.left <= 0 && this.presents.every((p) => p.landed)))) this.done = true;
  }

  /** The score to 100: houses reached, presents on target, and time left. */
  score() {
    const r = santaRules;
    const dropped = this.presents.filter((p) => p.landed).length;
    const onTarget = this.presents.filter((p) => p.on >= 0).length;
    const houses = this.reached.filter(Boolean).length / this.targets.length;
    const aim = dropped ? onTarget / dropped : 0;
    const time = this.reached.every(Boolean) ? Math.max(0, 1 - this.time / this.limit) : 0;
    return Math.round(r.parts.houses * houses + r.parts.aim * aim + r.parts.time * time);
  }
}
