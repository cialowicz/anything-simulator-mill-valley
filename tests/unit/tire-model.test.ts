// Sports car pilot (specs/81-tire-model.md). These runs use the same Car.step
// as normal driving. Brake commands are direct to avoid S selecting reverse.
import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { brakingEntry, mph } from '../../src/lab/calibration';
import { onCircle, rig, step } from '../../src/lab/maneuvers';
import type { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

const dt = 1 / 120;
const coast = { steer: 0, brake: 0.02, throttle: 0, handbrake: false };
const full = { ...coast, throttle: 1 };
const brake = { ...coast, brake: 1, directBrake: true };

it('opts in the sports car without implicitly choosing Formula 88 by style', () => {
  const { car } = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, 0, dt);
  expect(car.spec.physical?.rotation?.rearDiff).toBe('sport');
  for (const w of car.wheels) expect(w.rotation?.inertia).toBeGreaterThan(0);
  // A clone without the catalog entry can still be compared against the previous model.
  const legacy = { ...specs.sport, physical: { ...specs.sport.physical!, rotation: undefined } };
  for (const spec of [legacy, specs.formula]) {
    const { car } = rig(spec, physicalAids(), flatWorld(), 0, 0, 0, 0, dt);
    expect(car.wheels.some(w => !!w.rotation)).toBe(false);
  }
});

it('seeds each moving contact once from its final velocity, including yaw and later handoffs', () => {
  const straight = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 50 * 0.44704, dt);
  const circle = onCircle(specs.sport, physicalRaw(), 10, dt, 45.72).r;
  for (const r of [straight, circle]) {
    const { car } = r;
    const verify = () => {
      step(r);
      for (const w of car.wheels) {
        expect(w.rotation!.entryRatio).not.toBeNull();
        expect(Math.abs(w.rotation!.entryRatio!)).toBeLessThan(1e-5);
      }
    };
    verify();
    if (r === circle) {
      const [left, right] = car.wheels.filter(w => !w.front);
      expect(Math.abs(left.rotation!.u - right.rotation!.u)).toBeCloseTo(10 * car.spec.track / 45.72, 5);
    }
    car.resetState();
    car.body.velocity = car.body.forward.scale(17);
    verify();
    car.body.velocity = car.body.forward.scale(-4);
    car.seedWheelRates();
    verify();
    expect(car.wheels.every(w => w.rate < 0)).toBe(true);
  }
});

it('seeds a rolling corner from the individual steered hub velocities on the first contact', () => {
  const { r } = onCircle(specs.sport, physicalRaw(), 14, dt, 30);
  const { car } = r;
  const { body, spec } = car;
  const turn = Math.tan(car.steerAngle);
  const expected = car.wheels.map(w => {
    const angle = w.front ? Math.atan(spec.wheelbase * turn / (spec.wheelbase - w.rest.x * turn)) : 0;
    const velocity = body.pointVelocity(w.center);
    return velocity.dot(body.forward) * Math.cos(angle) + velocity.dot(body.right) * Math.sin(angle);
  });
  step(r);
  car.wheels.forEach((w, i) => {
    expect(w.rotation!.u).toBeCloseTo(expected[i], 7);
    expect(w.rotation!.entryRatio).toBeCloseTo(0, 7);
  });
});

it('starts straight after resetting from a hard turn without a stale steering or damper impulse', () => {
  const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, 14, dt);
  const { car } = r;
  car.controls = { ...coast, steer: 1, player: true, playerKeys: true };
  for (let i = 0; i < 60; i++) step(r);
  car.controls.handbrake = true;
  for (let i = 0; i < 18; i++) step(r);
  expect(car.steerAngle).toBeGreaterThan(0.3);

  car.place(r.world, 0, 0, 0);
  car.resetState();
  car.body.velocity = car.body.forward.scale(14);
  car.body.wake();
  car.controls = coast;
  step(r);
  for (const w of car.wheels) {
    expect(w.load).toBeCloseTo(w.preload * w.stiffness, 6);
    expect(w.rotation!.u).toBeCloseTo(14, 7);
    expect(w.rotation!.fy).toBeCloseTo(0, 7);
  }
  expect(car.body.angular.y).toBeCloseTo(0, 7);
});

