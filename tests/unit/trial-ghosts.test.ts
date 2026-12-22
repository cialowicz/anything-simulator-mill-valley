// The ghosts of your best runs on time trials and rally stages (specs/24-activities.md#ghosts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Activities, type ActivityHost } from '../../src/gameplay/activities';
import { activityMap, resample, type Trial } from '../../src/gameplay/activity-map';
import { driveAs } from '../../src/gameplay/driving-model';
import { PathRecorder, readPath } from '../../src/gameplay/ghost-path';
import type { LapCar } from '../../src/gameplay/hot-laps';
import { saveKeys } from '../../src/gameplay/saves';
import { ghostRules, TrialGhosts } from '../../src/gameplay/trial-ghosts';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Car } from '../../src/physics/car';
import { parseMap } from '../../src/world/map';
import { readTerrain } from './map-files';

const terrain = readTerrain();
const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), terrain.slice().buffer as ArrayBuffer);
const map = activityMap(world);
const trial = map.trials[0];
const key = saveKeys.trialGhosts.key;

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}

/** Down `t` at `speed`, from its line to its finish. */
function setUp(storage = memory()) {
  let car: LapCar | null = null;
  const ghosts = new TrialGhosts(map.trials, storage, () => car);
  const pose = (t: Trial, along: number, k: string): LapCar => {
    const p = resample(t.points, 1), i = Math.min(p.length - 2, Math.floor(along)), a = p[i], b = p[i + 1], f = Math.min(1, along - i);
    return { id: 'mine', key: k, x: a.x + (b.x - a.x) * f, y: 5, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(a.x - b.x, a.z - b.z), trailer: 0 };
  };
  const run = (speed: number, k = 'sport', t = trial, look: (car: LapCar, time: number) => LapCar | null = (c) => c) => {
    const length = resample(t.points, 1).length - 1, total = length / speed, dt = 1 / 20;
    car = look(pose(t, 0, k), 0);
    ghosts.line(t.id);
    ghosts.go();
    let time = 0;
    while (time < total) {
      time = Math.min(total, time + dt);
      car = look(pose(t, time * speed, k), time);
      ghosts.step(time);
    }
    return ghosts.finish(total, t.gates.map((_, i) => (total * (i + 1)) / t.gates.length));
  };
  /** The run you'd chase on `t` in `k`. */
  const chase = (k: string, t = trial) => {
    car = pose(t, 0, k);
    return ghosts.line(t.id);
  };
  return { storage, ghosts, run, chase, length: resample(trial.points, 1).length - 1 };
}

describe('the run you chase', () => {
  it('is your best in the vehicle you’re in, or else your quickest in any', () => {
    const t = setUp();
    expect(t.chase('sport')).toBeNull();
    t.run(20, 'sport');
    t.run(25, 'grpb');
    t.run(22, 'pickup');
    expect(t.chase('sport')).toMatchObject({ model: 'sport', name: specs.sport.name });
    expect(t.chase('sport')!.time).toBeCloseTo(t.length / 20, 2);
    expect(t.chase('bus')).toMatchObject({ model: 'grpb' });
    // The other routes have none.
    expect(t.chase('sport', map.trials[1])).toBeNull();
  });

  it('is only replaced by a quicker one', () => {
    const t = setUp();
    expect(t.run(20)).toBe(true);
    expect(t.run(18)).toBe(false);
    expect(t.chase('sport')!.time).toBeCloseTo(t.length / 20, 2);
    expect(t.run(24)).toBe(true);
    expect(t.chase('sport')!.time).toBeCloseTo(t.length / 24, 2);
  });

  it('keeps Realistic apart', () => {
    const t = setUp();
    t.run(25, 'sport');
    t.run(20, 'sport:realistic');
    expect(t.chase('sport:realistic')).toMatchObject({ model: 'sport' });
    expect(t.chase('sport:realistic')!.time).toBeCloseTo(t.length / 20, 2);
    expect(t.chase('sport')!.time).toBeCloseTo(t.length / 25, 2);
  });

  it('starts at the line as the clock does, and is gone past its finish', () => {
    const t = setUp();
    t.run(20);
    const g = t.chase('sport')!;
    expect(Math.hypot(g.at(0)!.x - trial.points[0].x, g.at(0)!.z - trial.points[0].z)).toBeLessThan(0.1);
    const end = trial.points.at(-1)!;
    expect(Math.hypot(g.at(g.time)!.x - end.x, g.at(g.time)!.z - end.z)).toBeLessThan(1.5);
    expect(g.at(g.time + 0.1)).toBeNull();
  });
});

