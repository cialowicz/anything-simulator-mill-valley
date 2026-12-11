import { describe, expect, it } from 'vitest';
import { Plane, mouseAim } from '../../src/physics/plane';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

const dt = 1 / 120;
const rad = Math.PI / 180;
const direction = (yaw: number, elevation: number) =>
  new V3(-Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), -Math.cos(yaw) * Math.cos(elevation));
const seaplanes = [specs.cub, specs.beaver] as PlaneSpec[];
/** Open water 6 m deep. */
const bay = () => flatWorld({ height: () => -6, waterLevel: 0, surface: 'water' });

function run(plane: Plane, world: PhysicsWorld, seconds: number, input: (t: number) => Partial<Plane['controls']> | null, each?: (t: number) => boolean | void) {
  for (let t = 0; t < seconds; t += dt) {
    const c = input(t);
    if (c) plane.controls = { ...plane.controls, ...c };
    plane.step(dt, world);
    if (each?.(t)) return;
  }
}

function afloat(spec: PlaneSpec) {
  const world = bay();
  const plane = new Plane(spec);
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  return { plane, world };
}

describe('the seaplanes', () => {
  it('seat 2 in the Super Cub and 6 in the Beaver', () => {
    expect(specs.cub.seats).toBe(2);
    expect(specs.beaver.seats).toBe(6);
    for (const s of seaplanes) expect(s.floats).toBeDefined();
  });
});

describe.each(seaplanes.map((s) => [s.name, s] as const))('%s on floats', (_, spec) => {
  it('floats level on the water, its hull dry', () => {
    const { plane, world } = afloat(spec);
    run(plane, world, 4, () => ({ throttle: 0 }));
    expect(plane.afloat).toBe(true);
    expect(plane.crashed).toBe(false);
    expect(plane.wet).toBe(false);
    expect(Math.abs(Math.asin(plane.body.forward.y))).toBeLessThan(2.5 * rad);
    expect(Math.abs(Math.asin(plane.body.right.y))).toBeLessThan(1 * rad);
    // The floats sit a third or so in the water.
    const bottom = plane.body.position.y - plane.cgHeight;
    const draft = -bottom;
    expect(draft).toBeGreaterThan(0.12);
    expect(draft).toBeLessThan(spec.floats!.depth * 0.7);
    expect(plane.body.velocity.length()).toBeLessThan(0.05);
  });

  it('placed on the water, starts afloat at its draft', () => {
    const { plane, world } = afloat(spec);
    const y0 = plane.body.position.y;
    run(plane, world, 2, () => ({ throttle: 0 }));
    expect(Math.abs(plane.body.position.y - y0)).toBeLessThan(0.05);
  });

  it('taxis slowly and turns on its water rudders', () => {
    const { plane, world } = afloat(spec);
    run(plane, world, 12, () => ({ throttle: 0.25, steer: 0 }));
    const speed = plane.speed;
    expect(speed).toBeGreaterThan(1.5);
    expect(speed).toBeLessThan(9);
    expect(plane.airborne).toBe(false);
    let yaw = plane.body.yaw,
      turned = 0;
    run(
      plane,
      world,
      6,
      () => ({ throttle: 0.25, steer: 1 }),
      () => {
        turned += Math.atan2(Math.sin(plane.body.yaw - yaw), Math.cos(plane.body.yaw - yaw));
        yaw = plane.body.yaw;
      },
    );
    // Steering right turns the nose right (yaw falls), at 10–40° a second.
    expect(turned).toBeLessThan(-60 * rad);
    expect(turned).toBeGreaterThan(-240 * rad);
    expect(plane.crashed).toBe(false);
  });

  it('takes off from the water at full power', () => {
    const { plane, world } = afloat(spec);
    let lift: { speed: number; distance: number } | null = null;
    run(
      plane,
      world,
      60,
      () => ({ ...mouseAim(plane, direction(0, 8 * rad)), throttle: 1 }),
      () => {
        if (plane.airborne && !lift) lift = { speed: plane.airspeed, distance: -plane.body.position.z };
        return Boolean(lift);
      },
    );
    expect(lift).not.toBeNull();
    expect(plane.crashed).toBe(false);
    expect(lift!.speed).toBeGreaterThan(plane.stallSpeed * 0.85);
    expect(lift!.speed).toBeLessThan(plane.stallSpeed * 1.45);
    expect(lift!.distance).toBeLessThan(spec === specs.cub ? 450 : 800);
    // And climbs away.
    run(plane, world, 10, () => ({ ...mouseAim(plane, direction(0, 8 * rad)), throttle: 1 }));
    expect(plane.body.position.y).toBeGreaterThan(15);
    expect(plane.crashed).toBe(false);
  });

  /** Gliding in over the water at `speed`, descending at `sink`, banked `bank`. */
  function approach(speed: number, sink: number, bank = 0, pitch = 4 * rad, height = 3) {
    const world = bay();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.position = new V3(0, plane.cgHeight + height, 0);
    plane.body.velocity = new V3(0, -sink, -speed);
    plane.body.orientation = Quat.fromYawPitchRoll(0, pitch, -bank);
    plane.airborne = true;
    plane.engine = 0;
    return { plane, world };
  }

  /** A pilot holding the nose at an attitude: the elevator trims the wing to make up the rest. */
  const holding = (plane: Plane, attitude: number) => () => {
    const v = plane.body.velocity;
    const path = v.length() > 3 ? Math.asin(Math.max(-1, Math.min(1, v.y / v.length()))) : 0;
    return { throttle: 0, pitch: plane.pitchFor(attitude - path), roll: 0, yaw: 0, steer: 0 };
  };

  it('lands gently on the water and settles', () => {
    const { plane, world } = approach(plane0(spec).stallSpeed * 1.25, 1.2);
    run(plane, world, 40, holding(plane, 4 * rad));
    expect(plane.crashed).toBe(false);
    expect(plane.landed).toBe(true);
    expect(plane.afloat).toBe(true);
    expect(plane.speed).toBeLessThan(2);
  });

  it.each([
    ['too hard', 1.25, 6, 0, 4, 0.8],
    ['banked', 1.25, 1.2, 30, 4, 3],
    ['far too fast', 2.2, 3, 0, -2, 3],
  ])('crashes landing %s', (_label, speedFactor, sink, bank, pitch, height) => {
    const { plane, world } = approach(plane0(spec).stallSpeed * speedFactor, sink, bank * rad, pitch * rad, height);
    run(plane, world, 8, holding(plane, pitch * rad), () => plane.crashed);
    expect(plane.crashed).toBe(true);
  });

  it('slides to a stop on land on its floats', () => {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    run(plane, world, 3, () => ({ throttle: 0 }));
    expect(plane.crashed).toBe(false);
    expect(plane.wheels.every((w) => w.contact)).toBe(true);
    expect(plane.body.velocity.length()).toBeLessThan(0.05);
  });
});

