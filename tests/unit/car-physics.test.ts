import { describe, expect, it } from 'vitest';
import { Car, powerSlides, ratingAt, reverse, speedGrip, type CarControls } from '../../src/physics/car';
import { flatWorld, grip as surfaceGrip, type PhysicsWorld, type Surface } from '../../src/physics/world';
import { leanAngle, specs, type CarSpec } from '../../src/gameplay/vehicles';
import { gravity } from '../../src/physics/rigid-body';
import { Quat, V3 } from '../../src/physics/math';
import { vi } from 'vitest';
import { testGame } from './helpers';

const dt = 1 / 120;
// The snowmobile only runs on snow and ice (specs/48-seasons.md#snowmobiles): it's tested there, in surface-grip.test.ts.
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && s.style !== 'snowmobile');
const idle: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function drive(car: Car, world: PhysicsWorld, seconds: number, controls: Partial<CarControls> = {}) {
  car.controls = { ...idle, ...controls };
  for (let t = 0; t < seconds; t += dt) car.step(dt, world);
}
const pitchOf = (car: Car) => Math.asin(car.body.forward.y);
const rollOf = (car: Car) => Math.asin(car.body.right.y);
const deg = (r: number) => (r * 180) / Math.PI;

function launched(spec: CarSpec, speed: number, world = flatWorld()) {
  const car = new Car(spec);
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.body.velocity = new V3(0, 0, -speed);
  return car;
}

describe('every car at rest', () => {
  it.each(cars.map((s) => [s.name, s] as const))('%s settles level on four wheels', (_, spec) => {
    const world = flatWorld();
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.position = car.body.position.add(new V3(0, 0.25, 0));
    drive(car, world, 2.5);
    expect(car.wheels.every((w) => w.contact)).toBe(true);
    expect(Math.abs(deg(pitchOf(car)))).toBeLessThan(0.5);
    expect(Math.abs(deg(rollOf(car)))).toBeLessThan(0.5);
    expect(car.body.velocity.length()).toBeLessThan(0.05);
    const front = car.wheels.filter((w) => w.front).reduce((s, w) => s + w.load, 0);
    const total = car.wheels.reduce((s, w) => s + w.load, 0);
    expect(Math.abs(total / (spec.mass * gravity) - 1)).toBeLessThan(0.01);
    const expected = (spec.wheelbase / 2 - spec.cgBehind) / spec.wheelbase;
    expect(Math.abs(front / total - expected)).toBeLessThan(0.05);
    // Resting ride height matches the model frame: wheels at their spec positions.
    expect(car.body.position.y).toBeCloseTo(spec.cgHeight, 1);
  });

  it('places a parked car settled and asleep, and it stays put on a slope', () => {
    const world = flatWorld({ slope: 0.15 });
    const car = new Car(specs.sedan);
    car.place(world, 3, 4, 0.5);
    const start = car.body.position.clone();
    expect(car.body.sleeping).toBe(true);
    drive(car, world, 5);
    expect(car.body.position.sub(start).length()).toBeLessThan(0.01);
  });

  // A riderless bike topples on a hill that steep, so: the four-wheelers.
  it.each(cars.filter((s) => !s.bike).map((s) => [s.name, s] as const))('%s left with its brakes set holds on a steep grade, but slides on ice', (_, spec) => {
    const park = { brake: 1, handbrake: true };
    for (const slope of [0.3, 0.4]) {
      const world = flatWorld({ slope });
      const car = new Car(spec);
      car.place(world, 0, 0, 0);
      car.body.wake();
      // Rolling down (+z) as it's left.
      car.body.velocity = new V3(0, 0, 1);
      drive(car, world, 2, park);
      const left = car.body.position.clone();
      drive(car, world, 30, park);
      expect(car.body.position.sub(left).length(), `slope ${slope}`).toBeLessThan(0.01);
      expect(car.body.sleeping, `slope ${slope}`).toBe(true);
    }
    // Brakes can't hold what the tires can't grip.
    const ice = flatWorld({ slope: 0.3, surface: 'ice' });
    const car = new Car(spec);
    car.place(ice, 0, 0, 0);
    car.body.wake();
    const start = car.body.position.clone();
    drive(car, ice, 5, park);
    expect(car.body.position.sub(start).length()).toBeGreaterThan(1);
  });
});

describe('launching from a stop', () => {
  // Real cars lose time to their gears and to wheelspin; the quick ones are held off the line by
  // a launch limit (specs/04-driving-physics.md#launch).
  const sixty = (spec: CarSpec) => {
    const world = flatWorld();
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    // As the game drives it: full throttle, and the 2% brake it always holds.
    car.controls = { ...idle, throttle: 1, brake: 0.02 };
    let t = 0;
    for (; t < 15 && car.speed < 26.82; t += dt) car.step(dt, world);
    return t;
  };
  it.each([
    ['sport', 3.7, 4.3],
    ['rs6', 3.7, 4.3],
    ['sportBike', 2.7, 3.3],
  ] as const)('%s reaches 60 mph in %s–%s s', (style, low, high) => {
    const t = sixty(specs[style] as CarSpec);
    expect(t).toBeGreaterThan(low);
    expect(t).toBeLessThan(high);
  });
});

