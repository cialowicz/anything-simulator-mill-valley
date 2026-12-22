// The rally cars' and the Formula 88's exhaust flames, on a gear change and on lifting off (specs/86-rally-cars.md#flames-on-the-shift).
import { describe, expect, it } from 'vitest';
import { engineOf, Gearbox } from '../../src/audio/mix';
import { flameRules, ExhaustFlames } from '../../src/gameplay/exhaust-flames';
import { specs } from '../../src/gameplay/vehicles';

const cars = ['grpb', 'wrc', 'formula'] as const;
/** Speeds, m/s, in first and in second gear for all three. */
const first = 12, second = 27;
/** The speed at which a car in second gear turns this share of its redline. */
const inSecond = (id: (typeof cars)[number], revs: number) => 0.45 * specs[id].topSpeed * revs;

/** Runs `flames` for a while at a speed: every bang heard, and the longest flame seen. */
function hold(flames: ExhaustFlames, seconds: number, speed: number, throttle: number, hz = 60) {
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
  it.each(cars.flatMap((id) => [30, 60, 120].map((hz) => [id, hz] as const)))('the %s pops through an upshift under power, each smaller, at %i fps', (id, hz) => {
    const flames = new ExhaustFlames(id), rules = flameRules[id];
    expect(hold(flames, 1, first, 1, hz)).toEqual(nothing);
    const { barks, longest } = hold(flames, 0.5, second, 1, hz);
    expect(barks).toEqual(rules.up.map(([, size]) => size));
    expect([...barks].sort((a, b) => b - a)).toEqual(barks);
    expect(longest).toBeCloseTo(rules.length);
    // Over within a third of a second, and none while it stays in gear.
    expect(flames.flame).toBe(0);
    expect(hold(flames, 3, second, 1, hz)).toEqual(nothing);
  });

  it('the GRP-B barks more than the WR-C, and with the longer flame', () => {
    expect(flameRules.grpb.up).toHaveLength(3);
    expect(flameRules.wrc.up).toHaveLength(2);
    expect(flameRules.grpb.length).toBeGreaterThan(flameRules.wrc.length);
  });

  it.each(cars)('the %s pops smaller on a downshift, braking or just slowing', (id) => {
    for (const slow of [9, 8.5]) {
      const flames = new ExhaustFlames(id);
      // Rolling along at no gas, so nothing's left over from lifting.
      hold(flames, 1, second, 0);
      const { barks, longest } = hold(flames, 0.5, slow, 0);
      expect(barks).toEqual(flameRules[id].down.map(([, size]) => size));
      expect(longest).toBeGreaterThan(0.3);
      expect(longest).toBeLessThan(flameRules[id].length);
    }
  });

  it.each(cars)('the %s flames at the very shifts its engine sound makes', (id) => {
    const flames = new ExhaustFlames(id), box = new Gearbox(specs[id].topSpeed, engineOf(specs[id]));
    const heard: number[] = [], seen: number[] = [];
    const most = 0.75 * specs[id].topSpeed;
    for (let i = 0, quiet = 1; i < 60 * 30; i++) {
      // Up to three quarters of top speed and back down.
      const t = i / 60, speed = Math.max(0, most * (t < 16 ? t / 16 : 1 - (t - 16) / 11));
      // Eased off, not lifted, so only the shifts pop.
      const gas = t < 16 ? 1 : t < 17 ? 0.4 : 0;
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
      const flames = new ExhaustFlames('grpb');
      hold(flames, 1, from, gas);
      expect(hold(flames, 1, to, gas), `${from} to ${to} m/s on ${gas}`).toEqual(nothing);
    }
  });

  it('sets nothing off getting in at speed, after a stall or once reset', () => {
    const flames = new ExhaustFlames('grpb');
    expect(hold(flames, 1, 45, 1)).toEqual(nothing);
    flames.update(0.8, second, 1);
    expect([flames.flame, flames.bark]).toEqual([0, 0]);
    expect(hold(flames, 1, second, 1)).toEqual(nothing);
    flames.reset();
    expect(hold(flames, 1, 45, 1)).toEqual(nothing);
  });

  it('freezes with the clock, and a reset puts a flame out', () => {
    const flames = new ExhaustFlames('wrc');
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

describe('pops on lifting off (specs/86-rally-cars.md#lifting-off)', () => {
  /** Flat out in second gear at `revs` of the redline, then `gas` for a while. */
  const lift = (id: (typeof cars)[number], revs = 0.8, gas = 0, hz = 60, flames = new ExhaustFlames(id)) => {
    const speed = inSecond(id, revs);
    hold(flames, 1, speed, 1, hz);
    return { flames, speed, ...hold(flames, 1, speed, gas, hz) };
  };
  const sizes = (id: (typeof cars)[number], n = 0) => flameRules[id].lift[n].map(([, size]) => size);

  it.each(cars.flatMap((id) => [30, 60, 120].map((hz) => [id, hz] as const)))('the %s barks a few times off the gas at high revs, at %i fps', (id, hz) => {
    const { barks, longest, flames, speed } = lift(id, 0.8, 0, hz);
    expect(barks).toEqual(sizes(id));
    expect(barks.length).toBeGreaterThanOrEqual(2);
    expect(longest).toBeGreaterThan(0.5);
    expect(longest).toBeLessThan(flameRules[id].length * 1.001);
    // Once only, and none coasting on.
    expect(flames.flame).toBe(0);
    expect(hold(flames, 2, speed, 0, hz)).toEqual(nothing);
  });

  it.each(cars)('the %s’s are uneven, and different from one lift to the next', (id) => {
    const { lift: patterns } = flameRules[id], flames = new ExhaustFlames(id);
    for (const pops of patterns) {
      expect(pops[pops.length - 1][0]).toBeLessThan(0.6);
      const gaps = pops.slice(1).map(([at], i) => +(at - pops[i][0]).toFixed(3));
      if (gaps.length > 1) expect(new Set(gaps).size, `${gaps}`).toBeGreaterThan(1);
      for (const gap of gaps) expect(gap).toBeGreaterThan(0.05);
    }
    const runs = [0, 1, 2, 3].map(() => lift(id, 0.8, 0, 120, flames).barks);
    expect(runs).toEqual([0, 1, 2, 0].map((n) => sizes(id, n % patterns.length)));
    expect(new Set(runs.map(String)).size).toBe(3);
  });

  it.each(cars)('the %s stays quiet lifting at low revs, easing off, or after a dab of gas', (id) => {
    expect(lift(id, 0.55).barks).toEqual([]);
    expect(lift(id, 0.8, 0.3).barks).toEqual([]);
    const flames = new ExhaustFlames(id), speed = inSecond(id, 0.8);
    // Half a second at a third of the gas on the way: eased, not lifted.
    hold(flames, 1, speed, 1);
    hold(flames, 0.5, speed, 0.3);
    expect(hold(flames, 1, speed, 0)).toEqual(nothing);
    hold(flames, 0.2, speed, 1);
    expect(hold(flames, 1, speed, 0)).toEqual(nothing);
    // A trigger let go in a fifth of a second still counts.
    hold(flames, 1, speed, 1);
    hold(flames, 0.2, speed, 0.3);
    expect(hold(flames, 1, speed, 0).barks.length).toBeGreaterThan(1);
  });

  it('stops when the gas goes back on, and gives way to a downshift', () => {
    const flames = new ExhaustFlames('grpb'), speed = inSecond('grpb', 0.8);
    hold(flames, 1, speed, 1);
    expect(hold(flames, 0.1, speed, 0).barks).toHaveLength(1);
    expect(hold(flames, 1, speed, 1).barks).toEqual([]);
    expect(hold(flames, 0.1, speed, 0).barks).toHaveLength(1);
    expect(hold(flames, 1, 10, 0).barks).toEqual(flameRules.grpb.down.map(([, size]) => size));
  });

  it('sets nothing off backing up, after a stall, or on being reset', () => {
    const flames = new ExhaustFlames('formula'), speed = inSecond('formula', 0.8);
    hold(flames, 1, -speed, 1);
    expect(hold(flames, 1, -speed, 0)).toEqual(nothing);
    hold(flames, 1, speed, 1);
    flames.update(0.8, speed, 0);
    expect(hold(flames, 1, speed, 0)).toEqual(nothing);
    hold(flames, 1, speed, 1);
    flames.reset();
    expect(hold(flames, 1, speed, 0)).toEqual(nothing);
  });
});
