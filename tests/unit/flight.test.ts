import { describe, expect, it } from 'vitest';
import { Plane, mouseAim } from '../../src/physics/plane';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';

const dt = 1 / 120;
const rad = Math.PI / 180;
/** World direction for a heading (yaw, 0 = north, positive left) and elevation. */
const direction = (yaw: number, elevation: number) =>
  new V3(-Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), -Math.cos(yaw) * Math.cos(elevation));

function fly(plane: Plane, world: PhysicsWorld, seconds: number, aim: V3 | null, throttle: number, each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) {
    const c = aim ? mouseAim(plane, aim) : { pitch: 0, roll: 0, yaw: 0, steer: 0 };
    plane.controls = { ...plane.controls, ...c, throttle, brake: 0 };
    plane.step(dt, world);
    each?.(t);
  }
}

function cruising(spec: PlaneSpec, speed: number, altitude = 500) {
  const plane = new Plane(spec);
  const world = flatWorld();
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  plane.body.position = new V3(0, altitude, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  plane.engine = 0.7;
  return { plane, world };
}

describe('on the ground', () => {
  it.each([specs.plane, specs.jet].map((s) => [s.name, s] as const))('%s rests level on its gear', (_, spec) => {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    fly(plane, world, 2, null, 0);
    expect(plane.wheels.every((w) => w.contact)).toBe(true);
    expect(Math.abs(Math.asin(plane.body.forward.y))).toBeLessThan(1 * rad);
    expect(plane.wheels[1].load + plane.wheels[2].load).toBeGreaterThan(2 * plane.wheels[0].load);
    expect(plane.crashed).toBe(false);
  });

  it.each([
    [specs.plane, 22, 30, 600],
    [specs.jet, 42, 56, 850],
  ] as const)('%s takes off with the aim raised', (spec, low, high, distance) => {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    // Record the last moment a wheel still touched before the airplane became airborne.
    let liftoff: { speed: number; z: number } | null = null;
    let touching = { speed: 0, z: 0 };
    fly(plane, world, 40, direction(0, 10 * rad), 1, () => {
      if (plane.onGround) touching = { speed: plane.airspeed, z: plane.body.position.z };
      if (!liftoff && plane.airborne) liftoff = touching;
    });
    expect(liftoff).not.toBeNull();
    expect(liftoff!.speed).toBeGreaterThanOrEqual(low);
    expect(liftoff!.speed).toBeLessThanOrEqual(high);
    expect(-liftoff!.z).toBeLessThan(distance);
    expect(plane.crashed).toBe(false);
    expect(plane.body.position.y).toBeGreaterThan(20);
  });

  it('steers the nose wheel toward the aim while taxiing', () => {
    const world = flatWorld();
    const plane = new Plane(specs.plane);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    fly(plane, world, 8, direction(-60 * rad, 0), 0.35);
    expect(plane.body.yaw).toBeLessThan(-30 * rad);
    expect(plane.airborne).toBe(false);
  });
});

describe('tail-strike protection', () => {
  it('never pitches past 12° on the ground or just after a bounce, however high the aim', () => {
    const world = flatWorld();
    const plane = new Plane(specs.jet);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    let worst = 0;
    fly(plane, world, 25, direction(0, 40 * rad), 1, () => {
      if (plane.clearance < 2) worst = Math.max(worst, Math.asin(plane.body.forward.y));
    });
    expect(worst).toBeLessThan(12.5 * rad);
    expect(plane.crashed).toBe(false);
    expect(plane.airborne).toBe(true);
  });
});

describe('mouse aim in the air', () => {
  it.each([
    [specs.plane, 50],
    [specs.jet, 110],
  ] as const)('%s banks into a 90° turn and levels out', (spec, speed) => {
    const { plane, world } = cruising(spec, speed);
    let banked = false;
    fly(plane, world, 25, direction(-90 * rad, 0), 0.75, () => {
      if (plane.body.right.y < -Math.sin(20 * rad)) banked = true;
    });
    expect(banked).toBe(true);
    expect(plane.body.yaw).toBeLessThan(-80 * rad);
    expect(Math.abs(Math.asin(plane.body.right.y))).toBeLessThan(15 * rad);
    expect(plane.crashed).toBe(false);
  });

  it('climbs, descends, and roughly holds altitude on the horizon', () => {
    for (const [elevation, check] of [
      [10, (dy: number) => dy > 50],
      [-5, (dy: number) => dy < -30],
      [0, (dy: number) => Math.abs(dy) < 60],
    ] as const) {
      const { plane, world } = cruising(specs.plane, 50);
      fly(plane, world, 20, direction(0, elevation * rad), elevation > 0 ? 1 : 0.7);
      expect(check(plane.body.position.y - 500)).toBe(true);
    }
  });

  it('stalls when the nose is held high without power, then the nose drops', () => {
    const { plane, world } = cruising(specs.plane, 40);
    let stalled = false,
      dropped = false;
    for (let t = 0; t < 20; t += dt) {
      plane.controls = { throttle: 0, pitch: 1, roll: 0, yaw: 0, steer: 0, brake: 0 };
      plane.step(dt, world);
      if (plane.stalled) stalled = true;
      if (stalled && plane.body.forward.y < -0.05) dropped = true;
    }
    expect(stalled).toBe(true);
    expect(dropped).toBe(true);
  });
});

describe('touchdowns', () => {
  function approach(options: { sink: number; bank?: number; world?: PhysicsWorld }) {
    const world = options.world ?? flatWorld();
    const plane = new Plane(specs.plane);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.orientation = Quat.fromYawPitchRoll(0, 4 * rad, (options.bank ?? 0) * rad);
    plane.body.position = new V3(0, world.ground(0, 0, 100).y + specs.plane.cgHeight + 0.6, 0);
    plane.body.velocity = new V3(0, -options.sink, -27);
    plane.airborne = true;
    plane.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0 };
    for (let t = 0; t < 2; t += dt) plane.step(dt, world);
    return { plane, world };
  }

  it('lands gently and brakes to a stop', () => {
    const { plane, world } = approach({ sink: 1.5 });
    expect(plane.crashed).toBe(false);
    expect(plane.landed).toBe(true);
    expect(plane.airborne).toBe(false);
    plane.controls = { ...plane.controls, brake: 1 };
    for (let t = 0; t < 30 && plane.airspeed > 0.4; t += dt) plane.step(dt, world);
    expect(plane.airspeed).toBeLessThan(0.5);
  });

  it('crashes on a hard, banked, or wet touchdown', () => {
    expect(approach({ sink: 7 }).plane.crashed).toBe(true);
    expect(approach({ sink: 1.5, bank: 30 }).plane.crashed).toBe(true);
    const bay = flatWorld({ height: () => -2, waterLevel: 0 });
    const wet = approach({ sink: 1.5, world: bay }).plane;
    expect(wet.crashed).toBe(true);
    expect(wet.crashReason).toMatch(/water/i);
  });

  it('crashes into buildings and freezes until reset', () => {
    const world = flatWorld({ boxes: [[-20, -60, 20, -40, 30]] });
    const { plane } = cruising(specs.plane, 45, 10);
    for (let t = 0; t < 3; t += dt) plane.step(dt, world);
    expect(plane.crashed).toBe(true);
    const frozen = plane.body.position.clone();
    plane.step(dt, world);
    expect(plane.body.position).toEqual(frozen);
  });
});

