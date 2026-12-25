// Driving and flying by the gamepad, in the simulation (specs/87-gamepad.md#sticks-and-triggers).
import { describe, expect, it } from 'vitest';
import { padDrive } from '../../src/controls/pad-layout';
import { cutRules, type Simulation } from '../../src/gameplay/simulation';
import type { Car } from '../../src/physics/car';
import type { Plane } from '../../src/physics/plane';
import { V3 } from '../../src/physics/math';
import { dt, testGame } from './helpers';

const none: ReadonlySet<string> = new Set();
const run = (game: Simulation, seconds: number, keys = none) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};
const push = (x = 0, y = 0) => ({ x, y, side: x });

describe('driving', () => {
  const drive = (rt: number, lx = 0) => {
    const game = testGame();
    game.resume();
    game.mode = 'pickup';
    game.stick = padDrive(lx, 0, rt, 0);
    run(game, 0.2, new Set(['KeyW']));
    return (game.entry('pickup')!.physics as Car).controls;
  };
  it('gives as much gas and steering as asked', () => {
    expect(drive(0.54).throttle).toBeCloseTo(0.5, 1);
    expect(drive(1).throttle).toBeCloseTo(1, 1);
    const [some, all] = [drive(0.5, 0.5).steer, drive(0.5, 1).steer];
    expect(some).toBeGreaterThan(0.1);
    expect(all).toBeGreaterThan(some * 1.8);
  });
});

function flying(flight: Simulation['flight']) {
  const game = testGame();
  game.flight = flight;
  game.resume();
  expect(game.startFlight('plane', { x: 30, z: -200, y: 600, yaw: 0, speed: 55, throttle: 0.6 })).toBe(true);
  const plane = game.entry('plane')!.physics as Plane;
  // It knows it's in the air once it has stepped.
  run(game, dt * 2);
  expect(plane.onGround).toBe(false);
  return { game, plane };
}
const bankOf = (p: Plane) => -Math.asin(p.body.orientation.rotate(new V3(1, 0, 0)).y) * (180 / Math.PI);

describe('flying', () => {
  it.each(['pro', 'arcade'] as const)('%s: the stick is the yoke and centers when let go', (flight) => {
    const { game, plane } = flying(flight);
    game.pad = { power: 0, pedals: 0, stick: push(0.6) };
    run(game, 0.8);
    expect(bankOf(plane)).toBeGreaterThan(8);
    game.pad = { power: 0, pedals: 0, stick: push() };
    run(game, dt);
    expect(game.yokeRoll).toBe(0);
    // Back raises the nose, or forward with Pull back to climb off.
    game.pad = { power: 0, pedals: 0, stick: push(0, -0.5) };
    run(game, dt * 2);
    expect(game.yokePitch).toBeCloseTo(0.5);
    game.yoke = false;
    run(game, dt * 2);
    expect(game.yokePitch).toBeCloseTo(-0.5);
  });

  it('moves the throttle as fast as the trigger is pulled, and holds it', () => {
    const change = (power: number) => {
      const { game, plane } = flying('pro');
      const before = plane.controls.throttle;
      game.pad = { power, pedals: 0, stick: push() };
      run(game, 0.5);
      return plane.controls.throttle - before;
    };
    expect(change(0)).toBeCloseTo(0);
    expect(change(0.5)).toBeCloseTo(0.125, 1);
    expect(change(1)).toBeCloseTo(0.25, 1);
    expect(change(-1)).toBeCloseTo(-0.25, 1);
  });

  it('has the rudder on the pedals, and in the air only there', () => {
    const { game, plane } = flying('pro');
    game.pad = { power: 0, pedals: 1, stick: push() };
    run(game, dt * 2);
    expect(plane.controls.yaw).toBe(1);
    game.pad = { power: 0, pedals: 0, stick: push(1) };
    run(game, dt * 2);
    expect(plane.controls.yaw).toBe(0);
  });

  it('on the ground steers by the stick, and brakes as far as LT goes', () => {
    const game = testGame();
    game.flight = 'pro';
    game.resume();
    game.mode = 'plane';
    const plane = game.entry('plane')!.physics as Plane;
    run(game, 0.5);
    game.pad = { power: -0.4, pedals: 0, stick: push(0.5) };
    run(game, 1);
    expect(plane.onGround).toBe(true);
    expect(plane.controls.brake).toBeCloseTo(0.4, 1);
    game.pad = { power: 0.2, pedals: 0, stick: push(0.5) };
    run(game, dt * 2);
    expect(plane.controls.steer).toBeCloseTo(0.5);
  });

  it('never uses the taxi speed hold or the lever, which are for thumbs', () => {
    const { game } = flying('pro');
    const lever = { ...game.lever };
    game.pad = { power: 1, pedals: 1, stick: push(1, 1) };
    run(game, 0.5);
    expect(game.lever).toEqual(lever);
  });

  it('does nothing in the black of a cut, and works again after', () => {
    const { game, plane } = flying('pro');
    const throttle = plane.controls.throttle;
    game.cut('Later');
    const pad = { power: 1, pedals: 1, stick: push(1, 1) };
    game.pad = pad;
    run(game, cutRules.hold - 0.2);
    expect(Math.abs(bankOf(plane))).toBeLessThan(4);
    expect(plane.controls.throttle).toBeCloseTo(throttle);
    expect(game.pad).toBe(pad);
    run(game, 1);
    expect(Math.abs(bankOf(plane))).toBeGreaterThan(8);
  });
});
