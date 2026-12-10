import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { bikeStyles, boardVerbs, leanAngle, specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Animator, type Motion } from '../../src/gameplay/animation';
import { bikeModel } from '../../src/world/models';

const dt = 1 / 120;
const bikes = bikeStyles.map((s) => specs[s] as CarSpec);
const ride = (spec: CarSpec, seconds: number, controls: Partial<Car['controls']>, world = flatWorld(), speed = 0) => {
  const bike = new Car(spec);
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  if (speed) bike.body.velocity = new V3(0, 0, -speed);
  bike.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, ...controls };
  let minUp = 1;
  for (let t = 0; t < seconds; t += dt) {
    bike.step(dt, world);
    minUp = Math.min(minUp, bike.body.up.y);
  }
  return { bike, minUp };
};

describe('bikes', () => {
  it('has three bicycles and four motorcycles', () => {
    expect(bikes.filter((b) => b.bike === 'bicycle').map((b) => b.style)).toEqual(['bmx', 'roadBike', 'mountainBike']);
    expect(bikes.filter((b) => b.bike === 'motorcycle').map((b) => b.style)).toEqual(['scooter', 'dirtBike', 'sportBike', 'cruiser']);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s stays upright parked and at full lock', (_, spec) => {
    expect(ride(spec, 2, { brake: 1 }).minUp).toBeGreaterThan(0.99);
    const { minUp } = ride(spec, 5, { throttle: 0.3, steer: 1 }, flatWorld(), 10);
    expect(minUp).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s pulls away and brakes hard without flipping', (_, spec) => {
    const go = ride(spec, 4, { throttle: 1 });
    expect(go.minUp).toBeGreaterThan(0.95);
    expect(go.bike.speed).toBeGreaterThan(3);
    const stop = ride(spec, 4, { brake: 1 }, flatWorld(), Math.min(spec.topSpeed, 20));
    expect(stop.minUp).toBeGreaterThan(0.95);
    expect(Math.abs(stop.bike.speed)).toBeLessThan(0.5);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s tops out near its top speed', (_, spec) => {
    const { bike } = ride(spec, 40, { throttle: 1 }, flatWorld(), spec.topSpeed * 0.7);
    expect(bike.speed).toBeGreaterThan(spec.topSpeed * 0.85);
    expect(bike.speed).toBeLessThan(spec.topSpeed * 1.15);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s left across a slope rests square to it and falls asleep, with nothing left spinning', (_, spec) => {
    const world = flatWorld({ slope: 0.3 });
    const bike = new Car(spec);
    // Facing along the slope's contour, so the ground falls away to one side.
    bike.place(world, 0, 0, Math.PI / 2);
    // Parked square to the slope on all its wheels, like a car, and it stays that way when it
    // wakes: no swinging upright from a standstill.
    const parked = bike.body.up;
    bike.body.wake();
    for (let t = 0; t < 4; t += dt) {
      bike.step(dt, world);
      expect(bike.body.up.dot(parked)).toBeGreaterThan(Math.cos(1 * (Math.PI / 180)));
    }
    expect(bike.body.angular.length()).toBeLessThan(0.06);
    expect(bike.body.sleeping).toBe(true);
  });

  it('pulls harder in mud with knobby tires', () => {
    const dirt = flatWorld({ surface: 'mud' });
    const gain = (style: string) => ride(specs[style as 'bmx'] as CarSpec, 2, { throttle: 1 }, dirt).bike.speed;
    expect(gain('mountainBike')).toBeGreaterThan(gain('roadBike'));
    expect(gain('dirtBike')).toBeGreaterThan(gain('sportBike'));
  });

  it('launches, stops and corners the sport bike like a real one: 0–100 km/h under 3.2 s, 100–0 in under 38 m, 1.04 g', () => {
    const spec = specs.sportBike as CarSpec;
    const world = flatWorld();
    const dt = 1 / 120;
    let bike = new Car(spec);
    bike.place(world, 0, 0, 0);
    bike.body.wake();
    bike.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    let t = 0;
    for (; t < 10 && bike.speed < 27.78; t += dt) {
      bike.step(dt, world);
      expect(bike.body.up.y, 'stays upright').toBeGreaterThan(0.98);
    }
    expect(t).toBeLessThan(3.2);
    bike = new Car(spec);
    bike.place(world, 0, 0, 0);
    bike.body.wake();
    bike.body.velocity = new V3(0, 0, -27.78);
    bike.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
    for (let s = 0; s < 10 && bike.speed > 0.2; s += dt) {
      bike.step(dt, world);
      expect(bike.body.up.y, 'stays upright').toBeGreaterThan(0.98);
    }
    expect(Math.abs(bike.body.position.z)).toBeLessThan(38);
    expect(spec.cornering).toBe(1.04);
  });

  it('leans into turns, never past 52°', () => {
    expect(leanAngle(10, 0)).toBe(0);
    // Turning left (positive yaw rate) leans left (positive roll toward -x).
    expect(leanAngle(10, 0.5)).toBeGreaterThan(0.3);
    expect(leanAngle(10, -0.5)).toBeLessThan(-0.3);
    expect(Math.abs(leanAngle(60, 3))).toBeLessThanOrEqual((52 * Math.PI) / 180 + 1e-9);
    // The sport bike at its 1.04 g leans about 46°.
    expect((leanAngle(20, (1.04 * 9.81) / 20) * 180) / Math.PI).toBeGreaterThan(45.5);
  });

  it.each(bikes.map((b) => [b.style, b] as const))('%s model has two wheels in line at its wheelbase', (_, spec) => {
    const model = bikeModel(spec);
    expect(model.wheels).toHaveLength(2);
    const [front, rear] = model.wheels;
    expect(front.position[0]).toBeCloseTo(0, 6);
    expect(rear.position[0]).toBeCloseTo(0, 6);
    expect(rear.position[2] - front.position[2]).toBeCloseTo(spec.wheelbase, 3);
    expect(front.position[1]).toBeCloseTo(spec.wheelRadius, 3);
    expect(model.body.triangleCount).toBeLessThan(1200);
    expect(model.seat[1]).toBeGreaterThan(spec.wheelRadius);
  });
});

