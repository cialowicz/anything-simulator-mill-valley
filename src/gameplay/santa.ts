// Santa (specs/48-seasons.md#santa): his sleigh has crash-landed below Mt. Tam's West Peak and
// its eight reindeer have bolted across the mountain. Juniper the elf, at Pantoll, asks for your
// help: dig Santa out, round up the reindeer, bring new runners from Hal at public works, fit
// them, and then fly the sleigh over the towns after sunset, dropping presents on the houses lit
// for the holidays. Progress is saved; bad data is dropped.
import type { Point } from '../world/map';
import { saveKeys } from './saves';
import type { Season } from './seasons';

export type SantaStep = 'meet' | 'santa' | 'reindeer' | 'runners' | 'fix' | 'ready';
const steps: SantaStep[] = ['meet', 'santa', 'reindeer', 'runners', 'fix', 'ready'];

export interface SantaProgress {
  step: SantaStep;
  /** The reindeer found, by their index. */
  found: number[];
  /** The best delivery round's score (0–100), and how many rounds were flown. */
  best: number;
  rounds: number;
}

export const santaRules = {
  storageKey: saveKeys.santa.key,
  /** Juniper waits at Pantoll; Santa and his sleigh lie below the West Peak; Hal by the plow. */
  juniper: { x: -4962, z: 326 } as Point,
  crash: { x: -4180, z: -1620 } as Point,
  hal: { x: 214, z: 82 } as Point,
  reindeer: 8,
  /** The reindeer bolted this far from the sleigh (m). */
  scatter: [300, 1100] as [number, number],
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
  return { step: 'meet', found: [], best: 0, rounds: 0 };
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
  readonly places: { juniper: Point; crash: Point; hal: Point };

  constructor(
    dry: (x: number, z: number) => boolean,
    private readonly storage?: SantaStorage,
    /** Open ground with nothing standing near: the sleigh lies out in the open, with room to take off. */
    open: (x: number, z: number) => boolean = () => true,
  ) {
    const r = santaRules;
    this.places = { juniper: nearestDry(r.juniper, dry), crash: nearestDry(r.crash, (x, z) => dry(x, z) && open(x, z), 400), hal: nearestDry(r.hal, dry) };
    let raw: unknown = null;
    try {
      raw = JSON.parse(storage?.getItem(santaRules.storageKey) ?? 'null');
    } catch {
      raw = null;
    }
    this.progress = sanitizeSanta(raw);
    this.spots = reindeerSpots(dry, this.places.crash);
  }

  private save() {
    try {
      this.storage?.setItem(santaRules.storageKey, JSON.stringify(this.progress));
    } catch {
      // Storage full or blocked: this session only.
    }
  }

  private to(step: SantaStep) {
    this.progress.step = step;
    this.save();
  }

  /** The reindeer still out on the mountain, with their indices. */
  missing() {
    return this.spots.map((p, i) => ({ ...p, i })).filter((p) => !this.progress.found.includes(p.i));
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
            p.found = [...p.found, deer.i].sort((a, b) => a - b);
            if (p.found.length >= r.reindeer) {
              this.to('runners');
              return "Santa: That's all eight! But the runners broke in the crash. Hal at public works, by the Westamerica Bank, has a spare pair.";
            }
            this.save();
            return `Reindeer found: ${p.found.length} of ${r.reindeer}. It trots back to the sleigh.`;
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
  finishRound(score: number) {
    this.progress.rounds++;
    this.progress.best = Math.max(this.progress.best, Math.round(score));
    this.save();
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

  constructor(readonly targets: Point[]) {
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
    if (!this.done && (this.time >= santaRules.time || this.reached.every(Boolean) || (this.left <= 0 && this.presents.every((p) => p.landed)))) this.done = true;
  }

  /** The score to 100: houses reached, presents on target, and time left. */
  score() {
    const r = santaRules;
    const dropped = this.presents.filter((p) => p.landed).length;
    const onTarget = this.presents.filter((p) => p.on >= 0).length;
    const houses = this.reached.filter(Boolean).length / this.targets.length;
    const aim = dropped ? onTarget / dropped : 0;
    const time = this.reached.every(Boolean) ? Math.max(0, 1 - this.time / r.time) : 0;
    return Math.round(r.parts.houses * houses + r.parts.aim * aim + r.parts.time * time);
  }
}
