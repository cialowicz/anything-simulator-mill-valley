// The Activities tab's list (specs/46-activities-tab.md), on the real map.
import { readFileSync } from 'node:fs';
import { SantaQuest } from '../../src/gameplay/santa';
import { describe, expect, it } from 'vitest';
import { activityAction, switchQuestion } from '../../src/gameplay/activity-action';
import { matchesSearch } from '../../src/gameplay/search';
import { activityIcon, isOneEmoji } from '../../src/gameplay/icons';
import { parseMap, type MapJson, type Place } from '../../src/world/map';
import { layOutParks } from '../../src/world/parks';
import { Forest } from '../../src/world/trees';
import { activityMap } from '../../src/gameplay/activity-map';
import { Activities, activityRules, giverIds, loadActivityProgress } from '../../src/gameplay/activities';
import { activityList, giverRows, progressRows } from '../../src/gameplay/activity-list';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { garageSpots } from '../../src/gameplay/garage';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { actOneOver, characterIds, Story, stepIds, type StepId } from '../../src/gameplay/story';
import { storyMap, townSafeAreas } from '../../src/gameplay/story-map';
import { Simulation } from '../../src/gameplay/simulation';
import { trialCarRules } from '../../src/gameplay/trial-cars';
import { storySpots } from '../../src/world/mesozoic';
import { blackoutRules } from '../../src/gameplay/blackout';
import { testGame } from './helpers';
import { heroIds } from '../../src/gameplay/heroes';
import type { Medal } from '../../src/gameplay/activities';
import type { RescueId } from '../../src/gameplay/rescues';
import { readTerrain } from './map-files';
import { petShops } from '../../src/world/pet-sites';
import { carWashes, washPoint } from '../../src/world/wash-sites';
import { fixedObstacles } from '../../src/world/obstacle-sources';
import { Car, minimumBrake } from '../../src/physics/car';
import { obstacleContact, obstacleSpans } from '../../src/physics/world';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);
const map = activityMap(world, layout);
const pieces = layOutParks(world).pieces;

