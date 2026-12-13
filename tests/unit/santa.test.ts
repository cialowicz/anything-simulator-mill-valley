// Santa (specs/48-seasons.md#santa).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeliveryRound, SantaFarewell, SantaQuest, deliveryRounds, freshSanta, nearestWaiting, nextRound, outsideRound, roundBriefing, roundTargets, roundUnlocked, sanitizeSanta, santaRules, throwingPresents } from '../../src/gameplay/santa';
import { namesKeys } from '../../src/controls/touch-layout';
import { hasHolidayLights, holidayRules } from '../../src/world/holiday-lights';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { Gyro } from '../../src/physics/gyro';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { V3, clamp } from '../../src/physics/math';
import { mouseAim } from '../../src/physics/plane';
import { arcadeLaw, freshHold, readPilot } from '../../src/gameplay/flight-laws';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const dry = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 1 && !world.buildingNear(x, z, 3) && !world.roadAt(x, z);

class Memory {
  data: Record<string, string> = {};
  getItem(k: string) {
    return this.data[k] ?? null;
  }
  setItem(k: string, v: string) {
    this.data[k] = v;
  }
}

describe("Santa's rescue", () => {
  const road = (x: number, z: number) => !!world.roadAt(x, z);
  it('runs from Juniper to Santa, three groups of reindeer, Hal driving the runners up and the sleigh, in winter only', () => {
    const storage = new Memory();
    const q = new SantaQuest(dry, storage, undefined, undefined, road);
    const r = q.places;
    expect(q.action(r.juniper, 'summer')).toBeNull();
    expect(q.action({ x: 0, z: 0 }, 'winter')).toBeNull();
    q.action(r.juniper, 'winter')!.run();
    expect(q.progress.step).toBe('santa');
    expect(q.objective('winter')?.target).toMatchObject(r.crash);
    q.action(r.crash, 'winter')!.run();
    expect(q.progress.step).toBe('reindeer');
    expect(q.spots).toHaveLength(8);
    // Three trips: E by any of a group brings the whole group.
    let trips = 0;
    while (q.missing().length) {
      const deer = q.missing().at(-1)!;
      const group = q.missing().filter((d) => q.groupOf[d.i] === q.groupOf[deer.i]);
      expect(q.objective('winter')?.target).toMatchObject({ label: 'Reindeer' });
      expect(q.action(deer, 'winter')?.label).toBe('Lead the reindeer home');
      q.action(deer, 'winter')!.run();
      trips++;
      expect(q.herd.size).toBe(group.length);
      expect(q.objective('winter')?.target).toMatchObject({ x: r.crash.x, z: r.crash.z });
      q.step(0.1, { x: deer.x + 5, z: deer.z, yaw: 0 });
      for (const f of q.herd.values()) expect(f.speed).toBeGreaterThan(0);
      for (let t = 0; t < 1; t += 0.1) q.step(0.1, { x: deer.x + 5, z: deer.z, yaw: 0 });
      for (const f of q.herd.values()) expect(Math.hypot(f.x - deer.x - 5, f.z - deer.z)).toBeLessThan(14);
      for (let t = 0; t < 3; t += 0.1) q.step(0.1, { x: r.crash.x, z: r.crash.z, yaw: 0 });
      expect(q.herd.size).toBe(0);
    }
    expect(trips).toBe(3);
    // Hal drives the runners up: he's on the road below the crash, not downtown.
    expect(q.progress.step).toBe('runners');
    const up = q.halAt();
    expect(Math.hypot(up.x - r.crash.x, up.z - r.crash.z)).toBeLessThan(300);
    expect(q.action(r.hal, 'winter')).toBeNull();
    expect(q.objective('winter')?.target).toMatchObject({ x: up.x, z: up.z, label: 'Hal' });
    q.action(up, 'winter')!.run();
    expect(q.progress.step).toBe('fix');
    expect(q.halAt()).toEqual(up);
    q.action(r.crash, 'winter')!.run();
    expect(q.progress.step).toBe('ready');
    // The runners on, he's back by the plow downtown.
    expect(q.halAt()).toEqual(r.hal);
    // Saved, and loaded again.
    expect(new SantaQuest(dry, storage).progress).toEqual(q.progress);
  });

  it('puts the reindeer in three groups close by the sleigh, on open dry ground', () => {
    const q = new SantaQuest(dry);
    const c = q.places.crash;
    expect(q.spots).toHaveLength(8);
    const sizes = [0, 1, 2].map((g) => q.groupOf.filter((k) => k === g).length);
    expect(sizes.sort()).toEqual([2, 3, 3]);
    const middles = [0, 1, 2].map((g) => {
      const members = q.spots.filter((_, i) => q.groupOf[i] === g);
      return { x: members.reduce((a, p) => a + p.x, 0) / members.length, z: members.reduce((a, p) => a + p.z, 0) / members.length, members };
    });
    for (const m of middles) for (const p of m.members) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeLessThanOrEqual(8);
    for (const a of middles) for (const b of middles) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(60);
    for (const p of q.spots) {
      expect(dry(p.x, p.z)).toBe(true);
      expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThanOrEqual(150);
    }
    for (const p of Object.values(q.places)) expect(dry(p.x, p.z)).toBe(true);
    expect(Math.hypot(q.places.juniper.x - santaRules.juniper.x, q.places.juniper.z - santaRules.juniper.z)).toBeLessThan(60);
  });

  it('has Hal park the plow on the road nearest the crash, standing beside it off the road', () => {
    const q = new SantaQuest(dry, undefined, undefined, undefined, road);
    const { halUp, crash } = q.places;
    const plow = q.plowUp!;
    expect(plow).not.toBeNull();
    expect(road(plow.x, plow.z)).toBe(true);
    expect(Math.hypot(plow.x - crash.x, plow.z - crash.z)).toBeLessThan(300);
    expect(Math.hypot(halUp.x - plow.x, halUp.z - plow.z)).toBeLessThan(12);
    expect(dry(halUp.x, halUp.z)).toBe(true);
    // Parked along the road: a few meters ahead and behind are road too.
    for (const s of [-5, 5]) expect(road(plow.x - Math.sin(plow.yaw) * s, plow.z - Math.cos(plow.yaw) * s)).toBe(true);
    // Without roads to go by, he waits downtown.
    expect(new SantaQuest(dry).places.halUp).toEqual(new SantaQuest(dry).places.hal);
  });

  it('holds the night from Juniper’s talk to the drop-off, and for a round flown again', () => {
    const q = new SantaQuest(dry);
    expect(q.nightHeld('winter', false)).toBe(false);
    q.action(q.places.juniper, 'winter')!.run();
    for (const step of ['santa', 'reindeer', 'runners', 'fix', 'ready'] as const) {
      q.progress.step = step;
      expect(q.nightHeld('winter', false), step).toBe(true);
      expect(q.nightHeld('summer', false), step).toBe(false);
    }
    // Flown and dropped off: the night's over, until another round.
    q.finishRound(60);
    expect(q.nightHeld('winter', false)).toBe(false);
    expect(q.nightHeld('winter', true)).toBe(true);
  });

  it('drops bad saved data', () => {
    expect(sanitizeSanta({ step: 'sleigh', found: [1, 1, 99, 'x'], best: 400, bests: { millValley: 80, bay: 'x', moon: 5 } })).toEqual({ ...freshSanta(), found: [1], bests: { millValley: 80 } });
    expect(sanitizeSanta('nonsense')).toEqual(freshSanta());
    expect(sanitizeSanta({ step: 'ready' }).found).toHaveLength(8);
  });
});

