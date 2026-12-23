import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { cabYellow, emptyLoadout, garageSpots, mountStats, paints, takesBadge, type Badge, type Garage } from '../../src/gameplay/garage';
import { modelIds, specs } from '../../src/gameplay/vehicles';
import { Monsters, monsterRules } from '../../src/gameplay/monsters';
import { Car } from '../../src/physics/car';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';
import { readTerrain } from './map-files';

const run = (game: Simulation, seconds: number, keys: Set<string> = new Set(), each?: () => void) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, keys);
    each?.();
  }
};
const trigger = new Set(['Mouse0']);

describe('signs (specs/21-garage.md#signs)', () => {
  it('fit cars, trucks and SUVs with a plain roof, and the delivery box a scooter', () => {
    const fits = (badge: Badge) => modelIds.filter((m) => takesBadge(specs[m], badge));
    expect(fits('taxi')).toEqual(fits('checker'));
    for (const m of ['maluch', 'sedan', 'pickup', 'suv', 'sport'] as const) expect(fits('taxi')).toContain(m);
    for (const m of ['bus', 'tank', 'humvee', 'police', 'formula', 'fireEngine', 'nightcar', 'scooter', 'bmx', 'tractor', 'transporter'] as const) expect(fits('taxi')).not.toContain(m);
    expect(fits('pizza')).toEqual(expect.arrayContaining(['scooter', 'sedan']));
    expect(fits('pizza')).not.toContain('dirtBike');
  });

  it('go on and come off, and a checker cab is yellow till you paint it', () => {
    const { game, e } = setup();
    expect(game.fit(e, { badge: 'taxi' })).toBe(true);
    expect(e.loadout?.badge).toBe('taxi');
    expect(e.paint).toBeUndefined();
    expect(game.fit(e, { badge: 'checker' })).toBe(true);
    expect(e.paint).toBe(cabYellow);
    expect(paints).toContain(cabYellow);
    game.fit(e, { paint: 0x123456 });
    expect(e).toMatchObject({ paint: 0x123456, loadout: { badge: 'checker' } });
    game.fit(e, { badge: null });
    expect(e.loadout).toEqual(emptyLoadout());
    const bike = setup({ model: 'bmx' });
    expect(bike.game.fit(bike.e, { badge: 'pizza' })).toBe(false);
  });
});

describe('garages on the map', () => {
  it('puts a pad on the street in front of every repair shop, tire shop and car dealer', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const shops = world.pois.filter((p) => ['car_repair', 'tyres', 'car'].includes(p.kind));
    const garages = garageSpots(world);
    expect(shops.length).toBeGreaterThan(5);
    expect(garages.length).toBe(shops.length);
    for (const g of garages) {
      expect(world.roadAt(g.x, g.z)).toBeDefined();
      expect(Math.hypot(g.shop.x - g.x, g.shop.z - g.z)).toBeLessThan(100);
    }
  });
});

/** A flat town with a garage pad 20 m north of a parked Maluch, and the player driving it. */
function setup(options: { boxes?: [number, number, number, number, number][]; model?: 'maluch' | 'bmx' } = {}) {
  const model = options.model ?? 'maluch';
  const game = testGame({ boxes: options.boxes }, [{ id: 'car', model, x: 0, z: 0, yaw: 0 }]);
  game.resume();
  const garage: Garage = { name: 'Test Garage', x: 0, z: -20, yaw: 0, sign: { x: 4, z: -20 }, shop: { x: 10, z: -20 } };
  game.garages = [garage];
  let opened = 0;
  game.onGarage = () => opened++;
  Object.assign(game.walker, game.entryPoint('car', -1));
  game.interact();
  const e = game.entry('car')!;
  const car = e.physics as Car;
  return { game, e, car, garage, opened: () => opened };
}

describe('visiting a garage', () => {
  it('opens once when you stop on the pad, and again only after you leave and come back', () => {
    const { game, car, opened } = setup();
    car.place(game.world, 0, -21, 0);
    run(game, 1.3, new Set(['Space']));
    expect(opened()).toBe(1);
    run(game, 3, new Set(['Space']));
    expect(opened()).toBe(1);
    car.place(game.world, 0, -45, 0);
    run(game, 0.2, new Set(['Space']));
    car.place(game.world, 0, -19, 0);
    run(game, 1.3, new Set(['Space']));
    expect(opened()).toBe(2);
  });

  it("doesn't open for a car driving straight over the pad", () => {
    const { game, car, opened } = setup();
    car.place(game.world, 0, -10, 0);
    car.body.wake();
    car.body.velocity = car.body.forward.scale(15);
    run(game, 2, new Set(['KeyW']));
    expect(opened()).toBe(0);
  });

  it('repairs the car, smooths its dents and fills its ammo', () => {
    const { game, e, car } = setup();
    game.fit(e, { weapon: 'guns' });
    e.loadout!.ammo = 3;
    e.condition = 40;
    e.dents.push({ point: [0, 0.5, -1], normal: [0, 0, 1], depth: 0.05 });
    car.place(game.world, 0, -20, 0);
    run(game, 1.3, new Set(['Space']));
    expect(e.condition).toBe(100);
    expect(e.dents).toHaveLength(0);
    expect(e.loadout!.ammo).toBe(mountStats.guns.ammo);
  });

  it("can't mount weapons or armor on a bike", () => {
    const { game, e } = setup({ model: 'bmx' });
    expect(game.fit(e, { weapon: 'guns', armor: true, ram: true })).toBe(false);
    expect(e.loadout?.weapon ?? null).toBeNull();
    expect(game.fit(e, { paint: 0xff0000 })).toBe(true);
    expect(e.paint).toBe(0xff0000);
  });
});

