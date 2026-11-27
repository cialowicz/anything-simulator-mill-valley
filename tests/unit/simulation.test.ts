import { describe, it, expect } from 'vitest';
import { V3 } from '../../src/physics/math';
import { Plane } from '../../src/physics/plane';
import { dt, hold, testGame } from './helpers';

describe('exploration', () => {
  it('starts next to the Maluch and keeps the view through a safe handoff', () => {
    const game = testGame();
    game.resume();
    game.toggleView();
    expect(game.nearby()).toBe('maluch');
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.firstPerson).toBe(true);
    hold(game, ['KeyW'], 1);
    expect(game.active.speed).toBeGreaterThan(2);
    game.reset();
    hold(game, [], 0.5);
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.firstPerson).toBe(true);
  });

  it('walks, runs, jumps and is stopped by buildings', () => {
    const game = testGame({ boxes: [[-5, -30, 15, -20, 6]] });
    game.resume();
    hold(game, ['KeyW'], 1);
    expect(game.walker.z).toBeCloseTo(-4.2, 0);
    hold(game, ['KeyW', 'ShiftLeft'], 1);
    expect(game.walker.z).toBeLessThan(-10);
    hold(game, ['KeyW'], 10);
    expect(game.walker.z).toBeGreaterThan(-19.7);
    game.step(dt, new Set(['Space']));
    hold(game, [], 0.3);
    expect(game.walker.y).toBeGreaterThan(0.3);
    hold(game, [], 1.5);
    expect(game.walker.y).toBeCloseTo(0);
  });

  it('pauses movement and the race clock', () => {
    const game = testGame();
    game.resume();
    game.mode = 'pickup';
    game.gate(0);
    const z = game.active.z;
    game.pause();
    game.step(1, new Set(['KeyW']));
    expect(game.elapsed).toBe(0);
    expect(game.active.z).toBe(z);
  });

  it('accepts ordered pickup gates and keeps a best time through reset', () => {
    const game = testGame();
    game.resume();
    game.mode = 'maluch';
    game.gate(0);
    expect(game.nextGate).toBe(0);
    game.mode = 'pickup';
    game.gate(0);
    game.gate(4);
    expect(game.nextGate).toBe(1);
    game.step(0.1, new Set());
    for (const i of [1, 2, 3, 4]) game.gate(i);
    expect(game.best).toBeCloseTo(0.1);
    game.reset();
    expect(game.best).toBeCloseTo(0.1);
    expect(game.nextGate).toBe(0);
  });

  it('times a real drive through every gate in the pickup', () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint('pickup', -1));
    game.interact();
    expect(game.mode).toBe('pickup');
    hold(game, ['KeyW'], 12);
    expect(game.result).not.toBeNull();
    expect(game.result!).toBeGreaterThan(3);
    expect(game.best).toBe(game.result);
  });

  it('keeps the car heading during mouse look and ignores look while paused', () => {
    const game = testGame();
    game.resume();
    game.interact();
    const yaw = game.active.yaw;
    game.look(100, 10);
    expect(game.lookYaw).not.toBe(0);
    hold(game, [], 0.2);
    expect(game.active.yaw).toBeCloseTo(yaw, 5);
    game.pause();
    const look = game.lookYaw;
    game.look(100, 100);
    expect(game.lookYaw).toBe(look);
  });
});

describe('racing a time trial again', () => {
  it('sets the car you drive down stopped where asked, damage and all, but not a wrecked one', () => {
    const game = testGame();
    game.resume();
    game.interact();
    hold(game, ['KeyW'], 1.5);
    const e = game.current!;
    e.condition = 60;
    expect(game.placeVehicle(30, -40, Math.PI / 2)).toBe(true);
    const b = e.physics.body;
    expect(b.position.x).toBeCloseTo(30, 1);
    expect(b.position.z).toBeCloseTo(-40, 1);
    expect(b.yaw).toBeCloseTo(Math.PI / 2, 2);
    expect(b.velocity.length()).toBeLessThan(0.01);
    expect(e.condition).toBe(60);
    e.condition = 0;
    expect(game.placeVehicle(0, -60, 0)).toBe(false);
    expect(b.position.z).toBeCloseTo(-40, 1);
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.placeVehicle(0, -60, 0)).toBe(false);
  });
});

