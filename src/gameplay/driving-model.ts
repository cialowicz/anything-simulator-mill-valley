// Settings → Driving Model on a car, and the view that shows it off (specs/82-driving-model.md).
import { defaultAids, type Aids, type Car } from '../physics/car';
import { clamp } from '../physics/math';
import { gravity } from '../physics/rigid-body';
import type { DrivingModel } from '../settings';

export const drivingModelNames: Record<DrivingModel, string> = { default: 'Default', realistic: 'Realistic', unassisted: 'Realistic (No Aids)' };

/** Puts a car on a model; true if that changed anything. Tracked vehicles keep their own controls. */
export function driveAs(car: Car, model: DrivingModel) {
  if (car.spec.tracks) return false;
  const aids = defaultAids(model !== 'unassisted');
  const handling = model === 'default' ? 'arcade' : 'realistic';
  if (car.handling === handling && (Object.keys(aids) as (keyof Aids)[]).every((k) => car.aids[k] === aids[k])) return false;
  car.aids = aids;
  car.handling = handling;
  return true;
}

export const flickViewRules = {
  /** How far the view opens by `fast` m/s, degrees; how much closer (m) and lower (rad) it sits by then. */
  fov: 15,
  fast: 50,
  closer: 0.9,
  lower: 0.05,
  /** How far the car pulls away from the view under 1 g of throttle, and comes back under braking, m. */
  surge: 1.1,
  /** The most it looks into a bend, rad. */
  into: 0.17,
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The chase view of a car on flick handling (specs/82-driving-model.md#seeing-and-hearing-it). All zero on any other. */
export class FlickView {
  /** How fast it feels, 0–1; how hard it pulls away or brakes, g; how far the view looks into the bend, rad, left positive. */
  private pace = 0;
  private surge = 0;
  into = 0;
  private last: number | null = null;

  /** The yaw to swing in behind: the way the car is going once it's moving forward, not the way it points. */
  behind(nose: number, velocity: { x: number; z: number }) {
    const flat = Math.hypot(velocity.x, velocity.z);
    const travel = Math.atan2(-velocity.x, -velocity.z);
    if (flat <= 3 || Math.cos(travel - nose) <= 0) return nose;
    return nose + wrap(travel - nose) * Math.min(1, (flat - 3) / 5);
  }

  /** `turn`: how far the view still has to swing to be behind the car, rad. */
  step(dt: number, on: boolean, speed: number, turn: number) {
    if (dt <= 0) return;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    const pull = on && this.last !== null ? clamp((speed - this.last) / dt / gravity, -1.2, 1.2) : 0;
    this.last = on ? speed : null;
    this.pace += ((on ? Math.min(1, speed / flickViewRules.fast) ** 1.2 : 0) - this.pace) * ease(2.5);
    this.surge += (pull - this.surge) * ease(3);
    this.into += ((on ? clamp(1.1 * wrap(turn), -flickViewRules.into, flickViewRules.into) : 0) - this.into) * ease(4);
  }
  /** Changes to the view's distance (m), its height (rad) and its angle of view (degrees). */
  get range() {
    return flickViewRules.surge * this.surge - flickViewRules.closer * this.pace;
  }
  get rise() {
    return -flickViewRules.lower * this.pace;
  }
  get fov() {
    return flickViewRules.fov * this.pace;
  }
}
