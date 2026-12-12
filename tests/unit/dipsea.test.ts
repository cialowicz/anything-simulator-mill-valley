// The Dipsea (specs/60-dipsea.md), on the real map: the course, head starts, legs and footing,
// and the field racing itself and a scripted runner.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import {
  DipseaRace,
  dipseaLegs,
  dipseaMedal,
  dipseaRules,
  dipseaRunners,
  headStart,
  loadDipseaBests,
  raceDay,
  recordDipsea,
  saveDipseaBests,
  traceDipsea,
  type RunnerId,
} from '../../src/gameplay/dipsea';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const leg = dipseaLegs[0];
const dt = 1 / 60;

/** Whether something solid (a tree, a wall, a bush) stands at (x, z). */
const blocked = (x: number, z: number) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, 0.35, y + 0.3, y + 1.7)) || forest.clutter(x, z, 0.35);
};

const course = traceDipsea(world, (x, z, r) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
})!;

type Style = 'steady' | 'good' | 'pushes';

/**
 * A scripted runner: keeps to the trail, calls to whoever is in the way and goes round them, and
 * takes the Swoop. `good` sits in a pack while its legs come back, then pushes; `pushes` never eases.
 */
function run(runner: RunnerId, style: Style, seed = 1, until = 900) {
  const race = new DipseaRace(course, leg, runner, seed);
  race.go();
  const you = race.you;
  let pushing = false,
    lane = 0.3,
    worst = 0;
  const seen = { stumbles: 0, through: 0, packed: 0, samples: 0, calls: 0 };
  for (let t = 0; t < until && !race.result; t += dt) {
    const line = race.lineOf(you);
    const at = race.along(you);
    const ahead = race.field.filter((r) => r.finished === null && race.sameLine(r, you) && race.gap(you, r) > 0 && race.gap(you, r) < 9).sort((a, b) => race.gap(you, a) - race.gap(you, b));
    const blocker = ahead.find((r) => Math.abs(r.off - you.off) < 0.75);
    if (blocker && race.gap(you, blocker) < 8 && race.gap(you, blocker) > 2.6) if (race.call()) seen.calls++;
    const room = line.use(at);
    if (blocker) lane = blocker.off > -0.1 ? Math.max(-room, blocker.off - 0.95) : Math.min(room, blocker.off + 0.95);
    else lane += (0.2 - lane) * Math.min(1, dt);
    if (style === 'good') {
      if (you.legs < 0.12) pushing = false;
      else if (you.legs > 0.75) pushing = true;
    } else pushing = style === 'pushes';
    const steep = line.grade(at) < -0.2;
    const push = pushing && (style === 'pushes' || !steep);
    const p0 = line.at(at, you.off),
      p1 = line.at(at + 1.5, you.off + Math.max(-0.5, Math.min(0.5, lane - you.off)));
    const heading = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const v = race.pace(dt, true, push, heading);
    const l = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    let x = race.at.x + ((p1.x - p0.x) / l) * v * dt,
      z = race.at.z + ((p1.z - p0.z) / l) * v * dt;
    // Other runners are solid, as the walker has them.
    for (const b of race.bodies(x, z)) {
      const dx = x - b.x,
        dz = z - b.z,
        d = Math.hypot(dx, dz) || 1e-6,
        over = b.radius + 0.35 - d;
      if (over > 0) {
        x += (dx / d) * over;
        z += (dz / d) * over;
      }
    }
    race.step(dt, { x, z });
    for (const e of race.events.splice(0)) if (e.kind === 'stumble') seen.stumbles++;
    worst = Math.max(worst, Math.abs(you.off));
    if (Math.round(t / dt) % 60 === 0) {
      const going = race.field.filter((r) => r.finished === null && r.s > race.from && r.s < race.course.length - 5);
      for (const r of going) {
        const near = going.filter((o) => o !== r && race.sameLine(o, r) && race.gap(r, o) >= 0 && race.gap(r, o) < 5);
        seen.samples++;
        if (near.length) seen.packed++;
        if (near.some((o) => race.gap(r, o) < 0.25 && Math.abs(o.off - r.off) < 0.25)) seen.through++;
      }
    }
  }
  return { race, seen, worst };
}