describe('flying', () => {
  function inPlane() {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint('plane', -1));
    game.interact();
    expect(game.mode).toBe('plane');
    return game;
  }

  it('steers the aim with the mouse instead of the camera', () => {
    const game = inPlane();
    game.flight = 'aim';
    game.look(-200, 100);
    expect(game.aimYaw).toBeGreaterThan(0.3);
    expect(game.aimPitch).toBeGreaterThan(0.1);
    expect(game.lookYaw).toBe(0);
  });

  it('scales the mouse by the sensitivity setting and can turn the yoke off', () => {
    const game = inPlane();
    game.flight = 'aim';
    game.center();
    const before = game.aimYaw;
    game.look(-100, 0);
    const normal = game.aimYaw - before;
    game.sensitivity = 2;
    game.look(-100, 0);
    expect(game.aimYaw - before - normal).toBeCloseTo(normal * 2, 6);
    game.center();
    const pitch = game.aimPitch;
    game.yoke = false;
    game.look(0, 100);
    expect(game.aimPitch).toBeLessThan(pitch);
    game.yoke = true;
    game.look(0, 200);
    expect(game.aimPitch).toBeGreaterThan(pitch);
  });

  it('takes off with W and the mouse, then flies', () => {
    const game = inPlane();
    game.look(0, 110);
    hold(game, ['KeyW'], 2);
    hold(game, [], 35);
    const plane = game.plane!;
    expect(plane.airborne).toBe(true);
    expect(game.active.y).toBeGreaterThan(30);
    expect(plane.controls.throttle).toBe(1);
  });

  it('completes a landing only after stopping on the runway', () => {
    for (const [x, onRunway] of [
      [30, true],
      [300, false],
    ] as const) {
      const game = inPlane();
      const plane = game.plane!;
      plane.body.position = new V3(x, plane.cgHeight + 0.5, -400);
      plane.body.velocity = new V3(0, -1.2, -26);
      plane.airborne = true;
      hold(game, [], 1.5);
      expect(plane.landed).toBe(true);
      hold(game, ['Space'], 20);
      expect(game.entry('plane')!.complete).toBe(onRunway);
      game.interact();
      expect(game.mode).toBe('foot');
    }
  });

  it('freezes the aircraft after a crash until reset', () => {
    const game = inPlane();
    const plane = game.plane!;
    plane.body.position = new V3(300, plane.cgHeight + 0.5, -400);
    plane.body.velocity = new V3(0, -8, -26);
    plane.airborne = true;
    hold(game, [], 0.5);
    expect(plane.crashed).toBe(true);
    const z = game.active.z;
    hold(game, ['KeyW'], 1);
    expect(game.active.z).toBe(z);
    game.reset();
    expect(plane.crashed).toBe(false);
    expect(game.active.z).toBeCloseTo(-200, 0);
    expect(game.entry('plane')!.physics).toBeInstanceOf(Plane);
  });

  it('warns past the map edge and crashes much farther out', () => {
    const game = inPlane();
    const plane = game.plane!;
    plane.airborne = true;
    plane.body.position = new V3(5500, 300, 0);
    plane.body.velocity = new V3(50, 0, 0);
    game.step(dt, new Set());
    expect(game.notice).toMatch(/turn back/i);
    plane.body.position = new V3(6100, 300, 0);
    game.step(dt, new Set());
    expect(plane.crashed).toBe(true);
  });
});

it('keeps the faster of two successful runs', () => {
  const game = testGame();
  game.mode = 'pickup';
  game.resume();
  for (const duration of [13, 11, 14]) {
    game.gate(0);
    game.step(duration, new Set());
    for (const gate of [1, 2, 3, 4]) game.gate(gate);
    expect(game.result).toBe(duration);
  }
  expect(game.best).toBe(11);
});

it('travels on foot to named places', () => {
  const game = testGame();
  game.resume();
  game.travel(game.layout.places[0].place);
  expect(game.walker.x).toBe(400);
  expect(game.mode).toBe('foot');
});

it('travels from a vehicle too, popping you out and leaving it parked where it was', () => {
  const game = testGame();
  game.resume();
  game.interact();
  expect(game.mode).toBe('maluch');
  hold(game, ['KeyW'], 1.5);
  const car = game.entry('maluch')!;
  const left = car.physics.body.position.clone();
  game.travel(game.layout.places[0].place);
  expect(game.mode).toBe('foot');
  expect(game.current).toBeUndefined();
  expect(game.walker).toMatchObject({ x: 400, z: 400 });
  expect(car.physics.driven).toBe(false);
  hold(game, [], 3);
  // Brakes on: it stops near where you left it.
  expect(car.physics.body.position.sub(left).length()).toBeLessThan(8);
  expect(Math.abs(car.physics.speed)).toBeLessThan(0.2);
  expect(game.walker.x).toBeCloseTo(400, 0);
});

it('travels from an airplane in flight, which flies on empty', () => {
  const game = testGame();
  game.resume();
  game.mode = 'plane';
  const e = game.entry('plane')!;
  const p = e.physics as Plane;
  p.body.position = p.body.position.add(new V3(0, 300, 0));
  p.body.velocity = new V3(0, 0, -50);
  p.airborne = true;
  p.controls = { ...p.controls, throttle: 0.8 };
  game.travel(game.layout.places[0].place);
  expect(game.mode).toBe('foot');
  expect(game.walker.fall ?? null).toBeNull();
  expect(game.walker.x).toBe(400);
  expect(e.autopilot).toBeDefined();
  const height = p.body.position.y;
  hold(game, [], 5);
  expect(p.crashed).toBe(false);
  expect(Math.abs(p.body.position.y - height)).toBeLessThan(30);
});
