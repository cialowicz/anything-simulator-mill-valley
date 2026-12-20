import type { Car } from './car';
import { clamp } from './math';
import { gravity } from './rigid-body';

const degree = Math.PI / 180;

/** Recognize a deliberate low-speed handbrake turn. Only changes intervention
 * thresholds. Neither a steering angle nor a yaw moment is commanded here. */
export class SlideWindow {
  amount = 0;
  reason = 'idle';
  private held = 0;
  private eligible = false;
  private direction = 0;
  private elapsed = 0;
  private straight = 0;
  private confirmed = false;
  private recovering = false;

  cancel(reason: string) {
    this.reason = reason;
    this.eligible = false;
    this.amount = 0;
  }

  reset() {
    this.cancel('idle');
    this.held = 0;
  }

  update(car: Car, dt: number, grip: number, tip: number) {
    const { controls: input, speed, body, wheels, aids } = car;
    const profile = car.spec.physical?.rotation?.slide;
    if (!this.held && !input.handbrake && !this.amount) return;
    const yaw = -body.angular.dot(body.up);
    const validSpeed = speed >= 8 && speed <= 20;
    const safe = profile && input.player && (aids.stability || aids.traction) &&
      input.brake <= 0.1 && speed > 0 && speed < 22 && speed * Math.abs(car.pathRate) < tip * gravity &&
      wheels.some(w => w.front && w.load > 0) && wheels.some(w => !w.front && w.load > 0) &&
      wheels.every(w => !w.snow && w.surface !== 'ice' && w.surface !== 'water' &&
        (profile !== 'loose' || w.front || w.surface === 'dirt' || w.surface === 'grass'));
    if (input.handbrake) {
      if (!this.held) {
        this.direction = 0;
        this.eligible = validSpeed;
      }
      this.held += dt;
      this.amount = 0;
      if (!safe || this.held > 0.350001) this.eligible = false;
      if (!this.direction && Math.abs(input.steer) >= 0.4) this.direction = Math.sign(input.steer);
      this.reason = 'lock';
      return;
    }
    const turn = this.direction * yaw;
    if (this.held) {
      const valid = this.eligible && validSpeed && this.held >= 0.06 && turn > 5 * degree;
      this.held = 0;
      if (!valid) return this.cancel('ineligible');
      this.confirmed = this.recovering = false;
      this.amount = 1;
      this.elapsed = this.straight = 0;
    }
    const beta = Math.abs(Math.atan2(body.velocity.dot(body.right), Math.max(speed, 1))) / degree;
    if (!safe || turn < 0 || beta >= 22 || turn * speed >= 1.6 * grip * gravity) return this.cancel('safety');
    this.elapsed += dt;
    const correcting = this.direction * input.steer < 0;
    if (input.throttle >= 0.25 || correcting) this.confirmed = true;
    if (!this.confirmed && this.elapsed > 0.15) return this.cancel('unconfirmed');
    this.straight = beta < 3 ? this.straight + dt : 0;
    if (this.elapsed > 2 || this.straight >= 0.15 || speed < 8 || (this.confirmed && input.throttle <= 0 && !correcting))
      this.recovering = true;
    this.reason = this.recovering ? 'recover' : this.confirmed ? 'active' : 'pending';
    this.amount = clamp(Math.min(this.amount - (this.recovering ? 4 * dt : 0), (22 - speed) / 2, (22 - beta) / 4), 0, 1);
  }
}
