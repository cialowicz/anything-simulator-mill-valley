// The island story's night and dawn (specs/45-mesozoic-mountain.md#night-and-dawn).
import { describe, expect, it } from 'vitest';
import { mistColor, nightRules, ParkNight, stormMist } from '../../src/gameplay/park-night';
import { stormRules } from '../../src/gameplay/storm';
import { glimpseRules } from '../../src/gameplay/glimpses';
import { skyAt, GameClock } from '../../src/gameplay/sky';

const dt = 0.1;
const r = nightRules;
/** Runs for `seconds` with the clock at `base` and the story at `stage`; the hours shown. */
function run(n: ParkNight, base: number, stage: string, seconds: number) {
  const hours: number[] = [];
  for (let t = 0; t < seconds; t += dt) hours.push(n.update(dt, base, stage));
  return hours;
}
const isDark = (h: number) => skyAt(h).daylight < 0.05;
/** Hours moved forward from a to b. */
const forward = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

describe('the story’s night', () => {
  it('leaves the clock alone with no story', () => {
    const n = new ParkNight();
    expect(run(n, 14, 'off', 2).every((h) => h === 14)).toBe(true);
    expect(n.active).toBe(false);
  });

  it('wheels round to night as the story starts, and holds it whatever the clock does', () => {
    const n = new ParkNight();
    run(n, 14, 'off', 1);
    const falling = run(n, 14, 'tour', r.fall + 1);
    expect(isDark(falling[0])).toBe(false);
    expect(falling[falling.length - 1]).toBeCloseTo(r.hour, 3);
    // Only ever forward.
    for (let i = 1; i < falling.length; i++) expect(forward(falling[i - 1], falling[i])).toBeLessThan(2);
    // Through every stage, as the clock runs on into the next day.
    for (const [base, stage] of [[16, 'tour'], [3, 'crossing'], [6, 'generator'], [9, 'roundup'], [12, 'radio'], [13, 'camp']] as const)
      expect(run(n, base, stage, 2).every((h) => Math.abs(h - r.hour) < 1e-6), stage).toBe(true);
    expect(n.active).toBe(true);
  });

  it('keeps the night you already have', () => {
    const n = new ParkNight();
    run(n, 1.5, 'off', 1);
    expect(run(n, 1.5, 'tour', 3).every((h) => h === 1.5)).toBe(true);
    expect(run(n, 4, 'crossing', 3).every((h) => h === 1.5)).toBe(true);
  });

  it('is there at once for someone joining partway', () => {
    const n = new ParkNight();
    expect(n.update(dt, 13, 'crossing')).toBe(r.hour);
  });

  it('is there at once after joining a game, even during the tour', () => {
    const n = new ParkNight();
    // This device's own park, before the server's values arrive.
    run(n, 13, 'off', 1);
    n.reset();
    expect(n.update(dt, 13, 'tour')).toBe(r.hour);
  });

  it('brings the sun up slowly once it’s over, to the clock’s morning', () => {
    const n = new ParkNight();
    run(n, 14, 'tour', 1);
    const dawn = run(n, 9.9, 'done', r.wheel + r.rise + r.later + 2);
    // First light isn't for a while, then the sun takes its time.
    const light = (h: number) => skyAt(h).daylight;
    const first = dawn.findIndex((h) => light(h) > 0.05),
      full = dawn.findIndex((h) => light(h) > 0.95);
    expect(first * dt).toBeGreaterThan(r.wheel - 1);
    expect((full - first) * dt).toBeGreaterThan(10);
    expect(dawn[dawn.length - 1]).toBe(9.9);
    expect(n.active).toBe(false);
    // Fair weather with it, easing off afterward.
    expect(n.fair).toBeGreaterThan(0.9);
    run(n, 10, 'done', r.fairFor + 1);
    expect(n.fair).toBe(0);
  });

  it('just stays night if the clock is held at night, and returns the time if you quit', () => {
    const night = new ParkNight();
    run(night, 23, 'tour', 1);
    expect(run(night, 23, 'done', 5).every((h) => h === 23)).toBe(true);
    const quit = new ParkNight();
    run(quit, 14, 'tour', 1);
    const back = run(quit, 14, 'off', r.back + 1);
    expect(back[back.length - 1]).toBe(14);
    expect(quit.fair).toBe(0);
  });

  it('can be held by the main story too, from whether it is dark and whether the danger is over (specs/49-the-tide-things.md#the-missions)', () => {
    const hold = (n: ParkNight, base: number, dark: boolean, over: boolean, seconds: number) => {
      const hours: number[] = [];
      for (let t = 0; t < seconds; t += dt) hours.push(n.hold(dt, base, dark, over));
      return hours;
    };
    const n = new ParkNight();
    hold(n, 14, false, false, 1);
    expect(n.active).toBe(false);
    const falling = hold(n, 14, true, false, r.fall + 1);
    expect(falling[falling.length - 1]).toBeCloseTo(r.hour, 3);
    expect(hold(n, 15, true, false, 5).every((h) => Math.abs(h - r.hour) < 1e-6)).toBe(true);
    // Over: the sun comes up slowly.
    const dawn = hold(n, 9.9, false, true, r.wheel + r.rise + r.later + 2);
    expect(dawn.findIndex((h) => skyAt(h).daylight > 0.05) * dt).toBeGreaterThan(r.wheel - 1);
    expect(dawn[dawn.length - 1]).toBe(9.9);
    expect(n.active).toBe(false);
    // Left before it's over (the story started over): the clock comes straight back.
    const quit = new ParkNight();
    hold(quit, 14, true, false, 1);
    const back = hold(quit, 14, false, false, r.back + 1);
    expect(back[back.length - 1]).toBe(14);
  });

  it('can show its hour over the game clock, which keeps its own', () => {
    const clock = new GameClock();
    clock.override = 22.5;
    expect(clock.hour).toBe(22.5);
    expect(clock.base).toBe(14);
    clock.step(60);
    expect(clock.base).toBeCloseTo(15, 6);
    clock.override = null;
    expect(clock.hour).toBeCloseTo(15, 6);
    // The dawn moves a cycling clock on to morning, but not a pinned one.
    clock.morning(r.dawnHour);
    expect(clock.hour).toBe(r.dawnHour);
    clock.setting = 'noon';
    clock.morning(r.dawnHour);
    expect(clock.hour).toBe(12);
  });
});