it('clears forward traction feedback on a reverse request before road speed changes sign', () => {
  const reverse = (clear: boolean) => {
    const r = rig(specs.sport, physicalAids(), flatWorld({ surface: 'dirt' }), 0, 0, 0, 0, dt);
    const { car } = r;
    car.controls = full;
    for (let i = 0; i < 60 && car.speed < 0.72; i++) step(r);
    expect(car.speed).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(0.8);
    const rear = car.wheels[2].rotation!;
    expect(rear.tc).toBeGreaterThan(0.2);
    // Clearing history preserves the same load, road and spinning wheels.
    if (clear) car.clearDriverAids();
    car.controls = { ...coast, throttle: -1 };
    step(r);
    expect(rear.drive).toBeLessThan(0);
    return { tc: rear.tc, drive: rear.drive };
  };
  expect(reverse(false)).toEqual(reverse(true));
});

it('takes a moving sports car from traffic with rolling contact on all four tires', () => {
  const game = testGame({}, []);
  game.npcs = {
    step() {},
    obstacles: () => [],
    carAt: () => ({ id: 7, name: 'Sam', distance: 1 }),
    takeCar: () => ({ style: 'sport', paint: 0x2266aa, x: 0, z: -30, yaw: 0, speed: 6 }),
  };
  game.resume();
  game.placeWalker({ x: 1, z: -30, yaw: 0 });
  game.interact();
  expect(game.car!.speed).toBeCloseTo(6);
  game.step(dt, new Set());
  for (const w of game.car!.wheels) {
    expect(w.rotation!.entryRatio).toBeCloseTo(0, 5);
    expect(w.rate * w.radius).toBeCloseTo(6, 1);
  }
});

it('preserves live wheel speeds across a driver change and resets them on a remote return', () => {
  const game = testGame({}, [{ model: 'sport', id: 'sport', x: 0, z: -5, yaw: 0 }]);
  game.resume();
  const car = game.entry('sport')!.physics as Car;
  car.body.wake();
  car.controls = full;
  car.step(dt, game.world);
  const w = car.wheels[2], speed = w.rate;
  expect(speed).toBeGreaterThan(0);
  w.rotation!.tc = 0.7;
  expect(game.enterVehicle('sport')).toBe(true);
  expect(w.rate).toBe(speed);
  expect(w.rotation!.tc).toBe(0);
  w.rotation!.abs = 0.4;
  game.interact();
  expect(game.mode).toBe('foot');
  expect(w.rate).toBe(speed);
  expect(w.rotation!.abs).toBe(0);
  expect(game.driveElsewhere('sport')).toBe(true);
  game.leftElsewhere('sport', [20, 0, -10, 0, 0, 0, 1]);
  expect(car.wheels.every(w => w.rate === 0)).toBe(true);
  expect(game.enterVehicle('sport')).toBe(true);
  game.step(dt, new Set());
  for (const w of car.wheels) expect(w.rotation!.entryRatio).toBeCloseTo(0);
});

it('suspends tire reactions for a carried car and seeds its release from the new motion', () => {
  const game = testGame({}, [{ model: 'sport', id: 'sport', x: 0, z: -3, yaw: 0 }]);
  game.resume();
  game.placeWalker({ x: 0, z: 0, yaw: 0 });
  game.hero = 'hangreen';
  game.choose(3);
  const car = game.entry('sport')!.physics as Car;
  car.body.wake();
  car.controls = full;
  car.step(dt, game.world);
  game.step(dt, new Set(['Mouse0']));
  expect(game.held?.physics).toBe(car);
  for (let i = 0; i < 30; i++) game.step(dt, new Set());
  for (const w of car.wheels) {
    expect(w.rate).toBe(0);
    expect(w.rotation!.drive).toBe(0);
  }
  game.hero = null;
  expect(game.held).toBeNull();
  // A moving release, without a second placement. The front tires are free.
  car.body.velocity = car.body.forward.scale(8);
  car.controls = { ...coast, brake: 0 };
  game.step(dt, new Set());
  for (const w of car.wheels) expect(w.rate * w.radius).toBeCloseTo(8, 3);
});

