import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { petStorefront } from '../../src/world/pet-models';
import { parseMap } from '../../src/world/map';
import { localityAt } from '../../src/gameplay/localities';
import { shopSpots } from '../../src/gameplay/shops';
import { saveHero, loadHero, defaultHero, sanitizeHero } from '../../src/gameplay/character';
import { Monsters } from '../../src/gameplay/monsters';
import { Wildlife } from '../../src/gameplay/animals';
import { readTerrain } from './map-files';
import { dt, hold, testGame } from './helpers';

function setup() {
  const game = testGame({}, []);
  game.walker.x = 0;
  game.resume();
  const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
  game.monsters = monsters;
  const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 4 });
  game.wildlife = wild;
  const zombie = (x: number) => Object.assign(monsters.addGroup('zombie', x, 0, 1)[0], { x, y: 0, z: 0 });
  return { game, zombie, wild };
}

describe('pet stores', () => {
  it('has a clear entrance in each requested neighborhood', () => {
    const bin = readTerrain();
    const world = parseMap(
      JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')),
      bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer,
    );
    const spots = shopSpots(world);
    const pets = spots.filter((s) => s.kind === 'pet');
    expect(pets.map((s) => localityAt(s.x, s.z, world.ground(s.x, s.z, 1e4).y))).toEqual(['Mill Valley', 'Tamalpais Valley', 'Strawberry', 'Larkspur']);
    for (const s of pets) {
      const { y, surface } = world.ground(s.x, s.z, 1e4);
      expect(surface).not.toBe('water');
      expect(world.roadAt(s.x, s.z)).toBeFalsy();
      expect(world.solid(s.x, s.z, 0.5, y + 0.2, y + 1.8)).toBeNull();
      expect(Math.hypot(s.shop!.x - s.x, s.shop!.z - s.z)).toBeLessThan(40);
      expect(spots.some((o) => o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 6)).toBe(false);
    }
  });
  it('displays four adoption models behind the two front windows', () => {
    const shop = petStorefront('Strawberry Pets');
    expect(shop.display.map((p) => p.kind)).toEqual(['dog', 'cat', 'rabbit', 'parrot']);
    expect(shop.glass.bounds().max[0]).toBeGreaterThan(3);
    for (const p of shop.display) {
      const bounds = p.mesh.bounds();
      // The parrot's tail hangs below the perch while its feet meet the bar.
      if (p.kind === 'parrot') expect(bounds.min[1]).toBeLessThan(1.1);
      expect(bounds.min[2]).toBeGreaterThan(0);
      expect(bounds.max[2]).toBeLessThan(shop.glass.bounds().max[2]);
      expect(bounds.min[0] > 0.8 || bounds.max[0] < -0.8).toBe(true);
    }
  });
  it('keeps just a valid companion on a character', () => {
    let data = '';
    const store = {
      getItem: () => data,
      setItem: (_: string, v: string) => {
        data = v;
      },
    };
    saveHero(store, { ...defaultHero, pet: 'rabbit' });
    expect(loadHero(store).pet).toBe('rabbit');
    expect(sanitizeHero({ pet: 'lion' }).pet).toBeUndefined();
    expect(sanitizeHero({}).pet).toBeUndefined();
  });
  it('offers adoption within 3 m only in eligible modes', () => {
    const { game } = setup();
    game.spots = [{ kind: 'pet', name: 'Pets', x: 3, z: 0, yaw: 0 }];
    expect(game.nearbySpot()).toBe(game.spots[0]);
    game.walker.x = -0.01;
    expect(game.nearbySpot()).toBeUndefined();
    game.walker.x = 0;
    game.inMatch = true;
    expect(game.nearbySpot()).toBeUndefined();
  });
});