type Point = { x: number; z: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const angle = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
/** How far `at`'s heading is from pointing at `target`. */
const off = (at: Place, target: Point) => angle(Math.atan2(at.x - target.x, at.z - target.z) - at.yaw);

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

/** A fresh list, with the activities and story behind it. */
function setUp() {
  const activities = new Activities(map, { storage: new Memory() });
  const story = new Story(storyMap(world, layout, garageSpots(world), townSafeAreas(world)), { storage: new Memory() });
  /** Where you are, for the field missions and the nearest photo spot. */
  const you = { x: 0, z: 0 };
  /** The herd's tamed horses, of its three wild ones. */
  const tamed: string[] = [];
  const horses = { tamed: () => tamed.length, total: 3 };
  const sections = activityList({ world, layout, activities, story, objective: () => story.objective({ active: you } as unknown as Simulation).target, plants: forest, pieces, horses });
  const rows = sections.flatMap((s) => s.rows);
  const row = (id: string) => {
    const found = rows.find((r) => r.id === id);
    if (!found) throw new Error(`no row ${id}`);
    return found;
  };
  return { activities, story, sections, rows, row, you, tamed };
}

/** Somewhere a person can be put down: dry, and not inside a building or a tree. */
function standable(p: Point) {
  const y = world.ground(p.x, p.z, 1e4).y;
  return y >= world.waterLevel && !world.solid(p.x, p.z, 0.4, y + 0.2, y + 1.8) && !forest.clutter(p.x, p.z, 0.3);
}

/** No car or bike in the 7 m behind you, where the chase camera looks from. */
function clearBehind(at: Place) {
  return [0, 1, 2, 3, 4, 5, 6, 7].every((d) => {
    const q = { x: at.x + Math.sin(at.yaw) * d, z: at.z + Math.cos(at.yaw) * d };
    return layout.vehicles.every((v) => {
      const s = specs[v.model];
      return s.kind !== 'car' || dist(v, q) > Math.max(s.length, s.width) / 2;
    });
  });
}

/** No car close enough that E would get in it rather than talk. */
const noCarAtHand = (at: Place) => layout.vehicles.every((v) => specs[v.model].kind !== 'car' || dist(v, at) > 4);

/** No wall between you and them. */
function inSight(at: Place, person: Point) {
  const d = dist(at, person);
  for (let s = 0; s < d; s += 0.5) {
    const x = at.x + ((person.x - at.x) * s) / d,
      z = at.z + ((person.z - at.z) * s) / d,
      y = world.ground(x, z, 1e4).y;
    if (world.solid(x, z, 0.1, y + 1, y + 1.7)) return false;
  }
  return true;
}

describe('the activities tab’s rows', () => {
  const { sections, rows, row } = setUp();

  it('lists the sections in order, each saying what it is', () => {
    expect(sections.map((s) => s.title)).toEqual(['Stories', 'Mesozoic Mountain', 'Muir Woods', 'Flight challenges', 'Racing & time trials', 'Outdoors', 'Jobs', 'Around town']);
    for (const s of sections) {
      expect(s.about.length, s.title).toBeGreaterThan(20);
      expect(s.rows.length, s.title).toBeGreaterThan(0);
    }
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it('takes you to the nearest pet store each time you choose Adopt a pet', () => {
    const adopt = row('pet');
    expect(adopt.name).toBe('Adopt a pet');
    expect(adopt.button()).toBe('Go');
    expect(activityIcon(adopt.id, 'town')).toBe('🐾');
    const town = sections.find((s) => s.id === 'town')!.rows;
    expect(town.filter((r) => r.id === 'pet' || r.id.startsWith('pet-'))[0]).toBe(adopt);
    for (const { x, z, yaw } of petShops) {
      expect(adopt.go({ x: x + 250, z: z - 300 })).toEqual({ x, z, yaw });
    }
    // At the midpoint of the first two doors the first store wins the tie.
    const [depot, tam] = petShops;
    const middle = { x: (depot.shop.x + tam.shop.x) / 2, z: (depot.shop.z + tam.shop.z) / 2 };
    expect(adopt.go(middle)).toEqual({ x: depot.x, z: depot.z, yaw: depot.yaw });
  });

  it('fits all four pet stores to existing commercial walls with a clear approach and solid windows', () => {
    const fixed = fixedObstacles(world);
    const shops = rows.filter((r) => r.id.startsWith('pet-'));
    expect(shops.map((r) => r.name)).toEqual(['Depot Pets', 'Tam Valley Pets', 'Strawberry Pets', 'Larkspur Pets']);
    for (const shop of shops) {
      expect(activityIcon(shop.id, 'town')).toBe('🐾');
      const p = shop.go(layout.start)!;
      const store = petShops.find((s) => s.name === shop.name)!;
      const wall = world.buildings.some(
        (b) =>
          b.type === 'commercial' &&
          b.ring.some((a, i) => {
            const q = b.ring[(i + 1) % b.ring.length];
            return a.x === store.a.x && a.z === store.a.z && q.x === store.b.x && q.z === store.b.z && dist(a, q) >= 8;
          }),
      );
      expect(wall, shop.name).toBe(true);
      for (const side of [-2.38, 2.38]) {
        const x = store.shop.x + side * Math.cos(p.yaw) + 0.8 * Math.sin(p.yaw);
        const z = store.shop.z - side * Math.sin(p.yaw) + 0.8 * Math.cos(p.yaw);
        const y = world.ground(x, z, 1e4).y;
        expect(fixed.near(x, z, 0.3).some((o) => obstacleSpans(o, y + 0.2, y + 1.7) && obstacleContact(o, x, z, 0.3))).toBe(true);
      }
      expect(dist(p, store.shop)).toBeLessThanOrEqual(3);
      for (const d of [0, 0.8, 1.8]) {
        const x = p.x - d * Math.sin(p.yaw),
          z = p.z - d * Math.cos(p.yaw);
        const y = world.ground(x, z, 1e4).y;
        expect(fixed.near(x, z, 0.4).some((o) => obstacleSpans(o, y + 0.2, y + 1.7) && obstacleContact(o, x, z, 0.4))).toBe(false);
        expect.soft(world.solid(x, z, 0.6, y + 0.2, y + 2.4), shop.name + ' ' + d).toBeNull();
        expect.soft(forest.clutter(x, z, 0.6), shop.name + ' ' + d).toBe(false);
        expect
          .soft(
            layout.vehicles.some((v) => Math.hypot(v.x - x, v.z - z) < 3),
            shop.name + ' ' + d,
          )
          .toBe(false);
      }
    }
  });

  it('has two clear, driveable lanes at the requested coordinates', () => {
    const fixed = fixedObstacles(world);
    expect(carWashes.map(s => s.name)).toEqual(['Shineology', 'Mill Valley Car Wash']);
    for (const [i, s] of carWashes.entries()) {
      const activity = row('wash-' + i);
      expect(activity.name).toBe(s.name);
      expect(activityIcon(activity.id, 'town')).toBe('🫧');
      const arrival = activity.go(layout.start)!;
      expect(dist(arrival, washPoint(s, -10))).toBeLessThan(5);
      expect(world.buildingNear(arrival.x, arrival.z, 1)).toBe(false);
      const [cx, cz] = [[2804.35, 1835.33], [1899.75, 578.36]][i];
      expect(Math.hypot(s.x - cx, s.z - cz)).toBeLessThan(0.5);
      for (let d = -15; d <= 15; d++) {
        const { x, z } = washPoint(s, d);
        const y = world.ground(x, z, 100).y;
        expect(world.solid(x, z, 2, y+0.15, y+2.4), s.name + d).toBeNull();
        expect(fixed.near(x, z, 2).some(o => obstacleSpans(o, y + 0.15, y + 2.4) && obstacleContact(o, x, z, 2))).toBe(false);
        expect(forest.clutter(x, z, 2), s.name + d).toBe(false);
        expect(layout.vehicles.some(v => Math.hypot(v.x - x, v.z - z) < 4), s.name + d).toBe(false);
        expect(world.ground(x, z, 100).surface).toBe('pavement');
      }
    }
  });

  it('lists the racing shortcuts, road trials and Grandma Dot’s speedboat challenges in order', () => {
    const racing = sections.find(s => s.id === 'trials')!;
    const shortcuts = ['formula', 'laps', 'ridge-sport', 'pit-bike-paddock-1', 'points', 'transporter'];
    expect(racing.rows.map(r => r.id)).toEqual([...shortcuts, ...map.trials.map(t => 'trial-' + t.id), 'dot']);
    expect(row('dot').name).toBe('Speedboat races and sugar run · Grandma Dot');
    expect(row('dot').status()).toBe('0 of 3 medals');
    expect(shortcuts.map(id => row(id).button())).toEqual(['Garage', 'Choose', 'Go', 'Go', 'Go', 'Go']);
  });

  it('takes the driver to the shared cab across Airfield Road without listing a truck in Locations', () => {
    const truck = layout.vehicles.find(v => v.id === 'transporter')!;
    const door = row('transporter').go(layout.start)!;
    expect(dist(door, truck)).toBeLessThan(3);
    expect(off(door, truck)).toBeLessThan(0.5);
    expect(world.ground(door.x, door.z, 1e4).surface).toBe('pavement');
    const [, , a, b] = world.airfield.apron;
    const inset = ((door.x - a.x) * (b.z - a.z) - (door.z - a.z) * (b.x - a.x)) / dist(a, b);
    expect(Math.abs(inset)).toBeGreaterThan(4);
    expect(world.roadAt(door.x, door.z)).toBeFalsy();
    expect(layout.places.map(p => p.name)).not.toContain('18-wheeler');
  });

  it('uses a distinct icon for each racing shortcut', () => {
    expect(activityIcon('formula', 'trials')).toBe('🏎️');
    expect(activityIcon('ridge-sport', 'trials')).toBe('🛣️');
    expect(activityIcon('pit-bike-paddock-1', 'trials')).toBe('🏍️');
    expect(activityIcon('transporter', 'trials')).toBe('🚛');
    expect(activityIcon('dot', 'trials')).toBe('🚤');
  });

  it('gives every row one emoji for what it is (specs/46-activities-tab.md#the-tab)', () => {
    for (const s of sections) for (const r of s.rows) expect(isOneEmoji(activityIcon(r.id, s.id)), r.id).toBe(true);
  });

  it('has a row for everyone who gives an activity, in its section', () => {
    for (const id of giverIds) {
      const section = sections.find((s) => s.rows.some((r) => r.id === id));
      expect(section?.id, id).toBe(giverRows[id].section);
    }
  });

  it('reaches every time trial and flight challenge', () => {
    // The rally stages say so, so that searching for rally finds them.
    for (const t of map.trials) expect(row(`trial-${t.id}`).name).toBe(t.notes ? `${t.name} · Rally stage` : t.name);
    expect(map.trials.filter((t) => t.notes)).toHaveLength(3);
    const instructors = { glider: 'wren', gyro: 'kestrel', jetpack: 'swift', speedboat: 'dot' };
    for (const c of map.courses) expect(row(instructors[c.craft]).button(), c.name).toBe('Go');
  });

  it('shows every kind of saved progress in some row', () => {
    for (const key of Object.keys(loadActivityProgress(undefined)) as (keyof typeof progressRows)[]) {
      const ids = progressRows[key](map);
      expect(ids.length, String(key)).toBeGreaterThan(0);
      for (const id of ids) expect(row(id), `${String(key)}: ${id}`).toBeDefined();
    }
  });

  it('sends the horses and the island to their fast-travel places', () => {
    const place = (name: string) => layout.places.find((p) => p.name === name)!.place;
    expect(row('horses').go({ x: 0, z: 0 })).toEqual(place('Horse Hill Stables'));
    expect(row('hero-hq').go({ x: 0, z: 0 })).toEqual(place('Vindicators Viewtower'));
    expect(row('suit-station').name).toBe('Suit up at Vindicators Viewtower');
    expect(row('suit-station').go({ x: 0, z: 0 })).toEqual(place('Vindicators Viewtower'));
    expect(row('mesozoic').go({ x: 0, z: 0 })).toEqual(place('Mesozoic Mountain Landing'));
    expect(row('field-guide').go({ x: 0, z: 0 })).toEqual(place('Mesozoic Mountain Landing'));
    // Blackout puts you in front of the ranger post, within reach of it.
    const at = row('blackout').go({ x: 0, z: 0 })!;
    expect(dist(at, storySpots.ranger)).toBeLessThan(blackoutRules.reach);
    expect(standable(at)).toBe(true);
    expect(off(at, storySpots.ranger)).toBeLessThan(0.1);
  });
});

describe('the statuses', () => {
  it('say how far you have got, from the start', () => {
    const { row, story } = setUp();
    expect(row('story').status()).toBe('Mission 1 of 9 · Strange Things');
    expect(row('story').button()).toBe('Start');
    expect(row(`trial-${map.trials[0].id}`).status()).toBe('Not raced');
    for (const id of ['wren', 'kestrel', 'swift']) expect(row(id).status(), id).toBe('0 of 3 medals');
    for (const id of ['gio', 'lou', 'dana', 'ruiz', 'ortiz', 'mara', 'jo', 'maya', 'mesozoic', 'blackout', 'field-guide']) expect(row(id).status(), id).toBe('');
    expect(row('horses').status()).toBe('0 of 3 tamed');
    expect(row('acorns').status()).toBe(`0 of ${story.map.acorns.length} found`);
    expect(row('discoveries').status()).toBe(`0 of ${story.map.discoveries.length} · gold paint at 10`);
    // Hidden things to come across: no button straight to them.
    for (const id of ['acorns', 'discoveries']) expect(row(id).button(), id).toBeNull();
    expect(row('photos').status()).toBe(`0 of ${map.photos.length}`);
    expect(row('photos').button()).toBe('Nearest new spot');
  });

  it('follow the saved records', () => {
    const { row, activities, story } = setUp();
    const p = activities.progress;
    p.trials[map.trials[0].id] = { best: 102.34, medal: 'gold' };
    p.trials[map.trials[1].id] = { best: 400, medal: null };
    p.challenges[map.courses.find((c) => c.craft === 'glider')!.id] = { best: 80, medal: 'silver' };
    p.challenges[map.courses.find((c) => c.craft === 'gyro')!.id] = { best: 5, medal: null };
    p.dashRecord = { name: 'Sam', time: 161.9 };
    expect(row('dot').status()).toBe('0 of 3 medals · Dash 2:41.9');
    p.photos.push(map.photos[0].id);
    p.pizzas.delivered = 1;
    p.taxi.runs = 3;
    p.ambulance.runs = 1;
    p.fires.runs = 2;
    p.tours.runs = 1;
    p.drops.runs = 4;
    p.missions.getaway = 2;
    p.missions.escort = 1;
    p.rescues = 2;
    story.progress.step = 'report';
    expect(row(`trial-${map.trials[0].id}`).status()).toBe('Gold · 1:42.3');
    expect(row(`trial-${map.trials[1].id}`).status()).toBe('No medal · 6:40.0');
    expect(row('wren').status()).toBe('1 of 3 medals');
    expect(row('kestrel').status()).toBe('0 of 3 medals');
    expect(row('photos').status()).toBe(`1 of ${map.photos.length}`);
    expect(row('gio').status()).toBe('1 delivered · pizza sign at 15 stars');
    expect(row('lou').status()).toBe('3 fares · taxi sign at 15 stars');
    p.taxi.stars = 40;
    expect(row('lou').status()).toBe('3 fares · checker cab earned');
    expect(row('dana').status()).toBe('1 rescued');
    expect(row('ruiz').status()).toBe('2 put out');
    expect(row('mara').status()).toBe('1 flown');
    expect(row('jo').status()).toBe('4 dropped');
    expect(row('ortiz').status()).toBe('3 won');
    expect(row('maya').status()).toBe('Found 2 times');
    expect(row('story').status()).toBe('Mission 3 of 9 · Report');
  });

  it('count the horses tamed, the acorns found and the places discovered', () => {
    const { row, story, tamed } = setUp();
    tamed.push('juniper', 'sterling');
    story.progress.acorns.push(0, 4, 7);
    story.progress.found.push(...story.map.discoveries.slice(0, 4).map((d) => d.id));
    expect(row('horses').status()).toBe('2 of 3 tamed');
    expect(row('acorns').status()).toBe(`3 of ${story.map.acorns.length} found`);
    expect(row('discoveries').status()).toBe(`4 of ${story.map.discoveries.length} · gold paint at 10`);
    story.progress.found.push(...story.map.discoveries.slice(4, 10).map((d) => d.id));
    expect(row('discoveries').status()).toBe(`10 of ${story.map.discoveries.length} · gold paint earned`);
  });

  it('drop the button once there is nothing left to do', () => {
    const { row, activities, story } = setUp();
    story.progress.step = 'done';
    activities.progress.photos.push(...map.photos.map((p) => p.id));
    expect(row('story').status()).toBe('Finished');
    expect(row('story').button()).toBeNull();
    expect(row('story').go({ x: 0, z: 0 })).toBeNull();
    expect(row('photos').button()).toBeNull();
    expect(row('photos').go({ x: 0, z: 0 })).toBeNull();
  });
  it('wait for the first act before the second, The Tide Things (specs/49-the-tide-things.md#the-journal-and-the-activities-tab)', () => {
    const { row, story } = setUp();
    expect(row('tide').name).toBe('The Tide Things');
    expect(row('tide').status()).toBe('After The Night Things');
    expect(row('tide').button()).toBeNull();
    story.progress.step = 'glow';
    expect(row('story').status()).toBe('Finished');
    expect(row('tide').status()).toBe('Mission 2 of 8 · Glow Watch');
    expect(row('tide').button()).toBe('Continue');
    // Beside Pilot Frank, for his briefing.
    expect(Math.hypot(row('tide').go({ x: 0, z: 0 })!.x - story.map.characters.pilot.x, row('tide').go({ x: 0, z: 0 })!.z - story.map.characters.pilot.z)).toBeLessThan(25);
    story.progress.step = 'homecoming';
    expect(row('tide').status()).toBe('Mission 8 of 8 · Homecoming');
    story.progress.step = 'over';
    expect(row('tide').status()).toBe('Finished');
    expect(row('tide').button()).toBeNull();
    expect(row('tide').go({ x: 0, z: 0 })).toBeNull();
  });
});

describe('the story’s Continue', () => {
  const person: Partial<Record<StepId, (typeof characterIds)[number]>> = { meet: 'mayor', report: 'scientist', gear: 'mechanic', defend: 'coach', source: 'ranger', home: 'mayor', sea: 'scientist', glow: 'pilot', boat: 'mechanic', dive: 'mechanic', mother: 'scientist', homecoming: 'mayor' };

  it('leads beside the person to talk to, or near a field mission’s goal', () => {
    const { row, story, you } = setUp();
    for (const step of stepIds) {
      if (step === 'done') continue;
      story.progress.step = step;
      // The second act has its own row; a mission still to come has nowhere to go yet.
      const r = row(actOneOver(step) ? 'tide' : 'story');
      if (!story.objective({ active: you } as unknown as Simulation).target) {
        expect(r.go(you), step).toBeNull();
        continue;
      }
      const at = r.go(you)!;
      const who = person[step];
      if (who) {
        const c = story.placeOf(who);
        expect(dist(at, c), step).toBeLessThan(25);
        expect(standable(at), step).toBe(true);
        expect(off(at, c), step).toBeLessThan(0.1);
        expect(inSight(at, c), step).toBe(true);
        expect(clearBehind(at), step).toBe(true);
        expect(noCarAtHand(at), step).toBe(true);
      } else {
        const goal = story.objective({ active: you } as unknown as Simulation).target!;
        const nearest = Math.min(...layout.places.map((p) => dist(p.place, goal)));
        expect(dist(at, goal), step).toBeCloseTo(nearest, 3);
      }
    }
  });

  it('takes the slime samples back to Dr. Patel', () => {
    const { row, story, you } = setUp();
    story.progress.step = 'samples';
    story.progress.items.goo = 3;
    expect(dist(row('story').go(you)!, story.map.characters.scientist)).toBeLessThan(25);
  });

  it('can stand beside every story person', () => {
    const { row, story, you } = setUp();
    for (const [step, who] of Object.entries(person)) {
      story.progress.step = step as StepId;
      expect(dist(row(actOneOver(step as StepId) ? 'tide' : 'story').go(you)!, story.map.characters[who]), who).toBeGreaterThan(1.5);
    }
  });
});

describe('the island’s statuses', () => {
  it('show the story’s step and what the field guide has', () => {
    const activities = new Activities(map, { storage: new Memory() });
    const story = new Story(storyMap(world, layout, garageSpots(world), townSafeAreas(world)), { storage: new Memory() });
    const island = { stage: 'off', objective: 'Get to Fort McDowell', apache: false };
    const lines = { guide: ['Triceratops — horns', '??? — not yet seen'], jobs: ['✓ Fed', '· Amber', '· Photos'] };
    const rows = activityList({ world, layout, activities, story, objective: () => null, park: { story: () => island, lines: () => lines } }).flatMap((s) => s.rows);
    const status = (id: string) => rows.find((r) => r.id === id)!.status();
    expect(status('blackout')).toBe('Not started');
    island.stage = 'crossing';
    expect(status('blackout')).toBe('Get to Fort McDowell');
    island.stage = 'done';
    expect(status('blackout')).toBe('Finished · Apache earned');
    expect(status('field-guide')).toBe('1 of 2 dinosaurs · 1 of 3 jobs');
  });
});

describe('where you land', () => {
  const { row, activities, story } = setUp();

  it('names who gives each Fire Season job, and leads to them', () => {
    const { row } = setUp();
    for (const id of ['first-smoke', 'backburn']) {
      expect(row(id).name).toMatch(/ · Captain Hollis$/);
      expect(row(id).go({ x: 0, z: 0 })).toEqual(row('hollis').go({ x: 0, z: 0 }));
    }
    for (const id of ['danger-close', 'burnover', 'red-flag', 'smokejumpers', 'have-the-radio']) {
      expect(row(id).name).toMatch(/ · Air Boss Vega$/);
      expect(row(id).go({ x: 0, z: 0 })).toEqual(row('vega').go({ x: 0, z: 0 }));
    }
  });

  it('has you walk up to them, not someone standing next to them', () => {
    const people = [...giverIds.map((id) => ({ id: id as string, ...map[id] })), ...characterIds.map((id) => ({ id: id as string, ...story.map.characters[id] }))];
    for (const id of giverIds) {
      const person = map[id];
      const at = row(id).go({ x: 0, z: 0 })!;
      const d = dist(at, person);
      // Straight at them: the first one in reach of E is the one you came for.
      for (let s = 0; s <= d; s += 0.25) {
        const q = { x: at.x + ((person.x - at.x) * s) / d, z: at.z + ((person.z - at.z) * s) / d };
        const inReach = people.filter((p) => dist(p, q) <= activityRules.talk).sort((a, b) => dist(a, q) - dist(b, q));
        if (!inReach.length) continue;
        expect(inReach[0].id, id).toBe(id);
        break;
      }
    }
  });

  it('is a few steps from each giver, facing them', () => {
    for (const id of giverIds) {
      const person = map[id];
      const at = row(id).go({ x: 0, z: 0 })!;
      expect(dist(at, person), id).toBeLessThan(25);
      expect(dist(at, person), id).toBeGreaterThan(1.5);
      expect(standable(at), id).toBe(true);
      expect(off(at, person), id).toBeLessThan(0.1);
      expect(inSight(at, person), id).toBe(true);
      expect(clearBehind(at), id).toBe(true);
      expect(noCarAtHand(at), id).toBe(true);
    }
  });

  it('is at each photo spot, facing its subject', () => {
    const taken = activities.progress.photos;
    for (const spot of map.photos) {
      taken.length = 0;
      taken.push(...map.photos.filter((p) => p !== spot).map((p) => p.id));
      const at = row('photos').go({ x: 0, z: 0 })!;
      // Within the photo's reach, but not standing in the camera's tripod.
      expect(dist(at, spot), spot.name).toBeLessThan(25);
      expect(dist(at, spot), spot.name).toBeGreaterThan(2);
      expect(standable(at), spot.name).toBe(true);
      expect(off(at, spot.subject), spot.name).toBeLessThan(0.1);
    }
    taken.length = 0;
  });

  it('is the nearest spot you have not photographed', () => {
    const here = map.photos[0];
    activities.progress.photos.length = 0;
    expect(dist(row('photos').go(here)!, here)).toBeLessThan(25);
    activities.progress.photos.push(here.id);
    const next = Math.min(...map.photos.slice(1).map((p) => dist(p, here)));
    expect(dist(row('photos').go(here)!, here)).toBeLessThan(next + 25);
    expect(dist(row('photos').go(here)!, here)).toBeGreaterThan(1);
    activities.progress.photos.length = 0;
  });

  it('has a car waiting by each time trial’s gate, and you beside it', () => {
    expect(map.trials).toHaveLength(7);
    for (const t of map.trials) {
      const car = layout.vehicles.find((v) => v.id === `trial-${t.id}-car`);
      expect(car, t.name).toBeDefined();
      const d = dist(car!, t.start);
      expect(d, t.name).toBeGreaterThanOrEqual(trialCarRules.min);
      expect(d, t.name).toBeLessThanOrEqual(trialCarRules.max);
      // Off the road, or on a slope with no room there, at the street's side.
      let off = Infinity;
      for (const e of world.edges)
        e.points.slice(1).forEach((b, i) => {
          const a = e.points[i];
          const k = Math.max(0, Math.min(1, ((car!.x - a.x) * (b.x - a.x) + (car!.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1)));
          off = Math.min(off, dist(car!, { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }));
        });
      expect(off, t.name).toBeGreaterThan(1.5);
      // Nothing solid or growing between the car and its gate, and nothing too steep to drive.
      let last = world.ground(car!.x, car!.z, 1e4).y;
      for (let s = 2; s <= d; s += 2) {
        const y = world.ground(car!.x + ((t.start.x - car!.x) * s) / d, car!.z + ((t.start.z - car!.z) * s) / d, 1e4).y;
        expect(Math.abs(y - last), `${t.name} slope at ${s} m`).toBeLessThan(0.5);
        last = y;
      }
      for (let s = 3; s < d; s += 1.5) {
        const x = car!.x + ((t.start.x - car!.x) * s) / d,
          z = car!.z + ((t.start.z - car!.z) * s) / d,
          y = world.ground(x, z, 1e4).y;
        expect(world.solid(x, z, 1, y + 0.3, y + 1.8), `${t.name} ${s} m`).toBeNull();
        expect(forest.clutter(x, z, 1), `${t.name} ${s} m`).toBe(false);
      }
      const entry = row(`trial-${t.id}`);
      expect(entry.vehicle).toBe(car!.id);
      const at = entry.go({ x: 0, z: 0 })!;
      expect(dist(at, car!), t.name).toBeLessThan(4);
      expect(standable(at), t.name).toBe(true);
    }
  });
});

describe('the rally cars at each stage (specs/86-rally-cars.md)', () => {
  const stages = map.trials.filter((t) => t.notes);

  it('wait side by side, facing the start, on level ground clear of everything', () => {
    expect(stages).toHaveLength(3);
    for (const t of stages) {
      const cars = [`trial-${t.id}-car`, `trial-${t.id}-car-2`].map((id) => layout.vehicles.find((v) => v.id === id)!);
      expect(cars.map((c) => c?.model), t.name).toEqual(['grpb', 'wrc']);
      const [b, c] = cars;
      expect(dist(b, c), t.name).toBeGreaterThan(2.8);
      expect(dist(b, c), t.name).toBeLessThan(8);
      expect(angle(b.yaw - c.yaw), t.name).toBeLessThan(0.05);
      for (const car of cars) {
        const d = dist(car, t.start);
        expect(d, t.name).toBeGreaterThanOrEqual(trialCarRules.min);
        expect(d, t.name).toBeLessThanOrEqual(trialCarRules.max);
        expect(off(car, t.start), t.name).toBeLessThan(0.6);
        const y = world.ground(car.x, car.z, 1e4).y;
        expect(world.solid(car.x, car.z, 1.8, y + 0.3, y + 1.6), t.name).toBeNull();
        expect(forest.clutter(car.x, car.z, 2.17), t.name).toBe(false);
        for (const other of layout.vehicles) if (!cars.includes(other as typeof car)) expect(dist(other, car), `${t.name} ${other.id}`).toBeGreaterThan(4.4);
        // Within the length and width of either car, the ground is nearly level.
        const h = [-1.3, 1.3].flatMap((a) => [-0.8, 0.8].map((s) => world.ground(car.x - Math.sin(car.yaw) * a + Math.cos(car.yaw) * s, car.z - Math.cos(car.yaw) * a - Math.sin(car.yaw) * s, 1e4).y));
        expect(Math.max(...h) - Math.min(...h), t.name).toBeLessThan(0.75);
      }
    }
  });

  it('stay put when you get in, with a clear way to the start', () => {
    for (const t of stages)
      for (const id of [`trial-${t.id}-car`, `trial-${t.id}-car-2`]) {
        const spot = layout.vehicles.find((v) => v.id === id)!;
        const car = new Car(specs[spot.model] as CarSpec);
        car.place(world, spot.x, spot.z, spot.yaw);
        car.driven = true;
        car.body.wake();
        for (let i = 0; i < 1200; i++) {
          car.controls = { throttle: 0, brake: minimumBrake, steer: 0, handbrake: false, player: true, playerKeys: true };
          car.step(1 / 120, world);
        }
        expect(dist(car.body.position, spot), `${id} rolled in 10 s`).toBeLessThan(1);
        expect(car.body.up.y, `${id} leans`).toBeGreaterThan(Math.cos((15 * Math.PI) / 180));

        const d = dist(spot, t.start);
        for (let s = 0; s < d; s++) {
          const x = spot.x + ((t.start.x - spot.x) * s) / d, z = spot.z + ((t.start.z - spot.z) * s) / d;
          const { y } = world.ground(x, z, 1e4);
          expect(world.solid(x, z, 1.2, y + 0.2, y + 1.8) || forest.clutter(x, z, 1.2), `${id} blocked ${s} m along`).toBeFalsy();
        }
      }
  });

  it('both come back to their spots when you go there, with you by the GRP-B', () => {
    const { row } = setUp();
    for (const t of stages) {
      const entry = row(`trial-${t.id}`);
      expect([entry.vehicle, ...entry.alongside!]).toEqual([`trial-${t.id}-car`, `trial-${t.id}-car-2`]);
      const [b, c] = [entry.vehicle, ...entry.alongside!].map((id) => layout.vehicles.find((v) => v.id === id)!);
      const at = entry.go({ x: 0, z: 0 })!;
      expect(dist(at, b), t.name).toBeLessThan(4);
      expect(dist(at, b), t.name).toBeLessThan(dist(at, c));
      expect(standable(at), t.name).toBe(true);
    }
  });
});

describe('fast travel', () => {
  it('says whether it went', () => {
    const game = testGame();
    const place = game.layout.places[0].place;
    expect(game.travel(place)).toBe(true);
    game.inMatch = true;
    expect(game.travel(place)).toBe(false);
    game.inMatch = false;
    game.knockedOut = 1;
    expect(game.travel(place)).toBe(false);
  });

  it('brings a parked car back to its spot, but not one you are in or one others share', () => {
    const game = testGame();
    const e = game.vehicles[0];
    const away = () => Math.hypot(e.physics.body.position.x - e.spot.x, e.physics.body.position.z - e.spot.z);
    const drive = () => e.physics.place(game.world, e.spot.x + 40, e.spot.z, 0);
    drive();
    game.bringHome(e.id);
    expect(away()).toBeLessThan(1);
    drive();
    game.mode = e.id;
    game.bringHome(e.id);
    expect(away()).toBeGreaterThan(30);
    game.mode = 'foot';
    game.shared = {} as NonNullable<Simulation['shared']>;
    game.bringHome(e.id);
    expect(away()).toBeGreaterThan(30);
  });

  it('brings the C-130 back for a job even while you stand on its spot, repaired (specs/42-jobs.md)', () => {
    const game = testGame({}, [{ id: 'cargo', model: 'tanker', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    const e = game.entry('cargo')!;
    // Flown off and left 3 km away, knocked about.
    e.physics.place(game.world, 3000, 0, 1);
    e.condition = 40;
    game.travel({ x: 0, z: 25, yaw: 0 });
    game.bringHome('cargo');
    expect(Math.hypot(e.physics.body.position.x - e.spot.x, e.physics.body.position.z - e.spot.z)).toBeLessThan(1);
    expect(e.condition).toBe(100);
  });
});

describe('Outdoors and seasons (specs/69-outdoors-and-seasons.md)', () => {
  const { activities, story } = setUp();
  const june = { x: 3, z: 18, yaw: 1 };
  const birch = { x: 4, z: 9 };
  let occupied = false;
  const sections = activityList({
    world, layout, activities, story, objective: () => null,
    dipsea: { beside: () => june, status: () => 'Best 12th · Nora Quinn' },
    ski: { birch, bests: { a: 91 } }, mtb: { birch, bests: { b: 88 } },
    boatAvailable: () => !occupied,
  });
  const outdoors = sections.find(s => s.id === 'outdoors');
  const row = (id: string) => sections.flatMap(s => s.rows).find(r => r.id === id)!;

  it('lists nine outings once, keeping both sets of bests searchable on Mt. Tam', () => {
    expect(outdoors?.rows.map(r => r.id)).toEqual(['mtb', 'ski', 'skates-bayfront-park', 'skates-blackie-s-pasture', 'snowshoes-pantoll', 'snowshoes-mountain-home', 'sailing', 'horses', 'dipsea']);
    const all = sections.flatMap(s => s.rows.map(r => r.id));
    expect(new Set(all).size).toBe(all.length);
    const results = outdoors!.rows.filter(r => matchesSearch('mt tam', r.name));
    expect(results.map(r => r.status())).toEqual(['0 of 4 gold', '1 of 3 gold']);
    expect(results.filter(r => matchesSearch('winter', activityAction(r, 'summer').status)).map(r => r.id)).toEqual(['ski']);
    expect(row('dipsea').go(birch)).toEqual(june);
    expect(activityAction(row('dipsea'), 'autumn')).toMatchObject({ label: 'Go in Summer', target: 'summer', status: 'Summer · Best 12th · Nora Quinn' });
  });

  it('puts you on the dock within boarding range, leaving an occupied sloop alone', () => {
    const sailing = row('sailing');
    const club = layout.marinas!.findIndex(m => m.name === 'Sausalito Yacht Club');
    expect(sailing.vehicle).toBe(`marina-${club}-sloop`);
    const game = new Simulation(world, layout);
    const at = sailing.go(birch)!;
    expect(world.ground(at.x, at.z, 1e4).y).toBeGreaterThan(world.waterLevel);
    game.travel(at);
    expect(game.nearby()).toBe(sailing.vehicle);
    expect(activityAction(sailing, 'winter').target).toBeUndefined();
    occupied = true;
    expect(activityAction(sailing, 'summer')).toMatchObject({ status: 'Boat in use', label: null });
    occupied = false;
  });

  it('names each required season and only switches when necessary', () => {
    for (const id of ['skates-bayfront-park', 'skates-blackie-s-pasture', 'snowshoes-pantoll', 'snowshoes-mountain-home']) {
      expect(activityAction(row(id), 'summer')).toMatchObject({ label: 'Go in Winter', target: 'winter' });
      expect(activityAction(row(id), 'winter')).toMatchObject({ label: 'Go', status: 'Winter' });
      expect(row(id).go(birch)).not.toBeNull();
    }
    expect(activityAction(row('mtb'), 'winter').label).toBe('Go in Autumn');
    expect(activityAction(row('photos'), 'winter').target).toBeUndefined();
    const fire = row('fire-season');
    expect(activityAction(fire, 'winter')).toMatchObject({ label: 'Start in Summer', target: 'summer' });
    for (const season of ['summer', 'autumn'] as const) expect(activityAction(fire, season).label).toBe('Start');
  });

  it('leaves shared changes to the host with one warning including any affected race and job', () => {
    expect(activityAction(row('ski'), 'summer', 'guest')).toMatchObject({ label: null, status: 'Host must switch to Winter · 1 of 3 gold' });
    expect(activityAction(row('ski'), 'winter', 'guest').label).toBe('Go');
    expect(activityAction(row('ski'), 'summer', 'host').label).toBe('Go in Winter');
    const warning = switchQuestion('winter', 'the taxi shift', true);
    expect(warning).toContain('the taxi shift');
    expect(warning).toContain('Dipsea');
    expect(warning).toContain('Winter for everyone');
    expect(warning.match(/\?/g)).toHaveLength(1);
  });

  // The stories have their own tab (specs/41-menus.md#stories), so their own section and no other.
  it('puts the six stories in their own section, in order, each with a sentence about it', () => {
    const activities = new Activities(map, { storage: new Memory() });
    const story = new Story(storyMap(world, layout, garageSpots(world), townSafeAreas(world)), { storage: new Memory() });
    const santa = new SantaQuest((x, z) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z));
    const sections = activityList({ world, layout, activities, story, objective: () => null, plants: forest, pieces, santa });
    const stories = sections.find((s) => s.id === 'story')!;
    expect(stories.rows.map((r) => r.name)).toEqual(['The Night Things', 'The Tide Things', 'Fire Season', 'Blackout, the island story', 'The Last Clutch', "Santa's rescue · Juniper"]);
    for (const r of stories.rows) expect(r.about?.length ?? 0, r.id).toBeGreaterThan(30);
    const ids = new Set(stories.rows.map((r) => r.id));
    for (const s of sections) if (s.id !== 'story') for (const r of s.rows) expect(ids.has(r.id), r.id).toBe(false);
    // Begun, The Night Things carries on.
    expect(stories.rows[0].button()).toBe('Start');
    story.progress.step = stepIds[1];
    expect(stories.rows[0].button()).toBe('Continue');
  });

  it('list the delivery round, opened by the rescue', () => {
    const activities = new Activities(map, { storage: new Memory() });
    const story = new Story(storyMap(world, layout, garageSpots(world), townSafeAreas(world)), { storage: new Memory() });
    const santa = new SantaQuest((x, z) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z));
    const rows = activityList({ world, layout, activities, story, objective: () => null, plants: forest, pieces, santa }).flatMap((s) => s.rows);
    const row = (id: string) => rows.find((r) => r.id === id)!;
    // Both rows are visible in summer, but delivery stays locked.
    for (const id of ['santa', 'santa-millValley']) {
      expect(activityAction(row(id), 'summer').status).toContain('Winter');
      expect(row(id).season).toBe('winter');
    }
    // The other rounds are gone.
    expect(rows.find((r) => r.id === 'santa-bay')).toBeUndefined();
    activities.season = 'winter';
    expect(activityAction(row('santa'), 'summer').label).toBe('Go in Winter');
    expect(activityAction(row('santa-millValley'), 'summer').label).toBeNull();
    expect(row('santa').button()).toBe('Go');
    // Locked, the round has no button: Go led to a Santa with nothing to offer.
    expect(row('santa-millValley').status()).toBe("After Santa's rescue");
    expect(row('santa-millValley').button()).toBeNull();
    santa.progress.step = 'runners';
    expect(row('santa').status()).toBe('Meet Hal on the road below the crash');
    santa.progress.step = 'ready';
    expect(row('santa-millValley').status()).toBe('Not flown');
    expect(row('santa-millValley').button()).toBe('Go');
    santa.progress.bests.millValley = 74;
    expect(row('santa-millValley').status()).toBe('Best 74 · silver');
    // Looking up the destination before confirming must leave Santa alone.
    santa.away = true;
    expect(row('santa-millValley').go({ x: 0, z: 0 })).not.toBeNull();
    expect(santa.away).toBe(true);
    row('santa-millValley').onArrive!();
    expect(santa.away).toBe(false);
  });
});

describe('the Muir Woods section (specs/55-muir-woods.md#the-activities-tab-and-the-journal)', () => {
  it('lists the timed run with Ash and the free ride, taking you to Ash and to the launch deck facing the first post', () => {
    const { sections, row, activities } = setUp();
    const woods = sections.find((s) => s.id === 'woods')!;
    expect(woods.rows.map((r) => r.name)).toEqual(['Canopy Line (timed) · Ranger Ash', 'Ride the Canopy Line', 'Salmon count · Ranger Ash', 'Lost hiker · Ranger Ash']);
    expect(row('ash').status()).toBe('Not ridden');
    activities.progress.canopy = { best: 93, medal: 'gold', time: 161.3 };
    expect(row('ash').status()).toBe('Gold · 2:41.3');
    const ash = row('ash').go({ x: 0, z: 0 })!;
    expect(dist(ash, map.ash)).toBeLessThan(6);
    const c = map.canopy!;
    const ride = row('canopy-ride').go({ x: 0, z: 0 })!;
    expect(ride).toMatchObject({ x: c.launch.x, z: c.launch.z, yaw: c.launch.yaw });
    expect(world.ground(ride.x, ride.z, 1e4).y).toBeCloseTo(c.launch.y, 5);
  });

  it('lists the Last Clutch with how it stands and no button (specs/55-muir-woods.md#the-last-clutch)', () => {
    const { row, story } = setUp();
    const r = row('last-clutch');
    expect(r.name).toBe('The Last Clutch');
    expect(r.button()).toBeNull();
    story.progress.step = 'glow';
    expect(r.status()).toBe('After Tide Pools');
    story.progress.step = 'boat';
    expect(r.status()).toBe('A glow up Redwood Creek, at night');
    story.progress.clutch = true;
    expect(r.status()).toBe('Smashed');
  });

  it("lists Ash's salmon count with a winter action, and the lost hiker always, both taking you to Ash", () => {
    const { row, activities } = setUp();
    const salmon = row('salmon'),
      lost = row('lost-hiker');
    expect(salmon.season).toBe('winter');
    activities.season = 'summer';
    expect(activityAction(salmon, activities.season).label).toBe('Go in Winter');
    activities.season = 'winter';
    expect(activityAction(salmon, activities.season).label).toBe('Go');
    expect(lost.season).toBeUndefined();
    expect(salmon.status()).toBe('');
    activities.progress.salmon = { counts: 2, fish: 13, stars: 3 };
    expect(salmon.status()).toBe('2 counts · 13 fish');
    expect(lost.status()).toBe('');
    activities.progress.hikers = { found: 1, stars: 2 };
    expect(lost.status()).toBe('1 hiker found');
    for (const r of [salmon, lost]) expect(dist(r.go({ x: 0, z: 0 })!, map.ash)).toBeLessThan(6);
  });
});

describe('the Hero rescues section (specs/57-rescues.md#the-activities-tab-and-the-journal)', () => {
  const setUpRescues = () => {
    const activities = new Activities(map, { storage: new Memory() });
    const story = new Story(storyMap(world, layout, garageSpots(world), townSafeAreas(world)), { storage: new Memory() });
    const best: Partial<Record<RescueId, Medal>> = {};
    const arrived: string[] = [];
    const rescues = { best: (id: RescueId) => best[id] ?? null, built: ['capsized', 'quake'] as RescueId[], arrive: () => arrived.push('room') };
    const sections = activityList({ world, layout, activities, story, objective: () => null, plants: forest, pieces, rescues });
    return { sections, best, arrived };
  };

  it('lists a row for each hero after Around town, sending you to the tower', () => {
    const { sections, arrived } = setUpRescues();
    expect(sections.map((s) => s.id).slice(-2)).toEqual(['town', 'heroes']);
    const heroes = sections.find((s) => s.id === 'heroes')!;
    expect(heroes.title).toBe('Hero rescues');
    expect(heroes.rows.map((r) => r.id)).toEqual(heroIds.map((h) => `rescues-${h}`));
    const place = layout.places.find((p) => p.name === 'Vindicators Viewtower')!.place;
    const steel = heroes.rows.find((r) => r.id === 'rescues-steelsuit')!;
    expect(steel.name).toBe('Steelsuit');
    expect(steel.go({ x: 0, z: 0 })).toEqual(place);
    expect(steel.button()).not.toBeNull();
    // Fast travel lands on the forecourt; arriving takes you up to the Mission Room's door.
    steel.onArrive?.();
    expect(arrived).toEqual(['room']);
  });

  it('counts medals won, and says a hero with none built yet is coming soon', () => {
    const { sections, best } = setUpRescues();
    const rows = sections.find((s) => s.id === 'heroes')!.rows;
    const of = (h: string) => rows.find((r) => r.id === `rescues-${h}`)!;
    expect(of('steelsuit').status()).toBe('1 rescue · no medals yet');
    best.capsized = 'gold';
    expect(of('steelsuit').status()).toBe('1 of 1 won · 1 gold');
    expect(of('webshot').status()).toBe('Coming soon');
    expect(of('webshot').button()).toBeNull();
  });
});
