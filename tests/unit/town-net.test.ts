import { describe, expect, it } from 'vitest';
import { TownFeed, emptySnapshot, parseTownEvent, townNetRules, type CarNet, type TownSnapshot } from '../../src/net/town-net';

const car = (i: number, x: number, h = 0): CarNet => ({ i, s: 'sedan', p: 0xffffff, x, y: 0, z: 0, h, pi: 0, v: 10 });
const snap = (cars: CarNet[]): TownSnapshot => ({ ...emptySnapshot(), cars });

describe('blending the town', () => {
  it('matches IDs once per pair while blending each frame independently, even going back in time', () => {
    const feed = new TownFeed();
    let lookups = 0;
    const first = { ...car(1, 0), get i() { lookups++; return 1; } };
    feed.add(0, snap([first, car(2, 10)]));
    feed.add(0.1, snap([car(2, 12), car(1, 4)]));
    feed.add(0.2, snap([car(1, 8)]));
    const cars = (t: number) => feed.at(t + townNetRules.delay)!.cars;
    const early = cars(0.025);
    const used = lookups;
    expect(cars(0.075)[1].x).toBeCloseTo(3);
    expect(lookups).toBe(used);
    expect(early[1].x).toBeCloseTo(1);
    expect(cars(0.15)[0].x).toBeCloseTo(6);
    expect(cars(0.05)[0].x).toBeCloseTo(11);
  });

  it('keeps last sightings separate across kinds and never draws a new arrival early', () => {
    const feed = new TownFeed();
    feed.add(0, { ...snap([car(2, 10)]), extra: [car(2, 70)] });
    feed.add(0.1, { ...snap([car(2, 11)]), extra: [] });
    const extra = (t: number) => feed.at(t + townNetRules.delay)!.extra as CarNet[];
    expect(extra(0.05).map(e => e.x)).toEqual([70]);
    feed.add(0.2, { ...snap([]), extra: [car(2, 80)] });
    expect(extra(0.05)).toEqual([]);
    expect(extra(0.2).map(e => e.x)).toEqual([80]);
    expect(feed.at(0.2 + townNetRules.delay)!.cars.map(e => e.x)).toEqual([11]);
    expect(feed.at(1.15 + townNetRules.delay)!.cars).toEqual([]);
  });

  it('draws a car halfway between two snapshots halfway in time, the delay behind', () => {
    const feed = new TownFeed();
    feed.add(10, snap([car(1, 0)]));
    feed.add(10.1, snap([car(1, 1)]));
    const t = feed.at(10.05 + townNetRules.delay)!;
    expect(t.cars[0].x).toBeCloseTo(0.5);
    // Before the first snapshot there's nothing; at the newest, it's there.
    expect(new TownFeed().at(10)).toBeNull();
    expect(feed.at(20)!.cars[0].x).toBe(1);
  });

  it('turns the short way round', () => {
    const feed = new TownFeed();
    feed.add(0, snap([car(1, 0, 3.1)]));
    feed.add(0.1, snap([car(1, 0, -3.1)]));
    const h = feed.at(0.05 + townNetRules.delay)!.cars[0].h;
    expect(Math.abs(Math.cos(h) + 1)).toBeLessThan(0.01);
  });

  it('jumps rather than slides over 50 m', () => {
    const feed = new TownFeed();
    feed.add(0, snap([car(1, 0)]));
    feed.add(0.1, snap([car(1, 400)]));
    expect(feed.at(0.05 + townNetRules.delay)!.cars[0].x).toBe(400);
  });

  it('keeps something missing for under a second, then lets it go', () => {
    const feed = new TownFeed();
    feed.add(0, snap([car(1, 0), car(2, 5)]));
    for (let t = 0.1; t < 2; t += 0.1) feed.add(t, snap([car(1, 0)]));
    const ids = (now: number) => feed.at(now)!.cars.map((c) => c.i).sort();
    expect(ids(0.5 + townNetRules.delay)).toEqual([1, 2]);
    expect(ids(1.9 + townNetRules.delay)).toEqual([1]);
  });
});

describe('events from a device', () => {
  it('accepts known events with only their fields', () => {
    expect(parseTownEvent({ k: 'struck', on: 'person', id: 4, v: [10, 0, 2], extra: 1 })).toEqual({ k: 'struck', on: 'person', id: 4, v: [10, 0, 2] });
    expect(parseTownEvent({ k: 'hit', on: 'dog', id: 2, dmg: 30, push: [1, 0], at: [5, 1, 5], melee: true, w: 'bat' })).toEqual({
      k: 'hit',
      on: 'dog',
      id: 2,
      dmg: 30,
      push: [1, 0],
      at: [5, 1, 5],
      melee: true,
      w: 'bat',
    });
    expect(parseTownEvent({ k: 'take', id: 7, why: 'carjack' })).toEqual({ k: 'take', id: 7, why: 'carjack' });
  });

  it('refuses made-up kinds, bad ids and impossible speeds', () => {
    expect(parseTownEvent({ k: 'course', id: 'miller', x: 1 })).toEqual({ k: 'course', id: 'miller' });
    expect(parseTownEvent({ k: 'course', id: null })).toEqual({ k: 'course', id: null });
    for (const id of [undefined, '', 7, 'x'.repeat(25)]) expect(parseTownEvent({ k: 'course', id })).toBeNull();
    expect(parseTownEvent({ k: 'explode', id: 1 })).toBeNull();
    expect(parseTownEvent({ k: 'struck', on: 'person', id: -1, v: [1, 0, 0] })).toBeNull();
    expect(parseTownEvent({ k: 'struck', on: 'person', id: 1.5, v: [1, 0, 0] })).toBeNull();
    expect(parseTownEvent({ k: 'struck', on: 'person', id: 1, v: [500, 0, 0] })).toBeNull();
    expect(parseTownEvent({ k: 'struck', on: 'deer', id: 1, v: [5, 0, 0] })).toBeNull();
    expect(parseTownEvent({ k: 'alarm', x: NaN, z: 0, r: 10 })).toBeNull();
    expect(parseTownEvent({ k: 'take', id: 1, why: 'fun' })).toBeNull();
    expect(parseTownEvent([1, 2])).toBeNull();
  });
});