describe("Santa's rescue in co-op", () => {
  it('plays the party’s rescue, sending each step and reindeer home, and leaves your own save alone', () => {
    const storage = new Memory();
    const q = new SantaQuest(dry, storage);
    q.action(q.places.juniper, 'winter')!.run();
    const sent: unknown[] = [];
    // The party is further along: Santa's dug out, and reindeer 3 is home.
    expect(q.joinParty({ step: 'reindeer', found: [3] }, { send: (s) => sent.push(s) })).toBe(true);
    expect(q.inParty).toBe(true);
    expect(q.progress).toMatchObject({ step: 'reindeer', found: [3] });
    expect(q.missing().map((d) => d.i)).not.toContain(3);
    // Leading one home here goes to the party, not into your own save.
    const deer = q.missing()[0];
    const group = q.missing().filter((d) => q.groupOf[d.i] === q.groupOf[deer.i]).map((d) => d.i);
    q.action(deer, 'winter')!.run();
    for (let t = 0; t < 3; t += 0.1) q.step(0.1, { x: q.places.crash.x, z: q.places.crash.z, yaw: 0 });
    expect(sent.at(-1)).toEqual({ step: 'reindeer', found: [...group, 3].sort((a, b) => a - b) });
    expect(new SantaQuest(dry, storage).progress).toMatchObject({ step: 'santa', found: [] });
    // A friend brings two more home: merged in, and one you're leading that's home already stops following.
    const other = q.missing()[0];
    q.action(other, 'winter')!.run();
    expect(q.herd.has(other.i)).toBe(true);
    q.partyUpdate({ step: 'reindeer', found: [3, other.i, 7] });
    expect(q.progress.found).toEqual([...new Set([3, ...group, other.i, 7])].sort((a, b) => a - b));
    expect(q.herd.has(other.i)).toBe(false);
    // An older step from the server doesn't take you back.
    q.partyUpdate({ step: 'santa', found: [] });
    expect(q.progress.step).toBe('reindeer');
    // Back to your own rescue, as saved.
    q.leaveParty();
    expect(q.inParty).toBe(false);
    expect(q.progress).toMatchObject({ step: 'santa', found: [] });
  });

  it('keeps delivery rounds your own: flown in co-op, they count in your save', () => {
    const storage = new Memory();
    const q = new SantaQuest(dry, storage);
    q.joinParty({ step: 'ready', found: [0, 1, 2, 3, 4, 5, 6, 7] }, { send: () => {} });
    q.finishRound(80, 'millValley');
    expect(new SantaQuest(dry, storage).progress).toMatchObject({ step: 'meet', rounds: 1, bests: { millValley: 80 } });
    q.leaveParty();
    expect(q.progress).toMatchObject({ step: 'meet', rounds: 1, best: 80 });
  });
});

