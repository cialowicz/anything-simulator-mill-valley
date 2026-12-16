import { describe, expect, it } from 'vitest';
import { Vehicle } from '../../src/physics/vehicle';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
import { specs } from '../../src/gameplay/vehicles';
import { carModel } from '../../src/world/models/vehicles';
import { sanitizeCar } from '../../src/gameplay/your-car';
import { poseFootprint } from '../../src/gameplay/town';
import { mirrorOffset } from '../../src/physics/trailer';
import { hold, testGame } from './helpers';

const dt = 1 / 120;
function truck(slope = 0) {
  const world = flatWorld({ slope });
  const car = new Car(specs.transporter);
  car.place(world, 0, 0, 0);
  car.driven = true;
  car.body.wake();
  function drive(seconds: number, throttle: number, steer = 0, brake = 0) {
    car.controls = { steer, throttle, brake, handbrake: false };
    for (let i = 0; i < seconds / dt; i++) car.step(dt, world);
  }
  return { car, drive, world };
}

describe('team transporter', () => {
  it('has two steering tires and four dual-tire axles, and can be selected as a personal vehicle', () => {
    const model = carModel(specs.transporter);
    expect(model.wheels.filter(w => w.steer)).toHaveLength(2);
    expect(model.wheels).toHaveLength(10);
    expect(model.trailer!.wheels).toHaveLength(8);
    expect(new Set(model.trailer!.wheels.map(w => w.position[2])).size).toBe(2);
    expect(sanitizeCar({ model: 'transporter' })).toEqual({ model: 'transporter' });
  });
  it('tracks inside a bend, stays coupled and straightens on the exit', () => {
    const { car, drive } = truck();
    drive(14, 0.5);
    expect(car.body.position.z).toBeLessThan(-100);
    drive(4, 0.15, 0.85);
    const trailer = car.trailer!;
    expect(Math.abs(trailer.angle)).toBeGreaterThan(0.15);
    expect(trailer.hitch.sub(car.toWorld(new V3(0, 1.2, 2.25))).length()).toBeLessThan(0.1);
    const start = car.body.position;
    for (let i = 0; i < 1000 && start.sub(car.body.position).length() < 55; i++) drive(dt, 0.55);
    expect(Math.abs(trailer.angle)).toBeLessThan(3 * Math.PI / 180);
  });
  it('backs into a turn and resets both units on placement', () => {
    const { car, drive, world } = truck();
    drive(5, -0.5, 0.75);
    expect(car.speed).toBeLessThan(-1);
    expect(Math.abs(car.trailer!.angle)).toBeGreaterThan(0.12);
    drive(5, -0.5, 1);
    expect(Math.abs(car.trailer!.angle)).toBeLessThan(1.4);
    car.place(world, 0, 0, 0);
    expect(car.trailer!.angle).toBe(0);
    expect(Math.max(...car.footprint().map(c => c.z + c.radius))).toBeGreaterThan(16);
  });
  it('pulls away uphill and follows the grade at the trailer wheels', () => {
    const { car, drive, world } = truck(0.08);
    drive(4, 1);
    expect(car.speed).toBeGreaterThan(3);
    const axle = car.trailer!.axle;
    expect(axle.y - world.ground(axle.x, axle.z, axle.y).y).toBeCloseTo(0.52, 1);
  });
  it('stops the trailer against a wall when reversing', () => {
    const { car } = truck();
    const world = flatWorld({ boxes: [[-8, 23, 8, 25, 6]] });
    car.controls.throttle = -1;
    let impact = 0;
    for (let i = 0; i < 450; i++) {
      car.step(dt, world);
      impact = Math.max(impact, car.impact);
    }
    expect(impact).toBeGreaterThan(1);
    expect(Math.max(...car.footprint().map(c => c.z + c.radius))).toBeLessThan(23.02);
  });
});

describe('room for the whole rig', () => {
  function town() {
    const game = testGame({}, [
      { id: 'transporter', model: 'transporter', x: 2.5, z: 0, yaw: 0 },
      { id: 'pickup', model: 'pickup', x: 40, z: 0, yaw: 0 },
    ]);
    game.resume();
    game.interact();
    expect(game.mode).toBe('transporter');
    return game;
  }
  it('waits to reset while another vehicle is parked under the returning trailer', () => {
    const game = town();
    hold(game, ['KeyW'], 6);
    const pickup = game.vehicles[1].physics;
    pickup.place(game.world, 2.5, 14, 0);
    game.reset();
    expect(game.active.z).toBeLessThan(-10);
    pickup.place(game.world, 40, 0, 0);
    game.reset();
    expect(game.active.z).toBeCloseTo(0);
    expect(game.car!.trailer!.angle).toBe(0);
  });
  it('collides with a vehicle beyond the reach of the tractor', () => {
    const game = town();
    const pickup = game.vehicles[1].physics;
    pickup.place(game.world, 2.5, 22, 0);
    hold(game, ['KeyS'], 3);
    expect(pickup.body.position.z).toBeGreaterThan(22.01);
  });
  it('places the remote tail on the same side of the corner', () => {
    const { car } = truck();
    car.trailer!.restore([0.7, 0, 0]);
    const circles = poseFootprint('transporter', 0, 0, 0, 0, [0.7, 0, 0]);
    expect(circles.slice(-1)[0].x).toBeCloseTo(car.footprint().slice(-1)[0].x);
    expect(circles.slice(-1)[0].x).toBeGreaterThan(7);
  });
  it('looks back from outside the box on either side without moving the forward view', () => {
    expect(mirrorOffset(0, -0.52)).toBe(0);
    expect(mirrorOffset(2.9, -0.52) - 0.52).toBeLessThan(-1.5);
    expect(mirrorOffset(-2.9, -0.52) - 0.52).toBeGreaterThan(1.5);
  });
});

