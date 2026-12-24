import type { Blaze, RedFlag } from '../../src/gameplay/red-flag';
import type { HaveTheRadio } from '../../src/gameplay/have-the-radio';
import type { Backburn } from '../../src/gameplay/backburn';
import { postFor, type FirstSmoke } from '../../src/gameplay/first-smoke';
import type { Lookout } from '../../src/world/lookout';
import { jumpPoint, type Smokejumpers } from '../../src/gameplay/smokejumpers';
import { readFileSync } from 'node:fs';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { activityMap, medalRules, referenceTime, trialPlan } from '../../src/gameplay/activity-map';
import { stagePlan } from '../../src/gameplay/rally';
import { challengeRules } from '../../src/gameplay/challenges';
import { Activities, activityRules, clockTime, giverIds, loadActivityProgress, type ActivityHost, type GiverId } from '../../src/gameplay/activities';
import { namesKeys, touchSpeech } from '../../src/controls/touch-layout';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Fires } from '../../src/gameplay/fires';
import { wildfireRules } from '../../src/gameplay/wildfire';
import { wildGround } from '../../src/gameplay/wildfire-map';
import { throckmortonStation } from '../../src/gameplay/fire-stations';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';
import { driveRoute } from './route-bot';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const layout = millValleyLayout(world);
const map = activityMap(world, layout);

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
  cut: ((title: string, quick?: boolean) => void) | undefined = undefined;
  carLength: number | undefined = undefined;
  needsTow = false;
  active = { x: 0, z: 0, yaw: 0, speed: 0 };
  messages: string[] = [];
  message(text: string) {
    this.messages.push(text);
  }
  placed: { x: number; z: number; yaw: number }[] = [];
  seats: number | undefined = undefined;
  aircraft: ActivityHost['aircraft'] = undefined;
  wantedStars = 0;
  wind = { x: 0, z: 0 };
  /** Vehicles asked back to their spots, in order. */
  broughtHome: string[] = [];
  bringHome(id: string) {
    this.broughtHome.push(id);
  }
  groundAt(_x: number, _z: number) {
    return 0;
  }
  /** Flying `model` at (x, z), `agl` m up, moving at (vx, vz), ramp open 0–1. */
  fly(model: string, p: { x: number; z: number }, agl: number, o: { vx?: number; vz?: number; ramp?: number; seaplane?: boolean; afloat?: boolean } = {}) {
    this.mode = model;
    this.car = undefined;
    this.plane = {};
    this.active = { x: p.x, z: p.z, yaw: 0, speed: Math.hypot(o.vx ?? 0, o.vz ?? 0) };
    this.aircraft = { model, seaplane: o.seaplane ?? false, seats: 3, airborne: agl > 1, afloat: o.afloat ?? false, y: agl, agl, vx: o.vx ?? 0, vz: o.vz ?? 0, ramp: o.ramp ?? 0 };
  }
  placeVehicle(x: number, z: number, yaw: number) {
    if (!this.car || this.plane) return false;
    this.placed.push({ x, z, yaw });
    this.active = { x, z, yaw, speed: 0 };
    return true;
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
  // The rally stages after them have their own (rally.test.ts).
  const trials = map.trials.slice(0, trialPlan.length);

  it('builds all four along their real roads', () => {
    expect(map.trials.map((t) => t.id)).toEqual([...trialPlan, ...stagePlan].map((p) => p.id));
    for (const t of trials) {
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
    for (const t of trials.filter((t) => t.id !== 'miller')) {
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
      expect(t.length / t.bronze, t.name).toBeLessThan(26);
      expect(t.length / t.gold, t.name).toBeGreaterThan(5);
    }
  });

  // The medals predated the cars' real speeds and flick handling: 31 mph on average took gold.
  it('gives gold for driving briskly in the car waiting there, not for a careful run in a Maluch, which still takes a medal', () => {
    for (const t of map.trials.slice(0, 4)) {
      const waiting = layout.vehicles.find((c) => c.id === `trial-${t.id}-car`)!;
      const brisk = driveRoute(world, t.points, specs[waiting.model] as CarSpec, t.bronze, { lateral: 8, most: 45 });
      expect(brisk, t.name).toBeLessThan(t.gold);
      const maluch = driveRoute(world, t.points, specs.maluch as CarSpec, t.bronze);
      expect(maluch, t.name).toBeGreaterThan(t.gold);
      expect(maluch, t.name).toBeLessThan(t.bronze);
    }
  }, 60_000);

  it('keeps a medal won before the times got harder', () => {
    const storage = new Memory();
    storage.setItem(activityRules.storageKey, JSON.stringify({ trials: { miller: { best: 101.5, medal: 'gold' } } }));
    expect(loadActivityProgress(storage, map).trials.miller).toEqual({ best: 101.5, medal: 'gold' });
  });
});

describe('a time on the clock', () => {
  it('rounds to the tenth it shows, carrying into the seconds and minutes', () => {
    expect([0, 9.94, 9.97, 59.97, 61.25, 600].map(clockTime)).toEqual(['0:00.0', '0:09.9', '0:10.0', '1:00.0', '1:01.3', '10:00.0']);
  });
});

describe('a time trial run', () => {
  const trial = map.trials[0];

  it('is not for the team truck, on foot, in an aircraft, or in a wreck', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    host.at(trial.start);
    expect(a.raceOffer(host)).toBeNull();
    host.drive();
    expect(a.raceOffer(host)).toBe(trial.name);
    host.car = { trailer: {} };
    expect(a.raceOffer(host)).toBeNull();
    host.drive();
    host.needsTow = true;
    expect(a.raceOffer(host)).toBeNull();
    expect(a.race(host)).toBe(false);
    host.needsTow = false;
    host.plane = {};
    expect(a.raceOffer(host)).toBeNull();
    host.plane = undefined;
    host.at({ x: trial.start.x + 40, z: trial.start.z });
    expect(a.raceOffer(host)).toBeNull();
    expect(a.running).toBeNull();
  });

  it('starts on E in the gate, not by stopping there, and takes gates in order and saves the medal', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    host.drive();
    host.at(trial.start);
    run(a, host, 5);
    expect(a.running).toBeNull();
    // Rolling through will do.
    host.at(trial.start, 12);
    expect(a.race(host)).toBe(true);
    expect(a.running?.kind).toBe('trial');
    expect(a.raceOffer(host)).toBeNull();
    run(a, host, 4.4);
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

  it('won’t start, or start again, with the police after you', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    let cleared = 0;
    a.clearRoad = () => cleared++;
    host.drive();
    host.at(trial.start);
    host.wantedStars = 1;
    expect(a.race(host)).toBe(false);
    expect(a.running).toBeNull();
    expect(cleared).toBe(0);
    expect(host.placed).toHaveLength(0);
    expect(host.messages).toEqual(['Not with the police after you']);
    host.wantedStars = 0;
    expect(a.race(host)).toBe(true);
    a.quit(host, 'Ended');
    host.wantedStars = 1;
    expect(a.retry(host)).toBe(false);
    expect(a.running).toBeNull();
  });

  it('dips to black, clears the road, waits behind the line and counts 3, 2, 1', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    const did: string[] = [];
    a.clearRoad = (t) => did.push(`clear ${t.id}`);
    host.cut = (title, quick) => did.push(`cut ${title} ${quick}`);
    host.carLength = 4;
    host.drive();
    host.at(trial.start, 3);
    a.race(host);
    expect(did).toEqual([`clear ${trial.id}`, `cut ${trial.name} true`]);
    // The nose a meter short of the line, facing down the road.
    const at = host.placed[0], s = trial.start;
    expect((at.x - s.x) * s.dx + (at.z - s.z) * s.dz).toBeCloseTo(-3, 5);
    expect(-Math.sin(at.yaw) * s.dx - Math.cos(at.yaw) * s.dz).toBeCloseTo(1, 5);
    // Dark, then the count; held on the line all the while.
    expect(a.countdown).toBe(0);
    const seen: number[] = [];
    while (a.onGrid) {
      if (a.countdown && seen.at(-1) !== a.countdown) seen.push(a.countdown);
      run(a, host, 0.05, 0.05);
    }
    expect(seen).toEqual([3, 2, 1]);
    expect(a.racing).toBe(trial);
    a.quit(host);
    expect(a.racing).toBeNull();
  });

  it('shows (and makes solid) the start gates while free, then only the gate ahead', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    host.drive();
    expect(a.shownGates(host).map((g) => g.key)).toEqual(map.trials.map((t) => `${t.id}:start`));
    host.plane = {};
    expect(a.shownGates(host)).toEqual([]);
    host.plane = undefined;
    host.at(trial.start);
    a.race(host);
    expect(a.shownGates(host).map((g) => g.key)).toEqual([`${trial.id}:start`]);
    run(a, host, 4.4);
    expect(a.shownGates(host)).toMatchObject([{ key: `${trial.id}:0`, x: trial.gates[0].x, z: trial.gates[0].z }]);
  });

  it('is abandoned when you get out', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    host.drive();
    host.at(trial.start);
    a.race(host);
    run(a, host, 5);
    expect(a.running?.kind).toBe('trial');
    host.walk();
    run(a, host, 0.2);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /abandoned/i.test(m))).toBe(true);
  });
});

/** Drives into the trial's start gate, presses E, and waits out the dark and the countdown. */
function startTrial(a: Activities, host: Host, trial = map.trials[0]) {
  host.drive();
  host.at(trial.start);
  a.race(host);
  run(a, host, 4.2);
  expect(a.running).toMatchObject({ kind: 'trial', phase: 'run' });
}

/** Runs the clock to `clock` s into the run, then takes gate `i`. */
function gateAt(a: Activities, host: Host, i: number, clock: number, trial = map.trials[0]) {
  const r = () => a.running as Extract<Activities['running'], { kind: 'trial' }>;
  while (r().clock + 0.05 < clock) a.step(0.05, host);
  a.step(clock - r().clock, host);
  host.at(trial.gates[i], 20);
  a.step(0.001, host);
}

/** Takes every gate, `gap` s apart. */
function race(a: Activities, host: Host, gap: number, trial = map.trials[0]) {
  trial.gates.forEach((_, i) => gateAt(a, host, i, gap * (i + 1), trial));
}

describe('splits against your best run', () => {
  const trial = map.trials[0];
  const n = trial.gates.length;

  it('saves the best run\'s checkpoint times and compares the next run with them', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    startTrial(a, host);
    // No best yet: plain checkpoint times.
    race(a, host, 20);
    expect(host.messages.filter((m) => /Checkpoint/.test(m)).every((m) => !/best/.test(m))).toBe(true);
    const first = loadActivityProgress(storage, map).trials[trial.id];
    expect(first.splits).toHaveLength(n);
    expect(first.splits![0]).toBeCloseTo(20, 1);
    expect(first.splits![n - 1]).toBeCloseTo(first.best, 5);
    for (let i = 1; i < n; i++) expect(first.splits![i]).toBeGreaterThan(first.splits![i - 1]);

    // 1.2 s faster to the first gate, then 2.3 s slower to the second.
    host.messages = [];
    expect(a.retry(host)).toBe(true);
    run(a, host, 3);
    gateAt(a, host, 0, 18.8);
    expect(host.messages.at(-1)).toBe(`Checkpoint 1 / ${n} · 0:18.8 · 1.2 s ahead of your best`);
    expect(a.objective(host)!.text).toMatch(/ · 1\.2 s ahead$/);
    gateAt(a, host, 1, 42.3);
    expect(host.messages.at(-1)).toBe(`Checkpoint 2 / ${n} · 0:42.3 · 2.3 s behind your best`);
    // Finish slower overall: the old best and its splits stay.
    for (let i = 2; i < n; i++) gateAt(a, host, i, 42.3 + (i - 1) * 20);
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toMatch(/ 2\.3 s off your best\. · Delete to race again$/);
    expect(loadActivityProgress(storage, map).trials[trial.id]).toEqual(first);

    // A faster run replaces both.
    a.retry(host);
    run(a, host, 3);
    host.messages = [];
    race(a, host, 19);
    expect(host.messages.filter((m) => /ahead of your best/.test(m))).toHaveLength(n - 1);
    expect(host.messages.at(-1)).toMatch(new RegExp(`New record, ${(n * 1).toFixed(1)} s faster! · Delete to race again$`));
    const second = loadActivityProgress(storage, map).trials[trial.id];
    expect(second.best).toBeCloseTo(first.best - n, 1);
    expect(second.splits![0]).toBeCloseTo(19, 1);
  });

  it('says level within 0.05 s', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    startTrial(a, host);
    race(a, host, 20);
    a.retry(host);
    run(a, host, 3);
    host.messages = [];
    gateAt(a, host, 0, 20.03);
    expect(host.messages.at(-1)).toMatch(/level with your best$/);
    expect(a.objective(host)!.text).toMatch(/ · level$/);
  });
});