describe('weight transfer', () => {
  it('squats under acceleration and reaches its top speed', () => {
    const world = flatWorld();
    const car = new Car(specs.sedan);
    car.place(world, 0, 0, 0);
    car.body.wake();
    drive(car, world, 0.6, { throttle: 1 });
    expect(pitchOf(car)).toBeGreaterThan(0);
    const front = car.wheels.filter((w) => w.front);
    const rear = car.wheels.filter((w) => !w.front);
    expect(rear[0].compression).toBeGreaterThan(front[0].compression);
    for (const spec of cars) {
      const fast = new Car(spec);
      fast.place(world, 0, 0, 0);
      fast.body.wake();
      drive(fast, world, 70, { throttle: 1 });
      expect(Math.abs(fast.speed - spec.topSpeed) / spec.topSpeed).toBeLessThan(0.1);
    }
  });

  // Hard braking asked the tires for more than they had, and the friction circle cut the
  // cornering force with it, to about 40%: you couldn't steer while braking (finding 4.2).
  it.each(['pavement', 'grass'] as const)('keeps steering while braking hard in a turn, on %s, without the tail stepping out', (surface) => {
    const world = flatWorld({ surface });
    const car = launched(specs.sedan, 18, world);
    drive(car, world, 1.5, { steer: -0.35, throttle: 0.3 });
    const turning = car.pathRate;
    expect(turning).toBeGreaterThan(0.15);
    const start = car.speed;
    let least = Infinity,
      slip = 0;
    for (let t = 0; t < 0.8; t += dt) {
      car.controls = { ...idle, steer: -0.35, brake: 1 };
      car.step(dt, world);
      least = Math.min(least, car.pathRate);
      const v = car.body.velocity;
      slip = Math.max(slip, Math.abs(Math.asin(Math.max(-1, Math.min(1, v.dot(car.body.right) / Math.max(1, v.length()))))));
    }
    // Still turning as it slows, and slowing hard.
    expect(least).toBeGreaterThan(0.6 * turning);
    expect(car.speed).toBeLessThan(start - 3);
    expect(slip).toBeLessThan(8 * (Math.PI / 180));
  });

  it('dives under braking and stops shorter on pavement than on mud', () => {
    function stop(surface: 'pavement' | 'mud') {
      const world = flatWorld({ surface });
      const car = launched(specs.pickup, 20, world);
      drive(car, world, 0.05);
      const start = car.body.position.z;
      car.controls = { ...idle, brake: 1 };
      let dived = false;
      for (let i = 0; i < 1200 && car.speed > 0.05; i++) {
        car.step(dt, world);
        if (i === 30) dived = pitchOf(car) < 0;
      }
      expect(dived).toBe(true);
      return start - car.body.position.z;
    }
    const pavement = stop('pavement');
    expect(pavement).toBeLessThan(40);
    expect(stop('mud')).toBeGreaterThanOrEqual(1.25 * pavement);
  });

  it('leans out of a turn and loads the outside wheels', () => {
    const world = flatWorld();
    const car = launched(specs.sedan, 15, world);
    drive(car, world, 2.5, { steer: 0.6, throttle: 0.35 });
    // Turning right: the body rolls left, so its right side rises.
    expect(rollOf(car)).toBeGreaterThan(0.005);
    const left = car.wheels.filter((w) => w.side < 0).reduce((s, w) => s + w.load, 0);
    const right = car.wheels.filter((w) => w.side > 0).reduce((s, w) => s + w.load, 0);
    expect(left).toBeGreaterThan(right * 1.15);
    expect(car.body.yaw).toBeLessThan(-0.3);
  });
});

describe('grip and skids', () => {
  it('caps cornering near the tire grip', () => {
    const world = flatWorld();
    const car = launched(specs.sedan, 25, world);
    car.controls = { ...idle, steer: 1, throttle: 0.4 };
    let peak = 0;
    for (let t = 0; t < 2; t += dt) {
      const before = car.body.velocity;
      car.step(dt, world);
      const accel = car.body.velocity.sub(before).scale(1 / dt);
      const lateral = Math.abs(accel.dot(car.body.right));
      if (t > 0.3) peak = Math.max(peak, lateral);
    }
    // A moment over the rating turning in (the tires bite past it), well under their grip.
    expect(peak).toBeLessThan(specs.sedan.cornering * gravity * 1.45);
    expect(peak).toBeGreaterThan(0.8 * specs.sedan.cornering * gravity);
  });

  it('swings the tail out with the handbrake', () => {
    function turned(handbrake: boolean) {
      const world = flatWorld();
      const car = launched(specs.coupe, 15, world);
      drive(car, world, 1.2, { steer: 0.5, handbrake });
      return Math.abs(car.body.yaw);
    }
    expect(turned(true)).toBeGreaterThan(turned(false) * 1.2);
  });
});

/**
 * Full steering, holding the throttle, for 1.5 s from `speed`, then straight on for 2.5 s.
 * Returns how long tires spent skidding (wheel-seconds), the most the car slid sideways
 * (body slip angle), how hard it turned at the end, and the most it swung back the other
 * way after the wheel was straightened.
 */
function fullLock(spec: CarSpec, speed: number, surface: Surface = 'pavement') {
  const world = flatWorld({ surface });
  const car = launched(spec, speed, world);
  const throttle = Math.abs(car.speed) < spec.topSpeed * 0.9 ? 1 : 0;
  let skid = 0,
    rearSkid = 0,
    slip = 0,
    turning = 0,
    swing = 0,
    leanBack = 0,
    leanTurn = 0,
    turnRate = 0,
    wags = 0,
    last = 0;
  car.controls = { ...idle, steer: 1, throttle };
  for (let t = 0; t < 1.5; t += dt) {
    car.step(dt, world);
    skid += car.wheels.filter((w) => w.skidding).length * dt;
    rearSkid += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
    const v = car.body.velocity;
    slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), Math.max(1, v.dot(car.body.forward)))));
    turning = (Math.abs(car.body.angular.y) * v.length()) / gravity;
    leanTurn = Math.abs(leanAngle(car.speed, car.pathRate));
    turnRate = Math.abs(car.body.angular.y);
  }
  // Steering right turns clockwise from above: a negative yaw rate. Swinging back is positive.
  car.controls = { ...idle, throttle };
  for (let t = 0; t < 2.5; t += dt) {
    car.step(dt, world);
    skid += car.wheels.filter((w) => w.skidding).length * dt;
    rearSkid += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
    swing = Math.max(swing, car.body.angular.y);
    // Leaning right is negative here, as for the turn; leaning back over to the left is positive.
    leanBack = Math.max(leanBack, leanAngle(car.speed, car.pathRate));
    const rate = car.body.angular.y;
    if (Math.abs(rate) > 1 * (Math.PI / 180)) {
      if (last && Math.sign(rate) !== last) wags++;
      last = Math.sign(rate);
    }
  }
  return { skid, rearSkid, slip, turning, swing, leanBack, leanTurn, turnRate, wags, car };
}

/** Full steering for 5 s at `speed`, held steady: the sideways pull in g once settled, and skidding. */
function skidpad(spec: CarSpec, speed: number, surface: Surface = 'pavement') {
  const world = flatWorld({ surface });
  const car = launched(spec, speed, world);
  let g = 0,
    n = 0,
    skid = 0;
  for (let t = 0; t < 5; t += dt) {
    const e = speed - car.speed;
    car.controls = { ...idle, steer: 1, throttle: e > 0 ? Math.min(1, e * 0.5) : 0, brake: e < 0 ? Math.min(1, -e * 0.5) : 0 };
    car.step(dt, world);
    // The turn-in squeal is allowed; once settled, no skidding.
    if (t > 2) skid += car.wheels.filter((w) => w.skidding).length * dt;
    if (t > 4) {
      g += (Math.abs(car.body.angular.y) * car.body.velocity.length()) / gravity;
      n++;
    }
  }
  return { g: g / n, skid };
}

