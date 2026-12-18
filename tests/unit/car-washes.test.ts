import { describe, expect, it } from 'vitest';
import { onWashPad, washStage, washable } from '../../src/gameplay/car-wash';
import { carWashes, washPoint } from '../../src/world/wash-sites';
import { shattered } from '../../src/gameplay/damage';
import { carModel } from '../../src/world/models/vehicles';
import { specs } from '../../src/gameplay/vehicles';
import { dt, testGame } from './helpers';

const site = { name: 'Test wash', x: 0, z: -10, yaw: 0 };
function setup() {
  const game = testGame({}, [
    { id: 'car', model: 'sedan', x: 0, z: 20, yaw: 0 },
    { id: 'other', model: 'pickup', x: 25, z: 0, yaw: 0 },
  ]);
  game.wash.sites = [site];
  game.resume();
  game.enterVehicle('car');
  const car = game.car!;
  car.place(game.world, 0, 0, 0);
  const e = game.current!;
  const tick = (frames: number, keys: string[] = []) => {
    const set = new Set(keys);
    for (let i = 0; i < frames; i++) game.step(dt, set);
  };
  return { game, car, e, tick, wash: game.wash };
}

describe('car washes', () => {
  it('accepts road cars facing the arrows across the whole belt up to the first brushes', () => {
    for (const spec of [specs.pickup, specs.minivan, specs.suv, specs.police, specs.nightcar]) expect(washable(spec)).toBe(true);
    for (const spec of [specs.bus, specs.tank, specs.bmx, specs.plane, specs.formula]) expect(washable(spec)).toBe(false);
    for (const s of carWashes) {
      expect(onWashPad(s, washPoint(s, -12, 1), s.yaw + Math.PI / 6)).toBe(true);
      for (const along of [-10, -9.5, -7.99, -5, -1.85]) {
        for (const right of [-1.5, 0, 1.5]) expect(onWashPad(s, washPoint(s, along, right), s.yaw)).toBe(true);
      }
      expect(onWashPad(s, washPoint(s, -12.01), s.yaw)).toBe(false);
      expect(onWashPad(s, washPoint(s, -5, 1.51), s.yaw)).toBe(false);
      expect(onWashPad(s, washPoint(s, -1.84), s.yaw)).toBe(false);
      expect(onWashPad(s, washPoint(s, -10), s.yaw + Math.PI)).toBe(false);
    }
  });
  it('pulls forward from an off-center stop near the brushes and repairs at the exit', () => {
    const { game, car, tick, e, wash } = setup();
    game.damageVehicle(e, 50);
    const p = washPoint(site, -2, -1.4);
    car.place(game.world, p.x, p.z, site.yaw);
    tick(60);
    expect(wash.ride?.start.along).toBeCloseTo(-2);
    tick(1);
    expect(car.body.position.z).toBeLessThan(p.z);
    tick(119);
    expect(car.body.position.x).toBeCloseTo(0);
    expect(car.body.position.z).toBeGreaterThan(site.z);
    tick(120);
    expect(car.body.position.z).toBeCloseTo(site.z);
    tick(239);
    expect(e.condition).toBe(50);
    tick(1);
    expect(car.body.position.z).toBeCloseTo(site.z - 10);
    expect(e.condition).toBe(100);
  });
  it('needs one continuous second at rest and ignores a pass at speed', () => {
    const { tick, wash, car, game } = setup();
    tick(59);
    expect(wash.ride).toBeNull();
    car.body.wake();
    car.body.velocity = car.body.forward.scale(6);
    tick(12);
    car.place(game.world, 0, 0, 0);
    tick(59);
    expect(wash.ride).toBeNull();
    tick(1);
    expect(wash.ride?.elapsed).toBe(0);
  });
  it('rolls through four stages and only repairs at the exit, without a reload', () => {
    const { game, car, tick, e, wash } = setup();
    game.damageVehicle(e, 75);
    game.fit(e, { weapon: 'rockets', armor: true, paint: 0xbb2266, tires: 'chains' });
    e.loadout!.ammo = 3;
    e.dents.push({ point: [0, 1, -0.7], normal: [0, 0, 1], depth: 0.15 });
    const model = carModel(specs.sedan);
    const broken = () => e.dents.flatMap(d => shattered(model.panes!, model.body.positions, d, new Set()));
    expect(broken().length).toBeGreaterThan(0);
    expect([0, 2, 5, 7].map(washStage)).toEqual(['foam', 'brushes', 'rinse', 'dry']);
    tick(60);
    const spin = car.wheels[0].spin;
    tick(240, ['KeyW', 'KeyA', 'Space']);
    expect(car.body.position.z).toBeCloseTo(-10);
    expect(car.body.position.x).toBeCloseTo(0);
    expect(car.wheels[0].spin).not.toBe(spin);
    tick(239);
    expect(e.condition).toBe(25);
    expect(e.dents.length).toBeGreaterThan(0);
    tick(1);
    expect(wash.ride).toBeNull();
    expect(e.condition).toBe(100);
    expect(car.power).toBe(1);
    expect(e.dents).toHaveLength(0);
    expect(broken()).toHaveLength(0);
    expect(e.loadout).toMatchObject({ ammo: 3, weapon: 'rockets', armor: true });
    expect(e.paint).toBe(0xbb2266);
    expect(car.tires).toBe('chains');
    expect(car.body.position.z).toBeCloseTo(-20);
    expect(car.speed).toBeCloseTo(0);
    tick(90, ['KeyW']);
    expect(car.speed).toBeGreaterThan(1);
    expect(wash.ride).toBeNull();
    car.place(game.world, 0, 0, 0);
    tick(60);
    expect(wash.ride).toBeTruthy();
  });
  it('waits for a clear exit and freezes during an obstruction', () => {
    const { game, tick, wash, car } = setup();
    const other = game.entry('other')!.physics;
    other.place(game.world, 0, -21, 0);
    tick(90);
    expect(wash.ride).toBeNull();
    other.place(game.world, 25, 0, 0);
    tick(120);
    expect(wash.ride?.elapsed).toBeCloseTo(1);
    other.place(game.world, 0, -20, 0);
    const z = car.body.position.z;
    tick(60);
    expect(wash.ride?.elapsed).toBeCloseTo(1);
    expect(car.body.position.z).toBeCloseTo(z);
    other.place(game.world, 25, 0, 0);
    tick(60);
    expect(wash.ride?.elapsed).toBeCloseTo(2);
  });
  it('stops for a pedestrian and resumes a pristine car without adding equipment', () => {
    const { game, e, tick, wash } = setup();
    tick(120);
    game.others = { obstacles: () => [], onFoot: () => [{ x: 0, y: 0, z: -13 }] };
    tick(60);
    expect(wash.ride?.blocked).toBe(true);
    expect(wash.ride?.elapsed).toBeCloseTo(1);
    game.others = undefined;
    tick(420);
    expect(wash.completed).toBe(1);
    expect(e.condition).toBe(100);
    expect(e.loadout).toBeUndefined();
  });
  it.each(['exit', 'reset', 'move', 'wreck'])('cancels on %s and never awards a late repair', action => {
    const { game, e, tick, wash, car } = setup();
    game.damageVehicle(e, 50);
    tick(180);
    expect(wash.ride).toBeTruthy();
    if (action === 'exit') game.interact(true);
    if (action === 'reset') game.reset();
    if (action === 'move') car.place(game.world, 15, 15, 0);
    if (action === 'wreck') game.damageVehicle(e, 100);
    tick(1);
    expect(wash.ride).toBeNull();
    if (action === 'reset') expect(car.body.position.z).toBeCloseTo(20);
    else expect(e.condition).toBeLessThan(100);
  });
});
