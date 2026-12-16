import { describe, expect, it } from 'vitest';
import { Plane, mouseAim } from '../../src/physics/plane';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { MovingAir } from '../../src/gameplay/air';
import { hold, testGame } from './helpers';

// The hang glider (specs/43-flight-challenges.md#the-hang-glider).
const dt = 1 / 120;
const glider = specs.glider as PlaneSpec;

function aloft(speed: number, altitude = 800) {
  const plane = new Plane(glider);
  const world = flatWorld();
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  plane.body.position = new V3(0, altitude, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  return { plane, world };
}

function fly(plane: Plane, world: PhysicsWorld, seconds: number, controls: Partial<Plane['controls']> | ((t: number) => Partial<Plane['controls']>), each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) {
    plane.controls = { ...plane.controls, ...(typeof controls === 'function' ? controls(t) : controls) };
    plane.step(dt, world);
    each?.(t);
  }
}

describe('the hang glider', () => {
  it('is an unpowered, one-seat aircraft launched on foot', () => {
    expect(glider.kind).toBe('plane');
    expect(glider.style).toBe('glider');
    expect(glider.thrust).toBe(0);
    expect(glider.seats).toBe(1);
    expect(glider.feet).toBeDefined();
    expect(new Plane(glider).stallSpeed).toBeGreaterThan(9);
    expect(new Plane(glider).stallSpeed).toBeLessThan(10);
  });

  it('trims to 13–15 m/s and glides between 9:1 and 12:1 with the bar neutral', () => {
    const { plane, world } = aloft(14);
    fly(plane, world, 30, { pitch: 0, roll: 0, yaw: 0 });
    // Measure a glide over distance rather than at one point in the pitch oscillation.
    const start = plane.body.position;
    fly(plane, world, 30, { pitch: 0, roll: 0, yaw: 0 });
    const v = plane.body.position.sub(start).scale(1 / 30);
    const across = Math.hypot(v.x, v.z);
    expect(plane.indicatedAirspeed).toBeGreaterThan(13);
    expect(plane.indicatedAirspeed).toBeLessThan(15);
    expect(across / -v.y).toBeGreaterThan(9);
    expect(across / -v.y).toBeLessThan(12);
    expect(plane.crashed).toBe(false);
  });

  it('glides best, about 11:1, a little slower than its trim', () => {
    const { plane, world } = aloft(12);
    // The bar pushed out a little: the wing flies near its best lift-to-drag.
    fly(plane, world, 30, { pitch: plane.pitchFor((0.76 - glider.liftZero) / glider.liftSlope) });
    const v = plane.body.velocity;
    expect(Math.hypot(v.x, v.z) / -v.y).toBeGreaterThan(10);
    expect(plane.airspeed).toBeGreaterThan(11);
    expect(plane.airspeed).toBeLessThan(13.5);
  });

  it('rolls slowly, by weight shift: at most 0.75 rad/s', () => {
    const { plane, world } = aloft(14);
    let fastest = 0;
    fly(plane, world, 2, { roll: 1 }, () => (fastest = Math.max(fastest, Math.abs(plane.body.orientation.unrotate(plane.body.angular).z))));
    expect(fastest).toBeGreaterThan(0.4);
    expect(fastest).toBeLessThan(0.75);
  });

  it('has no engine: W does nothing in the air', () => {
    const a = aloft(14),
      b = aloft(14);
    fly(a.plane, a.world, 10, { throttle: 0 });
    fly(b.plane, b.world, 10, { throttle: 1 });
    expect(b.plane.body.position.y).toBeCloseTo(a.plane.body.position.y, 1);
    expect(b.plane.airspeed).toBeCloseTo(a.plane.airspeed, 1);
  });

  it('stands on its feet, and W runs it along level ground up to about 6.5 m/s', () => {
    const world = flatWorld({ surface: 'grass' });
    const plane = new Plane(glider);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    fly(plane, world, 1, { throttle: 0 });
    expect(plane.onGround).toBe(true);
    expect(Math.abs(plane.speed)).toBeLessThan(0.2);
    fly(plane, world, 6, { throttle: 1 });
    expect(plane.speed).toBeGreaterThan(5.5);
    expect(plane.speed).toBeLessThan(7.5);
    expect(plane.airborne).toBe(false);
    expect(plane.crashed).toBe(false);
    // S or Space stops you.
    fly(plane, world, 3, { throttle: 0, brake: 1 });
    expect(Math.abs(plane.speed)).toBeLessThan(0.5);
  });

  it('runs off a launch slope and flies away, lifting off within 80 m', () => {
    // Level for 10 m, then rounding over into a 35% slope falling away to the north (-z), the way it faces.
    const fall = (d: number) => (d <= 0 ? 0 : d < 20 ? (0.35 * d * d) / 40 : 0.35 * (d - 10));
    const world = flatWorld({ surface: 'grass', height: (_x, z) => -fall(-z - 10) });
    const plane = new Plane(glider);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    let liftoff: number | null = null;
    fly(plane, world, 20, { throttle: 1, pitch: 0 }, () => {
      if (liftoff === null && plane.airborne) liftoff = -plane.body.position.z;
    });
    expect(liftoff).not.toBeNull();
    expect(liftoff!).toBeLessThan(80);
    expect(plane.crashed).toBe(false);
    const p = plane.body.position;
    expect(p.y - world.ground(p.x, p.z, p.y).y).toBeGreaterThan(20);
  });

  it('lands on its feet at 1 m/s of sink, and crashes at 5 m/s', () => {
    for (const [sink, crashed] of [
      [1, false],
      [5, true],
    ] as const) {
      const { plane, world } = aloft(12, 1.6);
      plane.body.velocity = new V3(0, -sink, -12);
      fly(plane, world, 6, { pitch: 0.6, brake: 1 });
      expect(plane.crashed, `${sink} m/s`).toBe(crashed);
      if (crashed) expect(plane.crashReason).toBe('Landed too hard');
      else expect(plane.landed).toBe(true);
    }
  });

  it('turns in a steady circle with the bar over and pulled in a little', () => {
    const { plane, world } = aloft(14);
    const aim = (t: number) => {
      const yaw = plane.body.yaw + 0.5 + t * 0;
      return new V3(-Math.sin(yaw), -0.1, -Math.cos(yaw));
    };
    fly(plane, world, 20, (t) => mouseAim(plane, aim(t)));
    expect(plane.crashed).toBe(false);
    expect(plane.airspeed).toBeGreaterThan(10);
  });
});

