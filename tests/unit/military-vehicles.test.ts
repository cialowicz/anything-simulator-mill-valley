// The Humvee and the tank (specs/39-military-vehicles.md).
import { describe, expect, it } from 'vitest';
import { specs, type CarSpec, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Helicopter, heliRules } from '../../src/physics/helicopter';
import { slewTurret, turretWeapons, trackRules } from '../../src/gameplay/turrets';
import { fighterWeapons } from '../../src/gameplay/missiles';
import { toughnessOf } from '../../src/gameplay/explosions';
import { armed } from '../../src/gameplay/garage';
import { Car } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { carModel, planeModel } from '../../src/world/models';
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
    expect(h).toMatchObject({ length: 4.84, width: 2.3, height: 1.9, mass: 2600, power: 161000, topSpeed: 31, seats: 4, drive: 'all', offroadGrip: 1.45 });
    expect(t).toMatchObject({ length: 7.9, width: 3.66, height: 2.44, mass: 40000, power: 1265000, topSpeed: 19, seats: 4, tracks: true, offroadGrip: 1.5 });
    expect(toughnessOf.humvee).toBe(700);
    expect(toughnessOf.tank).toBe(6000);
    expect(h.turret?.weapon).toBe('lmg');
    expect(t.turret?.weapon).toBe('cannon');
    expect(h.turret?.slew).toBe(3);
    expect(t.turret?.slew).toBe(0.7);
    expect(h.turret?.elevation).toEqual([-10 * rad, 45 * rad]);
    expect(t.turret?.elevation).toEqual([-8 * rad, 20 * rad]);
    expect(turretWeapons.lmg).toMatchObject({ damage: 12, rate: 0.075, range: 300 });
    expect(turretWeapons.cannon).toMatchObject({ reload: 4, speed: 300, range: 1500 });
    expect(turretWeapons.cannon.power).toEqual({ damage: 400, radius: 9, shove: 14 });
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
    expect(car.wheels.every((w) => w.physical === null)).toBe(true);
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

  it('says when the crosshair is past where the gun can reach (a red X)', () => {
    const tank = driving('tank');
    tank.lookPitch = 10 * rad;
    run(tank, 0.2);
    expect(tank.gunOutOfReach).toBe(false);
    tank.lookPitch = 30 * rad;
    run(tank, 0.2);
    expect(tank.gunOutOfReach).toBe(true);
    // Out of the vehicle, there's no gun to reach with.
    tank.interact();
    run(tank, 0.2);
    expect(tank.gunOutOfReach).toBe(false);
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
    // Shown and heard as a machine gun of its own.
    const fired = game.shots.filter((s) => s.weapon === 'lmg');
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
    game.shots.length = 0;
    run(game, dt, new Set(['Mouse0']));
    expect(game.rockets).toHaveLength(1);
    // Heard as a cannon's boom, not a rocket's launch.
    expect(game.shots.map((s) => s.weapon)).toEqual(['cannon']);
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

  it('takes three shells to blow up a Humvee 80 m away, the last in a heavy blast of its own', () => {
    const game = driving('tank', [{ id: 'target', model: 'humvee', x: 0, z: -80, yaw: Math.PI / 2 }]);
    // At its middle, about 1.2 m up.
    game.lookPitch = -0.55 * rad;
    run(game, 1);
    run(game, dt, new Set(['Mouse0']));
    run(game, 1);
    // One shell badly hurts it.
    const target = game.entry('target')!;
    expect(target.condition).toBeLessThan(60);
    expect(target.burning).toBeUndefined();
    for (let i = 0; i < 2; i++) {
      run(game, 3.2);
      // A shell's blast throws it, even rolls it over: set it back where it was, upright, so
      // each shell meets it as the first did.
      target.physics.place(game.world, 0, -80, Math.PI / 2);
      run(game, 0.5);
      if (i === 1) game.blasts.length = 0;
      run(game, dt, new Set(['Mouse0']));
      run(game, 1);
    }
    expect(target.burnt).toBe(true);
    // The shell's own burst is a heavy one, before the Humvee's.
    expect(game.blasts[0].shell).toBe(true);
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

describe('the Apache', () => {
  const apache = specs.apache as PlaneSpec;

  it('is a two-seat attack helicopter with a four-bladed rotor', () => {
    expect(apache.rotor!.blades).toBe(4);
    expect(apache.rotor!.radius * 2).toBeCloseTo(14.6, 1);
    expect(apache).toMatchObject({ seats: 2, tandem: true, mass: 7000 });
    expect(toughnessOf.apache).toBe(400);
    expect(apache.gun).toMatchObject({ weapon: 'chaingun', slew: 2.5, yawLimit: 100 * rad });
    expect(apache.gun!.elevation).toEqual([-60 * rad, 11 * rad]);
    expect(apache.rocketPods).toHaveLength(2);
    expect(turretWeapons.chaingun).toMatchObject({ rate: 0.1, range: 1200, damage: 25, burst: { damage: 25, radius: 2.5, shove: 3 } });
    expect(turretWeapons.hydra).toMatchObject({ rate: 0.25, speed: 150, range: 1500 });
  });

  /** The test town with the player in an Apache at the origin, facing north, its rotor up to speed. */
  function inApache() {
    const game = testGame({}, [{ id: 'ah64', model: 'apache', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('ah64', -1));
    game.interact();
    expect(game.mode).toBe('ah64');
    return game;
  }

  it('rests level on its wheels, and lifts off on the collective once the rotor spools up', () => {
    const game = inApache();
    const h = game.plane as Helicopter;
    run(game, 1);
    expect(Math.abs(Math.asin(h.body.forward.y))).toBeLessThan(2 * rad);
    expect(h.crashed).toBe(false);
    run(game, heliRules.spoolUp + 1);
    run(game, 2.5, new Set(['KeyW']));
    run(game, 5);
    expect(h.airborne).toBe(true);
    expect(h.crashed).toBe(false);
  });

  it('flies as fast as an Apache does, not faster: its drag grows with its size', () => {
    const world = flatWorld();
    const h = new Helicopter(apache);
    h.place(world, 0, 0, 0);
    h.driven = true;
    h.body.wake();
    h.controls.throttle = 1;
    h.rotor = 1;
    h.body.position.y = 300;
    h.airborne = true;
    h.command = { collective: 1, pitch: -heliRules.maxTilt, side: 0, heading: 0 };
    for (let t = 0; t < 60; t += dt) h.step(dt, world);
    expect(h.speed).toBeGreaterThan(75);
    expect(h.speed).toBeLessThan(100);
  });

  it('swings its chin gun to a free look, within its limits, without turning the helicopter', () => {
    const game = inApache();
    const look = new Set(['Mouse2']);
    run(game, 0.2, look);
    const heading = game.plane!.body.yaw;
    game.lookYaw = -60 * rad;
    run(game, 1, look);
    expect(game.current!.turret!.yaw).toBeCloseTo(-60 * rad, 2);
    expect(Math.abs(angle(game.plane!.body.yaw - heading))).toBeLessThan(2 * rad);
    expect(game.gunOutOfReach).toBe(false);
    game.lookYaw = -130 * rad;
    run(game, 1, look);
    expect(game.current!.turret!.yaw).toBeCloseTo(-100 * rad, 3);
    // Past its limit, the crosshair shows a red X.
    expect(game.gunOutOfReach).toBe(true);
    game.lookYaw = 0;
    game.lookPitch = -70 * rad;
    run(game, 1.5, look);
    expect(game.current!.turret!.pitch).toBeCloseTo(-60 * rad, 3);
    expect(game.gunOutOfReach).toBe(true);
  });

  it('fires the chain gun from under the chin, about ten rounds a second, knocking someone over', () => {
    const game = inApache();
    const [target] = withPeople(game, [-40]);
    const look = new Set(['Mouse2']);
    // Look at the person's middle, 40 m ahead.
    game.lookPitch = Math.atan2(1 - 1.2, 40);
    run(game, 1, look);
    game.shots.length = 0;
    run(game, 1, new Set(['Mouse2', 'Mouse0']));
    const fired = game.shots.filter((s) => s.weapon === 'chaingun');
    expect(fired.length).toBeGreaterThanOrEqual(9);
    expect(fired.length).toBeLessThanOrEqual(11);
    const body = game.plane!.body.position;
    expect(fired[0].from.y).toBeLessThan(body.y);
    expect(fired[0].from.z).toBeLessThan(body.z - 4);
    expect(target.down).toBeGreaterThan(0);
  });

  it('fires rockets along the nose from the pods on Q, left and right in turn', () => {
    const game = inApache();
    run(game, 0.5);
    // F is the flaps' key now, and fires nothing (specs/59-flight-controls.md#bindings).
    run(game, 0.5, new Set(['KeyF']));
    expect(game.rockets).toHaveLength(0);
    run(game, dt, new Set(['KeyQ']));
    expect(game.rockets).toHaveLength(1);
    const first = game.rockets[0];
    expect(first.velocity.length()).toBeCloseTo(150, 0);
    expect(first.velocity.z).toBeLessThan(-145);
    const side = (r: { position: { x: number } }) => Math.sign(r.position.x - game.plane!.body.position.x);
    run(game, 0.26, new Set(['KeyQ']));
    expect(game.rockets.length).toBeGreaterThanOrEqual(2);
    expect(side(game.rockets[1])).toBe(-side(game.rockets[0]));
    game.rockets.length = 0;
    run(game, 1, new Set(['KeyQ']));
    expect(game.rockets.length).toBeGreaterThanOrEqual(3);
    expect(game.rockets.length).toBeLessThanOrEqual(5);
  });

  it('is well formed, with a rotor, a tail rotor and a chin gun pointing forward', () => {
    const model = planeModel(apache);
    expect(model.body.triangleCount).toBeGreaterThan(100);
    expect(model.body.triangleCount).toBeLessThan(3000);
    expect(model.rotor?.hub).toEqual(apache.rotor!.hub);
    expect(model.tailRotor?.hub).toEqual(apache.rotor!.tail.hub);
    const r = model.rotor!.mesh.bounds();
    expect(r.max[0] - r.min[0]).toBeGreaterThan(apache.rotor!.radius * 1.8);
    expect(model.turret).toBeDefined();
    const gun = model.turret!.gun.mesh.bounds();
    expect(Math.abs(gun.min[2] + apache.gun!.barrel)).toBeLessThan(0.2);
    const { min, max } = model.body.bounds();
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    // Its height is to the top of the rotor head, as the real one's is; the body stops at the mast.
    expect(model.rotor!.hub[1] + r.max[1]).toBeCloseTo(apache.height, 1);
    expect(max[1]).toBeLessThan(apache.height);
    expect(max[2] - min[2]).toBeCloseTo(apache.length, 0);
  });
});

describe('the F-16', () => {
  const f16 = specs.f16 as PlaneSpec;

  it('is a one-seat fighter with retractable gear, a Vulcan and two Sidewinder rails', () => {
    expect(f16).toMatchObject({ seats: 1, mass: 12000, thrust: 127000, retract: 4, length: 15.06 });
    expect(toughnessOf.f16).toBe(200);
    expect(f16.fighter!.rails).toHaveLength(2);
    expect(fighterWeapons.vulcan).toMatchObject({ damage: 25, rate: 0.03, range: 1000, burst: { damage: 12, radius: 2, shove: 2 } });
    expect(fighterWeapons.sidewinder).toMatchObject({ reload: 1.5, launch: 20, accel: 400, speed: 550, range: 5000, fuse: 6, power: { damage: 350, radius: 9, shove: 12 } });
  });

  it('fires the Vulcan from its left wing root along the nose, about 33 rounds a second, wearing a Humvee down', () => {
    const game = testGame({}, [
      { id: 'viper', model: 'f16', x: 0, z: 0, yaw: 0 },
      { id: 'tank', model: 'humvee', x: 0, z: -200, yaw: Math.PI / 2 },
    ]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('viper', -1));
    game.interact();
    expect(game.mode).toBe('viper');
    run(game, 0.5);
    game.shots.length = 0;
    run(game, 1, new Set(['Mouse0']));
    const fired = game.shots.filter((s) => s.weapon === 'vulcan');
    expect(fired.length).toBeGreaterThanOrEqual(31);
    expect(fired.length).toBeLessThanOrEqual(35);
    const b = game.plane!.body;
    expect(fired[0].from.x).toBeLessThan(b.position.x - 0.4);
    const d = fired[0].to.sub(fired[0].from).normalize();
    expect(d.dot(b.forward)).toBeGreaterThan(Math.cos(1 * rad));
    // A second's burst takes a good fifth off even a Humvee.
    expect(game.entry('tank')!.condition).toBeLessThan(85);
  });

  it('is well formed, with gear legs that fold away', () => {
    const model = planeModel(f16);
    expect(model.gear).toHaveLength(3);
    expect(model.propeller).toBeUndefined();
  });
});

describe("the TS-11 Iskra's cannon and rockets", () => {
  const jet = specs.jet as PlaneSpec;
  const fly = (distance: number) => {
    const game = testGame({}, [
      { id: 'spark', model: 'jet', x: 0, z: 0, yaw: 0 },
      { id: 'target', model: 'humvee', x: 0, z: -distance, yaw: Math.PI / 2 },
    ]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('spark', -1));
    game.interact();
    expect(game.mode).toBe('spark');
    run(game, 0.5);
    game.shots.length = 0;
    return game;
  };

  it("are one gun in the nose and a pod of the Apache's rockets under each wing, clear of the wheels", () => {
    expect(jet.cannon![2]).toBeLessThan(jet.eye[2] - 1);
    expect(Math.abs(jet.cannon![0])).toBeLessThan(0.5);
    const [[lx, ly, lz], [rx, ry, rz]] = jet.rocketPods!;
    expect([rx, ry, rz]).toEqual([-lx, ly, lz]);
    expect(lx).toBeLessThan(jet.gear[1][0] - 0.4);
    expect(ly).toBeLessThan(jet.wingHeight);
    expect(armed(jet)).toBe(true);
  });

  it('fires the cannon from the nose while the click is held, about 13 rounds a second, wearing a Humvee down', () => {
    const game = fly(200);
    run(game, 1, new Set(['Mouse0']));
    expect(game.rockets).toHaveLength(0);
    const fired = game.shots.filter((s) => s.weapon === 'chaingun');
    expect(fired.length).toBeGreaterThanOrEqual(13);
    expect(fired.length).toBeLessThanOrEqual(15);
    const b = game.plane!.body;
    for (const s of fired) {
      expect(s.from.sub(b.position).dot(b.forward)).toBeGreaterThan(4);
      expect(s.to.sub(s.from).normalize().dot(b.forward)).toBeGreaterThan(Math.cos(1 * rad));
    }
    expect(game.entry('target')!.condition).toBeLessThan(90);
    game.shots.length = 0;
    run(game, 0.5);
    expect(game.shots).toHaveLength(0);
  });

  it('fires rockets on Q, left and right in turn, faster than it flies and along the nose', () => {
    const game = fly(3000);
    const p = game.plane!,
      b = p.body;
    b.position = b.position.add(new V3(0, 400, 0));
    b.velocity = b.forward.scale(180);
    // Each as it leaves: the jet turns its nose in the meantime.
    const sides: number[] = [];
    for (let t = 0; t < 1; t += dt) {
      const before = game.rockets.length;
      const nose = b.forward,
        speed = b.velocity.length();
      game.step(dt, new Set(['KeyQ']));
      if (game.rockets.length === before) continue;
      const r = game.rockets[game.rockets.length - 1];
      expect(r.velocity.length()).toBeGreaterThan(speed + 100);
      expect(r.velocity.normalize().dot(nose)).toBeGreaterThan(Math.cos(3 * rad));
      sides.push(Math.sign(r.position.sub(b.position).dot(b.right)));
    }
    expect(sides.length).toBeGreaterThanOrEqual(3);
    expect(sides.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < sides.length; i++) expect(sides[i]).toBe(-sides[i - 1]);
  });

  it("doesn't fire from a wreck", () => {
    const game = fly(200);
    game.entry('spark')!.condition = 0;
    run(game, 0.5, new Set(['Mouse0', 'KeyQ']));
    expect(game.shots.filter((s) => s.weapon === 'chaingun' || s.weapon === 'rockets')).toHaveLength(0);
    expect(game.rockets).toHaveLength(0);
  });
});

describe('the AC-130', () => {
  const spooky = specs.spooky as PlaneSpec;

  it("is the C-130 as a gunship, with a 105 mm howitzer firing out its left side", () => {
    expect(spooky.name).toBe('AC-130 Spooky');
    expect(spooky.style).toBe('cargo');
    expect(spooky.mass).toBe(40000);
    expect(spooky.ramp).toBeDefined();
    expect(spooky.hold).toBeDefined();
    expect(spooky.gun?.weapon).toBe('howitzer');
    expect(spooky.gun?.yawCenter).toBeCloseTo(Math.PI / 2, 6);
    expect(spooky.gun!.ring[0]).toBeLessThan(-1.5);
    expect(turretWeapons.howitzer).toMatchObject({ name: '105 mm howitzer', reload: 3, speed: 470, range: 5000, power: { damage: 450, radius: 12, shove: 15 } });
    const m = planeModel(spooky);
    expect(m.turret?.gun.mesh.vertexCount).toBeGreaterThan(0);
  });

  it('keeps its howitzer to the left side, however far round you look', () => {
    const aim = { yaw: Math.PI / 2, pitch: -0.5 };
    slewTurret(aim, { yaw: 0, pitch: -0.5 }, spooky.gun!, 10);
    expect(aim.yaw).toBeCloseTo(Math.PI / 2 - spooky.gun!.yawLimit!, 6);
    slewTurret(aim, { yaw: Math.PI, pitch: 0.4 }, spooky.gun!, 10);
    expect(aim.yaw).toBeCloseTo(Math.PI / 2 + spooky.gun!.yawLimit!, 6);
    expect(aim.pitch).toBeCloseTo(spooky.gun!.elevation[1], 6);
  });

  /** The AC-130 at 1200 m, flying north at 90 m/s, with you aboard. */
  function aloft() {
    const game = testGame({}, [{ id: 'spooky', model: 'spooky', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('spooky', -1));
    game.interact();
    expect(game.mode).toBe('spooky');
    const b = game.plane!.body;
    b.position = new (b.position.constructor as new (x: number, y: number, z: number) => typeof b.position)(0, 1200, 0);
    b.velocity = b.forward.scale(90);
    run(game, 0.5);
    return game;
  }

  it('K takes the gunner’s seat only in the air, and circles left around a point while you aim', () => {
    const ground = testGame({}, [{ id: 'spooky', model: 'spooky', x: 0, z: 0, yaw: 0 }]);
    ground.resume();
    Object.assign(ground.walker, ground.entryPoint('spooky', -1));
    ground.interact();
    ground.toggleGunner();
    expect(ground.gunner).toBe(false);
    const game = aloft();
    game.toggleGunner();
    expect(game.gunner).toBe(true);
    const orbit = game.current!.orbit!;
    // The middle of the circle lies off the left wing.
    const b = game.plane!.body;
    const left = new (b.position.constructor as new (x: number, y: number, z: number) => typeof b.position)(-1, 0, 0);
    const toCenter = { x: orbit.x - b.position.x, z: orbit.z - b.position.z };
    const leftWorld = b.orientation.rotate(left);
    expect(toCenter.x * leftWorld.x + toCenter.z * leftWorld.z).toBeGreaterThan(0.9 * orbit.radius);
    const heights: number[] = [],
      ranges: number[] = [];
    for (let t = 0; t < 60; t += 1) {
      run(game, 1);
      const p = game.plane!.body.position;
      heights.push(p.y);
      ranges.push(Math.hypot(p.x - orbit.x, p.z - orbit.z));
    }
    // Round and round at about the same height and distance.
    for (const h of heights.slice(20)) expect(Math.abs(h - 1200)).toBeLessThan(80);
    for (const r of ranges.slice(20)) expect(Math.abs(r - orbit.radius)).toBeLessThan(250);
    game.toggleGunner();
    expect(game.gunner).toBe(false);
    expect(game.current!.orbit).toBeUndefined();
  });

  it('fires a shell out the left that bursts on the ground below, then reloads for 3 s', () => {
    const game = aloft();
    game.toggleGunner();
    run(game, 2);
    game.rockets.length = 0;
    game.shots.length = 0;
    run(game, 0.2, new Set(['Mouse0']));
    expect(game.rockets.filter((r) => r.shell).length).toBe(1);
    const shell = game.rockets.find((r) => r.shell)!;
    const b = game.plane!.body;
    const leftWorld = b.orientation.rotate(new (b.position.constructor as new (x: number, y: number, z: number) => typeof b.position)(-1, 0, 0));
    expect(shell.velocity.normalize().dot(leftWorld)).toBeGreaterThan(0.2);
    expect(shell.velocity.y).toBeLessThan(0);
    run(game, 2.5, new Set(['Mouse0']));
    expect(game.shots.filter((s) => s.weapon === 'cannon').length).toBe(1);
    game.blasts.length = 0;
    run(game, 6);
    expect(game.blasts.some((x) => x.at.y < 50)).toBe(true);
  });

  it('fires with a click while you fly it too, out the left and downward, but not on the ground', () => {
    const ground = testGame({}, [{ id: 'cargo', model: 'spooky', x: 0, z: 0, yaw: 0 }]);
    ground.resume();
    Object.assign(ground.walker, ground.entryPoint('cargo', -1));
    ground.interact();
    run(ground, 0.5, new Set(['Mouse0']));
    expect(ground.rockets.filter((r) => r.shell).length).toBe(0);
    const game = aloft();
    expect(game.gunner).toBe(false);
    game.rockets.length = 0;
    game.shots.length = 0;
    run(game, 0.2, new Set(['Mouse0']));
    expect(game.rockets.filter((r) => r.shell).length).toBe(1);
    const shell = game.rockets.find((r) => r.shell)!;
    const b = game.plane!.body;
    const leftWorld = b.orientation.rotate(new (b.position.constructor as new (x: number, y: number, z: number) => typeof b.position)(-1, 0, 0));
    expect(shell.velocity.normalize().dot(leftWorld)).toBeGreaterThan(0.2);
    expect(shell.velocity.y).toBeLessThan(0);
    // Still one shell per 3 s.
    run(game, 2.5, new Set(['Mouse0']));
    expect(game.shots.filter((s) => s.weapon === 'cannon').length).toBe(1);
  });

  it('can’t reach ahead while you fly it, but reaches out the left side and down from the gunner’s seat', () => {
    const game = aloft();
    run(game, 0.2);
    expect(game.gunOutOfReach).toBe(true);
    game.toggleGunner();
    run(game, 0.2);
    expect(game.gunOutOfReach).toBe(false);
  });
});

describe('the tank crushing things', () => {
  /** You in the tank at the origin facing north, and a street north through it with one car stopped on it 20 m ahead. */
  function road(style: 'sedan' | 'bus') {
    const game = driving('tank');
    const nodes = [
      { x: 0, z: 50 },
      { x: 0, z: -400 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 4 });
    game.npcs = t;
    const car = t.addCar(network.edges[0], true, 70);
    Object.assign(car, { style, length: (specs[style] as CarSpec).length, width: (specs[style] as CarSpec).width, height: (specs[style] as CarSpec).height, lane: 0, stunned: 1e9, speed: 0 });
    return { game, t, car };
  }

  it('drives over a car in its way, flattening it without setting it alight, and keeps going', () => {
    const { game, car } = road('sedan');
    run(game, 6, new Set(['KeyW']));
    const b = game.current!.physics.body;
    expect(b.position.z).toBeLessThan(-30);
    expect(Math.hypot(b.velocity.x, b.velocity.z)).toBeGreaterThan(4);
    expect(car.crushed).toBe(true);
    expect(car.disabled).toBe(true);
    expect(car.fire).toBe(0);
  });

  it('but not a bus: it shoves that ahead of it instead, by mass (finding 4.17)', () => {
    const { game, t, car } = road('bus');
    run(game, 6, new Set(['KeyW']));
    expect(car.crushed).toBe(false);
    expect(t.cars).not.toContain(car);
    const bus = game.vehicles.find((e) => e.taken && e.model === 'bus')!;
    expect(bus.crushed).toBeFalsy();
    expect(bus.physics.body.position.z).toBeLessThan(-22);
    expect(game.current!.physics.body.position.z).toBeGreaterThan(bus.physics.body.position.z);
  });

  it('drives over a parked car of yours too, wrecking it', () => {
    const game = driving('tank', [{ id: 'sedan', model: 'sedan', x: 0, z: -20, yaw: Math.PI / 2 }]);
    run(game, 6, new Set(['KeyW']));
    expect(game.current!.physics.body.position.z).toBeLessThan(-30);
    const sedan = game.entry('sedan')!;
    expect(sedan.crushed).toBe(true);
    expect(sedan.condition).toBe(0);
    expect(sedan.burning).toBeUndefined();
  });

  it('knocks trees over in front of it while it moves; a Humvee doesn’t', () => {
    const felled = (model: 'tank' | 'humvee') => {
      const game = driving(model);
      const calls: { x: number; z: number; dz: number }[] = [];
      game.trees = { fell: (x, z, _r, _dx, dz) => (calls.push({ x, z, dz }), 0) };
      run(game, 3, new Set(['KeyW']));
      return { calls, z: game.current!.physics.body.position.z };
    };
    const tank = felled('tank');
    expect(tank.calls.length).toBeGreaterThan(0);
    // Ahead of it, falling the way it drives (north).
    const last = tank.calls.at(-1)!;
    expect(last.z).toBeLessThan(tank.z);
    expect(last.dz).toBeLessThan(0);
    expect(felled('humvee').calls).toHaveLength(0);
  });
});