import { hold, testGame } from './helpers';

describe('the rudder', () => {
  /** The test town's Cessna, cruising north at 500 m with the player at the controls. */
  function airborne() {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    const e = game.entry('plane')!;
    const plane = e.physics as Plane;
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 500, 0);
    plane.body.velocity = new V3(0, 0, -45);
    plane.airborne = true;
    plane.engine = 0.7;
    plane.controls = { ...plane.controls, throttle: 0.7 };
    game.center();
    hold(game, [], 1);
    return { game, plane };
  }
  const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  it('yaws the nose with A and D in the air, the aim following the flight path, and settles calmly on release', () => {
    for (const [key, sign] of [
      ['KeyD', -1],
      ['KeyA', 1],
    ] as const) {
      const { game, plane } = airborne();
      const start = plane.body.yaw;
      let bank = 0;
      for (let t = 0; t < 3; t += 1 / 60) {
        hold(game, [key], 1 / 60);
        bank = Math.max(bank, Math.abs(Math.asin(plane.body.right.y)));
      }
      const swung = turn(start, plane.body.yaw);
      // Positive yaw is to the left.
      expect(swung * sign).toBeGreaterThan(20 * rad);
      expect(bank).toBeLessThan(30 * rad);
      // A steady skid, as with a real rudder: the nose at most about 20° off the flight path…
      const v = plane.body.velocity;
      const track = Math.atan2(-v.x, -v.z);
      expect(Math.abs(turn(track, plane.body.yaw))).toBeLessThan(20 * rad);
      // …and the aim circle shows where the airplane is actually going.
      expect(Math.abs(turn(track, game.aimYaw))).toBeLessThan(3 * rad);
      // Let go: no rolling over, no rocking back and forth. The wings stay within 12° of
      // level, the bank changes sign at most once, and the nose settles onto the new heading.
      let most = 0,
        flips = 0,
        last = 0;
      for (let t = 0; t < 8; t += 1 / 60) {
        hold(game, [], 1 / 60);
        const b = Math.asin(plane.body.right.y);
        most = Math.max(most, Math.abs(b));
        if (Math.abs(b) > 2 * rad) {
          if (last && Math.sign(b) !== last) flips++;
          last = Math.sign(b);
        }
      }
      expect(most).toBeLessThan(12 * rad);
      expect(flips).toBeLessThanOrEqual(1);
      const settled = plane.body.yaw;
      hold(game, [], 2);
      expect(Math.abs(turn(settled, plane.body.yaw))).toBeLessThan(3 * rad);
    }
  });

  it('follows a mouse aim well to the side in a steady banked turn, without rolling past it', () => {
    for (const side of [1, -1]) {
      const { game, plane } = airborne();
      const start = plane.body.yaw;
      // Aim 60° to one side and a little down, and leave it there.
      game.aimYaw = start + side * 60 * rad;
      game.aimPitch = -6 * rad;
      let bank = 0;
      for (let t = 0; t < 8; t += 1 / 60) {
        hold(game, [], 1 / 60);
        bank = Math.max(bank, Math.abs(Math.asin(plane.body.right.y)));
        if (Math.abs(turn(plane.body.yaw, game.aimYaw)) > 2 * rad) continue;
        // Turned to the aim: hold it there with the new heading.
        game.aimYaw = plane.body.yaw;
      }
      // A steep bank is how mouse aim turns, but never past the vertical.
      expect(bank).toBeLessThan(85 * rad);
      expect(turn(start, plane.body.yaw) * side).toBeGreaterThan(45 * rad);
      expect(plane.body.position.y).toBeGreaterThan(400);
    }
  });

  it.each([
    ['jet', 'jet'],
    ['cargo', 'cargo'],
  ] as const)('the %s also settles calmly after full rudder', (_, model) => {
    const game = testGame({}, [{ id: 'x', model, x: 0, z: 0, yaw: 0 }]);
    game.resume();
    game.mode = 'x';
    const plane = game.entry('x')!.physics as Plane;
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 600, 0);
    plane.body.velocity = new V3(0, 0, model === 'jet' ? -90 : -70);
    plane.airborne = true;
    plane.engine = 0.7;
    plane.controls = { ...plane.controls, throttle: 0.7 };
    game.center();
    hold(game, [], 1);
    hold(game, ['KeyD'], 2);
    let most = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      hold(game, [], 1 / 60);
      most = Math.max(most, Math.abs(Math.asin(plane.body.right.y)));
    }
    expect(most).toBeLessThan(15 * rad);
  });

  it('still steers the nose wheel with A and D on the ground', () => {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    const plane = game.entry('plane')!.physics as Plane;
    plane.driven = true;
    game.center();
    hold(game, ['KeyD'], 0.5);
    expect(plane.controls.steer).toBeGreaterThan(0.9);
    expect(plane.controls.yaw).toBeCloseTo(0, 6);
  });
});
