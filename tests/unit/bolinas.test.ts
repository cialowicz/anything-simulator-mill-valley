import { describe, expect, it } from 'vitest';
import {
  bolinasRules,
  buildBolinasFarm,
  carrySpeedFactor,
  CornMazeTry,
  cornMazeMedal,
  loadCornMazeBest,
  loadPumpkinHaulBest,
  PumpkinHaulTry,
  pumpkinHaulMedal,
  saveCornMazeBest,
  savePumpkinHaulBest,
  tractorSpot,
  vehicleCargoSlots,
} from '../../src/gameplay/bolinas-patch';
import { specs } from '../../src/gameplay/vehicles';
import { engineForStyle, engines } from '../../src/audio/mix';
import { V3 } from '../../src/physics/math';

const flatGround = (x: number, z: number) => ({ y: 59, nx: 0, ny: 1, nz: 0, x, z });

describe('Phase 4 · Bolinas pumpkin patch, farm tractor and corn maze', () => {
  it('places the Bolinas patch and corn maze on open mesa clear of the air base and lagoon', () => {
    const farm = buildBolinasFarm((x, z) => flatGround(x, z).y);
    // Clear of Bolinas Mesa Air Base (-14994, -994) by >1 km.
    expect(Math.hypot(farm.stand.x - -14994, farm.stand.z - -994)).toBeGreaterThan(1000);
    expect(farm.pumpkins.length).toBeGreaterThanOrEqual(36);
    // Varied pumpkin sizes from small to giant prize pumpkins.
    const weights = farm.pumpkins.map((p) => p.weight);
    expect(Math.min(...weights)).toBeLessThan(15);
    expect(Math.max(...weights)).toBeGreaterThan(100);
    // Hay bales and scarecrow present.
    expect(farm.hayBales.length).toBeGreaterThanOrEqual(4);
    expect(farm.scarecrow).toBeDefined();
    // Tractor parks beside the farm stand.
    const spot = tractorSpot(farm);
    expect(spot.id).toBe('tractor');
    expect(spot.model).toBe('tractor');
    expect(Math.hypot(spot.x - farm.stand.x, spot.z - farm.stand.z)).toBeLessThan(20);
  });

  it('defines the farm tractor with slow top speed (~12 m/s), high torque and diesel engine', () => {
    const t = specs.tractor;
    expect(t.kind).toBe('car');
    expect(t.topSpeed).toBeCloseTo(12, 0);
    expect(t.power).toBeGreaterThanOrEqual(160_000);
    expect(t.drive).toBe('all');
    expect(engineForStyle('tractor')).toBe(engines.diesel);
  });

  it('slows walk speed more for heavier pumpkins and lets you pick up, set down and load cargo slots', () => {
    expect(carrySpeedFactor(8)).toBeGreaterThan(0.9);
    expect(carrySpeedFactor(150)).toBeLessThan(0.6);
    expect(carrySpeedFactor(150)).toBeGreaterThan(0.35);

    expect(vehicleCargoSlots('tractor').length).toBe(6);
    expect(vehicleCargoSlots('pickup').length).toBe(3);
    expect(vehicleCargoSlots('spooky').length).toBe(12);
    expect(vehicleCargoSlots('sedan').length).toBe(1);
    expect(vehicleCargoSlots('mountainBike').length).toBe(0);

    const farm = buildBolinasFarm(() => 59);
    const p0 = farm.pumpkins[0];
    expect(farm.pickUp(p0.id)).toBe(true);
    expect(farm.carried?.id).toBe(p0.id);

    // Load into the farm tractor hay-wagon (6 slots).
    expect(farm.loadIntoVehicle('tractor', 'tractor', 1)).toBe(true);
    expect(farm.carried).toBeNull();
    expect(p0.loadedIn).toEqual({ vehicleId: 'tractor', slot: 0 });

    // C-130 requires ramp open (>0.5) to load.
    const p1 = farm.pumpkins[1];
    farm.pickUp(p1.id);
    expect(farm.loadIntoVehicle('spooky-1', 'spooky', 0)).toBe(false);
    expect(farm.loadIntoVehicle('spooky-1', 'spooky', 1)).toBe(true);
    expect(p1.loadedIn).toEqual({ vehicleId: 'spooky-1', slot: 0 });

    // Dropping a pumpkin from the C-130's open ramp releases it into free-fall and smashes on hard impact.
    const dropped = farm.dropFromRamp(
      'spooky-1',
      { x: 0, y: 120, z: 0 },
      { x: 0, y: 0, z: -40 },
      (v: V3) => new V3(v.x, v.y + 120, v.z),
    );
    expect(dropped?.id).toBe(p1.id);
    expect(p1.loadedIn).toBeNull();
    // Simulate falling to ground at y = 59.
    for (let i = 0; i < 60; i++) farm.stepPumpkins(0.1, () => 59);
    expect(p1.smashed).toBe(true);
  });

  it('smashes pumpkins on hits/blasts and scores the timed pumpkin haul by weight', () => {
    const farm = buildBolinasFarm(() => 59);
    const p = farm.pumpkins[2];
    expect(farm.smash(p.id)).toBe(true);
    expect(p.smashed).toBe(true);
    expect(farm.pickUp(p.id)).toBe(false);

    const haul = new PumpkinHaulTry(farm);
    // Bring a giant pumpkin to the farm stand scale.
    const giant = farm.pumpkins.find((x) => !x.smashed && x.weight > 100)!;
    giant.x = farm.stand.x + 1;
    giant.z = farm.stand.z + 1;
    haul.step(0.5, farm);
    expect(haul.weight).toBeCloseTo(giant.weight, 1);
    expect(haul.count).toBe(1);

    expect(pumpkinHaulMedal(50)).toBeNull();
    expect(pumpkinHaulMedal(130)).toBe('Bronze');
    expect(pumpkinHaulMedal(270)).toBe('Silver');
    expect(pumpkinHaulMedal(460)).toBe('Gold');

    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    savePumpkinHaulBest(store, 310);
    expect(loadPumpkinHaulBest(store)).toBe(310);
  });

  it('builds a solvable solid-walled corn maze and enforces on-foot timed runs to center and back', () => {
    const farm = buildBolinasFarm(() => 59);
    const maze = farm.maze;
    expect(maze.walls.length).toBeGreaterThan(20);
    expect(maze.wallHeight).toBeCloseTo(2.8, 1);

    // Every wall blocks solid contact below wallHeight and clears above it.
    const w = maze.walls[0];
    const mx = (w.x1 + w.x2) / 2;
    const mz = (w.z1 + w.z2) / 2;
    expect(maze.solidContact(mx, mz, 0.35, 59, 60.8, () => 59)).not.toBeNull();
    expect(maze.solidContact(mx, mz, 0.35, 62.5, 64.2, () => 59)).toBeNull();

    // Solvable path exists from entrance cell to center cell via BFS.
    expect(maze.solvable()).toBe(true);

    // Timed run reaches center then exits to win a medal.
    const run = new CornMazeTry(maze);
    run.step(10, { x: maze.center.x, y: 59, z: maze.center.z, onFoot: true, flying: false, groundY: 59 });
    expect(run.reachedCenter).toBe(true);
    expect(run.done).toBe(false);
    run.step(20, { x: maze.entrance.x + 2, y: 59, z: maze.entrance.z, onFoot: true, flying: false, groundY: 59 });
    expect(run.done).toBe(true);
    expect(run.disqualified).toBe(false);
    expect(cornMazeMedal(run.time)).toBe('Gold');

    // Mounting a vehicle or flying/jumping over stalks disqualifies.
    const dqVehicle = new CornMazeTry(maze);
    dqVehicle.step(2, { x: maze.center.x, y: 59, z: maze.center.z, onFoot: false, flying: false, groundY: 59 });
    expect(dqVehicle.disqualified).toBe(true);

    const dqJump = new CornMazeTry(maze);
    dqJump.step(2, { x: maze.center.x, y: 62.2, z: maze.center.z, onFoot: true, flying: false, groundY: 59 });
    expect(dqJump.disqualified).toBe(true);

    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    saveCornMazeBest(store, 38.4);
    expect(loadCornMazeBest(store)).toBeCloseTo(38.4, 1);
    expect(bolinasRules.maze.wallHeight).toBe(2.8);
  });
});
