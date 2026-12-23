// A simple player at the wheel, for tests that drive real roads: along a route at the speed its
// bends allow, with room to spare.
import { expect } from 'vitest';
import { resample } from '../../src/gameplay/activity-map';
import { driveAs } from '../../src/gameplay/driving-model';
import type { CarSpec } from '../../src/gameplay/vehicles';
import type { MillValley, Point } from '../../src/world/map';
import { Car } from '../../src/physics/car';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** How hard it drives: m/s² sideways in the bends, and the most it goes, m/s. Careful unless told. */
export const careful = { lateral: 6, most: 45 };

export class RouteBot {
  readonly car: Car;
  private readonly p: Point[];
  private readonly speeds: number[];
  private i: number;

  /** Starts `from` meters along the route, on the Default driving model. */
  constructor(private readonly world: MillValley, route: Point[], spec: CarSpec, { lateral, most } = careful, from = 0) {
    const p = (this.p = resample(route, 5));
    this.i = Math.round(from / 5);
    this.car = new Car(spec);
    driveAs(this.car, 'default');
    this.car.driven = this.car.controls.player = true;
    const a = p[this.i], b = p[this.i + 2];
    this.car.place(world, a.x, a.z, Math.atan2(a.x - b.x, a.z - b.z));
    this.car.body.wake();
    this.speeds = p.map((q, i) => {
      const a = p[Math.max(0, i - 3)], c = p[Math.min(p.length - 1, i + 3)];
      const cross = Math.abs((q.x - a.x) * (c.z - a.z) - (q.z - a.z) * (c.x - a.x));
      return cross < 1e-6 ? most : Math.min(most, Math.sqrt((lateral * dist(a, q) * dist(q, c) * dist(c, a)) / (2 * cross)));
    });
    for (let i = p.length - 2; i >= 0; i--) this.speeds[i] = Math.min(this.speeds[i], Math.sqrt(this.speeds[i + 1] ** 2 + 50));
  }

  /** One physics step (1/120 s); true once it's at the route's end. */
  step() {
    const { car, p, speeds } = this;
    const { position: at, forward: f, right: r } = car.body;
    while (this.i < p.length - 2 && dist(p[this.i + 1], at) < dist(p[this.i], at)) this.i++;
    const i = this.i;
    if (i >= p.length - 2) return true;
    expect(dist(p[i], at)).toBeLessThan(8);
    const aim = p[Math.min(p.length - 1, i + 1 + Math.round(car.speed * 0.09))], dx = aim.x - at.x, dz = aim.z - at.z;
    const steer = Math.max(-1, Math.min(1, 3 * Math.atan2(dx * r.x + dz * r.z, dx * f.x + dz * f.z))), want = speeds[i + 1];
    car.controls = { ...car.controls, steer, throttle: car.speed < want ? 1 : 0, brake: car.speed > want + 1 ? 0.8 : 0, handbrake: false };
    car.step(1 / 120, this.world);
    return false;
  }
}

/** Seconds to drive `route`, or Infinity if it isn't done by `limit`. */
export function driveRoute(world: MillValley, route: Point[], spec: CarSpec, limit: number, how = careful) {
  const bot = new RouteBot(world, route, spec, how);
  for (let t = 0; t < limit; t += 1 / 120) if (bot.step()) return t;
  return Infinity;
}
