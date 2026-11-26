// The Humvee and the tank (specs/39-military-vehicles.md).
import { describe, expect, it } from 'vitest';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { turretWeapons, trackRules } from '../../src/gameplay/turrets';
import { toughnessOf } from '../../src/gameplay/explosions';
import { Car } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { carModel } from '../../src/world/models';
import { parsePose, type RidePose } from '../../src/net/presence';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { buildEdge, Kind } from '../../src/world/map';
import type { Garage } from '../../src/gameplay/garage';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

const rad = Math.PI / 180;
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe('the specs', () => {
  it('sizes, weights, powers, speeds, seats and toughness', () => {
    const h = specs.humvee as CarSpec,
      t = specs.tank as CarSpec;
    expect(h).toMatchObject({ length: 4.84, width: 2.3, height: 1.9, mass: 2600, power: 140000, topSpeed: 31, seats: 4, drive: 'all', offroadGrip: 1.35 });
    expect(t).toMatchObject({ length: 7.9, width: 3.66, height: 2.44, mass: 40000, power: 1100000, topSpeed: 19, seats: 4, tracks: true, offroadGrip: 1.5 });
    expect(toughnessOf.humvee).toBe(220);
    expect(toughnessOf.tank).toBe(900);
    expect(h.turret?.weapon).toBe('lmg');
    expect(t.turret?.weapon).toBe('cannon');
    expect(h.turret?.slew).toBe(3);
    expect(t.turret?.slew).toBe(0.7);
    expect(h.turret?.elevation).toEqual([-10 * rad, 45 * rad]);
    expect(t.turret?.elevation).toEqual([-8 * rad, 20 * rad]);
    expect(turretWeapons.lmg).toMatchObject({ damage: 12, rate: 0.075, range: 300 });
    expect(turretWeapons.cannon).toMatchObject({ reload: 4, speed: 300, range: 1500 });
    expect(turretWeapons.cannon.power).toEqual({ damage: 180, radius: 8, shove: 12 });
  });
});

describe('the tank on its tracks', () => {
  function tank(surface: 'pavement' | 'dirt' = 'pavement', slope = 0) {
    const world = flatWorld({ surface, slope });
    const car = new Car(specs.tank as CarSpec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    return { world, car };
  }
  const drive = (car: Car, world: ReturnType<typeof flatWorld>, seconds: number, controls: Partial<Car['controls']>) => {
    for (let t = 0; t < seconds; t += dt) {
      car.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, ...controls };
      car.step(dt, world);
    }
  };

  it('settles level on its tracks', () => {
    const { world, car } = tank();
    drive(car, world, 2, {});
    expect(car.wheels.every((w) => w.contact)).toBe(true);
    expect(Math.abs(Math.asin(car.body.forward.y))).toBeLessThan(rad);
  });

  it('pivots in place on A and D', () => {
    for (const [steer, sign] of [
      [-1, 1],
      [1, -1],
    ]) {
      const { world, car } = tank();
      const start = car.body.position;
      drive(car, world, 2, { steer });
      // Positive yaw turns left.
      expect(angle(car.body.yaw) * sign).toBeGreaterThan(70 * rad);
      expect(Math.hypot(car.body.position.x - start.x, car.body.position.z - start.z)).toBeLessThan(1.5);
    }
    expect(trackRules.pivot).toBe(0.7);
  });

  it('reaches its top speed, and swings its nose left on A at speed', () => {
    const { world, car } = tank();
    drive(car, world, 30, { throttle: 1 });
    expect(car.speed).toBeGreaterThan(17);
    expect(car.speed).toBeLessThan(20);
    const before = car.body.yaw;
    drive(car, world, 1.5, { throttle: 1, steer: -1 });
    expect(angle(car.body.yaw - before)).toBeGreaterThan(20 * rad);
  });

  it('climbs a 25% dirt grade from a stop', () => {
    const { world, car } = tank('dirt', 0.25);
    drive(car, world, 10, { throttle: 1 });
    expect(car.speed).toBeGreaterThan(3);
  });
});

/** A flat test town with the player at the controls of `model`, parked at the origin facing north. */
function driving(model: 'humvee' | 'tank', extra: Parameters<typeof testGame>[1] = []) {
  const game = testGame({}, [{ id: 'mine', model, x: 0, z: 0, yaw: 0 }, ...(extra ?? [])]);
  game.resume();
  Object.assign(game.walker, game.entryPoint('mine', -1));
  game.interact();
  expect(game.mode).toBe('mine');
  return game;
}

describe('the turret', () => {
  it('swings to where you look, the Humvee fast and the tank slowly', () => {
    const humvee = driving('humvee');
    humvee.lookYaw = -90 * rad;
    run(humvee, 1);
    expect(angle(humvee.current!.turret!.yaw + 90 * rad)).toBeCloseTo(0, 2);
    const tank = driving('tank');
    tank.lookYaw = -90 * rad;
    run(tank, 1.5);
    expect(Math.abs(angle(tank.current!.turret!.yaw + 90 * rad))).toBeGreaterThan(5 * rad);
    run(tank, 1.5);
    expect(Math.abs(angle(tank.current!.turret!.yaw + 90 * rad))).toBeLessThan(1 * rad);
    // Looking up 30°, the tank's gun stops at its 20° limit.
    tank.lookPitch = 30 * rad;
    run(tank, 2);
    expect(tank.current!.turret!.pitch).toBeCloseTo(20 * rad, 3);
  });
});