describe('cornering ratings', () => {
  it('rates each vehicle in g: the sports car 1.06, the hot hatch 1.0, the SUV 0.85, all within their tires’ grip', () => {
    expect(specs.sport.cornering).toBe(1.06);
    expect(specs.hatchback.cornering).toBe(1);
    expect(specs.suv.cornering).toBe(0.85);
    for (const s of cars) expect(s.cornering, s.name).toBeLessThan(s.grip * 0.95);
  });

  // A tracked tank steers its tracks, not its wheels (tests/unit/military-vehicles.test.ts).
  it.each(cars.filter((s) => !s.tracks).map((s) => [s.name, s] as const))('%s corners at its rating at that speed, without skidding', (_, spec) => {
    const speeds = (spec.bike ? [6, 12, 20, 30] : [10, 18, 26, 34]).filter((v) => v <= spec.topSpeed * 0.85);
    for (const speed of speeds) {
      const r = skidpad(spec, speed);
      expect(r.g, `${speed} m/s`).toBeGreaterThan(ratingAt(spec, speed) - 0.07);
      expect(r.g, `${speed} m/s`).toBeLessThan(ratingAt(spec, speed) + 0.07);
      expect(r.skid, `${speed} m/s: skidding`).toBeLessThan(0.1);
    }
  });

  // specs/04-driving-physics.md#grip-at-speed
  it('grips up to 12% more at speed: the rating to 12 m/s, rising evenly to 30 m/s, never past 85% of the grip', () => {
    const sedan = specs.sedan as CarSpec;
    expect(speedGrip).toEqual({ from: 12, to: 30, most: 0.12 });
    expect(ratingAt(sedan, 0)).toBeCloseTo(sedan.cornering, 6);
    expect(ratingAt(sedan, 12)).toBeCloseTo(sedan.cornering, 6);
    expect(ratingAt(sedan, 21)).toBeCloseTo(sedan.cornering * 1.06, 6);
    expect(ratingAt(sedan, 30)).toBeCloseTo(sedan.cornering * 1.12, 6);
    expect(ratingAt(sedan, 50)).toBeCloseTo(sedan.cornering * 1.12, 6);
    expect(ratingAt(sedan, -30)).toBeCloseTo(sedan.cornering * 1.12, 6);
    for (const s of cars) expect(ratingAt(s, 40), s.name).toBeLessThanOrEqual(0.85 * s.grip + 1e-9);
    // A tank's steering turns its hull: no grip at speed.
    expect(ratingAt(specs.tank as CarSpec, 15)).toBe((specs.tank as CarSpec).cornering);
  });

  it('the sedan turns faster at 30 m/s than at its plain rating', () => {
    const r = skidpad(specs.sedan as CarSpec, 30);
    const yaw = ((r.g * gravity) / 30) * (180 / Math.PI);
    expect(yaw).toBeGreaterThan(18.5);
    expect(r.skid).toBeLessThan(0.1);
  });

  it('turns the front wheels 10% further at full lock than first tuned: the sedan 34.7°, the BMX 37.8°', () => {
    expect(deg(specs.sedan.steer)).toBeCloseTo(34.7, 1);
    expect(deg(specs.bmx.steer)).toBeCloseTo(37.8, 1);
    // Parked at full lock and rolling at walking pace, the sedan turns on a circle of about wheelbase / tan(lock).
    const world = flatWorld();
    const car = launched(specs.sedan, 2, world);
    car.steerInput = -1;
    drive(car, world, 3, { steer: -1, throttle: 0.05 });
    const radius = Math.abs(car.speed / car.body.angular.y);
    expect(radius).toBeLessThan((specs.sedan.wheelbase / Math.tan(0.55)) * 0.95);
  });

  it('turns the wheel in quickly at low speed and gently at speed, and lets it back quicker', () => {
    /** Seconds after pressing (or letting go of) the key until the wheel is 90% of the way there. */
    const settle = (speed: number, from: number, to: number) => {
      const world = flatWorld();
      const car = launched(specs.sedan, speed, world);
      car.steerInput = from;
      car.controls = { ...idle, steer: to };
      for (let t = 0; t < 3; t += dt) {
        car.step(dt, world);
        car.body.velocity = car.body.forward.scale(speed);
        if (Math.abs(car.steerInput - to) <= 0.1) return t;
      }
      return Infinity;
    };
    const slow = settle(3, 0, 1),
      fast = settle(30, 0, 1);
    expect(slow).toBeLessThan(0.18);
    // 0.45 s before steering was made 10% quicker (2026-12-04), 0.41 s before it was quickened at speed (2026-12-05).
    expect(fast).toBeGreaterThan(0.29);
    expect(fast).toBeLessThan(0.36);
    expect(settle(30, 1, 0)).toBeLessThan(fast * 0.8);
  });
});

