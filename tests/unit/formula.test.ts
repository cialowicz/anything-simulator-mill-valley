import { expect, it } from 'vitest';
import { Car, aeroLoad, tireHeat } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { formulaSpec, FormulaRace, numbers, paints, storedPaint } from '../../src/gameplay/formula';
import { formulaModel } from '../../src/world/models/formula';
import { Profile } from '../../src/world/ridge-profile';
import { parseTownEvent } from '../../src/net/town-net';
import { engineOf, Gearbox } from '../../src/audio/mix';

const lap = new Profile(true);
it('keeps the six liveries interchangeable and reserves original numbers first', () => {
  expect(paints.map((p) => p.number)).toEqual([12, 2, 20, 28, 5, 11]);
  expect(numbers([0, 0, 0, 1, 2])).toEqual([12, 1, 3, 2, 20]);
  expect(storedPaint('4')).toBe(4);
  expect(storedPaint('6')).toBe(0);
  for (const [i, p] of paints.entries()) {
    const m = formulaModel(i, p.number);
    expect(m.body.bounds().max[2] - m.body.bounds().min[2]).toBeCloseTo(formulaSpec.length, 0);
    expect(m.body.positions.every(Number.isFinite)).toBe(true);
    expect(m.wheels).toHaveLength(4);
    expect(m.wheels[2].width).toBeGreaterThan(m.wheels[0].width);
  }
});

it('caps downforce and heats only under load', () => {
  for (const [v, load] of [
    [0, 0],
    [100, 0.2],
    [200, 0.8],
    [300, 1.6],
  ])
    expect(aeroLoad(v / 3.6)).toBeCloseTo(load);
  expect(tireHeat(0, 1, 45)).toBe(1);
  expect(tireHeat(1, 0, 90)).toBe(0);
});
it.each([30, 60])('meets warm acceleration and top speed at %i fps', (fps) => {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.heat = 1;
  c.controls.throttle = 1;
  let launch = 0;
  for (let i = 1; i <= fps * 40; i++) {
    for (let j = 0; j < 120 / fps; j++) c.step(1 / 120, world);
    if (!launch && c.speed * 3.6 >= 100) launch = i / fps;
  }
  expect(launch).toBeGreaterThanOrEqual(2.5);
  expect(launch).toBeLessThanOrEqual(3.5);
  expect(c.speed * 3.6).toBeGreaterThan(305);
  expect(c.speed * 3.6).toBeLessThan(325);
});
function turn(speed: number, steer: number, braking = false) {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.body.velocity.z = -speed;
  c.controls.steer = steer;
  let g = 0;
  for (let i = 0; i < 120; i++) {
    c.heat = 1;
    c.controls.brake = braking && i < 60 ? 1 : 0;
    const { x, z } = c.body.velocity;
    c.step(1 / 120, world);
    // Resolve the actual change in velocity perpendicular to the path.
    const lateral = (((x * c.body.velocity.z - z * c.body.velocity.x) / Math.hypot(x, z)) * 120) / 9.81;
    if (i >= 60) g += Math.abs(lateral) / 60;
    if (speed === 31.29 && [11, 29, 59, 119].includes(i)) {
      const { position, velocity } = c.body;
      const front = c.wheels.filter((w) => w.front).map((w) => (w.patch!.slip * 180) / Math.PI);
      expect([lateral, velocity.length(), position.x, position.z, ...front].every(Number.isFinite)).toBe(true);
      if (process.env.FORMULA_TRACE)
        console.log([steer, braking, (i + 1) / 120, lateral, velocity.length(), position.x, position.z, ...front].join(','));
    }
  }
  return { g, yaw: -steer * c.body.yaw };
}
it.each([-1, 1])('steers through braking in both directions (%i)', (side) => {
  expect(turn(200 / 3.6, side).g).toBeGreaterThan(turn(100 / 3.6, side).g * 1.25);
  const coast = turn(31.29, side);
  expect(coast.yaw).toBeGreaterThan(0.2);
  expect(turn(31.29, side, true).yaw).toBeGreaterThan(coast.yaw);
});