describe('the delivery round', () => {
  const flat = () => 0;
  const still = { x: 0, y: 0, z: 0 };
  it('throws presents with Space or the primary fire button, and nothing else', () => {
    expect(throwingPresents(new Set(['Space']))).toBe(true);
    expect(throwingPresents(new Set(['Mouse0']))).toBe(true);
    expect(throwingPresents(new Set(['Mouse2', 'KeyW']))).toBe(false);
    expect(throwingPresents(new Set())).toBe(false);
  });

  it('flings about 25 presents a second while Space is held', () => {
    const round = new DeliveryRound([{ x: 0, z: 0 }]);
    for (let t = 0; t < 2; t += 0.01) round.drop(0.01, true, { x: 0, y: 60, z: 0 }, { x: 25, y: 0, z: 0 });
    expect(round.presents.length).toBeGreaterThanOrEqual(45);
    expect(round.presents.length).toBeLessThanOrEqual(55);
  });

  it('lands a present dropped at 25 m/s from 60 m with no spray within 10 m of where its fall line says', () => {
    const round = new DeliveryRound([{ x: 1000, z: 1000 }], 240, 180, { side: 0, along: 0, up: 0 });
    round.drop(0.05, true, { x: 0, y: 60, z: 0 }, { x: 25, y: 0, z: 0 });
    for (let t = 0; t < 6; t += 0.01) round.step(0.01, flat, { x: 0, z: 0 });
    const p = round.presents[0];
    expect(p.landed).toBe(true);
    // In a vacuum: 25 m/s for √(2·59.5 / g) s.
    const predicted = 25 * Math.sqrt((2 * 59.5) / 9.81);
    expect(Math.abs(p.x - predicted)).toBeLessThan(10);
  });

  it('sprays them across a wide band under the sleigh’s track', () => {
    const round = new DeliveryRound([]);
    for (let t = 0; t < 2; t += 0.01) round.drop(0.01, true, { x: t * 30, y: 60, z: 0 }, { x: 30, y: 0, z: 0 });
    for (let t = 0; t < 8; t += 0.02) round.step(0.02, flat, { x: 0, z: 0 });
    const zs = round.presents.filter((p) => p.landed).map((p) => p.z);
    expect(zs.length).toBe(round.presents.length);
    const width = Math.max(...zs) - Math.min(...zs);
    expect(width).toBeGreaterThan(50);
    expect(width).toBeLessThan(100);
  });

  it('throws them in free flight just the same, for nothing', () => {
    const free = DeliveryRound.free();
    for (let t = 0; t < 2; t += 0.01) free.drop(0.01, true, { x: 0, y: 60, z: 0 }, { x: 25, y: 0, z: 0 });
    expect(free.presents.length).toBeGreaterThanOrEqual(45);
    for (let t = 0; t < 8; t += 0.02) free.step(0.02, flat, { x: 0, z: 0 });
    expect(free.presents.every((p) => p.landed)).toBe(true);
    expect(free.count).toBe(0);
    expect(free.done).toBe(false);
  });

  it('counts a house reached when a present lands within 9 m of its middle, two side by side with one present', () => {
    const targets = [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 200, z: 0 },
    ];
    const round = new DeliveryRound(targets, 240, 3, { side: 0, along: 0, up: 0 });
    round.drop(0.05, true, { x: 6, y: 20, z: 0 }, still);
    round.drop(0.01, false, still, still);
    for (let t = 0; t < 4; t += 0.01) round.step(0.01, flat, { x: 0, z: 0 });
    expect(round.reached).toEqual([true, true, false]);
    expect(round.count).toBe(2);
    expect(round.fresh.splice(0).sort()).toEqual([0, 1]);
    expect(round.done).toBe(false);
    round.drop(0.05, true, { x: 200, y: 20, z: 8 }, still);
    for (let t = 0; t < 4; t += 0.01) round.step(0.01, flat, { x: 0, z: 0 });
    // The goal reached: done, at 100.
    expect(round.done).toBe(true);
    expect(round.score()).toBe(100);
  });

  it('scores houses reached against the goal, and ends after its time', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ x: i * 30, z: 0 }));
    const round = new DeliveryRound(many, 240, 180);
    many.slice(0, 90).forEach((_, i) => (round.reached[i] = true));
    expect(round.score()).toBe(50);
    many.slice(0, 180).forEach((_, i) => (round.reached[i] = true));
    expect(round.score()).toBe(100);
    const timed = new DeliveryRound(many, 240, 180);
    for (let t = 0; t < 239; t += 1) timed.step(1, flat, { x: 0, z: 0 });
    expect(timed.done).toBe(false);
    timed.step(1.5, flat, { x: 0, z: 0 });
    expect(timed.done).toBe(true);
  });

  it('lets landed presents go after a while, keeping no more than the most shown', () => {
    const free = DeliveryRound.free();
    for (let t = 0; t < 3; t += 0.01) free.drop(0.01, true, { x: 0, y: 30, z: 0 }, { x: 25, y: 0, z: 0 });
    for (let t = 0; t < 5; t += 0.05) free.step(0.05, flat, { x: 0, z: 0 });
    expect(free.presents.length).toBeGreaterThan(60);
    for (let t = 0; t < santaRules.linger + 1; t += 0.5) free.step(0.5, flat, { x: 0, z: 0 });
    expect(free.presents.length).toBe(0);
    for (let t = 0; t < 120; t += 0.05) free.drop(0.05, true, { x: 0, y: 2000, z: 0 }, { x: 25, y: 0, z: 0 });
    free.step(0.01, flat, { x: 0, z: 0 });
    expect(free.presents.length).toBeLessThanOrEqual(santaRules.shown);
  });
});