describe('the course', () => {
  it('runs from the Depot over Cardiac Hill to Stinson Beach', () => {
    expect(course).toBeTruthy();
    expect(course.length).toBeGreaterThan(11000);
    expect(course.length).toBeLessThan(13000);
    const p = course.main.points;
    expect(Math.hypot(p[0].x, p[0].z - 35), 'starts by the Depot').toBeLessThan(40);
    const passes = (x: number, z: number) => Math.min(...p.map((q) => Math.hypot(q.x - x, q.z - z)));
    expect(passes(-467, 159), 'Old Mill Park').toBeLessThan(60);
    expect(passes(-4711, 1009), 'Cardiac Hill').toBeLessThan(40);
    const end = p[p.length - 1];
    expect(Math.hypot(end.x + 8073, end.z - 950), 'ends at the beach').toBeLessThan(40);
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z)).toBeLessThan(2);
    const top = Math.max(...p.map((q) => world.terrain.heightAt(q.x, q.z)));
    expect(top).toBeGreaterThan(410);
    expect(top).toBeLessThan(425);
  });

  it('has a descent from Cardiac clear of anything solid down its middle', () => {
    const length = course.length - course.cardiac;
    expect(length).toBeGreaterThan(4500);
    expect(length).toBeLessThan(5200);
    // You can step round what's there: never blocked right across, 80 cm either way.
    let shut = 0;
    for (let s = course.cardiac; s < course.length; s += 1) {
      const open = [-0.8, 0, 0.8].some((o) => {
        const q = course.main.at(s, o);
        return !blocked(q.x, q.z);
      });
      if (!open) shut++;
    }
    expect(shut).toBe(0);
  });

  it('has the Swoop cutting the zigzag', () => {
    const w = course.swoop!;
    expect(w).toBeTruthy();
    expect(w.to - w.from - w.line.length).toBeGreaterThan(100);
    const a = course.main.at(w.from, 0),
      b = course.main.at(w.to, 0);
    expect(Math.hypot(w.line.points[0].x - a.x, w.line.points[0].z - a.z)).toBeLessThan(1.5);
    const last = w.line.points[w.line.points.length - 1];
    expect(Math.hypot(last.x - b.x, last.z - b.z)).toBeLessThan(1.5);
    for (let s = 0; s < w.line.length; s += 1)
      for (const o of [-0.6, 0, 0.6]) {
        const q = w.line.at(s, o);
        expect(blocked(q.x, q.z), `at ${s} m`).toBe(false);
      }
  });
});

describe('race day', () => {
  it('gives the head starts of the 2026 table', () => {
    const men: [number, number][] = [[6, 25], [74, 25], [80, 25], [73, 24], [7, 21], [67, 17], [8, 16], [9, 13], [50, 6], [53, 6], [33, 2], [26, 1], [32, 1], [20, 0], [23, 0], [25, 0]];
    const women: [number, number][] = [[7, 25], [66, 25], [72, 25], [65, 24], [8, 23], [60, 20], [52, 14], [49, 13], [45, 12], [16, 11], [23, 10], [43, 10], [26, 9], [30, 9], [39, 9]];
    for (const [age, min] of men) expect(headStart('m', age), `man of ${age}`).toBe(min);
    for (const [age, min] of women) expect(headStart('w', age), `woman of ${age}`).toBe(min);
  });

  it('is on summer mornings, alone', () => {
    expect(raceDay('summer', 6, false)).toBe('open');
    expect(raceDay('summer', 10.98, false)).toBe('open');
    expect(raceDay('summer', 5.98, false)).toBe('later');
    expect(raceDay('summer', 11, false)).toBe('later');
    expect(raceDay('summer', 20, false)).toBe('later');
    expect(raceDay('autumn', 8, false)).toBe('season');
    expect(raceDay('winter', 8, false)).toBe('season');
    expect(raceDay('summer', 8, true)).toBe('shared');
  });
});

describe('your legs', () => {
  /** A race with nobody else in it, on the flat. */
  const alone = () => {
    const race = new DipseaRace(course, leg, 'nora', 3);
    race.field.length = 0;
    race.go();
    return race;
  };

  it('empty pushing, and slow you once spent', () => {
    const race = alone();
    let t = 0;
    const fresh = race.effort(1, 0);
    while (race.you.legs > 0 && t < 60) {
      race.tire(dt, true, 0, false);
      t += dt;
    }
    expect(t).toBeGreaterThan(18);
    expect(t).toBeLessThan(26);
    expect(race.effort(1, 0)).toBeLessThan(fresh * 0.9);
  });

  it('come back, and at least twice as fast in a pack', () => {
    const back = (pack: boolean) => {
      const race = alone();
      race.you.legs = 0.2;
      let t = 0;
      while (race.you.legs < 0.8 && t < 200) {
        race.tire(dt, false, 0, pack);
        t += dt;
      }
      return t;
    };
    expect(back(false)).toBeLessThan(45);
    expect(back(true)).toBeLessThan(back(false) / 2);
  });

  it('wobble and stumble pushed down a steep slope, not run steadily', () => {
    const stumbles = (push: boolean) => {
      const race = alone();
      for (let t = 0; t < 5; t += dt) race.balance(dt, push, -0.3);
      return race.events.filter((e) => e.kind === 'stumble').length;
    };
    expect(stumbles(true)).toBeGreaterThan(0);
    expect(stumbles(false)).toBe(0);
  });
});

