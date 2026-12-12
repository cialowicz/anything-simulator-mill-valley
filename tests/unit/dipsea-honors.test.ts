// The Dipsea's honors and water tables (specs/60-dipsea.md#the-honors), on the real map: what a
// win costs, black shirts, the trophy, the saves, and cups of water on the way.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { blackShirt, DipseaRace, dipseaRules, dipseaRunners, headStart, loadDipseaBests, minutesLost, recordDipsea, saveDipseaBests, traceDipsea, type DipseaBests } from '../../src/gameplay/dipsea';
import { dipseaFans, waterCrew } from '../../src/gameplay/dipsea-crowd';
import { onStreet } from '../../src/world/stairs';
import { dipseaLooks, inBlackShirt, shirtNumberModel, trophyModel, trophyTableModel, waterTableModel } from '../../src/world/models/dipsea';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const course = traceDipsea(world, (x, z, r) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
})!;
const memory = (first?: unknown) => {
  const data = new Map<string, string>(first === undefined ? [] : [[dipseaRules.storageKey, JSON.stringify(first)]]);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('winners start later', () => {
  it('by a minute in each of their next three races, and no more', () => {
    const bests: DipseaBests = {};
    const lost: number[] = [];
    for (const place of [12, 1, 8, 9, 7, 20]) {
      recordDipsea(bests, 'nora', { place, time: 900 });
      lost.push(minutesLost(bests.nora));
    }
    expect(lost).toEqual([0, 1, 1, 1, 0, 0]);
    for (let i = 0; i < 5; i++) recordDipsea(bests, 'nora', { place: 1, time: 880 });
    expect(minutesLost(bests.nora)).toBe(3);
    expect(bests.nora!.wins).toBe(6);
    expect(minutesLost(undefined)).toBe(0);
  });

  it('leaving later at the same pace, so steady running finishes lower', () => {
    for (const r of dipseaRunners) {
      const fair = new DipseaRace(course, r.id, 3),
        late = new DipseaRace(course, r.id, 3, course.start, 2);
      expect(late.you.minutes, r.id).toBe(headStart(r.sex, r.age) - 2);
      expect(late.you.ability).toBeCloseTo(fair.you.ability, 6);
      expect(late.clock - fair.clock).toBeCloseTo(2 * dipseaRules.minute, 6);
      expect(late.onCourseFor, r.id).toBeGreaterThan(fair.onCourseFor + 3);
      expect(late.onCourseFor, r.id).toBeLessThan(fair.onCourseFor + 45);
    }
  });

  it('with company still: their own group starts with them, and Cole after everybody', () => {
    for (const r of dipseaRunners) {
      const race = new DipseaRace(course, r.id, 5, course.start, 3);
      const group = race.field.slice(0, dipseaRules.packs.yours);
      expect(Math.max(...group.map((q) => Math.abs(q.minutes - race.you.minutes))), r.id).toBeLessThanOrEqual(1);
      race.go();
      for (let t = 0; t < 12; t += 1 / 30) race.step(1 / 30, race.at);
      expect(group.filter((q) => q.s > course.gate).length, r.id).toBeGreaterThan(2);
      if (r.id === 'cole') expect(race.waitingRunners.length).toBe(0);
    }
  });
});

describe('black shirts', () => {
  it('go to the first 35, numbered by place, and the lowest is kept', () => {
    const bests: DipseaBests = {};
    recordDipsea(bests, 'gus', { place: 36, time: 900 });
    expect(blackShirt(bests.gus)).toBeNull();
    recordDipsea(bests, 'gus', { place: 35, time: 900 });
    expect(blackShirt(bests.gus)).toBe(35);
    recordDipsea(bests, 'gus', { place: 7, time: 900 });
    recordDipsea(bests, 'gus', { place: 50, time: 950 });
    expect(blackShirt(bests.gus)).toBe(7);
    expect(blackShirt(undefined)).toBeNull();
  });
});

describe('the things themselves', () => {
  it('stand on the ground and are the right size', () => {
    const size = (m: { bounds(): { min: number[]; max: number[] } }) => m.bounds();
    const cup = size(trophyModel());
    expect(cup.min[1]).toBeCloseTo(0, 2);
    expect(cup.max[1]).toBeGreaterThan(0.5);
    expect(cup.max[1]).toBeLessThan(0.7);
    for (const m of [trophyTableModel(), waterTableModel()]) expect(size(m).min[1]).toBeGreaterThan(-0.01);
    const water = size(waterTableModel());
    expect(water.max[0] - water.min[0]).toBeLessThan(2);
    expect(water.max[2]).toBeLessThan(1);
    for (const n of [1, 35]) expect(size(shirtNumberModel(n, 0.2)).max[0]).toBeLessThan(0.1);
  });

  it('put a black shirt over each runner’s own kit and nothing else', () => {
    for (const look of Object.values(dipseaLooks)) {
      const { shirt, ...rest } = inBlackShirt(look);
      const { shirt: own, ...kit } = look;
      expect(rest).toEqual(kit);
      expect(shirt).not.toBe(own);
    }
  });
});

describe('saving the honors', () => {
  it('keeps wins and the last three places', () => {
    const storage = memory();
    const bests: DipseaBests = {};
    for (const place of [30, 1, 4, 1]) recordDipsea(bests, 'theo', { place, time: 900 + place });
    saveDipseaBests(storage, bests);
    expect(loadDipseaBests(storage)).toEqual({ theo: { place: 1, time: 901, wins: 2, last: [1, 4, 1] } });
  });

  it('loads saves from before them, and drops what makes no sense', () => {
    expect(loadDipseaBests(memory({ nora: { place: 1, time: 800 }, gus: { place: 9, time: 850 } }))).toEqual({
      nora: { place: 1, time: 800, wins: 1, last: [1] },
      gus: { place: 9, time: 850, wins: 0, last: [9] },
    });
    const odd = loadDipseaBests(memory({ cole: { place: 3, time: 800, wins: -4, last: [0, 'x', 12, 1.5, 200, 3, 1, 1, 1] } })).cole!;
    expect(odd.wins).toBe(0);
    expect(odd.last.length).toBeLessThanOrEqual(3);
    for (const p of odd.last) expect(Number.isInteger(p) && p >= 1 && p <= 151).toBe(true);
    expect(loadDipseaBests(memory({ cole: { place: 3, time: 800, wins: 'lots', last: 'none' } })).cole).toEqual({ place: 3, time: 800, wins: 0, last: [3] });
  });
});

describe('water tables', () => {
  const { tables, main } = course;

  it('are three: after the stairs, at Muir Woods and by Cardiac', () => {
    expect(tables.map((t) => t.name)).toEqual(['Sequoia Valley Road', 'Muir Woods', 'Cardiac']);
    const [a, b, c] = tables;
    expect(a.s).toBeGreaterThan(course.flights.at(-1)!.to);
    expect(a.s).toBeLessThan(course.flights.at(-1)!.to + 250);
    expect(Math.abs(b.s - course.woods)).toBeLessThan(120);
    expect(Math.abs(c.s - course.cardiac)).toBeLessThan(80);
  });

  it('stand beside the course, off it and every street, clear of anything solid, with their crew', () => {
    for (const t of tables) {
      const streets = course.streets(t, 12);
      const ends = [-0.8, 0, 0.8].map((d) => main.at(t.s + d, t.side * (Math.abs(main.nearest(t.x, t.z, t.s - 5, t.s + 5).off))));
      for (const p of [...ends, ...waterCrew(t)]) {
        expect(main.nearest(p.x, p.z).away, t.name).toBeGreaterThan(main.half(t.s) + 0.4);
        expect(course.blocked(p.x, p.z, 0.3), t.name).toBe(false);
        for (const e of streets) expect(onStreet(p, e, 0), t.name).toBe(false);
      }
      // Near enough for a cup held out to reach.
      expect(main.nearest(t.x, t.z).away).toBeLessThan(main.half(t.s) + 1.6);
    }
  });

  it('have people cheering by them, off the trail', () => {
    const fans = dipseaFans(course, course.start).filter((f) => f.part === 'trail');
    for (const t of tables) expect(fans.filter((f) => Math.hypot(f.x - t.x, f.z - t.z) < 25).length, t.name).toBeGreaterThanOrEqual(10);
    for (const f of fans) {
      const n = main.nearest(f.x, f.z);
      expect(n.away).toBeGreaterThan(main.half(n.s) + 0.3);
      expect(course.blocked(f.x, f.z, 0.3)).toBe(false);
    }
  });

  /** Runs by a table `off` m to the table's side of the middle, with these legs; returns the legs after and the cups. */
  const by = (i: number, off: number, legs = 0.3) => {
    const t = tables[i];
    const race = new DipseaRace(course, 'nora', 2, Math.round(t.s) - 12);
    race.field.splice(0);
    race.resort();
    race.go();
    race.you.legs = legs;
    let cups = 0;
    for (let s = t.s - 12; s < t.s + 12; s += 0.2) {
      race.step(1 / 60, main.at(s, t.side * off));
      cups += race.events.splice(0).filter((e) => e.kind === 'water').length;
    }
    return { legs: race.you.legs, cups };
  };

  it('give your legs some back once, on the table’s side only', () => {
    tables.forEach((t, i) => {
      const near = by(i, main.half(t.s) - 0.4);
      expect(near.cups, t.name).toBe(1);
      expect(near.legs, t.name).toBeCloseTo(0.3 + dipseaRules.water.gives, 2);
      const far = by(i, -0.4);
      expect(far.cups, t.name).toBe(0);
      expect(far.legs).toBeCloseTo(0.3, 2);
    });
    expect(by(1, 0.4, 0.9).legs).toBe(1);
  });

  it('are called from 60 m off, with the side to keep to', () => {
    const t = tables[1];
    const race = new DipseaRace(course, 'nora', 2, Math.round(t.s) - 40);
    expect(race.nextTable()?.name).toBe('Muir Woods');
    expect(new DipseaRace(course, 'nora', 2, Math.round(t.s) - 100).nextTable()).toBeNull();
    expect(new DipseaRace(course, 'nora', 2, Math.round(t.s) + 5).nextTable()).toBeNull();
  });
});