describe("Santa's drop-off (specs/48-seasons.md#the-delivery-challenge)", () => {
  const ground = () => 100;
  it('asks you to land, sets you down once landed and still, then flies off and is gone', () => {
    const f = new SantaFarewell();
    expect(f.phase).toBe('land');
    expect(f.dropOff(0.5, { aboard: true, airborne: true, speed: 20 })).toBe(false);
    expect(f.dropOff(0.5, { aboard: true, airborne: false, speed: 5 })).toBe(false);
    let set = false;
    for (let t = 0; t < 1.5 && !set; t += 0.1) set = f.dropOff(0.1, { aboard: true, airborne: false, speed: 0.4 });
    expect(set).toBe(true);
    f.leave({ x: 0, y: 100, z: 0, yaw: 0 });
    expect(f.phase).toBe('leaving');
    for (let t = 0; t < 20; t += 0.05) f.fly(0.05, ground);
    const at = f.sleigh!;
    expect(Math.hypot(at.x, at.z)).toBeGreaterThan(300);
    expect(at.y - 100).toBeGreaterThan(80);
    expect(at.airborne).toBe(true);
    for (let t = 0; t < 5.1; t += 0.05) f.fly(0.05, ground);
    expect(f.phase).toBe('gone');
    expect(f.sleigh).toBeNull();
  });

  it('leaves at once if you’re not aboard', () => {
    const f = new SantaFarewell();
    expect(f.dropOff(0.1, { aboard: false, airborne: false, speed: 0 })).toBe(true);
  });

  it('keeps Santa away from Pantoll until you’ve been 600 m from it', () => {
    const q = new SantaQuest(dry);
    const p = q.places.pantoll;
    q.away = true;
    q.comeBack({ x: p.x + 100, z: p.z });
    expect(q.away).toBe(true);
    q.comeBack({ x: p.x + 650, z: p.z });
    expect(q.away).toBe(false);
  });
});

