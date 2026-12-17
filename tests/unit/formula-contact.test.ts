import { expect, it } from 'vitest';
import { FormulaRace, formulaSpec } from '../../src/gameplay/formula';
import { applyImpacts, contact as sweep, passingLane } from '../../src/gameplay/formula-contact';
import { Car } from '../../src/physics/car';
import { Profile } from '../../src/world/ridge-profile';

const lap = new Profile(true);
const at = (x: number, z: number, y = 0, yaw = 0) => ({ x, y, z, yaw });
const car = (x: number, z: number, vx: number, vz: number) => ({ ...at(x, z), vx, vz });

type Pose = ReturnType<typeof at>;
type Moving = ReturnType<typeof car>;
const contact = (spec: typeof formulaSpec, a: Moving, previousA: Pose, b: Moving, previousB: Pose) =>
  sweep(spec, a, { ...a, previous: previousA }, b, { ...b, previous: previousB });

it('preserves forward motion on a brush and separates cars without adding energy', () => {
  const a = car(0, 0, 1, -40), b = car(2.35, 0, 0, -40);
  expect(contact(formulaSpec, a, a, b, b)).toBeUndefined();
  b.x = 2;
  const hit = contact(formulaSpec, a, at(-0.2, 4), b, at(2, 4))!;
  expect(hit.dx).toBeLessThan(0);
  expect(hit.dvx).toBeLessThan(0);
  expect(hit.dvz).toBeCloseTo(0);
  a.vx = 0;
  expect(contact(formulaSpec, a, a, b, b)!.dvx).toBeCloseTo(0);
  expect(contact(formulaSpec, a, a, { ...b, y: 6 }, at(2, 0, 6))).toBeUndefined();
  expect(contact(formulaSpec, a, a, { ...b, x: 3, yaw: Math.PI / 2 }, at(3, 0))).toBeDefined();
});

it('shares a rear impact, including when a fast car sweeps completely through in one update', () => {
  const a = car(0, 4, 0, -50), b = car(0, 0, 0, -35);
  const hit = contact(formulaSpec, a, at(0, 9), b, at(0, 3.5))!;
  expect(hit.dvz).toBeGreaterThan(0);
  expect((50 - hit.dvz) ** 2 + (35 + hit.dvz) ** 2).toBeLessThanOrEqual(50 ** 2 + 35 ** 2);
  expect(a.z + 2 * hit.dz).toBeGreaterThanOrEqual(formulaSpec.length);
  const through = contact(formulaSpec, car(0, -6, 0, -70), at(0, 8), car(0, 0, 0, 0), b)!;
  expect(-6 + 2 * through.dz).toBeGreaterThanOrEqual(formulaSpec.length);
});

it('uses the host correction once on each real car and protects recovery until clear', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('a', 0);
  r.join('b', 1);
  r.start('a', 0, false);
  const [lead, chase] = r.state.drivers;
  const pair = (s: number, t: number) => {
    r.move(lead, lap.at(640), t);
    r.move(chase, lap.at(s), t);
    r.step(t, new Set(['a', 'b']));
  };
  pair(634, 5.3);
  pair(636, 5.4);
  const body = new Car(formulaSpec);
  expect(lead.impacts).toHaveLength(1);
  const seq = applyImpacts(body, lead.impacts, 0, 5.4);
  const speed = body.body.velocity.length();
  expect(speed).toBeGreaterThan(0);
  expect(applyImpacts(body, lead.impacts, seq, 5.5)).toBe(seq);
  expect(body.body.velocity.length()).toBe(speed);
  applyImpacts(body, chase.impacts, 0, 5.4);
  expect(body.body.velocity.length()).toBeCloseTo(0);
  r.recover(chase, 5.41);
  pair(640, 5.6);
  expect(chase.protected).toBe(true);
  expect(chase.impacts?.length ?? 0).toBe(0);
  pair(632, 5.7);
  expect(chase.protected).toBeFalsy();
  expect(chase.lap).toBe(0);
});

it('keeps an impact at the start line from giving away or losing the first gate', () => {
  const race = new FormulaRace(lap, 'Club');
  race.join('a', 0);
  race.join('b', 1);
  race.start('a', 0, false);
  const [a, b] = race.state.drivers;
  race.move(a, lap.at(642.9), 5.3);
  race.move(b, lap.at(637), 5.3);
  race.step(5.3);
  race.move(a, lap.at(642.9), 5.4);
  race.move(b, lap.at(639.5), 5.4);
  race.step(5.4);
  expect(a.impacts).toHaveLength(1);
  expect(a.lap).toBe(0);
  race.move(a, lap.at(644), 5.5);
  expect(a.lap).toBe(1);
});

it('leaves stale, disconnected and teleported racers out of contact', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('a', 0);
  r.join('b', 1);
  r.start('a', 0, false);
  const [a, b] = r.state.drivers;
  r.move(a, lap.at(650), 5.2);
  r.step(5.2, new Set(['a', 'b']));
  r.move(b, lap.at(650), 6.5);
  r.step(6.5, new Set(['b']));
  r.move(a, lap.at(1000), 6.6);
  r.step(6.6, new Set(['a', 'b']));
  expect(a.impacts).toBeUndefined();
  expect(b.impacts).toBeUndefined();
});

it('uses an open side to pass and slows when both sides are blocked', () => {
  const traffic = [{ lane: 0, gap: 15, speed: 15 }];
  const open = passingLane(0, 0, 35, traffic);
  expect(Math.abs(open.target)).toBeGreaterThan(formulaSpec.width);
  const blocked = passingLane(0, 0, 35, [...traffic, { lane: -3.5, gap: 15, speed: 17 }, { lane: 3.5, gap: 15, speed: 16 }]);
  expect(blocked.limit).toBeLessThan(35);
  expect(blocked.target).toBe(0);
});
