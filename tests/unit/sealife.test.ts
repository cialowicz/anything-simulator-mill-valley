import { describe, expect, it } from 'vitest';
import { SeaLife, reefSpots, wreckSpot } from '../../src/gameplay/sealife';
import { flatWorld } from '../../src/physics/world';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

/** Land west of x = 0, a 1 m shelf to x = 40, then 10 m deep water. */
const height = (x: number) => (x < 0 ? 2 : x < 40 ? -1 : -10);
const depthAt = (x: number, z: number) => -height(x) + 0 * z;

function sea(seed = 3) {
  const game = testGame({ height: (x) => height(x), waterLevel: 0 }, []);
  game.resume();
  Object.assign(game.walker, { x: 80, z: 0, y: -1.25 });
  const life = new SeaLife(game.world, depthAt, { seed });
  game.sealife = life;
  life.spawnAll(game.active);
  return { game, life };
}
const run = (game: Simulation, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, new Set());
    each?.();
  }
};

describe('sea life', () => {
  it('spawns schools, sharks, rays, seals and crabs only in water at least 2 m deep, and keeps them there', () => {
    const { game, life } = sea();
    const kinds = new Set(life.creatures.map((c) => c.kind));
    for (const k of ['fish', 'shark', 'ray', 'seal', 'crab']) expect(kinds).toContain(k);
    for (const school of life.schools) {
      expect(school.members.length).toBeGreaterThanOrEqual(10);
      expect(school.members.length).toBeLessThanOrEqual(20);
    }
    const check = () => {
      for (const c of life.creatures) {
        expect(depthAt(c.x, c.z)).toBeGreaterThanOrEqual(2);
        expect(c.y).toBeLessThanOrEqual(0.05);
        expect(c.y).toBeGreaterThanOrEqual(height(c.x) - 0.05);
      }
    };
    check();
    run(game, 30, check);
  });

  it('scatters fish from a diver within 4 m', () => {
    const { game, life } = sea();
    const school = life.schools[0];
    const fish = school.members[0];
    Object.assign(game.walker, { x: fish.x, z: fish.z + 2, y: fish.y - 1 });
    const before = Math.hypot(fish.x - game.walker.x, fish.z - game.walker.z);
    run(game, 1);
    expect(Math.hypot(fish.x - game.walker.x, fish.z - game.walker.z)).toBeGreaterThan(before + 1.5);
  });

  it('brings seals up for air now and then', () => {
    const { game, life } = sea();
    const seal = life.creatures.find((c) => c.kind === 'seal')!;
    let surfaced = false;
    run(game, 40, () => (surfaced ||= seal.y > -0.6));
    expect(surfaced).toBe(true);
  });
});

describe('the bay floor', () => {
  const world = flatWorld({ height: (x) => height(x), waterLevel: 0 });
  const terrain = { minX: -100, minZ: -200, maxX: 400, maxZ: 200 };

  it('places reefs and kelp on floor at least 3 m deep, the same each time', () => {
    const a = reefSpots(world, terrain, 7),
      b = reefSpots(world, terrain, 7);
    expect(a.length).toBeGreaterThan(10);
    expect(a).toEqual(b);
    expect(new Set(a.map((s) => s.kind))).toEqual(new Set(['reef', 'kelp']));
    for (const s of a) expect(depthAt(s.x, s.z)).toBeGreaterThanOrEqual(3);
  });

  it('sinks the sailboat in the deepest water', () => {
    const w = wreckSpot(world, terrain);
    expect(depthAt(w.x, w.z)).toBeGreaterThanOrEqual(9.9);
  });
});