describe('racing again', () => {
  const trial = map.trials[0];
  const yaw = Math.atan2(-trial.start.dx, -trial.start.dz);
  /** A meter behind the line, for a stand-in of no length. */
  const behind = { x: trial.start.x - trial.start.dx, z: trial.start.z - trial.start.dz };

  it('after a finish, Delete puts you stopped in the start gate facing the route and counts down', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    startTrial(a, host);
    race(a, host, 15);
    expect(a.running).toBeNull();
    expect(a.canRetry(host)).toBe(true);
    run(a, host, 10);
    expect(a.retry(host)).toBe(true);
    expect(host.placed.at(-1)).toEqual({ ...behind, yaw });
    // The road opened again as the race ended, so it's cleared in the dark, as E does it.
    expect(a.running).toMatchObject({ kind: 'trial', trial: 0, phase: 'countdown', clock: -0.9 });
    expect(host.messages.at(-1)).toBe(`${trial.name}! Get ready…`);
    run(a, host, 4.2);
    expect(host.messages).toContain('Go!');
    expect(a.running).toMatchObject({ phase: 'run', next: 0 });
  });

  it('restarts a run in progress', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    startTrial(a, host);
    gateAt(a, host, 0, 20);
    expect(a.running).toMatchObject({ next: 1 });
    host.at(trial.gates[1], 25);
    host.messages = [];
    expect(a.retry(host)).toBe(true);
    expect(a.running).toMatchObject({ kind: 'trial', phase: 'countdown', next: 0, clock: 0 });
    expect(host.messages.some((m) => /abandoned/i.test(m))).toBe(false);
    expect(host.active).toMatchObject({ ...behind, speed: 0 });
  });

  it('leaves Delete to tow a wrecked or flooded car home, and offers the race again once it is', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    startTrial(a, host);
    gateAt(a, host, 0, 20);
    host.needsTow = true;
    expect(a.canRetry(host)).toBe(false);
    expect(a.retry(host)).toBe(false);
    host.needsTow = false;
    expect(a.canRetry(host)).toBe(true);
  });

  it('is offered after an abandoned run too, but not on foot, after 30 s, or once something else starts', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    expect(a.canRetry(host)).toBe(false);
    host.drive();
    expect(a.retry(host)).toBe(false);
    startTrial(a, host);
    a.quit(host, 'Activity ended');
    expect(a.canRetry(host)).toBe(true);
    host.walk();
    expect(a.canRetry(host)).toBe(false);
    expect(a.retry(host)).toBe(false);
    host.drive();
    run(a, host, 31);
    expect(a.canRetry(host)).toBe(false);
    expect(a.retry(host)).toBe(false);
    // Offered again after the next run, until Gio's shift starts.
    startTrial(a, host);
    a.quit(host, 'Activity ended');
    host.walk();
    host.at({ x: map.gio.x + 1, z: map.gio.z });
    a.finishTalk('gio', host, true);
    host.drive();
    expect(a.canRetry(host)).toBe(false);
    expect(a.running?.kind).toBe('pizza');
  });
});

describe('naming what runs, to ask before ending it (specs/24-activities.md#ending-early)', () => {
  it('names a time trial, a shift and nothing', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory() });
    expect(a.runningName()).toBeNull();
    startTrial(a, host);
    expect(a.runningName()).toBe(map.trials[0].name);
    a.quit(host);
    host.walk();
    host.at({ x: map.gio.x + 1, z: map.gio.z });
    a.finishTalk('gio', host, true);
    expect(a.runningName()).toBe('the pizza shift');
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
    // And you hear him, from where he is (the bark was only words on the screen).
    expect(a.barks.splice(0)).toEqual([{ x: dog.x, z: dog.z }]);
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

describe('givers of jobs', () => {
  it('puts Lou by a gas station and Dana by a fire station, each with work to give', () => {
    const fuel = world.pois.filter((p) => p.kind === 'fuel');
    const fire = world.pois.filter((p) => p.kind === 'fire_station');
    expect(Math.min(...fuel.map((p) => dist(p, map.lou)))).toBeLessThan(40);
    expect(Math.min(...fire.map((p) => dist(p, map.dana)))).toBeLessThan(40);
    const host = new Host();
    const a = new Activities(map);
    for (const id of ['lou', 'dana'] as const) {
      host.at({ x: map[id].x + 1, z: map[id].z });
      expect(a.talkable(host)?.id).toBe(id);
      expect(a.hasNews(id)).toBe(true);
    }
  });
});

describe('taxi', () => {
  it('picks up a fare in a car, not on foot, drives them to a place for stars, and ends when they give up', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    host.at({ x: map.lou.x + 1, z: map.lou.z });
    a.finishTalk('lou', host, true);
    expect(a.hasNews('lou')).toBe(false);
    const fare = a.objective(host)!.target!;
    expect(dist(fare, host.active)).toBeGreaterThan(300);
    expect(dist(fare, host.active)).toBeLessThan(1200);
    expect(a.objective(host)!.text).toMatch(/^Pick up your fare/);
    // On foot beside them: no ride.
    host.at(fare);
    run(a, host, 1);
    expect(host.messages).toContain("You'll need a car with room for me!");
    // In a car, stopped beside them: in they get.
    host.drive();
    host.at(fare, 1);
    run(a, host, 0.3);
    const ride = a.objective(host)!;
    expect(ride.text).toMatch(/^Drive your fare to /);
    // Aboard, they're listed; on foot, not.
    expect(a.passengers(host).map((p) => p.name)).toEqual(['Taxi fare']);
    host.mode = 'foot';
    expect(a.passengers(host)).toEqual([]);
    host.drive();
    expect(dist(ride.target!, fare)).toBeGreaterThan(500);
    expect(dist(ride.target!, fare)).toBeLessThan(2500);
    host.at(ride.target!, 1);
    run(a, host, 0.3);
    expect(host.messages.some((m) => /3 stars/.test(m))).toBe(true);
    // The shift's second is a regular's (regulars.test.ts).
    expect(a.objective(host)!.text).toMatch(/^Pick up Mrs\. Abernathy/);
    // The next one waits too long.
    run(a, host, 2000);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /walk/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).taxi).toMatchObject({ runs: 1, stars: 3, bestShift: 1 });
  });
});

describe('ambulance', () => {
  it('takes a hurt hiker aboard and back to the paramedics, three calls a shift', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    host.at({ x: map.dana.x + 1, z: map.dana.z });
    a.finishTalk('dana', host, true);
    host.drive();
    for (let call = 0; call < 3; call++) {
      const hiker = a.objective(host)!.target!;
      expect(dist(hiker, map.dana)).toBeGreaterThan(300);
      expect(dist(hiker, map.dana)).toBeLessThan(2000);
      host.at(hiker, 1);
      run(a, host, 0.3);
      expect(a.objective(host)!.text).toMatch(/Dana/);
      host.at(map.dana, 1);
      run(a, host, 0.3);
    }
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /Shift complete/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).ambulance).toMatchObject({ runs: 3, bestShift: 3 });
    // Too slow: the shift ends.
    a.finishTalk('dana', host, true);
    run(a, host, 2000);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /helicopter/.test(m))).toBe(true);
  });
});

describe('seaplane tours', () => {
  it('flies tourists low past three sights and back to the dock for stars', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    host.at({ x: map.mara.x + 1, z: map.mara.z });
    expect(a.talkable(host)?.id).toBe('mara');
    a.finishTalk('mara', host, true);
    expect(a.objective(host)!.text).toMatch(/floatplane/);
    // In a car: nothing; aboard a floatplane on the water: the tour begins.
    host.drive();
    run(a, host, 1);
    expect(a.objective(host)!.text).toMatch(/floatplane/);
    host.fly('beaver', map.mara, 0, { seaplane: true, afloat: true });
    run(a, host, 0.3);
    expect(host.messages).toContain('Tourists aboard!');
    for (let i = 0; i < 3; i++) {
      const sight = a.objective(host)!.target!;
      expect(dist(sight, map.mara)).toBeGreaterThan(1000);
      expect(dist(sight, map.mara)).toBeLessThan(6000);
      // Too high to see it: no.
      host.fly('beaver', sight, 900, { seaplane: true, vx: 40 });
      run(a, host, 0.3);
      expect(a.objective(host)!.target).toEqual(sight);
      host.fly('beaver', sight, 300, { seaplane: true, vx: 40 });
      run(a, host, 0.3);
    }
    expect(a.objective(host)!.text).toMatch(/Land back at the dock/);
    host.fly('beaver', { x: map.mara.x + 100, z: map.mara.z }, 0, { seaplane: true, afloat: true });
    run(a, host, 0.3);
    expect(host.messages.some((m) => /3 stars/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).tours).toMatchObject({ runs: 1, stars: 3 });
  });
});

describe('cargo drops', () => {
  it('drops a crate on a parachute out of the open ramp, scored by how near the zone it lands', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) });
    host.at({ x: map.jo.x + 1, z: map.jo.z });
    expect(a.talkable(host)?.id).toBe('jo');
    a.finishTalk('jo', host, true);
    host.fly('cargo', map.jo, 0);
    run(a, host, 0.2);
    const zone = a.objective(host)!.target!;
    expect(dist(zone, map.jo)).toBeGreaterThan(2000);
    expect(dist(zone, map.jo)).toBeLessThan(8000);
    // Ramp shut: no drop.
    host.fly('cargo', zone, 400);
    expect(a.drop(host)).toBe(false);
    // Ramp open, right over the middle, slow: on target.
    host.fly('cargo', zone, 400, { ramp: 1 });
    expect(a.canDrop(host)).toBe(true);
    expect(a.drop(host)).toBe(true);
    expect(a.crate).not.toBeNull();
    run(a, host, 90);
    expect(a.crate).toBeNull();
    expect(host.messages.some((m) => /3 stars/.test(m))).toBe(true);
    // Too low: it smashes.
    const second = a.objective(host)!.target!;
    host.fly('cargo', second, 60, { ramp: 1 });
    a.drop(host);
    run(a, host, 30);
    expect(host.messages.some((m) => /smash/i.test(m))).toBe(true);
    // Far off: a miss, and the shift is done.
    const third = a.objective(host)!.target!;
    host.fly('cargo', { x: third.x + 2000, z: third.z }, 400, { ramp: 1 });
    a.drop(host);
    run(a, host, 90);
    expect(host.messages.some((m) => /miss/i.test(m))).toBe(true);
    expect(a.running).toBeNull();
    expect(loadActivityProgress(storage).drops).toMatchObject({ runs: 3, stars: 3, bestShift: 3 });
    expect(activityRules.drop.chute).toBe(2);
  });
});

describe("the sergeant's missions in the activities", () => {
  // A loss moved the turn on, so a mission lost couldn't be tried again (finding 7.23).
  it('is on duty during a job or a mission, not a time trial or idle', () => {
    const a = new Activities(map, { storage: new Memory() });
    expect(a.onDuty).toBe(false);
    a.running = { kind: 'mission', id: 'getaway' };
    expect(a.onDuty).toBe(true);
    a.running = { kind: 'dog', found: false, circle: { x: 0, z: 0 }, bark: 0 };
    expect(a.onDuty).toBe(false);
  });

  it('Sergeant Ogden at the station gives Getaway, Escort and Roadblock in turn, a lost one again, and not while you are wanted', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage });
    const started: string[] = [];
    let outcome: { won: boolean; message: string } | null = null;
    a.missions = {
      start: (id) => (started.push(id), true),
      step: () => outcome,
      objective: () => ({ text: 'Mission', target: { x: 0, z: 0, label: 'Here' } }),
      stop: () => {},
    };
    host.at({ x: map.ortiz.x + 1, z: map.ortiz.z });
    expect(a.talkable(host)?.id).toBe('ortiz');
    host.wantedStars = 2;
    a.finishTalk('ortiz', host, true);
    expect(a.running).toBeNull();
    expect(host.messages).toContain("Come back when you're not on our list");
    host.wantedStars = 0;
    for (const won of [true, false, true, true]) {
      a.finishTalk('ortiz', host, true);
      expect(a.objective(host)?.text).toBe('Mission');
      outcome = { won, message: won ? 'Won!' : 'Lost!' };
      run(a, host, 0.2);
      outcome = null;
      expect(a.running).toBeNull();
    }
    expect(started).toEqual(['getaway', 'escort', 'escort', 'roadblock']);
    expect(loadActivityProgress(storage).missions).toMatchObject({ getaway: 1, escort: 1, roadblock: 1, turn: 3 });
  });
});