it('turns the tires once with the car wash belt and returns to physics at rest', () => {
  const game = testGame({}, [{ model: 'sport', id: 'sport', x: 0, z: 0, yaw: 0 }]);
  game.wash.sites = [{ name: 'Test wash', x: 0, z: -10, yaw: 0 }];
  game.resume();
  game.enterVehicle('sport');
  const car = game.car!;
  const tick = () => game.wash.step(game, game.current!, 0.25);
  for (let i = 0; i < 4; i++) tick();
  expect(game.wash.ride?.elapsed).toBe(0);
  const wheel = car.wheels[2];
  const phase = wheel.spin;
  for (let i = 0; i < 8; i++) tick();
  expect(wheel.spin - phase).toBeCloseTo(5 / wheel.radius);
  for (let i = 0; i < 24; i++) tick();
  expect(game.wash.ride).toBeNull();
  expect(wheel.rate).toBe(0);
  game.step(dt, new Set());
  expect(wheel.rotation!.entryRatio).toBeCloseTo(0);
});

it('interpolates coasting wheel rates at the 70 mph braking benchmark crossing', () => {
  const coast = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, 72 * mph, dt, true);
  while (coast.t < 15 && coast.car.speed > 70 * mph) step(coast);
  const a = coast.rec.samples.at(-2)!, b = coast.rec.samples.at(-1)!;
  const weight = (70 * mph - a.speed) / (b.speed - a.speed);
  expect(weight).toBeGreaterThan(0);
  expect(weight).toBeLessThan(1);
  const stop = brakingEntry(specs.sport, physicalAids(), dt);
  expect(stop.car.speed).toBeCloseTo(70 * mph);
  stop.car.wheels.forEach((w, i) => {
    const rate = a.wheels[i].rate + weight * (b.wheels[i].rate - a.wheels[i].rate);
    expect(w.rate).toBeCloseTo(rate, 8);
  });
  step(stop);
  for (const w of stop.car.wheels) expect(Math.abs(w.rotation!.entryRatio!)).toBeLessThan(0.02);
});

it('retains genuine overspeed through a wake, a surface change and an aid toggle', () => {
  let icy = true;
  const r = rig(specs.sport, physicalRaw(), flatWorld({ surface: () => icy ? 'ice' : 'pavement' }), 0, 0, 0, 8, dt);
  const { car } = r;
  car.controls = full;
  for (let i = 0; i < 12; i++) step(r);
  const rear = car.wheels[2];
  const tread = rear.rate * rear.radius;
  expect(tread).toBeGreaterThan(1.2 * car.speed);
  expect(rear.skidding).toBe(true);
  car.body.wake();
  car.aids = physicalAids();
  icy = false;
  step(r);
  const w = rear.rotation!;
  expect(w.entryRatio).toBeCloseTo((tread - w.u) / w.u, 6);
  expect(w.entryRatio).toBeGreaterThan(0.1);
});

it('leaves a locked rear axle at rest under power until Space is released', () => {
  const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, 0, dt);
  const { car } = r;
  car.controls = { ...full, handbrake: true };
  for (let i = 0; i < 240; i++) step(r);
  expect(Math.abs(car.body.position.z)).toBeLessThan(0.01);
  for (const w of car.wheels.filter(w => !w.front)) {
    expect(w.rate).toBe(0);
    expect(w.skidding).toBe(false);
    expect(w.rotation?.drive).toBe(0);
  }
  car.controls = full;
  step(r);
  expect(car.wheels[2].rate).toBeGreaterThan(0);
  expect(car.speed).toBeGreaterThan(0);
});