describe('the storm’s mist', () => {
  const ultra = { start: 700, end: 16_000 };
  const low = { start: 700, end: 900 };
  it('closes in step by step with how fierce the storm is, 70 m at its height, and goes with it', () => {
    expect(stormMist(0, 0, ultra)).toEqual(ultra);
    const ends = [...stormRules.gather, 0.65, 0.75, 0.85, 1].map((s) => stormMist(s, 0, ultra).end);
    for (let i = 1; i < ends.length; i++) expect(ends[i]).toBeLessThan(ends[i - 1]);
    expect(ends[0]).toBeLessThan(ultra.end);
    expect(ends[0]).toBeGreaterThan(1500);
    expect(stormMist(stormRules.gather[2], 0, ultra).end).toBeCloseTo(450, -1);
    expect(stormMist(0.85, 0, ultra).end).toBeCloseTo(80, -1);
    expect(stormMist(1, 0, ultra).end).toBe(70);
    expect(stormMist(1, 0, ultra).start).toBeLessThan(20);
    // A little storm is a little mist.
    expect(stormMist(0.05, 0, ultra).end).toBeGreaterThan(stormMist(0.1, 0, ultra).end);
  });

  it('is the same mist on every graphics setting', () => {
    // From the moment the tour sets off, the same distance on every setting.
    for (const s of [...stormRules.gather, 0.6, 0.85, 1]) expect(stormMist(s, 0, low)).toEqual(stormMist(s, 0, ultra));
    expect(stormMist(stormRules.gather[0], 0, low).end).toBeGreaterThan(low.end);
    // A T. rex glimpse shows in it, not lost (at least 30% of it through the mist at its farthest),
    // from the storm breaking to its height.
    for (const s of [0.85, 1]) {
      const fog = stormMist(s, 0, ultra);
      expect((fog.end - glimpseRules.far) / (fog.end - fog.start)).toBeGreaterThanOrEqual(0.3);
    }
  });

  it('shows as a moonlit gray at night, not more darkness', () => {
    const night: [number, number, number] = [0.04, 0.06, 0.1];
    expect(mistColor(0, 0, night)).toEqual(night);
    const misty = mistColor(1, 0, night);
    for (let i = 0; i < 3; i++) expect(misty[i]).toBeGreaterThan(night[i] + 0.08);
    // By day it leaves the haze alone.
    expect(mistColor(1, 1, [0.6, 0.65, 0.7])).toEqual([0.6, 0.65, 0.7]);
  });

  it('thins out high above the ground', () => {
    expect(stormMist(1, 350, ultra).end).toBeGreaterThan(stormMist(1, 0, ultra).end * 1.4);
    expect(stormMist(1, 400, ultra).end).toBeGreaterThan(1500);
    expect(stormMist(1, 600, ultra)).toEqual(ultra);
  });
});