describe('a run that isn’t kept', () => {
  it('has a jump in it', () => {
    const t = setUp();
    expect(t.run(20, 'sport', trial, (c, time) => (time > 10 ? { ...c, x: c.x + 60 } : c))).toBe(false);
    expect(t.chase('sport')).toBeNull();
  });

  it('changed the driving model, or the vehicle, on the way', () => {
    const t = setUp();
    t.run(20, 'sport', trial, (c, time) => (time > 10 ? { ...c, key: 'sport:realistic' } : c));
    t.run(20, 'sport', trial, (c, time) => (time > 10 ? { ...c, id: 'another' } : c));
    t.run(20, 'sport', trial, (c, time) => (time > 10 && time < 12 ? null : c));
    expect(t.chase('sport')).toBeNull();
    expect(t.storage.data.size).toBe(0);
  });
});

describe('the save', () => {
  it('reads back whenever the finish falls between two samples', () => {
    // One finishing up to 0.02 s after a sample used to be taken for damaged: one lap in eleven.
    const at = (t: number) => ({ x: 20 * t, y: 0, z: 0, yaw: 0, trailer: 0 });
    for (let ms = 60_000; ms <= 60_400; ms += 1) {
      const time = ms / 1000, r = new PathRecorder(at(0));
      r.record(time, { time: 0, at: at(0) }, { time, at: at(time) });
      expect(readPath(r.finish(time, at(time))), `${time}`).not.toBeNull();
    }
  });

  it('loads back, and a four-minute run is under 30 KB', () => {
    const storage = memory(), long = map.trials.find((x) => x.id === 'alpine')!;
    const t = setUp(storage);
    t.run(long.length / 240, 'grpb', long);
    expect(storage.data.get(key)!.length).toBeLessThan(30_000);
    const before = t.chase('grpb', long)!, after = setUp(storage).chase('grpb', long)!;
    expect(after.time).toBe(before.time);
    expect(after.splits).toEqual(before.splits);
    expect(after.at(100)).toEqual(before.at(100));
  });

  it('keeps the four vehicles raced last on a route, and always the quickest', () => {
    const storage = memory(), t = setUp(storage);
    const keys = ['grpb', 'sport', 'pickup', 'bus', 'sedan', 'wrc'];
    keys.forEach((k, i) => t.run(k === 'grpb' ? 30 : 20 + i / 10, k));
    const runs = JSON.parse(storage.data.get(key)!).runs[trial.id] as object;
    expect(Object.keys(runs)).toHaveLength(ghostRules.vehicles);
    expect(Object.keys(runs).sort()).toEqual(['bus', 'grpb', 'sedan', 'wrc']);
  });

  it('drops a damaged run, or one from another road, and keeps the rest', () => {
    const storage = memory(), t = setUp(storage);
    t.run(20, 'sport');
    t.run(21, 'bus');
    t.run(22, 'sedan');
    t.run(23, 'pickup');
    const saved = JSON.parse(storage.data.get(key)!);
    const runs = saved.runs[trial.id];
    runs.sport.path[0] += 100_000;
    runs.bus.splits.pop();
    runs.sedan.path[40] = 'x';
    saved.runs[map.trials[1].id] = { pickup: runs.pickup };
    saved.runs.nowhere = { pickup: runs.pickup };
    saved.runs[trial.id].hovercraft = runs.pickup;
    storage.data.set(key, JSON.stringify(saved));
    const again = setUp(storage);
    expect(again.chase('sport')).toMatchObject({ model: 'pickup' });
    expect(again.chase('bus')).toMatchObject({ model: 'pickup' });
    expect(again.chase('hovercraft')).toMatchObject({ model: 'pickup' });
    expect(again.chase('pickup', map.trials[1])).toBeNull();
    for (const junk of ['', '{', 'null', '[]', '{"version":2}', '{"version":1,"runs":[3]}', `{"version":1,"runs":{"${trial.id}":null}}`]) {
      storage.data.set(key, junk);
      expect(setUp(storage).chase('sport')).toBeNull();
    }
  });

  it('goes on without a browser’s storage', () => {
    const t = setUp({ ...memory(), getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } });
    t.run(20);
    expect(t.chase('sport')).not.toBeNull();
  });
});

