// Sailing weather (specs/40-watercraft.md#sailing-weather): the breeze, gusts, shifts and
// squalls a sailor feels, and the HUD's wind dial.
import { describe, expect, it } from 'vitest';
import { aboardSailboat, gustAt, sailingRules, sailingWind, shiftAt, squallAt, windDial, windNote } from '../../src/gameplay/sailing-wind';
import { Weather } from '../../src/gameplay/weather';

const deg = Math.PI / 180;

describe('sailing weather', () => {
  it('leaves the wind as the weather has it with none of it', () => {
    for (let t = 0; t < 600; t += 7.3) {
      const w = sailingWind({ wind: 6, direction: 0.2 }, t, 0);
      expect(w.wind).toBeCloseTo(6, 9);
      expect(w.direction).toBeCloseTo(0.2, 9);
    }
  });

  it('swings the wind with gusts and lulls, up to 30% either way and averaging out', () => {
    let lo = Infinity,
      hi = -Infinity,
      sum = 0,
      n = 0;
    for (let t = 0; t < 600; t += 0.25) {
      const g = gustAt(t);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
      sum += g;
      n++;
    }
    expect(hi).toBeLessThanOrEqual(1);
    expect(lo).toBeGreaterThanOrEqual(-1);
    expect(hi * sailingRules.gust).toBeGreaterThan(0.2);
    expect(lo * sailingRules.gust).toBeLessThan(-0.2);
    expect(Math.abs(sum / n) * sailingRules.gust).toBeLessThan(0.05);
  });

  it('shifts the wind up to 15° either way', () => {
    let most = 0;
    for (let t = 0; t < 600; t += 0.5) {
      const s = shiftAt(t);
      expect(Math.abs(s)).toBeLessThanOrEqual(1);
      most = Math.max(most, Math.abs(s));
    }
    expect(most * sailingRules.shift).toBeGreaterThan(10 * deg);
    expect(sailingRules.shift).toBeCloseTo(15 * deg, 9);
  });

  it('blows a squall through about half of all 3-minute spells, building over 8 s and gone after 50 s', () => {
    const { every, last, rise } = sailingRules.squall;
    let spells = 0,
      squalls = 0;
    for (let start = 0; start < 3600; start += every) {
      spells++;
      let first = -1,
        end = -1;
      for (let t = start; t < start + every; t += 0.5) {
        if (squallAt(t) > 0) {
          if (first < 0) first = t;
          end = t;
        }
      }
      if (first < 0) continue;
      squalls++;
      // Builds to its height 8 s in, and is over within 50 s of starting.
      expect(squallAt(first + rise)).toBeGreaterThan(0.99);
      expect(end - first).toBeLessThanOrEqual(last);
    }
    expect(squalls / spells).toBeGreaterThan(0.3);
    expect(squalls / spells).toBeLessThan(0.7);
  });

  it('is the same for the same clock', () => {
    for (let t = 0; t < 900; t += 13.7) {
      expect(sailingWind({ wind: 8, direction: 0 }, t, 1)).toEqual(sailingWind({ wind: 8, direction: 0 }, t, 1));
    }
  });

  it('strengthens and veers the wind in a squall, and never tops 20 m/s', () => {
    // Find a squall at its height.
    let t = 0;
    while (squallAt(t) < 1) t += 0.5;
    const plain = sailingWind({ wind: 4, direction: 0 }, t, 0);
    const felt = sailingWind({ wind: 4, direction: 0 }, t, 1);
    expect(felt.squall).toBe(1);
    // At least 12 m/s before gusts (which swing it at most 30% either way).
    expect(felt.wind).toBeGreaterThan(12 * (1 - sailingRules.gust) - 1e-9);
    expect(Math.abs(felt.direction - plain.direction)).toBeGreaterThan(sailingRules.squall.veer - sailingRules.shift - 1e-9);
    for (let s = 0; s < 3600; s += 1.1) expect(sailingWind({ wind: 16, direction: 0 }, s, 1).wind).toBeLessThanOrEqual(sailingRules.most + 1e-9);
  });

  it('says when a gust is blowing', () => {
    let gusting = false,
      calm = false;
    for (let t = 0; t < 600; t += 0.5) {
      const w = sailingWind({ wind: 8, direction: 0 }, t, 1);
      if (w.squall > 0) continue;
      if (w.gusting) {
        gusting = true;
        expect(w.wind).toBeGreaterThan(8 * 1.15);
      } else calm = true;
    }
    expect(gusting && calm).toBe(true);
  });
});

