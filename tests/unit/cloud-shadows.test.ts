import { describe, expect, it } from 'vitest';
import { CloudDrift, cloudLayout, cloudShadows, cloudShade, cloudRules, cloudTint, cloudsShowing } from '../../src/gameplay/cloud-shadows';
import { skyAt } from '../../src/gameplay/sky';

const bounds = { minX: -10_000, maxX: 10_000, minZ: -8_000, maxZ: 8_000 };

describe('cloud shadows', () => {
  it('lays the clouds out over the whole map and past it, high up, the same every time', () => {
    const a = cloudLayout(bounds),
      b = cloudLayout(bounds);
    expect(a).toEqual(b);
    expect(a.length).toBe(cloudRules.count + cloudRules.scattered.count + cloudRules.deck.count);
    for (const c of a) {
      expect(c.y).toBeGreaterThan(1000);
      expect(c.x).toBeGreaterThanOrEqual(bounds.minX - 1500);
      expect(c.x).toBeLessThanOrEqual(bounds.maxX + 1500);
    }
  });

  // 60 lone clouds 90–230 m across over a 36 km map read as scattered grey lumps (review 2026-11-29).
  it('gathers the clouds in groups, each cloud a few hundred meters across', () => {
    const clouds = cloudLayout(bounds).slice(0, cloudRules.count);
    for (const c of clouds) {
      expect(c.size).toBeGreaterThanOrEqual(cloudRules.size[0]);
      expect(c.size).toBeLessThanOrEqual(cloudRules.size[1]);
    }
    expect(cloudRules.size[0]).toBeGreaterThanOrEqual(250);
    // Every cloud has others of its group close by.
    for (const c of clouds) {
      const near = clouds.filter((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 2 * cloudRules.spread).length;
      expect(near).toBeGreaterThanOrEqual(cloudRules.perGroup - 1);
    }
  });

  // Fair weather's sky is as it was: the first 60, always showing.
  it('keeps fair weather’s clouds where they were, always showing', () => {
    const clouds = cloudLayout(bounds);
    const fair = clouds.slice(0, cloudRules.count);
    for (const c of fair) expect(c.appear).toBe(0);
    // As laid out before the cover came in (2026-12-07).
    expect(fair[0].x).toBeCloseTo(-5980.324, 2);
    expect(fair[59].z).toBeCloseTo(2895.884, 2);
    expect(fair.reduce((s, c) => s + c.x + c.z * 3 + c.y * 7 + c.size * 11, 0)).toBeCloseTo(847806.405, 1);
    expect(cloudsShowing(clouds, 0).length).toBe(cloudRules.count);
  });

  it('brings more clouds in as the cover thickens, each at its own point, until they cover the map', () => {
    const clouds = cloudLayout(bounds);
    const scattered = clouds.slice(cloudRules.count, cloudRules.count + cloudRules.scattered.count);
    const deck = clouds.slice(cloudRules.count + cloudRules.scattered.count);
    for (const c of scattered) {
      expect(c.appear).toBeGreaterThanOrEqual(cloudRules.scattered.appear[0]);
      expect(c.appear).toBeLessThanOrEqual(cloudRules.scattered.appear[1]);
      expect(c.y).toBeGreaterThan(1000);
    }
    for (const c of deck) {
      expect(c.appear).toBeGreaterThanOrEqual(cloudRules.deck.appear[0]);
      expect(c.appear).toBeLessThanOrEqual(cloudRules.deck.appear[1]);
      expect(c.size).toBeGreaterThanOrEqual(cloudRules.deck.size[0]);
      expect(c.y).toBeGreaterThan(1000);
    }
    // Not all at once: many different points.
    expect(new Set(clouds.map((c) => c.appear)).size).toBeGreaterThan(200);
    let last = 0;
    for (const cover of [0, 0.2, 0.33, 0.5, 0.67, 0.85, 1]) {
      const showing = cloudsShowing(clouds, cover);
      for (const c of showing) expect(c.appear).toBeLessThanOrEqual(cover);
      expect(showing.length).toBeGreaterThanOrEqual(last);
      last = showing.length;
    }
    expect(cloudsShowing(clouds, 0.33).length).toBeGreaterThan(cloudRules.count);
    expect(last).toBe(clouds.length);
    // Overcast, they cover most of the map (as seen from below, by their outlines).
    let under = 0,
      n = 0;
    for (let x = bounds.minX; x <= bounds.maxX; x += 200)
      for (let z = bounds.minZ; z <= bounds.maxZ; z += 200) {
        n++;
        if (clouds.some((c) => ((x - c.x) / (c.size * 1.05)) ** 2 + ((z - c.z) / (c.size * 0.6)) ** 2 < 1)) under++;
      }
    expect(under / n).toBeGreaterThan(0.8);
  });

  it('tints the clouds by the sky, never darker than it: white by day, warm at sunset, pale at night', () => {
    const noon = cloudTint(skyAt(12)),
      night = cloudTint(skyAt(0)),
      sky0 = skyAt(0);
    for (const v of noon) expect(v).toBeGreaterThan(0.85);
    // Pale against the night sky, not dark holes in it.
    night.forEach((v, i) => expect(v).toBeGreaterThan(sky0.horizon[i]));
    expect(Math.max(...night)).toBeLessThan(Math.min(...noon));
    // Some point near sunset is warmer than noon.
    const warm = [17.5, 18, 18.5, 19, 19.5, 20].map((h) => cloudTint(skyAt(h))).some((t) => t[0] - t[2] > noon[0] - noon[2] + 0.05);
    expect(warm).toBe(true);
  });

  it('drifts the clouds with the wind, wrapping around past the map', () => {
    const drift = new CloudDrift(bounds);
    drift.step(100, 10, 0);
    expect(drift.x).toBeCloseTo(100 * 10 * cloudRules.windShare, 6);
    expect(drift.z).toBeCloseTo(0, 6);
    for (let i = 0; i < 1000; i++) drift.step(100, 16, Math.PI / 2);
    expect(Math.abs(drift.z)).toBeLessThan(bounds.maxZ - bounds.minZ + 3000);
  });

  it('casts each shadow away from the sun, by the cloud’s height, and sends the nearest few', () => {
    const clouds = [
      { x: 0, y: 1200, z: 0, size: 150 },
      { x: 5000, y: 1200, z: 0, size: 150 },
      { x: 300, y: 1000, z: 300, size: 100 },
    ];
    // The sun high in the southeast-ish: shadows fall the other way, scaled by height.
    const sun = { x: 0.3, y: 0.9, z: 0.3 };
    const out = cloudShadows(clouds, { x: 0, z: 0 }, sun, { x: 0, z: 0 }, 2);
    expect(out.length).toBe(2 * 4);
    // Nearest: the low one at 300, 300, its shadow 333 m back from the sun.
    expect(out[0]).toBeCloseTo(300 - 1000 / 3, 3);
    expect(out[1]).toBeCloseTo(300 - 1000 / 3, 3);
    // Then the one overhead, its shadow 400 m back; not the far one.
    expect(out[4]).toBeCloseTo(-1200 * (0.3 / 0.9), 3);
    expect(out[5]).toBeCloseTo(-1200 * (0.3 / 0.9), 3);
    expect(out[6]).toBeGreaterThan(150);
  });

  it('shades by day in fair weather, not at night or under a storm’s overcast', () => {
    expect(cloudShade(skyAt(12), 0)).toBeGreaterThan(0.15);
    expect(cloudShade(skyAt(12), 0)).toBeLessThanOrEqual(cloudRules.shade);
    expect(cloudShade(skyAt(0), 0)).toBe(0);
    expect(cloudShade(skyAt(12), 1)).toBe(0);
  });
});
