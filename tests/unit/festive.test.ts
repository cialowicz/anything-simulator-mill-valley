// Festive towns (specs/48-seasons.md#festive-towns): the trees, the lights and the crowds.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkTrees, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { addHolidayLights, addSeasonLights, bulbGlow, hasHalloweenLights, hasHolidayLights, holidayRules, litsYard, yardSpiral } from '../../src/world/holiday-lights';
import { LitWindows } from '../../src/world/lit-windows';
import { MeshData } from '../../src/world/lowpoly';
import { decorRules, garlandSpans, wreathSpots } from '../../src/world/decorations';
import { streetlightSpots } from '../../src/world/street';
import { holidayShare } from '../../src/gameplay/night-lights';
import { crowdOpen, crowdRules, festiveLights, festiveRules, festiveSpots } from '../../src/gameplay/festive';
import { seasonDays } from '../../src/net/town-clock';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("Lytton Square's redwoods", () => {
  const trees = world.trees!;
  const near = (x: number, z: number, r: number) => {
    const out: number[] = [];
    for (let i = 0; i < trees.count; i++) if (Math.hypot(trees.x[i] - x, trees.z[i] - z) < r) out.push(i);
    return out;
  };

  it('stand three tall in the divider, in both seasons, with no eucalyptus left there', () => {
    const divider = near(-10, 11.5, 9).filter((i) => trees.h[i] > 15);
    expect(divider.length).toBe(3);
    for (const i of divider) {
      expect(trees.kinds[trees.kind[i]]).toBe('redwood');
      expect(trees.h[i]).toBeGreaterThanOrEqual(30);
      expect(trees.h[i]).toBeLessThanOrEqual(38);
      // Their trunks stand off the road.
      expect(world.roadAt(trees.x[i], trees.z[i])).toBeUndefined();
    }
    expect(near(-10, 11.5, 9).filter((i) => trees.kinds[trees.kind[i]] === 'eucalyptus')).toEqual([]);
    expect(landmarkTrees.map((l) => l.h)).toEqual([38, 34, 30]);
  });
});

describe('holiday lights on houses', () => {
  const houses = world.buildings.map((b, i) => ({ b, i })).filter(({ b }) => b.type === 'house');

  it('hang on 20–30% of houses, more down in the towns than up the hills', () => {
    const lit = houses.filter(({ b, i }) => hasHolidayLights(b, i)).length / houses.length;
    expect(lit).toBeGreaterThan(0.2);
    expect(lit).toBeLessThan(0.3);
    const share = (list: typeof houses) => list.filter(({ b, i }) => hasHolidayLights(b, i)).length / list.length;
    expect(share(houses.filter(({ b }) => b.base < 40))).toBeGreaterThan(share(houses.filter(({ b }) => b.base > 200)) * 1.5);
  });

  it('come on at sunset and go off between 23:00 and 1:00, in winter only', () => {
    expect(holidayShare(18, 'summer')).toBe(0);
    expect(holidayShare(15, 'winter')).toBe(0);
    expect(holidayShare(17, 'winter')).toBe(1);
    expect(holidayShare(22.5, 'winter')).toBe(1);
    expect(holidayShare(24, 'winter')).toBeCloseTo(0.5, 6);
    expect(holidayShare(0, 'winter')).toBeCloseTo(0.5, 6);
    expect(holidayShare(1.5, 'winter')).toBe(0);
  });
});

