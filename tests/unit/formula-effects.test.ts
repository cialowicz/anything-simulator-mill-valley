import { expect, it } from 'vitest';
import { flameRules } from '../../src/gameplay/exhaust-flames';
import { cueRules, floorLoad, FormulaCues, formulaRainLight, RivalCues } from '../../src/gameplay/formula-effects';

it('flashes the rear light twice per second at night, in rain and while the road dries', () => {
  const cycle = (night: boolean, rain: number, wetness: number) =>
    [0, 0.24, 0.25, 0.49, 0.5, 0.75, 1].map(t => formulaRainLight(t, night, rain, wetness));
  const flashes = [true, true, false, false, true, false, true];
  expect(cycle(false, 0, 0)).toEqual(flashes.map(() => false));
  expect(cycle(true, 0, 0)).toEqual(flashes);
  expect(cycle(false, 0.1, 0)).toEqual(flashes);
  expect(cycle(false, 0, 0.15)).toEqual(flashes);
  expect(cycle(true, 1, 1)).toEqual(flashes);
});

it.each([30, 60])('triggers once per brake application or compression at %i fps', hz => {
  const cues = new FormulaCues();
  const tick = (brake: number, compression: number, speed = 30) => {
    cues.update(1 / hz, speed, brake, 0, compression);
    return cues.sparks;
  };
  expect(tick(0, 0)).toBe(false);
  expect(tick(0.75, 0)).toBe(true);
  for (let i = 0; i < hz; i++) expect(tick(1, 0)).toBe(false);
  expect(tick(0, 0.85, 20)).toBe(true);
  tick(0, 0.6);
  expect(tick(0, 0.9)).toBe(false);
  for (let i = 0; i < hz; i++) expect(tick(0, 0.8)).toBe(false);
  tick(0, 0.64);
  expect(tick(0, 0.9)).toBe(true);
});

it.each([30, 60, 120])('scrapes the floor every 35 m or so flat out on pavement at %i fps', hz => {
  const scrapes = (speed: number, compression: number) => {
    const cues = new FormulaCues();
    let n = 0;
    for (let i = 0; i < 10 * hz; i++) {
      cues.update(1 / hz, speed, 0, 1, compression);
      expect(cues.sparks).toBe(false);
      if (cues.scrape) n++;
    }
    return n;
  };
  // 750 m at 75 m/s.
  expect(scrapes(75, 0.2)).toBeGreaterThanOrEqual(18);
  expect(scrapes(75, 0.2)).toBeLessThanOrEqual(24);
  expect(scrapes(59, 0.2)).toBe(0);
  expect(scrapes(75, -1)).toBe(0);
});

it('keeps the hardest compression on pavement between two drawn frames', () => {
  const wheel = (compression: number, surface = 'pavement', contact = true) => ({ contact, surface, compression, travel: 0.05 });
  expect(floorLoad([wheel(0.01), wheel(0.02)], -1)).toBeCloseTo(0.4);
  expect(floorLoad([wheel(0.01), wheel(0.02)], 0.9)).toBe(0.9);
  expect(floorLoad([wheel(0.04, 'dirt'), wheel(0.04, 'pavement', false)], -1)).toBe(-1);
  // A wheel hanging on its springs still counts as on the road.
  expect(floorLoad([wheel(-0.01)], -1)).toBe(0);
});

it('ignores gravel, airborne wheels, crawling, reverse, light brakes and steady loads', () => {
  for (const [speed, brake, load] of [[45, 1, -1], [19, 1, 1], [29, 1, 0], [-40, 1, 1], [40, 0.74, 0.84]]) {
    const cues = new FormulaCues();
    cues.update(0.02, speed, 0, 0, 0);
    cues.update(0.02, speed, brake, 0, load);
    expect(cues.sparks).toBe(false);
    expect(cues.flame).toBe(0);
  }
});

it.each([30, 60, 120])('streams a strike’s sparks over a quarter of a second, as many at %i fps', hz => {
  const thrown = (brake: number, speed: number, seconds = 0.34, load = 0.2) => {
    const cues = new FormulaCues(), frames: number[] = [];
    cues.update(1 / hz, speed, 0, 0, load);
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      cues.update(1 / hz, speed, brake, 0, i > 0.1 * hz && load < 0 ? -1 : 0.2);
      frames.push(cues.shower);
    }
    return { total: frames.reduce((s, n) => s + n, 0), frames };
  };
  const { total, frames } = thrown(1, 40);
  expect(total).toBeCloseTo(cueRules.strike.sparks);
  // Hardest first, over several frames, then done.
  expect(frames[0]).toBe(Math.max(...frames));
  expect(frames[0]).toBeLessThan(total / 2);
  expect(frames.filter((n) => n > 0).length).toBeGreaterThanOrEqual(0.2 * hz);
  expect(frames[frames.length - 1]).toBe(0);
  expect(thrown(0, 40).total).toBe(0);
});

