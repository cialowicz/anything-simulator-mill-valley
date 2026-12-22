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

  it('pauses movement', () => {
    const game = testGame();
    game.resume();
    game.mode = 'pickup';
    const z = game.active.z;
    game.pause();
    game.step(1, new Set(['KeyW']));
    expect(game.active.z).toBe(z);
  });

  it('turns four times as far on a touch drag and respects the sensitivity setting', () => {
    const game = testGame();
    game.resume();
    const yaw = game.walker.yaw;
    game.touchLooking = true;
    game.look(80, -40);
    expect(game.walker.yaw - yaw).toBeCloseTo(-0.8);
    expect(game.lookPitch).toBeCloseTo(0.4);

    game.sensitivity = 0.5;
    game.look(-80, 40);
    expect(game.walker.yaw - yaw).toBeCloseTo(-0.4);
    expect(game.lookPitch).toBeCloseTo(0.2);

    game.touchLooking = false;
    game.look(-80, 40);
    expect(game.walker.yaw - yaw).toBeCloseTo(-0.3);
    expect(game.lookPitch).toBeCloseTo(0.15);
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

// Audit C5: a bike rack's offer beat a hang glider's nearer door, and Wren beat a nearer Birch.
describe('what E does: the nearest of several (specs/08-player-and-carjacking.md#what-e-does)', () => {
  /** On foot `away` m out from the Maluch's door, with a seasonal offer `distance` m off (or with none given). */
  function offered(away: number, distance?: number) {
    const game = testGame();
    game.resume();
    const door = game.entryPoint('maluch', -1);
    Object.assign(game.walker, { x: door.x - away, z: door.z });
    game.extraAction = () => ({ label: 'Ride the trail', run: () => {}, distance });
    return game;
  }

  it('a seasonal offer nearer than a vehicle door wins, and a farther one steps aside for the door', () => {
    expect(offered(0, 1).eAction()).toEqual({ kind: 'target', id: 'maluch' });
    expect(offered(2, 0.5).eAction()).toEqual({ kind: 'extra', label: 'Ride the trail' });
    // One with no place of its own (Santa's rescue) keeps its turn before the door, as before.
    expect(offered(0).eAction()).toEqual({ kind: 'extra', label: 'Ride the trail' });
  });

  it('a seasonal offer nearer than the person you could talk to wins, a farther one waits its turn', () => {
    const talk = (distance: number) => {
      const game = offered(10, distance);
      expect(game.nearby()).toBeUndefined();
      game.story = { step: () => {}, talkable: () => ({ id: 'wren', distance: 2, name: 'Wren' }) };
      return game.eAction();
    };
    expect(talk(3)).toEqual({ kind: 'talk', id: 'wren', name: 'Wren' });
    expect(talk(1)).toEqual({ kind: 'extra', label: 'Ride the trail' });
  });
});

describe('E in a start gate', () => {
  it('starts the race rather than getting you out, but never from a burning car', () => {
    const game = testGame();
    game.resume();
    game.interact();
    const e = game.current!;
    let started = 0;
    game.raceOffer = () => 'Miller Avenue Sprint';
    game.raceAct = () => void started++;
    expect(game.raceCall).toBe('Miller Avenue Sprint');
    // Moving or not, with one press.
    hold(game, ['KeyW'], 1.5);
    game.interact();
    expect([started, game.mode]).toEqual([1, e.id]);
    e.burning = 5;
    expect(game.raceCall).toBeNull();
    e.burning = undefined;
    game.raceOffer = () => null;
    game.placeVehicle(30, -40, 0);
    game.interact();
    expect([started, game.mode]).toEqual([1, 'foot']);
    expect(game.raceCall).toBeNull();
  });

  it('holds you on the line, gas down and all, until Go', () => {
    const game = testGame();
    game.resume();
    game.interact();
    let held = true;
    game.gridHold = () => held;
    const from = game.car!.body.position.z;
    hold(game, ['KeyW'], 3);
    expect(Math.abs(game.car!.body.position.z - from)).toBeLessThan(0.05);
    held = false;
    hold(game, ['KeyW'], 2);
    expect(Math.abs(game.car!.body.position.z - from)).toBeGreaterThan(3);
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
    expect(game.needsTow).toBe(false);
    e.condition = 0;
    // Wrecked: Delete tows it home rather than racing again.
    expect(game.needsTow).toBe(true);
    expect(game.placeVehicle(0, -60, 0)).toBe(false);
    expect(b.position.z).toBeCloseTo(-40, 1);
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.needsTow).toBe(false);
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
    game.flight = game.heliFlight = 'aim';
    game.look(-200, 100);
    expect(game.aimYaw).toBeGreaterThan(0.3);
    expect(game.aimPitch).toBeGreaterThan(0.1);
    expect(game.lookYaw).toBe(0);
  });

  it('scales the mouse by the sensitivity setting and can turn the yoke off', () => {
    const game = inPlane();
    game.flight = game.heliFlight = 'aim';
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

  it('leaves a wreck that no throttle moves after a crash, until reset', () => {
    const game = inPlane();
    const plane = game.plane!;
    plane.body.position = new V3(300, plane.cgHeight + 0.5, -400);
    plane.body.velocity = new V3(0, -8, -26);
    plane.airborne = true;
    hold(game, [], 0.5);
    expect(plane.crashed).toBe(true);
    // It scrapes to a stop as a wreck (specs/05-flight.md#take-off-landing-and-crashes)…
    hold(game, [], 3);
    const z = game.active.z;
    // …and the engine is dead.
    hold(game, ['KeyW'], 1);
    expect(Math.abs(game.active.z - z)).toBeLessThan(0.3);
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
