// The rally cars' exhaust flames on a gear change (specs/86-rally-cars.md#flames-on-the-shift).
import { describe, expect, it } from 'vitest';
import { engineOf, Gearbox } from '../../src/audio/mix';
import { flameRules, ShiftFlames } from '../../src/gameplay/shift-flames';
import { specs } from '../../src/gameplay/vehicles';

const both = ['grpb', 'wrc'] as const;
/** Speeds, m/s, in first and in second gear for both. */
const first = 12, second = 20;

/** Runs `flames` for a while at a speed: every bang heard, and the longest flame seen. */
function hold(flames: ShiftFlames, seconds: number, speed: number, throttle: number, hz = 60) {
  const barks: number[] = [];
  let longest = 0;
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    flames.update(1 / hz, speed, throttle);
    if (flames.bark) barks.push(flames.bark);
    longest = Math.max(longest, flames.flame);
  }
  return { barks, longest };
}
const nothing = { barks: [], longest: 0 };

describe('flames on the shift', () => {
  it.each(both.flatMap((id) => [30, 60, 120].map((hz) => [id, hz] as const)))('the %s pops through an upshift under power, each smaller, at %i fps', (id, hz) => {
    const flames = new ShiftFlames(id), rules = flameRules[id];
    expect(hold(flames, 1, first, 1, hz)).toEqual(nothing);
    const { barks, longest } = hold(flames, 0.5, second, 1, hz);
    expect(barks).toEqual(rules.up.map(([, size]) => size));
    expect([...barks].sort((a, b) => b - a)).toEqual(barks);
    expect(longest).toBeCloseTo(rules.length);
    // Over within a third of a second, and none while it stays in gear.
    expect(flames.flame).toBe(0);
    expect(hold(flames, 3, second, 1, hz)).toEqual(nothing);
  });

  it('the GRP-B barks more, and with the longer flame', () => {
    expect(flameRules.grpb.up).toHaveLength(3);
    expect(flameRules.wrc.up).toHaveLength(2);
    expect(flameRules.grpb.length).toBeGreaterThan(flameRules.wrc.length);
  });

  it.each(both)('the %s pops smaller on a downshift, braking or just slowing', (id) => {
    for (const slow of [9, 8.5]) {
      const flames = new ShiftFlames(id);
      hold(flames, 1, second, 0);
      const { barks, longest } = hold(flames, 0.5, slow, 0);
      expect(barks).toEqual(flameRules[id].down.map(([, size]) => size));
      expect(longest).toBeGreaterThan(0.3);
      expect(longest).toBeLessThan(flameRules[id].length);
    }
  });

  it.each(both)('the %s flames at the very shifts its engine sound makes', (id) => {
    const flames = new ShiftFlames(id), box = new Gearbox(specs[id].topSpeed, engineOf(specs[id]));
    const heard: number[] = [], seen: number[] = [];
    for (let i = 0, quiet = 1; i < 60 * 30; i++) {
      // Up to 55 m/s and back down.
      const t = i / 60, speed = t < 16 ? 3.4 * t : Math.max(0, 54.4 - 5 * (t - 16)), gas = t < 16 ? 1 : 0;
      const gear = box.gear;
      box.update(speed, gas, 1 / 60);
      if (box.gear !== gear && (box.gear > gear || speed > 8)) heard.push(i);
      flames.update(1 / 60, speed, gas);
      if (flames.bark && quiet > 0.5) seen.push(i);
      quiet = flames.bark ? 0 : quiet + 1 / 60;
    }
    expect(heard.length).toBeGreaterThan(6);
    expect(seen).toEqual(heard);
  });

  it('stays quiet easing up through the gears, crawling, reversing and standing', () => {
    const quiet: [number, number, number][] = [[first, second, 0.4], [second, 7, 0], [-first, -second, 1], [0, 0, 1]];
    for (const [from, to, gas] of quiet) {
      const flames = new ShiftFlames('grpb');
      hold(flames, 1, from, gas);
      expect(hold(flames, 1, to, gas), `${from} to ${to} m/s on ${gas}`).toEqual(nothing);
    }
  });

  it('sets nothing off getting in at speed, after a stall or once reset', () => {
    const flames = new ShiftFlames('grpb');
    expect(hold(flames, 1, 45, 1)).toEqual(nothing);
    flames.update(0.8, second, 1);
    expect([flames.flame, flames.bark]).toEqual([0, 0]);
    expect(hold(flames, 1, second, 1)).toEqual(nothing);
    flames.reset();
    expect(hold(flames, 1, 45, 1)).toEqual(nothing);
  });

  it('freezes with the clock, and a reset puts a flame out', () => {
    const flames = new ShiftFlames('wrc');
    flames.update(1 / 60, first, 1);
    flames.update(1 / 60, second, 1);
    const { flame } = flames;
    expect(flame).toBeGreaterThan(0);
    expect(flames.bark).toBeGreaterThan(0);
    flames.update(0, second, 1);
    // The flame hangs there; the bang isn't heard twice.
    expect([flames.flame, flames.bark]).toEqual([flame, 0]);
    flames.reset();
    expect(flames.flame).toBe(0);
  });
});