describe('fires', () => {
  it('Chief Ruiz sends you to a fire, which counts once every patch is out', () => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    const fires = new Fires();
    a.fires = fires;
    host.at({ x: map.ruiz.x + 1, z: map.ruiz.z });
    expect(a.talkable(host)?.id).toBe('ruiz');
    a.finishTalk('ruiz', host, true);
    const spot = a.objective(host)!.target!;
    expect(dist(spot, map.ruiz)).toBeGreaterThan(500);
    expect(dist(spot, map.ruiz)).toBeLessThan(2500);
    expect(fires.burning.length).toBe(activityRules.fire.patches);
    expect(a.objective(host)!.text).toMatch(/Put out the fire/);
    for (const p of [...fires.burning]) fires.douse(new V3(p.x, 0, p.z), 1, 10);
    run(a, host, 0.3);
    expect(host.messages.some((m) => /Fire's out!.*3 stars/.test(m))).toBe(true);
    // The next one is left to burn: the shift ends, and its flames go.
    run(a, host, 2000);
    expect(a.running).toBeNull();
    expect(fires.burning.length).toBe(0);
    expect(loadActivityProgress(storage).fires).toMatchObject({ runs: 1, stars: 3, bestShift: 1 });
  });
});

describe('wildfires (specs/42-jobs.md#wildfires)', () => {
  const station = throckmortonStation(world)!;
  const ground = wildGround(world);
  const setUp = (weather = true) => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    const fires = new Fires();
    a.fires = fires;
    a.wildGround = ground;
    let fair = weather;
    a.fireWeather = () => fair;
    host.at({ x: map.hollis.x + 1, z: map.hollis.z });
    return { storage, host, a, fires, rain: () => (fair = false) };
  };
  /** Steps with every patch of the wildfire soaked. */
  const soak = (a: Activities, fires: Fires, host: Host, seconds: number) => {
    for (let t = 0; t < seconds && a.running; t += 0.1) {
      for (const p of [...fires.burning]) fires.douse(new V3(p.x, 0, p.z), 2, 0.5);
      host.time += 0.1;
      a.step(0.1, host);
    }
  };

  it('Captain Hollis stands by Throckmorton Ridge Fire Station, on clear ground, and can be talked to', () => {
    expect(dist(map.hollis, station)).toBeLessThan(60);
    const y = world.ground(map.hollis.x, map.hollis.z, 1e4).y;
    expect(world.solid(map.hollis.x, map.hollis.z, 0.4, y + 0.2, y + 1.8)).toBeNull();
    expect(giverIds).toContain('hollis');
    const { a, host } = setUp();
    expect(a.talkable(host)?.id).toBe('hollis');
  });

  it('in fire weather, starts a wildfire 600–3000 m away on ground that burns, near a road, which counts once contained', () => {
    const { a, host, fires, storage } = setUp();
    expect(a.hasNews('hollis')).toBe(true);
    a.finishTalk('hollis', host, true);
    expect(a.running?.kind).toBe('wildfire');
    const fire = a.wildfire!;
    expect(dist(fire.origin, station)).toBeGreaterThan(600);
    expect(dist(fire.origin, station)).toBeLessThan(3000);
    for (const p of fire.burning) expect(ground.burnable(p.x, p.z)).toBe(true);
    // On ground gentle enough for the engine to stop beside it: no steeper than 30%.
    for (const s of map.wildfires) {
      const h = (x: number, z: number) => world.terrain.heightAt(x, z);
      expect(Math.abs(h(s.x + 8, s.z) - h(s.x - 8, s.z)) / 16).toBeLessThanOrEqual(0.3);
      expect(Math.abs(h(s.x, s.z + 8) - h(s.x, s.z - 8)) / 16).toBeLessThanOrEqual(0.3);
    }
    expect(map.wildfires.length).toBeGreaterThan(20);
    expect(fire.burning).toHaveLength(wildfireRules.start);
    expect(world.edges.some((e) => e.points.some((q) => dist(q, fire.origin) < 40 + wildfireRules.cell))).toBe(true);
    expect(a.objective(host)!.text).toMatch(/Contain the wildfire · 5 burning · 0 \/ 60 burned/);
    expect(dist(a.objective(host)!.target!, fire.origin)).toBeLessThan(30);
    expect(a.hasNews('hollis')).toBe(false);
    host.at(fire.origin);
    soak(a, fires, host, 5);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /contained.*3 stars/i.test(m))).toBe(true);
    expect(loadActivityProgress(storage).wildfires).toEqual({ contained: 1, stars: 3, best: 3 });
  });

  it('left to burn, is handed to the air tankers with nothing counted, and its flames go', () => {
    const { a, host, fires, storage } = setUp();
    a.finishTalk('hollis', host, true);
    host.at(a.wildfire!.origin);
    run(a, host, 600);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    expect(host.messages.some((m) => /air tankers/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).wildfires ?? { contained: 0, stars: 0, best: 0 }).toEqual({ contained: 0, stars: 0, best: 0 });
  });

  it('is put out by rain rolling in, not counted', () => {
    const { a, host, fires, storage, rain } = setUp();
    a.finishTalk('hollis', host, true);
    run(a, host, 1);
    rain();
    run(a, host, 0.2);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    expect(host.messages.some((m) => /rain/i.test(m))).toBe(true);
    expect(loadActivityProgress(storage).wildfires?.contained ?? 0).toBe(0);
  });

  it('out of fire weather, Hollis has nothing, and says to come back on a clear, dry day', () => {
    const { a, host, fires } = setUp(false);
    expect(a.hasNews('hollis')).toBe(false);
    expect(a.conversation('hollis', 'Sam').map((l) => l.text).join(' ')).toMatch(/clear, dry day/);
    a.finishTalk('hollis', host, true);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    // Nor in winter, whatever the sky.
    const w = setUp(true);
    w.a.season = 'winter';
    expect(w.a.hasNews('hollis')).toBe(false);
  });

  it('loads bad saved totals as none, keeping the rest', () => {
    const storage = new Memory();
    storage.setItem(activityRules.storageKey, JSON.stringify({ wildfires: { contained: -1, stars: 2, best: 9 }, fires: { runs: 2, stars: 5, bestShift: 2 } }));
    const p = loadActivityProgress(storage);
    expect(p.wildfires).toBeUndefined();
    expect(p.fires.runs).toBe(2);
    storage.setItem(activityRules.storageKey, JSON.stringify({ wildfires: { contained: 2, stars: 5, best: 3 } }));
    expect(loadActivityProgress(storage).wildfires).toEqual({ contained: 2, stars: 5, best: 3 });
  });
});

describe('the air attack (specs/42-jobs.md#air-attack)', () => {
  const ground = wildGround(world);
  const herc = layout.vehicles.find((v) => v.id === 'cargo')!;
  const setUp = (weather = true) => {
    const storage = new Memory();
    const host = new Host();
    const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
    const fires = new Fires();
    a.fires = fires;
    a.wildGround = ground;
    let fair = weather;
    a.fireWeather = () => fair;
    host.at({ x: map.vega.x + 1, z: map.vega.z });
    return { storage, host, a, fires, rain: () => (fair = false) };
  };

  it('Air Boss Vega stands side by side with Jo, clear of the tanker, on clear ground, and can be talked to', () => {
    expect(giverIds).toContain('vega');
    expect(dist(map.vega, map.jo)).toBeLessThan(3.5);
    expect(dist(map.vega, map.jo)).toBeGreaterThan(2);
    // Side by side, facing the same way: neither in front of the other.
    expect(map.vega.yaw).toBe(map.jo.yaw);
    const ahead = -(map.vega.x - map.jo.x) * Math.sin(map.jo.yaw) - (map.vega.z - map.jo.z) * Math.cos(map.jo.yaw);
    expect(Math.abs(ahead)).toBeLessThan(0.3);
    expect(dist(map.vega, herc)).toBeGreaterThan(specs.tanker.length / 2);
    const y = world.ground(map.vega.x, map.vega.z, 1e4).y;
    expect(world.solid(map.vega.x, map.vega.z, 0.4, y + 0.2, y + 1.8)).toBeNull();
    const { a, host } = setUp();
    expect(a.talkable(host)?.id).toBe('vega');
  });

  it('in fire weather, starts 9 patches 3–9 km away and 250 m up; points at the tanker until you board, then the fire; retardant contains it', () => {
    const { a, host, fires, storage } = setUp();
    expect(a.hasNews('vega')).toBe(true);
    a.finishTalk('vega', host, true);
    expect(a.running?.kind).toBe('airAttack');
    const fire = a.wildfire!;
    expect(dist(fire.origin, map.jo)).toBeGreaterThan(3000);
    expect(dist(fire.origin, map.jo)).toBeLessThan(9000);
    expect(world.terrain.heightAt(fire.origin.x, fire.origin.z)).toBeGreaterThan(250);
    expect(fire.burning).toHaveLength(9);
    for (const p of fire.burning) expect(ground.burnable(p.x, p.z)).toBe(true);
    expect(map.airAttacks.length).toBeGreaterThan(5);
    expect(a.hasNews('vega')).toBe(false);
    // On foot: board the tanker.
    expect(a.objective(host)!.text).toMatch(/Board Tanker 122/);
    expect(dist(a.objective(host)!.target!, herc)).toBeLessThan(30);
    // Aboard: the fire, a flying job, so it leads the way in the air.
    expect(a.flying()).toBe(true);
    host.fly('cargo', herc, 0);
    expect(a.objective(host)!.text).toMatch(/Air attack · 9 burning · 0 \/ 60 burned · Hold click to drop retardant/);
    expect(dist(a.objective(host)!.target!, fire.origin)).toBeLessThan(30);
    // A pass of retardant over every patch.
    host.fly('cargo', fire.origin, 60);
    for (const p of [...fire.burning]) a.retardant(p.x, p.z, 12);
    host.time += 0.1;
    a.step(0.1, host);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    expect(host.messages.some((m) => /Air attack contained! 3 stars/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).airAttacks).toEqual({ contained: 1, stars: 3, best: 3 });
  });

  it('left to burn, ends at 60 burned with nothing counted; rain ends it too', () => {
    const { a, host, fires, storage } = setUp();
    a.finishTalk('vega', host, true);
    host.fly('cargo', a.wildfire!.origin, 200);
    run(a, host, 900);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    expect(host.messages.some((m) => /hotshot crews/.test(m))).toBe(true);
    expect(loadActivityProgress(storage).airAttacks?.contained ?? 0).toBe(0);
    const wet = setUp();
    wet.a.finishTalk('vega', wet.host, true);
    run(wet.a, wet.host, 1);
    wet.rain();
    run(wet.a, wet.host, 0.2);
    expect(wet.a.running).toBeNull();
    expect(wet.fires.burning).toHaveLength(0);
  });

  it('out of fire weather, or in winter, Vega has nothing', () => {
    const { a, host, fires } = setUp(false);
    expect(a.hasNews('vega')).toBe(false);
    expect(a.conversation('vega', 'Sam').map((l) => l.text).join(' ')).toMatch(/clear, dry day/);
    a.finishTalk('vega', host, true);
    expect(a.running).toBeNull();
    expect(fires.burning).toHaveLength(0);
    const w = setUp(true);
    w.a.season = 'winter';
    expect(w.a.hasNews('vega')).toBe(false);
  });

  it('retardant coats Hollis’s wildfire too', () => {
    const { a, host, fires } = setUp();
    host.at({ x: map.hollis.x + 1, z: map.hollis.z });
    a.finishTalk('hollis', host, true);
    const fire = a.wildfire!;
    for (const p of [...fire.burning]) a.retardant(p.x, p.z, 12);
    host.time += 0.1;
    a.step(0.1, host);
    expect(fires.burning).toHaveLength(0);
    expect(a.running).toBeNull();
  });

  it('loads bad saved totals as none', () => {
    const storage = new Memory();
    storage.setItem(activityRules.storageKey, JSON.stringify({ airAttacks: { contained: 1, stars: 2, best: 4 } }));
    expect(loadActivityProgress(storage).airAttacks).toBeUndefined();
    storage.setItem(activityRules.storageKey, JSON.stringify({ airAttacks: { contained: 2, stars: 5, best: 3 } }));
    expect(loadActivityProgress(storage).airAttacks).toEqual({ contained: 2, stars: 5, best: 3 });
  });
});

