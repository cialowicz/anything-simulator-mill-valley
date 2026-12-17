// Grandma Dot's speedboat challenges (specs/47-speedboat-challenges.md).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Activities, loadActivityProgress } from '../../src/gameplay/activities';
import { activityMap, type ActivityMap } from '../../src/gameplay/activity-map';
import { ChallengeRun, challengeRules, loadChallenges, type Course } from '../../src/gameplay/challenges';
import { boatMapScale, dashResult, pacePose, splitGap } from '../../src/gameplay/dot';
import { millValleyLayout, type Layout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { specs, type BoatSpec } from '../../src/gameplay/vehicles';
import { Boat } from '../../src/physics/boat';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { parseMap, type MapJson, type MillValley } from '../../src/world/map';
import { readTerrain } from './map-files';

const speedboat = specs.speedboat as BoatSpec;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A made-up course heading -z: three gates, then a dock to stop at. */
function course(over: Partial<Course> = {}): Course {
  return {
    id: 'sugarRun',
    name: 'Test',
    craft: 'speedboat',
    vehicle: 'boat',
    level: 1,
    briefing: '',
    start: { x: 0, z: 0, yaw: 0 },
    rings: [0, 1, 2].map((i) => ({ x: 0, y: 0, z: -100 - 100 * i, dx: 0, dz: -1, radius: challengeRules.gate })),
    balloons: [],
    air: { thermals: [] },
    target: { x: 0, y: 0, z: -400, radius: challengeRules.dock },
    parts: { rings: 0, balloons: 0, climb: 0, time: 40, landing: 0, sugar: 60 },
    par: 30,
    ...over,
  };
}

const slalom = () => course({ id: 'slalom', target: undefined, parts: { rings: 60, balloons: 0, climb: 0, time: 40, landing: 0 } });

/** Moves the boat in straight lines, at whatever speed that takes. */
function sail(run: ChallengeRun) {
  let at = { x: 0, y: 0, z: 0 };
  return (to: { x: number; z: number }, o: { dt?: number; speed?: number; velocity?: { x: number; y: number; z: number }; crashed?: boolean } = {}) => {
    const dt = o.dt ?? 1;
    const next = { x: to.x, y: 0, z: to.z };
    run.step(dt, { from: at, to: next, onGround: false, speed: o.speed ?? Math.hypot(next.x - at.x, next.z - at.z) / dt, crashed: o.crashed ?? false, sink: 0, ...(o.velocity ? { velocity: o.velocity } : {}) });
    at = next;
  };
}

describe('buoy gates', () => {
  it('count in order, lose the one skipped, and only between the buoys', () => {
    const run = new ChallengeRun(slalom());
    const move = sail(run);
    move({ x: 0, z: -150 });
    expect(run.ringsFlown).toBe(1);
    move({ x: 40, z: -250 });
    expect(run.ringsFlown).toBe(1);
    move({ x: 0, z: -260 });
    move({ x: 0, z: -350 });
    expect(run.ringsFlown).toBe(2);
    // The slalom ends through its last gate, timed.
    expect(run.ended).toMatchObject({ reason: 'finished' });
    expect(run.ended!.parts.rings).toBeCloseTo(40, 0);
    expect(run.ended!.parts.time).toBe(40);
  });
});

describe('Dot and Ruth’s logbook', () => {
  it('compares tenths, even when the clocks are within a frame, and requires all gates', () => {
    expect(splitGap(51.6, 53)).toBe('1.4 s ahead');
    expect(splitGap(103.8, 103)).toBe('0.8 s behind');
    expect(splitGap(162.01, 162)).toBe('Level');
    expect(dashResult(161.9, 7).record).toBe(161.9);
    expect(dashResult(162, 7).line).toContain('Dead even');
    expect(dashResult(162.1, 7).line).toContain('0.1 s behind');
    expect(dashResult(161.97, 7).record).toBeUndefined();
    expect(dashResult(161.9, 6).record).toBeUndefined();
    expect(dashResult(161.9, 6).line).toContain('All 7 gates');
  });
});

describe('delivery', () => {
  it('requires the last tin gate and a stop, even right on the boundary', () => {
    const run = new ChallengeRun({ ...slalom(), target: course().target });
    const move = sail(run);
    move({ x: 40, z: -350 });
    move({ x: 0, z: -400 }, { speed: 1 });
    expect(run.ended).toBeNull();
    move({ x: 0, z: -280 });
    move({ x: 0, z: -375 }, { speed: 2 });
    expect(run.ended).toBeNull();
    move({ x: 0, z: -375 }, { speed: 1.9 });
    expect(run.ended).toMatchObject({ reason: 'delivered', total: 80 });
  });

  it('earns silver for a six-gate tin handoff at par', () => {
    const c = slalom();
    const gates = Array.from({ length: 8 }, (_, i) => ({ ...c.rings[0], z: -100 * (i + 1) }));
    const run = new ChallengeRun({ ...c, rings: gates, target: { ...course().target!, z: -900 } });
    const move = sail(run);
    for (const [i, g] of gates.entries()) move({ x: i === 2 || i === 5 ? 40 : 0, z: g.z }, { dt: 3 });
    move({ x: 0, z: -900 }, { dt: 6, speed: 0 });
    expect(run.ended).toMatchObject({ total: 85, medal: 'silver', parts: { rings: 45, time: 40 } });
  });

  it('gives silver for 75% delivered at par with no guide gates', () => {
    const run = new ChallengeRun(course());
    run.sugar = 0.75;
    sail(run)({ x: 25, z: -400 }, { speed: 1, dt: 30 });
    expect(run.ended).toMatchObject({ total: 85, medal: 'silver', parts: { sugar: 45, time: 40 } });
  });

  it('ends only stopped by the dock, not passing through, with points for the sugar and the time', () => {
    const run = new ChallengeRun(course());
    const move = sail(run);
    move({ x: 0, z: -400 }, { speed: 20 });
    expect(run.ended).toBeNull();
    move({ x: 0, z: -390 }, { speed: 1 });
    expect(run.ended).toMatchObject({ reason: 'delivered', sugar: 1, total: 100 });
    expect(run.ended!.parts).toMatchObject({ sugar: 60, time: 40 });
  });

  it('gives no sugar points or time points if it never gets there', () => {
    const run = new ChallengeRun(course());
    const move = sail(run);
    for (let t = 0; t < 2 * 30 + challengeRules.overtime + 1; t++) move({ x: 0, z: -50 }, { speed: 0 });
    expect(run.ended).toMatchObject({ reason: 'time', total: 0 });
  });
});

describe('the sugar', () => {
  const dt = 1 / 60;
  /** Steps `run` for `seconds` with the velocity `v(t)`. */
  function shake(run: ChallengeRun, seconds: number, v: (t: number) => { x: number; y?: number; z: number }) {
    const move = sail(run);
    for (let t = 0; t < seconds; t += dt) move({ x: 500, z: 500 }, { dt, speed: 20, velocity: { y: 0, ...v(t) } });
  }
  /** Turning at 40 m/s, `g` m/s² toward the middle. */
  const turning = (g: number) => (t: number) => ({ x: Math.sin((g / 40) * t) * 40, z: -Math.cos((g / 40) * t) * 40 });

  it('warns before any sugar spills and clears on a straight', () => {
    const run = new ChallengeRun(course());
    shake(run, 2, turning(5.5));
    expect(run.sugarWarning).toBe('Ease off');
    expect(run.sugar).toBe(1);
    shake(run, 2, turning(10));
    expect(run.sugarWarning).toBe('Spilling');
    shake(run, 3, () => ({ x: 0, z: -40 }));
    expect(run.sugarWarning).toBe('');
  });

  it('stays put at a steady speed and in gentle turns', () => {
    for (const v of [() => ({ x: 0, z: -40 }), turning(4)]) {
      const run = new ChallengeRun(course());
      shake(run, 10, v);
      expect(run.sugar).toBe(1);
    }
  });

  it('spills in hard turns, more the longer, and some at once from a knock', () => {
    const short = new ChallengeRun(course()),
      long = new ChallengeRun(course());
    shake(short, 3, turning(10));
    shake(long, 9, turning(10));
    expect(short.sugar).toBeLessThan(0.95);
    expect(long.sugar).toBeLessThan(short.sugar - 0.1);
    const knock = new ChallengeRun(course());
    shake(knock, 1, (t) => ({ x: 0, z: t < 0.5 ? -20 : -8 }));
    expect(knock.sugar).toBeLessThan(0.97);
    expect(knock.sugar).toBeGreaterThan(0.8);
  });

  it('is all lost capsizing, which ends the run', () => {
    const run = new ChallengeRun(course());
    sail(run)({ x: 0, z: -10 }, { crashed: true });
    expect(run.sugar).toBe(0);
    expect(run.ended).toMatchObject({ reason: 'crashed', total: 0 });
  });

  it('stays in a speedboat driven straight on calm water, and goes flying weaving at full rudder', () => {
    const world = flatWorld({ height: () => -12, waterLevel: 0, surface: 'water' });
    const boat = new Boat(speedboat);
    boat.place(world, 0, 0, 0);
    boat.body.wake();
    boat.driven = true;
    const run = new ChallengeRun(course({ target: { x: 1e6, y: 0, z: 1e6, radius: 1 }, par: 1000 }));
    const drive = (seconds: number, steer: (t: number) => number) => {
      for (let t = 0; t < seconds; t += dt) {
        boat.controls = { ...boat.controls, throttle: 1, steer: steer(t) };
        const before = boat.body.position;
        boat.step(dt / 2, world);
        boat.step(dt / 2, world);
        step(run, boat, before, dt);
      }
    };
    drive(30, () => 0);
    expect(run.sugar).toBeGreaterThan(0.99);
    drive(10, (t) => (Math.floor(t / 2.5) % 2 ? -1 : 1));
    expect(run.sugar).toBeLessThan(0.8);
  });
});

/** One step of a challenge from a boat's motion, as the game gives it. */
function step(run: ChallengeRun, boat: Boat, from: { x: number; y: number; z: number }, dt: number) {
  const b = boat.body;
  const v = b.velocity;
  run.step(dt, { from, to: b.position, onGround: false, speed: Math.hypot(v.x, v.z), crashed: b.up.y < 0.4, sink: 0, velocity: v });
}

describe('on the real map', () => {
  let world: MillValley;
  let layout: Layout;
  let map: ActivityMap;
  let courses: Course[];
  beforeAll(() => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    layout = millValleyLayout(world);
    map = activityMap(world, layout);
    courses = map.courses.filter((c) => c.craft === 'speedboat');
    // The real map takes a while to load, more on a busy machine.
  }, 120_000);

  it('has Grandma’s three challenges, numbered by level, worth 100 points each', () => {
    expect(courses.map((c) => [c.id, c.level])).toEqual([
      ['sugarRun', 1],
      ['slalom', 2],
      ['goldenGate', 3],
    ]);
    for (const c of courses) {
      const p = c.parts;
      expect(p.rings + p.balloons + p.climb + p.time + p.landing + (p.sugar ?? 0), c.id).toBe(100);
    }
    expect(courses.map((c) => c.rings.length)).toEqual([5, 8, 7]);
    expect(courses[0].target).toBeDefined();
    expect(courses.map(c => c.par)).toEqual([218, 105, 170]);
    expect(courses[1].target).toBeDefined();
    expect(courses[2].target).toBeUndefined();
  });

  it('keeps every gate, start and leg over deep water, clear of piers and houseboats', () => {
    const wl = world.waterLevel;
    const bad: string[] = [];
    for (const c of courses) {
      const points = [c.start, ...c.rings, ...(c.target ? [c.target] : [])];
      if (c.id === 'goldenGate') {
        const last = c.rings.at(-1)!;
        points.push({ ...last, x: last.x + last.dx * 300, z: last.z + last.dz * 300 });
      }
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = 0; d < length + 3; d += 3) {
          const x = a.x + ((b.x - a.x) * Math.min(d, length)) / length,
            z = a.z + ((b.z - a.z) * Math.min(d, length)) / length;
          if (wl - world.ground(x, z, wl - 1).y < 1.5 || world.solid(x, z, 3, wl - 0.5, wl + 1.5)) {
            bad.push(`${c.id} leg ${i} at ${Math.round(x)}, ${Math.round(z)}`);
            break;
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('stands Grandma on her dock by the finish, with the speedboat at Richardson Bay', () => {
    const dot = map.dot;
    const y = world.ground(dot.x, dot.z, 1e4).y;
    expect(y).toBeCloseTo(world.waterLevel + 0.45, 1);
    const corinthian = layout.marinas!.find((m) => m.name === 'Corinthian Yacht Club')!;
    expect(Math.hypot(dot.x - corinthian.x, dot.z - corinthian.z)).toBeLessThan(5);
    const target = courses[0].target!;
    expect(Math.hypot(dot.x - target.x, dot.z - target.z)).toBeLessThan(40);
    const boat = layout.vehicles.find((v) => v.id === courses[0].vehicle)!;
    expect(boat.model).toBe('speedboat');
    const marina = layout.marinas!.find((m) => m.name === 'Richardson Bay Marina')!;
    expect(Math.hypot(boat.x - marina.x, boat.z - marina.z)).toBeLessThan(60);
    const ayala = layout.marinas!.find(m => m.name === 'Ayala Cove Marina')!;
    for (const [i, c] of courses.entries()) {
      expect(c.vehicle).toBe(boat.id);
      const dock = [marina, corinthian, ayala][i];
      expect(Math.hypot(c.start.x - dock.x, c.start.z - dock.z)).toBeLessThan(250);
      const prev = courses[i - 1]?.target;
      if (prev) expect(Math.hypot(c.start.x - prev.x, c.start.z - prev.z)).toBeLessThan(250);
      expect(c.start.yaw).toBeCloseTo(Math.atan2(c.start.x - c.rings[0].x, c.start.z - c.rings[0].z));
    }
    expect(Math.hypot(courses[1].target!.x - ayala.x, courses[1].target!.z - ayala.z)).toBeLessThan(50);
    const without = activityMap(world, { ...layout, marinas: layout.marinas!.filter(m => m !== ayala) });
    expect(without.courses.filter(c => c.craft === 'speedboat').map(c => c.id)).toEqual(['sugarRun']);
  });

  it('keeps both upcoming gate markers on the 180 by 130 minimap', () => {
    for (const c of courses) {
      c.rings.slice(1).forEach((preview, i) => {
        const p = c.rings[i - 1] ?? c.start;
        const scale = boatMapScale(p, preview, 130);
        expect(Math.hypot(p.x - preview.x, p.z - preview.z) / scale).toBeLessThan(60);
        expect(Math.hypot(p.x - c.rings[i].x, p.z - c.rings[i].z) / scale).toBeLessThan(60);
      });
    }
  });

  it('never starts in another player’s boat, and an empty load offers only retry', () => {
    const game = new Simulation(world, layout);
    game.resume();
    const a = new Activities(map);
    const id = courses[0].vehicle!;
    expect(game.driveElsewhere(id)).toBe(true);
    a.finishTalk('dot', game, true, 1);
    expect(a.running).toBeNull();
    expect(game.notice).toBe('Boat in use');
    game.leftElsewhere(id);
    a.finishTalk('dot', game, true, 1);
    if (a.running?.kind !== 'challenge') throw new Error('No sugar run');
    const t = courses[0].target!;
    a.running.run.sugar = 0;
    game.boat!.place(world, t.x, t.z + 150, 0);
    a.step(0.1, game);
    expect(a.objective(game)?.text).toContain('Slow to a stop');
    expect(a.objective(game)?.target).toMatchObject({ x: t.x, z: t.z, radius: t.radius });
    game.boat!.place(world, t.x, t.z, 0);
    a.step(0.1, game);
    expect(a.result?.line).toContain('empty sack');
    expect(a.nextLeg).toBeNull();
    expect(a.retry(game)).toBe(true);
    game.boat!.place(world, t.x, t.z, 0);
    a.step(0.1, game);
    expect(a.nextLeg?.id).toBe('slalom');
    game.interact();
    a.step(0.1, game);
    expect(a.nextLeg).toBeNull();
  });

  it('paces the dash through both splits, starting alongside and vanishing at the line', () => {
    const c = courses[2];
    const start = pacePose(c, 0)!;
    expect(Math.hypot(start.x - c.start.x, start.z - c.start.z)).toBeGreaterThan(4);
    expect(pacePose(c, 53)).toMatchObject({ x: c.rings[2].x, z: c.rings[2].z });
    expect(pacePose(c, 103)).toMatchObject({ x: c.rings[4].x, z: c.rings[4].z });
    expect(pacePose(c, 162)).toBeNull();
    for (let t = 0; t < 162; t += 0.2) {
      const { x, z } = pacePose(c, t)!;
      expect(world.ground(x, z, world.waterLevel - 1).y).toBeLessThan(-1.5);
    }
  });

  it('can be talked to from a couple of meters down the dock, not beaten to it by a boat’s door', () => {
    const dot = map.dot;
    const game = new Simulation(world, layout);
    game.resume();
    const a = new Activities(map);
    let talked = '';
    game.story = { step: () => {}, talkable: (g) => a.talkable(g) };
    game.onTalk = (id) => void (talked = id);
    // Back along the dock toward the shore, facing her.
    for (const back of [1.5, 2, 2.5]) {
      talked = '';
      // Her yaw faces out over the water, so back along it is toward the shore.
      game.travel({ x: dot.x + Math.sin(dot.yaw) * back, z: dot.z + Math.cos(dot.yaw) * back, yaw: dot.yaw });
      expect(game.walker.y, `${back} m back`).toBeCloseTo(world.waterLevel + 0.45, 1);
      game.step(1 / 60, new Set());
      game.interact();
      expect(talked, `${back} m back`).toBe('dot');
    }
  });

  it('keeps the fastest clean dash independently of medals and resets all splits', () => {
    const game = new Simulation(world, layout);
    game.resume();
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const a = new Activities(map, { storage, playerName: () => 'Sam' });
    a.progress.challenges.goldenGate = { best: 100, medal: 'gold' };
    expect(a.conversation('dot', 'Sam')[3].text).toContain('2:42.0');
    a.finishTalk('dot', game, true, 3);
    const race = (time: number, skip = 0) => {
      const c = courses[2];
      const run = a.running;
      if (run?.kind !== 'challenge') throw new Error('failed to start');
      expect(run.run.next).toBe(0);
      expect(run.run.clock).toBe(0);
      for (const [i, gate] of c.rings.entries()) {
        if (i + 1 === skip) continue;
        for (const side of [-1, 1]) {
          game.boat!.place(world, gate.x + gate.dx * side, gate.z + gate.dz * side, 0);
          a.step(time / (2 * (7 - Number(!!skip))), game);
        }
      }
      expect(a.result?.ended.reason).toBe('finished');
    };
    race(161.8);
    expect(a.result?.line).toContain('pencil');
    a.retry(game);
    race(161.9);
    expect(a.result?.line).toContain('again');
    a.retry(game);
    race(157, 1);
    expect(a.result?.line).toContain('All 7 gates');
    expect(loadActivityProgress(storage, map).dashRecord).toEqual({ name: 'Sam', time: 161.8 });
    expect(a.conversation('dot', 'Sam')[3].text).toContain('Sam 2:41.8');
  });

  it('leaves them out without the docks', () => {
    const bare = activityMap(world);
    expect(bare.courses.filter((c) => c.craft === 'speedboat')).toEqual([]);
    expect(bare.dot.x).toBeGreaterThan(1e6);
  });

  /** Steers for each gate in turn, then pulls up at the finish, easing off for sharp turns. */
  function autopilot(c: Course, rudder: number, cruise = 45) {
    const boat = new Boat(speedboat);
    const water: PhysicsWorld = world;
    boat.place(water, c.start.x, c.start.z, c.start.yaw);
    boat.body.wake();
    boat.driven = true;
    const run = new ChallengeRun(c);
    const dt = 1 / 60;
    while (!run.ended) {
      const p = boat.body.position;
      const goal = c.rings[run.next] ?? c.target ?? c.rings[c.rings.length - 1];
      const d = Math.hypot(goal.x - p.x, goal.z - p.z);
      const speed = Math.hypot(boat.body.velocity.x, boat.body.velocity.z);
      const err = wrap(Math.atan2(-(goal.x - p.x), -(goal.z - p.z)) - boat.body.yaw);
      const steer = clamp(-err * 2, -rudder, rudder);
      // Coming in to the dock, slow down in time; turning hard, ease off.
      const docking = run.next >= c.rings.length && c.target !== undefined;
      const want = docking ? clamp(d / 7, 1.2, 30) : Math.abs(err) > 0.12 ? 22 : cruise;
      const throttle = speed < want ? 1 : docking && speed > want + 1 && boat.body.velocity.dot(boat.body.forward) > 0 ? -1 : 0;
      boat.controls = { ...boat.controls, throttle, steer };
      const before = boat.body.position;
      boat.step(dt / 2, water);
      boat.step(dt / 2, water);
      step(run, boat, before, dt);
      expect(water.waterLevel - water.ground(p.x, p.z, water.waterLevel - 1).y, `${c.id} aground at ${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(0.9);
    }
    return run;
  }

  it('can be driven: every course finishes, and gentle turns earn at least silver for the sugar', () => {
    for (const c of courses) {
      // Gentle with the sugar aboard; full rudder in the races, easing off for the weave.
      const run = c.parts.sugar ? autopilot(c, 0.6) : autopilot(c, 1, c.id === 'slalom' ? 26 : 45);
      expect(run.ended!.reason, c.id).toBe(c.target ? 'delivered' : 'finished');
      expect(run.ringsFlown, c.id).toBe(c.rings.length);
      expect(run.ended!.total, c.id).toBeGreaterThanOrEqual(70);
      if (c.id === 'goldenGate') expect(run.clock).toBeLessThan(161.95);
    }
  }, 120_000);

  it('puts you in the speedboat when you take one on, and saves your best', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const game = new Simulation(world, layout);
    game.resume();
    const a = new Activities(map, { storage });
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        game.step(1 / 60, new Set());
        a.step(1 / 60, game);
      }
    };
    expect(a.hasNews('dot')).toBe(true);
    const lines = a.conversation('dot', 'Kid');
    expect(lines[0].choices!.map((x) => x.label).join()).toContain('Sugar Run');
    expect(lines[1].text).toContain('sugar');
    a.finishTalk('dot', game, true, 1);
    const c = courses[0];
    expect(game.mode).toBe(c.vehicle);
    expect(Math.hypot(game.active.x - c.start.x, game.active.z - c.start.z)).toBeLessThan(2);
    run(0.5);
    expect(a.running?.kind).toBe('challenge');
    expect(a.objective(game)!.text).toContain('sugar 100%');
    // Out of the boat: abandoned. R puts you back at the start.
    game.interact();
    run(0.2);
    expect(a.running).toBeNull();
    run(3);
    expect(a.retry(game)).not.toBe(false);
    expect(game.mode).toBe(c.vehicle);
    expect(a.running?.kind).toBe('challenge');
    // At Grandma's dock, stopped: delivered, and saved.
    const boat = game.boat!;
    boat.place(world, c.target!.x, c.target!.z, 0);
    run(0.2);
    expect(a.running).toBeNull();
    expect(a.result!.ended.reason).toBe('delivered');
    expect(a.progress.challenges.sugarRun.best).toBeGreaterThanOrEqual(90);
    expect(loadActivityProgress(storage, map).challenges.sugarRun.medal).toBe('gold');
    expect(a.nextLeg?.id).toBe('slalom');
    a.season = 'winter';
    a.frozen = (x, z) => x === courses[1].target!.x && z === courses[1].target!.z;
    expect(a.continueTrip(game, courses[1])).toBe(false);
    a.season = 'summer';
    expect(a.continueTrip(game, courses[1])).toBe(true);
    expect(a.nextLeg).toBeNull();
    expect(a.objective(game)?.text).toContain('Ayala Cove');
    expect(a.objective(game)?.target).toMatchObject({ preview: { x: courses[1].rings[1].x } });
    expect(a.retry(game)).toBe(true);
    expect(game.active.x).toBeCloseTo(courses[1].start.x);
    const t = courses[1].target!;
    const gate = courses[1].rings[7];
    for (const sign of [-1, 1]) {
      boat.place(world, gate.x + sign * gate.dx, gate.z + sign * gate.dz, 0);
      a.step(0.1, game);
    }
    boat.place(world, t.x, t.z, 0);
    a.step(0.1, game);
    expect(a.nextLeg?.id).toBe('goldenGate');
    a.step(30.1, game);
    expect(a.nextLeg).toBeNull();
  }, 120_000);
});

describe('saving', () => {
  it('never derives a record from an old score or malformed time', () => {
    const read = (dashRecord?: unknown) => loadActivityProgress({ getItem: () => JSON.stringify({ challenges: { goldenGate: { best: 100, medal: 'gold' } }, dashRecord }), setItem: () => {} });
    for (const time of [undefined, 'bad', -1, 0, 162, 163]) expect(read({ name: 'Sam', time }).dashRecord).toBeUndefined();
    expect(read().dashRecord).toBeUndefined();
    expect(read({ name: 'Sam', time: 161.9 }).dashRecord).toEqual({ name: 'Sam', time: 161.9 });
  });

  it('loads the boat challenges’ bests back', () => {
    expect(loadChallenges({ sugarRun: { best: 92, medal: 'gold' }, slalom: { best: 55, medal: 'bronze' }, goldenGate: { best: 10, medal: null } })).toEqual({
      sugarRun: { best: 92, medal: 'gold' },
      slalom: { best: 55, medal: 'bronze' },
      goldenGate: { best: 10, medal: null },
    });
  });
});
