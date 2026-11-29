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

describe('the weather turning on the tour', () => {
  const gather = (storm: Storm, level: number, seconds: number) => {
    const thunder: number[] = [];
    let strikes = 0;
    for (let t = 0; t < seconds; t += 1 / 30) {
      const r = storm.update(1 / 30, level);
      thunder.push(...r.thunder);
      if (r.strike) strikes++;
    }
    return { thunder, strikes };
  };

  it('gathers without lightning or grounding, thunder rumbling far off', () => {
    const storm = new Storm();
    const first = gather(storm, stormRules.gather[0], 60);
    expect(storm.strength).toBeCloseTo(stormRules.gather[0], 5);
    const second = gather(storm, stormRules.gather[1], 60);
    expect(storm.strength).toBeCloseTo(stormRules.gather[1], 5);
    expect(storm.strength).toBeLessThan(stormRules.grounds);
    expect(first.strikes + second.strikes).toBe(0);
    expect(second.thunder.length).toBeGreaterThanOrEqual(2);
    for (const d of second.thunder) expect(d).toBeGreaterThanOrEqual(1200);
    gather(storm, 0, stormRules.rollOut);
    expect(storm.strength).toBe(0);
  });

  it('darkens before it rains much', () => {
    const weather = new Weather(31);
    weather.setting = 'clear';
    weather.storm = stormRules.gather[0];
    weather.update(1);
    expect(weather.haze).toBeGreaterThan(0.2);
    expect(weather.rain).toBe(0);
    weather.storm = stormRules.gather[1];
    weather.update(1);
    expect(weather.rain).toBeGreaterThan(0);
    expect(weather.rain).toBeLessThan(0.3);
  });
});

describe('the fair morning after', () => {
  it('clears the storm slowly and pulls the weather toward clear', () => {
    const storm = new Storm();
    run(storm, true, stormRules.rollIn + 1);
    for (let t = 0; t < stormRules.rollOut; t += 1 / 30) storm.update(1 / 30, false, stormRules.dawnOut);
    expect(storm.strength).toBeGreaterThan(0.6);
    const weather = new Weather(31);
    weather.setting = 'stormy';
    weather.fair = 1;
    weather.update(1);
    expect(weather.rain).toBe(0);
    expect(weather.haze).toBe(0);
    weather.fair = 0;
    weather.update(1);
    expect(weather.rain).toBe(1);
  });
});

