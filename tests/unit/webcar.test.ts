// Webshot's car (specs/37-superheroes.md#the-webcar): F calls it, it seats him alone in
// the middle, and it's open, so he's drawn driving it.
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { capeRules } from '../../src/gameplay/cape';
import { toughnessOf } from '../../src/gameplay/explosions';
import { heroCars } from '../../src/gameplay/heroes';
import { postureOf, ridesInView, specs } from '../../src/gameplay/vehicles';
import { seatPoints } from '../../src/gameplay/seats';
import { carModel } from '../../src/world/models';
import { buildEdge, Kind } from '../../src/world/map';
import { dt, testGame } from './helpers';

/** Webshot on a flat street running north, at the origin facing north. */
function town(options: Parameters<typeof testGame>[0] = {}) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [{ id: 'maluch', model: 'maluch', x: 60, z: 60, yaw: 0 }]);
  game.resume();
  game.npcs = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'webshot';
  return game;
}

describe('calling the Webcar', () => {
  it('comes when Webshot calls, beside him, facing his way, and comes again after he walks away', () => {
    const game = town();
    expect(game.callCar()).toBe(true);
    const car = game.entry('webcar')!;
    expect(car.model).toBe('webcar');
    const at = car.physics.body.position;
    // To his right (east, facing north), facing his way.
    expect(at.x).toBeCloseTo(capeRules.nightcar.aside, 0);
    expect(Math.abs(at.z)).toBeLessThan(1.5);
    expect(Math.abs(Math.sin(car.physics.body.yaw))).toBeLessThan(0.05);
    expect(car.loadout?.weapon ?? 'none').toBe('none');
    for (let t = 0; t < 0.5; t += dt) game.step(dt, new Set());
    Object.assign(game.walker, { x: -40, z: -60 });
    expect(game.callCar()).toBe(true);
    const back = game.entry('webcar')!.physics.body.position;
    expect(Math.hypot(back.x - -40, back.z - -60)).toBeLessThan(8);
  });

  it('pulls up a little farther out when the spot beside him is taken, its door still in reach', () => {
    // Posts 2.5 m either side of him: no room 3.5 m out, room farther.
    const game = town({ boxes: [[2.4, -0.2, 2.6, 0.2, 2], [-2.6, -0.2, -2.4, 0.2, 2]] });
    expect(game.callCar()).toBe(true);
    const at = game.entry('webcar')!.physics.body.position;
    expect(at.x).toBeGreaterThan(capeRules.nightcar.aside + 0.5);
    for (let t = 0; t < 0.5; t += dt) game.step(dt, new Set());
    expect(game.nearby()).toBe('webcar');
  });

  it("is Webshot's alone: Brooding Benevolent Billionaire gets the Nightcar, and other heroes get nothing", () => {
    expect(heroCars).toEqual({ webshot: 'webcar', billionaire: 'nightcar' });
    const billionaire = town();
    billionaire.hero = 'billionaire';
    expect(billionaire.callCar()).toBe(true);
    expect(billionaire.entry('nightcar')).toBeDefined();
    expect(billionaire.entry('webcar')).toBeUndefined();
    const iron = town();
    iron.hero = 'steelsuit';
    expect(iron.callCar()).toBe(false);
    expect(iron.entry('webcar')).toBeUndefined();
    expect(iron.entry('nightcar')).toBeUndefined();
  });
});

describe('the Webcar', () => {
  const spec = specs.webcar;

  it('is quick, all-wheel drive, unarmed, and seats one in the middle', () => {
    expect(spec.kind).toBe('car');
    if (spec.kind !== 'car') return;
    expect(spec.name).toBe('Webcar');
    expect(spec.seats).toBe(1);
    expect(spec.drive).toBe('all');
    expect(spec.power).toBe(260_000);
    expect(spec.topSpeed).toBe(60);
    expect(spec.cornering).toBeCloseTo(1.05, 5);
    expect(spec.open).toBe(true);
    expect(spec.eye[0]).toBe(0);
    expect(seatPoints(spec)).toEqual([spec.eye]);
    expect(toughnessOf.webcar).toBe(160);
  });

  it('is open, so its driver is drawn, seated like a helmsman', () => {
    expect(ridesInView(spec)).toBe(true);
    expect(postureOf('webcar')).toBe('cruiser');
    // Closed cars hide their driver; bikes and boats show theirs; airplanes don't.
    expect(ridesInView(specs.nightcar)).toBe(false);
    expect(ridesInView(specs.sedan)).toBe(false);
    expect(ridesInView(specs.bmx)).toBe(true);
    expect(ridesInView(specs.runabout)).toBe(true);
    expect(ridesInView(specs.plane)).toBe(false);
  });

  it('has its seat in the middle of the cockpit, under the eye, low enough to show him from the chest up', () => {
    if (spec.kind !== 'car') return;
    const model = carModel(spec);
    const seat = model.seat!;
    expect(seat).toBeDefined();
    expect(seat[0]).toBe(0);
    expect(Math.abs(seat[2] - spec.eye[2])).toBeLessThan(0.15);
    expect(spec.eye[1] - seat[1]).toBeGreaterThan(0.5);
    expect(spec.eye[1] - seat[1]).toBeLessThan(0.85);
    // The cockpit's sides come up past the seat, but stop well below his eyes.
    const { max } = model.body.bounds();
    expect(seat[1]).toBeGreaterThan(spec.clearance + 0.3);
    expect(spec.eye[1]).toBeLessThan(max[1]);
  });

  it('wears the toy colors: red body, blue trim, white eyes and a black spider', () => {
    if (spec.kind !== 'car') return;
    const model = carModel(spec);
    const colors = new Set<number>();
    const c = model.body.colors;
    for (let i = 0; i < c.length; i += 4) colors.add((c[i] << 16) | (c[i + 1] << 8) | c[i + 2]);
    const near = (target: number) =>
      [...colors].some((k) => Math.max(...[16, 8, 0].map((s) => Math.abs(((k >> s) & 255) - ((target >> s) & 255)))) < 40);
    expect(near(spec.paint)).toBe(true);
    expect(near(0x2c5fd6)).toBe(true);
    expect(near(0x15161a)).toBe(true);
    // The mask eyes are its headlights.
    const lamps = new Set<number>();
    const l = model.lamps!.colors;
    for (let i = 0; i < l.length; i += 4) lamps.add((l[i] << 16) | (l[i + 1] << 8) | l[i + 2]);
    expect([...lamps].some((k) => k === 0xf6f6f2)).toBe(true);
  });
});