describe('riding pose', () => {
  const still: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.62 };
  const pose = (riding: Motion['riding'], seconds = 1) => {
    const a = new Animator();
    const out = [];
    for (let t = 0; t < seconds; t += 1 / 60) out.push(a.update(1 / 60, { ...still, riding }));
    return out;
  };

  it('sits with bent hips and knees, and pedals in opposite phase', () => {
    const poses = pose({ posture: 'bicycle', pedal: 6 });
    for (const p of poses) {
      expect(p.joints.leftThigh[0]).toBeGreaterThan(30);
      expect(p.joints.leftShin[0]).toBeLessThan(-20);
    }
    const left = poses.map((p) => p.joints.leftThigh[0]);
    expect(Math.max(...left) - Math.min(...left)).toBeGreaterThan(20);
    for (const p of poses.slice(10)) expect(Math.abs(p.joints.leftThigh[0] - 70 + (p.joints.rightThigh[0] - 70))).toBeLessThan(2);
    // Coasting: legs still.
    const coast = pose({ posture: 'bicycle', pedal: 0 }).map((p) => p.joints.leftThigh[0]);
    expect(Math.max(...coast) - Math.min(...coast)).toBeLessThan(1);
  });

  it('puts the cruiser rider’s feet forward and tucks the sport bike rider', () => {
    const cruiser = pose({ posture: 'cruiser', pedal: 0 }).at(-1)!;
    const sport = pose({ posture: 'sport', pedal: 0 }).at(-1)!;
    expect(cruiser.joints.leftThigh[0]).toBeGreaterThan(sport.joints.leftThigh[0] - 5);
    expect(cruiser.joints.leftShin[0]).toBeGreaterThan(sport.joints.leftShin[0]);
    expect(sport.joints.torso[0]).toBeLessThan(cruiser.joints.torso[0] - 20);
  });
});

describe('the prompt to get on', () => {
  it('rides and gets off every two-wheeler, and enters and exits anything else', () => {
    const all = Object.values(specs);
    const twoWheelers = all.filter((s) => s.kind === 'car' && s.bike);
    expect(twoWheelers.length).toBeGreaterThanOrEqual(7);
    for (const s of twoWheelers) expect(boardVerbs(s), s.name).toEqual({ on: 'Ride', off: 'Get off' });
    for (const s of all.filter((s) => !(s.kind === 'car' && s.bike))) expect(boardVerbs(s), s.name).toEqual({ on: 'Enter', off: 'Exit' });
    expect(boardVerbs(specs.mountainBike).on).toBe('Ride');
    expect(boardVerbs(specs.cruiser).on).toBe('Ride');
    expect(boardVerbs(specs.sedan).on).toBe('Enter');
  });
});
