// One physical rotor under two virtual contact samples (spec 81).
import { expect, it } from 'vitest';
import { bikeStyles, specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { laneChangeRun } from '../../src/lab/maneuvers';
import { Car, defaultAids } from '../../src/physics/car';
import { solveBikeWheel, slipTune, type RotationInput } from '../../src/physics/wheel-rotation';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

const dt = 1 / 120, inertia = 0.45;
const point = (over: Partial<RotationInput> = {}): RotationInput => ({
  dt, radius: 0.3, rate: 38, u: 10, v: 0.5, inertia: inertia / 2, drive: 0, brake: 0, rolling: 0,
  braking: false, limit: 600, dig: 0, peakSlip: 0.08, wetness: 0, tune: slipTune('pavement', 0), ...over,
});

it.each(bikeStyles)('%s uses one rate and one load-proportional brake request per tire', key => {
  const bike = new Car(specs[key]), world = flatWorld({ surface: 'dirt' });
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  bike.driven = true;
  const profile = bike.spec.physical!.rotation!;
  expect(profile.inertia).toBeGreaterThan(0);
  expect(profile.frontDiff).toBeUndefined();
  expect(profile.rearDiff).toBeUndefined();
  bike.body.velocity = bike.body.forward.scale(10);
  bike.controls.brake = 0.7;
  for (let i = 0; i < 4; i++) bike.step(dt, world);
  for (const front of [true, false]) {
    const [a, b] = bike.wheels.filter(w => w.front === front);
    const x = a.rotation!, y = b.rotation!;
    expect(a.rate).toBe(b.rate);
    expect(x.abs).toBe(y.abs);
    expect(x.inertia + y.inertia).toBeCloseTo(profile.inertia, 10);
    expect(x.requestedBrake + y.requestedBrake).toBeCloseTo(0.7 * (a.load + b.load) * a.physical!.linkedBrake! * a.radius, 7);
    expect(x.transfer).toBe(0);
    expect(y.transfer).toBe(0);
  }
  const [a, b] = bike.wheels.filter(w => !w.front);
  const start = a.rate;
  bike.controls.handbrake = true;
  bike.step(dt, world);
  const x = a.rotation!, y = b.rotation!;
  expect(a.rate).toBe(0);
  expect(b.rate).toBe(0);
  expect(x.brake + y.brake + (x.fx + y.fx) * a.radius).toBeCloseTo(profile.inertia * start / dt, 8);
});

it('sums both contact reactions even when the two sides have different grip', () => {
  const a = point({ drive: 50 }), b = point({ drive: 50, limit: 180, tune: slipTune('dirt', 0) });
  const [x, y] = solveBikeWheel(a, b), [z, t] = solveBikeWheel(b, a);
  expect(x.rate).toBe(y.rate);
  expect(x.rate).toBeCloseTo(z.rate, 10);
  expect(x.fx + y.fx).toBeCloseTo(z.fx + t.fx, 8);
  expect(x.fy + y.fy).toBeCloseTo(z.fy + t.fy, 8);
  expect(inertia * (x.rate - a.rate) / dt).toBeCloseTo(100 - a.radius * (x.fx + y.fx), 8);
});

it('applies one brake to a free wheel and lets one contact reattach', () => {
  const a = point({ limit: 0, brake: 5 }), b = point({ limit: 0, brake: 5 });
  const [x, y] = solveBikeWheel(a, b);
  expect(x.rate).toBeCloseTo(a.rate - 10 * dt / inertia, 10);
  expect(y.rate).toBe(x.rate);
  expect(x.fx + y.fx).toBe(0);
  const [p, q] = solveBikeWheel({ ...a, rate: x.rate, brake: 0 }, { ...b, rate: x.rate, brake: 0, limit: 700 });
  expect(p.fx).toBe(0);
  expect(q.fx).toBeGreaterThan(0);
  expect(p.rate).toBe(q.rate);
  expect(inertia * (q.rate - x.rate) / dt).toBeCloseTo(-a.radius * q.fx, 8);
});

it.each([-1, 1])('clears stale slip and lands on one rear contact, side %i', side => {
  const bike = new Car(specs.dirtBike), world = flatWorld();
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  bike.driven = true;
  bike.aids = defaultAids(false);
  bike.body.velocity = bike.body.forward.scale(8);
  bike.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
  for (let i = 0; i < 5; i++) bike.step(dt, world);
  const [a, b] = bike.wheels.filter(w => !w.front).sort((a, b) => side * (a.side - b.side));
  const before = a.rate;
  expect(before * a.radius).toBeGreaterThan(bike.speed);
  bike.controls.throttle = 0;
  a.stowed = b.stowed = true;
  bike.step(dt, world);
  expect(a.rate).toBeCloseTo(before, 10);
  for (const w of [a, b]) {
    expect(w.rotation?.ratio).toBeNull();
    expect(w.rotation?.fx).toBe(0);
    expect(w.rotation?.fy).toBe(0);
    expect(w.slide).toBe(0);
    expect(w.skidding).toBe(false);
  }
  // Land faster than the tread. Only the loaded sample should spin up the shaft.
  bike.body.velocity = bike.body.forward.scale(14);
  b.stowed = false;
  bike.step(dt, world);
  const x = a.rotation!, y = b.rotation!;
  expect(y.fx).toBeLessThan(0);
  expect(x.fx).toBe(0);
  expect(a.rate).toBe(b.rate);
  expect(b.rate).toBeGreaterThan(before);
  expect((x.inertia + y.inertia) * (b.rate - before) / dt).toBeCloseTo(-b.radius * y.fx - y.rolling, 8);
  bike.controls.throttle = 1;
  for (let i = 0; i < 10; i++) {
    bike.step(dt, world);
    expect(x.fx).toBe(0);
    expect(a.rate).toBe(b.rate);
    expect(a.spin).toBe(b.spin);
  }
  expect(y.fx).toBeGreaterThan(0);
});

// 74 km/h passed by 2 mm until the scooter was given a higher top speed (specs/17-bikes.md). With less
// drag it coasts through a little faster, and misses there by 4.
it('preserves the scooter lane change at 72 km/h with the same rider input', () => {
  for (const mode of [physicalAids(), physicalRaw()]) {
    expect(laneChangeRun(specs.scooter, mode, 72, 1, 0.45).pass).toBe(true);
  }
});

it.each([-0.15, 0.15])('holds a stopped bike on a %s grade with only one rear contact', slope => {
  const bike = new Car(specs.dirtBike), world = flatWorld({ slope });
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  bike.driven = true;
  bike.controls.brake = 1;
  const [air, ground] = bike.wheels.filter(w => !w.front);
  air.stowed = true;
  bike.step(dt, world);
  expect(ground.load).toBeGreaterThan(0);
  const a = air.rotation!, b = ground.rotation!;
  expect(a.ratio).toBeNull();
  expect(a.fx).toBe(0);
  expect(b.fx / ground.load).toBeCloseTo(slope, 5);
  expect(ground.rate).toBe(0);
  expect(air.rate).toBe(ground.rate);
  expect(a.brake).toBe(0);
  expect(b.brake).toBeCloseTo(-ground.radius * b.fx, 8);
  expect(Math.abs(b.brake)).toBeLessThanOrEqual(b.requestedBrake);
});

it('keeps the direct bike brake key in a dirt bend', () => {
  const game = testGame({ surface: 'dirt' }, [{ id: 'dirt', model: 'dirtBike', x: 0, z: 0, yaw: 0 }]);
  game.resume();
  game.enterVehicle('dirt');
  const bike = game.car!;
  bike.body.velocity = bike.body.forward.scale(8);
  game.step(dt, new Set(['KeyD']));
  expect(bike.controls.brake).toBeLessThan(0.1);
  bike.pathRate = -0.5;
  game.step(dt, new Set(['KeyS', 'KeyD']));
  expect(bike.controls.brake).toBe(1);
});

it('balances road reactions and one brake when only one side saturates', () => {
  for (const direction of [-1, 1]) {
    const a = point({ u: 10 * direction, rate: 33 * direction, limit: 160, brake: 40, braking: true });
    const b = point({ u: 8 * direction, rate: a.rate, limit: 500, brake: 40, braking: true });
    const [x, y] = solveBikeWheel(a, b);
    const resistance = x.brake + y.brake + x.rolling + y.rolling;
    expect(x.rate).toBe(y.rate);
    expect(inertia * (x.rate - a.rate) / dt).toBeCloseTo(-resistance - a.radius * (x.fx + y.fx), 8);
    for (const [patch, result] of [[a, x], [b, y]] as const) {
      expect(Math.hypot(result.fx / result.dx, result.fy / result.dy)).toBeLessThanOrEqual(1 + 1e-9);
      expect(result.fx * (patch.u - patch.radius * result.rate) + result.fy * patch.v).toBeLessThanOrEqual(1e-8);
    }
  }
});