describe('the glider in moving air', () => {
  it('climbs while circling in a 3 m/s thermal, and sinks circling outside it', () => {
    const climb = (cx: number) => {
      const { plane, world } = aloft(13, 400);
      plane.body.position = new V3(cx + 25, 400, 0);
      const air = new MovingAir({ thermals: [{ x: 0, z: 0, radius: 80, lift: 3, top: 1500 }] }, () => 0);
      const start = plane.body.position.y;
      // Circle about (cx, 0) some 30 m out: aim along the tangent, turned inward.
      fly(plane, world, 40, () => {
        const p = plane.body.position;
        plane.air = air.at(p.x, p.y, p.z);
        const out = new V3(p.x - cx, 0, p.z).normalize();
        const tangent = new V3(-out.z, 0, out.x);
        return mouseAim(plane, tangent.addScaled(out, -0.32 - 0.02 * (Math.hypot(p.x - cx, p.z) - 30)));
      });
      return plane.body.position.y - start;
    };
    expect(climb(0)).toBeGreaterThan(20);
    expect(climb(800)).toBeLessThan(-20);
  });

  it('loses ground speed flying into a headwind', () => {
    const still = aloft(14),
      windy = aloft(14);
    windy.plane.air = new V3(0, 0, 5);
    windy.plane.body.velocity = new V3(0, 0, -9);
    fly(still.plane, still.world, 20, { pitch: 0 });
    fly(windy.plane, windy.world, 20, { pitch: 0 }, () => (windy.plane.air = new V3(0, 0, 5)));
    expect(-windy.plane.body.velocity.z).toBeLessThan(-still.plane.body.velocity.z - 4);
    expect(windy.plane.airspeed).toBeCloseTo(still.plane.airspeed, 0);
  });
});