it('keeps backing speed low enough to park using the keyboard', () => {
  const { car, drive } = truck();
  drive(7, -1);
  expect(car.speed).toBeLessThan(-2);
  expect(car.speed).toBeGreaterThan(-4.6);
});

it('covers the corners of both rear doors during the tail swing', () => {
  const { car } = truck();
  for (const x of [-1.3, 1.3]) {
    const gap = car.footprint().map(c => Math.hypot(c.x - x, c.z - 16.95) - c.radius);
    expect(Math.min(...gap)).toBeLessThan(0.13);
  }
});

it('lets the front trailer axle ride up over a bump separately from the rear axle', () => {
  const { car, world } = truck();
  const flat = world.ground;
  world.ground = (x, z, y) => ({ ...flat(x,z,y), y: z > 12.3 && z < 12.7 ? 0.12 : 0 });
  car.trailer!.follow(world);
  expect(car.trailer!.rise[0]).toBeCloseTo(0.12, 2);
  expect(car.trailer!.rise[2]).toBeCloseTo(0, 2);
});

it('needs more road to stop from 72 km/h than a sports car', () => {
  const distance = (spec: typeof specs.transporter) => {
    const car = new Car(spec);
    const world = flatWorld();
    car.place(world, 0, 0, 0);
    car.driven = true;
    car.body.wake();
    car.controls.throttle = 1;
    for (let i = 0; i < 3600 && car.speed < 20; i++) car.step(dt, world);
    expect(car.speed).toBeGreaterThanOrEqual(20);
    const start = car.body.position.z;
    car.controls.throttle = 0;
    car.controls.brake = 1;
    for (let i = 0; i < 1500 && car.speed > 0.2; i++) car.step(dt, world);
    expect(car.speed).toBeLessThanOrEqual(0.2);
    return start - car.body.position.z;
  };
  expect(distance(specs.transporter)).toBeGreaterThan(distance(specs.sport) + 2);
});

it('can reverse from five degrees off line and straighten inside a 4 m bay', () => {
  const { car, drive, world } = truck();
  car.place(world, 0, 0, -0.09);
  car.body.wake();
  // The mouth is 21 m behind the starting cab, centered 1.35 m to the left.
  let reach = 0;
  for (let i = 0; i < 2200; i++) {
    const angle = car.trailer!.angle;
    const heading = car.body.yaw + angle;
    // Steer to swing the trailer toward the bay, then chase it with the cab.
    const steer = Math.min(1, Math.max(-1, 2.5 * (angle + 2 * heading)));
    const stop = car.body.position.z >= 26;
    drive(dt, stop || car.speed < -2 ? 0 : -0.5, steer, stop ? 1 : 0);
    for (const c of car.footprint()) if (c.z + c.radius > 21)
      reach = Math.max(reach, Math.abs(c.x + 1.35) + c.radius);
    if (stop && car.speed > -0.1) break;
  }
  expect(reach).toBeLessThan(2);
  expect(Math.min(...car.footprint().map(c => c.z - c.radius))).toBeGreaterThan(21);
  expect(Math.abs(car.speed)).toBeLessThan(0.1);
  expect(Math.abs(car.trailer!.angle)).toBeLessThan(0.02);
});

// Side profile supplied with the design. Distances along the overall body,
// measured from the front bumper to the trailer doors in the 1440 px image.
it('matches the five axle stations and sleeper clearance of the supplied profile', () => {
  const model = carModel(specs.transporter);
  const pin = truck().car.trailer!.hitch.z;
  const box = model.trailer!;
  const nose = model.body.bounds().min[2];
  const length = pin + box.body.bounds().max[2] - nose;
  const stations = [...new Set([...model.wheels.map(w => w.position[2]), ...box.wheels.map(w => w.position[2] + pin)])];
  expect(stations).toHaveLength(5);
  const fraction = (z: number) => (z - nose) / length;
  const reference = (px: number) => (px - 38) / (1400 - 38);
  [111, 436, 522, 1122, 1196].forEach((px, i) => {
    expect(Math.abs(fraction(stations[i]) - reference(px))).toBeLessThan(0.01);
  });
  const rear = Math.max(...model.body.positions.filter((_, i, p) => i % 3 === 2 && p[i - 1] > 2));
  expect(Math.abs(fraction(rear) - reference(367))).toBeLessThan(0.01);
  expect(Math.abs(fraction(pin + box.body.bounds().min[2]) - reference(416))).toBeLessThan(0.01);
  expect(length / model.body.bounds().max[1]).toBeCloseTo(5.36, 1);
});