/** Vega's jobs in the tanker (specs/63-fire-season.md): her, the cut, and the air start. */
const tankerJob = () => {
  const storage = new Memory();
  const host = new Host() as Host & Pick<ActivityHost, 'startFlight' | 'cut' | 'craft'>;
  const a = new Activities(map, { storage, route: (from, to) => dist(from, to) * 1.3 });
  const started: { id: string; x: number; z: number; y?: number }[] = [];
  const cuts: string[] = [];
  host.startFlight = (id, start) => {
    started.push({ id, ...start });
    host.fly(id, start, 250, { vx: -Math.sin(start.yaw) * 80, vz: -Math.cos(start.yaw) * 80 });
    return true;
  };
  host.cut = (title) => cuts.push(title);
  a.fires = new Fires();
  a.wildGround = wildGround(world);
  let fair = true;
  a.fireWeather = () => fair;
  host.at({ x: map.vega.x + 1, z: map.vega.z });
  return { storage, host, a, started, cuts, rain: () => (fair = false) };
};

describe('Danger Close (specs/63-fire-season.md#danger-close)', () => {
  const setUp = tankerJob;
  /** Coats each stretch from end to end, once it's clear. */
  const lay = (a: Activities, host: Host) => {
    while (a.danger) {
      const d = a.danger;
      const s = d.stretch;
      const drop = d.drop;
      // Out, then in again until they're clear and stay clear (Pike's trip included).
      host.fly('cargo', { x: s.from.x - s.dir.x * 2000, z: s.from.z - s.dir.z * 2000 }, 100, { vx: s.dir.x * 80, vz: s.dir.z * 80 });
      run(a, host, 90);
      expect(d.cleared).toBe(true);
      for (let k = 0; k <= 220 && a.danger && a.danger.drop === drop; k += 10) a.retardant(s.from.x + s.dir.x * k, s.from.z + s.dir.z * k, 12);
      run(a, host, 0.5);
    }
  };

  it('Vega asks which: the air attack or Danger Close, each with its own briefing', () => {
    const { a } = setUp();
    const lines = a.conversation('vega', 'Sam');
    expect(lines[0].choices?.map((c) => c.label)).toEqual(['Air attack', 'Danger Close', 'Burnover', 'Red Flag Day', 'Smokejumpers', 'You Have the Radio', 'Not now']);
    expect(lines[1].text).toMatch(/side of Mt\. Tam/);
    expect(lines[2].text).toMatch(/Teo Tran's hotshots.*between the smokes, from either end/);
    expect(lines[3].text).toMatch(/fire on every side.*all the way round.*any angle.*slow/i);
    expect(lines[4].text).toMatch(/more fires than airplanes.*homes first/);
    expect(lines[5].text).toMatch(/by parachute.*upwind.*going out after them/);
    for (const i of [1, 2, 3, 4, 5]) expect(lines[i].choices?.[0]).toEqual({ label: "Let's fly!", next: 7 });
    expect(lines[6].text).toMatch(/smoke.*get your people out.*the word/is);
    expect(lines[6].choices?.[0]).toEqual({ label: "I'm on it!", next: 7 });
    const one = setUp();
    one.a.finishTalk('vega', one.host, false, 1);
    expect(one.a.running?.kind).toBe('airAttack');
    const none = setUp();
    none.a.finishTalk('vega', none.host, false, 0);
    expect(none.a.running).toBeNull();
  });

  it('cuts to the tanker in the air, talks you in, and saves the stars', () => {
    const { a, host, started, cuts, storage } = setUp();
    a.finishTalk('vega', host, true, 2);
    expect(a.running?.kind).toBe('dangerClose');
    expect(started).toHaveLength(1);
    expect(started[0].id).toBe('cargo');
    expect(started[0].y).toBeGreaterThan(0);
    // Not brought back to the apron: you're in it.
    expect(host.broughtHome).toEqual([]);
    expect(cuts[0]).toMatch(/^Over .+ · Tanker 122$/);
    expect(a.flying()).toBe(true);
    expect(a.onDuty).toBe(true);
    expect(a.runningName()).toBe('Danger Close');
    expect(a.objective(host)!.text).toMatch(/^Danger Close 1 \/ 3 · HOLD/);
    // Its fire is drawn as any wildfire.
    expect(a.wildfire).toBe(a.danger!.fire);
    lay(a, host);
    expect(a.running).toBeNull();
    expect(a.wildfire).toBeNull();
    expect(host.messages.at(-1)).toMatch(/Danger Close! 3 stars: \d+% of the line, nobody painted/);
    expect(loadActivityProgress(storage).fireSeason).toEqual({ dangerClose: { runs: 1, stars: 3, best: 3 } });
    expect(a.journal().dangerClose).toMatch(/1 line laid · 3 stars · best ★★★/);
    expect(a.conversation('vega', 'Sam')[0].choices?.[1].label).toBe('Danger Close · ★★★');
  });

  it('goes somewhere new each time from Vega, and to the same place with Delete, during a run and for a while after', () => {
    const { a, host, started, cuts } = setUp();
    a.finishTalk('vega', host, true, 2);
    const first = a.running;
    expect(a.canRetry(host)).toBe(true);
    a.retry(host);
    expect(a.running?.kind).toBe('dangerClose');
    expect(a.running).not.toBe(first);
    expect(started[1]).toEqual(started[0]);
    expect(host.messages.some((m) => /ended|over/i.test(m))).toBe(false);
    a.quit(host);
    expect(a.danger).toBeNull();
    expect(a.fires!.burning).toHaveLength(0);
    expect(a.canRetry(host)).toBe(true);
    run(a, host, 31);
    expect(a.canRetry(host)).toBe(false);
    a.finishTalk('vega', host, true, 2);
    expect(dist(started[2], started[0])).toBeGreaterThan(500);
    expect(cuts).toHaveLength(3);
  });

  it('ends, not counted, if you leave the tanker, wreck it, or it rains', () => {
    for (const end of ['out', 'wreck', 'rain'] as const) {
      const { a, host, storage, rain } = setUp();
      a.finishTalk('vega', host, true, 2);
      run(a, host, 1);
      if (end === 'out') host.walk(), (host.plane = undefined), (host.aircraft = undefined);
      if (end === 'wreck') host.craft = { id: 'cargo', x: 0, y: 0, z: 0, onGround: true, crashed: true, sink: 0, speed: 0 };
      if (end === 'rain') rain();
      run(a, host, end === 'out' ? 3 : 0.2);
      if (end === 'out') {
        expect(a.running?.kind).toBe('dangerClose');
        run(a, host, 3);
      }
      expect(a.running, end).toBeNull();
      expect(a.wildfire).toBeNull();
      expect(loadActivityProgress(storage).fireSeason).toBeUndefined();
    }
  });

  it('out of fire weather doesn’t start, and isn’t flown again', () => {
    const { a, host, rain, started } = setUp();
    rain();
    a.finishTalk('vega', host, true, 2);
    expect(a.running).toBeNull();
    expect(started).toHaveLength(0);
    expect(a.conversation('vega', 'Sam').map((l) => l.text).join(' ')).toMatch(/clear, dry day/);
  });

  it('bad saves load as none', () => {
    const storage = new Memory();
    storage.setItem(activityRules.storageKey, JSON.stringify({ fireSeason: { dangerClose: { runs: 1, stars: 2, best: 4 }, nonsense: { runs: 1, stars: 1, best: 1 } } }));
    expect(loadActivityProgress(storage).fireSeason).toBeUndefined();
    storage.setItem(activityRules.storageKey, JSON.stringify({ fireSeason: 'x' }));
    expect(loadActivityProgress(storage).fireSeason).toBeUndefined();
  });
});

describe('Burnover (specs/63-fire-season.md#burnover)', () => {
  const along = (a: Activities, host: Host, s: { from: { x: number; z: number }; to: { x: number; z: number }; dir: { x: number; z: number } }) => {
    for (let k = 0; k <= dist(s.from, s.to); k += 8) a.retardant(s.from.x + s.dir.x * k, s.from.z + s.dir.z * k, 12);
    run(a, host, 0.3);
  };
  const box = (a: Activities, host: Host) => {
    for (const s of a.burnover!.site.sides) along(a, host, s);
  };

  it('cuts to the tanker in the air, slow, and saves the stars once all eight are out', () => {
    const { a, host, started, cuts, storage } = tankerJob();
    a.finishTalk('vega', host, true, 3);
    expect(a.running?.kind).toBe('burnover');
    expect(started[0]).toMatchObject({ id: 'cargo', speed: 65 });
    expect(cuts[0]).toMatch(/^Over .+ · Tanker 122$/);
    expect(a.flying()).toBe(true);
    expect(a.onDuty).toBe(true);
    expect(a.runningName()).toBe('Burnover');
    run(a, host, 0.3);
    expect(a.objective(host)!.text).toMatch(/^Burnover 0 \/ 4 closed · 4:00/);
    expect(a.wildfire).toBe(a.burnover!.fire);
    box(a, host);
    expect(a.burnover!.phase).toBe('out');
    along(a, host, a.burnover!.site.out);
    run(a, host, 60);
    expect(a.running).toBeNull();
    expect(a.burnover).toBeNull();
    expect(a.fires!.burning).toHaveLength(0);
    expect(host.messages.at(-1)).toMatch(/Burnover! 3 stars: all eight out, with \d:\d\d to spare, nobody painted/);
    expect(loadActivityProgress(storage).fireSeason).toEqual({ burnover: { runs: 1, stars: 3, best: 3 } });
    expect(a.journal().burnover).toMatch(/1 crew brought out · 3 stars · best ★★★/);
    expect(a.conversation('vega', 'Sam')[0].choices?.[2].label).toBe('Burnover · ★★★');
  });

  it('Delete starts it again: from the start, or boxed in once you’ve got that far', () => {
    const { a, host, started } = tankerJob();
    a.finishTalk('vega', host, true, 3);
    const { site } = a.burnover!;
    run(a, host, 1);
    a.retry(host);
    expect(a.burnover!.site).toBe(site);
    expect(a.burnover!.phase).toBe('box');
    expect(started[1]).toEqual(started[0]);
    box(a, host);
    const { boxed } = a.burnover!;
    a.retry(host);
    expect(a.burnover!.phase).toBe('out');
    expect(a.burnover!.boxed).toEqual(boxed);
    expect(site.starts.some((s) => s.side === 'out' && s.pose.x === started[2].x && s.pose.z === started[2].z)).toBe(true);
    // And from there if it's called off, for a while.
    a.quit(host);
    a.retry(host);
    expect(a.burnover!.phase).toBe('out');
    a.quit(host);
    run(a, host, 31);
    expect(a.canRetry(host)).toBe(false);
  });

  it('out of time, another tanker gets them out: a cut, wings level, nothing lost and nothing counted', () => {
    const { a, host, cuts, started, storage } = tankerJob();
    a.finishTalk('vega', host, true, 3);
    const { crew } = a.burnover!.site;
    host.fly('cargo', { x: crew.x, z: crew.z + 500 }, 150, { vx: 65, vz: 0 });
    run(a, host, 250);
    expect(a.running).toBeNull();
    expect(host.messages.some((m) => /Shelters! Shelters!/.test(m))).toBe(true);
    expect(host.messages.at(-1)).toMatch(/another tanker got there.*Everybody's walking out/i);
    expect(cuts.at(-1)).toBe('Later · Tanker 122');
    expect(started).toHaveLength(2);
    expect(loadActivityProgress(storage).fireSeason).toBeUndefined();
    expect(a.canRetry(host)).toBe(true);
  });

  it('ends, not counted, if it rains or you wreck the tanker, and doesn’t start in the wet', () => {
    for (const end of ['wreck', 'rain'] as const) {
      const { a, host, rain } = tankerJob();
      a.finishTalk('vega', host, true, 3);
      run(a, host, 1);
      if (end === 'wreck') host.craft = { id: 'cargo', x: 0, y: 0, z: 0, onGround: true, crashed: true, sink: 0, speed: 0 };
      else rain();
      run(a, host, 0.2);
      expect(a.running, end).toBeNull();
      expect(a.burnover).toBeNull();
    }
    const wet = tankerJob();
    wet.rain();
    wet.a.finishTalk('vega', wet.host, true, 3);
    expect(wet.a.running).toBeNull();
  });
});

describe('Red Flag Day (specs/63-fire-season.md#red-flag-day)', () => {
  const day = (a: Activities) => a.fireRun as RedFlag;
  /** Lays retardant over a blaze's flames. */
  const douse = (a: Activities, b: Blaze) => {
    const { x, z } = b.fire!.extent();
    for (let d = -60; d <= 60; d += 8) a.retardant(x + d, z, 12);
  };

  it('cuts to the tanker by the first fire, marks them all, and saves the stars', () => {
    const { a, host, started, cuts, storage } = tankerJob();
    a.finishTalk('vega', host, true, 4);
    expect(a.running?.kind).toBe('redFlag');
    const { site } = day(a);
    expect(cuts).toEqual([`Over ${site.fires[0].name} · Tanker 122`]);
    expect(started[0]).toMatchObject({ id: 'cargo', x: site.start.x, z: site.start.z });
    expect(a.runningName()).toBe('Red Flag Day');
    expect(a.flying()).toBe(true);
    expect(a.onDuty).toBe(true);
    run(a, host, 1);
    expect(a.objective(host)!.text).toMatch(/^Red Flag Day 0 \/ 6 out · .+ · \d:\d\d left/);
    expect(a.objective(host)!.marks).toHaveLength(3);
    expect(a.blazes()).toHaveLength(3);
    for (let t = 0; t < 150 && a.running; t++) {
      for (const b of day(a).blazes) if (b.state === 'burning') douse(a, b);
      run(a, host, 1);
    }
    expect(a.running).toBeNull();
    expect(a.fireRun).toBeNull();
    expect(a.blazes()).toHaveLength(0);
    expect(a.fires!.burning).toHaveLength(0);
    expect(host.messages.at(-1)).toMatch(/Red Flag Day! 3 stars: all six out/);
    expect(loadActivityProgress(storage).fireSeason).toEqual({ redFlag: { runs: 1, stars: 3, best: 3 } });
    expect(a.journal().redFlag).toMatch(/1 day held · 3 stars · best ★★★/);
    expect(a.conversation('vega', 'Sam')[0].choices?.[3].label).toBe('Red Flag Day · ★★★');
    // Again from Vega, it's somewhere else; Delete, the same place.
    const { start } = site;
    expect(a.retry(host)).toBe(true);
    expect(day(a).site.start).toBe(start);
    a.quit(host);
    a.finishTalk('vega', host, true, 4);
    expect(dist(day(a).site.start, start)).toBeGreaterThan(500);
  });

  it('left to burn it isn’t counted; Delete starts it over, and it ends if you leave the tanker or it rains', () => {
    const { a, host, storage } = tankerJob();
    a.finishTalk('vega', host, true, 4);
    run(a, host, 60);
    expect(a.canRetry(host)).toBe(true);
    a.retry(host);
    run(a, host, 1);
    expect(a.blazes()).toHaveLength(3);
    run(a, host, 600);
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toMatch(/Too many got away/);
    expect(loadActivityProgress(storage).fireSeason).toBeUndefined();
    for (const end of ['leave', 'rain'] as const) {
      const one = tankerJob();
      one.a.finishTalk('vega', one.host, true, 4);
      run(one.a, one.host, 1);
      if (end === 'rain') one.rain();
      else one.host.mode = 'foot';
      run(one.a, one.host, 60);
      expect(one.a.running, end).toBeNull();
      expect(one.a.fires!.burning).toHaveLength(0);
    }
  });
});

describe('Smokejumpers (specs/63-fire-season.md#smokejumpers)', () => {
  it('cuts to the tanker over a clearing, the drop button takes you to the back, you jump with them, and Teo ends it, the crew still there', () => {
    const { a, host, started, cuts, storage } = tankerJob();
    let backs = 0;
    const pose = { x: 0, y: 600, z: 0, yaw: 0 };
    Object.assign(host, {
      toHold: (from: typeof pose) => {
        backs++;
        host.mode = 'foot';
        host.aircraft = undefined;
        Object.assign(pose, from);
        Object.assign(host, { hold: { plane: 'cargo', turned: from.yaw, x: 0, z: -2, open: false, shoved: false, others: [] } });
        return true;
      },
      // As if she were over the jump point already.
      holdPoint: () => ({ ...jumpPoint((a.fireRun as Smokejumpers).site.clearing, host.wind ?? { x: 0, z: 0 }), y: 600, vx: 70, vy: 0, vz: 0, yaw: pose.yaw, ramp: 1, end: 2 }),
    });
    a.finishTalk('vega', host, true, 5);
    expect(a.running?.kind).toBe('smokejumpers');
    const jump = a.fireRun as Smokejumpers;
    const { clearing, name } = jump.site;
    expect(cuts).toEqual([`Over ${name} · Tanker 122`]);
    expect(started).toHaveLength(1);
    run(a, host, 0.1);
    expect(a.canDrop(host)).toBe(false);
    // In line with the jump point and clear of the hills, from some side or other.
    const at = jumpPoint(clearing, host.wind ?? { x: 0, z: 0 });
    for (let k = 0; k < 16 && !a.canDrop(host); k++) {
      const d = { x: Math.cos((k * Math.PI) / 8), z: Math.sin((k * Math.PI) / 8) };
      host.fly('cargo', { x: at.x - d.x * 1600, z: at.z - d.z * 1600 }, 400, { vx: d.x * 78, vz: d.z * 78 });
      host.aircraft!.y = wildGround(world).height(clearing.x, clearing.z) + 457;
    }
    expect(a.canDrop(host)).toBe(true);
    expect(a.drop(host)).toBe(true);
    expect(backs).toBe(1);
    expect(a.flying()).toBe(false);
    const jumped = () => {
      run(a, host, 10);
      Object.assign(host, { hold: null, falling: true });
      run(a, host, 0.2);
    };
    jumped();
    // Delete from here on is the hold again, not the whole flight.
    expect(a.retry(host)).toBe(true);
    expect(backs).toBe(2);
    const again = a.fireRun as Smokejumpers;
    expect(again).not.toBe(jump);
    expect(again.phase).toBe('hold');
    jumped();
    run(a, host, 140);
    Object.assign(host, { falling: false });
    host.at(clearing);
    run(a, host, 1);
    host.at(again.crew[0]);
    run(a, host, 12);
    expect(a.running).toBeNull();
    expect(loadActivityProgress(storage).fireSeason).toEqual({ smokejumpers: { runs: 1, stars: 3, best: 3 } });
    expect(a.journal().smokejumpers).toMatch(/1 jump · 3 stars/);
    expect(host.messages.at(-1)).toMatch(/Smokejumpers! 3 stars/);
    // The crew, the smoke and the fire are there till you've left them, or have something else to do.
    run(a, host, 5);
    expect(a.scene()?.crew.filter(Boolean)).toHaveLength(8);
    expect(a.blazes()[0].burning.length).toBeGreaterThan(0);
    expect(a.quietGround()).not.toBeNull();
    host.at({ x: clearing.x + 3000, z: clearing.z });
    run(a, host, 0.2);
    expect(a.scene()).toBeNull();
    expect(a.blazes()).toHaveLength(0);
    expect(again.fire.burning).toHaveLength(0);
  });
});

describe('Backburn (specs/63-fire-season.md#backburn)', () => {
  it('from Hollis, cuts to you on the road with the torch in hand; lit and held it counts, and Delete starts it over', () => {
    const job = tankerJob();
    const { a, cuts, storage } = job;
    const host = job.host as typeof job.host & Pick<ActivityHost, 'tool' | 'toolOn'>;
    const placed: { x: number; z: number }[] = [];
    host.mode = 'foot';
    Object.assign(host, {
      placeWalker: (at: { x: number; z: number }) => {
        placed.push(at);
        host.at(at);
      },
    });
    const lines = a.conversation('hollis', 'Sam');
    expect(lines[1].choices?.map((c) => c.label)).toEqual(["I'm on it!", 'First Smoke', 'Backburn', 'Not now']);
    expect(lines[3].text).toMatch(/drip torch/);
    expect(lines[3].choices?.[0].next).toBe(lines.length);
    a.finishTalk('hollis', host, true, 3);
    expect(a.running?.kind).toBe('backburn');
    expect(a.runningName()).toBe('Backburn');
    const first = a.fireRun as Backburn;
    expect(cuts).toEqual([`The last ridge · ${first.line.name}`]);
    expect(placed).toHaveLength(1);
    run(a, host, 1);
    expect(host.tool).toBe('torch');
    expect(a.retry(host)).toBe(true);
    expect(placed).toHaveLength(2);
    const burn = a.fireRun as Backburn;
    expect(burn).not.toBe(first);
    expect(burn.line).toBe(first.line);
    host.toolOn = true;
    for (const p of burn.line.pieces) {
      host.at(p);
      run(a, host, 2.2);
    }
    run(a, host, 60);
    expect(a.running).toBeNull();
    expect(host.tool).toBeNull();
    expect(a.blazes()).toHaveLength(0);
    expect(loadActivityProgress(storage).fireSeason?.backburn?.runs).toBe(1);
    expect(a.journal().backburn).toMatch(/1 ridge held/);
    expect(host.messages.at(-1)).toMatch(/Backburn! \d star/);
  });
});

describe('First Smoke (specs/63-fire-season.md#first-smoke)', () => {
  it('from Hollis, cuts to the lookout, then to the engine; Delete starts from whichever it got to; put out, it counts', () => {
    const job = tankerJob();
    const { a, cuts, storage } = job;
    const host = job.host as typeof job.host & Pick<ActivityHost, 'binoculars' | 'aimRay'>;
    host.mode = 'foot';
    const went: string[] = [];
    Object.assign(host, {
      travel: (at: { x: number; z: number }) => {
        went.push('lookout');
        host.mode = 'foot';
        host.at(at);
        return true;
      },
      startDrive: (id: string, at: { x: number; z: number }) => {
        went.push(id);
        host.mode = id;
        host.at(at);
        return true;
      },
    });
    const lines = a.conversation('hollis', 'Sam');
    expect(lines[2].text).toMatch(/Gardner Lookout/);
    expect(lines[2].choices?.[0].next).toBe(lines.length);
    a.finishTalk('hollis', host, true, 2);
    expect(a.running?.kind).toBe('firstSmoke');
    expect(a.runningName()).toBe('First Smoke');
    expect(a.journal().firstSmoke).toMatch(/not found/);
    run(a, host, 1);
    expect(a.retry(host)).toBe(true);
    expect(went).toEqual(['lookout', 'lookout']);
    const { site } = a.fireRun as FirstSmoke;
    const at = postFor({ summit: site.cabin } as Lookout, site.smoke);
    const d = { x: site.smoke.x - at.x, z: site.smoke.z - at.z };
    host.binoculars = 6;
    // Level with its middle.
    const g = a.wildGround!;
    const y = g.height(site.smoke.x, site.smoke.z) + 60 - g.height(at.x, at.z) - 1.7;
    const n = Math.hypot(d.x, y, d.z);
    host.aimRay = { origin: { ...at, y: g.height(at.x, at.z) + 1.7 }, dir: { x: d.x / n, y: y / n, z: d.z / n } };
    run(a, host, 9);
    expect(went.at(-1)).toBe('wildland-engine');
    expect(cuts.at(-1)).toBe(`Ten minutes later · ${site.name}`);
    expect(a.blazes()).toHaveLength(1);
    // From the engine, not the lookout.
    expect(a.retry(host)).toBe(true);
    run(a, host, 1);
    expect(went.slice(2)).toEqual(['wildland-engine', 'wildland-engine']);
    expect(a.blazes()).toHaveLength(1);
    a.fires!.burning = [];
    run(a, host, 0.2);
    expect(a.running).toBeNull();
    expect(loadActivityProgress(storage).fireSeason?.firstSmoke).toMatchObject({ runs: 1, best: 3 });
    expect(a.journal().firstSmoke).toMatch(/1 smoke found/);
    expect(host.messages.at(-1)).toMatch(/First Smoke! 3 stars/);
  });
});

describe('You Have the Radio (specs/63-fire-season.md#you-have-the-radio)', () => {
  it('from Vega, cuts to the ridge at dusk; the click throws smoke, the drop button gives the word, and the tanker goes home', () => {
    const job = tankerJob();
    const { a, cuts, storage } = job;
    const host = job.host as typeof job.host & Pick<ActivityHost, 'tool' | 'toolOn'>;
    host.mode = 'foot';
    let aim = { x: 0, y: 0, z: 0 };
    const poses: unknown[] = [];
    Object.assign(host, {
      placeWalker: (at: { x: number; z: number }) => host.at(at),
      throwAim: () => aim,
      flyTanker: (pose: { x: number; y: number; z: number; vx: number; vz: number } | null, pouring: boolean) => {
        poses.push(pose);
        const d = (a.fireRun as HaveTheRadio | null)?.drop;
        if (!pose || !pouring || !d) return;
        // Ahead of her, as the simulation's falls.
        const fall = (pose.y - wildGround(world).height(d.x, d.z)) / 25 + 1;
        const lead = (1 - Math.exp(-0.6 * fall)) / 0.6;
        a.retardant(pose.x + pose.vx * lead, pose.z + pose.vz * lead, 12);
      },
    });
    a.finishTalk('vega', host, true, 6);
    expect(a.running?.kind).toBe('radio');
    const night = a.fireRun as HaveTheRadio;
    expect(cuts).toEqual([`Dusk · ${night.line.name}`]);
    run(a, host, 1);
    expect(host.tool).toBe('smoke');
    expect(night.ready).toBe(true);
    for (let k = 0; k < 12 && a.running; k++) {
      const h = night.heads.filter((q) => q.state === 'burning').sort((p, q) => p.arrive - q.arrive)[0];
      if (!h) {
        run(a, host, 5);
        continue;
      }
      const out = night.front(h) - 12;
      aim = { x: h.piece.x + h.piece.out.x * out, y: 0, z: h.piece.z + h.piece.out.z * out };
      host.toolOn = true;
      run(a, host, 0.2);
      host.toolOn = false;
      expect(night.drop).not.toBeNull();
      for (let t = 0; t < 200 && night.drop; t++) {
        if (night.allClear && !night.drop.cleared && a.canDrop(host)) a.drop(host);
        run(a, host, 0.25);
      }
    }
    run(a, host, 10);
    expect(a.running).toBeNull();
    expect(poses.at(-1)).toBeNull();
    expect(host.tool).toBeNull();
    expect(loadActivityProgress(storage).fireSeason?.radio?.runs).toBe(1);
    expect(a.journal().radio).toMatch(/1 night held/);
    expect(host.messages.at(-1)).toMatch(/all those lights/);
  });
});

describe('the job’s vehicle (specs/42-jobs.md)', () => {
  const take = (id: GiverId, agreed = true) => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory(), route: (from, to) => dist(from, to) * 1.3 });
    a.fires = new Fires();
    a.wildGround = wildGround(world);
    a.fireWeather = () => true;
    a.finishTalk(id, host, agreed);
    return host.broughtHome;
  };

  it('is brought back to its spot when a job that needs it starts', () => {
    expect(take('jo')).toEqual(['cargo']);
    expect(take('vega')).toEqual(['cargo']);
    expect(take('ruiz')).toEqual(['fire-engine']);
    expect(take('hollis')).toEqual(['wildland-engine']);
    expect(take('mara')).toEqual(['beaver', 'cub']);
  });

  it('isn’t, for jobs done in any car, or when you say no', () => {
    expect(take('lou')).toEqual([]);
    // Gio's scooter, if it's been earned: any vehicle will do.
    expect(take('gio')).toEqual(['pizza-scooter']);
    expect(take('jo', false)).toEqual([]);
  });
});