describe('the sleigh in flight (specs/48-seasons.md#the-sleigh)', () => {
  const dt = 1 / 120;
  const sleighSpec = specs.sleigh as PlaneSpec;
  const fly = (plane: Gyro, world: PhysicsWorld, seconds: number, controls: Partial<Gyro['controls']>) => {
    for (let t = 0; t < seconds; t += dt) {
      plane.controls = { ...plane.controls, ...controls };
      plane.engine = plane.controls.throttle;
      plane.step(dt, world);
    }
  };

  it('takes off from a short run on snow, its magic always at full', () => {
    const world = flatWorld({ surface: 'grass', snow: { condition: 'packed', depth: 0.1 } });
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    let run = 0;
    for (let t = 0; t < 30 && !plane.airborne; t += dt) {
      plane.controls = { ...plane.controls, throttle: 1, pitch: 1, brake: 0 };
      plane.engine = 1;
      plane.step(dt, world);
      run = -plane.body.position.z;
    }
    expect(plane.rotor).toBe(1);
    expect(plane.airborne).toBe(true);
    expect(run).toBeLessThan(150);
  });

  it('never stalls: slowed right down, yoke full back and the reindeer resting, it settles gently', () => {
    const world = flatWorld();
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 400, 0);
    plane.body.velocity = new V3(0, 0, -20);
    plane.airborne = true;
    fly(plane, world, 25, { throttle: 0, pitch: 1 });
    expect(plane.crashed).toBe(false);
    expect(-plane.body.velocity.y).toBeLessThan(4);
  });

  /** Arcade's controls for each step, the yoke held at a pitch: it remembers the path and bank it holds. */
  const arcadePilot = () => {
    let hold = freshHold();
    return (plane: Gyro, pitch: number) => {
      const input = readPilot({ keys: { has: () => false }, stick: null, yoke: { roll: 0, pitch, trim: 0 }, pullToClimb: true });
      const out = arcadeLaw(plane, input, hold, dt);
      hold = out.hold;
      return out.controls;
    };
  };

  /** Flies level by mouse aim (or the yoke `pitch`, or Arcade hands off) at `speed` m/s, the throttle holding it; the height lost or gained and the speeds seen after the first 10 s. */
  const holdLevel = (speed: number, pitch?: number | 'arcade') => {
    const world = flatWorld();
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 300, 0);
    plane.body.velocity = new V3(0, 0, -speed);
    plane.airborne = true;
    const arcade = arcadePilot();
    let low = Infinity,
      high = -Infinity,
      slowest = Infinity,
      fastest = 0;
    for (let t = 0; t < 30; t += dt) {
      const v = plane.body.velocity.length();
      const throttle = clamp(0.3 + (speed - v) * 0.5, 0, 1);
      const steer = pitch === undefined ? mouseAim(plane, new V3(0, 0, -1)) : pitch === 'arcade' ? arcade(plane, 0) : { pitch, roll: 0, yaw: 0 };
      plane.controls = { ...plane.controls, ...steer, throttle };
      plane.engine = throttle;
      plane.step(dt, world);
      if (t < 10) continue;
      low = Math.min(low, plane.body.position.y);
      high = Math.max(high, plane.body.position.y);
      slowest = Math.min(slowest, v);
      fastest = Math.max(fastest, v);
    }
    return { crashed: plane.crashed, low, high, slowest, fastest };
  };

  it('flies level as slow as 15 mph (6.7 m/s) without sinking', () => {
    const f = holdLevel(6.7);
    expect(f.crashed).toBe(false);
    // 20 s within 5 m: mouse aim's own slow drift.
    expect(f.high - f.low).toBeLessThan(5);
    expect(f.slowest).toBeGreaterThan(6);
    expect(f.fastest).toBeLessThan(7.5);
  });

  it('holds its height with the yoke centered at slow speeds, the magic topping up the wing', () => {
    for (const speed of [8, 12, 16]) {
      const f = holdLevel(speed, 0);
      expect(f.crashed).toBe(false);
      // 20 s at about level: under 1 m/s up or down.
      expect(f.high - f.low).toBeLessThan(20);
    }
  });

  // Arcade, the default, trimmed the wing for the whole weight on top of the magic's share, so let
  // go at 15 mph the sleigh climbed away.
  it('holds its height flown by Arcade, hands off, from 15 mph up', () => {
    for (const speed of [6.7, 8, 12, 16, 25]) {
      const f = holdLevel(speed, 'arcade');
      expect(f.crashed).toBe(false);
      expect(f.high - f.low, `${speed} m/s`).toBeLessThan(5);
    }
  });

  it('settles gently by Arcade, hands off with the reindeer resting, instead of diving away', () => {
    const world = flatWorld();
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 400, 0);
    plane.body.velocity = new V3(0, 0, -30);
    plane.airborne = true;
    plane.engine = 1;
    const arcade = arcadePilot();
    let sink = 0;
    for (let t = 0; t < 40; t += dt) {
      plane.controls = { ...plane.controls, ...arcade(plane, 0), throttle: Math.max(0, 1 - t * 0.5) };
      plane.step(dt, world);
      sink = Math.max(sink, -plane.body.velocity.y);
    }
    expect(plane.crashed).toBe(false);
    expect(sink).toBeLessThan(6);
  });

  it('cruises as before: the magic is gone by cruising speed, and full throttle still passes 35 m/s', () => {
    const g = new Gyro(sleighSpec);
    expect(g.magicShare(25, false, 1)).toBe(0);
    expect(g.magicShare(35, false, 1)).toBe(0);
    const world = flatWorld();
    g.place(world, 0, 0, 0);
    g.driven = true;
    g.body.wake();
    g.body.position = new V3(0, 300, 0);
    g.body.velocity = new V3(0, 0, -20);
    g.airborne = true;
    for (let t = 0; t < 60; t += dt) {
      g.controls = { ...g.controls, ...mouseAim(g, new V3(0, 0, -1)), throttle: 1 };
      g.engine = 1;
      g.step(dt, world);
    }
    expect(g.body.velocity.length()).toBeGreaterThan(35);
    expect(Math.abs(g.body.position.y - 300)).toBeLessThan(30);
  });

  /** From `start` m/s level at 500 m, the throttle closed over 2 s as S does, the yoke at `pitch` (or mouse aim held level, or Arcade hands off): the speeds each second for 12 s. */
  const idle = (start: number, pitch: number | 'aim' | 'arcade') => {
    const world = flatWorld();
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 500, 0);
    plane.body.velocity = new V3(0, 0, -start);
    plane.airborne = true;
    plane.engine = 1;
    const arcade = arcadePilot();
    const speeds: number[] = [];
    for (let t = 0; t < 12; t += dt) {
      const steer = pitch === 'aim' ? mouseAim(plane, new V3(0, 0, -1)) : pitch === 'arcade' ? arcade(plane, 0) : { pitch, roll: 0, yaw: 0 };
      plane.controls = { ...plane.controls, ...steer, throttle: Math.max(0, 1 - t * 0.5) };
      plane.step(dt, world);
      if (Math.abs(t - Math.round(t)) < dt / 2) speeds[Math.round(t)] = plane.body.velocity.length();
    }
    return { speeds, crashed: plane.crashed };
  };

  it('reins in with the throttle closed: from 35 m/s it slows below 15 m/s within 8 s, and stays slow, the yoke back, or held level by mouse aim or Arcade', () => {
    for (const pitch of [0.5, 1, 'aim', 'arcade'] as const) {
      const { speeds, crashed } = idle(35, pitch);
      expect(crashed).toBe(false);
      expect(Math.min(...speeds.slice(0, 9)), `yoke ${pitch}`).toBeLessThan(15);
      // No diving back up to speed once slowed.
      expect(Math.max(...speeds.slice(8)), `yoke ${pitch}`).toBeLessThan(20);
    }
  });

  it('stays on its runners at rest, or taxiing slowly, however the wind blows: the magic lifts only as the reindeer run', () => {
    const g = new Gyro(sleighSpec);
    expect(g.magicShare(10, true, 0)).toBe(0);
    expect(g.magicShare(3, true, 1)).toBe(0);
    expect(g.magicShare(8, true, 0.4)).toBe(0);
    expect(g.magicShare(0, false, 0)).toBe(0);
    const world = flatWorld({ surface: 'grass', snow: { condition: 'packed', depth: 0.1 } });
    g.place(world, 0, 0, 0);
    g.body.wake();
    fly(g, world, 10, { throttle: 0, pitch: 0, brake: 0 });
    expect(g.onGround).toBe(true);
    expect(g.airborne).toBe(false);
  });

  it('lifts off from a short run on snow, the yoke back', () => {
    const world = flatWorld({ surface: 'grass', snow: { condition: 'packed', depth: 0.1 } });
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    let run = 0;
    let speed = 0;
    for (let t = 0; t < 30 && !plane.airborne; t += dt) {
      plane.controls = { ...plane.controls, throttle: 1, pitch: 1, brake: 0 };
      plane.engine = 1;
      plane.step(dt, world);
      run = -plane.body.position.z;
      speed = plane.speed;
    }
    expect(plane.airborne).toBe(true);
    // Clear of the snow (0.4 m up for a quarter of a second) within 40 m, at under 15 m/s.
    expect(run).toBeLessThan(40);
    expect(speed).toBeLessThan(15);
  });
});

