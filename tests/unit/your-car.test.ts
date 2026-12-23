import { formulaSpec } from '../../src/gameplay/formula';
import { describe, expect, it } from 'vitest';
import type { ParkingSpot } from '../../src/gameplay/fleet';
import { mountStats, type Garage } from '../../src/gameplay/garage';
import type { Npcs, Simulation } from '../../src/gameplay/simulation';
import { carChoices, carSections, homeRules, loadCar, saveCar, sanitizeCar } from '../../src/gameplay/your-car';
import { hold, testGame } from './helpers';

/** Stands the player at (x, z), looking along (dx, dz). */
function stand(game: Simulation, x: number, z: number, dx: number, dz: number) {
  const y = game.world.ground(x, z, 1e4).y;
  Object.assign(game.walker, { x, y, z });
  const n = Math.hypot(dx, dz);
  game.eye = { x, y: y + 1.6, z, dx: dx / n, dz: dz / n };
}

const wait = (game: Simulation, seconds = homeRules.interval * 2.5) => hold(game, [], seconds);
const at = (game: Simulation, id: string) => game.entry(id)!.physics.body.position;
const distance = (game: Simulation, id: string, x: number, z: number) => Math.hypot(at(game, id).x - x, at(game, id).z - z);

const pair: ParkingSpot[] = [
  { id: 'a', model: 'compact', x: 0, z: 0, yaw: 0 },
  { id: 'b', model: 'sedan', x: 0, z: 60, yaw: 0 },
];

