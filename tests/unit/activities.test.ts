import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { activityMap, medalRules, referenceTime, trialPlan } from '../../src/gameplay/activity-map';
import { Activities, loadActivityProgress, type ActivityHost } from '../../src/gameplay/activities';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readFileSync('public/data/mill-valley.bin');
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const map = activityMap(world);

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

/** A stand-in for the game: where you are, what you're in, the clock and the messages. */
class Host implements ActivityHost {
  mode = 'foot';
  time = 0;
  helpless = false;
  car: object | undefined = undefined;
  plane: object | undefined = undefined;
  active = { x: 0, z: 0, yaw: 0, speed: 0 };
  messages: string[] = [];
  message(text: string) {
    this.messages.push(text);
  }
  at(p: { x: number; z: number }, speed = 0) {
    this.active = { ...this.active, x: p.x, z: p.z, speed };
  }
  drive() {
    this.mode = 'maluch';
    this.car = {};
  }
  walk() {
    this.mode = 'foot';
    this.car = undefined;
  }
}

function run(a: Activities, host: Host, seconds: number, dt = 0.1) {
  for (let t = 0; t < seconds; t += dt) {
    host.time += dt;
    a.step(dt, host);
  }
}

describe('time trial routes', () => {
  it('builds all four along their real roads', () => {
    expect(map.trials.map((t) => t.id)).toEqual(trialPlan.map((p) => p.id));
    for (const t of map.trials) {
      expect(t.length, t.name).toBeGreaterThan(1200);
      for (let i = 1; i < t.points.length; i++) expect(dist(t.points[i - 1], t.points[i])).toBeLessThan(400);
      const road = world.roadAt(t.start.x, t.start.z);
      expect(road?.name, t.name).toBe(t.road);
      for (let k = 1; k < t.gates.length; k++) {
        const along = t.length / t.gates.length;
        expect(along).toBeGreaterThan(200);
        expect(along).toBeLessThanOrEqual(medalRules.gateSpacing + 1e-6);
      }
      expect(dist(t.gates[t.gates.length - 1], t.points[t.points.length - 1])).toBeLessThan(1);
    }
  });

  it('starts the climbs at their lowest end', () => {
    for (const t of map.trials.filter((t) => t.id !== 'miller')) {
      const start = world.terrain.heightAt(t.start.x, t.start.z);
      const finish = world.terrain.heightAt(t.gates[t.gates.length - 1].x, t.gates[t.gates.length - 1].z);
      expect(finish, t.name).toBeGreaterThan(start + 20);
    }
  });
});

describe('medal times', () => {
  it('times a straight kilometer at full speed after accelerating', () => {
    const straight = [
      { x: 0, z: 0 },
      { x: 1000, z: 0 },
    ];
    const expected = 1000 / medalRules.paved + medalRules.paved / (2 * medalRules.accel);
    expect(referenceTime(straight)).toBeCloseTo(expected, 0);
  });

  it('slows for a tight bend', () => {
    const bend: { x: number; z: number }[] = [];
    for (let x = 0; x <= 500; x += 10) bend.push({ x, z: 0 });
    for (let a = 0; a <= Math.PI; a += 0.1) bend.push({ x: 500 + Math.sin(a) * 20, z: 20 - Math.cos(a) * 20 });
    for (let x = 500; x >= 0; x -= 10) bend.push({ x, z: 40 });
    const length = 1000 + Math.PI * 20;
    expect(referenceTime(bend)).toBeGreaterThan(length / medalRules.paved + 6);
  });

  it('orders the medals and keeps bronze within reach', () => {
    for (const t of map.trials) {
      expect(t.gold).toBeLessThan(t.silver);
      expect(t.silver).toBeLessThan(t.bronze);
      expect(t.length / t.bronze, t.name).toBeLessThan(20);
      expect(t.length / t.gold, t.name).toBeGreaterThan(5);
    }
  });
});

describe('a time trial run', () => {
  const trial = map.trials[0];

  it('starts after a stop in the gate, takes gates in order and saves the medal', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    host.drive();
    // Parked in the gate: nothing until you've driven in from outside.
    host.at(trial.start);
    run(a, host, 2);
    expect(a.running).toBeNull();
    host.at({ x: trial.start.x + 40, z: trial.start.z }, 10);
    run(a, host, 0.2);
    host.at(trial.start);
    run(a, host, 1.5);
    expect(a.running?.kind).toBe('trial');
    run(a, host, 3.5);
    expect(host.messages).toContain('Go!');
    // The second gate first doesn't count.
    host.at(trial.gates[1], 20);
    run(a, host, 0.2);
    expect(a.objective(host)!.text).toContain(`1 / ${trial.gates.length}`);
    const per = (trial.gold * 0.9) / trial.gates.length;
    for (const g of trial.gates) {
      run(a, host, per);
      host.at(g, 20);
      run(a, host, 0.1);
    }
    expect(a.running).toBeNull();
    const saved = loadActivityProgress(storage);
    expect(saved.trials[trial.id].medal).toBe('gold');
    expect(saved.trials[trial.id].best).toBeLessThan(trial.gold);
  });

  it('shows (and makes solid) the start gates while free, then only the gate ahead', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    host.drive();
    expect(a.shownGates(host).map((g) => g.key)).toEqual(map.trials.map((t) => `${t.id}:start`));
    host.plane = {};
    expect(a.shownGates(host)).toEqual([]);
    host.plane = undefined;
    host.at({ x: trial.start.x + 40, z: trial.start.z }, 10);
    run(a, host, 0.2);
    host.at(trial.start);
    run(a, host, 1.5);
    expect(a.shownGates(host).map((g) => g.key)).toEqual([`${trial.id}:start`]);
    run(a, host, 3.5);
    expect(a.shownGates(host)).toMatchObject([{ key: `${trial.id}:0`, x: trial.gates[0].x, z: trial.gates[0].z }]);
  });

  it('is abandoned when you get out', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    host.drive();
    host.at({ x: trial.start.x + 40, z: trial.start.z }, 10);
    run(a, host, 0.2);
    host.at(trial.start);
    run(a, host, 5);
    expect(a.running?.kind).toBe('trial');
    host.walk();
    run(a, host, 0.2);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /abandoned/i.test(m))).toBe(true);
  });
});