describe('fires in winter', () => {
  it('Chief Ruiz has none: the hills are too wet to burn (specs/48-seasons.md)', () => {
    const host = new Host();
    const a = new Activities(map, { storage: new Memory(), route: (from, to) => dist(from, to) * 1.3 });
    const fires = new Fires();
    a.fires = fires;
    a.season = 'winter';
    expect(a.hasNews('ruiz')).toBe(false);
    expect(a.conversation('ruiz', 'Sam').map((l) => l.text).join(' ')).toMatch(/too wet to burn/);
    host.at({ x: map.ruiz.x + 1, z: map.ruiz.z });
    a.finishTalk('ruiz', host, true);
    expect(a.running).toBeNull();
    expect(fires.burning.length).toBe(0);
  });
});

describe('where Chef Gio stands', () => {
  it('is out by the street and in sight of it, not walled in behind the shop', () => {
    const curb = world.streetNear(map.gio.x, map.gio.z, 12);
    expect(curb).toBeDefined();
    const d = dist(map.gio, curb!);
    for (let s = 0; s < d; s += 0.5) {
      const x = map.gio.x + ((curb!.x - map.gio.x) * s) / d,
        z = map.gio.z + ((curb!.z - map.gio.z) * s) / d,
        y = world.ground(x, z, 1e4).y;
      expect(world.solid(x, z, 0.5, y + 1, y + 1.8), `${s} m toward the street`).toBeNull();
    }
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
        taxi: { runs: 2, stars: 5, bestShift: 2 },
        ambulance: { runs: 'many', stars: 1, bestShift: 1 },
        photos: [map.photos[0].id, 'the-moon'],
      }),
    );
    const p = new Activities(map, { storage }).progress;
    expect(p.taxi).toEqual({ runs: 2, stars: 5, bestShift: 2 });
    expect(p.ambulance).toEqual({ runs: 0, stars: 0, bestShift: 0 });
    expect(p.trials).toEqual({ miller: { best: 101.5, medal: 'gold' } });
    expect(p.rescues).toBe(0);
    expect(p.pizzas).toEqual({ delivered: 4, stars: 9, bestShift: 3 });
    expect(p.photos).toEqual([map.photos[0].id]);
  });

  it('drops splits that don\'t fit the trial, keeping the best time', () => {
    const n = map.trials[0].gates.length;
    const good = Array.from({ length: n }, (_, i) => (i + 1) * 10);
    const check = (splits: unknown) => {
      const storage = new Memory();
      storage.setItem('anything-simulator.activities.v1', JSON.stringify({ trials: { miller: { best: n * 10, medal: null, splits } } }));
      return loadActivityProgress(storage, map).trials.miller;
    };
    expect(check(good)).toEqual({ best: n * 10, medal: null, splits: good });
    expect(check(good.slice(1))).toEqual({ best: n * 10, medal: null });
    expect(check([...good.slice(0, -2), good[n - 1], good[n - 2]])).toEqual({ best: n * 10, medal: null });
    expect(check(good.map((v, i) => (i === 0 ? -1 : v)))).toEqual({ best: n * 10, medal: null });
    expect(check(good.map((v, i) => (i === n - 1 ? v + 5 : v)))).toEqual({ best: n * 10, medal: null });
    expect(check('fast')).toEqual({ best: n * 10, medal: null });
  });
});