describe('the loaded rig under normal driving controls', () => {
  it('builds speed through 60 mph and reaches 70 within 20 seconds on the runway', () => {
    const { car, drive } = truck();
    // The normal controls apply a small amount of rolling brake even at full throttle.
    drive(13, 1, 0, 0.02);
    expect(car.speed * 2.23694).toBeLessThan(60);
    drive(3, 1, 0, 0.02);
    expect(car.speed * 2.23694).toBeGreaterThan(60);
    drive(4, 1, 0, 0.02);
    expect(car.speed * 2.23694).toBeGreaterThan(70);
    expect(-car.body.position.z).toBeLessThan(420);
  });

  it('holds the same line when parked on a cross-slope', () => {
    const { car, world } = truck();
    const flat = world.ground;
    world.ground = (x, z, y) => ({ ...flat(x, z, y), y: 0.06 * x });
    const trailer = car.trailer!;
    trailer.place(world);
    const axle = trailer.axle;
    for (let i = 0; i < 240; i++) trailer.follow(world);
    expect(trailer.axle.sub(axle).length()).toBeLessThan(0.005);
    expect(Math.abs(trailer.angle)).toBeLessThan(0.0001);
  });

  it('absorbs a one-sided pavement lip without snapping the box sideways', () => {
    const { car, world } = truck();
    const flat = world.ground;
    world.ground = (x, z, y) => ({ ...flat(x, z, y), y: x > 0 && z > 10 ? 0.14 : 0 });
    const trailer = car.trailer!;
    trailer.follow(world);
    expect(Math.abs(trailer.roll)).toBeLessThan(0.015);
    expect(trailer.rise[1]).toBeGreaterThan(0.09);
    for (let i = 0; i < 90; i++) trailer.follow(world);
    expect(trailer.roll).toBeCloseTo(Math.atan(0.07), 2);
    expect(Math.abs(trailer.angle)).toBeLessThan(0.001);
  });

  it('can hold a tight powered turn without folding the trailer against its stop', () => {
    const { car, drive } = truck();
    let peak = 0;
    for (let i = 0; i < 1200; i++) {
      drive(dt, car.speed < 5 ? 0.4 : 0, 1, 0.02);
      peak = Math.max(peak, Math.abs(car.trailer!.angle));
    }
    expect(peak).toBeLessThan(1.15);
    expect(peak).toBeGreaterThan(0.7);
  });
});

it.each([false, true])('transmits a side hit on the tail through the fifth wheel (reverse order %s)', (reverse) => {
  const { car, world } = truck();
  const sedan = new Car(specs.sedan);
  sedan.place(world, 3.16, 15.65, Math.PI / 2);
  sedan.body.velocity.x = -15;
  const closing = reverse ? Vehicle.collide(sedan, car) : Vehicle.collide(car, sedan);
  expect(closing).toBeGreaterThan(12);
  expect(car.impact).toBeLessThan(sedan.impact / 3);
  expect(Math.abs(car.body.angular.y)).toBeLessThan(0.5);
});

it('does not spin a parked rig when traffic runs into its tail', () => {
  const { car } = truck();
  car.driven = false;
  const hit = Vehicle.collide(car, { circles: [{ x: 2, z: 15.65, radius: 0.9, y0: 0, y1: 1.5 }], velocity: new V3(-15, 0, 0) });
  expect(hit).toBeGreaterThan(12);
  expect(Math.abs(car.body.angular.y)).toBeLessThan(0.5);
  expect(car.body.velocity.length()).toBeLessThan(2);
});

it('supports the trailer floor on a sharp crest between pin and tandem', () => {
  const { car } = truck();
  const t = car.trailer!;
  const crest = flatWorld({ height: (_, z) => Math.max(0, 1.65 - Math.abs(z - 8.25) * 0.4) });
  t.follow(crest);
  const floor = t.hitch.add(t.rotation.rotate(new V3(0, 0, 6)));
  expect(floor.y).toBeGreaterThanOrEqual(crest.ground(floor.x, floor.z, floor.y).y);
});

it('keeps Mr. Hangreen from lifting a coupled rig', () => {
  const game = testGame({}, [{ id: 'rig', model: 'transporter', x: 0, z: -19, yaw: 0 }]);
  game.resume();
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'hangreen';
  game.choose(3);
  hold(game, ['Mouse0'], 1 / 60);
  expect(game.held).toBeNull();
});