it('ignores pit, reversed, skipped and implausible crossings, resets at the last gate', () => {
  const race = new FormulaRace(lap, 'Practice');
  race.join('me', 0);
  race.start('me', 0, false);
  const d = race.state.drivers[0];
  const go = (s: number, t: number, offset = 0) => race.move(d, lap.at(s, offset), t);
  go(640, 10, 14);
  go(650, 11, 14);
  go(650, 14);
  go(635, 15);
  expect(d.lap).toBe(0);
  go(645, 16);
  expect(d.lap).toBe(1);
  go(1000, 16.1);
  expect(d.gate).toBe(0);
  go(830, 19);
  expect(d.gate).toBe(2);
  race.recover(d, 20);
  expect(d.clean).toBe(false);
  expect(d.gate).toBe(2);
});
it('locks a human grid, fills empty places, retires a lost driver after grace', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('a', 0);
  r.join('b', 0);
  expect(r.start('b', 1, true)).toBe(false);
  expect(r.start('a', 1, true)).toBe(true);
  r.join('late', 3);
  expect(r.state.drivers).toHaveLength(8);
  expect(r.state.drivers[1].number).toBe(1);
  r.step(14, new Set(['a']));
  expect(r.state.drivers[1].out).toBe(false);
  r.step(30, new Set(['a']));
  expect(r.state.drivers[1].out).toBe(true);
});
it('transfers an unattended lobby to its remaining organizer after the grace period', () => {
  const r = new FormulaRace(lap, 'Club');
  for (const id of ['a', 'b', 'c']) r.join(id, 0);
  r.step(1, new Set(['c']));
  r.step(17, new Set(['c']));
  expect(r.state.drivers.map((d) => d.id)).toEqual(['c']);
  expect(r.state.host).toBe('c');
});
it('admits twelve humans, with no AI and no duplicate numbers', () => {
  const r = new FormulaRace(lap, 'Club');
  for (let i = 0; i < 14; i++) r.join(String(i), i % 6);
  r.start('0', 0, true);
  expect(r.state.drivers).toHaveLength(12);
  expect(new Set(r.state.drivers.map((d) => d.number)).size).toBe(12);
  expect(r.state.drivers.some((d) => d.ai)).toBe(false);
});
it('completes every AI lap through the timing gates at distinct pace levels', () => {
  const times = (['Rookie', 'Club', 'Pro'] as const).map((pace) => {
    const r = new FormulaRace(lap, pace);
    r.join('me', 0);
    r.start('me', 0, true);
    const field = r.state.drivers.slice(1);
    for (let i = 1; i < 6000 && field.some((d) => !d.finish); i++) r.step(i / 10);
    expect(field.every((d) => d.finish && d.best && d.lap === 3)).toBe(true);
    return Math.min(...field.map((d) => d.finish!));
  });
  expect(times[0]).toBeGreaterThan(times[1]);
  expect(times[1]).toBeGreaterThan(times[2]);
});

it('admits only known commands and liveries, never client positions or results', () => {
  expect(parseTownEvent({ k: 'formula', do: 'join', paint: 6 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'finish', place: 1 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'start', fill: 1 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'join', paint: 2, place: 1 })).toEqual({ k: 'formula', do: 'join', paint: 2 });
});
it('uses a high-revving V12 with a stepped transmission', () => {
  const engine = engineOf(formulaSpec);
  expect(engine.cylinders).toBe(12);
  expect(engine.redline).toBeGreaterThan(11000);
  expect(new Gearbox(formulaSpec.topSpeed, engine).gear).toBe(1);
});

it('finishes once after three complete circuits, with an invalid lap excluded from the best time', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('one', 0);
  r.start('one', 0, true);
  const d = r.state.drivers[0];
  for (let s = 635; s < 644 + 3 * lap.length + 90; s += 5) {
    const t = 5 + (s - 634) / 45;
    r.move(d, lap.at(s, s >= 950 && s <= 960 ? 10 : 0), t);
    if (s === 6000) expect(d.best).toBe(0);
  }
  expect(d.finish).toBeCloseTo((3 * lap.length + 9) / 45, 1);
  expect(d.best).toBeCloseTo(lap.length / 45, 1);
  expect(d.lap).toBe(3);
});
it('threads past a stationary car and finishes a full lap with warmed tires', () => {
  const r = new FormulaRace(lap, 'Pro');
  r.join('me', 0);
  r.start('me', 0, true);
  const d = r.state.drivers[1];
  for (let i = 1; i <= 1800 && d.lap < 2; i++) r.step(i / 10);
  expect(d.lap).toBe(2);
  expect(d.heat).toBe(1);
});

it('uses the available power under load, coasts to cool, and takes no heat from airborne wheelspin', () => {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.controls.throttle = 1;
  for (let i = 0; i < 120 * 10; i++) c.step(1 / 120, world);
  expect(c.heat).toBeGreaterThan(0.15);
  const hot = c.heat;
  c.body.position.y += 120;
  for (let i = 0; i < 120; i++) c.step(1 / 120, world);
  expect(c.heat).toBeCloseTo(hot - 1 / 90, 4);
});
