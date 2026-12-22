import { engineOf, Gearbox } from '../audio/mix';
import { specs } from './vehicles';

// Use the shared simulation clock so all drivers see the same two flashes per second.
export function formulaRainLight(time: number, night: boolean, rain: number, wetness: number) {
  return (night || rain > 0 || wetness > 0) && time % 0.5 < 0.25;
}

/** How long a flash reaches behind the tailpipes, m, and lasts, s; and how the floor scrapes at speed. */
export const cueRules = { upshift: [0.8, 0.2], downshift: [0.45, 0.13], scrape: { speed: 60, every: 35 } } as const;

/**
 * How hard the car is down on the road: the most any wheel on pavement has used of its travel, 0-1,
 * or -1 with none on it. Fold in the last value (`before`): a sharp bump can load and unload a
 * wheel between two rendered frames.
 */
export function floorLoad(wheels: readonly { contact: boolean; surface: string; compression: number; travel: number }[], before: number) {
  for (const w of wheels) if (w.contact && w.surface === 'pavement') before = Math.max(before, 0, w.compression / w.travel);
  return before;
}

// Use the sound model's shift points even when audio is disabled.
export class FormulaCues {
  private box = new Gearbox(specs.formula.topSpeed, engineOf(specs.formula));
  private ready = false;
  private braking = false;
  private compressed = false;
  private cooldown = 0;
  private remaining = 0;
  private upshift = false;
  /** Meters run with the floor on the road since it last threw sparks. */
  private run = 0;
  sparks = false;
  /** A small burst off the floor, held down on the road by the downforce. */
  scrape = false;

  get flame() {
    const [length, time] = this.upshift ? cueRules.upshift : cueRules.downshift;
    return (this.remaining * length) / time;
  }

  reset() {
    this.ready = this.sparks = this.scrape = false;
    this.remaining = this.cooldown = this.run = 0;
    this.box.gear = 1;
  }

  /** Compression is a fraction of suspension travel, or -1 without pavement contact. */
  update(dt: number, speed: number, brake: number, throttle: number, compression: number) {
    this.sparks = this.scrape = false;
    if (dt <= 0) return;
    if (dt > 0.5) this.reset();
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.remaining = Math.max(0, this.remaining - dt);
    const gear = this.box.gear;
    this.box.update(speed, throttle, dt);
    if (this.ready) {
      if (speed > 0 && gear < this.box.gear && throttle >= 0.5) {
        this.upshift = true;
        this.remaining = cueRules.upshift[1];
      } else if (gear > this.box.gear && brake > 0.1 && speed > 20) {
        this.upshift = false;
        this.remaining = cueRules.downshift[1];
      }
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
    this.update(dt, speed, this.brake, this.brake === 0 ? 1 : 0, paved ? Math.max(0, this.load) : -1);
  }
}
