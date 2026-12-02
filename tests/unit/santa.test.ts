// Santa (specs/48-seasons.md#santa).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeliveryRound, SantaQuest, deliveryRounds, freshSanta, nextRound, roundTargets, roundUnlocked, sanitizeSanta, santaRules } from '../../src/gameplay/santa';
import { hasHolidayLights } from '../../src/world/holiday-lights';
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
  it('runs from Juniper to Santa, the eight reindeer, Hal’s runners and the sleigh, in winter only', () => {
    const storage = new Memory();
    const q = new SantaQuest(dry, storage);
    const r = q.places;
    expect(q.action(r.juniper, 'summer')).toBeNull();
    expect(q.action({ x: 0, z: 0 }, 'winter')).toBeNull();
    q.action(r.juniper, 'winter')!.run();
    expect(q.progress.step).toBe('santa');
    expect(q.objective('winter')?.target).toMatchObject(r.crash);
    q.action(r.crash, 'winter')!.run();
    expect(q.progress.step).toBe('reindeer');
    expect(q.spots).toHaveLength(8);
    for (const deer of [...q.missing()]) {
      expect(q.objective('winter')?.target).toMatchObject({ x: deer.x, z: deer.z });
      expect(q.action(deer, 'winter')?.label).toBe('Lead the reindeer home');
      q.action(deer, 'winter')!.run();
      // It follows you, and counts once it's home by the sleigh.
      expect(q.herd.size).toBe(1);
      expect(q.objective('winter')?.target).toMatchObject({ x: r.crash.x, z: r.crash.z });
      q.step(0.1, { x: deer.x + 5, z: deer.z, yaw: 0 });
      const f = [...q.herd.values()][0];
      expect(f.speed).toBeGreaterThan(0);
      for (let t = 0; t < 1; t += 0.1) q.step(0.1, { x: deer.x + 5, z: deer.z, yaw: 0 });
      expect(Math.hypot(f.x - deer.x - 5, f.z - deer.z)).toBeLessThan(12);
      for (let t = 0; t < 3; t += 0.1) q.step(0.1, { x: r.crash.x, z: r.crash.z, yaw: 0 });
      expect(q.herd.size).toBe(0);
    }
    expect(q.progress.step).toBe('runners');
    q.action(r.hal, 'winter')!.run();
    expect(q.progress.step).toBe('fix');
    q.action(r.crash, 'winter')!.run();
    expect(q.progress.step).toBe('ready');
    // Saved, and loaded again.
    expect(new SantaQuest(dry, storage).progress).toEqual(q.progress);
  });

  it('scatters the reindeer on open dry ground across the mountain, each findable on foot', () => {
    const q = new SantaQuest(dry);
    for (const p of q.spots) {
      expect(dry(p.x, p.z)).toBe(true);
      const d = Math.hypot(p.x - q.places.crash.x, p.z - q.places.crash.z);
      expect(d).toBeGreaterThanOrEqual(santaRules.scatter[0]);
      expect(d).toBeLessThanOrEqual(santaRules.scatter[1]);
    }
    for (const p of Object.values(q.places)) expect(dry(p.x, p.z)).toBe(true);
    expect(Math.hypot(q.places.juniper.x - santaRules.juniper.x, q.places.juniper.z - santaRules.juniper.z)).toBeLessThan(60);
  });

  it('drops bad saved data', () => {
    expect(sanitizeSanta({ step: 'sleigh', found: [1, 1, 99, 'x'], best: 400, bests: { millValley: 80, bay: 'x', moon: 5 } })).toEqual({ ...freshSanta(), found: [1], bests: { millValley: 80 } });
    expect(sanitizeSanta('nonsense')).toEqual(freshSanta());
    expect(sanitizeSanta({ step: 'ready' }).found).toHaveLength(8);
  });
});