describe('staying composed', () => {
  it('measures how fast its path turns, apart from where its nose points', () => {
    const world = flatWorld();
    const car = launched(specs.sedan, 15, world);
    drive(car, world, 1, { steer: -0.5, throttle: 0.3 });
    // Steering left: the path turns left (positive) at about the yaw rate in a steady turn.
    expect(car.pathRate).toBeGreaterThan(0.2);
    expect(Math.abs(car.pathRate - car.body.angular.y)).toBeLessThan(0.1);
    drive(car, world, 2, { throttle: 0.3 });
    expect(Math.abs(car.pathRate)).toBeLessThan(0.02);
  });

  const ground = cars.filter((s) => !s.bike && !powerSlides(s) && !s.tracks);
  it.each(ground.map((s) => [s.name, s] as const))('%s turns hard at full lock and full throttle without the tail stepping out or spinning', (_, spec) => {
    for (const speed of [12, 25]) {
      const r = fullLock(spec, speed);
      // The front tires squeal at the limit (turning in, and under power), up to about a second
      // each; the rear tires stay put.
      expect(r.skid - r.rearSkid, `${speed} m/s: front tires squealing, wheel-seconds`).toBeLessThan(2);
      expect(r.rearSkid, `${speed} m/s: rear tires skidding`).toBeLessThan(0.05);
      expect(r.slip, `${speed} m/s: slid sideways`).toBeLessThan(8 * (Math.PI / 180));
      // Still a real turn, near what the tires can hold.
      expect(r.turning, `${speed} m/s: cornering in g`).toBeGreaterThan(0.75 * spec.cornering);
      expect(r.swing, `${speed} m/s: swing back`).toBeLessThan(3 * (Math.PI / 180));
    }
  });

  it.each(cars.filter((s) => s.bike).map((s) => [s.name, s] as const))('%s turns at full lock without skidding, and comes out of it without wobbling', (_, spec) => {
    for (const speed of [Math.min(12, spec.topSpeed * 0.7), Math.min(25, spec.topSpeed * 0.85)]) {
      const r = fullLock(spec, speed);
      expect(r.skid, `${speed} m/s: skidding wheel-seconds`).toBeLessThan(0.1);
      expect(r.turning, `${speed} m/s: cornering in g`).toBeGreaterThan(0.35);
      // The drawn lean follows the path: back upright after the turn, at most a touch over the
      // other way (a tenth of the turn's lean, or 2°).
      expect(r.leanBack, `${speed} m/s: lean the other way`).toBeLessThan(Math.max(2 * (Math.PI / 180), 0.1 * r.leanTurn));
      // The nose lines up with the path in one small, quick motion: no wagging back and forth.
      expect(r.swing, `${speed} m/s: swing back`).toBeLessThan(Math.max(5 * (Math.PI / 180), 0.35 * r.turnRate));
      expect(r.wags, `${speed} m/s: wags`).toBeLessThanOrEqual(1);
      expect(r.car.body.up.y).toBeGreaterThan(Math.cos(10 * (Math.PI / 180)));
    }
  });

  it.each(['dirt', 'grass'] as const)('keeps bikes planted on %s, steering only as hard as it can hold', (surface) => {
    for (const spec of [specs.dirtBike, specs.sportBike, specs.mountainBike] as CarSpec[])
      for (const speed of [Math.min(12, spec.topSpeed * 0.7), Math.min(25, spec.topSpeed * 0.85)]) {
        const r = fullLock(spec, speed, surface);
        expect(r.skid, `${spec.name} at ${speed} m/s: skidding wheel-seconds`).toBeLessThan(0.1);
        expect(r.turning, `${spec.name} at ${speed} m/s: cornering in g`).toBeGreaterThan(0.3 * surfaceGrip[surface]);
      }
  });

  it('squeals the front tires turning in hard, then settles to the rating without the tail stepping out', () => {
    for (const spec of [specs.sedan, specs.sport, specs.suv]) {
      const world = flatWorld();
      const car = launched(spec, 20, world);
      let early = 0,
        late = 0,
        rear = 0,
        slip = 0;
      for (let t = 0; t < 4; t += dt) {
        const e = 20 - car.speed;
        car.controls = { ...idle, steer: 1, throttle: e > 0 ? Math.min(1, e * 0.5) : 0 };
        car.step(dt, world);
        const front = car.wheels.filter((w) => w.skidding && w.front).length * dt;
        if (t < 1.2) early += front;
        else late += front;
        rear += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
        const v = car.body.velocity;
        slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), v.dot(car.body.forward))));
      }
      expect(early, spec.name).toBeGreaterThan(0.03);
      expect(late, spec.name).toBe(0);
      expect(rear, spec.name).toBe(0);
      expect(slip, spec.name).toBeLessThan(10 * (Math.PI / 180));
    }
  });

  it.each(['dirt', 'grass'] as const)('slides cars on %s at full lock, and they steer out of it when straightened', (surface) => {
    for (const spec of [specs.sedan, specs.suv, specs.maluch, specs.sport]) {
      const world = flatWorld({ surface });
      const car = launched(spec, 15, world);
      let skid = 0,
        slip = 0;
      car.controls = { ...idle, steer: 1, throttle: 1 };
      for (let t = 0; t < 2; t += dt) {
        car.step(dt, world);
        skid += car.wheels.filter((w) => w.skidding).length * dt;
        const v = car.body.velocity;
        slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), Math.max(1, v.dot(car.body.forward)))));
      }
      expect(skid, `${spec.name}: skidding`).toBeGreaterThan(0.2);
      // 3.5°: the sedan slides 4.0° since full lock widened 10% (2026-12-04).
      expect(slip, `${spec.name}: sideways`).toBeGreaterThan(3.5 * (Math.PI / 180));
      expect(slip, `${spec.name}: sideways`).toBeLessThan(40 * (Math.PI / 180));
      // Straighten up: it's going where it points again within 2 s.
      car.controls = { ...idle, throttle: 0.3 };
      for (let t = 0; t < 2; t += dt) car.step(dt, world);
      const v = car.body.velocity;
      expect(Math.abs(Math.atan2(v.dot(car.body.right), v.dot(car.body.forward))), `${spec.name}: recovered`).toBeLessThan(5 * (Math.PI / 180));
      expect(Math.abs(car.body.angular.y), `${spec.name}: recovered`).toBeLessThan(10 * (Math.PI / 180));
    }
  });

  it.each(cars.filter(powerSlides).map(s => [s.name, s] as const))('%s holds a bend through throttle, lift and reapplication', (_, spec) => {
    for (const byStick of [false, true]) {
      const world = flatWorld();
      const car = launched(spec, 24, world);
      const steer = byStick ? -0.75 : 1;
      const direction = -Math.sign(steer);
      const curvature = () => direction * car.pathRate / car.speed;
      drive(car, world, 1.08, { steer, byStick, throttle: 0.12 });
      const start = car.speed;
      let slide = 0, beforeLift = 0, least = Infinity, yaw = Infinity;
      for (let i = 0; i < 300; i++) {
        car.controls = { ...idle, steer, byStick, throttle: i < 120 || i >= 240 ? 1 : 0 };
        car.step(dt, world);
        const b = car.body;
        slide = Math.max(slide, Math.abs(deg(Math.atan2(b.velocity.dot(b.right), car.speed))));
        yaw = Math.min(yaw, direction * b.angular.y);
        if (i === 119) {
          expect(car.speed).toBeGreaterThan(start + 0.5);
          beforeLift = curvature();
          expect(beforeLift).toBeGreaterThan(0.008);
        }
        if (i >= 120 && i < 240) least = Math.min(least, curvature());
      }
      expect(slide, 'rear slip angle').toBeLessThan(8);
      expect(least / beforeLift, 'line held on lift').toBeGreaterThan(0.85);
      expect(yaw, 'keeps turning').toBeGreaterThan(0.12);
    }
  });

  it.each([false, true])('the sports car tightens its line under heavy braking (stick %s)', byStick => {
    for (const speed of [24, 32]) {
      const world = flatWorld();
      const car = launched(specs.sport, speed, world);
      const steer = byStick ? -1 : 1;
      drive(car, world, 1.5, { steer, byStick });
      const start = car.speed;
      const rate = () => -steer * car.pathRate;
      const entry = rate();
      let least = Infinity;
      for (let i = 0; i < 96; i++) {
        car.controls = { ...idle, steer, byStick, brake: 1 };
        car.step(dt, world);
        if (i >= 24) least = Math.min(least, rate() * car.speed / gravity);
      }
      expect(start - car.speed, 'still slows decisively').toBeGreaterThan(5);
      expect(least, 'lateral acceleration in g').toBeGreaterThan(0.9);
      expect(rate()).toBeGreaterThan(entry * 1.12);
    }
  });

  it.each([false, true])('turns in at 40–45 mph while already braking from 70 mph (stick %s)', byStick => {
    for (const mph of [40, 45]) {
      const world = flatWorld();
      const car = launched(specs.sport, 70 * 0.44704, world);
      car.controls = { ...idle, brake: 1 };
      for (let i = 0; i < 240 && car.speed > mph * 0.44704; i++) car.step(dt, world);
      const start = car.speed;
      const steer = mph === 40 ? -1 : 1;
      car.controls = { ...idle, steer, brake: 1, byStick };
      for (let i = 0; i < 60; i++) car.step(dt, world);
      const b = car.body;
      expect(steer * b.position.x, 'metres into the turn after half a second').toBeGreaterThan(0.95);
      expect(steer * deg(Math.atan2(b.velocity.x, -b.velocity.z))).toBeGreaterThan(16);
      expect(car.speed).toBeLessThan(start - 3);
      expect(Math.abs(deg(Math.atan2(b.velocity.dot(b.right), car.speed)))).toBeLessThan(6);
    }
  });

  it('lets powerful rear-drive cars kick the tail out flooring it in a slow corner, and catches them when you lift', () => {
    expect(cars.filter(powerSlides).map((s) => s.style)).toEqual(['coupe', 'police', 'sport', 'nightcar']);
    // A tracked tank turns by scrubbing its tracks (tests/unit/military-vehicles.test.ts).
    for (const spec of cars.filter((s) => !s.bike && !s.tracks)) {
      const world = flatWorld();
      const car = launched(spec, 10, world);
      let rear = 0,
        slip = 0;
      car.controls = { ...idle, steer: 1, throttle: 1 };
      for (let t = 0; t < 1.5; t += dt) {
        car.step(dt, world);
        rear += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
        const v = car.body.velocity;
        slip = Math.max(slip, Math.abs(Math.atan2(v.dot(car.body.right), Math.max(1, v.dot(car.body.forward)))));
      }
      if (!powerSlides(spec)) {
        expect(rear, `${spec.name}: tail stays put`).toBeLessThan(0.05);
        continue;
      }
      expect(rear, `${spec.name}: tail out`).toBeGreaterThan(0.2);
      expect(slip, `${spec.name}: sideways`).toBeGreaterThan(10 * (Math.PI / 180));
      // Lift and straighten: caught, not spun.
      car.controls = { ...idle };
      for (let t = 0; t < 2; t += dt) car.step(dt, world);
      const v = car.body.velocity;
      if (v.length() > 2) expect(Math.abs(Math.atan2(v.dot(car.body.right), v.dot(car.body.forward))), `${spec.name}: caught`).toBeLessThan(6 * (Math.PI / 180));
      expect(Math.abs(car.body.angular.y), `${spec.name}: caught`).toBeLessThan(10 * (Math.PI / 180));
    }
  });

  it('steers the front wheels about one turning center (Ackermann), the inside one more', () => {
    const world = flatWorld();
    const car = launched(specs.sedan, 2, world);
    drive(car, world, 0.5, { steer: 1 });
    const [left, right] = car.wheels.filter((w) => w.front);
    // Turning right, the right wheel is inside and turns further.
    expect(right.steer).toBeGreaterThan(left.steer + 2 * (Math.PI / 180));
    // Both point square to lines from the same center, beside the rear axle.
    const L = specs.sedan.wheelbase;
    const centerX = (x: number, steer: number) => x + L / Math.tan(steer);
    expect(centerX(left.rest.x, left.steer)).toBeCloseTo(centerX(right.rest.x, right.steer), 3);
  });

  it.each(cars.filter((s) => !powerSlides(s) && !s.tracks).map((s) => [s.name, s] as const))('%s pulls away at full lock and full throttle with at most a chirp from the front', (_, spec) => {
    const world = flatWorld();
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.controls = { ...idle, steer: 1, throttle: 1 };
    let front = 0,
      rear = 0;
    for (let t = 0; t < 3; t += dt) {
      car.step(dt, world);
      front += car.wheels.filter((w) => w.skidding && w.front).length * dt;
      rear += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
    }
    expect(front).toBeLessThan(1);
    expect(rear).toBeLessThan(0.05);
  });

  it('a hard turn at full throttle still slides with the handbrake', () => {
    const world = flatWorld();
    const car = launched(specs.police, 15, world);
    let skid = false;
    car.controls = { ...idle, steer: 1, throttle: 1, handbrake: true };
    for (let t = 0; t < 1; t += dt) {
      car.step(dt, world);
      if (car.wheels.some((w) => w.skidding)) skid = true;
    }
    expect(skid).toBe(true);
  });
});