describe('the weather while sailing', () => {
  it('fills a clear day with a sailing breeze, and leaves it be with nobody sailing', () => {
    const w = new Weather(1);
    w.setting = 'clear';
    w.update(10);
    expect(w.wind).toBeCloseTo(2, 6);
    w.sailing = 1;
    w.update(10);
    expect(w.wind).toBeGreaterThanOrEqual(sailingRules.breeze);
    w.sailing = 0;
    w.update(10);
    expect(w.wind).toBeCloseTo(2, 6);
  });

  it('builds the waves with a squall: the weather wind rises while one blows', () => {
    const w = new Weather(1);
    w.setting = 'clear';
    w.sailing = 1;
    let hours = 0;
    while (squallAt(hours * 60) < 1) hours += 0.5 / 60;
    w.update(hours);
    expect(w.squall).toBe(1);
    expect(w.wind).toBeGreaterThanOrEqual(sailingRules.squall.wind - 1e-9);
  });

  it('gives the felt wind with gusts and shifts on top of the weather', () => {
    const w = new Weather(1);
    w.setting = 'windy';
    w.update(10);
    const still = w.felt();
    expect(Math.hypot(still.x, still.z)).toBeCloseTo(w.wind, 6);
    w.sailing = 1;
    let differs = false;
    for (let h = 10; h < 12; h += 0.01) {
      w.update(h);
      const f = w.felt();
      if (Math.abs(Math.hypot(f.x, f.z) - w.wind) > 0.5) differs = true;
    }
    expect(differs).toBe(true);
  });
});

describe('the wind dial', () => {
  // The boat heads north (-z).
  const north = { x: 0, z: -1 };

  it('points the way the wind blows, relative to the bow', () => {
    // Blowing south: from dead ahead, toward the stern, so the arrow points down.
    expect(windDial({ x: 0, z: 6 }, north).angle).toBeCloseTo(180, 6);
    // Blowing east, across from port to starboard: the arrow points right.
    expect(windDial({ x: 6, z: 0 }, north).angle).toBeCloseTo(90, 6);
    // Blowing west: left.
    expect(windDial({ x: -6, z: 0 }, north).angle).toBeCloseTo(-90, 6);
    // Turn the boat to head east: a wind blowing east is now from astern, pointing up.
    expect(windDial({ x: 6, z: 0 }, { x: 1, z: 0 }).angle).toBeCloseTo(0, 6);
  });

  it('is longer in more wind, from 30% in a calm to all of the dial at 20 m/s', () => {
    expect(windDial({ x: 0, z: 0 }, north).length).toBeCloseTo(0.3, 6);
    expect(windDial({ x: 0, z: 20 }, north).length).toBeCloseTo(1, 6);
    expect(windDial({ x: 0, z: 40 }, north).length).toBeCloseTo(1, 6);
    expect(windDial({ x: 0, z: 11 }, north).length).toBeGreaterThan(windDial({ x: 0, z: 2 }, north).length);
  });
});

describe('aboard a sailboat', () => {
  const sloop = { id: 'v1', spec: { kind: 'boat', drive: 'sail' } };
  const runabout = { id: 'v2', spec: { kind: 'boat', drive: 'outboard' } };
  const nobody = { boat: undefined, walker: { deck: null }, vehicles: [sloop, runabout], passenger: null };

  it('is at the helm, on deck or riding along in a sailboat, and nowhere else', () => {
    expect(aboardSailboat(nobody)).toBe(false);
    expect(aboardSailboat({ ...nobody, boat: { spec: sloop.spec } })).toBe(true);
    expect(aboardSailboat({ ...nobody, boat: { spec: runabout.spec } })).toBe(false);
    expect(aboardSailboat({ ...nobody, walker: { deck: { id: 'v1' } } })).toBe(true);
    expect(aboardSailboat({ ...nobody, walker: { deck: { id: 'v2' } } })).toBe(false);
    expect(aboardSailboat({ ...nobody, passenger: { model: 'sloop' } })).toBe(true);
    expect(aboardSailboat({ ...nobody, passenger: { model: 'runabout' } })).toBe(false);
  });
});

describe("the HUD's wind note", () => {
  it('says Squall while one is in, Gusting in a gust, and nothing otherwise', () => {
    expect(windNote({ squall: 0.8, gusting: true })).toBe(' · Squall');
    expect(windNote({ squall: 0.1, gusting: true })).toBe(' · Gusting');
    expect(windNote({ squall: 0, gusting: false })).toBe('');
    expect(windNote({})).toBe('');
  });
});