describe('the delivery rounds (specs/48-seasons.md#the-delivery-challenge)', () => {
  const houses = world.buildings.flatMap((b, i) => (hasHolidayLights(b, i) ? [{ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, base: b.base }] : []));

  it('is one round now: Mill Valley, always open, Santa’s offer every time', () => {
    const p = freshSanta();
    expect(deliveryRounds.map((r) => r.id)).toEqual(['millValley']);
    expect(roundUnlocked(p, 'millValley')).toBe(true);
    expect(nextRound(p).id).toBe('millValley');
    p.bests.millValley = 95;
    expect(nextRound(p).id).toBe('millValley');
    const def = deliveryRounds[0];
    expect(def.time).toBe(300);
    expect(def.goal).toBe(180);
  });

  it("has Santa say where to deliver and what counts: the ring and dots on the map, a present on or by a lit house, the goal and the time", () => {
    const def = deliveryRounds[0];
    const [where, how] = roundBriefing(def, false);
    expect(where).toMatch(/^Santa: Ho ho ho!/);
    expect(where).toMatch(/Mill Valley/);
    expect(where).toMatch(/holiday lights/);
    expect(where).toMatch(/gold ring on your map/);
    expect(where).toMatch(/red dots/);
    expect(how).toMatch(/Space or the mouse button/);
    expect(how).toMatch(/lands on a lit house or right beside it counts/);
    expect(how).toMatch(/180 houses in 5 minutes/);
    const touch = roundBriefing(def, true);
    expect(touch[0]).toBe(where);
    expect(touch[1]).toMatch(/Hold Presents/);
    for (const line of touch) expect(namesKeys(line)).toBe(false);
  });

  it('is out of town only well past the ring, and back once inside it', () => {
    const def = deliveryRounds[0];
    const edge = def.areas[0].radius;
    expect(outsideRound(def, { x: edge + santaRules.edge - 1, z: 0 }, false)).toBe(false);
    expect(outsideRound(def, { x: 0, z: edge + santaRules.edge + 1 }, false)).toBe(true);
    // Once out, you stay out until back inside the ring.
    expect(outsideRound(def, { x: edge + 10, z: 0 }, true)).toBe(true);
    expect(outsideRound(def, { x: edge - 1, z: 0 }, true)).toBe(false);
    expect(santaRules.edge).toBe(50);
  });

  it('points the way back to the nearest house not yet reached', () => {
    const round = new DeliveryRound([{ x: 0, z: 0 }, { x: 900, z: 0 }, { x: 950, z: 0 }], 300, 3);
    expect(nearestWaiting(round, { x: 2000, z: 0 })).toEqual({ x: 950, z: 0 });
    round.reached[2] = true;
    expect(nearestWaiting(round, { x: 2000, z: 0 })).toEqual({ x: 900, z: 0 });
    round.reached[0] = round.reached[1] = true;
    expect(nearestWaiting(round, { x: 2000, z: 0 })).toBeNull();
  });

  it('targets every lit house within 1 km of Lytton Square', () => {
    const def = deliveryRounds[0];
    const targets = roundTargets(def, houses);
    const within = houses.filter((h) => Math.hypot(h.x, h.z) <= 1000);
    expect(targets.length).toBe(within.length);
    expect(targets.length).toBeGreaterThan(def.goal * 2);
    for (const t of targets) expect(Math.hypot(t.x, t.z)).toBeLessThanOrEqual(1000);
  });

  it('keeps an old save’s Mill Valley best and drops the other rounds’', () => {
    expect(sanitizeSanta({ step: 'ready', best: 80, rounds: 3, bests: { millValley: 61, bay: 80, storm: 55 } }).bests).toEqual({ millValley: 61 });
  });

  it('keeps each round’s best, and moves the sleigh to Pantoll after the first', () => {
    const storage = new Memory();
    const q = new SantaQuest(dry, storage);
    expect(q.home()).toEqual(q.places.crash);
    q.finishRound(72, 'millValley');
    expect(q.progress.bests.millValley).toBe(72);
    q.finishRound(40, 'millValley');
    expect(q.progress.bests.millValley).toBe(72);
    expect(q.home()).toEqual(q.places.pantoll);
    expect(Math.hypot(q.places.pantoll.x - santaRules.juniper.x, q.places.pantoll.z - santaRules.juniper.z)).toBeLessThan(400);
    expect(dry(q.places.pantoll.x, q.places.pantoll.z)).toBe(true);
  });
});

