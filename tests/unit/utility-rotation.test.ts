// Spec 81 wave 4. A wheel can spin free on a cross-axle obstacle. Each
// differential must leave the other wheel capable of pulling the vehicle.
import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { rig, step } from '../../src/lab/maneuvers';
import { defaultAids, minimumBrake } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';

const dt = 1 / 120;
const full = { throttle: 1, steer: 0, brake: minimumBrake, handbrake: false };

it.each([
  ['offroad', 'trail'], ['pickup', 'trail'], ['humvee', 'trail'], ['wildland', 'trail'], ['tractor', 'trail'],
  ['fireEngine', 'mild'], ['plow', 'mild'], ['bus', 'open'], ['schoolBus', 'open'], ['transporter', 'open'],
] as const)('%s drives the loaded side of each axle after lifting the icy wheel', (model, rearDiff) => {
  const spec = specs[model];
  const awd = rearDiff === 'trail';
  expect(spec.drive).toBe(awd ? 'all' : 'rear');
  expect(spec.physical?.rotation?.rearDiff).toBe(rearDiff);
  expect(spec.physical?.rotation?.frontDiff).toBe(awd ? 'mild' : undefined);
  for (const front of awd ? [true, false] : [false]) {
    for (const side of [-1, 1]) {
      const world = flatWorld({ surface: x => x * side > 0 ? 'ice' : 'pavement' });
      const r = rig(spec, defaultAids(false), world, 0, 0, 0, 4, dt);
      const { car } = r;
      car.controls = full;
      const low = car.wheels.find(w => w.front === front && w.side === side)!;
      const high = car.wheels.find(w => w.front === front && w.side !== side)!;
      for (let i = 0; i < 12; i++) step(r);
      expect(low.rotation?.inertia).toBeGreaterThan(0);
      expect(low.rotation?.ratio).toBeTypeOf('number');
      low.stowed = true;
      let impulse = 0, transfer = 0, imbalance = 0, freeForce = 0;
      for (let i = 0; i < 24; i++) {
        step(r);
        const a = low.rotation!, b = high.rotation!;
        impulse += b.fx * dt;
        transfer += b.transfer * dt;
        imbalance = Math.max(imbalance, Math.abs(a.transfer + b.transfer));
        freeForce += Math.hypot(a.fx, a.fy);
      }
      expect(low.rotation?.ratio).toBeNull();
      expect(freeForce).toBe(0);
      expect(low.rate).toBeGreaterThan(high.rate);
      expect(impulse).toBeGreaterThan(0);
      expect(imbalance).toBe(0);
      if (rearDiff === 'open') expect(transfer).toBe(0);
      else expect(transfer).toBeGreaterThan(0);
    }
  }
});

it.each([true, false])('pulls the transporter away, stops and backs the trailer through a bend, aids %s', enabled => {
  const r = rig(specs.transporter, defaultAids(enabled), flatWorld(), 0, 0, 0, 0, dt);
  const { car } = r;
  const trailer = car.trailer!;
  const start = trailer.axle.z;
  car.controls = { ...full, player: true, playerKeys: true };
  for (let i = 0; i < 600; i++) step(r);
  expect(car.speed).toBeGreaterThan(8);
  expect(start - trailer.axle.z).toBeGreaterThan(15);
  expect(car.wheels.filter(w => !w.front).every(w => (w.rotation?.drive ?? 0) > 0)).toBe(true);
  car.controls = { ...full, brake: 1, throttle: 0, directBrake: true };
  for (let i = 0; i < 420; i++) step(r);
  expect(car.body.velocity.length()).toBeLessThan(0.1);
  for (const w of car.wheels) expect(Math.abs(w.rate * car.spec.wheelRadius)).toBeLessThan(0.1);
  const stop = trailer.axle.z;
  car.controls = { ...full, throttle: -1, player: true, playerKeys: true };
  let maxAngle = 0;
  for (let i = 0; i < 960; i++) {
    if (i === 360) car.controls.steer = 1;
    step(r);
    maxAngle = Math.max(maxAngle, Math.abs(trailer.angle));
  }
  expect(trailer.axle.z - stop).toBeGreaterThan(8);
  expect(car.speed).toBeLessThan(-1);
  expect(car.speed).toBeGreaterThan(-4.6);
  expect(car.wheels.filter(w => !w.front).every(w => w.rate < 0)).toBe(true);
  expect(maxAngle).toBeGreaterThan(0.12);
  expect(maxAngle).toBeLessThanOrEqual(1.28);
});

// The RS Tron comparison asks that the off-roader spend more time in the
// air. A truck on its roof can pass that test. Check both trail trucks stay
// upright over those same whoops, using the same horizontal entry velocity.
it.each(['offroad', 'pickup'] as const)('%s lands upright after the 22 m/s dirt whoops', model => {
  const height = (x: number, z: number) => 0.22 * Math.sin(z * 0.8) + 0.06 * Math.sin(z * 2.3 + x * 0.9);
  const world = flatWorld({ height, surface: 'dirt' });
  const { car } = rig(specs[model], defaultAids(true), world, 0, 0, 0, 0, dt);
  car.body.velocity = new V3(0, 0, -22);
  let leastUp = 1, wheelsDown = 0;
  for (let i = 0; i < 720; i++) {
    const v = car.speed;
    car.controls = { steer: 0, throttle: Math.max(0, Math.min(1, (22 - v) * 0.5)), brake: v > 23 ? 0.3 : 0, handbrake: false };
    car.step(dt, world);
    leastUp = Math.min(leastUp, car.body.up.y);
    wheelsDown += car.wheels.filter(w => w.contact).length;
  }
  expect(leastUp).toBeGreaterThan(0.5);
  expect(wheelsDown / (720 * 4)).toBeGreaterThan(0.6);
});

// Original Physical trucks at 68004b21, before changing brake balance,
// gearing or damping. Each row gives surface, entry mph, degrees of path
// turn and exit mph after 1.5 s of W+D. Axle reaction that unloads the
// front too far opens the line and carries excess speed out of the turn.
const original = {
  offroad: [
    ['pavement', 30, 47.6691, 36.1560], ['pavement', 50, 30.5379, 51.0563],
    ['dirt', 30, 42.7980, 37.8174], ['dirt', 50, 28.0213, 52.7764],
  ],
  pickup: [
    ['pavement', 30, 47.1493, 37.7111], ['pavement', 50, 29.4850, 54.5781],
    ['dirt', 30, 43.1828, 38.5206], ['dirt', 50, 27.1223, 56.2796],
  ],
} as const;

it.each(['offroad', 'pickup'] as const)('%s keeps its assisted W+D turn on pavement and dirt', model => {
  const mph = 0.44704;
  for (const [surface, entry, angle, exit] of original[model]) {
    const r = rig(specs[model], defaultAids(true), flatWorld({ surface }), 0, 0, 0, entry * mph, dt);
    r.car.controls = { ...full, steer: 1, player: true, playerKeys: true };
    let turn = 0;
    for (let i = 0; i < 180; i++) {
      step(r);
      turn -= r.car.pathRate * dt;
    }
    const run = `${surface} at ${entry} mph`;
    expect(Math.abs(turn * 180 / Math.PI / angle - 1), run).toBeLessThan(0.05);
    expect(Math.abs(r.car.speed / mph / exit - 1), run).toBeLessThan(0.05);
  }
});