describe('flight challenges with Wren (specs/43-flight-challenges.md)', () => {
  /** The game, as a flight challenge sees it: you in the glider where it was put. */
  class Pilot extends Host {
    starts: { id: string; start: { x: number; z: number; yaw: number; y?: number; speed?: number } }[] = [];
    air: ActivityHost['air'] = null;
    craft: ActivityHost['craft'] = null;
    startFlight(id: string, start: { x: number; z: number; yaw: number; y?: number; speed?: number }) {
      this.starts.push({ id, start });
      this.mode = id;
      this.plane = {};
      this.craft = { id, x: start.x, y: start.y ?? 0, z: start.z, onGround: start.y === undefined, crashed: false, sink: 0, speed: 0 };
      return true;
    }
    /** Moves the glider to `to`. */
    glide(to: { x: number; y: number; z: number }, o: { onGround?: boolean; crashed?: boolean; sink?: number; speed?: number } = {}) {
      this.craft = { ...this.craft!, ...to, onGround: o.onGround ?? false, crashed: o.crashed ?? false, sink: o.sink ?? 1, speed: o.speed ?? 14 };
    }
  }
  const wrenAt = () => {
    const host = new Pilot();
    host.at(map.wren);
    return host;
  };

  it('puts Wren at Gardner Lookout with a blue ? and her three challenges', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = wrenAt();
    expect(a.talkable(host)?.id).toBe('wren');
    expect(a.hasNews('wren')).toBe(true);
    const lines = a.conversation('wren', 'Sam');
    expect(lines[0].choices!.map((c) => c.label)).toEqual(['1. Lookout Glide', '2. Thermal Climb', '3. Coast Run', 'Maybe later']);
    expect(lines).toHaveLength(4);
  });

  it('starts the one you pick: you in the glider at its start, the air moving, and the HUD on the first ring', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = wrenAt();
    // Closing early, or "Maybe later", starts nothing.
    a.finishTalk('wren', host, false, -1);
    a.finishTalk('wren', host, false, 0);
    expect(a.running).toBeNull();
    a.finishTalk('wren', host, false, 1);
    expect(a.running?.kind).toBe('challenge');
    expect(host.starts).toEqual([{ id: 'glider', start: map.courses[0].start }]);
    expect(host.air).not.toBeNull();
    expect(a.objective(host)!.text).toContain('ring 1 / 8');
    expect(a.objective(host)!.target!.label).toBe('Ring 1');
    // The beacon over it stops at the ring's bottom.
    const r0 = map.courses[0].rings[0];
    expect(a.objective(host)!.target!.top).toBe(r0.y - r0.radius);
    // The Thermal Climb starts in the air and counts down the climb.
    a.finishTalk('wren', host, false, 2);
    expect(host.starts[1].start.y).toBe(650);
    expect(a.objective(host)!.text).toMatch(/climb [\d,]+ ft more/);
    // With no rings or target, the beacon is over a balloon, stopping at its bottom.
    const b = map.courses[1].balloons[0];
    expect(a.objective(host)!.target).toMatchObject({ label: 'Balloon', x: b.x, z: b.z, top: b.y - challengeRules.balloonBottom });
  });

  it('counts rings as you fly them, and saves the score and medal once you land', () => {
    const storage = new Memory();
    const a = new Activities(map, { storage });
    const host = wrenAt();
    a.finishTalk('wren', host, false, 1);
    const c = map.courses[0];
    // Through every ring, then down onto the middle of the target, softly.
    for (const r of c.rings) {
      host.glide({ x: r.x - r.dx * 20, y: r.y, z: r.z - r.dz * 20 });
      run(a, host, 0.1);
      host.glide({ x: r.x + r.dx * 20, y: r.y, z: r.z + r.dz * 20 });
      run(a, host, 3);
    }
    expect((a.running as { run: { ringsFlown: number } }).run.ringsFlown).toBe(8);
    host.glide({ ...c.target!, y: c.target!.y }, { onGround: true, sink: 1, speed: 6 });
    run(a, host, 0.1);
    host.glide({ ...c.target!, y: c.target!.y }, { onGround: true, sink: 0, speed: 0.1 });
    run(a, host, 0.1);
    expect(a.running).toBeNull();
    expect(host.air).toBeNull();
    expect(a.result!.ended.parts).toMatchObject({ rings: 40, landing: 40 });
    const saved = new Activities(map, { storage }).progress.challenges.lookoutGlide;
    expect(saved.best).toBe(a.result!.ended.total);
    expect(saved.medal).toBe(a.result!.ended.medal);
    expect(a.journal().challenges[0]).toMatch(/^Lookout Glide: (Gold|Silver|Bronze) · best \d+ points$/);
  });

  it('flies it again with R, during a run and for 30 s after, from its start', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = wrenAt();
    a.finishTalk('wren', host, false, 3);
    expect(a.canRetry(host)).toBe(true);
    expect(a.retry(host)).toBe(true);
    expect(host.starts).toHaveLength(2);
    expect(host.starts[1].start).toEqual(map.courses[2].start);
    a.quit(host, 'Coast Run abandoned');
    expect(a.canRetry(host)).toBe(true);
    run(a, host, 31);
    expect(a.canRetry(host)).toBe(false);
  });

  it('flies it again on Delete with a gun in hand on foot too: R only reloads', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = wrenAt();
    a.finishTalk('wren', host, false, 3);
    a.quit(host, 'Coast Run abandoned');
    // Unclipped and on foot, a pistol out or not: Delete flies it again.
    host.mode = 'foot';
    host.plane = undefined;
    expect(a.canRetry(host)).toBe(true);
    expect(a.retry(host)).toBe(true);
    expect(host.starts).toHaveLength(2);
  });

  it('puts Kestrel on Richardson Bay Airfield\'s apron by the gyrocopter, with only its three challenges', () => {
    const a = new Activities(map, { storage: new Memory() });
    const gyro = layout.vehicles.find((v) => v.model === 'gyro')!;
    expect(dist(map.kestrel, gyro)).toBeLessThan(15);
    const arrival = layout.places.find((p) => p.name === 'Richardson Bay Airfield')!.place;
    expect(dist(map.kestrel, arrival)).toBeLessThan(60);
    const host = new Pilot();
    host.at(map.kestrel);
    expect(a.talkable(host)?.id).toBe('kestrel');
    expect(a.hasNews('kestrel')).toBe(true);
    const lines = a.conversation('kestrel', 'Sam');
    expect(lines[0].choices!.map((c) => c.label)).toEqual(['1. Bay Circuit', '2. Marsh Sweep', '3. Fort Baker Run', 'Maybe later']);
    expect(lines).toHaveLength(4);
    // Wren still lists only the glider's.
    expect(a.conversation('wren', 'Sam')[0].choices!.map((c) => c.label)).toEqual(['1. Lookout Glide', '2. Thermal Climb', '3. Coast Run', 'Maybe later']);
  });

  it("starts Kestrel's challenge you pick in the gyrocopter: on the runway, or for the Marsh Sweep in the air", () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = new Pilot();
    host.at(map.kestrel);
    const index = (id: string) => map.courses.findIndex((c) => c.id === id);
    a.finishTalk('kestrel', host, false, 1);
    expect(host.starts).toEqual([{ id: 'gyro', start: map.courses[index('bayCircuit')].start }]);
    expect((a.running as { course: number }).course).toBe(index('bayCircuit'));
    expect(a.objective(host)!.text).toContain('Bay Circuit');
    a.finishTalk('kestrel', host, false, 2);
    expect(host.starts[1].start.y).toBe(150);
    expect(a.objective(host)!.text).toContain('0 / 10 balloons');
    a.finishTalk('kestrel', host, false, 3);
    expect((a.running as { course: number }).course).toBe(index('fortBakerRun'));
    // And Delete flies it again, in the gyrocopter.
    expect(a.retry(host)).toBe(true);
    expect(host.starts.at(-1)!.id).toBe('gyro');
    expect(a.journal().challenges).toHaveLength(12);
  });

  it('puts Swift by the jet pack rack with only its three challenges, and starts one wearing it on the runway', () => {
    const a = new Activities(map, { storage: new Memory() });
    expect(dist(map.swift, layout.jetpackRacks![0])).toBeLessThan(6);
    expect(dist(map.swift, map.kestrel)).toBeGreaterThan(3);
    const host = new Pilot();
    host.at(map.swift);
    expect(a.talkable(host)?.id).toBe('swift');
    expect(a.conversation('swift', 'Sam')[0].choices!.map((c) => c.label)).toEqual(['1. Runway Rings', '2. Bay Balloons', '3. Ridge Hop', 'Maybe later']);
    a.finishTalk('swift', host, false, 1);
    const i = map.courses.findIndex((c) => c.id === 'runwayRings');
    expect(host.starts).toEqual([{ id: 'jetpack', start: map.courses[i].start }]);
    expect((a.running as { course: number }).course).toBe(i);
    // Worn on foot: the run goes on with you on foot.
    host.mode = 'foot';
    run(a, host, 0.5);
    expect(a.running?.kind).toBe('challenge');
    expect(a.journal().challenges).toHaveLength(12);
  });

  it('abandons the run when you leave the glider', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = wrenAt();
    a.finishTalk('wren', host, false, 1);
    host.walk();
    run(a, host, 0.1);
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toBe('Lookout Glide abandoned');
  });
});

