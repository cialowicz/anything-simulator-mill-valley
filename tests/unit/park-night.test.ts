// The island story's night and dawn (specs/45-mesozoic-mountain.md#night-and-dawn).
import { describe, expect, it } from 'vitest';
import { nightRules, ParkNight } from '../../src/gameplay/park-night';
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