describe('vehicles go home', () => {
  it('sends a left car home once it and its spot are out of sight, repaired with its fittings', () => {
    const game = testGame({}, pair);
    game.resume();
    const e = game.entry('a')!;
    game.fit(e, { weapon: 'guns', ram: true, paint: 0xff0000 });
    e.loadout!.ammo = 10;
    e.condition = 40;
    e.dents.push({ point: [0, 0.5, -1], normal: [0, 0, 1], depth: 0.1 });
    e.physics.place(game.world, -500, 0, 1);
    // Close by and looking at it: it stays.
    stand(game, -450, 0, -1, 0);
    wait(game);
    expect(distance(game, 'a', -500, 0)).toBeLessThan(1);
    // 300 m off and looking at it: still seen.
    stand(game, -200, 0, -1, 0);
    wait(game);
    expect(distance(game, 'a', -500, 0)).toBeLessThan(1);
    // Turned around, the car is behind you but its home is in view: it waits.
    stand(game, -200, 0, 1, 0);
    wait(game);
    expect(distance(game, 'a', -500, 0)).toBeLessThan(1);
    // Looking north, neither is in view: it goes home.
    stand(game, -200, 0, 0, -1);
    wait(game);
    expect(distance(game, 'a', 0, 0)).toBeLessThan(0.5);
    expect(e.condition).toBe(100);
    expect(e.dents.length).toBe(0);
    expect(e.paint).toBe(0xff0000);
    expect(e.loadout).toMatchObject({ weapon: 'guns', ram: true, ammo: mountStats.guns.ammo });
    expect(e.physics.body.velocity.length()).toBeLessThan(0.5);
  });

  it('keeps a car you can see within 150 m, even behind you', () => {
    const game = testGame({}, pair);
    game.resume();
    game.entry('a')!.physics.place(game.world, -300, 0, 0);
    stand(game, -300 + homeRules.near - 10, 0, 1, 0);
    wait(game);
    expect(distance(game, 'a', -300, 0)).toBeLessThan(1);
  });

  it('keeps a car beside you even when the camera is still somewhere else', () => {
    const game = testGame({}, pair);
    game.resume();
    game.entry('a')!.physics.place(game.world, -300, 0, 0);
    // You've just arrived beside it; the camera hasn't caught up yet.
    Object.assign(game.walker, { x: -295, z: 5 });
    game.eye = { x: 5000, y: 2, z: 5000, dx: 1, dz: 0 };
    wait(game);
    expect(distance(game, 'a', -300, 0)).toBeLessThan(1);
  });

  it('counts a hill between you and the car as out of sight', () => {
    const ridge = (x: number) => (Math.abs(x + 100) < 20 ? 30 : 0);
    const spots: ParkingSpot[] = [{ id: 'car', model: 'compact', x: 300, z: 0, yaw: 0 }];
    for (const [height, home] of [
      [() => 0, false],
      [ridge, true],
    ] as const) {
      const game = testGame({ height }, spots);
      game.resume();
      game.entry('car')!.physics.place(game.world, -300, 0, 0);
      // Facing the car 350 m away, with the home spot 250 m behind.
      stand(game, 50, 0, -1, 0);
      wait(game);
      expect(distance(game, 'car', 300, 0) < 1).toBe(home);
    }
  });

  it('parks beside its spot when another car is on it', () => {
    // A pickup on a job (so it stays put) sits on this car's spot.
    const game = testGame({}, [pair[0], { id: 'pickup', model: 'pickup', x: 0, z: 60, yaw: 0 }]);
    game.resume();
    game.entry('pickup')!.mission = true;
    game.entry('pickup')!.physics.place(game.world, 0, 0, 0);
    game.entry('a')!.physics.place(game.world, -500, 0, 0);
    stand(game, 0, 600, 0, 1);
    wait(game);
    const d = distance(game, 'a', 0, 0);
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThanOrEqual(16.5);
    // Once the job ends, the pickup goes home and the car moves onto its own spot.
    game.entry('pickup')!.mission = false;
    wait(game);
    expect(distance(game, 'pickup', 0, 60)).toBeLessThan(0.5);
    expect(distance(game, 'a', 0, 0)).toBeLessThan(0.5);
  });

  // The old pickup race kept its truck out wherever a run was left off, for good.
  it('leaves the car you are in, but sends the pickup home like any other', () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint('compact', 1));
    game.interact();
    expect(game.mode).toBe('compact');
    game.entry('compact')!.physics.place(game.world, -800, -800, 0);
    game.entry('pickup')!.physics.place(game.world, -900, 900, 0);
    game.eye = { x: 2000, y: 2, z: 2000, dx: 1, dz: 0 };
    wait(game);
    expect(distance(game, 'compact', -800, -800)).toBeLessThan(2);
    expect(distance(game, 'pickup', 0, -40)).toBeLessThan(0.5);
  });

  it('returns a car taken from traffic to traffic once it is out of sight', () => {
    const game = testGame({}, pair);
    const npcs: Npcs = {
      step() {},
      obstacles: () => [],
      carAt: () => ({ id: 7, name: 'Sam', distance: 1 }),
      takeCar: () => ({ style: 'sedan', paint: 0x2266aa, x: 0, z: -30, yaw: 0, speed: 0 }),
    };
    game.npcs = npcs;
    game.resume();
    stand(game, 1, -30, 0, -1);
    game.interact();
    const taken = game.mode;
    expect(taken.startsWith('taken-')).toBe(true);
    game.interact();
    expect(game.mode).toBe('foot');
    stand(game, 0, -300, 0, 1);
    wait(game);
    expect(game.entry(taken)).toBeDefined();
    stand(game, 0, -300, 0, -1);
    game.npcs = undefined;
    wait(game);
    expect(game.entry(taken)).toBeUndefined();
  });
});