describe('companions', () => {
  it('halves the delay, preserves healing rate and clamps only excess health', () => {
    const { game } = setup();
    game.hurt(20);
    game.pet = 'cat';
    expect(game.maxHealth).toBe(125);
    hold(game, [], 2.4);
    expect(game.health).toBe(80);
    hold(game, [], 1.1);
    expect(game.health).toBeCloseTo(81.5, 1);
    hold(game, [], 32);
    expect(game.health).toBe(125);
    game.inMatch = true;
    expect(game.health).toBe(100);
    game.inMatch = false;
    expect(game.maxHealth).toBe(125);
    game.health = 110;
    game.pet = undefined;
    expect(game.health).toBe(100);
  });
  it('boosts only sprint and regroups after travel', () => {
    const { game } = setup();
    game.pet = 'rabbit';
    hold(game, ['KeyW'], 1);
    expect(game.walker.speed).toBeCloseTo(4.2);
    hold(game, ['KeyW', 'ShiftLeft'], 1);
    expect(game.walker.speed).toBeCloseTo(9);
    game.walker.x = 300;
    hold(game, [], 2);
    const p = game.companion.frame!;
    expect(Math.hypot(p.x - game.walker.x, p.z - game.walker.z)).toBeCloseTo(1.5, 1);
    expect(p.speed).toBe(0);
  });
  it('turns the jar light off by day and hides it in a vehicle', () => {
    const game = testGame();
    game.resume();
    game.pet = 'fireflies';
    expect(game.petLight(false)).toBe(0);
    expect(game.petLight(true)).toBe(8);
    game.interact();
    expect(game.petLight(true)).toBe(0);
  });
  it('intercepts a chasing zombie, with one bite per second, ignoring a deer', () => {
    const { game, wild, zombie } = setup();
    const deer = wild.addGroup('deer', 1, 0)[0];
    const hp = deer.health;
    const z = zombie(5);
    game.pet = 'dog';
    hold(game, [], 0.95);
    expect(z.health).toBe(40);
    hold(game, [], 1);
    expect(z.health).toBe(20);
    hold(game, [], 1);
    expect(z.state).toBe('defeated');
    expect(deer.health).toBe(hp);
  });
  it('stops the whole nearby pack, then waits 12 s even across a switch', () => {
    const { game, zombie } = setup();
    const near = zombie(4),
      edge = zombie(6),
      far = zombie(7);
    game.pet = 'parrot';
    game.step(dt, new Set());
    hold(game, [], 1.9);
    expect([near.x, edge.x]).toEqual([4, 6]);
    expect(far.x).toBeLessThan(7);
    game.pet = 'dog';
    game.pet = 'parrot';
    hold(game, [], 0.5);
    expect(near.x).toBeLessThan(4);
    expect(near.health).toBe(60);
    hold(game, [], 9.7);
    expect(game.companion.frame!.action).toBeGreaterThan(0);
  });
  it('cannot attack through walls or bite a restrained monster', () => {
    const { game, zombie } = setup();
    const z = zombie(4);
    const held = zombie(-3);
    held.state = 'webbed';
    held.timer = 10;
    game.world.solid = (x) => (x > 1 && x < 2 ? { nx: -1, nz: 0, depth: 0.1 } : null);
    game.pet = 'dog';
    hold(game, [], 1);
    expect(z.health).toBe(60);
    expect(held.health).toBe(60);
    game.world.solid = () => null;
    hold(game, [], 0.8);
    expect(z.health).toBe(40);
  });
});

describe('predators and travel', () => {
  it('protects against coyotes and interrupts a mountain lion pounce', () => {
    const { game, wild } = setup();
    const coyotes = wild.addGroup('coyote', 3, 0);
    for (const [i, c] of coyotes.entries()) Object.assign(c, { x: 3 + i * 0.2, z: 0 });
    game.pet = 'dog';
    hold(game, [], 0.6);
    expect(coyotes.some((c) => c.health === 20)).toBe(true);
    const [lion] = wild.addGroup('lion', 2, 0);
    Object.assign(lion, { x: 2, z: 0, state: 'pounce', timer: 1 });
    game.pet = 'parrot';
    hold(game, [], 0.5);
    expect(lion.x).toBe(2);
    expect(lion.state).toBe('stalk');
    expect(lion.speed).toBe(0);
  });
  it('returns after a knockout and waits out a race', () => {
    const game = testGame();
    game.resume();
    game.pet = 'cat';
    game.hurt(200);
    expect(game.activePet).toBeUndefined();
    hold(game, [], 3.5);
    expect(game.health).toBe(125);
    expect(game.activePet).toBe('cat');
    game.timedRace = () => true;
    hold(game, [], 0.1);
    expect(game.activePet).toBeUndefined();
    expect(game.health).toBe(100);
    game.timedRace = () => false;
    expect(game.activePet).toBe('cat');
    expect(game.health).toBe(100);
  });
});

it('follows recent footprints round a corner instead of retracing the entire trail', () => {
  const { game } = setup();
  game.pet = 'cat';
  hold(game, ['KeyW'], 3);
  const start = game.companion.frame!.z;
  // An obstacle to the right of the next stretch of sidewalk blocks the usual offset.
  game.world.solid = (x, z) => (x > 0.8 && z < start - 0.5 ? { nx: -1, nz: 0, depth: 0.1 } : null);
  hold(game, ['KeyW'], 1.5);
  const pet = game.companion.frame!;
  expect(pet.z).toBeLessThan(start - 4);
  expect(pet.x).toBeLessThan(0.8);
  expect(Math.hypot(pet.x - game.walker.x, pet.z - game.walker.z)).toBeLessThan(2.2);
});

it('regroups on the deck after the route is blocked and waits for a dry spot', () => {
  const { game } = setup();
  game.pet = 'dog';
  hold(game, [], 0.1);
  game.world.solid = (x) => (x > 2 && x < 3 ? { nx: -1, nz: 0, depth: 0.1 } : null);
  game.walker.x = 8;
  hold(game, [], 2.8);
  expect(game.companion.frame!.x).toBeLessThan(2);
  hold(game, [], 0.7);
  expect(game.companion.frame!.x).toBeGreaterThan(7);
  const ground = game.world.ground;
  game.world.ground = (x, z, from) => ({ ...ground(x, z, from), y: from > 8 ? 9 : 0, surface: x > 25 && x < 35 ? 'water' : 'pavement' });
  Object.assign(game.walker, { x: 30, y: 9 });
  hold(game, [], 0.1);
  expect(game.companion.frame).toBeUndefined();
  game.walker.x = 40;
  hold(game, [], 0.1);
  expect(game.companion.frame?.y).toBe(9);
});
