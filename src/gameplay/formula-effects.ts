import { engineOf, Gearbox } from '../audio/mix';
import { specs } from './vehicles';

// Use the shared simulation clock so all drivers see the same two flashes per second.
export function formulaRainLight(time: number, night: boolean, rain: number, wetness: number) {
  return (night || rain > 0 || wetness > 0) && time % 0.5 < 0.25;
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
  sparks = false;

  get flame() {
    return this.remaining * (this.upshift ? 0.55 / 0.12 : 0.3 / 0.08);
  }

  reset() {
    this.ready = this.sparks = false;
    this.remaining = this.cooldown = 0;
    this.box.gear = 1;
  }

  /** Compression is a fraction of suspension travel, or -1 without pavement contact. */
  update(dt: number, speed: number, brake: number, throttle: number, compression: number) {
    this.sparks = false;
    if (dt <= 0) return;
    if (dt > 0.5) this.reset();
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.remaining = Math.max(0, this.remaining - dt);
    const gear = this.box.gear;
    this.box.update(speed, throttle, dt);
    if (this.ready) {
      if (speed > 0 && gear < this.box.gear && throttle >= 0.5) {
        this.upshift = true;
        this.remaining = 0.12;
      } else if (gear > this.box.gear && brake > 0.1 && speed > 20) {
        this.upshift = false;
        this.remaining = 0.08;
      }
      const dive = !this.braking && brake >= 0.75 && speed >= 30;
      const bump = !this.compressed && compression >= 0.85 && speed >= 20;
      this.sparks = compression >= 0 && this.cooldown < 1e-6 && (dive || bump);
      if (this.sparks) this.cooldown = 0.3;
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