describe('the delivery round', () => {
  const flat = () => 0;
  it('drops about six presents a second while Space is held', () => {
    const round = new DeliveryRound([{ x: 0, z: 0 }]);
    for (let t = 0; t < 2; t += 0.01) round.drop(0.01, true, { x: 0, y: 60, z: 0 }, { x: 25, y: 0, z: 0 });
    expect(round.presents.length).toBeGreaterThanOrEqual(11);
    expect(round.presents.length).toBeLessThanOrEqual(13);
  });

  it('lands a present dropped at 25 m/s from 60 m within 10 m of where its fall line says', () => {
    const round = new DeliveryRound([{ x: 1000, z: 1000 }]);
    round.drop(0.2, true, { x: 0, y: 60, z: 0 }, { x: 25, y: 0, z: 0 });
    for (let t = 0; t < 6; t += 0.01) round.step(0.01, flat, { x: 0, z: 0 });
    const p = round.presents[0];
    expect(p.landed).toBe(true);
    // In a vacuum: 25 m/s for √(2·59.5 / g) s.
    const predicted = 25 * Math.sqrt((2 * 59.5) / 9.81);
    expect(Math.abs(p.x - predicted)).toBeLessThan(10);
  });

  it('counts a house reached when a present lands on it, and scores to 100', () => {
    const targets = [
      { x: 0, z: 0 },
      { x: 200, z: 0 },
    ];
    const round = new DeliveryRound(targets);
    for (const t of targets) {
      round.drop(0.2, true, { x: t.x, y: 20, z: t.z }, { x: 0, y: 0, z: 0 });
      round.drop(0.01, false, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    }
    for (let t = 0; t < 4; t += 0.01) round.step(0.01, flat, { x: 0, z: 0 });
    expect(round.reached).toEqual([true, true]);
    expect(round.done).toBe(true);
    expect(round.score()).toBeGreaterThan(90);
    expect(round.score()).toBeLessThanOrEqual(100);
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

  it('unlock one after another, each on a bronze in the one before', () => {
    const p = freshSanta();
    expect(deliveryRounds.map((r) => r.id)).toEqual(['millValley', 'bay', 'storm']);
    expect(deliveryRounds.map((r) => roundUnlocked(p, r.id))).toEqual([true, false, false]);
    expect(nextRound(p).id).toBe('millValley');
    p.bests.millValley = 55;
    expect(roundUnlocked(p, 'bay')).toBe(true);
    // Not gold yet on Mill Valley: that's still the one Santa offers first.
    expect(nextRound(p).id).toBe('millValley');
    p.bests.millValley = 92;
    expect(nextRound(p).id).toBe('bay');
    p.bests.bay = 95;
    expect(nextRound(p).id).toBe('storm');
    p.bests.storm = 91;
    expect(nextRound(p).id).toBe('millValley');
  });

  it('pick lit houses in each round’s own towns, spread apart, a different set each time', () => {
    for (const def of deliveryRounds) {
      const targets = roundTargets(def, houses, 0);
      expect(targets.length, def.id).toBe(santaRules.targets);
      for (const t of targets) expect(def.areas.some((a) => Math.hypot(t.x - a.at.x, t.z - a.at.z) <= a.radius), def.id).toBe(true);
      for (const a of targets) for (const b of targets) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(100);
      expect(roundTargets(def, houses, 1)).not.toEqual(targets);
    }
    // Strawberry and Belvedere both get houses.
    const bay = roundTargets(deliveryRounds[1], houses, 0);
    for (const a of deliveryRounds[1].areas) expect(bay.some((t) => Math.hypot(t.x - a.at.x, t.z - a.at.z) <= a.radius)).toBe(true);
  });

  it('gives each round its own time, and the storm round its wind', () => {
    const storm = deliveryRounds.find((r) => r.id === 'storm')!;
    expect(storm.wind).toBeGreaterThan(8);
    const round = new DeliveryRound([{ x: 0, z: 0 }], 420);
    for (let t = 0; t < 400; t += 1) round.step(1, () => 0, { x: 0, z: 0 });
    expect(round.done).toBe(false);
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
