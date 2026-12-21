// Points for slides, near misses and jumps, multiplied while you string them together
// (specs/84-driving-points.md).
import type { Car } from '../physics/car';
import type { SettingsStorage } from '../settings';
import { saveKeys } from './saves';
import type { TrafficBox } from './simulation';

const deg = Math.PI / 180;

export const pointRules = {
  /** A slide starts past `angle` and ends under `over`, rad, for `settle` s; it counts after `least` s above `speed` m/s. Points a second for each degree and m/s. */
  slide: { angle: 12 * deg, over: 8 * deg, settle: 0.25, least: 0.5, speed: 8, worth: 0.2, most: 1500 },
  /** Closer than `gap` m to a car in traffic going `moving` m/s or more, at `speed` m/s or more and `closing` between you, and not the same car again for `again` s. */
  miss: { gap: 1.2, reach: 12, moving: 2, speed: 12, closing: 10, worth: 100, each: 4, again: 3 },
  jump: { least: 0.5, speed: 8, worth: 250, settle: 0.3 },
  /** Banked after this long without a feat, s. Multiplied by the feats, up to `most`. */
  chain: { bank: 2.5, most: 5 },
  /** Turned further than this from the way you're going, rad: spun. */
  spin: 110 * deg,
  /** Damage in one step, in points of condition, that loses the chain. */
  crash: 0.5,
};

/** The vehicle you drive, as the points see it. */
export interface DrivingView {
  id: string;
  x: number;
  z: number;
  speed: number;
  /** How far the nose is off the way it's going, rad, left positive. */
  slide: number;
  /** Wheels on the ground, and how upright it is (1: level). */
  grounded: number;
  up: number;
  condition: number;
  /** Its outline, worked out only with traffic near. */
  circles(): Circle[];
  velocity: { x: number; z: number };
  traffic: readonly Pick<TrafficBox, 'id' | 'circles' | 'velocity'>[];
}
type Circle = { x: number; z: number; radius: number; y0: number; y1: number };

export function drivingView(entry: { id: string; condition: number }, car: Car, traffic: DrivingView['traffic']): DrivingView {
  const { position, velocity: v, forward, right, up } = car.body;
  const speed = Math.hypot(v.x, v.z);
  return {
    id: entry.id, x: position.x, z: position.z, speed, up: up.y, condition: entry.condition, velocity: v, traffic,
    slide: speed > 3 ? Math.atan2(-v.dot(right), v.dot(forward)) : 0,
    grounded: car.wheels.filter((w) => w.contact).length,
    circles: () => car.footprint(),
  };
}

type FeatName = 'Slide' | 'Near miss' | 'Jump';

export class DrivingPoints {
  total = 0;
  best = 0;
  /** The points in the chain, before they're multiplied, and how many feats made them. */
  chain = 0;
  feats = 0;
  /** The feat going on, or the last one: what it is and what it's worth. */
  now: { label: FeatName; points: number } | null = null;
  /** How the last chain ended. */
  ended: { banked: boolean; points: number; best: boolean; at: number } | null = null;
  private slide: { side: number; time: number; points: number; over: number; counted: boolean } | null = null;
  private air = 0;
  private landing: { air: number; left: number } | null = null;
  private idle = 0;
  private last: { time: number; view: DrivingView } | null = null;
  /** Cars being passed: the nearest they came, how near they were at the last look, and when they last scored. */
  private readonly passing = new Map<number, { least: number; gap: number; closing: number; done: boolean; seen: number }>();

  constructor(private readonly storage?: SettingsStorage) {
    try {
      const saved = JSON.parse(storage?.getItem(saveKeys.drivingPoints.key) ?? 'null');
      if (Number.isInteger(saved?.total) && Number.isInteger(saved.best) && saved.total >= saved.best && saved.best >= 0) {
        this.total = saved.total;
        this.best = saved.best;
      }
    } catch {
      // Damaged, or storage blocked: from nothing.
    }
  }

  get multiplier() {
    return Math.max(1, Math.min(pointRules.chain.most, this.feats));
  }

  /** Seconds the chain has left before it's banked, 0–1. */
  get left() {
    return this.feats ? Math.max(0, 1 - this.idle / pointRules.chain.bank) : 0;
  }

