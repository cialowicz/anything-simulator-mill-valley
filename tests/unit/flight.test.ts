import { describe, expect, it } from 'vitest';
import { Plane, groundSteerRules, holdStallWarning, loadLimit, mouseAim, negativeLoadShare, stallRules } from '../../src/physics/plane';
import { Gyro } from '../../src/physics/gyro';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { taxiRules, yokeRules, yokeToPitch, type Simulation } from '../../src/gameplay/simulation';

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
  it.each([specs.plane, specs.jet, specs.f16].map((s) => [s.name, s] as const))('%s rests level on its gear', (_, spec) => {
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
    [specs.f16, 65, 90, 1200],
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

describe('aim steering on the ground', () => {
  it.each(
    (['plane', 'jet', 'f16', 'spooky'] as const).flatMap((key) =>
      ([3, 8] as const).flatMap((speed) => ([20, 90] as const).map((turn) => [key, speed, turn] as const)),
    ),
  )('the %s at %i m/s comes onto an aim %i° to the side without swinging past it', (key, speed, turn) => {
    const world = flatWorld();
    const plane = new Plane(specs[key] as PlaneSpec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    const target = -turn * rad;
    let past = 0,
      settled = Infinity;
    for (let t = 0; t < 24; t += dt) {
      const c = mouseAim(plane, direction(t > 8 ? target : 0, 0));
      const error = speed - plane.speed;
      plane.controls = { ...plane.controls, ...c, throttle: Math.min(1, Math.max(0, 0.15 + error * 0.3)), brake: error < -1 ? 0.3 : 0 };
      plane.step(dt, world);
      if (t < 8) continue;
      const off = Math.atan2(Math.sin(plane.body.yaw - target), Math.cos(plane.body.yaw - target));
      past = Math.max(past, -off);
      if (Math.abs(off) > 2 * rad) settled = Infinity;
      else settled = Math.min(settled, t - 8);
    }
    expect(past).toBeLessThan(4 * rad);
    // The C-130 turns slowly at any speed: at a crawl it can't swing 90° in 8 s even at full lock.
    expect(settled).toBeLessThan(key === 'spooky' ? 14 : 8);
    expect(plane.crashed).toBe(false);
  });
});

describe('steering on the ground', () => {
  // Every aircraft that rolls on wheels: not the floatplanes, the helicopters or the hang glider.
  const wheeled = (['plane', 'spooky', 'jet', 'f16', 'gyro', 'sleigh'] as const).map((k) => [k, specs[k] as PlaneSpec] as const);
  const build = (spec: PlaneSpec) => {
    const world = flatWorld();
    const plane = spec.gyro ? new Gyro(spec) : new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    return { plane, world };
  };
  /** Holds `speed` on the throttle and brakes; `turning` sets the steering and rudder (and the nose down). */
  const taxi = (plane: Plane, world: PhysicsWorld, speed: number, seconds: number, turning: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += dt) {
      const error = speed - plane.speed;
      plane.controls = { ...plane.controls, pitch: turning ? -1 : 0, roll: 0, yaw: turning, steer: turning, throttle: Math.min(1, Math.max(0, 0.15 + error * 0.3)), brake: error < -1 ? 0.3 : 0 };
      plane.step(dt, world);
      each?.();
    }
  };

  it.each(wheeled)("%s never tips over with full steering and rudder, from a crawl to the take-off roll", (_, spec) => {
    const fastest = Math.min(45, 0.7 * new Plane(spec).stallSpeed);
    for (const speed of [3, 5, 7, 9, 12, 15, 20, 30, 45].filter((v) => v <= fastest)) {
      const { plane, world } = build(spec);
      taxi(plane, world, speed, speed > 15 ? 24 : 8, 0);
      let bank = 0,
        least = 1;
      taxi(plane, world, speed, 6, 1, () => {
        bank = Math.max(bank, Math.abs(Math.asin(plane.body.right.y)));
        for (const w of plane.wheels.slice(1)) least = Math.min(least, w.load / (w.stiffness * w.preload));
      });
      expect(plane.crashed, `${speed} m/s`).toBe(false);
      expect(bank, `${speed} m/s`).toBeLessThan(5 * rad);
      expect(least, `${speed} m/s`).toBeGreaterThan(0.15);
    }
  });

  it.each([
    ['plane', 290],
    ['gyro', 280],
    ['sleigh', 230],
    // The Iskra's nose wheel stands 4.2 m ahead of its mains (the A-37B's 2.4 m, 250°).
    ['jet', 215],
    ['f16', 140],
    ['spooky', 50],
    ['spooky', 50],
  ] as const)('%s still turns tightly at a crawl (at least %i° in 6 s)', (key, degreesTurned) => {
    const { plane, world } = build(specs[key] as PlaneSpec);
    taxi(plane, world, 3, 6, 0);
    let turned = 0,
      last = plane.body.yaw;
    for (let t = 0; t < 6; t += dt) {
      const error = 3 - plane.speed;
      plane.controls = { ...plane.controls, pitch: 0, roll: 0, yaw: 0, steer: 1, throttle: Math.min(1, Math.max(0, 0.15 + error * 0.3)), brake: error < -1 ? 0.3 : 0 };
      plane.step(dt, world);
      turned += Math.atan2(Math.sin(plane.body.yaw - last), Math.cos(plane.body.yaw - last));
      last = plane.body.yaw;
    }
    expect(-turned).toBeGreaterThan(degreesTurned * rad);
  });

  // The nose wheel castors further at a walking pace, so each turns about a point near its gear.
  it.each([
    ['plane', 2.5, 6],
    ['jet', 3, 6],
    ['f16', 3.5, 7],
    ['spooky', 8, 18],
    ['gyro', 2, 5],
    ['sleigh', 2.5, 6],
  ] as const)('%s turns around at a walking pace within %f m of its turn\'s center, in %i s', (key, radius, seconds) => {
    const { plane, world } = build(specs[key] as PlaneSpec);
    let turned = 0,
      last = plane.body.yaw,
      t = 0,
      path = 0;
    for (; t < 30 && -turned < Math.PI; t += dt) {
      const error = 1.5 - plane.speed;
      // Allow the lower-thrust trainer enough power to reach walking pace in the turn.
      const throttle = (key === 'jet' ? 0.2 : 0.15) + error * 0.3;
      plane.controls = { ...plane.controls, pitch: 0, roll: 0, yaw: 1, steer: 1, throttle: Math.min(1, Math.max(0, throttle)), brake: error < -1 ? 0.3 : 0 };
      const from = plane.body.position;
      plane.step(dt, world);
      path += plane.body.position.sub(from).length();
      turned += Math.atan2(Math.sin(plane.body.yaw - last), Math.cos(plane.body.yaw - last));
      last = plane.body.yaw;
    }
    expect(-turned).toBeGreaterThanOrEqual(Math.PI);
    expect(t).toBeLessThan(seconds);
    // The path's length over the angle turned: the radius the center of gravity swings on.
    expect(path / -turned).toBeLessThan(radius);
    expect(plane.crashed).toBe(false);
  });

  // On soft ground a sharply turned nose wheel plows instead of rolling: it castors further only
  // on firm ground. From a stop, on a little power with A or D held, a quarter turn on grass.
  it.each([
    ['plane', 0.3, 6],
    // About 6.5 kN to get the long-wheelbase trainer rolling on grass.
    ['jet', 0.35, 5.4],
    ['f16', 0.20, 5.5],
  ] as const)('%s turns a quarter round from a stop on grass as briskly as before the castor', (key, throttle, seconds) => {
    const world = flatWorld({ surface: 'grass' });
    const plane = new Plane(specs[key] as PlaneSpec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    plane.driven = true;
    const from = plane.body.yaw;
    let t = 0;
    let most = 0;
    for (; t < 15 && -Math.atan2(Math.sin(plane.body.yaw - from), Math.cos(plane.body.yaw - from)) < Math.PI / 2; t += dt) {
      plane.controls = { ...plane.controls, pitch: 0, roll: 0, yaw: 1, steer: 1, throttle, brake: 0 };
      plane.step(dt, world);
      // (A wheel reads the ground under it as it steps: from the second step on.)
      if (t > dt) most = Math.max(most, Math.abs(plane.wheels[0].steer));
    }
    expect(t).toBeLessThan(seconds);
    expect(most).toBeLessThanOrEqual(groundSteerRules.noseWheel + 1e-9);
  });

  // The rudder takes over from the nose wheel as it bites: at 70% of the stall speed, 3 s of A or D.
  it.each([
    ['plane', 18],
    ['jet', 15],
    ['spooky', 10],
    ['sleigh', 28],
  ] as const)('%s steers on the take-off roll, at least %i° in 3 s', (key, degreesTurned) => {
    const { plane, world } = build(specs[key] as PlaneSpec);
    const speed = 0.7 * plane.stallSpeed;
    taxi(plane, world, speed, 40, 0);
    let turned = 0,
      last = plane.body.yaw;
    taxi(plane, world, speed, 3, 1, () => {
      turned -= Math.atan2(Math.sin(plane.body.yaw - last), Math.cos(plane.body.yaw - last));
      last = plane.body.yaw;
    });
    expect(plane.onGround).toBe(true);
    expect(turned).toBeGreaterThan(degreesTurned * rad);
    expect(plane.crashed).toBe(false);
  });

  it.each([
    ['plane', 17],
    ['f16', 25],
    ['spooky', 26],
    ['sleigh', 23],
  ] as const)('%s turns at 8 m/s no wider than %i m', (key, radius) => {
    const { plane, world } = build(specs[key] as PlaneSpec);
    taxi(plane, world, 8, 10, 0);
    let last = plane.body.yaw;
    taxi(plane, world, 8, 4, 1, () => (last = plane.body.yaw));
    // Once the turn is steady: the path's length over the angle turned.
    let turned = 0,
      path = 0,
      from = plane.body.position;
    taxi(plane, world, 8, 4, 1, () => {
      turned -= Math.atan2(Math.sin(plane.body.yaw - last), Math.cos(plane.body.yaw - last));
      last = plane.body.yaw;
      path += plane.body.position.sub(from).length();
      from = plane.body.position;
    });
    expect(turned).toBeGreaterThan(0);
    expect(path / turned).toBeLessThan(radius);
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
    let banked = false,
      most = 0;
    fly(plane, world, 25, direction(-90 * rad, 0), 0.75, () => {
      if (plane.body.right.y < -Math.sin(20 * rad)) banked = true;
      most = Math.max(most, Math.abs(bankOf(plane)));
    });
    expect(banked).toBe(true);
    expect(most).toBeLessThan((spec === specs.jet ? 60 : 45) + 5);
    expect(plane.body.yaw).toBeLessThan(-80 * rad);
    expect(Math.abs(Math.asin(plane.body.right.y))).toBeLessThan(15 * rad);
    expect(plane.crashed).toBe(false);
  });

  it('holds a steady bank while the aim is dragged steadily around', () => {
    const { plane, world } = cruising(specs.plane, 50);
    const banks: number[] = [];
    let yaw = 0;
    for (let t = 0; t < 20; t += dt) {
      yaw -= 15 * rad * dt;
      const c = mouseAim(plane, direction(yaw, 0));
      plane.controls = { ...plane.controls, ...c, throttle: 0.75, brake: 0 };
      plane.step(dt, world);
      if (t > 6) banks.push(bankOf(plane));
    }
    const mean = banks.reduce((a, b) => a + b, 0) / banks.length;
    expect(mean).toBeGreaterThan(10);
    for (const b of banks) expect(Math.abs(b - mean)).toBeLessThan(15);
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

/** The Cessna (or another airplane) trimmed for level flight at a speed, banked to the right. */
function trimmed(spec: PlaneSpec, speed: number, bank = 0) {
  const { plane, world } = cruising(spec, speed, 800);
  const q = plane.dynamicPressure(speed);
  const alpha = ((spec.mass * 9.81) / (q * spec.wingArea) - spec.liftZero) / spec.liftSlope;
  plane.body.orientation = Quat.fromYawPitchRoll(0, alpha, -bank * rad);
  return { plane, world, trim: plane.pitchFor(alpha) };
}
/** Bank in degrees, positive with the right wing down. */
const bankOf = (p: Plane) => Math.atan2(-p.body.right.y, p.body.up.y) / rad;
/** Sideslip in degrees, positive with the nose left of the flight path. */
const slipOf = (p: Plane) => {
  const l = p.body.orientation.unrotate(p.body.velocity);
  return Math.atan2(l.x, -l.z) / rad;
};
function hand(plane: Plane, world: PhysicsWorld, seconds: number, c: (t: number) => Partial<typeof plane.controls>, each?: (t: number) => void) {
  for (let t = 0; t < seconds; t += dt) {
    plane.controls = { throttle: 0.75, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 0, ...c(t) };
    plane.step(dt, world);
    each?.(t);
  }
}
/** A pull that holds the height the airplane started at, as a pilot would. */
const holdHeight = (plane: Plane, trim: number) => () => ({
  pitch: trim + Math.max(-0.3, Math.min(0.8, (800 - plane.body.position.y) * 0.02 - plane.body.velocity.y * 0.1)),
});

describe('flying by hand', () => {
  it('trims the wing to an angle of attack, and holds level flight hands off', () => {
    for (const spec of [specs.plane, specs.jet, specs.spooky, specs.cub, specs.beaver]) {
      const plane = new Plane(spec);
      for (const alpha of [-8, -2, 0, 4, 10, 15].map((a) => a * rad))
        if (alpha > plane.pitchTarget(-1) && alpha < plane.pitchTarget(1))
          expect(plane.pitchTarget(plane.pitchFor(alpha))).toBeCloseTo(alpha, 6);
    }
    const { plane, world, trim } = trimmed(specs.plane, 50);
    let worst = 0;
    hand(plane, world, 30, () => ({ pitch: trim }), () => (worst = Math.max(worst, Math.abs(plane.body.position.y - 800))));
    expect(worst).toBeLessThan(40);
  });

  it('spans the yoke from the trim to the stops, so full back is full back however it is trimmed', () => {
    for (const trim of [-0.6, -0.35, 0, 0.3, 0.6]) {
      expect(yokeToPitch(0, trim)).toBeCloseTo(trim, 9);
      expect(yokeToPitch(1, trim)).toBeCloseTo(1, 9);
      expect(yokeToPitch(-1, trim)).toBeCloseTo(-1, 9);
      expect(yokeToPitch(0.5, trim)).toBeCloseTo((trim + 1) / 2, 9);
      expect(yokeToPitch(-0.5, trim)).toBeCloseTo((trim - 1) / 2, 9);
    }
  });

  /**
   * Trimmed level at `speed`, banked 90°, the yoke pulled `yoke` of the way back from the trim:
   * the turn rate (°/s, from 1 s to 2.5 s in) and the most g it pulls.
   */
  const pullAt90 = (spec: PlaneSpec, speed: number, yoke: number) => {
    const { plane, world, trim } = trimmed(spec, speed, 90);
    plane.engine = 1;
    const track = () => Math.atan2(-plane.body.velocity.x, -plane.body.velocity.z);
    let from = 0,
      to = 0,
      most = 0,
      last = plane.body.velocity;
    let t = 0;
    hand(
      plane,
      world,
      2.5,
      () => ({ throttle: 1, pitch: yokeToPitch(yoke, Math.max(-0.6, Math.min(0.6, trim))) }),
      () => {
        t += dt;
        const v = plane.body.velocity;
        most = Math.max(most, v.sub(last).scale(1 / dt).add(new V3(0, 9.81, 0)).dot(plane.body.up) / 9.81);
        last = v;
        if (Math.abs(t - 1) < dt / 2) from = track();
        to = track();
      },
    );
    return { rate: Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from))) / 1.5 / rad, most };
  };

  it.each([
    ['Cessna', specs.plane, 55, 3.8],
    ['Iskra', specs.jet, 150, 6.5],
    ['F-16', specs.f16, 200, 9],
    ['C-130', specs.spooky, 130, 3],
    ['Beaver', specs.beaver, 60, 3.8],
  ] as const)('the %s, rolled to 90° and pulled fully back at speed, turns up to its g limit and no harder', (_, spec, speed, limit) => {
    expect(loadLimit(spec)).toBe(limit);
    const { rate, most } = pullAt90(spec as PlaneSpec, speed, 1);
    expect(most).toBeLessThan(limit * 1.08);
    expect(most).toBeGreaterThan(limit * 0.85);
    // At that g, the nose sweeps round at about g × limit / speed.
    expect(rate).toBeGreaterThan(((limit * 9.81) / speed / rad) * 0.75);
  });

  it('sweeps the F-16 round faster than the transports, and half the yoke pulls a good share of it', () => {
    const f16 = pullAt90(specs.f16, 200, 1).rate;
    expect(f16).toBeGreaterThan(23);
    expect(f16).toBeGreaterThan(pullAt90(specs.spooky, 130, 1).rate * 1.8);
    expect(pullAt90(specs.f16, 200, 0.5).rate).toBeGreaterThan(14);
    // Slower, the wing runs out of lift before the limit: still the most it can turn.
    expect(pullAt90(specs.f16, 150, 1).rate).toBeGreaterThan(19);
  });

  it('stalls with the yoke held fully back', () => {
    const { plane, world } = trimmed(specs.plane, 50);
    let stalled = false;
    hand(plane, world, 8, () => ({ pitch: 1 }), () => (stalled ||= plane.stalled));
    expect(stalled).toBe(true);
  });

  it('holds the stall warning at least half a second, so it stays on through the nose bob at the stall edge', () => {
    expect(stallRules.hold).toBe(0.5);
    // The pure hold: a stalled frame restarts it, then it counts down.
    expect(holdStallWarning(0, true, dt)).toBe(stallRules.hold);
    expect(holdStallWarning(0.3, false, 0.1)).toBeCloseTo(0.2, 9);
    expect(holdStallWarning(0.05, false, 0.1)).toBe(0);
    const { plane, world } = trimmed(specs.plane, 50);
    let flips = 0,
      warningFlips = 0,
      wasStalled = false,
      wasWarned = false,
      on = 0,
      shortest = Infinity,
      sinceStalled = Infinity,
      latest = 0;
    hand(
      plane,
      world,
      15,
      () => ({ pitch: 1 }),
      () => {
        // Never stalled without the warning; never warned more than the hold after the last stalled frame.
        if (plane.stalled) expect(plane.stallWarning).toBe(true);
        sinceStalled = plane.stalled ? 0 : sinceStalled + dt;
        if (plane.stallWarning) latest = Math.max(latest, sinceStalled);
        if (plane.stalled !== wasStalled) flips++;
        if (plane.stallWarning !== wasWarned) {
          warningFlips++;
          if (!plane.stallWarning) shortest = Math.min(shortest, on);
          on = 0;
        }
        if (plane.stallWarning) on += dt;
        wasStalled = plane.stalled;
        wasWarned = plane.stallWarning;
      },
    );
    // The wing itself toggles in and out of the stall many times (by design: the nose bobs).
    expect(flips).toBeGreaterThan(20);
    expect(warningFlips).toBeLessThan(flips / 4);
    if (shortest !== Infinity) expect(shortest).toBeGreaterThanOrEqual(stallRules.hold - dt);
    expect(latest).toBeLessThanOrEqual(stallRules.hold + dt);
    // Lower the nose and fly out of it: the warning goes out once the hold runs down.
    hand(plane, world, 6, () => ({ throttle: 1, pitch: 0 }));
    expect(plane.stalled).toBe(false);
    expect(plane.stallWarning).toBe(false);
  });

  it.each([
    ['Cessna', specs.plane, 75],
    ['F-16', specs.f16, 260],
    ['Iskra', specs.jet, 150],
  ] as const)('the %s, pushed fully forward at speed, pulls no more than its negative g limit', (_, spec, speed) => {
    const least = -0.4 * loadLimit(spec as PlaneSpec);
    const { plane, world, trim } = trimmed(spec as PlaneSpec, speed);
    plane.engine = 1;
    let fewest = Infinity,
      last = plane.body.velocity;
    hand(
      plane,
      world,
      2.5,
      () => ({ throttle: 1, pitch: yokeToPitch(-1, Math.max(-0.6, Math.min(0.6, trim))) }),
      () => {
        const v = plane.body.velocity;
        fewest = Math.min(fewest, v.sub(last).scale(1 / dt).add(new V3(0, 9.81, 0)).dot(plane.body.up) / 9.81);
        last = v;
      },
    );
    expect(fewest).toBeGreaterThan(least * 1.08);
    // It still pushes most of the way to that limit. The pitch-rate damping keeps the wing a
    // little short of the angle it's trimmed to, more so pushing over from level flight, where
    // the path curves by the push and the weight together (the Cessna about -1.1 g, the F-16 -3.2 g).
    expect(fewest).toBeLessThan(least * 0.65);
    expect(negativeLoadShare).toBe(0.4);
  });

  it('rolls the mouse-aim autopilot the short way round to the bank it wants', () => {
    for (const side of [1, -1]) {
      // Banked 170° one way, the aim off to the other side asks for 45° of bank that way: on
      // through the inverted (145°), not back across the top (215°).
      const { plane } = trimmed(specs.plane, 50, 170 * side);
      plane.body.angular = new V3(0, 0, 0);
      // Placed on the ground first: off its wheels before a step clears them.
      for (const w of plane.wheels) w.contact = false;
      expect(bankOf(plane)).toBeCloseTo(170 * side, 3);
      const roll = mouseAim(plane, direction(30 * rad * side, 0)).roll;
      expect(Math.sign(roll)).toBe(side);
      // Shallow banks are as before: toward the aim's side.
      const shallow = trimmed(specs.plane, 50, 20 * side).plane;
      shallow.body.angular = new V3(0, 0, 0);
      for (const w of shallow.wheels) w.contact = false;
      expect(Math.sign(mouseAim(shallow, direction(30 * rad * side, 0)).roll)).toBe(-side);
    }
  });

  it('sinks in a bank with the yoke neutral, and holds height with a little back-pressure', () => {
    const neutral = trimmed(specs.plane, 50, 30);
    hand(neutral.plane, neutral.world, 12, () => ({ pitch: neutral.trim }));
    expect(800 - neutral.plane.body.position.y).toBeGreaterThan(25);
    const pulled = trimmed(specs.plane, 50, 30);
    let worst = 0,
      pull = 0;
    hand(pulled.plane, pulled.world, 10, holdHeight(pulled.plane, pulled.trim), () => {
      worst = Math.max(worst, Math.abs(pulled.plane.body.position.y - 800));
      pull = pulled.plane.controls.pitch - pulled.trim;
    });
    expect(worst).toBeLessThan(10);
    expect(pull).toBeGreaterThan(0);
  });

  it('eases a shallow bank back toward level, and overbanks a steep one', () => {
    const shallow = trimmed(specs.plane, 50, 20);
    hand(shallow.plane, shallow.world, 12, holdHeight(shallow.plane, shallow.trim));
    expect(bankOf(shallow.plane)).toBeGreaterThan(10);
    expect(bankOf(shallow.plane)).toBeLessThan(20);
    const steep = trimmed(specs.plane, 50, 60);
    let most = 0;
    hand(steep.plane, steep.world, 12, holdHeight(steep.plane, steep.trim), () => (most = Math.max(most, bankOf(steep.plane))));
    expect(most).toBeGreaterThan(65);
  });

  it('yaws the nose away from the roll without rudder: much more in the Cessna than the jet', () => {
    const slip = (spec: PlaneSpec, speed: number, rudder: number) => {
      const { plane, world, trim } = trimmed(spec, speed);
      let most = 0;
      hand(plane, world, 1, () => ({ pitch: trim, roll: 1, yaw: rudder }), () => {
        if (Math.abs(slipOf(plane)) > Math.abs(most)) most = slipOf(plane);
      });
      return most;
    };
    const cessna = slip(specs.plane, 35, 0);
    expect(cessna).toBeGreaterThan(6);
    expect(Math.abs(slip(specs.jet, 110, 0))).toBeLessThan(3);
    expect(Math.abs(slip(specs.plane, 35, 1))).toBeLessThan(cessna / 2);
  });

  it.each([
    [specs.plane, 22, 30, 600],
    [specs.jet, 42, 56, 850],
  ] as const)('%s takes off with the yoke pulled halfway back', (spec, low, high, distance) => {
    const world = flatWorld();
    const plane = new Plane(spec);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    let liftoff: { speed: number; z: number } | null = null;
    let touching = { speed: 0, z: 0 };
    hand(plane, world, 40, () => ({ throttle: 1, pitch: 0.5 }), () => {
      if (plane.onGround) touching = { speed: plane.airspeed, z: plane.body.position.z };
      if (!liftoff && plane.airborne) liftoff = touching;
    });
    expect(liftoff).not.toBeNull();
    expect(liftoff!.speed).toBeGreaterThanOrEqual(low);
    expect(liftoff!.speed).toBeLessThanOrEqual(high);
    expect(-liftoff!.z).toBeLessThan(distance);
    expect(plane.crashed).toBe(false);
  });

  it('protects the tail with the yoke held fully back on the runway', () => {
    const world = flatWorld();
    const plane = new Plane(specs.jet);
    plane.place(world, 0, 0, 0);
    plane.body.wake();
    let worst = 0,
      liftoff = 0;
    hand(plane, world, 25, () => ({ throttle: 1, pitch: 1 }), () => {
      if (plane.clearance < 2) worst = Math.max(worst, Math.asin(plane.body.forward.y));
      if (!liftoff && plane.airborne) liftoff = -plane.body.position.z;
    });
    expect(worst).toBeLessThan(12.5 * rad);
    expect(liftoff).toBeGreaterThan(0);
    expect(liftoff).toBeLessThan(850);
    expect(plane.crashed).toBe(false);
    expect(plane.body.position.y).toBeGreaterThan(20);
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

  // A crash froze the aircraft where it was: into a tower 50 m up, it hung there (finding 4.16).
  it('crashes into a tower high up, then falls as a wreck, comes to rest on the ground and stays crashed', () => {
    const world = flatWorld({ boxes: [[-20, -60, 20, -40, 80]] });
    const { plane } = cruising(specs.plane, 45, 50);
    let hit = -1;
    for (let t = 0; t < 12; t += dt) {
      plane.step(dt, world);
      if (plane.crashed && hit < 0) hit = plane.body.position.y;
    }
    expect(hit).toBeGreaterThan(40);
    expect(plane.crashed).toBe(true);
    expect(plane.crashReason).toMatch(/building/);
    // Down on the ground at the tower's foot, not through it, and at rest.
    expect(plane.body.position.y).toBeLessThan(5);
    expect(plane.body.position.z).toBeGreaterThan(-40);
    expect(plane.body.velocity.length()).toBeLessThan(0.5);
    // Its engine stays dead: no thrust or lift carries it off.
    plane.controls = { ...plane.controls, throttle: 1 };
    const still = plane.body.position.clone();
    for (let t = 0; t < 2; t += dt) plane.step(dt, world);
    expect(plane.body.position.sub(still).length()).toBeLessThan(0.3);
  });
});

import { dt as gameStep, hold, testGame, testLayout } from './helpers';
import { stickPush, type StickPush } from '../../src/controls/touch-layout';

// specs/05-flight.md#taxiing-by-touch
describe('taxiing by touch', () => {
  /** On touch, seated in `id` (the Cessna, an F-16 or a C-130) on the ground, aiming ahead. */
  function seated(id: 'plane' | 'f16' | 'cargo', touch = true) {
    const game = testGame({}, [
      ...testLayout().vehicles,
      { id: 'f16', model: 'f16', x: -300, z: -200, yaw: 0 },
      { id: 'cargo', model: 'spooky', x: -700, z: -200, yaw: 0 },
    ]);
    game.flight = game.heliFlight = 'aim';
    game.touch = touch;
    game.resume();
    game.mode = id;
    const plane = game.entry(id)!.physics as Plane;
    plane.driven = true;
    game.center();
    return { game, plane };
  }
  /** The stick pushed forward by `y` (as stickPush says), holding the keys it would. */
  const push = (game: Simulation, y: number, seconds: number, each?: () => void) => {
    game.stick = y ? { x: 0, y } : null;
    const keys = y > 0 ? ['KeyW', ...(y > 0.88 ? ['ShiftLeft'] : [])] : y < 0 ? ['KeyS'] : [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      hold(game, keys, 1 / 60);
      each?.();
    }
  };

  it.each(['plane', 'f16', 'cargo'] as const)('the %s taxis at the speed the stick asks for, and stops when let go', (id) => {
    const { game, plane } = seated(id);
    push(game, 0.85, 15);
    let slowest = Infinity,
      fastest = 0;
    push(game, 0.85, 5, () => {
      slowest = Math.min(slowest, plane.speed);
      fastest = Math.max(fastest, plane.speed);
    });
    expect(slowest).toBeGreaterThan(7);
    expect(fastest).toBeLessThan(9);
    // Halfway to the rim: past the 15% dead band, 0.41 of the way.
    push(game, 0.41, 15);
    expect(plane.speed).toBeGreaterThan(3);
    expect(plane.speed).toBeLessThan(5);
    push(game, 0, 10);
    expect(Math.abs(plane.speed)).toBeLessThan(0.2);
    const still = plane.body.position;
    push(game, 0, 5);
    expect(plane.body.position.sub(still).length()).toBeLessThan(0.3);
    expect(plane.crashed).toBe(false);
  });

  it('runs to take-off power after a second at the rim, and keeps it with the stick let go', () => {
    const { game, plane } = seated('plane');
    push(game, 1, 0.5);
    push(game, 0, 1);
    expect(plane.controls.throttle).toBeLessThan(0.3);
    push(game, 1, 1.1);
    expect(game.notice).toMatch(/Take-off power/);
    push(game, 0, 3);
    expect(plane.controls.throttle).toBe(1);
    expect(plane.speed).toBeGreaterThan(8);
  });

  it('cancels take-off power when the stick is pulled back, and stops', () => {
    const { game, plane } = seated('plane');
    push(game, 1, 1.1);
    push(game, 0, 1);
    push(game, -1, 0.2);
    expect(plane.controls.throttle).toBe(0);
    push(game, 0, 10);
    expect(Math.abs(plane.speed)).toBeLessThan(0.2);
  });

  it('leaves the throttle alone on the ground faster than 16 m/s', () => {
    const { game, plane } = seated('plane');
    hold(game, [], 1);
    plane.body.velocity = plane.body.forward.scale(25);
    plane.engine = 0.5;
    plane.controls = { ...plane.controls, throttle: 0.5 };
    push(game, 0, 0.5);
    expect(plane.onGround).toBe(true);
    expect(plane.controls.throttle).toBe(0.5);
  });

  /** The stick held at (x, y), with the keys it would press, for `seconds`, counting the turn (radians, right positive). */
  const steer = (game: Simulation, plane: Plane, x: number, y: number, seconds: number, each?: () => void) => {
    game.stick = { x, y };
    const keys = [...(y > 0.3 ? ['KeyW'] : y < -0.3 ? ['KeyS'] : []), ...(x > 0.3 ? ['KeyD'] : x < -0.3 ? ['KeyA'] : [])];
    let turned = 0,
      last = plane.body.yaw;
    for (let t = 0; t < seconds; t += 1 / 60) {
      hold(game, keys, 1 / 60);
      turned -= Math.atan2(Math.sin(plane.body.yaw - last), Math.cos(plane.body.yaw - last));
      last = plane.body.yaw;
      each?.();
    }
    return turned;
  };

  it.each([
    ['plane', 7, 8, 3.5],
    ['f16', 9, 12, 4],
    ['cargo', 18, 25, 8],
  ] as const)('the %s turns around with the stick pushed to the side alone, within %i s and %i m, and back the other way in %i s', (id, seconds, reach, back) => {
    const { game, plane } = seated(id);
    hold(game, [], 1);
    const start = plane.body.position;
    let fastest = 0,
      farthest = 0;
    const turned = steer(game, plane, 1, 0, seconds, () => {
      fastest = Math.max(fastest, plane.speed);
      farthest = Math.max(farthest, plane.body.position.sub(start).length());
    });
    expect(turned).toBeGreaterThan(Math.PI);
    expect(fastest).toBeLessThan(taxiRules.turning + 0.6);
    expect(farthest).toBeLessThan(reach);
    // Turning left as well (a heavy airplane takes longer to stop swinging), then let go: it stops.
    expect(steer(game, plane, -1, 0, back)).toBeLessThan(-0.5);
    push(game, 0, 8);
    expect(Math.abs(plane.speed)).toBeLessThan(0.2);
    expect(plane.crashed).toBe(false);
  });

  it('slows for a turn with the stick pushed forward and to the side', () => {
    const { game, plane } = seated('f16');
    push(game, 0.85, 15);
    expect(plane.speed).toBeGreaterThan(7);
    const turned = steer(game, plane, 0.75, 0.75, 14);
    expect(plane.speed).toBeLessThan(5.5);
    expect(turned).toBeGreaterThan(Math.PI);
    expect(plane.crashed).toBe(false);
  });

  it('stops with the stick pulled back and to the side', () => {
    const { game, plane } = seated('plane');
    push(game, 0.5, 6);
    steer(game, plane, 0.4, -0.8, 6);
    expect(Math.abs(plane.speed)).toBeLessThan(0.2);
  });

  it('rolls on along its new heading once the stick lets go of a turn, not back toward the old aim', () => {
    const { game, plane } = seated('plane');
    push(game, 0.5, 6);
    steer(game, plane, 1, 0.5, 3);
    const heading = plane.body.yaw;
    expect(Math.abs(heading)).toBeGreaterThan(45 * rad);
    push(game, 0.5, 4);
    const swing = Math.atan2(Math.sin(plane.body.yaw - heading), Math.cos(plane.body.yaw - heading));
    expect(Math.abs(swing)).toBeLessThan(10 * rad);
  });

  it('works as before with keys: W raises the throttle and holds it', () => {
    const { game, plane } = seated('plane', false);
    hold(game, ['KeyW'], 1);
    expect(plane.controls.throttle).toBeCloseTo(0.5, 1);
    hold(game, [], 1);
    expect(plane.controls.throttle).toBeCloseTo(0.5, 1);
  });
});

describe('the rudder', () => {
  /** The test town's Cessna, cruising north at 500 m with the player at the controls. */
  function airborne() {
    const game = testGame();
    game.flight = game.heliFlight = 'aim';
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
    ['spooky', 'spooky'],
  ] as const)('the %s also settles calmly after full rudder', (_, model) => {
    const game = testGame({}, [{ id: 'x', model, x: 0, z: 0, yaw: 0 }]);
    game.flight = game.heliFlight = 'aim';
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

  it('steers the nose wheel and the rudder with A and D on the ground', () => {
    const game = testGame();
    game.flight = game.heliFlight = 'aim';
    game.resume();
    game.mode = 'plane';
    const plane = game.entry('plane')!.physics as Plane;
    plane.driven = true;
    game.center();
    hold(game, ['KeyD'], 0.5);
    expect(plane.controls.steer).toBeGreaterThan(0.9);
    expect(plane.controls.yaw).toBeGreaterThan(0.9);
  });

  // specs/30-touch-controls.md#how-far-you-push
  it("steers the nose wheel only as far as the touch stick is pushed, whatever keys it holds", () => {
    const game = testGame();
    game.flight = game.heliFlight = 'aim';
    game.resume();
    game.mode = 'plane';
    const plane = game.entry('plane')!.physics as Plane;
    plane.driven = true;
    game.center();
    game.stick = { x: 0.4, y: 0 };
    hold(game, ['KeyD'], 0.5);
    expect(plane.controls.steer).toBeCloseTo(0.4, 6);
    game.stick = { x: -0.25, y: 0 };
    hold(game, ['KeyA'], 0.1);
    expect(plane.controls.steer).toBeCloseTo(-0.25, 6);
    // Let go of the stick and the keys alone steer again.
    game.stick = null;
    hold(game, ['KeyD'], 0.1);
    expect(plane.controls.steer).toBeCloseTo(1, 6);
  });

  it('gives only as much rudder in the air as the touch stick is pushed', () => {
    const { game, plane } = airborne();
    game.stick = { x: 0.3, y: 0 };
    hold(game, ['KeyD'], 0.2);
    expect(plane.controls.yaw).toBeCloseTo(0.3, 6);
  });

  it('keeps the turn the aim asks for while the thumb holds the throttle a little off straight up', () => {
    /** How far it turns in 3 s toward an aim 45° to the right (positive yaw is to the left), with the stick so. */
    const turned = (stick: StickPush) => {
      const { game, plane } = airborne();
      const start = plane.body.yaw;
      game.aimYaw = start - 45 * rad;
      game.stick = stick;
      hold(game, ['KeyW'], 3);
      return -turn(start, plane.body.yaw);
    };
    const straight = turned(stickPush(0, -50, 56));
    // The throttle held up, 9° off vertical: no A or D, but a sliver of sideways push.
    const off = stickPush(8, -50, 56);
    expect(off.x).toBeGreaterThan(0);
    expect(straight).toBeGreaterThan(20 * rad);
    expect(turned(off)).toBeGreaterThan(straight * 0.8);
  });
});

// specs/05-flight.md#controls: S past idle works the wheel brakes on the ground.
describe('braking with S', () => {
  function rolling(flight: 'pro' | 'aim') {
    const game = testGame();
    game.flight = game.heliFlight = flight;
    game.resume();
    game.mode = 'plane';
    const plane = game.entry('plane')!.physics as Plane;
    plane.driven = true;
    hold(game, [], 0.1);
    return { game, plane };
  }

  it.each(['pro', 'aim'] as const)('flying by the %s, cuts the throttle to idle at once, brings the brakes on in 0.4 s, and coasts when let go', (flight) => {
    const { game, plane } = rolling(flight);
    hold(game, ['KeyW'], 0.8);
    expect(plane.controls.throttle).toBeCloseTo(0.4, 1);
    hold(game, ['KeyS'], 0.05);
    expect(plane.controls.throttle).toBe(0);
    hold(game, ['KeyS'], 0.15);
    expect(plane.controls.brake).toBeGreaterThan(0.3);
    expect(plane.controls.brake).toBeLessThan(0.8);
    hold(game, ['KeyS'], 0.25);
    expect(plane.controls.brake).toBe(1);
    hold(game, [], 0.05);
    expect(plane.controls.brake).toBe(0);
    expect(plane.controls.throttle).toBe(0);
    // Pressed again at idle, the brakes come on gradually from nothing.
    hold(game, ['KeyS'], 0.1);
    expect(plane.controls.brake).toBeGreaterThan(0);
    expect(plane.controls.brake).toBeLessThan(0.4);
  });

  /** Seated in a `model` on pavement, at rest. */
  function seated(model: 'plane' | 'gyro' | 'jet' | 'f16' | 'tanker', surface: 'pavement' | 'grass' = 'pavement') {
    const game = testGame({ surface }, [{ id: 'p', model, x: 0, z: 0, yaw: 0 }]);
    game.flight = 'pro';
    game.resume();
    Object.assign(game.walker, game.entryPoint('p', -1));
    game.interact();
    hold(game, [], 1);
    return { game, plane: game.plane! };
  }
  const groundModels = ['plane', 'gyro', 'jet', 'f16', 'tanker'] as const;

  it.each(groundModels)('the %s stops from 15 m/s on S within 18 m', (model) => {
    const { game, plane } = seated(model);
    const b = plane.body;
    b.velocity = b.forward.scale(15);
    const from = b.position;
    for (let t = 0; t < 6 && b.velocity.length() > 0.3; t += gameStep) hold(game, ['KeyS'], gameStep);
    expect(b.velocity.length()).toBeLessThan(0.3);
    expect(b.position.sub(from).length()).toBeLessThan(18);
  });

  // On grass too, where it takes more power to get moving and a jet's engine, slow to spool
  // down, is still pushing once it is; all but the C-130, too heavy to swing round on grass.
  const pivots = groundModels.flatMap((m) => [[m, 'pavement'] as const, ...(m === 'tanker' ? [] : [[m, 'grass'] as const])]);
  it.each(pivots)('the %s pivots round its braked wheel on S with A, on %s, a quarter turn in 4 s (the C-130 7 s, on grass 7 s), at a walk, without tipping', (model, surface) => {
    const { game, plane } = seated(model, surface);
    const b = plane.body;
    const within = model === 'tanker' || surface === 'grass' ? 7 : 4;
    let turned = 0,
      fastest = 0,
      spin = 0,
      tilt = 0;
    for (let t = 0; t < within && turned < Math.PI / 2; t += gameStep) {
      const yaw = b.yaw;
      hold(game, ['KeyS', 'KeyA'], gameStep);
      // Left is a rising heading.
      turned += Math.atan2(Math.sin(b.yaw - yaw), Math.cos(b.yaw - yaw));
      fastest = Math.max(fastest, b.velocity.length());
      spin = Math.max(spin, Math.abs(b.angular.y));
      tilt = Math.max(tilt, Math.abs(b.right.y));
    }
    expect(turned).toBeGreaterThan(Math.PI / 2);
    expect(fastest).toBeLessThan(3);
    expect(spin).toBeLessThan(1);
    expect(tilt).toBeLessThan(0.1);
    expect(plane.crashed).toBe(false);
    // Let go of A, still on S: it stops there.
    hold(game, ['KeyS'], 2);
    expect(b.velocity.length()).toBeLessThan(0.2);
  });

  it('with A or D held, brakes only that side', () => {
    const { game, plane } = rolling('pro');
    hold(game, ['KeyS', 'KeyA'], 1.2);
    expect(plane.controls.brake).toBe(1);
    expect(plane.controls.brakeSide).toBe(-1);
    hold(game, ['KeyS', 'KeyD'], 0.1);
    expect(plane.controls.brakeSide).toBe(1);
    hold(game, ['KeyS'], 0.1);
    expect(plane.controls.brakeSide).toBe(0);
  });

  it.each([specs.plane, specs.jet, specs.f16].map((s) => [s.name, s] as const))(
    '%s pivots harder on the inside brake than on the nose wheel alone, without tipping',
    (_, spec) => {
      const turn = (brakeSide: number) => {
        const world = flatWorld();
        const plane = new Plane(spec);
        plane.place(world, 0, 0, 0);
        plane.body.wake();
        plane.driven = true;
        for (let t = 0; t < 1; t += dt) plane.step(dt, world);
        plane.body.velocity = new V3(0, 0, -4);
        let tilt = 0;
        for (let t = 0; t < 2; t += dt) {
          plane.controls = { ...plane.controls, throttle: spec.style === 'f16' ? 0.20 : 0.15, steer: -1, brake: brakeSide ? 1 : 0, brakeSide };
          plane.step(dt, world);
          tilt = Math.max(tilt, Math.abs(plane.body.right.y));
        }
        expect(tilt).toBeLessThan(0.1);
        expect(plane.crashed).toBe(false);
        return plane.body.yaw;
      };
      const nose = turn(0),
        braked = turn(-1);
      expect(nose).toBeGreaterThan(0);
      expect(braked).toBeGreaterThan(nose * 1.3);
    },
  );

  it('only lowers the throttle in the air', () => {
    const { game, plane } = rolling('pro');
    plane.body.position = new V3(0, 500, 0);
    plane.body.velocity = new V3(0, 0, -45);
    plane.airborne = true;
    hold(game, ['KeyS'], 2);
    expect(plane.controls.throttle).toBe(0);
    expect(plane.controls.brake).toBe(0);
  });

  it('still brakes fully on Space, as the touch Brake button does', () => {
    const { game, plane } = rolling('aim');
    hold(game, ['Space'], 0.05);
    expect(plane.controls.brake).toBe(1);
  });

  it.each([specs.plane, specs.jet, specs.f16, specs.spooky].map((s) => [s.name, s] as const))(
    '%s stops from 25 m/s within 56 m on full brakes, without tipping onto its nose',
    (_, spec) => {
      const world = flatWorld();
      const plane = new Plane(spec);
      plane.place(world, 0, 0, 0);
      plane.body.wake();
      plane.driven = true;
      for (let t = 0; t < 1; t += dt) plane.step(dt, world);
      plane.body.velocity = new V3(0, 0, -25);
      plane.controls = { ...plane.controls, throttle: 0, brake: 1 };
      const z = plane.body.position.z;
      let nose = 0;
      for (let t = 0; t < 10 && plane.speed > 0.2; t += dt) {
        plane.step(dt, world);
        nose = Math.min(nose, plane.body.forward.y);
      }
      expect(plane.speed).toBeLessThan(0.2);
      expect(z - plane.body.position.z).toBeLessThan(56);
      expect(Math.asin(nose)).toBeGreaterThan(-6 * rad);
      expect(plane.crashed).toBe(false);
    },
  );
});

describe('the yoke', () => {
  function seated(model: 'plane' | 'heli' = 'plane') {
    const game = testGame({}, [...testLayout().vehicles, { id: 'heli', model: 'md500', x: -100, z: -200, yaw: 0 }]);
    game.resume();
    game.mode = model;
    const plane = game.entry(model)!.physics as Plane;
    plane.driven = true;
    hold(game, [], 0.1);
    return { game, plane };
  }

  it('is how the airplanes fly by default', () => {
    expect(testGame().flight).toBe('pro');
  });

  it('moves with the mouse and stays where it is left', () => {
    const { game, plane } = seated();
    game.look(175, 0);
    hold(game, [], 0.5);
    expect(game.yokeRoll).toBeCloseTo(0.5, 6);
    expect(plane.controls.roll).toBeCloseTo(0.5, 6);
    // Back (down) raises the nose with the yoke style on, forward with it off.
    game.look(0, 70);
    expect(game.yokePitch).toBeCloseTo(0.2, 6);
    game.yoke = false;
    game.look(0, 70);
    expect(game.yokePitch).toBeCloseTo(0, 6);
    game.yoke = true;
    game.look(5000, 5000);
    expect(game.yokeRoll).toBe(1);
    expect(game.yokePitch).toBe(1);
    hold(game, [], 0.1);
    expect(plane.controls.pitch).toBe(1);
    // Mouse sensitivity scales it.
    game.centerYoke();
    game.sensitivity = 2;
    game.look(-35, 0);
    expect(game.yokeRoll).toBeCloseTo(-0.2, 6);
    // The aim doesn't move, and nothing centers the yoke by itself.
    hold(game, [], 2);
    expect(game.yokeRoll).toBeCloseTo(-0.2, 6);
  });

  it('trims with the wheel and the brackets, centering the yoke there, up to ±0.66', () => {
    const { game, plane } = seated();
    for (let i = 0; i < 5; i++) game.wheel(1);
    expect(game.trim).toBeCloseTo(0.1, 6);
    game.trimStep(-1);
    expect(game.trim).toBeCloseTo(0.08, 6);
    game.look(0, 35);
    hold(game, [], 0.1);
    // The yoke's travel spans from the trim to the stops: 35 px is 0.1 of the way back from 0.08.
    expect(plane.controls.pitch).toBeCloseTo(0.08 + 0.1 * 0.92, 6);
    for (let i = 0; i < 60; i++) game.trimStep(1);
    expect(game.trim).toBeCloseTo(0.66, 6);
    for (let i = 0; i < 80; i++) game.trimStep(-1);
    expect(game.trim).toBeCloseTo(-0.66, 6);
  });

  it('centers with a middle click or C, and resets on boarding', () => {
    const { game } = seated();
    game.look(100, 100);
    game.trimStep(1);
    hold(game, ['Mouse1'], 0.1);
    expect(game.yokeRoll).toBe(0);
    expect(game.yokePitch).toBe(0);
    expect(game.trim).toBeCloseTo(0.02, 6);
    game.look(100, 100);
    hold(game, ['KeyC'], 0.1);
    expect(game.yokeRoll).toBe(0);
    game.look(100, 100);
    game.mode = 'foot';
    hold(game, [], 0.1);
    game.mode = 'plane';
    hold(game, [], 0.1);
    expect(game.yokeRoll).toBe(0);
    expect(game.trim).toBe(0);
  });

  it('looks around with the right button held instead of moving the yoke', () => {
    const { game } = seated();
    hold(game, ['Mouse2'], 0.1);
    game.look(200, 0);
    expect(game.yokeRoll).toBe(0);
    expect(game.lookYaw).not.toBe(0);
    hold(game, [], 0.1);
    expect(game.lookYaw).toBe(0);
  });

  it('works the rudder with A and D, in the air and on the ground', () => {
    const { game, plane } = seated();
    hold(game, ['KeyD'], 0.1);
    expect(plane.controls.yaw).toBe(1);
    expect(plane.controls.steer).toBe(1);
    plane.body.position = new V3(0, 500, 0);
    plane.body.velocity = new V3(0, 0, -45);
    plane.airborne = true;
    hold(game, ['KeyA'], 0.1);
    expect(plane.controls.yaw).toBe(-1);
    // ↓ pulls full back whatever the yoke.
    hold(game, ['ArrowDown'], 0.1);
    expect(plane.controls.pitch).toBe(1);
  });

  it('flies the helicopter by its cyclic, or by mouse aim its aim (specs/59-flight-controls.md#helicopters-pro-and-arcade)', () => {
    const { game } = seated('heli');
    const yaw = game.aimYaw;
    game.look(100, 0);
    expect(game.yokeRoll).toBeGreaterThan(0);
    expect(game.aimYaw).toBe(yaw);
    game.centerYoke();
    game.flight = game.heliFlight = 'aim';
    game.look(100, 0);
    expect(game.yokeRoll).toBe(0);
    expect(game.aimYaw).not.toBe(yaw);
  });
});

describe('the F-16', () => {
  it('passes 300 m/s in level flight at full throttle, and holds its height doing it', () => {
    const { plane, world } = cruising(specs.f16, 150);
    plane.engine = 1;
    plane.afterburner = true;
    let low = Infinity,
      high = -Infinity;
    fly(plane, world, 40, direction(0, 0), 1, () => {
      low = Math.min(low, plane.body.position.y);
      high = Math.max(high, plane.body.position.y);
    });
    expect(plane.airspeed).toBeGreaterThan(300);
    expect(plane.airspeed).toBeLessThan(470);
    expect(plane.crashed).toBe(false);
    expect(high - low).toBeLessThan(60);
  });

  it('trims for level flight at its sea-level top speed, the Iskra too, with room to spare', () => {
    // At 0.6 the F-16 ran out of trim just short of its top speed (it needed -0.612), and had to be held.
    for (const spec of [specs.f16, specs.jet]) {
      const { plane, world } = cruising(spec, 150, 300);
      plane.engine = 1;
      plane.afterburner = spec.style === 'f16';
      fly(plane, world, 60, direction(0, 0), 1);
      const v = plane.airspeed;
      const lift = (spec.mass * 9.81) / (plane.dynamicPressure(v) * spec.wingArea);
      expect(plane.pitchFor(plane.angleFor(lift))).toBeGreaterThan(-yokeRules.maxTrim + 0.03);
    }
  });

  it('rolls faster than the Iskra', () => {
    const roll = (spec: PlaneSpec) => {
      const { plane, world } = cruising(spec, 150);
      hand(plane, world, 0.6, () => ({ roll: 1 }));
      return Math.abs(bankOf(plane));
    };
    expect(roll(specs.f16)).toBeGreaterThan(roll(specs.jet) + 20);
  });
});

describe('sliding tail-first', () => {
  // The angle of attack is ±π flying backward, and its rate was taken across that wrap: the
  // pitch damping saw a jump of 2π in one step and kicked the nose about.
  it('takes no kick in pitch as the angle of attack crosses ±π', () => {
    const { plane, world } = cruising(specs.f16, 0);
    // Sliding backward (nose north, moving south) at 40 m/s, a little below level.
    plane.body.velocity = new V3(0, -0.5, 40);
    plane.engine = 0;
    plane.step(dt, world);
    const before = plane.body.orientation.unrotate(plane.body.angular).x;
    // Now a little above level: the angle of attack goes from just under π to just over -π.
    plane.body.velocity = new V3(0, 0.5, 40);
    plane.step(dt, world);
    const after = plane.body.orientation.unrotate(plane.body.angular).x;
    expect(Math.abs(after - before)).toBeLessThan(0.5);
  });
});

