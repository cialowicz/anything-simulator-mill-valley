// Santa (specs/48-seasons.md#santa).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeliveryRound, SantaFarewell, SantaQuest, deliveryRounds, freshSanta, nextRound, roundTargets, roundUnlocked, sanitizeSanta, santaRules } from '../../src/gameplay/santa';
import { hasHolidayLights, holidayRules } from '../../src/world/holiday-lights';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { Gyro } from '../../src/physics/gyro';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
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

  it('never stalls: slowed right down it settles gently', () => {
    const world = flatWorld();
    const plane = new Gyro(sleighSpec);
    plane.place(world, 0, 0, 0);
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 400, 0);
    plane.body.velocity = new V3(0, 0, -20);
    plane.airborne = true;
    fly(plane, world, 25, { throttle: 0, pitch: -1 });
    expect(plane.crashed).toBe(false);
    expect(-plane.body.velocity.y).toBeLessThan(6);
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
    expect(def.time).toBe(240);
    expect(def.goal).toBe(180);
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
    // The sleigh's body holds no reindeer: ahead of the runners there's only the traces, a metre up.
    const p = m.body.positions;
    for (let i = 0; i < p.length; i += 3) if (p[i + 2] < -1.5) expect(p[i + 1]).toBeLessThan(1.1);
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
    expect(at((_x, _y, z) => z < -6)).toBe(true);
  });
});