/**
 * Full steering and full throttle for 3 s with the speed held at `speed`: the sideways pull in
 * g over the last second, and how long the rear tires skidded.
 */
function onPower(spec: CarSpec, speed: number, surface: Surface = 'pavement') {
  const world = flatWorld({ surface });
  const car = launched(spec, speed, world);
  let g = 0,
    n = 0,
    rear = 0;
  car.controls = { ...idle, steer: 1, throttle: 1 };
  for (let t = 0; t < 3; t += dt) {
    car.step(dt, world);
    car.body.velocity = car.body.velocity.scale(speed / car.body.velocity.length());
    rear += car.wheels.filter((w) => w.skidding && !w.front).length * dt;
    if (t > 2) {
      g += (Math.abs(car.body.angular.y) * speed) / gravity;
      n++;
    }
  }
  return { g: g / n, rear };
}

describe('drivetrains', () => {
  // One car three ways, so only the drivetrain differs.
  const sedanWith = (drive: CarSpec['drive']) => ({ ...specs.sedan, drive }) as CarSpec;

  it('makes front drive run a little wide on the throttle, rear drive tuck in, and all-wheel drive neutral', () => {
    for (const speed of [15, 25]) {
      const [front, all, rear] = (['front', 'all', 'rear'] as const).map((d) => onPower(sedanWith(d), speed));
      expect(front.g, `${speed} m/s: front drive understeers`).toBeLessThan(all.g - 0.02);
      expect(rear.g, `${speed} m/s: rear drive oversteers`).toBeGreaterThan(all.g + 0.01);
      // Slightly: still within 10% of neutral, and the tail never lets go.
      for (const r of [front, rear]) expect(Math.abs(r.g - all.g) / all.g).toBeLessThan(0.1);
      for (const r of [front, all, rear]) expect(r.rear).toBeLessThan(0.05);
    }
  });

  it('grips better on dirt and grass with all-wheel drive', () => {
    for (const [surface, speed] of [
      ['dirt', 10],
      ['dirt', 15],
      ['grass', 12],
    ] as const) {
      const [front, all, rear] = (['front', 'all', 'rear'] as const).map((d) => onPower(sedanWith(d), speed, surface).g);
      expect(all, `${surface} at ${speed} m/s`).toBeGreaterThan(Math.max(front, rear) + 0.1);
    }
  });

  it('climbs a steep dirt hill with all-wheel drive that two-wheel drive struggles up', () => {
    // Meters up the hill after 6 s of full throttle from a stop.
    const climbed = (layout: CarSpec['drive']) => {
      const world = flatWorld({ slope: 0.35, surface: 'dirt' });
      const car = new Car(sedanWith(layout));
      car.place(world, 0, 0, 0);
      car.body.wake();
      drive(car, world, 6, { throttle: 1 });
      return -car.body.position.z;
    };
    const all = climbed('all');
    expect(all).toBeGreaterThan(2 * climbed('front'));
    expect(all).toBeGreaterThan(2 * climbed('rear'));
  });
});

