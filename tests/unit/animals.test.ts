import { describe, expect, it } from 'vitest';
import { Wildlife, type Animal, type Habitat } from '../../src/gameplay/animals';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, otherPlayer, stepTown, testGame } from './helpers';

/** Open hillside everywhere except a pond west of x = -300 and woods north of z = -300. */
const land = (x: number, z: number): Habitat => (x < -300 ? 'water' : z < -300 ? 'wood' : 'open');

function setup(options: Partial<ConstructorParameters<typeof Wildlife>[2]> = {}, habitat = land) {
  const game = testGame({ height: (x) => (x < -300 ? -3 : 0) }, [
    { id: 'maluch', model: 'maluch', x: 2.5, z: 0, yaw: 0 },
  ]);
  game.resume();
  const wild = new Wildlife(game.world, habitat, { herds: 0, packs: 0, lions: 0, seed: 4, ...options });
  game.wildlife = wild;
  return { game, wild };
}
const run = (game: Simulation, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, new Set());
    each?.();
  }
};
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const center = (list: Animal[]) => ({ x: list.reduce((s, a) => s + a.x, 0) / list.length, z: list.reduce((s, a) => s + a.z, 0) / list.length });

describe('deer', () => {
  it('graze in herds with fawns close to an adult', () => {
    const { game, wild } = setup();
    const herd = wild.addGroup('deer', 120, 0);
    const fawns = herd.filter((a) => a.species === 'fawn');
    expect(herd.length).toBeGreaterThanOrEqual(4);
    expect(fawns.length).toBeGreaterThanOrEqual(1);
    run(game, 20, () => {
      for (const f of fawns) expect(Math.min(...herd.filter((a) => a.species !== 'fawn').map((a) => dist(a, f)))).toBeLessThanOrEqual(12);
      for (const a of herd) expect(a.speed).toBeLessThan(1.5);
    });
  });

  it('bound away from a person on foot', () => {
    const { game, wild } = setup();
    const herd = wild.addGroup('deer', 25, 0);
    Object.assign(game.walker, { x: 5, z: 0 });
    run(game, 6);
    expect(dist(center(herd), game.walker)).toBeGreaterThan(40);
  });
});

describe('coyotes', () => {
  it('bite a player on foot for 8 at a time', () => {
    const { game, wild } = setup();
    wild.addGroup('coyote', 30, 0);
    Object.assign(game.walker, { x: 5, z: 0 });
    let bitten = Infinity;
    run(game, 10, () => {
      if (game.health < 100 && bitten === Infinity) bitten = game.time;
    });
    expect(bitten).toBeLessThan(10);
    expect((100 - game.health) % 8).toBeCloseTo(0, 5);
  });

  it('cannot reach a player in a car, and run off when one is knocked over', () => {
    const { game, wild } = setup();
    const pack = wild.addGroup('coyote', 30, 0);
    game.interact();
    expect(game.mode).toBe('maluch');
    run(game, 20);
    expect(game.health).toBe(100);
    wild.knockDown(pack[0], { x: 1, z: 0 });
    run(game, 3);
    for (const c of pack.slice(1)) expect(c.state).toBe('flee');
  });
});

describe('mountain lions', () => {
  it('pounce from 12 m for 25 damage, then retreat', () => {
    const { game, wild } = setup({}, () => 'wood');
    const [lion] = wild.addGroup('lion', 40, 0);
    Object.assign(game.walker, { x: 5, z: 0 });
    let hurt = 0;
    run(game, 25, () => {
      if (game.health < 100 && !hurt) hurt = game.time;
    });
    expect(hurt).toBeGreaterThan(0);
    expect(game.health).toBeGreaterThanOrEqual(75 - 1e-6);
    expect(['retreat', 'lurk']).toContain(lion.state);
  });
});

describe('around the player', () => {
  it('knocks an animal over when a car hits it, and it gets up and runs', () => {
    const { game, wild } = setup();
    const [deer] = wild.addGroup('deer', 2.5, -6, 1);
    game.interact();
    const body = game.car!.body;
    body.wake();
    body.velocity = body.forward.scale(10);
    let down = false;
    run(game, 2, () => (down ||= deer.state === 'down'));
    expect(down).toBe(true);
    run(game, 4);
    expect(deer.state).not.toBe('down');
  });

  it('lives in its habitat and never wades into water', () => {
    const { game, wild } = setup({ herds: 4, packs: 2, lions: 1 });
    wild.spawnAll(game.active);
    expect(wild.animals.length).toBeGreaterThan(10);
    for (const a of wild.animals) {
      const h = land(a.x, a.z);
      expect(h).not.toBe('water');
      if (a.species === 'lion') expect(h).toBe('wood');
    }
    // Walk the player toward the pond and let everything chase or flee for a minute.
    run(game, 60, () => {
      game.walker.x = Math.max(-280, game.walker.x - 0.05);
      for (const a of wild.animals) expect(land(a.x, a.z)).not.toBe('water');
    });
  });
});

describe('animal calls', () => {
  const kinds = (wild: Wildlife) => wild.calls.map((c) => `${c.species} ${c.what}`);

  it('snort once when the herd takes fright, not every frame it runs', () => {
    const { game, wild } = setup();
    wild.addGroup('deer', 25, 0);
    Object.assign(game.walker, { x: 5, z: 0 });
    run(game, 3);
    const alarms = wild.calls.filter((c) => c.what === 'alarm');
    expect(alarms).toHaveLength(1);
    expect(['doe', 'buck']).toContain(alarms[0].species);
  });

  it('snarl when a coyote bites and when a lion pounces', () => {
    const coyotes = setup();
    coyotes.wild.addGroup('coyote', 30, 0);
    Object.assign(coyotes.game.walker, { x: 5, z: 0 });
    run(coyotes.game, 10);
    expect(kinds(coyotes.wild)).toContain('coyote attack');
    const lions = setup({}, () => 'wood');
    lions.wild.addGroup('lion', 40, 0);
    Object.assign(lions.game.walker, { x: 5, z: 0 });
    run(lions.game, 25);
    expect(kinds(lions.wild).filter((k) => k === 'lion attack').length).toBeGreaterThanOrEqual(1);
  });

  it('cry out where they are when knocked over or defeated', () => {
    const { wild } = setup();
    const [deer] = wild.addGroup('deer', 50, 0, 1);
    wild.knockDown(deer, { x: 1, z: 0 });
    wild.knockDown(deer, { x: 1, z: 0 });
    const [coyote] = wild.addGroup('coyote', -50, 0);
    wild.hit(coyote, 1000, { x: 1, z: 0 });
    const hurt = wild.calls.filter((c) => c.what === 'hurt');
    expect(hurt.map((c) => c.species)).toEqual([deer.species, 'coyote']);
    expect(hurt[0]).toMatchObject({ x: deer.x, z: deer.z });
  });
});

describe('with several players', () => {
  it('a coyote pack bites the player beside it, not one far off', () => {
    const { game, wild } = setup();
    Object.assign(game.walker, { x: 0, z: 200 });
    wild.addGroup('coyote', 30, 0);
    const leo = otherPlayer('leo', 5, 0);
    const health = game.health;
    stepTown(game, wild, [leo.player], 10);
    expect(leo.log.filter((l) => l === 'hurt 8').length).toBeGreaterThan(0);
    expect(game.health).toBe(health);
  });
});