it('spins the rears back up through contact after a rolling lock without an instantaneous reset', () => {
  const r = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 20, dt);
  const { car } = r;
  const rear = car.wheels.filter(w => !w.front);
  car.controls = { ...coast, handbrake: true };
  for (let i = 0; i < 24; i++) {
    step(r);
    expect(rear.every(w => w.rate === 0)).toBe(true);
  }
  car.controls = coast;
  step(r);
  for (const w of rear) {
    expect(w.rate).toBeGreaterThan(0);
    expect(w.rate * w.radius).toBeLessThan(0.9 * car.speed);
    expect(w.patch!.longitudinal).toBeLessThan(0);
  }
  for (let i = 0; i < 60; i++) step(r);
  for (const w of rear) expect(Math.abs(w.rate * w.radius / car.speed - 1)).toBeLessThan(0.05);
});

it('limits shaft power even with both rear wheels spinning in air and keeps their speed at touchdown', () => {
  const r = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 0, dt);
  const { car } = r;
  const rear = car.wheels.filter(w => !w.front);
  car.controls = { ...full, brake: 0 };
  // Drop for one second, then give the car a forward velocity at landing.
  // Do not call place() again, which would discard the airborne spin.
  car.body.position.y += 4.905 * (1 + dt);
  let maxPower = 0;
  for (let i = 0; i < 120; i++) {
    const before = rear.map(w => w.rate);
    step(r);
    const shaft = rear.reduce((sum, w) => sum + w.rotation!.drive, 0);
    const power = rear.reduce((sum, w, j) => sum + Math.max(0, shaft * (before[j] + w.rate) / 4), 0);
    maxPower = Math.max(maxPower, power);
    expect(rear.every(w => !w.contact && !w.skidding && w.patch!.longitudinal === 0 && w.patch!.lateral === 0)).toBe(true);
  }
  expect(maxPower).toBeGreaterThan(0);
  expect(maxPower).toBeLessThanOrEqual(car.spec.power + 1e-5);
  const before = rear[0].rate;
  expect(before * rear[0].radius).toBeGreaterThan(1.2 * car.spec.topSpeed);
  car.body.velocity = car.body.forward.scale(8);
  car.controls = { ...coast, brake: 0 };
  step(r);
  const [w] = rear;
  expect(w.contact).toBe(true);
  expect(w.rotation!.entryRatio).toBeCloseTo((before * w.radius - w.rotation!.u) / w.rotation!.u, 5);
  expect(w.rate * w.radius).toBeGreaterThan(car.speed);
  for (let i = 0; i < 240; i++) step(r);
  expect(Math.abs(w.rate * w.radius - car.speed)).toBeLessThan(0.2);
});

it('reduces the time spent spinning on dirt using axle traction control', () => {
  const run = (traction: boolean) => {
    const r = rig(specs.sport, { ...physicalRaw(), traction }, flatWorld({ surface: 'dirt' }), 0, 0, 0, 8, dt);
    const { car } = r;
    car.controls = full;
    const rear = car.wheels.filter(w => !w.front);
    let above = 0, streak = 0, longest = 0, cut = 0;
    for (let i = 0; i < 240; i++) {
      step(r);
      const spinning = rear.some(w => w.rotation!.ratio! > 1.2 * w.rotation!.peak);
      if (spinning) above++;
      streak = spinning ? streak + 1 : 0;
      longest = Math.max(longest, streak);
      cut = Math.max(cut, ...rear.map(w => w.rotation!.tc));
    }
    expect(car.speed).toBeGreaterThan(8);
    return { above, longest, cut };
  };
  const raw = run(false), assisted = run(true);
  expect(raw.longest * dt).toBeGreaterThanOrEqual(0.1);
  expect(raw.cut).toBe(0);
  expect(assisted.cut).toBeGreaterThan(0);
  expect(assisted.above).toBeLessThan(raw.above);
});

