import { describe, expect, it } from 'vitest';
import { Storm, stormRules } from '../../src/gameplay/storm';
import { Weather } from '../../src/gameplay/weather';

const run = (storm: Storm, on: boolean, seconds: number, each?: (r: ReturnType<Storm['update']>) => void) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    const r = storm.update(1 / 30, on);
    each?.(r);
  }
};

describe('the storm', () => {
  it('rolls in over half a minute and clears again', () => {
    const storm = new Storm();
    run(storm, true, stormRules.rollIn / 2);
    expect(storm.strength).toBeCloseTo(0.5, 1);
    run(storm, true, stormRules.rollIn);
    expect(storm.strength).toBe(1);
    run(storm, false, stormRules.rollOut + 1);
    expect(storm.strength).toBe(0);
  });

  it('strikes with flashes, the thunder following at the speed of sound', () => {
    const storm = new Storm();
    let now = 0;
    const strikes: { at: number; distance: number }[] = [];
    const heard: { at: number; distance: number }[] = [];
    let flashed = 0;
    run(storm, true, 300, (r) => {
      now += 1 / 30;
      if (r.strike) strikes.push({ at: now, distance: r.strike.distance });
      for (const distance of r.thunder) heard.push({ at: now, distance });
      if (storm.flash > 0.5) flashed++;
    });
    expect(strikes.length).toBeGreaterThan(15);
    expect(flashed).toBeGreaterThan(strikes.length);
    for (const s of strikes.slice(0, 10)) {
      const t = heard.find((h) => h.distance === s.distance)!;
      expect(t.at - s.at).toBeCloseTo(s.distance / stormRules.sound, 0);
    }
    // No lightning in calm weather.
    const calm = new Storm();
    run(calm, false, 120, (r) => expect(r.strike).toBeNull());
  });

  it('brings wind, rain and haze over any weather setting, and lets it go again', () => {
    for (const setting of ['clear', 'changing'] as const) {
      const weather = new Weather(31);
      weather.setting = setting;
      weather.update(1);
      const before = { wind: weather.wind, rain: weather.rain, haze: weather.haze };
      weather.storm = 1;
      weather.update(1);
      expect(weather.rain).toBe(1);
      expect(weather.wind).toBeGreaterThanOrEqual(stormRules.wind);
      expect(weather.haze).toBe(1);
      expect(weather.kind).toBe('stormy');
      weather.storm = 0;
      weather.update(1);
      expect({ wind: weather.wind, rain: weather.rain, haze: weather.haze }).toEqual(before);
    }
  });
});