describe('reverse', () => {
  it.each(cars.filter((s) => !s.bike && s.style !== 'transporter').map((s) => [s.name, s] as const))('%s backs up briskly to about 20 mph', (_, spec) => {
    const world = flatWorld();
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    drive(car, world, 2, { throttle: -1 });
    // Quicker than the old 6 m/s crawl within two seconds…
    expect(-car.speed).toBeGreaterThan(6);
    drive(car, world, 6, { throttle: -1 });
    // …and topping out at reverse's limit.
    expect(-car.speed).toBeGreaterThan(reverse.top - 1);
    expect(-car.speed).toBeLessThan(reverse.top + 0.3);
  });
});

describe('hills, walls and other cars', () => {
  it.each(cars.map((s) => [s.name, s] as const))('%s climbs a 25%% grade from a stop', (_, spec) => {
    const world = flatWorld({ slope: 0.25 });
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    drive(car, world, 6, { throttle: 1 });
    expect(car.body.position.z).toBeLessThan(-10);
  });

  it('stops at a wall without passing through it', () => {
    const world = flatWorld({ boxes: [[-10, -20, 10, -15, 8]] });
    const car = launched(specs.hatchback, 10, world);
    let deepest = Infinity;
    for (let t = 0; t < 4; t += dt) {
      car.controls = { ...idle, throttle: 0.3 };
      car.step(dt, world);
      deepest = Math.min(deepest, car.body.position.z - specs.hatchback.length / 2);
    }
    expect(deepest).toBeGreaterThan(-15.35);
    expect(car.speed).toBeLessThan(2);
  });

  it('pushes a parked car it runs into', () => {
    const world = flatWorld();
    const parked = new Car(specs.compact);
    parked.place(world, 0, -12, 0);
    const start = parked.body.position.clone();
    const car = launched(specs.suv, 8, world);
    for (let t = 0; t < 3; t += dt) {
      car.controls = idle;
      car.step(dt, world);
      parked.step(dt, world);
      Car.collide(car, parked);
    }
    expect(parked.body.position.sub(start).length()).toBeGreaterThan(0.5);
    expect(car.body.position.z).toBeGreaterThan(parked.body.position.z);
  });

  it('shares a crash by mass: a fire engine barely slows and throws the car it hits (finding 4.17)', () => {
    const world = flatWorld();
    const sedan = new Car(specs.sedan);
    sedan.place(world, 0, -14, 0);
    sedan.body.wake();
    const engine = launched(specs.fireEngine, 15, world);
    let engineHit = 0,
      sedanHit = 0;
    for (let t = 0; t < 1; t += dt) {
      engine.controls = idle;
      sedan.controls = idle;
      engine.step(dt, world);
      sedan.step(dt, world);
      Car.collide(engine, sedan);
      engineHit = Math.max(engineHit, engine.impact);
      sedanHit = Math.max(sedanHit, sedan.impact);
    }
    // About a tenth of the closing speed for 15 t, nine tenths for 1.5 t.
    expect(engine.speed).toBeGreaterThan(12.5);
    expect(-sedan.body.velocity.z).toBeGreaterThan(engine.speed);
    expect(engineHit).toBeLessThan(2.5);
    expect(sedanHit).toBeGreaterThan(12);
  });

  it('gives two equal cars meeting head on half the closing speed each, as a wall at their own speed', () => {
    const world = flatWorld();
    const a = launched(specs.compact, 10, world);
    const b = new Car(specs.compact);
    b.place(world, 0, -12, Math.PI);
    b.body.wake();
    b.body.velocity = new V3(0, 0, 10);
    let hitA = 0,
      hitB = 0;
    for (let t = 0; t < 0.6; t += dt) {
      a.step(dt, world);
      b.step(dt, world);
      Car.collide(a, b);
      hitA = Math.max(hitA, a.impact);
      hitB = Math.max(hitB, b.impact);
    }
    expect(hitA).toBeGreaterThan(8.5);
    expect(hitA).toBeLessThan(11.5);
    expect(hitB).toBeCloseTo(hitA, 0);
  });

  it('backs out of a wall by as far as it went in, not once for each circle touching (finding 4.10)', () => {
    const world = flatWorld({ boxes: [[-10, -20, 10, -15, 8]] });
    const car = new Car(specs.maluch);
    car.place(world, 0, 0, 0);
    const front = () => Math.min(...car.footprint().map((c) => c.z - c.radius));
    // Nose 30 cm into the wall, three circles across it.
    car.body.position = car.body.position.add(new V3(0, 0, -15.3 - front()));
    car.body.wake();
    const before = car.body.position.z;
    car.step(dt, world);
    expect(car.body.position.z - before).toBeCloseTo(0.3, 1);
    expect(front()).toBeGreaterThan(-15.05);
  });

  it('backs out of another car by as far as they overlap', () => {
    const world = flatWorld();
    const a = new Car(specs.compact);
    const b = new Car(specs.compact);
    a.place(world, 0, 0, 0);
    b.place(world, specs.compact.width - 0.3, 0, 0);
    const gap = () => b.body.position.x - a.body.position.x;
    const start = gap();
    Car.collide(a, b);
    expect(gap() - start).toBeCloseTo(0.3, 1);
  });

  it('slides along traffic going its way without being braked by it (finding 4.11)', () => {
    const world = flatWorld();
    const car = launched(specs.compact, 15, world);
    // Drifting 2 m/s sideways into a car alongside doing the same 15 m/s.
    car.body.velocity = new V3(2, 0, -15);
    const side = Math.max(...car.footprint().map((c) => c.x + c.radius));
    const box = {
      circles: car.footprint().map((c) => ({ ...c, x: side + c.radius - 0.1 + (c.x - car.body.position.x) })),
      velocity: new V3(0, 0, -15),
    };
    expect(Car.collide(car, box)).toBeGreaterThan(1);
    // Pushed off sideways, still going 15 m/s forward (within 1%: the footprint's circles differ
    // in size, so the push between unlike pairs isn't purely sideways).
    expect(car.body.velocity.x).toBeLessThan(0.5);
    expect(Math.abs(car.body.velocity.z + 15)).toBeLessThan(0.15);
  });

  it('floods its engine in deep water', () => {
    const world = flatWorld({ height: (_x, z) => (z < -20 ? -1.5 : 0), waterLevel: 0 });
    const car = launched(specs.compact, 10, world);
    drive(car, world, 6, { throttle: 1 });
    expect(car.flooded).toBe(true);
  });

  it('floods sunk on its roof, no wheel on the bottom', () => {
    const world = flatWorld({ height: () => -6, waterLevel: 0 });
    const car = new Car(specs.compact);
    car.place(world, 0, 0, 0);
    // Upside down 4.5 m under, its wheels in the water above it.
    car.body.position = new V3(0, -4.5, 0);
    car.body.orientation = Quat.fromYawPitchRoll(0, 0, Math.PI);
    car.body.velocity = new V3(0, 0, 0);
    car.body.wake();
    drive(car, world, 0.5, {});
    expect(car.wheels.some((w) => w.contact)).toBe(false);
    expect(car.flooded).toBe(true);
  });
});