describe('each bulb’s glow', () => {
  it('is a soft disc of the bulb’s color round it, bright in the middle and gone at the rim', () => {
    const m = new MeshData();
    bulbGlow(m, 10, 5, 20, 0.4, 0xff3b30, 1, 0);
    let rim = 0;
    let center = 0;
    for (let v = 0; v < m.vertexCount; v++) {
      const d = Math.hypot(m.positions[v * 3] - 10, m.positions[v * 3 + 1] - 5, m.positions[v * 3 + 2] - 20);
      expect(d).toBeLessThanOrEqual(0.4 + 1e-6);
      const bright = m.colors[v * 4] + m.colors[v * 4 + 1] + m.colors[v * 4 + 2];
      if (d < 1e-6) center = Math.max(center, bright);
      if (d > 0.39) rim = Math.max(rim, bright);
    }
    expect(center).toBeGreaterThan(0);
    expect(rim).toBe(0);
  });

  it('hangs round every bulb on a lit house, warm white or the string’s colors', () => {
    const house = world.buildings.findIndex((b, i) => hasHolidayLights(b, i));
    const bulbs = new LitWindows(),
      glows = new LitWindows();
    addHolidayLights(bulbs, world.buildings[house], house, glows);
    expect(glows.count).toBe(bulbs.count);
    // One glow per bulb: a bulb is a box (24 vertices); a glow is one upright disc, kept light for the iPad.
    const perBulb = 24;
    const glowsPerBulb = glows.mesh.vertexCount / (bulbs.mesh.vertexCount / perBulb);
    expect(glowsPerBulb).toBeGreaterThan(10);
    expect(glowsPerBulb).toBeLessThanOrEqual(60);
    expect(holidayRules.glow).toBeGreaterThan(holidayRules.bulb);
  });
});

// Both seasons' lights were built in every season, 156 MB of graphics memory at Medium (specs/35-graphics.md#memory).
describe("the season's lights on a house", () => {
  const house = world.buildings.findIndex((b, i) => hasHolidayLights(b, i) && litsYard(i) && hasHalloweenLights(b, i));
  const lit = (season: 'summer' | 'autumn' | 'winter') => {
    const bulbs = new LitWindows(),
      glows = new LitWindows();
    let looked = 0;
    addSeasonLights(season, bulbs, world.buildings[house], house, glows, () => (looked++, { x: 10, y: 5, z: 20, height: 6, crown: 2 }));
    return { bulbs: bulbs.mesh.vertexCount, count: bulbs.count, glows: glows.count, looked };
  };

  it('are none in summer, and no yard tree is looked for', () => {
    expect(house).toBeGreaterThanOrEqual(0);
    expect(lit('summer')).toEqual({ bulbs: 0, count: 0, glows: 0, looked: 0 });
  });

  it('are the holiday lights in winter, round the yard tree too', () => {
    const winter = lit('winter');
    expect(winter.count).toBe(2);
    expect(winter.glows).toBe(2);
    expect(winter.looked).toBe(1);
  });

  it('are the Halloween lights alone in autumn', () => {
    const autumn = lit('autumn');
    expect(autumn.count).toBe(1);
    expect(autumn.glows).toBe(1);
    expect(autumn.looked).toBe(0);
  });
});

describe('lights in the yard', () => {
  it('wind round the tree of about a third of lit houses, up its crown, switched with the house', () => {
    const lit = world.buildings.map((_, i) => i).filter((i) => hasHolidayLights(world.buildings[i], i));
    const share = lit.filter(litsYard).length / lit.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.45);
    const tree = { x: 10, y: 5, z: 20, height: 6, crown: 2 };
    for (const p of yardSpiral(tree)) {
      expect(p.y).toBeGreaterThan(tree.y + 1);
      expect(p.y).toBeLessThan(tree.y + tree.height);
      expect(Math.hypot(p.x - tree.x, p.z - tree.z)).toBeLessThanOrEqual(tree.crown);
    }
    const house = lit.find(litsYard)!;
    const bulbs = new LitWindows(),
      plain = new LitWindows();
    addHolidayLights(bulbs, world.buildings[house], house, undefined, tree);
    addHolidayLights(plain, world.buildings[house], house);
    expect(bulbs.mesh.vertexCount).toBeGreaterThan(plain.mesh.vertexCount);
  });
});

describe('the festive trees', () => {
  it('stand by their spots on level ground, clear of roads and buildings, in winter only', () => {
    for (const t of festiveRules.trees) {
      const { x, z } = t.at;
      expect(world.roadAt(x, z), t.name).toBeUndefined();
      expect(world.buildingNear(x, z, 8), t.name).toBe(false);
      const near = world.streetNear(x, z, 4);
      expect(near, t.name).toBeUndefined();
      const h = world.terrain.heightAt(x, z);
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) expect(Math.abs(world.terrain.heightAt(x + dx, z + dz) - h), t.name).toBeLessThan(0.8);
    }
    expect(festiveLights('summer', 18)).toEqual({ trees: false, lit: false });
    expect(festiveLights('winter', 13)).toEqual({ trees: true, lit: false });
    expect(festiveLights('winter', 18)).toEqual({ trees: true, lit: true });
    expect(festiveLights('winter', 2)).toEqual({ trees: true, lit: false });
  });
});

