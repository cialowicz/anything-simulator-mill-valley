// Rain makes the ground slippery: see specs/04-driving-physics.md (Wet ground).
import { describe, expect, it } from 'vitest';
import { Car, ratingAt, type CarControls } from '../../src/physics/car';
import { lateralCurve } from '../../src/physics/vehicle';
import { flatWorld, grip, gripOn, rollingDrag, rollingDragOn, surfaceLabel, wetGrip, wetRollingDrag, type Ground, type PhysicsWorld } from '../../src/physics/world';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { gravity } from '../../src/physics/rigid-body';
import { V3 } from '../../src/physics/math';

const dt = 1 / 120;
const idle: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const surfaces: Ground[] = ['pavement', 'dirt', 'grass', 'sand', 'mud', 'water'];
// The snowmobile only runs on snow and ice (specs/48-seasons.md#snowmobiles).
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !s.bike && s.style !== 'snowmobile');

function launched(spec: CarSpec, speed: number, world: PhysicsWorld) {
  const car = new Car(spec);
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.body.velocity = new V3(0, 0, -speed);
  return car;
}

describe('wet surfaces', () => {
  it('blends grip and rolling drag from dry to wet by how wet it is', () => {
    expect(wetGrip).toEqual({ pavement: 0.7, dirt: 0.5, grass: 0.4, sand: 0.55, mud: 0.3, water: 0.3 });
    expect(wetRollingDrag).toEqual({ pavement: 0.012, dirt: 0.045, grass: 0.06, sand: 0.09, mud: 0.12, water: 0.25 });
    for (const s of surfaces) {
      expect(gripOn(s, 0)).toBe(grip[s]);
      expect(gripOn(s, 1)).toBeCloseTo(wetGrip[s]);
      expect(gripOn(s, 0.5)).toBeCloseTo((grip[s] + wetGrip[s]) / 2);
      expect(rollingDragOn(s, 0)).toBe(rollingDrag[s]);
      expect(rollingDragOn(s, 1)).toBeCloseTo(wetRollingDrag[s]);
      // Out-of-range wetness is clamped.
      expect(gripOn(s, 2)).toBeCloseTo(wetGrip[s]);
      expect(gripOn(s, -1)).toBe(grip[s]);
    }
    // Wet sand packs firmer; everything else gets slipperier or stays.
    expect(gripOn('sand', 1)).toBeGreaterThan(gripOn('sand', 0));
    for (const s of surfaces.filter((s) => s !== 'sand')) expect(gripOn(s, 1)).toBeLessThanOrEqual(gripOn(s, 0));
  });

  it('lets tires on wet pavement go more suddenly past their peak', () => {
    const peak = 8 * (Math.PI / 180);
    expect(lateralCurve(4 * peak, peak)).toBeCloseTo(0.7);
    expect(lateralCurve(4 * peak, peak, 1)).toBeCloseTo(0.55);
    expect(lateralCurve(4 * peak, peak, 0.5)).toBeCloseTo(0.625);
    // Up to the peak nothing changes.
    expect(lateralCurve(peak / 2, peak, 1)).toBeCloseTo(0.5);
    expect(lateralCurve(-4 * peak, peak, 1)).toBeCloseTo(-0.55);
  });

  it('names wet ground for the driving details once it is over a third wet', () => {
    expect(surfaceLabel('pavement', 0)).toBe('Pavement');
    expect(surfaceLabel('pavement', 0.3)).toBe('Pavement');
    expect(surfaceLabel('pavement', 0.4)).toBe('Wet pavement');
    expect(surfaceLabel('grass', 1)).toBe('Wet grass');
    expect(surfaceLabel('water', 1)).toBe('Water');
  });

  it('passes the wetness through the test world', () => {
    expect(flatWorld().wetness ?? 0).toBe(0);
    expect(flatWorld({ wetness: 0.7 }).wetness).toBe(0.7);
  });
});

