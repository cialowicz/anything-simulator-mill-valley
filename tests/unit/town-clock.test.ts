import { describe, expect, it } from 'vitest';
import { TownClock, clockRules, skyNow } from '../../src/net/town-clock';
import { dipseaRules } from '../../src/gameplay/dipsea';

describe('the town clock', () => {
  it('starts at 2 pm and gains an hour a minute, wrapping at midnight', () => {
    const clock = new TownClock(1000);
    expect(clockRules.startHour).toBe(14);
    expect(clock.state(1000).hour).toBeCloseTo(14);
    expect(clock.state(1000 + 90).hour).toBeCloseTo(15.5);
    expect(clock.state(1000 + 11 * 60).hour).toBeCloseTo(1);
    expect(clock.state(1000 + 11 * 60).hours).toBeCloseTo(11);
  });

  it('holds a pinned hour, runs on from it back on the cycle, and keeps counting game hours', () => {
    const clock = new TownClock(0);
    clock.set({ time: 'night', weather: 'stormy' }, 60);
    expect(clock.state(600)).toMatchObject({ time: 'night', weather: 'stormy', hour: 23 });
    expect(clock.state(600).hours).toBeCloseTo(10);
    clock.set({ time: 'cycle', weather: 'changing' }, 600);
    expect(clock.state(630).hour).toBeCloseTo(23.5);
    expect(clock.state(690).hour).toBeCloseTo(0.5);
  });

  it('can be seeded with an hour and game hours', () => {
    const clock = new TownClock(0);
    clock.set({ time: 'cycle', weather: 'changing', hour: 9.25, hours: 40 }, 100);
    expect(clock.state(100).hour).toBeCloseTo(9.25);
    expect(clock.state(160).hour).toBeCloseTo(10.25);
    expect(clock.state(160).hours).toBeCloseTo(41);
  });

  it('gives the same hour later from a state sent earlier', () => {
    const clock = new TownClock(0);
    const sent = clock.state(300);
    for (const later of [300, 345, 1000, 5000]) {
      const here = skyNow(sent, later),
        there = clock.state(later);
      expect(here.hour).toBeCloseTo(there.hour, 6);
      expect(here.hours).toBeCloseTo(there.hours, 6);
    }
    clock.set({ time: 'sunset', weather: 'clear' }, 400);
    expect(skyNow(clock.state(400), 900).hour).toBeCloseTo(19.75);
    clock.set({ time: 'sunset', weather: 'clear', season: 'autumn' }, 500);
    expect(skyNow(clock.state(500), 900)).toMatchObject({ season: 'autumn', time: 'sunset' });
    expect(skyNow(clock.state(500), 900).hour).toBeCloseTo(18 + 2 / 60, 6);
  });

  it('goes slower while the Dipsea’s on, the weather as ever, and then as before from the hour it’s at (specs/60-dipsea.md#together)', () => {
    const clock = new TownClock(0);
    clock.set({ time: 'cycle', weather: 'changing', hour: 8, hours: 0 }, 0);
    expect(clock.setPace(clockRules.racePace, 0)).toBe(true);
    expect(clock.setPace(clockRules.racePace, 60)).toBe(false);
    // An hour of the day in fifteen minutes, for a device with the clock as sent too.
    expect(clock.state(900).hour).toBeCloseTo(9);
    expect(skyNow(clock.state(0), 900).hour).toBeCloseTo(9);
    expect(clock.state(900).hours).toBeCloseTo(15);
    expect(clock.setPace(1, 900)).toBe(true);
    expect(clock.state(900).pace).toBeUndefined();
    expect(clock.state(960).hour).toBeCloseTo(10);
    // A pinned hour stays.
    clock.set({ time: 'morning', weather: 'changing' }, 960);
    clock.setPace(clockRules.racePace, 960);
    expect(clock.state(2000).hour).toBe(8);
    expect(clockRules.racePace * clockRules.secondsPerHour).toBeCloseTo(dipseaRules.dayPace);
  });
});
