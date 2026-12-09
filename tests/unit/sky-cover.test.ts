import { describe, expect, it } from 'vitest';
import { cloudCover, coverName, coverRules, deckShare, rainVisibility, starsSeen, stormDarkness } from '../../src/gameplay/sky-cover';
import { autumnKinds, weatherKinds, winterKinds } from '../../src/gameplay/weather';

/** How hard anything falls, as the game counts it: snow at 0.7. */
const falling = (k: { rain: number; snow?: number; hail?: number }) => Math.max(k.rain, (k.snow ?? 0) * 0.7, k.hail ?? 0);
const coverOf = (k: { rain: number; haze: number; snow?: number; hail?: number }) => cloudCover(k.haze, falling(k));

describe('cloud cover (specs/35-graphics.md#cloud-cover)', () => {
  it('names each kind of weather as a pilot would, in every season', () => {
    for (const kinds of [weatherKinds, autumnKinds]) {
      expect(coverName(coverOf(kinds.clear))).toBe('few');
      expect(coverName(coverOf(kinds.breezy))).toBe('few');
      expect(coverName(coverOf(kinds.windy))).toBe('scattered');
      expect(coverName(coverOf(kinds.stormy))).toBe('overcast');
    }
    expect(coverName(coverOf(autumnKinds.showers))).toBe('broken');
    expect(coverName(coverOf(winterKinds.sunny))).toBe('few');
    expect(coverName(coverOf(winterKinds.snowy))).toBe('overcast');
    expect(coverName(coverOf(winterKinds.stormy))).toBe('overcast');
    // The island story's storm: haze and rain both pushed to 1.
    expect(coverName(cloudCover(1, 1))).toBe('overcast');
  });

  it('rises with haze and with rain, never past 1', () => {
    expect(cloudCover(0.5, 0)).toBeGreaterThan(cloudCover(0, 0));
    expect(cloudCover(0, 0.5)).toBeGreaterThan(cloudCover(0, 0));
    expect(cloudCover(1, 1)).toBe(1);
    expect(cloudCover(0, 0)).toBeCloseTo(coverRules.base, 6);
  });

  it('turns the sky dome to the deck only as the clouds close in', () => {
    expect(deckShare(coverOf(weatherKinds.clear))).toBe(0);
    expect(deckShare(coverOf(weatherKinds.windy))).toBe(0);
    const broken = deckShare(coverOf(autumnKinds.showers));
    expect(broken).toBeGreaterThan(0);
    expect(broken).toBeLessThan(1);
    expect(deckShare(coverOf(weatherKinds.stormy))).toBe(1);
  });

  it('darkens the sky only in the strongest storms, not in showers', () => {
    expect(stormDarkness(0)).toBe(0);
    expect(stormDarkness(autumnKinds.showers.rain)).toBe(0);
    expect(stormDarkness(0.75)).toBeGreaterThan(0);
    expect(stormDarkness(0.75)).toBeLessThan(1);
    expect(stormDarkness(1)).toBe(1);
  });

  it('hides the stars and moon behind the clouds', () => {
    expect(starsSeen(coverOf(weatherKinds.clear))).toBe(1);
    expect(starsSeen(coverOf(autumnKinds.showers))).toBeLessThan(0.5);
    expect(starsSeen(coverOf(weatherKinds.stormy))).toBe(0);
  });

  it('shortens the view in rain and snow, even on Ultra, and less from the air', () => {
    expect(rainVisibility(0, 0)).toBe(Infinity);
    // The heaviest downpour closes in to 700 m; three quarters of it still sees about 4 km.
    expect(rainVisibility(1, 0)).toBeCloseTo(700, 0);
    expect(rainVisibility(0.75, 0)).toBeGreaterThan(3800);
    expect(rainVisibility(0.75, 0)).toBeLessThan(4200);
    expect(rainVisibility(1, 1)).toBeGreaterThan(rainVisibility(1, 0));
    expect(rainVisibility(1, 1)).toBeLessThanOrEqual(700 * 1.6 + 1);
    const showers = rainVisibility(autumnKinds.showers.rain, 0);
    expect(showers).toBeGreaterThan(2500);
    // Ultra's ground haze reaches 16 km: showers still close it in.
    expect(showers).toBeLessThan(16_000);
    // Less rain always sees farther.
    let last = Infinity;
    for (let f = 0.05; f <= 1.0001; f += 0.05) {
      const v = rainVisibility(f, 0);
      expect(v).toBeLessThan(last);
      last = v;
    }
  });
});