it.each([true, false])('regulates service braking on soaked pavement with aids %s', enabled => {
  for (const multiplier of [1, 3]) {
    const physical = specs.sport.physical!;
    const spec = { ...specs.sport, physical: { ...physical, brakes: physical.brakes * multiplier } };
    const r = rig(spec, enabled ? physicalAids() : physicalRaw(), flatWorld({ wetness: 1 }), 0, 0, 0, 20, dt);
    const { car } = r;
    car.controls = brake;
    const streak = [0, 0, 0, 0];
    let longest = 0, reduction = 0;
    for (let i = 0; i < 600 && car.speed > 5; i++) {
      step(r);
      car.wheels.forEach((w, j) => {
        const v = w.rotation!;
        reduction = Math.max(reduction, v.abs);
        streak[j] = w.load > 0 && w.rate * w.radius < 0.05 ? streak[j] + 1 : 0;
        longest = Math.max(longest, streak[j]);
      });
    }
    expect(car.speed).toBeLessThanOrEqual(5);
    expect(longest * dt).toBeLessThan(0.1);
    if (multiplier === 3) expect(reduction).toBeGreaterThan(0);
  }
});

it('sends more impulse to the grippy side and limits speed difference on a split surface', () => {
  const run = (rearDiff: 'open' | 'sport', side: number) => {
    const physical = specs.sport.physical!;
    const spec = { ...specs.sport, physical: { ...physical, rotation: { ...physical.rotation!, rearDiff } } };
    // Classify by current side of the car. A fixed line in the world would
    // put both tires on the same ground as soon as the vehicle turns away.
    let vehicle: Car | undefined;
    const world = flatWorld({ surface(x, z) {
      const b = vehicle?.body;
      if (!b) return 'pavement';
      const lateral = (x - b.position.x) * b.right.x + (z - b.position.z) * b.right.z;
      return side * lateral > 0 ? 'pavement' : 'ice';
    } });
    const r = rig(spec, physicalRaw(), world, 0, 0, 0, 8, dt);
    const { car } = r;
    vehicle = car;
    const high = car.wheels.find(w => !w.front && w.side === side)!;
    const low = car.wheels.find(w => !w.front && w.side !== side)!;
    car.controls = full;
    let impulse = 0, difference = 0;
    for (let i = 0; i < 240; i++) {
      step(r);
      if (i >= 120) continue;
      impulse += high.patch!.longitudinal * dt;
      difference = Math.max(difference, Math.abs(high.rate - low.rate));
    }
    return { impulse, difference, yaw: side * car.body.yaw };
  };
  const mirrored = [-1, 1].map(side => {
    const open = run('open', side), sport = run('sport', side);
    expect(sport.impulse).toBeGreaterThan(open.impulse);
    expect(sport.difference).toBeLessThan(open.difference);
    return { open, sport };
  });
  for (const kind of ['open', 'sport'] as const) {
    const a = mirrored[0][kind], b = mirrored[1][kind];
    expect(a.impulse).toBeGreaterThan(0);
    expect(Math.abs(a.impulse - b.impulse)).toBeLessThan(0.01 * a.impulse);
    expect(Math.abs(a.yaw - b.yaw)).toBeLessThanOrEqual(0.01 * Math.abs(a.yaw));
  }
});

it.each([0, -0.02, 0.02])('applies full service brake at %s m/s without crossing zero repeatedly', speed => {
  const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, speed, dt);
  r.car.controls = brake;
  let peak = 0;
  for (let i = 0; i < 360; i++) peak = Math.max(peak, Math.abs(step(r).speed));
  expect(peak).toBeLessThanOrEqual(0.020001);
  expect(Math.abs(r.car.speed)).toBeLessThan(0.001);
});

