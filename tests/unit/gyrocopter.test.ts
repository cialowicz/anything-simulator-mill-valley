import { describe, expect, it } from 'vitest';
import { mouseAim } from '../../src/physics/plane';
import { Gyro, gyroRules } from '../../src/physics/gyro';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3, degrees } from '../../src/physics/math';
import { hold, testGame } from './helpers';
import { planeModel } from '../../src/world/models';

// The gyrocopter (specs/43-flight-challenges.md#the-gyrocopter).
const dt = 1 / 120;
const gyro = specs.gyro as PlaneSpec;

function aloft(speed: number, altitude = 800) {
  const plane = new Gyro(gyro);
  const world = flatWorld();
  plane.place(world, 0, 0, 0);
  plane.driven = true;
  plane.body.wake();
  plane.body.position = new V3(0, altitude, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  plane.rotor = 1;
  return { plane, world };
}

function fly(plane: Gyro, world: PhysicsWorld, seconds: number, controls: Partial<Gyro['controls']> | ((t: number) => Partial<Gyro['controls']>), each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) {
    plane.controls = { ...plane.controls, ...(typeof controls === 'function' ? controls(t) : controls) };
    plane.engine = plane.controls.throttle;
    plane.step(dt, world);
    each?.(t);
  }
}

/** Flies for `seconds`, then averages over `over` more: the climb rate (m/s), the speed over the ground, and the airspeed. */
function average(plane: Gyro, world: PhysicsWorld, seconds: number, over: number, controls: Partial<Gyro['controls']>) {
  fly(plane, world, seconds, controls);
  const a = plane.body.position;
  let air = 0,
    n = 0;
  fly(plane, world, over, controls, () => ((air += plane.airspeed), n++));
  const b = plane.body.position;
  return { climb: (b.y - a.y) / over, across: Math.hypot(b.x - a.x, b.z - a.z) / over, airspeed: air / n };
}

/** The pitch input that flies the rotor at the lift that carries the weight at `speed`. */
const pitchAt = (plane: Gyro, speed: number) => {
  const lift = (gyro.mass * 9.81) / (0.5 * 1.225 * speed * speed * gyro.wingArea);
  return plane.pitchFor((lift - gyro.liftZero) / gyro.liftSlope);
};

describe('the gyrocopter', () => {
  it('is a two-seat autogyro with a free rotor and a pusher propeller', () => {
    expect(gyro.kind).toBe('plane');
    expect(gyro.style).toBe('gyro');
    expect(gyro.seats).toBe(2);
    expect(gyro.mass).toBe(450);
    expect(gyro.thrust).toBe(2400);
    expect(gyro.gyro!.radius).toBeCloseTo(4.2, 5);
    // It isn't a helicopter: nothing drives its rotor in the air.
    expect(gyro.rotor).toBeUndefined();
  });

  it('tops out at 38–45 m/s in level flight at full power', () => {
    const { plane, world } = aloft(36);
    const aim = () => mouseAim(plane, new V3(0, 0, -1));
    fly(plane, world, 60, () => ({ ...aim(), throttle: 1 }));
    expect(plane.airspeed).toBeGreaterThan(38);
    expect(plane.airspeed).toBeLessThan(45);
    expect(Math.abs(plane.body.velocity.y)).toBeLessThan(0.5);
    expect(plane.crashed).toBe(false);
  });

  it('flies level as slowly as 12–16 m/s at full power, full back', () => {
    const { plane, world } = aloft(18);
    const m = average(plane, world, 20, 20, { throttle: 1, pitch: 1, roll: 0, yaw: 0 });
    expect(m.airspeed).toBeGreaterThan(12);
    expect(m.airspeed).toBeLessThan(16);
    expect(m.climb).toBeGreaterThan(-0.5);
    expect(plane.stalled).toBe(false);
  });

  it('climbs 3–6 m/s at full power near 22 m/s', () => {
    const { plane, world } = aloft(22);
    const m = average(plane, world, 20, 20, { throttle: 1, pitch: pitchAt(plane, 22), roll: 0, yaw: 0 });
    expect(m.climb).toBeGreaterThan(3);
    expect(m.climb).toBeLessThan(6);
    expect(m.airspeed).toBeGreaterThan(17);
    expect(m.airspeed).toBeLessThan(27);
  });

  it('glides between 4:1 and 7:1 at its best, power off', () => {
    let best = 0;
    for (const speed of [16, 19, 22, 25, 28, 32]) {
      const { plane, world } = aloft(speed);
      const m = average(plane, world, 15, 30, { throttle: 0, pitch: pitchAt(plane, speed), roll: 0, yaw: 0 });
      best = Math.max(best, m.across / -m.climb);
    }
    expect(best).toBeGreaterThan(4);
    expect(best).toBeLessThan(7);
  });

  it("doesn't stall: full back with the power off, it settles into a steady, steep descent, nose up", () => {
    const { plane, world } = aloft(25);
    let stalled = false;
    let lowest = Infinity;
    fly(plane, world, 40, { throttle: 0, pitch: 1, roll: 0, yaw: 0 }, (t) => {
      stalled ||= plane.stalled;
      if (t > 25) lowest = Math.min(lowest, Math.asin(plane.body.forward.y));
    });
    expect(stalled).toBe(false);
    expect(plane.airspeed).toBeLessThan(18);
    expect(-plane.body.velocity.y).toBeGreaterThan(2);
    expect(-plane.body.velocity.y).toBeLessThan(5);
    expect(lowest).toBeGreaterThan(-10 * degrees);
  });

  it('rolls at about 1.2 rad/s', () => {
    const { plane, world } = aloft(30);
    let fastest = 0;
    fly(plane, world, 2, { roll: 1, throttle: 0.7 }, () => (fastest = Math.max(fastest, Math.abs(plane.body.orientation.unrotate(plane.body.angular).z))));
    expect(fastest).toBeGreaterThan(1.0);
    expect(fastest).toBeLessThan(1.35);
  });
});

