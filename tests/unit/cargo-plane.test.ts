import { describe, expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { Quat, V3 } from '../../src/physics/math';
import { Plane, mouseAim } from '../../src/physics/plane';
import { Vehicle } from '../../src/physics/vehicle';
import { flatWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';

const dt = 1 / 120;
const rad = Math.PI / 180;
const hercules = specs.tanker as PlaneSpec;

describe('the Hercules in the air', () => {
  it('is a big four-propeller freighter (the Cal Fire tanker, at Richardson Bay)', () => {
    expect(hercules.kind).toBe('plane');
    expect(hercules.name).toBe('C-130 Cal Fire tanker');
    expect(hercules.wingspan).toBeCloseTo(40.4, 1);
    expect(hercules.propellers).toHaveLength(4);
  });

  it('lifts off between 45 and 56 m/s within 800 m', () => {
    const world = flatWorld();
    const plane = new Plane(hercules);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    const aim = new V3(0, Math.sin(10 * rad), -Math.cos(10 * rad));
    let liftoff: { speed: number; z: number } | null = null;
    let touching = { speed: 0, z: 0 };
    for (let t = 0; t < 60; t += dt) {
      plane.controls = { ...plane.controls, ...mouseAim(plane, aim), throttle: 1, brake: 0 };
      plane.step(dt, world);
      if (plane.onGround) touching = { speed: plane.airspeed, z: plane.body.position.z };
      if (!liftoff && plane.airborne) liftoff = touching;
    }
    expect(liftoff).not.toBeNull();
    expect(liftoff!.speed).toBeGreaterThanOrEqual(45);
    expect(liftoff!.speed).toBeLessThanOrEqual(56);
    expect(-liftoff!.z).toBeLessThan(800);
    expect(plane.crashed).toBe(false);
    expect(plane.body.position.y).toBeGreaterThan(20);
  });

  it('lands gently and stops within 800 m', () => {
    const world = flatWorld();
    const plane = new Plane(hercules);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.orientation = Quat.fromYawPitchRoll(0, 4 * rad, 0);
    plane.body.position = new V3(0, hercules.cgHeight + 0.6, 0);
    plane.body.velocity = new V3(0, -1.5, -52);
    plane.airborne = true;
    plane.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
    let down: number | null = null;
    for (let t = 0; t < 60 && !(down !== null && plane.airspeed < 0.5); t += dt) {
      if (down === null && plane.landed) {
        down = plane.body.position.z;
        plane.controls = { ...plane.controls, brake: 1 };
      }
      plane.step(dt, world);
    }
    expect(plane.crashed).toBe(false);
    expect(down).not.toBeNull();
    expect(plane.airspeed).toBeLessThan(0.5);
    expect(down! - plane.body.position.z).toBeLessThan(800);
  });
});

describe('the Hercules on the ground', () => {
  function parked() {
    const world = flatWorld();
    const plane = new Plane(hercules);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    for (let t = 0; t < 2; t += dt) plane.step(dt, world);
    return { world, plane };
  }

  it('has a solid fuselage from the nose to the ramp, and room under the tail boom', () => {
    const { plane } = parked();
    // Behind the ramp's hinge the fuselage is the tail boom overhead: a car fits beneath.
    for (const z of [hercules.hold!.back + 5.5, hercules.length / 2 - 1]) {
      const car = new Car(specs.sedan);
      car.place(flatWorld(), 0, z, 0);
      const before = car.body.position.clone();
      Vehicle.collide(car, plane);
      expect(car.body.position.sub(before).length(), `z ${z}`).toBe(0);
    }
    for (let z = -hercules.length / 2 + 2; z <= hercules.hold!.back; z += 1.5) {
      const car = new Car(specs.sedan);
      car.place(flatWorld(), 3, z, 0);
      // Nudged against the side of the fuselage.
      car.body.position = new V3(1.8, car.body.position.y, z);
      expect(Vehicle.collide(car, plane), `z ${z}`).toBeGreaterThanOrEqual(0);
      expect(Math.abs(car.body.position.x - 1.8), `z ${z}`).toBeGreaterThan(0.05);
    }
  });

  it('lets a car pass under its wings', () => {
    const { plane } = parked();
    for (const x of [-16, -10, 10, 16]) {
      const car = new Car(specs.sedan);
      car.place(flatWorld(), x, 0, 0);
      const before = car.body.position.x;
      Vehicle.collide(car, plane);
      expect(car.body.position.x, `x ${x}`).toBe(before);
    }
  });
});

import { hold, testGame } from './helpers';
import { type Simulation } from '../../src/gameplay/simulation';
import { canopyRules } from '../../src/gameplay/canopy';

/** The Hercules parked facing north at the origin (its ramp toward +z), and a sedan behind it. */
function apron(options: { model?: 'sedan' | 'transporter'; carZ?: number; carX?: number; carYaw?: number; ramp?: boolean } = {}) {
  const game = testGame({}, [
    { id: 'cargo', model: 'tanker', x: 0, z: 0, yaw: 0 },
    { id: 'car', model: options.model ?? 'sedan', x: options.carX ?? 0, z: options.carZ ?? 24, yaw: options.carYaw ?? 0 },
    { id: 'bike', model: 'bmx', x: 8, z: 24, yaw: 0 },
  ]);
  game.resume();
  hold(game, [], 1);
  if (options.ramp ?? true) {
    const plane = game.entry('cargo')!;
    plane.rampDown = true;
    plane.ramp = 1;
  }
  return game;
}

/** Puts the player in a vehicle. */
function board(game: Simulation, id: string) {
  Object.assign(game.walker, game.entryPoint(id, -1));
  game.interact();
  expect(game.mode).toBe(id);
}

/** Sends the player's car forward at a speed and holds the throttle lightly. */
function roll(game: Simulation, speed: number, seconds: number) {
  const e = game.current!;
  e.physics.body.velocity = e.physics.body.forward.scale(speed);
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (game.current?.id === 'car' && e.physics.speed < speed) e.physics.body.velocity = e.physics.body.forward.scale(speed);
    hold(game, [], 1 / 60);
  }
}

/** Where a vehicle is in the plane's own frame. */
function inPlane(game: Simulation, id: string) {
  const b = game.entry('cargo')!.physics.body;
  return b.orientation.unrotate(game.entry(id)!.physics.body.position.sub(b.position));
}

describe('the ramp', () => {
  it('keeps an articulated transporter out of the hold', () => {
    const game = apron({ model: 'transporter' });
    board(game, 'car');
    roll(game, 4, 5);
    expect(game.entry('car')!.physics.body.position.z).toBeLessThan(22);
    expect(game.entry('cargo')!.cargo).toBeFalsy();
    expect(game.riding(game.entry('car')!)).toBe(false);
  });
  it('lowers and raises in 3 s with B, on the ground and in the air', () => {
    const game = apron({ ramp: false });
    board(game, 'cargo');
    const plane = game.entry('cargo')!;
    game.toggleRamp();
    hold(game, [], 1.5);
    expect(plane.ramp).toBeGreaterThan(0.4);
    expect(plane.ramp).toBeLessThan(0.6);
    hold(game, [], 1.6);
    expect(plane.ramp).toBe(1);
    game.toggleRamp();
    hold(game, [], 3.1);
    expect(plane.ramp).toBe(0);
    // Airborne too.
    plane.physics.body.position = plane.physics.body.position.add(new V3(0, 300, 0));
    plane.physics.body.velocity = new V3(0, 0, -60);
    (plane.physics as Plane).airborne = true;
    game.toggleRamp();
    hold(game, [], 3.1);
    expect(plane.ramp).toBe(1);
  });
});

describe('taking a car along', () => {
  it('drives a slow car heading for the lowered ramp into the hold, and puts you in the pilot seat', () => {
    const game = apron();
    board(game, 'car');
    roll(game, 4, 5);
    const plane = game.entry('cargo')!,
      car = game.entry('car')!;
    expect(plane.cargo).toBe('car');
    expect(car.aboard).toBe('cargo');
    expect(game.mode).toBe('cargo');
    const at = inPlane(game, 'car');
    const h = hercules.hold!;
    expect(at.z).toBeGreaterThan(h.front);
    expect(at.z).toBeLessThan(h.back);
    expect(Math.abs(at.x)).toBeLessThan(0.5);
    expect(game.notice).toMatch(/Loaded the Sedan/);
  });

  // Put elsewhere mid-roll (busted, knocked out, a fast trip), you were still seated in the
  // plane when the car came to rest: flying it from jail.
  it('loads the car without seating you if you were put elsewhere while it rolled in', () => {
    const game = apron();
    board(game, 'car');
    const car = game.entry('car')!;
    for (let t = 0; t < 5 && !game.riding(car); t += 1 / 60) roll(game, 4, 1 / 60);
    expect(game.riding(car)).toBe(true);
    game.place({ x: -60, z: 40, yaw: 0 });
    expect(game.mode).toBe('foot');
    hold(game, [], 3);
    expect(car.aboard).toBe('cargo');
    expect(game.mode).toBe('foot');
    expect(game.walker.x).toBeCloseTo(-60, 0);
  });

  // Seated in the rolling car the walker isn't drawn, but it walked on W all the same.
  it('keeps your hidden self still while the car rolls into the hold', () => {
    const game = apron();
    board(game, 'car');
    const car = game.entry('car')!;
    for (let t = 0; t < 5 && !game.riding(car); t += 1 / 60) roll(game, 4, 1 / 60);
    expect(game.riding(car)).toBe(true);
    const at = { x: game.walker.x, z: game.walker.z };
    hold(game, ['KeyW'], 0.5);
    expect(Math.hypot(game.walker.x - at.x, game.walker.z - at.z)).toBeLessThan(0.01);
  });

  it('leaves a fast car, a broadside one, and any car when the ramp is up', () => {
    for (const [label, options, speed] of [
      ['fast', {}, 8],
      ['broadside', { carX: -14, carZ: 11, carYaw: -Math.PI / 2 }, 4],
      ['ramp up', { ramp: false }, 4],
    ] as const) {
      const game = apron(options);
      board(game, 'car');
      roll(game, speed, 5);
      expect(game.entry('cargo')!.cargo, label).toBeUndefined();
      expect(game.entry('car')!.aboard, label).toBeUndefined();
    }
  });

  it('takes one vehicle at a time', () => {
    const game2 = apron();
    board(game2, 'car');
    roll(game2, 4, 8);
    // Out of the pilot seat and onto the bike, at the ramp.
    game2.mode = 'foot';
    board(game2, 'bike');
    const bike = game2.entry('bike')!;
    bike.physics.place(game2.world, 0, 16, 0);
    roll(game2, 4, 4);
    expect(game2.entry('cargo')!.cargo).toBe('car');
    expect(bike.aboard).toBeUndefined();
  });

  it('carries the car in flight: it stays put, can not be entered, and never goes home', () => {
    const game = apron();
    board(game, 'car');
    roll(game, 4, 8);
    const before = inPlane(game, 'car');
    const plane = game.entry('cargo')!;
    plane.physics.body.position = plane.physics.body.position.add(new V3(0, 400, 0));
    plane.physics.body.velocity = new V3(0, 0, -60);
    (plane.physics as Plane).airborne = true;
    game.eye = { x: 5000, y: 10, z: 5000, dx: 1, dz: 0 };
    hold(game, [], 3);
    const after = inPlane(game, 'car');
    expect(after.sub(before).length()).toBeLessThan(0.05);
    expect(game.entry('car')!.aboard).toBe('cargo');
    // Its wheels come along too, under the car.
    const carBody = game.entry('car')!.physics;
    for (const w of carBody.wheels) expect(w.center.sub(carBody.body.position).length()).toBeLessThan(3);
    const car = game.entry('car')!.physics.body.position;
    Object.assign(game.walker, { x: car.x + 1, z: car.z });
    game.mode = 'foot';
    expect(game.nearby()).not.toBe('car');
  });

  it('drives out down the ramp with E, or leaves you on foot with the ramp up', () => {
    const game = apron();
    board(game, 'car');
    roll(game, 4, 8);
    expect(game.mode).toBe('cargo');
    hold(game, ['Space'], 1);
    game.interact();
    hold(game, [], 3);
    expect(game.mode).toBe('car');
    expect(game.entry('car')!.aboard).toBeUndefined();
    expect(game.entry('cargo')!.cargo).toBeUndefined();
    const at = inPlane(game, 'car');
    expect(at.z).toBeGreaterThan(hercules.hold!.back + 3);
    expect(game.entry('car')!.physics.body.position.y).toBeLessThan(2);
    // Again, but raise the ramp first: you leave on foot and the car stays aboard.
    const second = apron();
    board(second, 'car');
    roll(second, 4, 8);
    second.toggleRamp();
    hold(second, [], 3.2);
    second.interact();
    expect(second.mode).toBe('foot');
    expect(second.entry('car')!.aboard).toBe('cargo');
  });
});

describe('jumping with the parachute', () => {
  /** The player flying the Hercules north at 600 m above flat ground, ramp down. */
  function inFlight(height = 600) {
    const game = apron({ ramp: false });
    board(game, 'cargo');
    const plane = game.entry('cargo')!;
    const p = plane.physics as Plane;
    p.body.position = p.body.position.add(new V3(0, height, 0));
    p.body.velocity = new V3(0, 0, -60);
    p.airborne = true;
    p.engine = 0.6;
    p.controls = { ...p.controls, throttle: 0.6 };
    plane.rampDown = true;
    plane.ramp = 1;
    game.center();
    return { game, plane, p };
  }

  it('jumps out the back with double E when the ramp is down in the air', () => {
    const { game, p } = inFlight();
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    const w = game.walker;
    expect(w.fall).toBeTruthy();
    expect(w.fall!.opened).toBe(false);
    expect(w.y).toBeGreaterThan(p.body.position.y - 15);
    expect(w.y).toBeLessThan(p.body.position.y);
  });

  it('opens with a fresh E and sinks under 6 m/s within 3 s, then dives, brakes and turns (specs/54-steerable-canopy.md)', () => {
    const { game } = inFlight();
    game.interact();
    game.interact();
    hold(game, [], 3);
    expect(game.walker.fall!.opened).toBe(false);
    expect(game.walker.vy).toBeLessThan(-15);
    game.interact();
    expect(game.walker.fall!.opened).toBe(true);
    expect(game.mode).toBe('foot');
    hold(game, [], 3);
    expect(game.walker.vy).toBeGreaterThan(-6);
    const glide = () => Math.hypot(game.walker.fall!.vx, game.walker.fall!.vz);
    hold(game, [], 8);
    expect(Math.abs(glide() - canopyRules.trim.ahead)).toBeLessThan(1);
    expect(Math.abs(-game.walker.vy - canopyRules.trim.sink)).toBeLessThan(1);
    hold(game, ['KeyW'], 6);
    expect(glide()).toBeGreaterThan(14);
    expect(-game.walker.vy).toBeGreaterThan(7);
    hold(game, ['KeyS'], 8);
    expect(Math.abs(glide() - canopyRules.brakes.ahead)).toBeLessThan(0.5);
    expect(Math.abs(-game.walker.vy - canopyRules.brakes.sink)).toBeLessThan(0.5);
    hold(game, [], 4);
    const yaw = game.walker.yaw;
    hold(game, ['KeyD'], 3);
    // Turning right: forward is (−sin yaw, −cos yaw), so the yaw goes down.
    expect(Math.atan2(Math.sin(game.walker.yaw - yaw), Math.cos(game.walker.yaw - yaw))).toBeLessThan(-1.2);
    expect(game.walker.fall!.wing!.bank).toBeGreaterThan(0.6);
  });

  it('also opens with Space', () => {
    const { game } = inFlight();
    game.interact();
    game.interact();
    hold(game, [], 1);
    hold(game, ['Space'], 0.1);
    expect(game.walker.fall!.opened).toBe(true);
  });

  it('stays closed while Space is still held from the cockpit, until it is pressed again', () => {
    const { game } = inFlight();
    hold(game, ['Space'], 0.1);
    game.interact();
    game.interact();
    hold(game, ['Space'], 2);
    expect(game.walker.fall!.opened).toBe(false);
    hold(game, [], 0.1);
    hold(game, ['Space'], 0.1);
    expect(game.walker.fall!.opened).toBe(true);
  });

  it('bails out of the side door with the ramp up', () => {
    const { game, plane, p } = inFlight();
    plane.rampDown = false;
    plane.ramp = 0;
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    const w = game.walker;
    expect(w.fall?.opened).toBe(false);
    // Out beside the fuselage, at about its height, carried along at its speed.
    const local = p.body.orientation.unrotate(new V3(w.x, w.y, w.z).sub(p.body.position));
    expect(Math.abs(local.x)).toBeGreaterThan(hercules.fuselageRadius ?? 0.9);
    expect(Math.abs(local.y)).toBeLessThan(4);
    expect(w.fall!.vz).toBeCloseTo(-60, 0);
    expect(plane.autopilot).toBeTruthy();
  });

  it('never opens by itself: you fall at 120 mph all the way down and hit hard', () => {
    const { game } = inFlight(600);
    game.interact();
    game.interact();
    let fastest = 0;
    for (let t = 0; t < 60 && game.walker.fall; t += 1 / 60) {
      fastest = Math.max(fastest, -game.walker.vy);
      expect(game.walker.fall.opened).toBe(false);
      hold(game, [], 1 / 60);
    }
    // 120 mph is 53.6 m/s.
    expect(fastest).toBeGreaterThan(52.5);
    expect(fastest).toBeLessThan(53.7);
    expect(game.walker.fall).toBeNull();
    expect(game.knockedOut).toBeGreaterThan(0);
  });

  it('lands you on your feet under the canopy', () => {
    const { game } = inFlight(400);
    game.interact();
    game.interact();
    hold(game, [], 2);
    game.interact();
    for (let t = 0; t < 200 && game.walker.fall; t += 1 / 60) hold(game, [], 1 / 60);
    expect(game.walker.fall).toBeNull();
    expect(game.knockedOut).toBe(0);
    expect(game.health).toBe(100);
    expect(game.walker.y).toBeCloseTo(game.world.ground(game.walker.x, game.walker.z, 1e4).y, 1);
  });

  it('knocks you out if you hit the ground at 20 m/s', () => {
    const game = apron({ ramp: false });
    game.walker.fall = { vx: 0, vz: 0, opened: false, open: 0 };
    game.walker.y = 12;
    game.walker.vy = -20;
    hold(game, [], 2);
    expect(game.knockedOut).toBeGreaterThan(0);
  });

  // Out of a plane skimming the ground at 70 m/s, you landed standing; out of a car at 15 m/s
  // you were hurt. The ground is as hard sideways as it is from above.
  it('hurts and tumbles you landing fast sideways without a canopy, as jumping out of a car would', () => {
    const land = (vx: number) => {
      const game = apron({ ramp: false });
      // Out on open ground, clear of the plane and the cars.
      Object.assign(game.walker, { x: 60, z: -60, yaw: -Math.PI / 2 });
      game.walker.fall = { vx, vz: 0, opened: false, open: 0 };
      game.walker.y = game.world.ground(game.walker.x, game.walker.z, 1e4).y + 0.5;
      game.walker.vy = -4;
      hold(game, [], 0.5);
      return game;
    };
    const slow = land(3);
    expect(slow.health).toBe(100);
    expect(slow.walker.tumble).toBeNull();
    const fast = land(15);
    // As leaving a car at 15 m/s: 0.45 × (15 − 4)² ≈ 54.
    expect(fast.health).toBeLessThan(50);
    expect(fast.health).toBeGreaterThan(40);
    expect(fast.walker.tumble).not.toBeNull();
    expect(land(70).knockedOut).toBeGreaterThan(0);
  });

  /** On open ground under a full canopy facing east, `height` up, gliding `ahead` east and sinking `sink`. */
  function landing(ahead: number, sink: number, height = 0.5) {
    const game = apron({ ramp: false });
    // Facing east, gliding east: forward is (−sin yaw, −cos yaw).
    Object.assign(game.walker, { x: 60, z: -60, yaw: -Math.PI / 2, airborne: true });
    game.walker.fall = { vx: ahead, vz: 0, opened: true, open: 1 };
    game.walker.y = game.world.ground(game.walker.x, game.walker.z, 1e4).y + height;
    game.walker.vy = -sink;
    return game;
  }

  it('lets you land hands up under a full canopy unhurt', () => {
    const game = landing(canopyRules.trim.ahead, canopyRules.trim.sink);
    hold(game, [], 0.5);
    expect(game.walker.fall).toBeNull();
    expect(game.health).toBe(100);
    expect(game.walker.tumble).toBeNull();
  });

  it('tumbles and hurts you landing out of a dive', () => {
    const game = landing(15, 8, 0.1);
    hold(game, ['KeyW'], 0.5);
    expect(game.walker.fall).toBeNull();
    expect(game.walker.tumble).not.toBeNull();
    expect(game.health).toBeLessThan(85);
    expect(game.health).toBeGreaterThan(60);
    expect(game.knockedOut).toBe(0);
  });

  it('lands you softly on a flare, and says so', () => {
    // Hands up 6 m over the ground; S as it comes in 1.5 m up, and the canopy flies level.
    const game = landing(canopyRules.trim.ahead, canopyRules.trim.sink, 6);
    for (let t = 0; t < 5 && game.walker.fall; t += 1 / 60) {
      const low = game.heightOverLanding() < 1.5;
      hold(game, low ? ['KeyS'] : [], 1 / 60);
    }
    expect(game.walker.fall).toBeNull();
    expect(game.health).toBe(100);
    expect(game.walker.tumble).toBeNull();
    expect(game.notice).toBe('Nice flare!');
  });

  describe('onto a rooftop', () => {
    /** A 12 m building, 20 m square around (0, -100), and you under a full canopy over it. */
    function overRoof(x = 0, z = -92, height = 20) {
      const game = testGame({ boxes: [[-10, -110, 10, -90, 12]] });
      game.resume();
      Object.assign(game.walker, { x, z, y: height, vy: -5, yaw: 0, airborne: true, fall: { vx: 0, vz: 0, opened: true, open: 1 } });
      return game;
    }
    const down = (game: Simulation, keys: string[] = []) => {
      for (let t = 0; t < 30 && game.walker.fall; t += 1 / 60) hold(game, keys, 1 / 60);
    };

    it('lands you on its roof, on your feet, and you can walk around up there', () => {
      const game = overRoof();
      // S brakes the glide to 4.5 m/s forward, 3 m/s down: from 20 m, about 12 m north, still over the roof.
      down(game, ['KeyS']);
      expect(game.walker.fall).toBeNull();
      expect(game.walker.y).toBeCloseTo(12, 1);
      expect(game.walker.tumble).toBeNull();
      expect(game.knockedOut).toBe(0);
      const z = game.walker.z;
      expect(z).toBeGreaterThan(-110);
      hold(game, ['KeyW'], 1);
      expect(game.walker.z).toBeLessThan(z - 1);
      expect(game.walker.y).toBeCloseTo(12, 1);
    });

    it('drops you to the ground when you walk off its edge', () => {
      const game = overRoof(0, -92, 17);
      down(game, ['KeyS']);
      expect(game.walker.y).toBeCloseTo(12, 1);
      // Turn round and walk off its south edge, at z = -90.
      game.walker.yaw = Math.PI;
      hold(game, ['KeyW'], 4);
      expect(game.walker.z).toBeGreaterThan(-89);
      expect(game.walker.y).toBeCloseTo(0, 1);
    });

    it('pushes you out of its walls as you come down past them, onto the ground outside', () => {
      // Just outside the east wall, gliding west into it.
      const game = overRoof(10.5, -100, 10);
      game.walker.yaw = Math.PI / 2;
      down(game, ['KeyW']);
      expect(game.walker.fall).toBeNull();
      expect(game.walker.x).toBeGreaterThan(10);
      expect(game.walker.y).toBeCloseTo(0, 1);
    });

    it('keeps a knockdown on the roof on top of it', () => {
      const game = overRoof(0, -100, 14);
      down(game);
      expect(game.walker.y).toBeCloseTo(12, 1);
      game.tumble(new V3(3, 2, 0), 'tuck');
      hold(game, [], 3);
      expect(game.walker.y).toBeGreaterThan(11.5);
    });
  });

  it('leaves the empty plane flying level on its heading', () => {
    const { game, p } = inFlight(800);
    const height = p.body.position.y,
      heading = p.body.yaw;
    game.interact();
    game.interact();
    // Watch it go (otherwise, out of sight, it would go home).
    for (let t = 0; t < 20; t += 1 / 60) {
      const b = p.body.position;
      game.eye = { x: b.x, y: b.y, z: b.z + 80, dx: 0, dz: -1 };
      hold(game, [], 1 / 60);
    }
    expect(Math.abs(p.body.position.y - height)).toBeLessThan(30);
    expect(Math.abs(Math.atan2(Math.sin(p.body.yaw - heading), Math.cos(p.body.yaw - heading)))).toBeLessThan(10 * rad);
    expect(p.crashed).toBe(false);
  });
});

import { Fires } from '../../src/gameplay/fires';

describe('retardant (specs/27-cargo-plane.md#retardant)', () => {
  /** The tanker flying north (−z) at 60 m/s, 60 m over the flat ground, you at the controls. */
  function flying(model: 'tanker' | 'spooky' = 'tanker') {
    const game = testGame({}, [
      { id: 'cargo', model, x: 0, z: 0, yaw: 0 },
      { id: 'car', model: 'sedan', x: 30, z: 200, yaw: 0 },
    ]);
    game.resume();
    hold(game, [], 0.5);
    board(game, 'cargo');
    const p = game.entry('cargo')!.physics as Plane;
    p.body.position = new V3(0, 60, 0);
    p.body.velocity = new V3(0, 0, -60);
    p.airborne = true;
    return game;
  }

  it('pours from the belly every 0.1 s while the click is held, landing 50–110 m beyond where each left within 5 s', () => {
    const game = flying();
    const shots: { from: V3; to: V3; time?: number }[] = [];
    for (let t = 0; t < 1; t += 1 / 60) {
      game.step(1 / 60, new Set(['Mouse0']));
      shots.push(...game.shots.filter((s) => s.weapon === 'retardant'));
      game.shots.length = 0;
    }
    expect(shots.length).toBeGreaterThanOrEqual(9);
    expect(shots.length).toBeLessThanOrEqual(11);
    for (const s of shots) {
      const ahead = s.from.z - s.to.z;
      expect(ahead).toBeGreaterThan(50);
      expect(ahead).toBeLessThan(110);
      expect(Math.abs(s.to.x - s.from.x)).toBeLessThan(5);
      expect(s.to.y).toBeCloseTo(0, 0);
      expect(s.time!).toBeLessThan(5);
      // Out of the belly, about where the airplane is (climbing a little at this speed).
      expect(Math.abs(s.from.y - 60)).toBeLessThan(8);
    }
    // Let go of U, and it stops.
    hold(game, [], 0.5);
    expect(game.shots.some((s) => s.weapon === 'retardant')).toBe(false);
  });

  it('puts out the fire where it lands, and a burning car there, and coats the ground for a wildfire', () => {
    const game = flying();
    const fires = new Fires();
    game.fires = fires;
    // A line of fire where the drop comes down (the first burst lands about 90 m on), and one far beyond it.
    for (let z = -92; z >= -148; z -= 8) fires.ignite(0, 0, z, 1);
    const far = fires.ignite(0, 0, -900, 1)[0];
    const car = game.entry('car')!;
    car.physics.place(game.world, 4, -100, 0);
    car.burning = 20;
    const coated: { x: number; z: number; r: number }[] = [];
    game.onRetardant = (x, z, r) => coated.push({ x, z, r });
    hold(game, ['Mouse0'], 1);
    hold(game, [], 6);
    expect(fires.burning.map((p) => p.id)).toEqual([far.id]);
    expect(car.burning).toBeUndefined();
    expect(coated.length).toBeGreaterThanOrEqual(9);
    for (const c of coated) expect(c.r).toBe(12);
  });

  it('shows where it would land: a burst let go lands within 3 m of the ring (specs/63-fire-season.md#danger-close)', () => {
    const game = flying();
    const aim = game.retardantAim()!;
    expect(aim.radius).toBe(12);
    hold(game, ['Mouse0'], 1 / 60);
    const shot = game.shots.find((s) => s.weapon === 'retardant')!;
    expect(Math.hypot(shot.to.x - aim.x, shot.to.z - aim.z)).toBeLessThan(3);
    expect(flying('spooky').retardantAim()).toBeNull();
    const parked = testGame({}, [{ id: 'cargo', model: 'tanker', x: 0, z: 0, yaw: 0 }]);
    parked.resume();
    board(parked, 'cargo');
    expect(parked.retardantAim()).toBeNull();
  });

  it('is only the tanker’s: a click in Spooky drops none', () => {
    const game = flying('spooky');
    hold(game, ['Mouse0'], 1);
    expect(game.shots.some((s) => s.weapon === 'retardant')).toBe(false);
  });
});