it.each([0, -0.15])('brakes to rest and holds for five seconds on pavement, slope %s', slope => {
  const r = rig(specs.sport, physicalAids(), flatWorld({ slope }), 0, 0, 0, 5, dt);
  const { car } = r;
  car.controls = brake;
  for (let i = 0; i < 240; i++) step(r);
  expect(Math.abs(car.speed)).toBeLessThan(0.05);
  const start = car.body.position.clone();
  let drift = 0;
  for (let i = 0; i < 600; i++) {
    step(r);
    drift = Math.max(drift, car.body.position.sub(start).length());
  }
  expect(drift).toBeLessThan(0.05);
  car.controls = coast;
  for (let i = 0; i < 120; i++) step(r);
  if (slope < 0) expect(car.speed).toBeGreaterThan(0.3);
  else expect(Math.abs(car.speed)).toBeLessThan(0.02);
});

it('cannot hold on a 30% icy descent when the contact grip is insufficient', () => {
  const r = rig(specs.sport, physicalAids(), flatWorld({ slope: -0.30, surface: 'ice' }), 0, 0, 0, 0, dt);
  r.car.controls = brake;
  for (let i = 0; i < 240; i++) step(r);
  expect(r.car.speed).toBeGreaterThan(0.5);
});

it('does not gain kinetic energy on a level coast or request drive on lift', () => {
  const r = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 20, dt);
  const { car } = r;
  const energy = () => {
    const b = car.body;
    const { x, y, z } = b.orientation.unrotate(b.angular);
    const body = b.mass * b.velocity.dot(b.velocity) + b.inertia.x * x ** 2 + b.inertia.y * y ** 2 + b.inertia.z * z ** 2;
    return 0.5 * (body + car.wheels.reduce((sum, w) => sum + w.rotation!.inertia * w.rate ** 2, 0));
  };
  car.controls = { ...coast, brake: 0 };
  for (let i = 0; i < 120; i++) step(r);
  const initial = energy();
  let peak = initial, drive = 0;
  for (let i = 0; i < 600; i++) {
    step(r);
    peak = Math.max(peak, energy());
    for (const w of car.wheels) drive = Math.max(drive, Math.abs(w.rotation!.drive));
  }
  expect(drive).toBe(0);
  expect(peak / initial).toBeLessThanOrEqual(1.001);
  expect(energy()).toBeLessThan(initial);
});