describe("the gyrocopter's rotor", () => {
  const onRunway = () => {
    const world = flatWorld({ surface: 'pavement' });
    const plane = new Gyro(gyro);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    return { plane, world };
  };

  it('stands still while parked, and the pre-rotator spins it to 60% once you are aboard', () => {
    const { plane, world } = onRunway();
    fly(plane, world, 5, { throttle: 0, brake: 1 });
    expect(plane.rotor).toBe(0);
    plane.driven = true;
    fly(plane, world, 6, { throttle: 0, brake: 1 });
    expect(plane.rotor).toBeGreaterThan(gyroRules.prerotate - 0.03);
    expect(plane.rotor).toBeLessThanOrEqual(gyroRules.prerotate);
    // And no further while it stands.
    fly(plane, world, 10, { throttle: 0, brake: 1 });
    expect(plane.rotor).toBeLessThanOrEqual(gyroRules.prerotate);
    expect(Math.abs(plane.speed)).toBeLessThan(0.3);
  });

  it('spins up to full speed in the airflow as it rolls, by about 14 m/s', () => {
    const { plane, world } = onRunway();
    plane.driven = true;
    let at16: number | null = null;
    fly(plane, world, 25, { throttle: 1, pitch: 0, brake: 0 }, () => {
      if (at16 === null && plane.speed > 16) at16 = plane.rotor;
    });
    expect(at16).not.toBeNull();
    expect(at16!).toBeGreaterThan(0.9);
  });

  it('lifts with the square of its speed: a slow rotor lifts little', () => {
    const sinks = [0.6, 1].map((rotor) => {
      const { plane, world } = aloft(16);
      plane.rotor = rotor;
      // Already at the rotor's best angle.
      plane.body.orientation = Quat.fromYawPitchRoll(0, 13 * degrees);
      fly(plane, world, 0.4, { throttle: 1, pitch: 1 });
      return plane.body.velocity.y;
    });
    expect(sinks[0]).toBeLessThan(-0.3);
    expect(sinks[1]).toBeGreaterThan(0);
    expect(sinks[1] - sinks[0]).toBeGreaterThan(1);
  });

  it('takes off within 250 m from a standing start with the rotor at rest, and within 150 m spun up', () => {
    for (const [spun, most] of [
      [false, 250],
      [true, 150],
    ] as const) {
      const { plane, world } = onRunway();
      plane.driven = true;
      // Spun up first, standing on the brakes.
      if (spun) fly(plane, world, 8, { throttle: 0, brake: 1 });
      let liftoff: number | null = null;
      // Back on the runway, then eased off to climb at about 22 m/s.
      fly(plane, world, 40, () => ({ throttle: 1, pitch: plane.airborne ? pitchAt(plane, 22) : 1, brake: 0 }), () => {
        if (liftoff === null && plane.airborne) liftoff = -plane.body.position.z;
      });
      expect(liftoff, `spun ${spun}`).not.toBeNull();
      expect(liftoff!, `spun ${spun}`).toBeLessThan(most);
      expect(plane.crashed, plane.crashReason).toBe(false);
      expect(plane.body.position.y, `spun ${spun}`).toBeGreaterThan(30);
    }
  });

  it('lands short: touched down at 15 m/s it stops within 60 m on its brakes, and crashes at 5 m/s of sink', () => {
    const soft = aloft(15, 1.3);
    soft.plane.body.velocity = new V3(0, -1, -15);
    let touchdown: number | null = null;
    fly(soft.plane, soft.world, 15, { throttle: 0, pitch: 0.6, brake: 1 }, () => {
      if (touchdown === null && soft.plane.onGround) touchdown = soft.plane.body.position.z;
    });
    expect(soft.plane.crashed).toBe(false);
    expect(soft.plane.landed).toBe(true);
    expect(Math.abs(soft.plane.speed)).toBeLessThan(0.5);
    expect(touchdown! - soft.plane.body.position.z).toBeLessThan(60);
    const hard = aloft(15, 1.3);
    hard.plane.body.velocity = new V3(0, -5, -15);
    fly(hard.plane, hard.world, 3, { throttle: 0, pitch: 0.6, brake: 1 });
    expect(hard.plane.crashed).toBe(true);
    expect(hard.plane.crashReason).toBe('Landed too hard');
  });

  it("strikes its rotor when a tip touches the ground in the air", () => {
    // Banked 70° just over the ground: the low blade tip digs in.
    const { plane, world } = aloft(20, 2);
    plane.body.orientation = Quat.fromYawPitchRoll(0, 0, 70 * degrees);
    fly(plane, world, 1, { throttle: 0.5 });
    expect(plane.crashed).toBe(true);
    expect(plane.crashReason).toBe('Rotor strike');
  });
});

