// specs/05-flight.md#altitude-for-rotorcraft-and-the-hang-glider
import { describe, expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { Gyro } from '../../src/physics/gyro';
import { Helicopter } from '../../src/physics/helicopter';
import { V3 } from '../../src/physics/math';
import { Plane } from '../../src/physics/plane';
import { gravity } from '../../src/physics/rigid-body';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

const dt = 1 / 120;
const world = flatWorld();
const kt = 3600 / 1852;

function aloft<T extends Plane>(p: T, height: number, speed = 0) {
  p.place(world, 0, 0, 0);
  p.driven = true;
  p.body.wake();
  p.body.position.y = height;
  p.body.velocity = new V3(0, 0, -speed);
  p.airborne = true;
  p.controls.brake = 0;
  if (p instanceof Gyro || p instanceof Helicopter) p.rotor = 1;
  return p;
}

function fly(p: Plane, seconds: number) {
  for (let i = 0; i < seconds * 120; i++) p.step(dt, world);
  expect(p.crashed).toBe(false);
}

it.each(['md500', 'apache', 'gyro', 'glider'] as const)('%s reads indicated speed from airflow at altitude', (id) => {
  const p = new Plane(specs[id]);
  p.body.position.y = 3000;
  p.body.velocity.z = -30;
  expect(p.indicatedAirspeed * kt).toBeCloseTo(50, 0);
  p.air.z = -10;
  p.body.velocity.z = -40;
  expect(p.indicatedAirspeed * kt).toBeCloseTo(50, 0);
  expect(p.airspeed).toBe(30);
});

function helicopter(id: 'md500' | 'apache', height: number) {
  const h = aloft(new Helicopter(specs[id]), height);
  h.controls.throttle = 1;
  h.command.collective = 1;
  return h;
}

it('reduces vertical climb with height while retaining more in the Apache', () => {
  const climb = (id: 'md500' | 'apache', height: number) => {
    const h = helicopter(id, height);
    fly(h, 10);
    return h.body.velocity.y;
  };
  for (const id of ['md500', 'apache'] as const) {
    const low = climb(id, 100);
    expect(low).toBeGreaterThan(6.5);
    expect(low).toBeLessThan(9);
  }
  const light = climb('md500', 3000);
  const heavy = climb('apache', 3000);
  expect(light).toBeGreaterThan(0.5);
  expect(light).toBeLessThan(2.5);
  expect(heavy).toBeGreaterThan(1.5);
  expect(heavy).toBeLessThan(3.5);
  expect(heavy - light).toBeGreaterThanOrEqual(0.5);
});

describe.each([['md500', 3500, 4000], ['apache', 4250, 4750]] as const)('%s hover', (id, low, high) => {
  it('needs more collective at altitude with the rotor still at full speed', () => {
    const settings = [100, 1500, 3000].map((height) => {
      const h = helicopter(id, height);
      h.command.hover = 0;
      fly(h, 10);
      expect(Math.abs(h.body.position.y - height)).toBeLessThan(2);
      expect(h.rotor).toBe(1);
      return h.command.collective;
    });
    expect(settings[0]).toBeGreaterThan(0.58);
    expect(settings[0]).toBeLessThan(0.61);
    expect(settings[1]).toBeGreaterThan(settings[0]);
    expect(settings[2]).toBeGreaterThan(Math.max(0.75, settings[1]));
  });

  it('crosses the hover ceiling smoothly and can still lift in moving air', () => {
    // Measure the vertical force in weights before a climb changes inflow.
    const lift = (height: number, speed = 0, wind = 0) => {
      const h = helicopter(id, height);
      h.body.velocity.z = -speed;
      h.air.z = wind;
      h.step(dt, world);
      return 1 + h.body.velocity.y / (gravity * dt);
    };
    let previous = lift(low - 25);
    let ceiling = 0;
    for (let y = low; y <= high; y += 25) {
      const ratio = lift(y);
      expect(ratio).toBeLessThan(previous);
      expect(previous - ratio).toBeLessThan(0.01);
      if (ratio <= 1 && previous > 1) ceiling = y;
      previous = ratio;
    }
    expect(ceiling).toBeGreaterThanOrEqual(low);
    expect(lift(ceiling, 20)).toBeGreaterThan(1.03);
    expect(lift(ceiling, 0, 20)).toBeCloseTo(lift(ceiling, 20), 5);
    expect(lift(ceiling, 20, -20)).toBeCloseTo(lift(ceiling), 5);
    const h = helicopter(id, ceiling + 300);
    h.command.hover = 0;
    fly(h, 5);
    expect(h.command.collective).toBe(1);
    expect(h.body.position.y).toBeLessThan(ceiling + 299);
    h.body.position.y = ceiling - 300;
    h.body.velocity = new V3();
    fly(h, 10);
    expect(h.body.position.y).toBeCloseTo(ceiling - 300, 0);
    expect(h.command.collective).toBeLessThan(1);
  });

  it('holds position over the ground in steady wind', () => {
    const h = helicopter(id, 1500);
    h.air = new V3(6, 0, 8);
    h.command.hover = 0;
    fly(h, 15);
    expect(h.body.velocity.length()).toBeLessThan(0.15);
    expect(h.body.position.sub(new V3(0, 1500, 0)).length()).toBeLessThan(2);
  });
});

describe('gyrocopter', () => {
  it('needs more true speed for the same rotor spin on a high runway', () => {
    const runway = flatWorld({ height: () => 3000 });
    const p = new Gyro(specs.gyro);
    p.place(runway, 0, 0, 0);
    p.driven = true;
    p.body.wake();
    p.controls.brake = 0;
    function roll(speed: number) {
      for (let i = 0; i < 600; i++) {
        p.body.velocity.z = -speed;
        p.step(dt, runway);
      }
      expect(p.onGround).toBe(true);
      expect(p.crashed).toBe(false);
      return p.rotor;
    }
    expect(roll(0)).toBeCloseTo(0.6, 2);
    expect(roll(14)).toBeCloseTo(Math.sqrt(p.densityRatio), 2);
    expect(roll(14 / Math.sqrt(p.densityRatio))).toBeGreaterThanOrEqual(0.99);
  });

  it('autorotates from descent through the air, even with no forward speed', () => {
    const p = aloft(new Gyro(specs.gyro), 3000);
    p.step(dt, world); // Refresh wheel contacts after lifting it off the runway.
    expect(p.onGround).toBe(false);
    p.body.velocity.y = -8;
    p.step(dt, world);
    expect(p.rotor).toBe(1);
    // Descending at the same rate as the surrounding air removes that flow.
    p.air = p.body.velocity.clone();
    p.step(dt, world);
    expect(p.rotor).toBeLessThan(1);
  });

  it('loses pusher power and climb but keeps autorotating at idle', () => {
    const climb = (height: number) => {
      const p = aloft(new Gyro(specs.gyro), height);
      const speed = 22 / Math.sqrt(p.densityRatio);
      p.body.velocity.z = -speed;
      p.controls.pitch = p.pitchFor(p.angleFor((p.spec.mass * gravity) / (p.dynamicPressure(speed) * p.spec.wingArea)));
      p.controls.throttle = p.engine = 1;
      fly(p, 20);
      const y = p.body.position.y;
      fly(p, 10);
      const rate = (p.body.position.y - y) / 10;
      p.controls.throttle = p.engine = 0;
      fly(p, 10);
      expect(p.rotor).toBeGreaterThan(0.95);
      expect(p.stalled).toBe(false);
      return rate;
    };
    const low = climb(500);
    const high = climb(3000);
    expect(low).toBeGreaterThan(3);
    expect(low).toBeLessThan(6);
    expect(high).toBeGreaterThan(0);
    expect(high).toBeLessThan(low - 1);
  });

  it('warns at 100 indicated knots', () => {
    const game = testGame({}, [{ id: 'gyro', model: 'gyro', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    game.startFlight('gyro', { x: 0, z: 0, yaw: 0, y: 3000, speed: 110 / kt });
    expect(game.overspeedWarning).toBe(false);
    game.plane!.body.velocity.z = -120 / kt;
    expect(game.overspeedWarning).toBe(true);
  });
});

it('the glider covers the same distance per meter lost but flies and sinks faster up high', () => {
  function glide(height: number, throttle = 0) {
    const p = aloft(new Plane(specs.glider), height);
    p.body.velocity.z = -14 / Math.sqrt(p.densityRatio);
    p.controls.throttle = throttle;
    fly(p, 30);
    // Average over the glide after settling. Speed and sink oscillate out of phase.
    const start = p.body.position;
    fly(p, 30);
    const v = p.body.position.sub(start).scale(1 / 30);
    expect(p.indicatedAirspeed).toBeGreaterThan(13);
    expect(p.indicatedAirspeed).toBeLessThan(15);
    const ratio = Math.hypot(v.x, v.z) / -v.y;
    expect(ratio).toBeGreaterThan(9);
    expect(ratio).toBeLessThan(12);
    return { speed: v.length(), sink: -v.y, ratio };
  }
  const low = glide(500);
  const high = glide(3000);
  expect(glide(3000, 1)).toEqual(high);
  for (const key of ['speed', 'sink'] as const) {
    expect(high[key] / low[key]).toBeGreaterThan(1.10);
    expect(high[key] / low[key]).toBeLessThan(1.18);
  }
  expect(Math.abs(high.ratio / low.ratio - 1)).toBeLessThan(0.05);
});

it('keeps the sleigh on the same flight path at any altitude', () => {
  function ride(height: number) {
    const p = aloft(new Gyro(specs.sleigh), height, 25);
    p.controls.throttle = 0.5;
    const from = p.body.position.clone();
    fly(p, 10);
    expect(p.densityRatio).toBe(1);
    expect(p.indicatedAirspeed).toBe(p.airspeed);
    return { displacement: p.body.position.sub(from), velocity: p.body.velocity };
  }
  const low = ride(500), high = ride(5000);
  expect(high.displacement.sub(low.displacement).length()).toBeLessThan(0.1);
  expect(high.velocity.sub(low.velocity).length()).toBeLessThan(0.01);
});