describe('the crowds round the trees', () => {
  const sunset = seasonDays.winter.sunset;
  it('gather from sunset until 2½ hours after, in winter only', () => {
    expect(crowdOpen('winter', sunset + 0.1)).toBe(true);
    expect(crowdOpen('winter', sunset + 2.4)).toBe(true);
    expect(crowdOpen('winter', sunset + 2.6)).toBe(false);
    expect(crowdOpen('winter', 12)).toBe(false);
    expect(crowdOpen('summer', sunset + 1)).toBe(false);
  });

  it('stand in loose rings round each tree on open ground, facing it, with four carolers at Mill Valley’s', () => {
    const { spots, places } = festiveSpots(world);
    expect(places).toHaveLength(festiveRules.trees.length);
    for (const t of festiveRules.trees) {
      const round = spots.filter((s) => Math.hypot(s.x - t.at.x, s.z - t.at.z) < 15);
      // Each spot holds a pair: 20–30 people a tree.
      expect(round.length * 2, t.name).toBeGreaterThanOrEqual(20);
      expect(round.length * 2, t.name).toBeLessThanOrEqual(32);
      for (const s of round) {
        const d = Math.hypot(s.x - t.at.x, s.z - t.at.z);
        expect(d).toBeGreaterThanOrEqual(crowdRules.near);
        expect(world.buildingNear(s.x, s.z, 1.5)).toBe(false);
        expect(world.roadAt(s.x, s.z)).toBeFalsy();
        // Facing the tree, within 60°: forward is (−sin, −cos).
        const fx = -Math.sin(s.yaw),
          fz = -Math.cos(s.yaw);
        expect((fx * (t.at.x - s.x) + fz * (t.at.z - s.z)) / d).toBeGreaterThan(0.5);
        expect(s.stand).toBe(true);
      }
    }
    const carolers = spots.filter((s) => s.carol);
    expect(carolers).toHaveLength(2);
    for (const c of carolers) expect(Math.hypot(c.x - festiveRules.trees[0].at.x, c.z - festiveRules.trees[0].at.z)).toBeLessThan(15);
  });
});

describe('decorations downtown (specs/48-seasons.md#decorations)', () => {
  const inTown = (p: { x: number; z: number }) => decorRules.towns.some((t) => Math.hypot(p.x - t.at.x, p.z - t.at.z) <= t.radius);

  it('hang a wreath on every streetlight downtown in both towns, and none elsewhere', () => {
    const lights = streetlightSpots(world);
    const wreaths = wreathSpots(lights);
    expect(wreaths.length).toBe(lights.filter(inTown).length);
    for (const t of decorRules.towns) expect(wreaths.some((w) => Math.hypot(w.x - t.at.x, w.z - t.at.z) <= t.radius), t.name).toBe(true);
    for (const w of wreaths) expect(inTown(w)).toBe(true);
  });

  it('string garlands along shopfronts facing the street, on commercial buildings downtown', () => {
    const spans = garlandSpans(world);
    expect(spans.length).toBeGreaterThan(10);
    for (const t of decorRules.towns) expect(spans.some((s) => inTown(s.a) && Math.hypot(s.a.x - t.at.x, s.a.z - t.at.z) <= t.radius), t.name).toBe(true);
    for (const s of spans) {
      const b = world.buildings[s.building];
      expect(b.type).toBe('commercial');
      expect(inTown(s.a)).toBe(true);
      expect(Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)).toBeGreaterThanOrEqual(decorRules.shortest);
      // Hung below the eaves, facing out toward a street.
      expect(s.y).toBeLessThan(b.top);
      expect(s.y).toBeGreaterThan(b.base + 2);
      const mid = { x: (s.a.x + s.b.x) / 2 + s.out.x * 4, z: (s.a.z + s.b.z) / 2 + s.out.z * 4 };
      expect(world.buildingNear(mid.x, mid.z, 0)).toBe(false);
    }
  });
});