describe('on a touch screen', () => {
  it("every job giver's lines name buttons, not keys or the mouse", () => {
    const a = new Activities(map, { storage: new Memory(), route: (from, to) => dist(from, to) * 1.3 });
    for (const id of giverIds)
      for (const line of a.conversation(id, 'Alex')) expect(namesKeys(touchSpeech(line.text)), `${id}: ${line.text}`).toBe(false);
  });

  it("every course's briefing names buttons, not keys", () => {
    expect(map.courses.length).toBeGreaterThan(10);
    for (const c of map.courses) expect(namesKeys(touchSpeech(c.briefing)), `${c.id}: ${c.briefing}`).toBe(false);
  });
});

describe('the Canopy Line with Ranger Ash (specs/55-muir-woods.md#free-ride-and-the-timed-run)', () => {
  /** A host that takes the Canopy Line's news and can be put on the launch deck. */
  class Rider extends Host {
    zipEvents: import('../../src/gameplay/zipline').ZipEvent[] = [];
    walked: { x: number; z: number; y?: number; yaw?: number }[] = [];
    placeWalker(at: { x: number; z: number; y?: number; yaw?: number }) {
      this.walked.push(at);
      this.at(at);
    }
  }
  const c = map.canopy!;
  /** Rides the whole course in `seconds`, arriving at each line as `grades` says. */
  const rideAll = (a: Activities, host: Rider, grades: ('smooth' | 'bumpy' | 'slam')[], seconds: number) => {
    host.zipEvents.push({ kind: 'clip', line: 0 });
    run(a, host, 0.1);
    const per = seconds / grades.length;
    grades.forEach((grade, line) => {
      if (line) host.zipEvents.push({ kind: 'clip', line });
      run(a, host, per - 0.1);
      host.zipEvents.push({ kind: 'arrive', line, speed: { smooth: 3, bumpy: 6, slam: 10 }[grade], grade });
      run(a, host, 0.1);
    });
  };

  it('is offered by Ash: the free ride puts you on the launch deck, beside the first post and facing it', () => {
    expect(c.posts).toHaveLength(12);
    // On the deck round the launch tree: a step from the post, on its floor.
    const step = Math.hypot(c.launch.x - c.posts[0].x, c.launch.z - c.posts[0].z);
    expect(step).toBeGreaterThan(0.8);
    expect(step).toBeLessThan(2);
    expect(c.launch.y).toBeCloseTo(c.posts[0].y, 5);
    const a = new Activities(map);
    const host = new Rider();
    expect(a.hasNews('ash')).toBe(true);
    const lines = a.conversation('ash', 'Sam');
    expect(lines[0].choices!.map((ch) => ch.label)).toEqual(['Ride the Canopy Line', 'Timed run', 'Find a lost hiker', 'Tell me about the woods', 'Maybe later']);
    a.finishTalk('ash', host, true, 1);
    expect(host.walked.at(-1)).toEqual({ x: c.launch.x, z: c.launch.z, y: c.launch.y, yaw: c.launch.yaw });
    expect(a.running).toBeNull();
    // Facing the first post.
    const want = Math.atan2(-(c.posts[0].x - c.launch.x), -(c.posts[0].z - c.launch.z));
    expect(c.launch.yaw).toBeCloseTo(want, 5);
  });

  it('times a run from clipping onto the first line to the last arrival, and scores it', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = new Rider();
    a.finishTalk('ash', host, true, 2);
    expect(a.running).toMatchObject({ kind: 'canopy', phase: 'ready' });
    expect(a.objective(host)!.text).toMatch(/clip onto the first line/);
    // Waiting on the deck doesn't run the clock.
    run(a, host, 5);
    expect(a.running).toMatchObject({ clock: 0 });
    const par = c.par();
    rideAll(a, host, Array(c.posts.length).fill('smooth'), par - 5);
    expect(a.running).toBeNull();
    expect(a.canopyResult!.score.total).toBe(100);
    expect(a.progress.canopy).toMatchObject({ best: 100, medal: 'gold' });
    expect(host.messages.at(-1)).toMatch(/100 points · Gold/);
    // Delete rides again for a while after.
    expect(a.canRetry(host)).toBe(true);
    expect(a.retry(host)).toBe(true);
    expect(a.running).toMatchObject({ kind: 'canopy', phase: 'ready' });
  });

  it('keeps the saved best after a slower, lower-scoring run', () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = new Rider();
    a.finishTalk('ash', host, true, 2);
    rideAll(a, host, Array(c.posts.length).fill('smooth'), c.par());
    const best = a.progress.canopy!;
    a.finishTalk('ash', host, true, 2);
    rideAll(a, host, Array(c.posts.length).fill('bumpy'), c.par() * 2);
    // Every arrival bumpy, at twice par: 8/15 of the arrivals' 60.
    expect(a.canopyResult!.score.total).toBe(32);
    expect(a.progress.canopy).toEqual(best);
  });

  it('ends the run when you let go or climb down a ladder, and X quits it', () => {
    for (const end of [{ kind: 'drop', line: 2 } as const, { kind: 'ladder', deck: 3, down: true } as const]) {
      const a = new Activities(map);
      const host = new Rider();
      a.finishTalk('ash', host, true, 2);
      rideAll(a, host, ['smooth', 'bumpy'], 20);
      host.zipEvents.push(end);
      run(a, host, 0.1);
      expect(a.running).toBeNull();
      expect(a.progress.canopy).toBeUndefined();
    }
    const a = new Activities(map);
    const host = new Rider();
    a.finishTalk('ash', host, true, 2);
    expect(a.runningName()).toBe('the Canopy Line run');
    a.quit(host);
    expect(a.running).toBeNull();
  });

  it('saves the best run, and drops a bad score, a mismatched medal or a non-positive time', () => {
    const storage = new Memory();
    const save = (canopy: unknown) => storage.setItem(activityRules.storageKey, JSON.stringify({ rescues: 2, canopy }));
    save({ best: 93, medal: 'gold', time: 161.2 });
    expect(loadActivityProgress(storage, map).canopy).toEqual({ best: 93, medal: 'gold', time: 161.2 });
    for (const bad of [{ best: 101, medal: 'gold', time: 100 }, { best: 93.5, medal: 'gold', time: 100 }, { best: 93, medal: 'silver', time: 100 }, { best: 93, medal: 'gold', time: 0 }, { best: 40, medal: 'bronze', time: 100 }, 'x']) {
      save(bad);
      const p = loadActivityProgress(storage, map);
      expect(p.canopy).toBeUndefined();
      expect(p.rescues).toBe(2);
    }
  });
});

