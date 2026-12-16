// specs/05-flight.md#altitude-and-iskra-performance
import { describe, expect, it } from 'vitest';
import { arcadeLaw, freshHold, readPilot, throttleLaw } from '../../src/gameplay/flight-laws';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3, degrees } from '../../src/physics/math';
import { Plane, mouseAim } from '../../src/physics/plane';
import { gravity } from '../../src/physics/rigid-body';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

const kt = 3600 / 1852;
const dt = 1 / 120;
const powered = ['plane', 'cub', 'beaver', 'tanker', 'spooky', 'jet', 'f16'] as const;

function at(spec: PlaneSpec, height: number) {
  const p = new Plane(spec);
  p.body.position.y = height;
  p.engine = 1;
  p.gearDown = false;
  p.gear = 0;
  return p;
}

// Sweep the clean level-flight polar at full throttle. Excess power per unit weight
// gives the steady climb estimate without counting a zoom climb as engine performance.
function performance(spec: PlaneSpec, height: number) {
  const p = at(spec, height);
  const weight = spec.mass * gravity;
  let climb = -Infinity, top = 0;
  for (let v = 5; v < 550; v += 0.25) {
    const qs = p.dynamicPressure(v) * spec.wingArea;
    const cl = weight / qs;
    if (cl > spec.maxLift) continue;
    const drag = qs * (p.parasiticDrag() + spec.induced * cl ** 2);
    const excess = p.availableThrust(v) - drag;
    climb = Math.max(climb, (excess * v) / weight);
    if (excess >= 0) top = v * kt;
  }
  return { climb, top };
}

describe('powered airplanes in thin air', () => {
  it.each([[-100, 1.225], [0, 1.225], [5000, 0.736], [11000, 0.364], [15000, 0.194]])('has standard density at %i m', (height, density) => {
    const p = at(specs.plane, height);
    expect(p.dynamicPressure(100) / 5000).toBeCloseTo(density, 2);
  });

  it.each(powered)('%s loses climb and engine output with height and recovers on descent', (id) => {
    const spec = specs[id] as PlaneSpec;
    const p = at(spec, 0);
    const full = p.availableThrust(35);
    p.body.position.y = 1524;
    const mid = p.availableThrust(35) / full;
    p.body.position.y = 3048;
    const high = p.availableThrust(35) / full;
    expect(high).toBeLessThan(mid);
    expect(mid).toBeLessThanOrEqual(1);
    if (id === 'plane' || id === 'cub') {
      expect(mid).toBeGreaterThanOrEqual(0.82);
      expect(mid).toBeLessThanOrEqual(0.88);
      expect(high).toBeGreaterThanOrEqual(0.67);
      expect(high).toBeLessThanOrEqual(0.75);
    }
    if (id === 'beaver') expect(mid).toBeGreaterThanOrEqual(0.88);
    expect(performance(spec, 3048).climb).toBeLessThan(performance(spec, 0).climb);
    p.body.position.y = 0;
    expect(p.availableThrust(35)).toBe(full);
  });

  it('gives the two Hercules the same performance and jets distinct thrust curves', () => {
    for (const h of [0, 1524, 3048, 6096]) expect(performance(specs.tanker, h)).toEqual(performance(specs.spooky, h));
    expect(at(specs.f16, 6096).availableThrust(0) / specs.f16.thrust).toBeGreaterThan(at(specs.jet, 6096).availableThrust(0) / specs.jet.thrust);
  });

  it('keeps the extra climb of the 19 kN Iskra but runs out of climb near 11 km', () => {
    const { climb } = performance(specs.jet, 0);
    expect(climb).toBeGreaterThan(31);
    expect(climb).toBeLessThan(38);
    const { top } = performance(specs.jet, 5000);
    expect(top).toBeGreaterThan(370);
    expect(top).toBeLessThan(405);
    expect(performance(specs.plane, 6096).climb).toBeLessThan(0);
    expect(performance(specs.jet, 6096).climb).toBeGreaterThan(3);
    expect(performance(specs.jet, 10000).climb).toBeGreaterThan(0.5);
    expect(performance(specs.jet, 12000).climb).toBeLessThan(0.5);
  });

  it('trims an airborne start for local density and loses acceleration despite full throttle', () => {
    function launch(height: number) {
      const game = testGame();
      game.flight = 'pro';
      game.resume();
      expect(game.startFlight('jet', { x: 0, y: height, z: 0, yaw: 0, speed: 100, throttle: 1 })).toBe(true);
      const p = game.plane!;
      const alpha = p.pitchTarget(game.trim);
      const cl = p.liftCoefficient(alpha);
      expect(p.dynamicPressure(100) * p.spec.wingArea * cl).toBeCloseTo(p.spec.mass * gravity, 4);
      p.body.orientation = Quat.fromYawPitchRoll(0, alpha);
      p.gearDown = false;
      p.gear = 0;
      for (let i = 0; i < 120; i++) game.step(dt, new Set());
      expect(p.controls.throttle).toBe(1);
      expect(p.engine).toBe(1);
      return p.airspeed;
    }
    expect(launch(500)).toBeGreaterThan(launch(5000) + 1);
  });

  it('uses indicated airspeed for stall references, flaps and overspeed, including in wind', () => {
    const game = testGame();
    game.resume();
    const { x, z } = game.entryPoint('plane', -1);
    Object.assign(game.walker, { x, z });
    game.interact();
    const p = game.plane!;
    p.airborne = true;
    p.body.position.y = 5000;
    p.air = new V3(0, 0, -10);
    p.body.velocity = new V3(0, 0, -200 / kt - 10);
    expect(p.airspeed * kt).toBeCloseTo(200);
    expect(p.indicatedAirspeed * kt).toBeCloseTo(155, 0);
    expect(game.overspeedWarning).toBe(false);
    p.body.position.y = 0;
    expect(game.overspeedWarning).toBe(true);
    p.setFlaps(1);
    p.body.velocity.z = -130 / kt - 10;
    expect(p.flapOverspeed).toBe(true);
    p.body.position.y = 5000;
    expect(p.flapOverspeed).toBe(false);
    const stall = Math.sqrt((p.spec.mass * gravity) / (p.dynamicPressure(1) * p.spec.wingArea * p.spec.maxLift));
    p.body.velocity.z = -stall - 10;
    expect(p.indicatedAirspeed).toBeCloseTo(p.stallSpeed, 5);
  });

  it('leaves the sleigh alone', () => {
    const p = at(specs.sleigh, 5000);
    expect(p.dynamicPressure(100)).toBeCloseTo(6125);
    expect(p.availableThrust(0)).toBe(p.spec.thrust);
  });
});