describe('engine damage', () => {
  it('accelerates less with a weakened engine and not at all when wrecked', () => {
    const world = flatWorld();
    // Speed gained from 12 m/s, where engine power (not grip) limits the pull.
    const gain = (power: number) => {
      const car = launched(specs.sedan, 12, world);
      car.power = power;
      drive(car, world, 3, { throttle: 1 });
      return car.speed - 12;
    };
    const full = gain(1),
      weak = gain(0.6),
      dead = gain(0);
    expect(weak).toBeLessThan(full * 0.8);
    expect(weak).toBeGreaterThan(0);
    expect(dead).toBeLessThan(0);
  });
});

describe('bumpy roads', () => {
  const small = ['compact', 'coupe', 'sport', 'maluch'] as const;
  const trucks = ['pickup', 'offroad', 'suv'] as const;
  /** Six seconds over the ground; `hold` keeps every car at the same speed (as a driver would), rather than at one throttle. */
  function ride(spec: CarSpec, height: (x: number, z: number) => number, speed: number, hold = false) {
    const world = flatWorld({ height, surface: 'dirt' });
    const car = launched(spec, speed, world);
    let contact = 0,
      rock = 0,
      air = 0,
      n = 0;
    car.controls = { ...idle, throttle: 0.45 };
    for (let t = 0; t < 6; t += dt) {
      if (hold) {
        const v = car.body.velocity.dot(car.body.forward);
        car.controls = { ...idle, throttle: Math.max(0, Math.min(1, (speed - v) * 0.5)), brake: v > speed + 1 ? 0.3 : 0 };
      }
      car.step(dt, world);
      n++;
      const c = car.wheels.filter((w) => w.contact).length;
      contact += c / 4;
      if (c === 0) air++;
      rock += car.body.angular.x ** 2 + car.body.angular.z ** 2;
    }
    return { contact: contact / n, rock: Math.sqrt(rock / n), air: air / n };
  }

  it('keeps trucks and the SUV planted and calm over small bumps', () => {
    const bumps = (x: number, z: number) => 0.07 * Math.sin(z * 2.1) * Math.sin(x * 1.3 + z * 0.7) + 0.05 * Math.sin(z * 0.9 + x * 2.3);
    const calmest = Math.min(...small.map((s) => ride(specs[s] as CarSpec, bumps, 15).rock));
    for (const style of trucks) {
      const r = ride(specs[style] as CarSpec, bumps, 15);
      expect(r.contact).toBeGreaterThan(0.97);
      expect(r.rock).toBeLessThan(calmest * 0.7);
    }
  });

  it('keeps their wheels down over a rutted fire road, with firmer shocks than a car', () => {
    const ruts = (x: number, z: number) => 0.25 * Math.sin(z * 0.55) + 0.12 * Math.sin(z * 1.1 + x * 0.6);
    // Held at the same 14 m/s: at one throttle the cars slow over the ruts and the big engines don't.
    const compact = ride(specs.compact as CarSpec, ruts, 14, true);
    for (const style of trucks) {
      const spec = specs[style] as CarSpec;
      expect(spec.damping).toBeGreaterThan((specs.compact as CarSpec).damping);
      expect(ride(spec, ruts, 14, true).air).toBeLessThan(compact.air);
    }
  });
});

