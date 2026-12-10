import { describe, expect, it } from 'vitest';
import { boltBeside, Storm, stormRules, type Strike, type Thunder } from '../../src/gameplay/storm';
import { Weather } from '../../src/gameplay/weather';
import { thunderMix, thunderRules } from '../../src/audio/events';
import { stormSamples } from '../../src/audio/samples';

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
      for (const t of r.thunder) heard.push({ at: now, distance: t.distance });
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

describe('the weather turning on the tour (specs/45-mesozoic-mountain.md#how-fierce)', () => {
  /** Holds the storm at `level` for `seconds`: its strikes, thunder and brightest flash. */
  const hold = (storm: Storm, level: number, seconds: number) => {
    const thunder: Thunder[] = [];
    const strikes: Strike[] = [];
    let brightest = 0;
    for (let t = 0; t < seconds; t += 1 / 30) {
      const r = storm.update(1 / 30, level);
      thunder.push(...r.thunder);
      if (r.strike) strikes.push(r.strike);
      brightest = Math.max(brightest, storm.flash);
    }
    return { thunder, strikes, brightest };
  };

  it('flickers faint and far as the tour sets off, then nearer, brighter and more often at each stop, never grounding', () => {
    const storm = new Storm();
    hold(storm, stormRules.gather[0], 10);
    const setOff = hold(storm, stormRules.gather[0], 300);
    hold(storm, stormRules.gather[1], 10);
    const first = hold(storm, stormRules.gather[1], 300);
    hold(storm, stormRules.gather[2], 10);
    const second = hold(storm, stormRules.gather[2], 300);
    expect(storm.strength).toBeCloseTo(stormRules.gather[2], 5);
    expect(storm.strength).toBeLessThan(stormRules.grounds);
    // Each step brings more lightning, nearer and brighter.
    expect(setOff.strikes.length).toBeGreaterThanOrEqual(6);
    expect(first.strikes.length).toBeGreaterThan(setOff.strikes.length * 1.4);
    expect(second.strikes.length).toBeGreaterThan(first.strikes.length * 1.2);
    const nearest = (h: typeof setOff) => Math.min(...h.strikes.map((s) => s.distance));
    const farthest = (h: typeof setOff) => Math.max(...h.strikes.map((s) => s.distance));
    // Far out at first, its thunder coming many seconds after the flash.
    expect(nearest(setOff)).toBeGreaterThanOrEqual(5000);
    expect(nearest(setOff) / stormRules.sound).toBeGreaterThan(14);
    expect(farthest(first)).toBeLessThan(nearest(setOff));
    expect(farthest(second)).toBeLessThan(nearest(first));
    expect(nearest(second)).toBeGreaterThanOrEqual(2000);
    expect(setOff.brightest).toBeLessThanOrEqual(0.25);
    expect(first.brightest).toBeGreaterThan(setOff.brightest);
    expect(second.brightest).toBeGreaterThan(first.brightest);
    expect(second.brightest).toBeLessThan(1);
    // None of it is the full lightning that shows a glimpse; every strike is heard.
    for (const h of [setOff, first, second]) {
      for (const s of h.strikes) expect(s.glow).toBeLessThan(1);
      expect(h.thunder.length).toBeGreaterThanOrEqual(h.strikes.length - 2);
    }
    hold(storm, 0, stormRules.rollOut);
    expect(storm.strength).toBe(0);
  });

  it('strikes most often at its height', () => {
    const count = (level: number) => {
      const storm = new Storm();
      hold(storm, level, stormRules.rollIn);
      return hold(storm, level, 300).strikes;
    };
    const broken = count(0.85),
      height = count(1);
    expect(height.length).toBeGreaterThan(broken.length * 1.3);
    for (const s of [...broken, ...height]) expect(s.glow).toBe(1);
    // Once it has broken, a second or few between flash and thunder; at its height, hardly any,
    // and now and then none to speak of.
    for (const s of broken) expect(s.distance).toBeGreaterThanOrEqual(300);
    expect(Math.max(...broken.map((s) => s.distance))).toBeLessThanOrEqual(1200 + 1e-6);
    expect(Math.max(...height.map((s) => s.distance))).toBeLessThanOrEqual(700 + 1e-6);
    expect(height.filter((s) => s.distance / stormRules.sound < 0.45).length).toBeGreaterThanOrEqual(3);
  });

  it('breaks with a bolt beside the third stop: a full flash now, and its crack at once', () => {
    const storm = new Storm();
    hold(storm, stormRules.gather[2], 30);
    const stop = { x: 400, z: 100 };
    const at = boltBeside(stop, { x: 0, z: 0 });
    expect(Math.hypot(at.x - stop.x, at.z - stop.z)).toBeCloseTo(stormRules.bolt, 5);
    // On the far side from the middle.
    expect(Math.hypot(at.x, at.z)).toBeGreaterThan(Math.hypot(stop.x, stop.z));
    const eye = { now: 100, x: stop.x, z: stop.z };
    const strike = storm.bolt(at, eye);
    expect(strike.distance).toBeCloseTo(stormRules.bolt, 5);
    expect(strike.glow).toBe(1);
    const heard: Thunder[] = [];
    for (let i = 1; i <= 6; i++) {
      heard.push(...storm.update(1 / 30, 0.85, stormRules.rollOut, { ...eye, now: eye.now + i / 30 }).thunder);
      if (i === 1) expect(storm.flash).toBe(1);
    }
    // Thunder within a fifth of a second.
    expect(heard.map((t) => t.distance)).toContain(strike.distance);
  });

  it('hears the thunder from where the strike was', () => {
    const storm = new Storm();
    const eye = { now: 50, x: 0, z: 0 };
    const strike = storm.bolt({ x: 300, z: 0 }, eye);
    const heard: Thunder[] = [];
    for (let i = 1; i <= 40; i++) heard.push(...storm.update(1 / 30, 1, stormRules.rollOut, { ...eye, now: eye.now + i / 30 }).thunder);
    expect(heard).toHaveLength(1);
    expect(heard[0].distance).toBeCloseTo(300, 5);
    // Off to +x: sin(bearing) 1.
    expect(Math.sin(heard[0].bearing)).toBeCloseTo(1, 5);
    expect(heard[0].bearing).toBeCloseTo(strike.bearing, 5);
  });

  it("lights a story's bolt long enough to see what stands in it", () => {
    const storm = new Storm();
    const eye = { now: 10, x: 0, z: 0 };
    const lit = (long: boolean) => {
      const s = new Storm();
      s.bolt({ x: 100, z: 0 }, eye, long);
      let seen = 0;
      for (let i = 1; i <= 90; i++) {
        s.update(1 / 60, 1, stormRules.rollOut, { ...eye, now: eye.now + i / 60 });
        if (s.flash > 0.2) seen += 1 / 60;
      }
      return seen;
    };
    expect(lit(false)).toBeLessThan(0.5);
    expect(lit(true)).toBeGreaterThanOrEqual(1);
    expect(storm.flash).toBe(0);
  });

  it('darkens before it rains much', () => {
    const weather = new Weather(31);
    weather.setting = 'clear';
    weather.storm = stormRules.gather[1];
    weather.update(1);
    expect(weather.haze).toBeGreaterThan(0.2);
    expect(weather.rain).toBe(0);
    weather.storm = stormRules.gather[2];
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
      for (const d of r.thunder) thunder.push({ at: now, distance: d.distance });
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
    for (const t of far.thunder.slice(0, 5)) expect(t.distance).toBeGreaterThanOrEqual(stormRules.near);
  });
});