describe('flying the glider in the game', () => {
  const spot = { id: 'glider', model: 'glider' as const, x: 0, z: 0, yaw: 0 };
  const inGlider = () => {
    const game = testGame({ surface: 'grass' }, [spot]);
    game.resume();
    game.walker.x = game.entryPoint('glider', -1).x;
    game.walker.z = game.entryPoint('glider', -1).z;
    game.interact();
    expect(game.mode).toBe('glider');
    return game;
  };

  it('stands still on a launch slope until you run, and once running keeps going with W let go', () => {
    const game = testGame({ surface: 'grass', slope: -0.35 }, [spot]);
    game.resume();
    game.walker.x = game.entryPoint('glider', -1).x;
    game.walker.z = game.entryPoint('glider', -1).z;
    game.interact();
    hold(game, [], 3);
    const p = game.plane!;
    expect(Math.abs(p.speed)).toBeLessThan(0.3);
    hold(game, ['KeyW'], 1.5);
    hold(game, [], 1);
    expect(p.speed + (p.airborne ? 10 : 0)).toBeGreaterThan(5);
  });

  it('runs while W is held and stops with S; the throttle never sticks', () => {
    const game = inGlider();
    hold(game, ['KeyW'], 4);
    const p = game.plane!;
    expect(p.speed).toBeGreaterThan(5);
    hold(game, [], 0.1);
    expect(p.controls.throttle).toBe(0);
    hold(game, ['KeyS'], 4);
    expect(Math.abs(p.speed)).toBeLessThan(0.5);
  });

  it('turns the aim with you as A or D turns you on your feet, so you fly off the way you face', () => {
    const game = inGlider();
    game.flight = 'aim';
    const p = game.plane!;
    hold(game, ['KeyW', 'KeyD'], 2);
    expect(Math.abs(Math.atan2(Math.sin(game.aimYaw - p.body.yaw), Math.cos(game.aimYaw - p.body.yaw)))).toBeLessThan(0.05);
  });

  it('has no rudder in the air: A and D do nothing there', () => {
    const fly = (keys: string[]) => {
      const game = inGlider();
      game.startFlight('glider', { x: 0, z: 0, yaw: 0, y: 300, speed: 14 });
      hold(game, keys, 3);
      return game.plane!.body.yaw;
    };
    expect(fly(['KeyA'])).toBeCloseTo(fly([]), 3);
  });

  it('starts a flight in the air, flying level at the given speed, or stopped on the ground', () => {
    const game = testGame({ surface: 'grass' }, [spot, { id: 'maluch', model: 'maluch', x: 40, z: 0, yaw: 0 }]);
    game.resume();
    // From another vehicle, you're popped out of it first.
    game.walker.x = game.entryPoint('maluch', -1).x;
    game.walker.z = game.entryPoint('maluch', -1).z;
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.startFlight('glider', { x: 100, z: -50, yaw: 1, y: 400, speed: 14 })).toBe(true);
    expect(game.mode).toBe('glider');
    const p = game.plane!;
    expect(p.body.position.y).toBeCloseTo(400, 3);
    expect(p.airspeed).toBeCloseTo(14, 3);
    expect(p.airborne).toBe(true);
    expect(game.startFlight('glider', { x: 10, z: 10, yaw: 0 })).toBe(true);
    expect(game.plane!.onGround || game.plane!.body.position.y < 2).toBe(true);
    expect(game.plane!.airspeed).toBeLessThan(0.5);
  });

  it('crashes without burning when it hits the ground too hard, and hurts you as any airplane does', () => {
    const game = inGlider();
    game.startFlight('glider', { x: 0, z: 0, yaw: 0, y: 3, speed: 12 });
    game.plane!.body.velocity = new V3(0, -7, -12);
    hold(game, [], 2);
    const e = game.entry('glider')!;
    expect(game.plane!.crashed).toBe(true);
    expect(e.burning).toBeUndefined();
    expect(e.burnt).toBeFalsy();
    expect(game.health).toBeLessThan(100);
  });

  it('flies through the air a challenge moves, and still air otherwise', () => {
    const game = inGlider();
    game.startFlight('glider', { x: 0, z: 0, yaw: 0, y: 300, speed: 14 });
    game.air = new MovingAir({ thermals: [{ x: 0, z: -30, radius: 200, lift: 4, top: 2000 }] }, () => 0);
    hold(game, [], 0.5);
    expect(game.plane!.air.y).toBeGreaterThan(3);
    game.air = null;
    hold(game, [], 0.1);
    expect(game.plane!.air.length()).toBe(0);
  });
});