/** One long north–south street through the origin, with townspeople standing where asked. */
function withPeople(game: Simulation, at: number[]) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  return at.map((z) => {
    const p = traffic.addPerson(network.edges[0], true, 200 - z);
    p.dog = null;
    p.cycle = null;
    p.side = p.baseSide = 0;
    p.x = 0;
    p.pace = 0.0001;
    return p;
  });
}

describe('the machine gun', () => {
  it('fires about 13 bullets a second along the turret, knocks someone over and scatters the crowd', () => {
    const game = driving('humvee');
    const [target, nearby] = withPeople(game, [-30, 50]);
    game.lookPitch = -2 * rad;
    run(game, 0.5);
    game.shots.length = 0;
    run(game, 1, new Set(['Mouse0']));
    // Shown and heard as the car's machine guns.
    const fired = game.shots.filter((s) => s.weapon === 'guns');
    expect(fired.length).toBeGreaterThanOrEqual(12);
    expect(fired.length).toBeLessThanOrEqual(15);
    expect(target.down).toBeGreaterThan(0);
    expect(nearby.panic).toBeGreaterThan(0);
  });
});

describe('the cannon', () => {
  it('fires one shell along the gun at 300 m/s, then reloads for 4 s', () => {
    const game = driving('tank');
    run(game, 0.5);
    run(game, dt, new Set(['Mouse0']));
    expect(game.rockets).toHaveLength(1);
    const shell = game.rockets[0];
    expect(shell.velocity.length()).toBeCloseTo(300, 0);
    expect(shell.velocity.z).toBeLessThan(-295);
    game.rockets.length = 0;
    run(game, 3.5, new Set(['Mouse0']));
    expect(game.rockets).toHaveLength(0);
    run(game, 0.7, new Set(['Mouse0']));
    expect(game.rockets.length).toBeGreaterThanOrEqual(1);
  });

  it('sets a parked car 80 m away on fire or blows it up', () => {
    const game = driving('tank', [{ id: 'sedan', model: 'sedan', x: 0, z: -80, yaw: Math.PI / 2 }]);
    // Aim at the sedan's middle: the gun is about 2 m up.
    game.lookPitch = -1.2 * rad;
    run(game, 1);
    run(game, dt, new Set(['Mouse0']));
    run(game, 1);
    const sedan = game.entry('sedan')!;
    expect(sedan.burnt || sedan.burning !== undefined).toBe(true);
  });
});

describe('at a garage', () => {
  it('repairs a Humvee or a tank, but opens no parts menu', () => {
    for (const model of ['humvee', 'tank'] as const) {
      const game = driving(model);
      const garage: Garage = { name: 'Test Garage', x: 0, z: -20, yaw: 0, sign: { x: 4, z: -20 }, shop: { x: 10, z: -20 } };
      game.garages = [garage];
      let opened = 0;
      game.onGarage = () => opened++;
      const e = game.current!;
      e.condition = 50;
      (e.physics as Car).place(game.world, 0, -21, 0);
      run(game, 1.5, new Set(['Space']));
      expect(opened, model).toBe(0);
      expect(e.condition, model).toBe(100);
    }
  });
});

describe('the models', () => {
  it.each(['humvee', 'tank'] as const)('the %s is well formed, at its size, with a turret and a gun pointing forward', (id) => {
    const spec = specs[id] as CarSpec;
    const model = carModel(spec);
    expect(model.body.triangleCount).toBeGreaterThan(50);
    expect(model.body.triangleCount).toBeLessThan(1800);
    const { min, max } = model.body.bounds();
    expect(max[0] - min[0]).toBeCloseTo(spec.width, 1);
    expect(max[2] - min[2]).toBeCloseTo(spec.length, 1);
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(model.turret).toBeDefined();
    const gun = model.turret!.gun.mesh.bounds();
    // The barrel reaches forward (−z) from the gun's pivot, to the muzzle.
    expect(gun.min[2]).toBeLessThan(-spec.turret!.barrel + 0.1);
    expect(Math.abs(gun.min[2] + spec.turret!.barrel)).toBeLessThan(0.2);
  });
});

describe('multiplayer', () => {
  it("carries the turret's yaw and the gun's pitch", () => {
    const pose = { k: 'ride', model: 'tank', paint: null, x: 0, y: 10, z: 0, q: [0, 0, 0, 1], yaw: 0, speed: 0, steer: 0, siren: false, ramp: 0 };
    expect((parsePose({ ...pose, tu: [1.2, 0.1] }) as RidePose).tu).toEqual([1.2, 0.1]);
    expect((parsePose(pose) as RidePose).tu).toBeUndefined();
    expect(parsePose({ ...pose, tu: [1, 'x'] })).toBeNull();
  });
});