// The town's thunderstorms (specs/20-water.md#thunderstorms) run a storm of their own.
describe("the town's thunderstorm", () => {
  const strikes = (storm: Storm, seconds: number) => {
    const out: number[] = [];
    for (let now = 0; now < seconds; ) {
      now += 1 / 60;
      if (storm.update(1 / 60, 1, stormRules.rollOut, { now, x: 0, z: 0 }).strike) out.push(Math.round(now * 100));
    }
    return out;
  };

  it("strikes at moments of its own, never with the island storm's", () => {
    const island = strikes(new Storm(), 240);
    const town = strikes(new Storm({ key: 'weather' }), 240);
    expect(town.length).toBeGreaterThan(15);
    expect(town).not.toEqual(island);
    // The island's storm is as it was.
    expect(strikes(new Storm({ key: 'storm' }), 240)).toEqual(island);
  });

  it('rolls in over its own time', () => {
    const storm = new Storm({ key: 'weather', rollIn: 60 });
    run(storm, true, 30);
    expect(storm.strength).toBeCloseTo(0.5, 1);
    run(storm, true, 31);
    expect(storm.strength).toBe(1);
  });
});

describe('thunder as heard (specs/45-mesozoic-mountain.md#thunder)', () => {
  it('cracks close by, booms at a middling distance and rolls far off', () => {
    expect(thunderMix(60).sample).toBe('thunderNear');
    expect(thunderMix(300).sample).toBe('thunderNear');
    expect(thunderMix(800).sample).toBe('thunderMid');
    expect(thunderMix(1500).sample).toBe('thunderMid');
    expect(thunderMix(2500).sample).toBe('thunderFar');
    expect(thunderMix(7000).sample).toBe('thunderFar');
  });

  it('is quieter, more muffled and more echo the farther it is, yet still heard from the farthest strike', () => {
    const at = [40, 200, 600, 1500, 3000, 5000, 7000].map(thunderMix);
    for (let i = 1; i < at.length; i++) {
      expect(at[i].level).toBeLessThan(at[i - 1].level + 1e-9);
      expect(at[i].cutoff).toBeLessThan(at[i - 1].cutoff + 1e-9);
      expect(at[i].echo).toBeGreaterThanOrEqual(at[i - 1].echo);
    }
    // Close by, 3 dB up on its recording's loudness: thunder is loud (2026-12-08, by ear in the sound lab).
    expect(thunderRules.loud).toBeCloseTo(10 ** (3 / 20), 5);
    expect(at[0].level).toBeCloseTo(thunderRules.loud, 5);
    // The farthest roll still carries: no more than about 10 dB under the clap.
    expect(at[at.length - 1].level / at[0].level).toBeGreaterThan(0.3);
    expect(at[at.length - 1].level / at[0].level).toBeLessThan(0.45);
    // A strike a kilometer off is under 4 dB down.
    expect(thunderMix(1000).level / at[0].level).toBeGreaterThan(10 ** (-4 / 20));
    expect(at[at.length - 1].cutoff).toBeLessThan(1000);
    expect(at[0].cutoff).toBeGreaterThan(8000);
    // The roll's recording plays 3 dB up on the strike's, so a distant roll carries over the rain;
    // all three 3 dB up on where loudness leveling first put them (2026-12-08, by ear in the sound lab).
    expect(stormSamples.thunderFar.loudness - stormSamples.thunderMid.loudness).toBeCloseTo(3, 1);
    expect(stormSamples.thunderNear.loudness).toBeCloseTo(-6, 1);
    expect(stormSamples.thunderMid.loudness).toBeCloseTo(-7.3, 1);
  });
});