describe('the lost dog', () => {
  it('starts with Maya, hides Biscuit in the search circle, barks the way, and counts the rescue', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    host.at({ x: map.maya.x + 1, z: map.maya.z });
    expect(a.talkable(host)?.id).toBe('maya');
    a.finishTalk('maya', host, true);
    const dog = a.dog!;
    expect(dog).toBeDefined();
    const circle = a.objective(host)!.target!;
    expect(dist(circle, dog)).toBeLessThan(45 + 1e-6);
    expect(dist(circle, dog)).toBeGreaterThan(1);
    // Standing due west of him: the bark comes from the east.
    host.at({ x: dog.x - 200, z: dog.z });
    run(a, host, 9);
    expect(host.messages.some((m) => /east/.test(m) && !/west/.test(m))).toBe(true);
    host.at({ x: dog.x + 1, z: dog.z });
    run(a, host, 0.2);
    expect(host.messages).toContain('You found Biscuit! Bring him back to Maya.');
    // He follows you back.
    host.at({ x: dog.x + 30, z: dog.z });
    run(a, host, 6);
    expect(dist(a.dog!, host.active)).toBeLessThan(3);
    host.at(map.maya);
    run(a, host, 0.5);
    expect(a.running).toBeNull();
    expect(loadActivityProgress(storage).rescues).toBe(1);
  });
});

describe('pizza deliveries', () => {
  it('sends you to houses nearby, rewards a quick delivery, and ends when a pizza goes cold', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    host.at({ x: map.gio.x + 1, z: map.gio.z });
    expect(a.talkable(host)?.id).toBe('gio');
    a.finishTalk('gio', host, true);
    const first = a.objective(host)!.target!;
    expect(dist(first, host.active)).toBeGreaterThan(400);
    expect(dist(first, host.active)).toBeLessThan(1800);
    expect(world.streetNear(first.x, first.z, 1)).toBeDefined();
    host.drive();
    run(a, host, 5);
    host.at(first, 1);
    run(a, host, 0.2);
    expect(host.messages.some((m) => /3 stars/.test(m))).toBe(true);
    // The next order: let it go cold.
    run(a, host, 400);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /cold/.test(m))).toBe(true);
    const saved = loadActivityProgress(storage).pizzas;
    expect(saved).toMatchObject({ delivered: 1, stars: 3, bestShift: 1 });
  });
});

describe('photo spots', () => {
  it('has spots at the peaks and viewpoints, each with a subject in view', () => {
    expect(map.photos.length).toBeGreaterThan(5);
    expect(map.photos.some((p) => /Tamalpais/.test(p.name))).toBe(true);
    for (const p of map.photos) expect(dist(p, p.subject)).toBeGreaterThanOrEqual(600);
  });

  it('takes a photo facing the subject and hints when facing away', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    const spot = map.photos[0];
    host.at(spot);
    const toward = { x: spot.subject.x - spot.x, z: spot.subject.z - spot.z };
    const l = Math.hypot(toward.x, toward.z);
    expect(a.snap(host, { x: spot.x, z: spot.z, dx: -toward.x / l, dz: -toward.z / l })).toBeNull();
    expect(host.messages.at(-1)).toContain(`Turn toward ${spot.subject.name}`);
    expect(a.snap(host, { x: spot.x, z: spot.z, dx: toward.x / l, dz: toward.z / l })?.id).toBe(spot.id);
    expect(loadActivityProgress(storage).photos).toEqual([spot.id]);
  });
});

describe('saved activities', () => {
  it('loads back and drops bad data without losing the rest', () => {
    const storage = new Memory();
    storage.setItem(
      'anything-simulator.activities.v1',
      JSON.stringify({
        trials: { miller: { best: 101.5, medal: 'gold' }, nowhere: { best: 50, medal: 'gold' }, panoramic: { best: -3, medal: 'silver' } },
        rescues: 2.5,
        pizzas: { delivered: 4, stars: 9, bestShift: 3 },
        photos: [map.photos[0].id, 'the-moon'],
      }),
    );
    const p = new Activities(map, { storage }).progress;
    expect(p.trials).toEqual({ miller: { best: 101.5, medal: 'gold' } });
    expect(p.rescues).toBe(0);
    expect(p.pizzas).toEqual({ delivered: 4, stars: 9, bestShift: 3 });
    expect(p.photos).toEqual([map.photos[0].id]);
  });
});
