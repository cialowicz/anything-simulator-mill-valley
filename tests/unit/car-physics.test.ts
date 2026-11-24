import { describe, expect, it } from 'vitest';
import { Car, type CarControls } from '../../src/physics/car';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { gravity } from '../../src/physics/rigid-body';
import { V3 } from '../../src/physics/math';

const dt = 1 / 120;
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car');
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
  it('caps cornering near the tire grip and slides past it', () => {
    const world = flatWorld();
    const car = launched(specs.sedan, 25, world);
    car.controls = { ...idle, steer: 1, throttle: 0.4 };
    let peak = 0,
      slid = false;
    for (let t = 0; t < 2; t += dt) {
      const before = car.body.velocity;
      car.step(dt, world);
      const accel = car.body.velocity.sub(before).scale(1 / dt);
      const lateral = Math.abs(accel.dot(car.body.right));
      if (t > 0.3) peak = Math.max(peak, lateral);
      if (car.wheels.some((w) => w.skidding)) slid = true;
    }
    expect(peak).toBeLessThan(specs.sedan.grip * gravity * 1.25);
    expect(peak).toBeGreaterThan(5);
    expect(slid).toBe(true);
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

  it('floods its engine in deep water', () => {
    const world = flatWorld({ height: (_x, z) => (z < -20 ? -1.5 : 0), waterLevel: 0 });
    const car = launched(specs.compact, 10, world);
    drive(car, world, 6, { throttle: 1 });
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
  function ride(spec: CarSpec, height: (x: number, z: number) => number, speed: number) {
    const world = flatWorld({ height, surface: 'dirt' });
    const car = launched(spec, speed, world);
    let contact = 0,
      rock = 0,
      air = 0,
      n = 0;
    car.controls = { ...idle, throttle: 0.45 };
    for (let t = 0; t < 6; t += dt) {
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
    const compact = ride(specs.compact as CarSpec, ruts, 14);
    for (const style of trucks) {
      const spec = specs[style] as CarSpec;
      expect(spec.damping).toBeGreaterThan((specs.compact as CarSpec).damping);
      expect(ride(spec, ruts, 14).air).toBeLessThan(compact.air);
    }
  });
});
