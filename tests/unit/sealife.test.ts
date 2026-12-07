import { describe, expect, it } from 'vitest';
import { SeaLife, reefSpots, seaRules, wreckSpot, type Creature } from '../../src/gameplay/sealife';
import { V3 } from '../../src/physics/math';
import { kelpTallest } from '../../src/world/models/props';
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

  it('keeps everything under the ice when the bay freezes, not on it', () => {
    // As the map's ground: anything that reaches the ice's top 10 cm over the water stands on it.
    const game = testGame({ height: (x) => height(x), waterLevel: 0 }, []);
    game.resume();
    Object.assign(game.walker, { x: 80, z: 0, y: 0.1 });
    const below = game.world.ground.bind(game.world);
    game.world.ground = (x, z, fromY) => (depthAt(x, z) > 0 && fromY + 0.5 >= 0.1 ? { y: 0.1, normal: new V3(0, 1, 0), surface: 'ice' } : below(x, z, fromY));
    const life = new SeaLife(game.world, depthAt, { seed: 3 });
    game.sealife = life;
    life.spawnAll(game.active);
    expect(life.creatures.length).toBeGreaterThan(10);
    // Drawn 0.2 m up, a shark's fin 0.43 m over its middle: all of every one stays under the ice.
    expect(seaRules.underIce).toBeGreaterThanOrEqual(0.2 + 0.43);
    const check = () => {
      for (const c of life.creatures) {
        expect(c.y).toBeLessThanOrEqual(-seaRules.underIce + 1e-9);
        expect(c.y).toBeGreaterThanOrEqual(height(c.x) - 0.05);
      }
    };
    check();
    // Seals come up for air and a knocked-out fish floats up: only as far as the ice.
    life.knock(life.creatures.find((c) => c.kind === 'fish')!);
    run(game, 30, check);
    // Rays and crabs keep to the real floor, metres down.
    for (const c of life.creatures.filter((c) => c.kind === 'crab' || c.kind === 'ray')) expect(c.y).toBeLessThan(height(c.x) + 1);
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

describe('hitting sea life', () => {
  /** A round fired at `c`'s middle from 8 m off, level: what it hit. */
  const shoot = (game: Simulation, c: Creature) => {
    const middle = new V3(c.x, c.y + (c.kind === 'crab' ? 0.1 : 0.2), c.z);
    return game.raycast(middle.add(new V3(-8, 0, 0)), new V3(1, 0, 0), 20);
  };

  it('knocks out a shark, a fish, a seal and a crab with a round: belly-up up near the surface, or the crab on its back, then off again 15 s later', () => {
    const { game, life } = sea();
    const pick = (kind: Creature['kind']) => life.creatures.find((c) => c.kind === kind)!;
    const hit = [pick('shark'), pick('fish'), pick('seal'), pick('crab')];
    for (const c of hit) {
      const h = shoot(game, c);
      expect(h?.target?.kind, c.kind).toBe('animal');
      expect(h?.target?.ref, c.kind).toEqual({ on: 'sea', id: c.id });
      h!.target!.hit(20, { x: 2, z: 0 }, h!.point, false, 'pistol');
      expect(c.down, c.kind).toBe(seaRules.out);
    }
    const crab = hit[3];
    run(game, 8);
    for (const c of hit) expect(c.down, c.kind).toBeGreaterThan(0);
    for (const c of hit.slice(0, 3)) expect(c.y, c.kind).toBeGreaterThan(-0.5);
    expect(crab.y).toBeCloseTo(height(crab.x), 1);
    run(game, 8);
    for (const c of hit) expect(c.down, c.kind).toBeLessThanOrEqual(0);
    // Swimming again: the fish catches up with its school, which swam on without it.
    run(game, 30);
    const fish = hit[1];
    const school = fish.school!;
    expect(Math.hypot(fish.x - (school.x + fish.offset.x), fish.z - (school.z + fish.offset.z))).toBeLessThan(3);
    expect(hit[0].y).toBeLessThan(-0.6);
  });

  it('starts a knocked-out one’s 15 s over when it’s hit again', () => {
    const { game, life } = sea();
    const shark = life.creatures.find((c) => c.kind === 'shark')!;
    life.knock(shark);
    run(game, 5);
    life.knock(shark);
    expect(shark.down).toBe(seaRules.out);
  });

  it('knocks out a ray caught by a blast 1 m off', () => {
    const { game, life } = sea();
    const ray = life.creatures.find((c) => c.kind === 'ray')!;
    game.blast(new V3(ray.x + 1, ray.y + 0.2, ray.z), { damage: 60, radius: 4, shove: 3 });
    expect(ray.down).toBe(seaRules.out);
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

  it('grows kelp only where the water is deeper than its tallest frond, so none sticks out of the water or the ice', () => {
    const kelp = reefSpots(world, terrain, 7).filter((s) => s.kind === 'kelp');
    expect(kelp.length).toBeGreaterThan(3);
    expect(seaRules.kelpDepth).toBeGreaterThanOrEqual(kelpTallest + 0.5);
    for (const s of kelp) expect(depthAt(s.x, s.z)).toBeGreaterThanOrEqual(seaRules.kelpDepth);
  });

  it('sinks the sailboat in the deepest water', () => {
    const w = wreckSpot(world, terrain);
    expect(depthAt(w.x, w.z)).toBeGreaterThanOrEqual(9.9);
  });
});