describe('trucks', () => {
  const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !s.bike && s.style !== 'snowmobile');
  const trucks = [specs.offroad, specs.pickup, specs.suv] as CarSpec[];
  // Among the town's cars: the military's Humvee and tank, the buses, semi and snowplow are built bigger still.
  const town = cars.filter((c) => !c.turret && c.style !== 'bus' && c.style !== 'schoolBus' && c.style !== 'plow' && c.style !== 'tractor' && c.style !== 'transporter');
  it('the off-roader, trail pickup and SUV ride on the biggest wheels', () => {
    // Their real tires (specs/50-vehicle-silhouettes.md#closer-fit); only the Webcar's buggy wheels
    // are as big as the Explorer's. The RS Tron's racing tires are bigger still (tests/unit/rs-tron.test.ts).
    const others = town.filter((c) => !trucks.includes(c) && c.style !== 'webcar' && c.style !== 'rstron');
    for (const t of trucks) for (const c of others) expect(t.wheelRadius).toBeGreaterThan(c.wheelRadius);
    expect(specs.offroad.wheelRadius).toBeCloseTo(0.4, 6);
    expect(specs.pickup.wheelRadius).toBeCloseTo(0.41, 6);
    expect(specs.suv.wheelRadius).toBeCloseTo(0.3755, 6);
  });
  it('the off-roader and trail pickup have the longest suspension travel, bar the RS Tron', () => {
    for (const t of [specs.offroad, specs.pickup] as CarSpec[]) {
      expect(t.travel).toBeGreaterThanOrEqual(0.32);
      // Bar the RS Tron's racing suspension (tests/unit/rs-tron.test.ts).
      for (const c of town) if (c !== specs.offroad && c !== specs.pickup && c !== specs.rstron) expect(t.travel).toBeGreaterThan(c.travel + 0.05);
    }
  });
});

describe('drawn wheels', () => {
  it('keeps each wheel center on its strut under the body, however short the last step', () => {
    // The frame's physics ends with a leftover step of any length; a wheel center found before
    // the body moved would trail its strut by speed × step (25 cm at 30 m/s), a different
    // amount every frame, so the drawn wheels would wobble and slide into the arches.
    const world = flatWorld();
    const car = launched(specs.suv as CarSpec, 30, world);
    car.controls = { ...idle, throttle: 0.5, steer: 0.3 };
    for (const h of [dt, dt, 0.0013, dt, 0.006, 0.0002, dt]) {
      car.step(h, world);
      for (const w of car.wheels) {
        const local = car.body.orientation.unrotate(w.center.sub(car.body.position));
        expect(Math.abs(local.x - w.rest.x)).toBeLessThan(1e-6);
        expect(Math.abs(local.z - w.rest.z)).toBeLessThan(1e-6);
        expect(Math.abs(local.y - (w.rest.y + w.rise))).toBeLessThan(1e-6);
      }
    }
  });

  it('reports how far each wheel rides up from rest and how fast it turns', () => {
    const world = flatWorld();
    const car = new Car(specs.sedan as CarSpec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    drive(car, world, 2);
    for (const w of car.wheels) expect(Math.abs(w.rise)).toBeLessThan(0.01);
    // Dropped from 30 cm, every wheel hangs below rest in the air and then rides up on landing.
    car.body.position = car.body.position.add(new V3(0, 0.3, 0));
    car.body.wake();
    car.step(dt, world);
    for (const w of car.wheels) expect(w.rise).toBeLessThan(-0.02);
    let most = 0;
    for (let t = 0; t < 1; t += dt) {
      car.step(dt, world);
      most = Math.max(most, ...car.wheels.map((w) => w.rise));
    }
    expect(most).toBeGreaterThan(0.02);
    // Rolling at 20 m/s each tire turns at speed / radius; the handbrake stops the rear ones.
    const rolling = launched(specs.sedan as CarSpec, 20, world);
    drive(rolling, world, 0.5);
    for (const w of rolling.wheels) expect(w.rate).toBeCloseTo(rolling.speed / w.radius, 0);
    drive(rolling, world, 0.3, { handbrake: true });
    for (const w of rolling.wheels.filter((w) => !w.front)) expect(w.rate).toBe(0);
  });
});

describe('physics substeps', () => {
  it('splits every game step into equal substeps of at most 1/120 s, with no sliver left over', () => {
    // A 1.7 ms remainder made the suspension's damper (a rate over the step) spike, and the trail
    // pickup chattered in place at the trailhead on 75 and 100 Hz screens.
    const game = testGame();
    game.resume();
    game.interact();
    const car = game.car!;
    const steps: number[] = [];
    const step = car.step.bind(car);
    vi.spyOn(car, 'step').mockImplementation((h, world) => (steps.push(h), step(h, world)));
    for (const dt of [1 / 144, 1 / 100, 1 / 75, 1 / 60, 0.0175, 1 / 50]) {
      steps.length = 0;
      game.step(dt, new Set());
      expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(dt, 12);
      for (const h of steps) {
        expect(h, `at ${dt}`).toBeCloseTo(steps[0], 12);
        expect(h).toBeLessThanOrEqual(1 / 120 + 1e-12);
      }
    }
  });
});

// The story's goo on the Old Railroad Grade (specs/22-story.md#the-climb).
describe('something slippery lying on the road', () => {
  it('cuts each tire to its share of the grip, and a car on it stops far later', () => {
    const goo = flatWorld({ gripAt: (x) => (x < 1000 ? 0.25 : 1) });
    const sedan = cars.find((s) => s.style === 'sedan') ?? cars[0];
    const stop = (world: PhysicsWorld) => {
      const car = launched(sedan, 15, world);
      const start = car.body.position.z;
      drive(car, world, 0.2);
      if (world === goo) for (const w of car.wheels) expect(w.surfaceGrip).toBeCloseTo(surfaceGrip.pavement * 0.25, 5);
      drive(car, world, 12, { brake: 1 });
      return start - car.body.position.z;
    };
    expect(stop(goo)).toBeGreaterThan(stop(flatWorld()) * 2);
  });
});