it('stops the shower when the wheels leave the pavement, and on a reset', () => {
  const cues = new FormulaCues();
  const tick = (load = 0) => {
    cues.update(0.02, 40, 1, 0, load);
    return cues.shower;
  };
  cues.update(0.02, 40, 0, 0, 0);
  expect(tick()).toBeGreaterThan(0);
  expect(tick(-1)).toBe(0);
  expect(tick()).toBe(0);
  cues.reset();
  cues.update(0.02, 40, 0, 0, 0);
  expect(tick()).toBeGreaterThan(0);
  cues.reset();
  expect(cues.shower).toBe(0);
  // A paused frame throws none.
  cues.update(0, 40, 1, 0, 0);
  expect(cues.shower).toBe(0);
});

it('uses the Formula sound gearing, pops on a shift and gives smaller ones slowing down', () => {
  const cues = new FormulaCues();
  const tick = (speed: number, gas = 1, brake = 0, dt = 0.02) => {
    cues.update(dt, speed, brake, gas, 0);
    return cues.flame;
  };
  expect(tick(20)).toBe(0);
  expect(tick(25, 0.49)).toBe(0);
  const { length, down } = flameRules.formula;
  expect(tick(40, 0.5)).toBeCloseTo(length);
  expect(cues.bark).toBe(1);
  // Paused, the flame hangs there and isn't heard again.
  expect(tick(40, 1, 0, 0)).toBeCloseTo(length);
  expect(cues.bark).toBe(0);
  expect(tick(40)).toBeLessThan(length);
  expect(tick(40, 1, 0, 0.4)).toBe(0);
  expect(tick(75)).toBeCloseTo(length);
  expect(tick(75, 0.4, 0, 0.45)).toBe(0);
  expect(tick(33, 0, 1)).toBeCloseTo(length * down[0][1]);
  expect(cues.bark).toBe(down[0][1]);
  expect(tick(30, 0, 1, 0.4)).toBe(0);
});

it('pops off the gas at high revs, and a rival does as it brakes for a bend, not as its speed wavers', () => {
  const cues = new FormulaCues();
  let barks = 0;
  for (let i = 0; i < 120; i++) {
    cues.update(1 / 60, 80, 0, i < 60 ? 1 : 0, 0);
    if (cues.bark) barks++;
  }
  expect(barks).toBe(flameRules.formula.lift[0].length);
  const pops = (slowing: number, wave = 0) => {
    const rival = new RivalCues();
    let x = 0, speed = 80, n = 0;
    for (let i = 0; i < 60; i++) {
      speed = i < 30 ? 80 + wave * (i % 2) : speed - slowing / 20;
      x += speed / 20;
      rival.observe(1 / 20, x, 0, speed, 0, true);
      if (i > 3 && rival.bark) n++;
    }
    return n;
  };
  expect(pops(12)).toBeGreaterThan(1);
  expect(pops(0, 0.1)).toBe(0);
  expect(pops(1)).toBe(0);
});

it('does not replay shifts or strikes after a discontinuity or on initial placement', () => {
  const cues = new FormulaCues();
  for (const [dt, speed] of [[0.02, 75], [0.6, 30], [0.02, 30]]) {
    cues.update(dt, speed, 1, 1, 1);
    expect(cues.sparks).toBe(false);
    expect(cues.flame).toBe(0);
  }
  cues.reset();
  cues.update(0.02, 75, 1, 1, 1);
  expect(cues.flame).toBe(0);
  expect(cues.sparks).toBe(false);
});

it('reads rivals from successive poses, suppressing jumps, stalls and contact corrections', () => {
  const cue = new RivalCues();
  const drive = (x: number, speed: number, grade = 0, dt = 0.1) => {
    cue.observe(dt, x, 0, speed, grade, true);
    return cue.sparks;
  };
  drive(0, 40);
  expect(drive(4, 38)).toBe(true);
  for (let i = 0; i < 6; i++) expect(drive(4, 38)).toBe(false);
  expect(drive(30, 35)).toBe(false);
  expect(drive(35, 36, 0.05)).toBe(true);
  expect(drive(300, 70)).toBe(false);
  expect(cue.flame).toBe(0);
  expect(drive(303, 28)).toBe(false);
  expect(cue.flame).toBe(0);
});