describe('your car', () => {
  const garage: Garage = { name: 'Test Garage', x: 300, z: -20, yaw: 0, sign: { x: 304, z: -20 }, shop: { x: 310, z: -20 } };

  it('makes a fleet car yours at a garage, and the town gets a fresh one later', () => {
    const game = testGame();
    game.resume();
    expect(game.layout.yours).toBe('maluch');
    const start = { ...game.entry('maluch')!.spot };
    Object.assign(game.walker, game.entryPoint('sport', 1));
    game.interact();
    const sport = game.current!;
    game.fit(sport, { paint: 0x123456, armor: true });
    sport.physics.place(game.world, garage.x, garage.z, 0);
    const choice = game.makeMine();
    expect(choice).toEqual({ model: 'sport', paint: 0x123456, loadout: { weapon: null, ram: false, armor: true } });
    // You're still driving it, and it is now your car, at home downtown.
    expect(game.mode).toBe('maluch');
    expect(game.current).toBe(sport);
    expect(game.entry('maluch')!.model).toBe('sport');
    expect(game.entry('maluch')!.spot).toMatchObject({ x: start.x, z: start.z });
    expect(game.vehicles.filter((v) => v.model === 'maluch').length).toBe(0);
    // The town's own sports car isn't back while its spot is in view...
    expect(game.entry('sport')).toBeUndefined();
    game.eye = { x: 150, y: 1.6, z: 200, dx: 0, dz: -1 };
    wait(game);
    expect(game.entry('sport')).toBeUndefined();
    // ...and returns, stock, once it isn't.
    game.eye = { x: 150, y: 1.6, z: 600, dx: 0, dz: 1 };
    wait(game);
    const fresh = game.entry('sport')!;
    expect(fresh).toBeDefined();
    expect(fresh.paint).toBeUndefined();
    expect(fresh.loadout?.armor ?? false).toBe(false);
    expect(Math.hypot(fresh.physics.body.position.x - 150, fresh.physics.body.position.z - 120)).toBeLessThan(0.5);
    // Asking again in your own car changes nothing.
    expect(game.makeMine()).toBeNull();
  });

  it('makes a car taken from traffic yours', () => {
    const game = testGame();
    game.drivingModel = 'unassisted';
    game.npcs = {
      step() {},
      obstacles: () => [],
      carAt: () => ({ id: 3, name: 'Lee', distance: 1 }),
      takeCar: () => ({ style: 'wagon', paint: 0x884422, x: 0, z: -30, yaw: 0, speed: 0 }),
    };
    game.resume();
    stand(game, 1, -30, 0, -1);
    game.interact();
    const taken = game.mode;
    expect(game.car!.wheels.every(w => w.physical)).toBe(true);
    expect(Object.values(game.car!.aids)).toEqual(Array(5).fill(false));
    expect(game.makeMine()).toEqual({ model: 'wagon', paint: 0x884422, loadout: { weapon: null, ram: false, armor: false } });
    expect(game.entry(taken)).toBeUndefined();
    expect(game.mode).toBe('maluch');
    expect(game.current!.taken).toBe(false);
  });

  it('restores the Formula 88 as a drivable personal car without a race', () => {
    const choice = loadCar({ getItem: () => JSON.stringify({ model: 'formula' }) });
    expect(choice).toEqual({ model: 'formula' });
    const game = testGame();
    game.resume();
    expect(game.chooseCar(choice!)).toBe(true);
    expect(game.enterVehicle(game.layout.yours)).toBe(true);
    expect(game.car?.spec).toBe(formulaSpec);
    expect(game.yourCar()?.model).toBe('formula');
    hold(game, ['KeyW'], 1);
    expect(game.car!.speed).toBeGreaterThan(3);
  });

  it('lets the player board the personal 18-wheeler with its trailer attached', () => {
    const game = testGame();
    game.resume();
    expect(game.chooseCar({ model: 'transporter' })).toBe(true);
    Object.assign(game.walker, game.entryPoint(game.layout.yours, -1));
    game.interact();
    expect(game.car?.trailer).toBeTruthy();
    expect(game.yourCar()?.model).toBe('transporter');
  });

  it('swaps in a stock car from the list, but not while you drive yours', () => {
    const game = testGame();
    game.resume();
    const spot = game.entry('maluch')!.spot;
    expect(game.chooseCar({ model: 'dirtBike' })).toBe(true);
    const mine = game.entry('maluch')!;
    expect(mine.model).toBe('dirtBike');
    expect(mine.paint).toBeUndefined();
    expect(Math.hypot(mine.physics.body.position.x - spot.x, mine.physics.body.position.z - spot.z)).toBeLessThan(16.5);
    Object.assign(game.walker, game.entryPoint('maluch', 1));
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.chooseCar({ model: 'suv' })).toBe(false);
    expect(game.entry('maluch')!.model).toBe('dirtBike');
  });

  it('remembers your car, and falls back to the Maluch on bad data', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadCar(storage)).toBeNull();
    saveCar(storage, { model: 'suv', paint: 0xabcdef, loadout: { weapon: 'rockets', ram: true, armor: false } });
    expect(loadCar(storage)).toEqual({ model: 'suv', paint: 0xabcdef, loadout: { weapon: 'rockets', ram: true, armor: false } });
    for (const bad of ['{', '{"model":"jet"}', '{"model":"nope"}', 'null'])
      expect(sanitizeCar((() => { try { return JSON.parse(bad); } catch { return bad; } })())).toBeNull();
    // Bikes can't carry fittings; odd paint is dropped.
    expect(sanitizeCar({ model: 'bmx', paint: -4, loadout: { weapon: 'guns', ram: true, armor: true } })).toEqual({ model: 'bmx' });
    // A loaded car arrives with full ammo.
    const game = testGame();
    game.chooseCar(loadCar(storage)!);
    expect(game.entry('maluch')!.loadout).toEqual({ weapon: 'rockets', ram: true, armor: false, ammo: mountStats.rockets.ammo });
    expect(game.yourCar()).toEqual({ model: 'suv', paint: 0xabcdef, loadout: { weapon: 'rockets', ram: true, armor: false } });
  });

  it('lists every car and bike, but no aircraft', () => {
    const ids = carChoices().map((c) => c.model);
    expect(ids).toContain('maluch');
    expect(ids).toContain('cruiser');
    expect(ids).not.toContain('plane');
    expect(ids).not.toContain('jet');
    expect(new Set(carChoices().map((c) => c.name)).size).toBe(ids.length);
  });

  it('groups the list into sections, every car and bike in exactly one', () => {
    expect(carSections().map((s) => [s.label, s.cars.map((c) => c.model)])).toEqual([
      ['Everyday', ['maluch', 'compact', 'coupe', 'hatchback', 'minivan', 'sedan', 'wagon', 'suv']],
      ['Performance', ['sport', 'rs6', 'grpb', 'wrc', 'formula']],
      ['Off Road and Trail', ['pickup', 'offroad', 'rstron']],
      ['Two Wheels', ['bmx', 'roadBike', 'mountainBike', 'scooter', 'dirtBike', 'cruiser', 'sportBike']],
      ['Specialty', ['police', 'snowmobile', 'plow', 'tractor', 'bus', 'schoolBus', 'fireEngine', 'wildland', 'transporter']],
      ['Military', ['humvee', 'tank']],
      ['Superhero', ['webcar', 'nightcar']],
    ]);
    const grouped = carSections().flatMap((s) => s.cars.map((c) => c.model));
    expect([...grouped].sort()).toEqual(carChoices().map((c) => c.model).sort());
    expect(carSections()[0].cars[0]).toEqual({ model: 'maluch', name: 'Maluch 126p' });
  });
});

it('remembers a job’s sign, on a car or a scooter, and drops one that doesn’t fit', () => {
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 0, z: 0, yaw: 0 }]);
  game.resume();
  expect(game.chooseCar({ model: 'sedan', badge: 'taxi' })).toBe(true);
  expect(game.entry('maluch')!.loadout?.badge).toBe('taxi');
  expect(sanitizeCar(JSON.parse(JSON.stringify(game.yourCar())))).toMatchObject({ model: 'sedan', badge: 'taxi' });
  expect(game.chooseCar({ model: 'scooter', badge: 'pizza' })).toBe(true);
  expect(sanitizeCar(JSON.parse(JSON.stringify(game.yourCar())))).toEqual({ model: 'scooter', badge: 'pizza' });
  expect(sanitizeCar({ model: 'scooter', badge: 'taxi' })).toEqual({ model: 'scooter' });
  expect(sanitizeCar({ model: 'bus', badge: 'checker' })).toEqual({ model: 'bus' });
  expect(sanitizeCar({ model: 'sedan', badge: 'gold' })).toEqual({ model: 'sedan' });
});
