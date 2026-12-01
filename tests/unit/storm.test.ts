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
      const t = heard.find((h) => Math.abs(h.distance - s.distance) < 1e-6)!;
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


describe('one storm for everyone (docs/object-model-design.md)', () => {
  /** A player's storm, stepped by their own frames on the shared clock, standing at (x, z) from its middle. */
  const player = (x: number, z: number, frames: () => number, seconds: number) => {
    const storm = new Storm();
    const strikes: string[] = [];
    const thunder: { at: number; distance: number }[] = [];
    const flashes: number[] = [];
    for (let now = 0; now < seconds; ) {
      const dt = frames();
      now += dt;
      const r = storm.update(dt, true, stormRules.rollOut, { now, x, z });
      if (r.strike) strikes.push(`${r.strike.x.toFixed(1)},${r.strike.z.toFixed(1)}`);
      for (const d of r.thunder) thunder.push({ at: now, distance: d });
      if (Math.abs(now - 200) < 0.02) flashes.push(storm.flash);
    }
    return { strikes, thunder, storm };
  };
  let s = 3;
  const uneven = () => ((s = (s * 1103515245 + 12345) % 2147483648), 0.01 + (s / 2147483648) * 0.04);

  it('strikes in the same places at the same moments on every screen, however it draws', () => {
    const a = player(0, 0, () => 1 / 60, 240);
    const b = player(900, -400, uneven, 240);
    expect(a.strikes.length).toBeGreaterThan(15);
    expect(b.strikes).toEqual(a.strikes);
  });

  it('flashes alike for everyone at the same moment', () => {
    const a = new Storm(),
      b = new Storm();
    const seen: [number, number][] = [];
    for (let now = 0, nb = 0; now < 120; ) {
      now += 1 / 60;
      a.update(1 / 60, true, stormRules.rollOut, { now, x: 0, z: 0 });
      while (nb < now - 1e-9) {
        const dt = Math.min(1 / 25, now - nb);
        nb += dt;
        b.update(dt, true, stormRules.rollOut, { now: nb, x: 500, z: 500 });
      }
      if (now > 40) seen.push([a.flash, b.flash]);
    }
    expect(seen.some(([fa]) => fa > 0.5)).toBe(true);
    for (const [fa, fb] of seen) expect(fb).toBeCloseTo(fa, 5);
  });

  it("brings each player the thunder after their own distance from the strike, at the speed of sound", () => {
    const near = player(0, 0, () => 1 / 60, 200);
    const far = player(1500, 0, () => 1 / 60, 200);
    expect(far.thunder.length).toBeGreaterThan(10);
    // The same strikes, heard at different distances and moments.
    expect(far.thunder.map((t) => t.distance)).not.toEqual(near.thunder.map((t) => t.distance));
    for (const t of far.thunder.slice(0, 5)) expect(t.distance).toBeGreaterThanOrEqual(stormRules.distance[0]);
  });
});