describe('its model', () => {
  const model = planeModel(gyro);

  it('has a rotor that spins on its mast, a pusher propeller behind the engine, and three wheels', () => {
    expect(model.rotor).toBeDefined();
    expect(model.tailRotor).toBeUndefined();
    expect(model.rotor!.hub).toEqual(gyro.gyro!.hub);
    const r = model.rotor!.mesh.bounds();
    expect(r.max[0] - r.min[0]).toBeGreaterThan(gyro.gyro!.radius * 1.9);
    expect(r.max[1] - r.min[1]).toBeLessThan(0.3);
    expect(model.propeller!.hub).toEqual(gyro.propeller);
    expect(gyro.propeller![2]).toBeGreaterThan(0.5);
    const prop = model.propeller!.mesh.bounds();
    // The blades clear the keel tube running under them.
    expect(gyro.propeller![1] + prop.min[1]).toBeGreaterThan(0.6);
    expect(model.wheels).toHaveLength(3);
    model.wheels.forEach((mount, i) => {
      expect(mount.steer).toBe(i === 0);
      expect(mount.position[2]).toBeCloseTo(gyro.gear[i][2], 6);
    });
  });

  it('stands on the ground, its length to spec, the rotor over everything, and your seat in the pod', () => {
    const { min, max } = model.body.bounds();
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(max[1]).toBeLessThanOrEqual(gyro.gyro!.hub[1] + 0.05);
    expect(gyro.gyro!.hub[1] + model.rotor!.mesh.bounds().max[1]).toBeCloseTo(gyro.height, 1);
    expect(Math.abs(max[2] - min[2] - gyro.length)).toBeLessThan(0.1);
    for (let k = 0; k < 3; k++) {
      expect(gyro.eye[k]).toBeGreaterThan(min[k]);
      expect(gyro.eye[k]).toBeLessThan(max[k]);
    }
    const seat = (model as { seat?: number[] }).seat!;
    expect(seat[1]).toBeLessThan(gyro.eye[1] - 0.5);
    expect(seat[2]).toBeCloseTo(gyro.eye[2], 0);
  });
});

describe('flying the gyrocopter in the game', () => {
  const spot = { id: 'gyro', model: 'gyro' as const, x: 0, z: 0, yaw: 0 };
  const inGyro = () => {
    const game = testGame({ surface: 'pavement' }, [spot]);
    game.resume();
    game.walker.x = game.entryPoint('gyro', -1).x;
    game.walker.z = game.entryPoint('gyro', -1).z;
    game.interact();
    expect(game.mode).toBe('gyro');
    return game;
  };

  it('is a Gyro, and its rotor spins up once you climb aboard', () => {
    const game = inGyro();
    const p = game.plane as Gyro;
    expect(p).toBeInstanceOf(Gyro);
    hold(game, [], 6);
    expect(p.rotor).toBeGreaterThan(0.5);
    // Its pilot is drawn in the open seat.
    expect(game.current!.spec.kind === 'plane' && game.current!.spec.gyro).toBeTruthy();
  });

  it('flies with the throttle on W and S, like the airplanes', () => {
    const game = inGyro();
    hold(game, ['KeyW'], 2);
    expect(game.plane!.controls.throttle).toBeGreaterThan(0.5);
    hold(game, ['KeyS'], 3);
    expect(game.plane!.controls.throttle).toBe(0);
  });

  it('starts a challenge in the air with the rotor at full speed and cruise power', () => {
    const game = inGyro();
    expect(game.startFlight('gyro', { x: 50, z: 50, yaw: 0, y: 150, speed: 30 })).toBe(true);
    const p = game.plane as Gyro;
    expect(p.rotor).toBe(1);
    expect(p.controls.throttle).toBeGreaterThanOrEqual(0.6);
    expect(p.engine).toBeGreaterThanOrEqual(0.6);
    expect(p.airborne).toBe(true);
    // The yoke is trimmed to hold that speed level: hands off, it neither balloons nor dives.
    expect(game.flight).toBe('yoke');
    hold(game, [], 5);
    expect(p.crashed).toBe(false);
    expect(Math.abs(p.body.position.y - 150)).toBeLessThan(15);
    expect(p.airspeed).toBeGreaterThan(24);
  });

  it('starts a challenge on the ground stopped, with the rotor at rest', () => {
    const game = inGyro();
    hold(game, [], 6);
    expect(game.startFlight('gyro', { x: 50, z: 50, yaw: 0 })).toBe(true);
    const p = game.plane as Gyro;
    expect(p.rotor).toBe(0);
    expect(p.airborne).toBe(false);
  });
});
