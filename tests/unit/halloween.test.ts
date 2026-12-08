// Halloween in autumn (specs/52-autumn.md#halloween): neighborhoods, decorations, trick-or-treat
// crowds, costumes & candy bags, dusk shift, sugar rush, and Mountain Home Inn haunted house.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { parseMap, type MapJson } from '../../src/world/map';
import {
  HauntedHouse,
  TrickOrTreatCrowd,
  TrickOrTreatRound,
  buildHalloweenTown,
  candyBags,
  costumes,
  halloweenCrowdShare,
  halloweenRules,
  loadHalloweenBest,
  saveHalloweenBest,
} from '../../src/gameplay/halloween';
import { sanitizeHero } from '../../src/gameplay/character';
import { parseLook } from '../../src/net/presence';
import { halloweenShare } from '../../src/gameplay/night-lights';
import { personModel } from '../../src/world/models/people';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const town = buildHalloweenTown(world);

describe('Halloween neighborhoods and decorations (specs/52-autumn.md)', () => {
  it('decorates ~80% of Sycamore and Kay Park houses and ~15% elsewhere', () => {
    for (const id of ['sycamore', 'kayPark'] as const) {
      const c = town.neighborhoodCounts[id];
      expect(c.total, id).toBeGreaterThan(20);
      const rate = c.decorated / c.total;
      expect(Math.abs(rate - halloweenRules.neighborhoodDecorRate), id).toBeLessThan(0.12);
      expect(town.byNeighborhood[id].length, id).toBeGreaterThan(15);
    }
    const townRate = town.townCounts.decorated / Math.max(1, town.townCounts.total);
    expect(Math.abs(townRate - halloweenRules.townDecorRate)).toBeLessThan(0.05);
  });

  it('switches Halloween string lights on from dusk to 23:00 in autumn only', () => {
    expect(halloweenShare(19.5, 'autumn')).toBe(1);
    expect(halloweenShare(14, 'autumn')).toBe(0);
    expect(halloweenShare(23.6, 'autumn')).toBe(0);
    expect(halloweenShare(19.5, 'summer')).toBe(0);
    expect(halloweenShare(19.5, 'winter')).toBe(0);
  });
});

describe('trick-or-treater crowds (specs/52-autumn.md)', () => {
  it('fills the nearest neighborhood at dusk within each graphics level cap and empties by 23:00 or out of season', () => {
    const crowd = new TrickOrTreatCrowd(town.byNeighborhood);
    const syc = halloweenRules.neighborhoods.sycamore.center;

    // High: up to 36 children + 12 parents.
    crowd.step(0.1, 'autumn', 19.5, syc, 'high', world);
    const kids = crowd.actors.filter((a) => !a.parent);
    const parents = crowd.actors.filter((a) => a.parent);
    expect(kids.length).toBeLessThanOrEqual(36);
    expect(kids.length).toBeGreaterThan(20);
    expect(parents.length).toBeLessThanOrEqual(12);
    // Every child wears a costume and carries a candy bag, pooled into bounded keys.
    for (const k of kids) {
      expect(k.costume).not.toBe('none');
      expect(k.bag).not.toBe('none');
    }
    expect(new Set(kids.map((k) => k.poolKey)).size).toBeLessThanOrEqual(21);

    // Low cap: at most 12 children and 4 parents.
    crowd.step(0.1, 'autumn', 19.5, syc, 'low', world);
    expect(crowd.actors.filter((a) => !a.parent).length).toBeLessThanOrEqual(12);
    expect(crowd.actors.filter((a) => a.parent).length).toBeLessThanOrEqual(4);

    // At 23:00 it's empty, and in summer/winter there are none.
    expect(halloweenCrowdShare(23, 'autumn')).toBe(0);
    crowd.step(0.1, 'autumn', 23, syc, 'high', world);
    expect(crowd.actors).toHaveLength(0);
    crowd.step(0.1, 'summer', 19.5, syc, 'high', world);
    expect(crowd.actors).toHaveLength(0);
    crowd.step(0.1, 'winter', 19.5, syc, 'high', world);
    expect(crowd.actors).toHaveLength(0);
  });
});

describe('costumes, candy bags, trick-or-treat rounds and haunted house', () => {
  it('round-trips costumes and candy bags through sanitizeHero and parseLook and builds every costume mesh within triangle budget', () => {
    const plain = personModel({
      skin: 0xd8a37f,
      hair: 0x4a3224,
      hairStyle: 'short',
      shirt: 0x7cc04b,
      pants: 0x34506e,
      shoes: 0x222326,
      height: 1.3,
      build: 0.45,
    });
    const tris = (m: ReturnType<typeof personModel>) =>
      (m.shell.mesh.vertexCount + Object.values(m.parts).reduce((s, p) => s + p.mesh.vertexCount, 0)) / 3;
    const plainTris = tris(plain);

    for (const costume of costumes) {
      for (const bag of candyBags) {
        const hero = sanitizeHero({ name: 'Sam', look: { costume, candyBag: bag } });
        expect(hero.look.costume).toBe(costume);
        expect(hero.look.candyBag).toBe(bag);
        const parsed = parseLook(hero.look as unknown as Record<string, unknown>);
        expect(parsed?.costume).toBe(costume);
        expect(parsed?.candyBag).toBe(bag);
      }
      if (costume !== 'none') {
        const dressed = personModel({
          skin: 0xd8a37f,
          hair: 0x4a3224,
          hairStyle: 'short',
          shirt: 0x7cc04b,
          pants: 0x34506e,
          shoes: 0x222326,
          height: 1.3,
          build: 0.45,
          costume,
          candyBag: 'bucket',
        });
        expect(tris(dressed) - plainTris, costume).toBeLessThan(600);
      }
    }
  });

  it('scores candy, triggers sugar rush on jackpots, awards medals and saves bests', () => {
    const round = new TrickOrTreatRound('sycamore');
    const houses = town.byNeighborhood.sycamore;
    for (let i = 0; i < Math.min(14, houses.length); i++) {
      round.visit(houses[i], i === 0);
    }
    expect(round.candy).toBeGreaterThan(50);
    expect(round.medal).not.toBeNull();
    // Visiting the same house twice gives nothing.
    expect(round.visit(houses[0], false)).toBeNull();

    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveHalloweenBest(storage, round.candy);
    expect(loadHalloweenBest(storage)).toBe(round.candy);
  });

  it('makes Mountain Home Inn walkable inside with scare triggers, pop-out skeleton and candy bowl', () => {
    const haunted = new HauntedHouse();
    expect(haunted.inside(haunted.center.x, haunted.center.z)).toBe(true);
    let totalFired = 0;
    for (const trig of haunted.triggers) {
      totalFired += haunted.step(10, trig.x, trig.z).length;
    }
    expect(totalFired).toBe(haunted.triggers.length);
    haunted.step(12, haunted.skeleton.x, haunted.skeleton.z);
    expect(haunted.skeleton.popped).toBe(true);
    expect(haunted.knockSkeleton()).toBe(true);
    expect(haunted.skeleton.knocked).toBe(true);
    expect(haunted.claimBowl()).toBe(true);
    expect(haunted.claimBowl()).toBe(false);
  });
});