function coast(mode: 'arcade' | 'aim' | 'pro', climb: number, full = false, gear = false, height = 500) {
  const p = at(specs.jet, height);
  const world = flatWorld();
  const b = p.body;
  p.place(world, 0, 0, 0);
  b.wake();
  b.position.y = height;
  p.step(dt, world);
  const gamma = climb * degrees;
  const direction = new V3(0, Math.sin(gamma), -Math.cos(gamma));
  const v = 200 / kt;
  const alpha = p.angleFor((p.spec.mass * gravity * Math.cos(gamma)) / (p.dynamicPressure(v) * p.spec.wingArea));
  b.position = new V3(0, height, 0);
  b.velocity = direction.scale(v);
  b.orientation = Quat.fromYawPitchRoll(0, gamma + alpha);
  b.angular = new V3();
  p.airborne = true;
  p.gearDown = gear;
  p.gear = Number(gear);
  p.engine = p.controls.throttle = Number(full);
  const pilot = readPilot({ keys: new Set(['KeyS']), stick: null, yoke: { pitch: 0, roll: 0, trim: 0 }, pullToClimb: true });
  let hold = freshHold();
  let peak = 200, five = 0;
  const energy = () => b.position.y + p.airspeed ** 2 / (2 * gravity);
  let previous = energy();
  for (let tick = 1; tick <= 1200; tick++) {
    const arc = arcadeLaw(p, pilot, hold, dt);
    hold = arc.hold;
    const controls = mode === 'arcade' ? arc.controls : mode === 'aim' ? mouseAim(p, direction) : { pitch: p.pitchFor(alpha), roll: 0, yaw: 0, steer: 0 };
    p.controls = { ...controls, throttle: throttleLaw(p.controls.throttle, pilot, dt), brake: 0 };
    p.step(dt, world);
    peak = Math.max(peak, p.airspeed * kt);
    if (tick === 600) five = p.airspeed * kt;
    if (tick % 120 === 0) {
      if (!full || tick >= 480) expect(energy()).toBeLessThan(previous);
      previous = energy();
    }
  }
  expect(p.crashed || p.stalled).toBe(false);
  return { peak, five, loss: 200 - p.airspeed * kt, feet: (b.position.y - height) / 0.3048 };
}

describe('Iskra energy', () => {
  it.each(['arcade', 'aim'] as const)('slows promptly from full throttle in a 5° climb in %s', (mode) => {
    const run = coast(mode, 5, true);
    expect(run.peak).toBeLessThan(204);
    expect(run.five).toBeLessThanOrEqual(193);
    expect(run.loss).toBeGreaterThanOrEqual(22);
    expect(run.loss).toBeLessThanOrEqual(32);
    expect(run.feet).toBeGreaterThanOrEqual(240);
    expect(run.feet).toBeLessThanOrEqual(300);
  });

  it('loses energy even with the Pro yoke held at its initial trim', () => {
    coast('pro', 5);
  });

  it.each(['arcade', 'aim'] as const)('holds the requested path at idle in %s while speed bleeds off', (mode) => {
    const level = coast(mode, 0);
    expect(Math.abs(level.feet)).toBeLessThan(10);
    expect(level.loss).toBeGreaterThanOrEqual(15);
    expect(level.loss).toBeLessThanOrEqual(20);
    expect(coast(mode, 0, false, true).loss).toBeGreaterThan(level.loss + 4);
    const up = coast(mode, 5);
    expect(up.loss).toBeGreaterThanOrEqual(31);
    expect(up.loss).toBeLessThanOrEqual(37);
    expect(up.feet).toBeGreaterThanOrEqual(240);
    expect(up.feet).toBeLessThanOrEqual(290);
    expect(Math.abs(coast(mode, 0, false, false, 5000).feet)).toBeLessThan(15);
  });
});