it('handles launch, release, braking and a direction change through the game step partitioner', () => {
  const run = (hz: number) => {
    const game = testGame({}, [{ model: 'sport', id: 'sport', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    game.enterVehicle('sport');
    const car = game.car!;
    const hold = (keys: string[], seconds: number) => {
      const pressed = new Set(keys);
      for (let i = 0; i < Math.round(seconds * hz); i++) {
        game.step(1 / hz, pressed);
        if (!Number.isFinite(car.speed) || car.wheels.some(w => !(w.load >= 0) || !Number.isFinite(w.rate))) {
          throw Error(`Invalid wheel state at ${hz} Hz, ${keys.join('+')} frame ${i}`);
        }
      }
      return car.speed;
    };
    expect(Math.abs(hold(['KeyW', 'Space'], 0.5))).toBeLessThan(0.01);
    const launch = hold(['KeyW'], 2);
    expect(launch).toBeGreaterThan(8);
    hold(['Space'], 0.2);
    expect(car.wheels.filter(w => !w.front).every(w => w.rate === 0)).toBe(true);
    const released = hold([], 0.5);
    expect(car.wheels.every(w => Math.abs(w.rate * w.radius - released) < 0.5)).toBe(true);
    const braking = hold(['KeyS'], 0.5);
    expect(braking).toBeLessThan(released);
    expect(hold(['KeyS'], 2)).toBeLessThan(-1);
    expect(hold(['KeyW'], 3)).toBeGreaterThan(1);
    return { launch, released, braking };
  };
  const reference = run(120);
  for (const hz of [30, 60, 100, 144]) {
    const current = run(hz);
    for (const key of ['launch', 'released', 'braking'] as const) {
      expect(Math.abs(current[key] - reference[key]), `${hz} Hz ${key}`).toBeLessThan(0.5);
    }
  }
});

it('records a snapshot of the signed solved ratio, torque split and steering source', () => {
  const r = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 12, dt, true);
  r.car.controls = { ...full, player: true, playerKeys: true };
  const sample = step(r);
  expect(sample.wheelModel).toBe('rotation-v1');
  expect(sample.steeringSource).toBe('keyboard');
  expect(sample.groundSpeed).toBeCloseTo(r.car.body.velocity.length());
  expect(sample.pathRate).toBeCloseTo(r.car.pathRate);
  expect(sample.powerLimit).toBeGreaterThan(0);
  const rear = sample.wheels.filter(w => !w.front);
  expect(rear.map(w => w.side)).toEqual([-1, 1]);
  expect(sample.rearAxle!.drive).toBeGreaterThan(0);
  expect(sample.rearAxle!.drive).toBeCloseTo(rear[0].rotation!.drive + rear[1].rotation!.drive);
  for (const w of rear) {
    const v = w.rotation!;
    expect(v.entryRatio).toBeCloseTo(0, 5);
    expect(v.ratio).toBeCloseTo((w.treadSpeed - v.u) / Math.max(1, Math.abs(v.u)), 6);
    expect(w.longitudinal).toBeCloseTo(v.fx);
    expect(w.lateral).toBeCloseTo(v.fy);
    expect(w.peakSlip).toBeGreaterThan(0);
    expect(w.surface).toBe('pavement');
  }
  const initial = rear[0].rotation!.ratio;
  r.car.controls = { ...brake, byStick: true };
  const next = step(r);
  expect(next.steeringSource).toBe('stick');
  expect(rear[0].rotation!.ratio).toBe(initial);
  for (const w of next.wheels) {
    expect(w.deliveredBrake).toBeGreaterThanOrEqual(0);
    expect(w.deliveredBrake).toBeLessThanOrEqual(w.requestedBrake + 1e-6);
  }
  r.car.controls = coast;
  r.car.wheels[2].stowed = true;
  const lifted = step(r);
  expect(lifted.steeringSource).toBe('direct');
  expect(lifted.wheels[2].contact).toBe(false);
  expect(lifted.wheels[2].rotation!.ratio).toBeNull();
  expect(lifted.wheels[2].longitudinal).toBe(0);
  expect(lifted.wheels[2].lateral).toBe(0);
  expect(lifted.wheels[2].rate).toBeGreaterThan(0);
});

it('reports the ESC brake on the outside front separately from driver braking', () => {
  const r = rig(specs.sport, physicalAids(), flatWorld(), 0, 0, 0, 20, dt, true);
  const b = r.car.body;
  b.velocity = b.velocity.add(b.right.scale(8));
  b.angular = b.up.scale(1.5);
  r.car.controls = { ...coast, brake: 0.3 };
  step(r); // ESC observes the slide and requests pressure for the following interval.
  const sample = step(r);
  const right = sample.wheels.find(w => w.front && w.side > 0)!;
  const v = right.rotation!;
  expect(v.esc).toBeGreaterThan(0);
  expect(v.deliveredEsc).toBeGreaterThan(0);
  expect(right.deliveredBrake).toBeGreaterThan(0);
  expect(right.deliveredBrake / (right.deliveredBrake + v.deliveredEsc)).toBeCloseTo(1 - v.esc / v.requestedBrake);
  expect(right.deliveredBrake + v.deliveredEsc).toBeLessThanOrEqual(Math.abs(v.fx) + 1e-6);
  for (const w of sample.wheels) if (w !== right) expect(w.rotation!.deliveredEsc).toBe(0);
});