/** Monsters on open ground, with no safe areas and none spawning by themselves. */
function withMonsters(game: Simulation) {
  const monsters = new Monsters(game.world, () => 'open', { seed: 3, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
  game.monsters = monsters;
  return monsters;
}

describe('car weapons', () => {
  it('twin machine guns fire 11 shots a second until the ammo runs out, and drop a zombie ahead', () => {
    const { game, e } = setup();
    const monsters = withMonsters(game);
    game.fit(e, { weapon: 'guns' });
    const [z] = monsters.addGroup('zombie', 0, -30, 1);
    let shots = 0;
    run(game, 1, trigger, () => {
      shots += game.shots.length;
      game.shots.length = 0;
    });
    expect(shots).toBeGreaterThanOrEqual(10);
    expect(shots).toBeLessThanOrEqual(12);
    expect(e.loadout!.ammo).toBe(mountStats.guns.ammo - shots);
    expect(z.state).toBe('defeated');
    e.loadout!.ammo = 5;
    shots = 0;
    run(game, 1, trigger, () => {
      shots += game.shots.length;
      game.shots.length = 0;
    });
    expect(shots).toBe(5);
    expect(e.loadout!.ammo).toBe(0);
  });

  it('turns shots toward a target a little off the heading', () => {
    const { game, e } = setup();
    const monsters = withMonsters(game);
    game.fit(e, { weapon: 'guns' });
    const a = (5 * Math.PI) / 180;
    const [z] = monsters.addGroup('zombie', Math.sin(a) * 30, -Math.cos(a) * 30, 1);
    run(game, 1, trigger);
    expect(z.state).toBe('defeated');
  });

  it('fires rockets at 70 m/s that burst on the first thing they reach, weaker with distance', () => {
    const { game, e } = setup();
    const monsters = withMonsters(game);
    game.fit(e, { weapon: 'rockets' });
    const [center] = monsters.addGroup('brute', 0, -40, 1);
    const [side] = monsters.addGroup('brute', 3, -41, 1);
    const [far] = monsters.addGroup('brute', 12, -40, 1);
    const start = e.physics.body.position;
    game.step(dt, trigger);
    expect(game.rockets).toHaveLength(1);
    run(game, 0.25);
    const r = game.rockets[0];
    expect(Math.hypot(r.position.x - start.x, r.position.z - start.z)).toBeGreaterThan(70 * 0.25 - 2);
    expect(Math.hypot(r.position.x - start.x, r.position.z - start.z)).toBeLessThan(70 * 0.26 + 3);
    run(game, 1);
    expect(game.rockets).toHaveLength(0);
    expect(game.blasts.length).toBeGreaterThan(0);
    const lost = (m: { health: number }) => monsterRules.kinds.brute.health - m.health;
    expect(lost(center)).toBeGreaterThan(60);
    expect(lost(center)).toBeLessThanOrEqual(mountStats.rockets.damage + 1e-6);
    expect(lost(side)).toBeGreaterThan(0);
    expect(lost(side)).toBeLessThan(lost(center));
    expect(lost(far)).toBe(0);
    expect(e.loadout!.ammo).toBe(mountStats.rockets.ammo - 1);
  });
});

describe('ram plate and armor', () => {
  /** Condition lost driving into a wall at 15 m/s. */
  const crash = (fit: { ram?: boolean; armor?: boolean }) => {
    const { game, e, car } = setup({ boxes: [[-10, -32, 10, -30, 4]] });
    game.fit(e, fit);
    car.body.wake();
    car.body.velocity = car.body.forward.scale(15);
    run(game, 2.5);
    return 100 - e.condition;
  };

  it('a ram plate takes three quarters of a front crash, and armor half of any', () => {
    const plain = crash({});
    expect(plain).toBeGreaterThan(10);
    expect(crash({ ram: true }) / plain).toBeCloseTo(0.25, 1);
    expect(crash({ armor: true }) / plain).toBeCloseTo(0.5, 1);
  });

  it('a ram plate doubles the damage of running over a zombie', () => {
    const hitZombie = (ram: boolean) => {
      const { game, e, car } = setup();
      const monsters = withMonsters(game);
      game.fit(e, { ram });
      const [z] = monsters.addGroup('zombie', 0, -15, 1);
      z.health = 10000;
      car.body.wake();
      car.body.velocity = car.body.forward.scale(10);
      run(game, 1.5, new Set(['KeyW']));
      return 10000 - z.health;
    };
    const plain = hitZombie(false);
    expect(plain).toBeGreaterThan(0);
    expect(hitZombie(true) / plain).toBeCloseTo(2, 1);
  });
});