describe('the field', () => {
  const steady = run('nora', 'steady');

  it('is 150 runners with their own bibs, converging from many head starts', () => {
    const race = new DipseaRace(course, leg, 'cole', 5);
    expect(race.field.length).toBe(dipseaRules.field);
    expect(new Set(race.field.map((r) => r.bib)).size).toBe(dipseaRules.field);
    race.go();
    const home = { x: race.at.x, z: race.at.z };
    for (let t = 0; t < 900 && race.field.filter((r) => r.finished !== null).length < 20; t += dt) race.step(dt, home);
    const first = race.field.filter((r) => r.finished !== null).sort((a, b) => a.finished! - b.finished!).slice(0, 20);
    expect(first.length).toBe(20);
    expect(new Set(first.map((r) => r.minutes)).size).toBeGreaterThanOrEqual(6);
  });

  it('runs in packs, and nobody runs through anybody', () => {
    expect(steady.seen.packed / steady.seen.samples).toBeGreaterThan(1 / 3);
    expect(steady.seen.through / steady.seen.samples).toBeLessThan(0.005);
  });

  it('passes you and is passed', () => {
    expect(steady.race.result).toBeTruthy();
    expect(steady.race.passed).toBeGreaterThanOrEqual(8);
    expect(steady.race.passedBy).toBeGreaterThanOrEqual(3);
  });

  it('takes 5 to 7.5 minutes to the sea, on the trail', () => {
    expect(steady.race.result!.time).toBeGreaterThan(300);
    expect(steady.race.result!.time).toBeLessThan(450);
    expect(steady.worst).toBeLessThan(6);
  });

  it('matches the six runners evenly, and rewards running well', () => {
    const places = (style: Style) => dipseaRunners.map((r) => [1, 2, 3].map((seed) => run(r.id, style, seed).race.result!.place).reduce((a, b) => a + b, 0) / 3);
    const plain = places('steady'),
      good = places('good');
    expect(Math.max(...plain) - Math.min(...plain), `steady: ${plain.map(Math.round).join(' ')}`).toBeLessThanOrEqual(25);
    expect(Math.min(...plain)).toBeGreaterThan(1);
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(plain) - mean(good), `good: ${good.map(Math.round).join(' ')}`).toBeGreaterThanOrEqual(5);
  }, 120_000);
});

describe('passing', () => {
  /** You, with one slower runner `gap` m ahead in your way. */
  const behind = (gap: number, headphones = false) => {
    const race = new DipseaRace(course, leg, 'lena', 2);
    race.go();
    const r = race.field[0];
    race.field.length = 0;
    race.field.push(r);
    Object.assign(r, { s: race.you.s + gap, off: 0, lane: 0, home: 0, ability: 8, v: 8, headphones, finished: null, yieldTime: 0, skittish: false, swoop: false });
    race.resort();
    return { race, r };
  };

  it('a call moves them right', () => {
    const { race, r } = behind(8);
    expect(race.call()).toBe(true);
    for (let t = 0; t < 1; t += dt) race.step(dt, race.at);
    expect(r.off).toBeGreaterThan(0.6);
  });

  it('with headphones in they hear nothing', () => {
    const { race, r } = behind(8, true);
    race.call();
    for (let t = 0; t < 1; t += dt) race.step(dt, race.at);
    expect(Math.abs(r.off)).toBeLessThan(0.6);
    expect(race.events.some((e) => e.kind === 'unheard')).toBe(true);
  });

  it('running into a back stumbles you both', () => {
    const { race, r } = behind(3);
    let hit = false;
    for (let t = 0; t < 8 && !hit; t += dt) {
      const at = race.along(race.you);
      const p = race.lineOf(race.you).at(at + race.pace(dt, true, false, 0, true) * dt, r.off);
      race.step(dt, p);
      hit = race.events.some((e) => e.kind === 'heels');
    }
    expect(hit).toBe(true);
    expect(race.you.stumble).toBeGreaterThan(0);
    expect(r.stumble).toBeGreaterThan(0);
  });
});

describe('medals and saving', () => {
  it('gives medals by place', () => {
    expect([1, 3, 4, 10, 11, 25, 26].map((p) => dipseaMedal(p))).toEqual(['gold', 'gold', 'silver', 'silver', 'bronze', 'bronze', null]);
  });

  it('keeps each runner’s best place, then time, and drops bad saves', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const bests = loadDipseaBests(storage);
    expect(recordDipsea(bests, 'sea', 'nora', { place: 20, time: 350 })).toBe(true);
    expect(recordDipsea(bests, 'sea', 'nora', { place: 22, time: 340 })).toBe(false);
    expect(recordDipsea(bests, 'sea', 'nora', { place: 20, time: 345 })).toBe(true);
    saveDipseaBests(storage, bests);
    expect(loadDipseaBests(storage)).toEqual({ sea: { nora: { place: 20, time: 345 } } });
    data.set(dipseaRules.storageKey, JSON.stringify({ sea: { nora: { place: -1, time: 5 }, nobody: { place: 1, time: 5 }, gus: { place: 4, time: 360 }, cole: 7 }, moon: {} }));
    expect(loadDipseaBests(storage)).toEqual({ sea: { gus: { place: 4, time: 360 } } });
    data.set(dipseaRules.storageKey, '{oops');
    expect(loadDipseaBests(storage)).toEqual({});
  });
});