describe('the team galloping (specs/48-seasons.md#the-sleigh)', () => {
  it('stands still at rest, and gallops in the air: hind legs, then fore, each swinging both ways', async () => {
    const { gallopPose, gallopRules } = await import('../../src/gameplay/reindeer-gait');
    const still = gallopPose(0.3, 0);
    expect(still.lift).toBe(0);
    expect(still.pitch).toBe(0);
    expect(still.legs.every((a) => a === 0)).toBe(true);
    // Each leg swings forward and back through a stride, by no more than the reach.
    const n = 100;
    const most = [0, 0, 0, 0],
      least = [0, 0, 0, 0],
      when = [0, 0, 0, 0];
    let up = 0;
    for (let k = 0; k < n; k++) {
      const p = gallopPose(k / n, 1);
      p.legs.forEach((a, i) => {
        if (a > most[i]) {
          most[i] = a;
          when[i] = k / n;
        }
        least[i] = Math.min(least[i], a);
      });
      expect(p.lift).toBeGreaterThanOrEqual(0);
      up = Math.max(up, p.lift);
    }
    for (let i = 0; i < 4; i++) {
      expect(most[i]).toBeGreaterThan(0.3);
      expect(least[i]).toBeLessThan(-0.3);
      expect(Math.max(most[i], -least[i])).toBeLessThanOrEqual(gallopRules.reach + 1e-9);
    }
    // Legs: left hind, right hind, left fore, right fore. A pair lands a little apart; the hind pair leads the fore.
    const after = (a: number, b: number) => (((a - b) % 1) + 1) % 1;
    expect(after(when[1], when[0])).toBeGreaterThan(0.05);
    expect(after(when[1], when[0])).toBeLessThan(0.2);
    expect(after(when[2], when[0])).toBeGreaterThan(0.3);
    expect(after(when[2], when[0])).toBeLessThan(0.6);
    expect(up).toBeGreaterThan(0.1);
  });

  it('strides faster the faster it goes, always in the air, and not at all standing on the ground', async () => {
    const { strideRate } = await import('../../src/gameplay/reindeer-gait');
    expect(strideRate(0, false)).toBe(0);
    expect(strideRate(0, true)).toBeGreaterThan(1.5);
    expect(strideRate(20, true)).toBeGreaterThan(strideRate(5, true));
    expect(strideRate(80, true)).toBeLessThanOrEqual(3);
    expect(strideRate(4, false)).toBeGreaterThan(0);
  });

  it('draws the team as eight reindeer in pairs out ahead, apart from the sleigh, each with four legs to swing', async () => {
    const { sleighModel } = await import('../../src/world/models/sleigh');
    const m = sleighModel(specs.sleigh as PlaneSpec);
    expect(m.team).toBeDefined();
    const team = m.team!;
    expect(team.deer).toHaveLength(8);
    expect(team.hips).toHaveLength(4);
    expect(team.leg.vertexCount).toBeGreaterThan(0);
    // Out ahead (−z) of the sleigh's runners, in pairs side by side.
    for (const d of team.deer) expect(d[2]).toBeLessThan(-2);
    const pairs = new Set(team.deer.map((d) => d[2].toFixed(2)));
    expect(pairs.size).toBe(4);
    // The sleigh's body holds no reindeer, nor the traces: they bend with the team.
    const p = m.body.positions;
    for (let i = 2; i < p.length; i += 3) expect(p[i]).toBeGreaterThan(-1.6);
  });

  it('hitches the team as a chain of four links, a pair and its stretch of the traces (and their bulbs) in each', async () => {
    const { sleighModel } = await import('../../src/world/models/sleigh');
    const team = sleighModel(specs.sleigh as PlaneSpec).team!;
    expect(team.links).toHaveLength(4);
    team.links.forEach((link, k) => {
      expect(link.deer).toEqual([2 * k, 2 * k + 1]);
      // Each hitched ahead of the last, its pair between its hitch and the next.
      const next = team.links[k + 1]?.hitch[2] ?? -Infinity;
      if (k) expect(link.hitch[2]).toBeLessThan(team.links[k - 1].hitch[2]);
      for (const i of link.deer) {
        expect(team.deer[i][2]).toBeLessThan(link.hitch[2]);
        expect(team.deer[i][2]).toBeGreaterThan(next);
      }
      // Its stretch of both traces, a metre up, and bulbs hanging from them.
      const z = link.traces.positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...z)).toBeLessThanOrEqual(link.hitch[2] + 0.11);
      expect(link.traces.positions.filter((_, i) => i % 3 === 0).some((x) => x < 0)).toBe(true);
      expect(link.traces.positions.filter((_, i) => i % 3 === 0).some((x) => x > 0)).toBe(true);
      // Any bulbs hang from its own stretch.
      for (let i = 2; i < link.lamps.positions.length; i += 3) {
        expect(link.lamps.positions[i]).toBeLessThan(link.hitch[2] + 0.05);
        expect(link.lamps.positions[i]).toBeGreaterThan(next - 0.05);
      }
    });
    expect(team.links.filter((l) => l.lamps.vertexCount && l.halos.vertexCount).length).toBeGreaterThanOrEqual(3);
    // The traces run out past the lead pair.
    expect(Math.min(...team.links[3].traces.positions.filter((_, i) => i % 3 === 2))).toBeLessThan(-8);
  });

  it('strings colorful holiday bulbs round the sleigh and out along its traces, glowing at night', async () => {
    const { sleighModel } = await import('../../src/world/models/sleigh');
    const m = sleighModel(specs.sleigh as PlaneSpec);
    expect(m.lamps?.vertexCount).toBeGreaterThan(0);
    expect(m.halos?.vertexCount).toBeGreaterThan(0);
    const lamps = m.lamps!;
    // In at least four of the houses' holiday colors (faces shaded darker or lighter, so by hue).
    const hue = (r: number, g: number, b: number) => [r, g, b].map((v) => v / Math.max(r, g, b, 1));
    const seen = new Set<number>();
    for (let i = 0; i < lamps.colors.length; i += 4) {
      const h = hue(lamps.colors[i], lamps.colors[i + 1], lamps.colors[i + 2]);
      holidayRules.colors.forEach((c, k) => {
        if (hue(c >> 16, (c >> 8) & 255, c & 255).every((v, j) => Math.abs(v - h[j]) < 0.04)) seen.add(k);
      });
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
    // Down both sides of the tub, and out along the traces toward the team.
    const p = lamps.positions;
    const at = (f: (x: number, y: number, z: number) => boolean) => {
      for (let i = 0; i < p.length; i += 3) if (f(p[i], p[i + 1], p[i + 2])) return true;
      return false;
    };
    expect(at((x, y) => x < -0.7 && y > 1.1)).toBe(true);
    expect(at((x, y) => x > 0.7 && y > 1.1)).toBe(true);
    // Out along the traces, the bulbs are the team's links' (they bend with it).
    expect(m.team!.links.some((l) => l.lamps.positions.some((v, i) => i % 3 === 2 && v < -6))).toBe(true);
  });
});