describe("Ranger Ash's jobs (specs/55-muir-woods.md#ranger-jobs)", () => {
  const ash = map.ash;
  /** Ash's opening choices. */
  const choices = (a: Activities) => a.conversation('ash', 'Sam')[0].choices!.map((ch) => ch.label);
  /** The line a choice leads to. */
  const lineOf = (a: Activities, label: string) => a.conversation('ash', 'Sam')[0].choices!.find((ch) => ch.label.startsWith(label))!.next;
  /** A host on the real terrain, its ground read through `this` as the game's is. */
  class Woods extends Host {
    private terrain = world.terrain;
    override groundAt(x: number, z: number) {
      return this.terrain.heightAt(x, z);
    }
  }
  /** Your eyes, 1.7 m up, looking toward `at`. */
  const camera = (host: Host, at: { x: number; z: number }) => ({ x: host.active.x, y: host.groundAt(host.active.x, host.active.z) + 1.7, z: host.active.z, dx: at.x - host.active.x, dz: at.z - host.active.z });
  /** Stands you on the bank `back` m from redd `r`, across from it, off the creek. */
  const onBank = (host: Host, r: { x: number; z: number }, back = 12) => {
    // Out from the creek: the way away from its nearest bit, sideways.
    let best = { x: r.x + back, z: r.z, d: -1 };
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const p = { x: r.x + Math.cos(a) * back, z: r.z + Math.sin(a) * back };
      const d = map.creekDistance!(p.x, p.z);
      if (d > best.d) best = { ...p, d };
    }
    host.at(best);
  };

  it('offers the salmon count only in winter, and a lost hiker any season', () => {
    const a = new Activities(map, { storage: new Memory() });
    a.season = 'summer';
    expect(choices(a)).toEqual(['Ride the Canopy Line', 'Timed run', 'Find a lost hiker', 'Tell me about the woods', 'Maybe later']);
    // Out of season Ash says when the coho come.
    expect(a.conversation('ash', 'Sam').map((l) => l.text).join(' ')).toMatch(/coho.*winter/i);
    a.season = 'winter';
    expect(choices(a)).toEqual(['Ride the Canopy Line', 'Timed run', 'Count salmon', 'Find a lost hiker', 'Tell me about the woods', 'Maybe later']);
  });

  it('picks five redds at least 80 m apart, different from count to count, ordered upstream', () => {
    const a = new Activities(map, { storage: new Memory() });
    a.season = 'winter';
    const host = new Woods();
    host.at(ash);
    const picks: string[] = [];
    for (let k = 0; k < 3; k++) {
      a.finishTalk('ash', host, true, lineOf(a, 'Count salmon'));
      const r = a.running;
      expect(r?.kind).toBe('salmon');
      if (r?.kind !== 'salmon') return;
      expect(r.redds).toHaveLength(activityRules.salmon.redds);
      for (let i = 0; i < r.redds.length; i++) for (let j = 0; j < i; j++) expect(dist(r.redds[i], r.redds[j])).toBeGreaterThanOrEqual(80);
      for (let i = 1; i < r.redds.length; i++) expect(r.redds[i].along).toBeGreaterThan(r.redds[i - 1].along);
      // The circle is near the next redd, not on it.
      const t = a.objective(host)!.target!;
      expect(t.radius).toBe(activityRules.salmon.circle);
      const off = dist(t, r.redds[0]);
      expect(off).toBeGreaterThan(0);
      expect(off).toBeLessThanOrEqual(activityRules.salmon.offset + 1e-6);
      picks.push(r.redds.map((d) => `${d.x.toFixed(1)},${d.z.toFixed(1)}`).join(' '));
      a.quit(host);
    }
    expect(new Set(picks).size).toBe(3);
  });

  it('counts a redd with a photo from the bank, facing it, and gives stars for five', () => {
    const storage = new Memory();
    const a = new Activities(map, { storage });
    a.season = 'winter';
    const host = new Woods();
    host.at(ash);
    a.finishTalk('ash', host, true, lineOf(a, 'Count salmon'));
    const r = a.running;
    if (r?.kind !== 'salmon') throw new Error('no count');
    expect(r.limit % 5).toBe(0);
    // A splash shows where each redd is, every 6 s, heard within 200 m.
    run(a, host, activityRules.salmon.splash + 0.2);
    expect(a.splashes.every((p) => dist(p, host.active) <= activityRules.salmon.heard)).toBe(true);
    onBank(host, r.redds[0]);
    a.splashes.length = 0;
    run(a, host, activityRules.salmon.splash + 0.2);
    expect(a.splashes.some((p) => p.x === r.redds[0].x && p.z === r.redds[0].z)).toBe(true);
    // Not facing it: a hint, and not counted.
    onBank(host, r.redds[0]);
    const away = camera(host, r.redds[0]);
    expect(a.countRedd(host, { ...away, dx: -away.dx, dz: -away.dz })).toBe('tried');
    expect(r.redds[0].state).toBe('hidden');
    let fish = 0;
    for (const [i, redd] of r.redds.entries()) {
      onBank(host, redd);
      expect(a.countRedd(host, camera(host, redd))).toBe('counted');
      expect(redd.state).toBe('counted');
      fish += redd.fish;
      if (i < r.redds.length - 1) expect(host.messages.at(-1)).toMatch(new RegExp(`Redd ${i + 1} of 5: a female and (one male|two males)`));
    }
    // Done in no time: three stars, and the totals saved.
    expect(a.running).toBeNull();
    expect(a.progress.salmon).toEqual({ counts: 1, fish, stars: 3 });
    expect(new Activities(map, { storage }).progress.salmon).toEqual({ counts: 1, fish, stars: 3 });
  });

  it("can't count from too far, and wading near a redd scares its fish off, leaving the count unfinished", () => {
    const a = new Activities(map, { storage: new Memory() });
    a.season = 'winter';
    const host = new Woods();
    host.at(ash);
    a.finishTalk('ash', host, true, lineOf(a, 'Count salmon'));
    const r = a.running;
    if (r?.kind !== 'salmon') throw new Error('no count');
    onBank(host, r.redds[0], activityRules.salmon.reach + 8);
    expect(a.countRedd(host, camera(host, r.redds[0]))).toBe('tried');
    // Into the creek beside it.
    host.at({ x: r.redds[0].x + 3, z: r.redds[0].z });
    host.at({ x: r.redds[0].x, z: r.redds[0].z + 0.5 });
    run(a, host, 0.2);
    expect(r.redds[0].state).toBe('scared');
    expect(host.messages.at(-1)).toMatch(/scared them off/);
    for (const redd of r.redds.slice(1)) {
      onBank(host, redd);
      expect(a.countRedd(host, camera(host, redd))).toBe('counted');
    }
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toMatch(/4 of 5/);
    expect(a.progress.salmon).toMatchObject({ counts: 0, stars: 0 });
    expect(a.progress.salmon!.fish).toBeGreaterThan(0);
  });

  it('ends the count unfinished when time runs out', () => {
    const a = new Activities(map, { storage: new Memory() });
    a.season = 'winter';
    const host = new Woods();
    host.at(ash);
    a.finishTalk('ash', host, true, lineOf(a, 'Count salmon'));
    const r = a.running;
    if (r?.kind !== 'salmon') throw new Error('no count');
    run(a, host, r.limit + 1, 0.5);
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toMatch(/Out of time/);
  });

  it('sends you after a lost hiker at dusk: calls, E to help them up, they follow you back to Ash for stars', () => {
    const storage = new Memory();
    const a = new Activities(map, { storage });
    const host = new Woods();
    host.at(ash);
    a.finishTalk('ash', host, true, lineOf(a, 'Find a lost hiker'));
    const r = a.running;
    if (r?.kind !== 'hiker') throw new Error('no search');
    expect(a.takeDusk()).toBe(true);
    expect(a.takeDusk()).toBe(false);
    // Ash's marker is off while you're out on her job.
    expect(a.hasNews('ash')).toBe(false);
    const h = a.hiker!;
    const fromAsh = dist(h, ash);
    expect(fromAsh).toBeGreaterThanOrEqual(300);
    expect(fromAsh).toBeLessThanOrEqual(1500);
    const t = a.objective(host)!.target!;
    expect(t.radius).toBe(activityRules.lostHiker.circle);
    expect(dist(t, h)).toBeLessThanOrEqual(activityRules.lostHiker.offset + 1e-6);
    // They call out every 8 s.
    run(a, host, activityRules.lostHiker.call + 0.2);
    expect(host.messages.at(-1)).toMatch(/Hello\? Over here!/);
    expect(a.hikerCalls).toHaveLength(1);
    // E within 3 m, on foot.
    host.at({ x: h.x + 5, z: h.z });
    expect(a.hikerAction(host)).toBeNull();
    host.at({ x: h.x + 2, z: h.z });
    expect(a.hikerAction(host)).toBe('Help the hiker');
    a.helpHiker(host);
    expect(host.messages.at(-1)).toMatch(/Can you help me back/);
    // They hobble after you, no faster than 2 m/s, stopping 2 m behind.
    const start = { x: h.x, z: h.z };
    host.at({ x: h.x + 30, z: h.z });
    run(a, host, 5);
    expect(dist(a.hiker!, start)).toBeLessThanOrEqual(activityRules.lostHiker.follow * 5 + 0.2);
    run(a, host, 20);
    expect(dist(a.hiker!, host.active)).toBeCloseTo(activityRules.lostHiker.behind, 1);
    // Into a car with a seat, and to Ash.
    host.drive();
    run(a, host, 0.2);
    expect(a.hiker!.riding).toBe(true);
    host.at({ x: ash.x + 5, z: ash.z }, 0);
    run(a, host, 0.2);
    expect(a.running).toBeNull();
    expect(a.hiker).toBeNull();
    expect(a.progress.hikers).toEqual({ found: 1, stars: 3 });
    expect(new Activities(map, { storage }).progress.hikers).toEqual({ found: 1, stars: 3 });
  });

  it("won't squeeze into a car without a seat, and a rescue team finds them when time runs out", () => {
    const a = new Activities(map, { storage: new Memory() });
    const host = new Woods();
    host.at(ash);
    a.finishTalk('ash', host, true, lineOf(a, 'Find a lost hiker'));
    const r = a.running;
    if (r?.kind !== 'hiker') throw new Error('no search');
    const h = a.hiker!;
    host.at({ x: h.x + 2, z: h.z });
    a.helpHiker(host);
    host.drive();
    host.seats = 0;
    run(a, host, 0.5);
    expect(a.hiker!.riding).toBe(false);
    expect(host.messages.at(-1)).toMatch(/room/);
    run(a, host, r.limit + 1, 0.5);
    expect(a.running).toBeNull();
    expect(host.messages.at(-1)).toMatch(/rescue team/);
    expect(a.progress.hikers?.found ?? 0).toBe(0);
    expect(a.hiker).toBeNull();
  });

  it('has Ash mention the Last Clutch while it glows, thank you once it is smashed, and keep the count downstream of it (specs/55-muir-woods.md#the-last-clutch)', () => {
    const a = new Activities(map, { storage: new Memory() });
    const all = () => a.conversation('ash', 'Sam').map((l) => l.text).join(' ');
    let state: 'later' | 'out' | 'smashed' = 'later';
    a.clutch = () => state;
    expect(all()).not.toMatch(/green light/);
    state = 'out';
    expect(all()).toMatch(/green light up the creek at night, past the second bridge/);
    // The count's redds stay below it.
    a.season = 'winter';
    const host = new Woods();
    host.at(ash);
    const clutchAt = map.clutchAlong!;
    for (let k = 0; k < 4; k++) {
      a.finishTalk('ash', host, true, lineOf(a, 'Count salmon'));
      const r = a.running;
      if (r?.kind !== 'salmon') throw new Error('no count');
      expect(r.redds).toHaveLength(5);
      for (const d of r.redds) expect(d.along).toBeLessThan(clutchAt);
      a.quit(host);
    }
    state = 'smashed';
    expect(a.conversation('ash', 'Sam')[0].text).toMatch(/The creek's clear\. The coho will thank you too!/);
    a.finishTalk('ash', host, false, -1);
    expect(a.conversation('ash', 'Sam')[0].text).not.toMatch(/creek's clear/);
    expect(all()).not.toMatch(/green light/);
  });

  it("drops a salmon or hiker record that doesn't add up, keeping the rest", () => {
    const storage = new Memory();
    storage.setItem('anything-simulator.activities.v1', JSON.stringify({ rescues: 2, salmon: { counts: 1.5, fish: 3, stars: 2 }, hikers: { found: 2, stars: 3 } }));
    const p = loadActivityProgress(storage);
    expect(p.rescues).toBe(2);
    expect(p.salmon).toBeUndefined();
    expect(p.hikers).toEqual({ found: 2, stars: 3 });
    storage.setItem('anything-simulator.activities.v1', JSON.stringify({ hikers: { found: 2, stars: 4 } }));
    expect(loadActivityProgress(storage).hikers).toBeUndefined();
  });
});