describe('racing with it', () => {
  /** The first 300 m of the route with a gate halfway and one at the end, really driven. */
  const points = resample(trial.points, 5).slice(0, 61);
  const gate = (i: number) => ({ ...trial.gates[0], x: points[i].x, z: points[i].z, dx: 0, dz: 0 });
  const short: Trial = { ...trial, points: points.map((p) => ({ ...trial.points[0], ...p })), length: 300, gates: [gate(30), gate(60)] };

  function racer(storage = memory(), model: 'sport' | 'grpb' = 'grpb') {
    const a = new Activities({ ...map, trials: [short] }, { storage });
    const messages: string[] = [];
    const car = new Car(specs[model] as CarSpec);
    driveAs(car, 'default');
    car.driven = car.controls.player = true;
    const state = { key: model as string };
    const host = {
      mode: 'mine', time: 0, helpless: false, car, needsTow: false, carLength: car.spec.length,
      get active() {
        return { x: car.body.position.x, z: car.body.position.z, yaw: car.body.yaw, speed: car.speed };
      },
      message: (m: string) => void messages.push(m),
      placeVehicle: (x: number, z: number, yaw: number) => {
        car.place(world, x, z, yaw);
        car.body.wake();
        return true;
      },
    } as unknown as ActivityHost;
    a.ghosts = new TrialGhosts([short], storage, () => {
      const { x, y, z } = car.body.position;
      return { id: 'mine', key: state.key, x, y, z, yaw: car.body.yaw, trailer: 0 };
    });
    car.place(world, short.start.x, short.start.z, Math.atan2(-short.start.dx, -short.start.dz));
    /** E, the countdown, and down the road with the gas at `gas`; where it was at each moment. */
    const drive = (gas: number) => {
      if (!a.retry(host)) a.race(host);
      const was: { t: number; x: number; y: number; z: number }[] = [];
      for (let n = 0; n < 60 * 60 && a.running; n++) {
        const r = a.running, go = r.kind === 'trial' && r.phase === 'run';
        const { position: at, forward: f, right: rt } = car.body;
        const i = points.reduce((m, p, k) => (Math.hypot(p.x - at.x, p.z - at.z) < Math.hypot(points[m].x - at.x, points[m].z - at.z) ? k : m), 0);
        const aim = points[Math.min(60, i + 3)], dx = aim.x - at.x, dz = aim.z - at.z;
        car.controls = { ...car.controls, steer: Math.max(-1, Math.min(1, 2 * Math.atan2(dx * rt.x + dz * rt.z, dx * f.x + dz * f.z))), throttle: go && car.speed < 18 ? gas : 0, brake: go ? 0 : 1, handbrake: !go };
        car.step(1 / 60, world);
        a.step(1 / 60, host);
        if (a.running?.kind === 'trial' && a.running.phase === 'run') {
          const { x, y, z } = car.body.position;
          was.push({ t: a.running.clock, x, y, z });
        }
      }
      expect(a.running).toBeNull();
      return was;
    };
    return { a, host, messages, state, drive };
  }

  it('plays a driven run back within 20 cm of where the car was, from Go to the finish', () => {
    const r = racer();
    const was = r.drive(1);
    expect(r.a.ghostPose).toBeNull();
    expect(r.a.retry(r.host)).toBe(true);
    const ghost = r.a.ghosts!.ghost!;
    expect(ghost.model).toBe('grpb');
    for (const p of was) {
      const g = ghost.at(p.t)!;
      expect(Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z)).toBeLessThan(0.2);
    }
    // On the grid it isn't drawn; at Go it's where you are, and it leaves without you.
    expect(r.a.objective(r.host)!.text).toMatch(new RegExp(`get ready · chasing 0:\\d\\d\\.\\d in the ${specs.grpb.name}$`));
    expect(r.a.ghostPose).toBeNull();
    for (let i = 0; i < 4.2 * 60; i++) r.a.step(1 / 60, r.host);
    const at = r.a.ghostPose!;
    expect(Math.hypot(at.x - r.host.active.x, at.z - r.host.active.z)).toBeLessThan(1);
    for (let i = 0; i < 5 * 60; i++) r.a.step(1 / 60, r.host);
    const on = r.a.ghostPose!;
    expect(Math.hypot(on.x - r.host.active.x, on.z - r.host.active.z)).toBeGreaterThan(15);
  });

  it('splits against it, and says whose best it is when that isn’t the record', () => {
    const r = racer();
    r.drive(1);
    // The record itself: "your best".
    r.messages.length = 0;
    r.drive(0.4);
    expect(r.messages.find((m) => m.startsWith('Checkpoint 1'))).toMatch(/ s behind your best$/);
    // Another vehicle, slower, with nothing of its own yet, chases the record; then its own.
    r.state.key = 'sport';
    r.messages.length = 0;
    r.drive(0.4);
    expect(r.messages.at(-1)).toContain(`Your best in the ${specs.sport.name}!`);
    r.messages.length = 0;
    r.drive(0.55);
    expect(r.messages.find((m) => m.startsWith('Checkpoint 1'))).toMatch(new RegExp(` s ahead of your best in the ${specs.sport.name}$`));
    expect(r.messages.at(-1)).toMatch(/ s off your best\./);
  });
});