describe('the team bending (specs/48-seasons.md#the-sleigh)', () => {
  const rad = Math.PI / 180;
  const dt = 1 / 60;
  it('curves the chain into a turn, up as it climbs, and twists it into a roll, a little at each joint', async () => {
    const { teamBend, bendRules } = await import('../../src/gameplay/reindeer-gait');
    expect(teamBend({ x: 0, y: 0, z: 0 })).toEqual({ pitch: 0, yaw: 0, roll: 0 });
    // Turning right (the sleigh's yaw rate about its up is negative): the leaders swing right.
    expect(teamBend({ x: 0, y: -0.4, z: 0 }).yaw).toBeLessThan(0);
    expect(teamBend({ x: 0, y: 0.4, z: 0 }).yaw).toBeGreaterThan(0);
    // Pulling up: they rise ahead. Rolling right: they twist right.
    expect(teamBend({ x: 0.4, y: 0, z: 0 }).pitch).toBeGreaterThan(0);
    expect(teamBend({ x: 0, y: 0, z: -1 }).roll).toBeLessThan(0);
    // Only slightly: never past the most at a joint, however hard it turns.
    const hard = teamBend({ x: 9, y: -9, z: 9 });
    expect(hard.pitch).toBeCloseTo(bendRules.most.pitch);
    expect(hard.yaw).toBeCloseTo(-bendRules.most.yaw);
    expect(hard.roll).toBeCloseTo(bendRules.most.roll);
    // Four joints of a 45° bank's turn at 25 m/s bend the leaders 20–35° off the sleigh's line.
    const turn = 9.81 / 25;
    const lead = 4 * teamBend({ x: 0, y: -turn, z: 0 }).yaw;
    expect(-lead).toBeGreaterThan(20 * rad);
    expect(-lead).toBeLessThan(35 * rad);
    // Fast, a gentle turn pulls hard sideways: at 30 m/s in a 30° bank the leaders swing past 20°
    // too, though it turns at only 0.19 rad/s; a slow turn on the ground bends it as before.
    const gentle = (9.81 * Math.tan(30 * rad)) / 30;
    expect(-4 * teamBend({ x: 0, y: -gentle, z: 0 }, 30).yaw).toBeGreaterThan(20 * rad);
    expect(-4 * teamBend({ x: 0, y: -gentle, z: 0 }).yaw).toBeLessThan(15 * rad);
    expect(teamBend({ x: 0, y: -1, z: 0 }, 3).yaw).toBeCloseTo(-bendRules.most.yaw);
    // So does a pull-up at speed.
    expect(4 * teamBend({ x: 0.15, y: 0, z: 0 }, 30).pitch).toBeGreaterThan(15 * rad);
  });

  it('bends the drawn links by how the drawn sleigh turns: right, the leaders swing right; climbing, up; rolling right, twisted right', async () => {
    const { GraphNode } = await import('playcanvas');
    const { TeamGait } = await import('../../src/engine/reindeer-actor');
    const { teamBend } = await import('../../src/gameplay/reindeer-gait');
    const turnFor = (rate: { x: number; y: number; z: number }) => {
      const root = new GraphNode();
      const teamLinks = [0, 1, 2, 3].map(() => new GraphNode());
      const gait = new TeamGait();
      for (let t = 0; t < 4; t += dt) {
        // Turned on by the rate in its own frame, as the sleigh would be.
        root.rotateLocal((rate.x * dt) / rad, (rate.y * dt) / rad, (rate.z * dt) / rad);
        gait.update(dt, { teamLinks, root }, 20, true);
      }
      return teamLinks.map((l) => l.getLocalEulerAngles().clone());
    };
    // Turning gently at 20 m/s: the turn's pull adds to its rate.
    const right = turnFor({ x: 0, y: -0.1, z: 0 });
    for (const e of right) expect(e.y).toBeCloseTo(teamBend({ x: 0, y: -0.1, z: 0 }, 20).yaw / rad, 1);
    expect(right[3].y).toBeLessThan(0);
    for (const e of turnFor({ x: 0.3, y: 0, z: 0 })) expect(e.x).toBeGreaterThan(0);
    for (const e of turnFor({ x: 0, y: 0, z: -0.5 })) expect(e.z).toBeLessThan(0);
  });

  it('swings into the bend and back out smoothly, the leaders lagging behind the pair nearest the sleigh', async () => {
    const { TeamBend, teamBend } = await import('../../src/gameplay/reindeer-gait');
    const bend = new TeamBend(4);
    const turning = { x: 0, y: -0.4, z: 0 };
    for (let t = 0; t < 0.2; t += dt) bend.update(dt, turning);
    const want = teamBend(turning).yaw;
    expect(bend.joints[0].yaw).toBeLessThan(0);
    expect(bend.joints[0].yaw).toBeGreaterThan(want);
    expect(Math.abs(bend.joints[3].yaw)).toBeLessThan(Math.abs(bend.joints[0].yaw));
    for (let t = 0; t < 6; t += dt) bend.update(dt, turning);
    for (const j of bend.joints) expect(j.yaw).toBeCloseTo(want, 3);
    for (let t = 0; t < 6; t += dt) bend.update(dt, { x: 0, y: 0, z: 0 });
    for (const j of bend.joints) expect(Math.abs(j.yaw)).toBeLessThan(1e-3);
  });
});