const made = new Map<PlaneSpec, Plane>();
function plane0(spec: PlaneSpec) {
  let p = made.get(spec);
  if (!p) made.set(spec, (p = new Plane(spec)));
  return p;
}

describe('airplanes without floats', () => {
  it('still crash on the water at landing speed', () => {
    const world = bay();
    const plane = new Plane(specs.plane);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.body.position = new V3(0, 3, 0);
    plane.body.velocity = new V3(0, -1, -27);
    plane.airborne = true;
    run(plane, world, 5, () => ({ throttle: 0 }), () => plane.crashed);
    expect(plane.crashed).toBe(true);
    expect(plane.afloat).toBe(false);
  });
});

describe('flying a floatplane in the game', () => {
  // Land west of x = 100, the bay east of it.
  const options = { height: (x: number) => (x < 100 ? 1 : -5), waterLevel: 0 };
  const moored = () => {
    const game = testGame(options, [{ id: 'cub', model: 'cub', x: 160, z: 0, yaw: -Math.PI / 2 }]);
    game.resume();
    return game;
  };

  it('boards from the water, and climbing out away from a dock is a swim', () => {
    const game = moored();
    const door = game.entryPoint('cub', -1);
    Object.assign(game.walker, { x: door.x + 0.5, z: door.z, y: -1.25, swimming: true });
    expect(game.nearby()).toBe('cub');
    game.interact();
    expect(game.mode).toBe('cub');
    hold(game, [], 0.5);
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.swimming).toBe(true);
  });

  it('completes a landing once stopped on the water', () => {
    const game = moored();
    game.walker.x = game.entryPoint('cub', -1).x;
    game.walker.z = game.entryPoint('cub', -1).z;
    game.walker.y = -1.25;
    game.interact();
    const plane = game.plane!;
    plane.body.wake();
    plane.body.position = new V3(400, plane.cgHeight + 1.5, 0);
    plane.body.velocity = new V3(plane.stallSpeed * 1.2, -1, 0);
    plane.body.orientation = Quat.fromYawPitchRoll(-Math.PI / 2, 3 * rad, 0);
    plane.airborne = true;
    hold(game, [], 3);
    expect(plane.landed).toBe(true);
    expect(plane.crashed).toBe(false);
    hold(game, ['KeyS', 'KeyS'], 40);
    expect(game.entry('cub')!.complete).toBe(true);
  });
});

describe('the floats sliding sideways', () => {
  // The keel's sideways drag grows with the square of the slide and had no cap: knocked
  // sideways at 15 m/s, a floatplane was thrown off at hundreds of meters a second.
  it.each(seaplanes.flatMap((s) => [15, 25].map((v) => [s.name, v, s] as const)))('%s knocked sideways at %d m/s: the slide stays in bounds and dies away', (_, v0, spec) => {
    const { plane, world } = afloat(spec);
    run(plane, world, 1, () => ({ throttle: 0 }));
    const right = plane.body.right;
    plane.body.velocity = right.scale(v0);
    let worst = 0;
    run(plane, world, 2, () => null, () => void (worst = Math.max(worst, plane.body.velocity.length())));
    expect(worst).toBeLessThan(v0 + 3);
    expect(Math.abs(plane.body.velocity.dot(right))).toBeLessThan(3);
  });
});

describe('a wrecked floatplane afloat', () => {
  // Its keel's cap divided by the step's dt, which the wreck passed as 0: once the wreck fell
  // asleep and was woken (by getting back in, a bump or a blast), 0/0 sent it to NaN.
  it.each(seaplanes.map((s) => [s.name, s] as const))('%s stays put and finite when it sleeps and is woken', (_, spec) => {
    const world = bay();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    for (let i = 0; i < 240; i++) plane.step(dt, world);
    plane.body.velocity = plane.body.forward.scale(12);
    plane.crash('test');
    for (let i = 0; i < 120 * 60 && !plane.body.sleeping; i++) plane.step(dt, world);
    expect(plane.body.sleeping).toBe(true);
    plane.body.wake();
    for (let i = 0; i < 120; i++) {
      plane.step(dt, world);
      const p = plane.body.position;
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
    }
    expect(plane.body.velocity.length()).toBeLessThan(30);
  });
});
