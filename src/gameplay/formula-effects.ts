import { ExhaustFlames } from './exhaust-flames';

// Use the shared simulation clock so all drivers see the same two flashes per second.
export function formulaRainLight(time: number, night: boolean, rain: number, wetness: number) {
  return (night || rain > 0 || wetness > 0) && time % 0.5 < 0.25;
}

/**
 * How the floor strikes the road under hard braking or over a bump, and scrapes along it at speed,
 * every so many meters: the sparks each throws, and how long that takes, s.
 */
export const cueRules = { strike: { sparks: 160, time: 0.28 }, scrape: { speed: 60, every: 35, sparks: 40, time: 0.14 } } as const;

/**
 * How hard the car is down on the road: the most any wheel on pavement has used of its travel, 0-1,
 * or -1 with none on it. Fold in the last value (`before`): a sharp bump can load and unload a
 * wheel between two rendered frames.
 */
export function floorLoad(wheels: readonly { contact: boolean; surface: string; compression: number; travel: number }[], before: number) {
  for (const w of wheels) if (w.contact && w.surface === 'pavement') before = Math.max(before, 0, w.compression / w.travel);
  return before;
}

export class FormulaCues {
  private readonly exhaust = new ExhaustFlames('formula');
  private ready = false;
  private braking = false;
  private compressed = false;
  private cooldown = 0;
  /** Meters run with the floor on the road since it last threw sparks. */
  private run = 0;
  /** What the floor is doing now, and for how much longer, s. */
  private contact: { readonly sparks: number; readonly time: number } = cueRules.strike;
  private left = 0;
  sparks = false;
  /** A small burst off the floor, held down on the road by the downforce. */
  scrape = false;
  /** How many sparks, and what's left over of one, to throw for the last update: most at first, dying away. */
  shower = 0;

  /** How far the flames reach behind the tailpipes, m, and the size, 0-1, of a bang in the last update. */
  get flame() {
    return this.exhaust.flame;
  }
  get bark() {
    return this.exhaust.bark;
  }
  /** How hard the floor is grinding on the road, 0-1, for its glow. */
  get grind() {
    return this.left / cueRules.strike.time;
  }

  reset() {
    this.ready = this.sparks = this.scrape = false;
    this.cooldown = this.run = this.left = this.shower = 0;
    this.exhaust.reset();
  }

  /** Compression is a fraction of suspension travel, or -1 without pavement contact. */
  update(dt: number, speed: number, brake: number, throttle: number, compression: number) {
    this.sparks = this.scrape = false;
    this.shower = 0;
    this.exhaust.update(dt, speed, throttle);
    if (dt <= 0) return;
    if (dt > 0.5) this.reset();
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.ready) {
      const dive = !this.braking && brake >= 0.75 && speed >= 30;
      const bump = !this.compressed && compression >= 0.85 && speed >= 20;
      this.sparks = compression >= 0 && this.cooldown < 1e-6 && (dive || bump);
      if (this.sparks) this.cooldown = 0.3;
      this.run = compression >= 0 && speed >= cueRules.scrape.speed ? this.run + speed * dt : 0;
      if (this.run >= cueRules.scrape.every) {
        this.run -= cueRules.scrape.every;
        this.scrape = !this.sparks;
      }
    }
    if (this.sparks || this.scrape) {
      this.contact = this.sparks ? cueRules.strike : cueRules.scrape;
      this.left = this.contact.time;
    }
    // Off the road, the floor has nothing to grind on.
    if (compression < 0) this.left = 0;
    const { sparks, time } = this.contact, before = (this.left / time) ** 2;
    this.left = Math.max(0, this.left - dt);
    this.shower = sparks * (before - (this.left / time) ** 2);
    this.braking = brake >= 0.75 || (this.ready && this.braking && brake >= 0.5);
    this.compressed = compression >= 0.85 || (this.ready && this.compressed && compression >= 0.65);
    this.ready = true;
  }
}

// AI and LAN opponents only supply speed and pose. Measure deceleration over
// distinct samples so repeated snapshots do not exaggerate brake pressure.
export class RivalCues extends FormulaCues {
  private x = 0;
  private z = 0;
  private speed = 0;
  private grade = 0;
  private elapsed = 0;
  private brake = 0;
  private load = 0;

  observe(dt: number, x: number, z: number, speed: number, grade: number, paved: boolean) {
    this.elapsed += dt;
    const dist = Math.hypot(x - this.x, z - this.z);
    if ((dist > 0 || speed !== this.speed) && this.elapsed > 0) {
      const decel = (this.speed - speed) / this.elapsed;
      if (this.elapsed > 0.5 || dist > 106 * this.elapsed + 4 || Math.abs(decel) > 50) this.reset();
      this.brake = Math.max(0, decel / 16);
      // Vertical acceleration at the bottom of a dip, from change in grade.
      this.load = (grade - this.grade) * speed * speed / (Math.max(0.25, dist) * 10);
      this.x = x;
      this.z = z;
      this.grade = grade;
      this.speed = speed;
      this.elapsed = 0;
    }
    // Off the gas once it slows faster than its speed merely wavers.
    this.update(dt, speed, this.brake, this.brake < 0.2 ? 1 : 0, paved ? Math.max(0, this.load) : -1);
  }
}