describe('driving in the wet', () => {
  it('changes nothing at wetness 0', () => {
    const run = (world: PhysicsWorld) => {
      const car = launched(specs.sedan, 20, world);
      car.controls = { ...idle, steer: 1, brake: 0.5 };
      for (let t = 0; t < 2; t += dt) car.step(dt, world);
      return car.body.position;
    };
    const a = run(flatWorld()),
      b = run(flatWorld({ wetness: 0 }));
    expect(b.x).toBe(a.x);
    expect(b.z).toBe(a.z);
  });

  it('takes the sedan at least 20% further to stop from 20 m/s on wet pavement', () => {
    const stop = (wetness: number) => {
      const world = flatWorld({ wetness });
      const car = launched(specs.sedan, 20, world);
      for (let t = 0; t < 0.05; t += dt) car.step(dt, world);
      const start = car.body.position.z;
      car.controls = { ...idle, brake: 1 };
      for (let i = 0; i < 1200 && car.speed > 0.05; i++) car.step(dt, world);
      return start - car.body.position.z;
    };
    expect(stop(1)).toBeGreaterThanOrEqual(1.2 * stop(0));
  });

  it('slides the sedan further turning in hard on wet pavement, and it straightens out', () => {
    const turnIn = (wetness: number) => {
      const world = flatWorld({ wetness });
      const car = launched(specs.sedan, 20, world);
      let slip = 0;
      for (let t = 0; t < 2; t += dt) {
        const e = 20 - car.speed;
        car.controls = { ...idle, steer: 1, throttle: e > 0 ? Math.min(1, e * 0.5) : 0 };
        car.step(dt, world);
        const v = car.body.velocity;
        slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), v.dot(car.body.forward))));
      }
      car.controls = { ...idle };
      let straight = Infinity;
      for (let t = 0; t < 3; t += dt) {
        car.step(dt, world);
        if (Math.abs(car.body.angular.y) < 2 * (Math.PI / 180)) straight = Math.min(straight, t);
        else straight = Infinity;
      }
      return { slip, straight };
    };
    const dry = turnIn(0),
      wet = turnIn(1);
    // 1.5° before the wheel turned in quicker at speed (2026-12-05) and the dry turn-in slid a little further.
    expect(wet.slip).toBeGreaterThan(dry.slip + 1.25 * (Math.PI / 180));
    expect(wet.straight).toBeLessThan(2);
  });

  it('corners the sedan at full lock on wet grass under 0.75 times as hard as on dry grass', () => {
    const turning = (wetness: number) => {
      const world = flatWorld({ surface: 'grass', wetness });
      const car = launched(specs.sedan, 12, world);
      let g = 0,
        n = 0;
      for (let t = 0; t < 2; t += dt) {
        car.controls = { ...idle, steer: 1, throttle: 1 };
        car.step(dt, world);
        if (t > 1) {
          g += (Math.abs(car.body.angular.y) * car.body.velocity.length()) / gravity;
          n++;
        }
      }
      return g / n;
    };
    expect(turning(1)).toBeLessThan(0.75 * turning(0));
  });

  it('keeps the sedan composed at full steering and full throttle on wet pavement', () => {
    const world = flatWorld({ wetness: 1 });
    const car = launched(specs.sedan, 18, world);
    let rear = 0,
      slip = 0,
      g = 0;
    car.controls = { ...idle, steer: 1, throttle: 1 };
    for (let t = 0; t < 1.5; t += dt) {
      car.step(dt, world);
      rear += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
      const v = car.body.velocity;
      slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), Math.max(1, v.dot(car.body.forward)))));
      g = (Math.abs(car.body.angular.y) * v.length()) / gravity;
    }
    expect(rear).toBe(0);
    expect(slip).toBeLessThan(12 * (Math.PI / 180));
    expect(g).toBeGreaterThan(0.6 * specs.sedan.cornering);
  });

  // A tracked tank steers its tracks, not its wheels (tests/unit/military-vehicles.test.ts).
  it.each(cars.filter((s) => !s.tracks).map((s) => [s.name, s] as const))('%s holds a steady turn on wet pavement, no tighter than its rating', (_, spec) => {
    const world = flatWorld({ wetness: 1 });
    const car = launched(spec, 18, world);
    let g = 0,
      n = 0,
      skid = 0;
    for (let t = 0; t < 5; t += dt) {
      const e = 18 - car.speed;
      car.controls = { ...idle, steer: 1, throttle: e > 0 ? Math.min(1, e * 0.5) : 0, brake: e < 0 ? Math.min(1, -e * 0.5) : 0 };
      car.step(dt, world);
      if (t > 2) skid += car.wheels.filter((w) => w.skidding).length * dt;
      if (t > 4) {
        g += (Math.abs(car.body.angular.y) * car.body.velocity.length()) / gravity;
        n++;
      }
    }
    // The wet ground, not the grip at speed, sets the limit: at least 75% of the plain rating.
    expect(g / n).toBeGreaterThan(0.75 * spec.cornering);
    expect(g / n).toBeLessThan(ratingAt(spec, 18) + 0.03);
    expect(skid).toBeLessThan(0.1);
  });

  it.each(['grass', 'mud'] as const)('slides cars at full lock on wet %s, and they steer out of it when straightened', (surface) => {
    for (const spec of [specs.sedan, specs.suv, specs.maluch, specs.sport]) {
      const world = flatWorld({ surface, wetness: 1 });
      const car = launched(spec, 15, world);
      car.controls = { ...idle, steer: 1, throttle: 1 };
      for (let t = 0; t < 2; t += dt) car.step(dt, world);
      car.controls = { ...idle, throttle: 0.3 };
      for (let t = 0; t < 2; t += dt) car.step(dt, world);
      const v = car.body.velocity;
      expect(Math.abs(Math.atan2(v.dot(car.body.right), v.dot(car.body.forward))), `${spec.name}: recovered`).toBeLessThan(5 * (Math.PI / 180));
      expect(Math.abs(car.body.angular.y), `${spec.name}: recovered`).toBeLessThan(10 * (Math.PI / 180));
    }
  });

  it('climbs the pickup less far up a wet dirt grade', () => {
    const climbed = (wetness: number) => {
      const world = flatWorld({ slope: 0.2, surface: 'dirt', wetness });
      const car = new Car(specs.pickup);
      car.place(world, 0, 0, 0);
      car.body.wake();
      car.controls = { ...idle, throttle: 1 };
      for (let t = 0; t < 6; t += dt) car.step(dt, world);
      return -car.body.position.z;
    };
    expect(climbed(1)).toBeLessThan(climbed(0));
  });
});