  /** `view`: what you're driving; null for nothing that scores. */
  step(time: number, view: DrivingView | null) {
    const last = this.last;
    this.last = view && { time, view };
    if (!view || last?.view.id !== view.id) {
      this.bank(time);
      return this.clear();
    }
    const dt = time - last.time;
    if (dt <= 0) return;
    // Put somewhere else: a reset, a tow or a fast trip.
    if (Math.hypot(view.x - last.view.x, view.z - last.view.z) > 120 * dt + 6) return this.lose(time);
    if (last.view.condition - view.condition > pointRules.crash) return this.lose(time);
    if (Math.abs(view.slide) > pointRules.spin && view.speed > pointRules.slide.speed && view.grounded > 1 && (this.feats || this.slide)) return this.lose(time);

    this.sliding(dt, view);
    this.jumping(dt, view);
    if (view.speed >= pointRules.miss.speed) this.passes(time, view);
    else this.passing.clear();

    this.idle += dt;
    if (this.slide?.counted || this.air > pointRules.jump.least || this.landing) this.idle = 0;
    if (this.feats && this.idle > pointRules.chain.bank) this.bank(time);
  }

  private feat(label: FeatName, points: number) {
    this.feats++;
    this.chain += points;
    this.now = { label, points };
    this.idle = 0;
  }

  private sliding(dt: number, v: DrivingView) {
    const r = pointRules.slide;
    const angle = Math.abs(v.slide), side = Math.sign(v.slide);
    let s = this.slide;
    if (s && ((side !== s.side && angle > r.angle) || s.over > r.settle || v.speed < r.speed)) this.slide = s = null;
    if (!s) {
      if (angle < r.angle || v.speed < r.speed || v.grounded < 2) return;
      this.slide = s = { side, time: 0, points: 0, over: 0, counted: false };
    }
    if (v.grounded < 2) return;
    s.over = side !== s.side || angle < r.over ? s.over + dt : 0;
    if (s.over) return;
    s.time += dt;
    const before = Math.round(s.points);
    s.points = Math.min(r.most, s.points + (angle / deg) * v.speed * r.worth * dt);
    if (!s.counted) {
      if (s.time < r.least) return;
      s.counted = true;
      this.feat('Slide', Math.round(s.points));
      return;
    }
    // Still going: the chain grows with it.
    this.chain += Math.round(s.points) - before;
    this.now = { label: 'Slide', points: Math.round(s.points) };
  }

  private jumping(dt: number, v: DrivingView) {
    const r = pointRules.jump;
    if (!v.grounded) {
      if (this.air || v.speed >= r.speed) this.air += dt;
      this.landing = null;
      return;
    }
    if (this.air >= r.least) this.landing = { air: this.air, left: r.settle };
    this.air = 0;
    if (!this.landing) return;
    // Down, and still on its wheels a moment later.
    this.landing.left -= dt;
    if (v.up < 0.6) this.landing = null;
    else if (this.landing.left <= 0) {
      this.feat('Jump', Math.round(this.landing.air * r.worth));
      this.landing = null;
    }
  }

  private passes(time: number, v: DrivingView) {
    const r = pointRules.miss;
    if (!v.traffic.length) return this.passing.clear();
    const mine = v.circles();
    for (const box of v.traffic) {
      if (box.id === undefined) continue;
      let gap = Infinity;
      for (const a of mine)
        for (const b of box.circles) if (a.y1 >= b.y0 && b.y1 >= a.y0) gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius);
      const p = this.passing.get(box.id);
      if (!p) {
        this.passing.set(box.id, { least: gap, gap, closing: 0, done: false, seen: time });
        continue;
      }
      if (p.done && time - p.seen > r.again) Object.assign(p, { least: Infinity, done: false });
      if (gap < p.least) p.closing = Math.hypot(v.velocity.x - box.velocity.x, v.velocity.z - box.velocity.z);
      p.least = Math.min(p.least, gap);
      // Past it, and never touched it.
      if (!p.done && gap > p.gap && p.least < r.gap) {
        p.done = true;
        p.seen = time;
        if (p.least > 0 && p.closing >= r.closing && Math.hypot(box.velocity.x, box.velocity.z) >= r.moving) this.feat('Near miss', Math.round(r.worth + r.each * p.closing));
      }
      p.gap = gap;
    }
    for (const id of this.passing.keys()) if (!v.traffic.some((b) => b.id === id)) this.passing.delete(id);
  }

  private bank(time: number) {
    if (!this.feats) return;
    const points = this.chain * this.multiplier, best = points > this.best;
    this.total += points;
    if (best) this.best = points;
    this.ended = { banked: true, points, best, at: time };
    this.clear();
    try {
      this.storage?.setItem(saveKeys.drivingPoints.key, JSON.stringify({ total: this.total, best: this.best }));
    } catch {
      // Full, or private browsing: kept for this visit.
    }
  }

  private lose(time: number) {
    if (this.feats) this.ended = { banked: false, points: this.chain * this.multiplier, best: false, at: time };
    this.clear();
  }

  private clear() {
    this.chain = this.feats = this.idle = this.air = 0;
    this.now = this.slide = this.landing = null;
    this.passing.clear();
  }
}
