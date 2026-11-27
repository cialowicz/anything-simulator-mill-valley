import { describe, expect, it } from 'vitest';
import { CloudDrift, cloudLayout, cloudShadows, cloudShade, cloudRules } from '../../src/gameplay/cloud-shadows';
import { skyAt } from '../../src/gameplay/sky';

const bounds = { minX: -10_000, maxX: 10_000, minZ: -8_000, maxZ: 8_000 };

describe('cloud shadows', () => {
  it('lays the clouds out over the whole map and past it, high up, the same every time', () => {
    const a = cloudLayout(bounds),
      b = cloudLayout(bounds);
    expect(a).toEqual(b);
    expect(a.length).toBe(cloudRules.count);
    for (const c of a) {
      expect(c.y).toBeGreaterThan(1000);
      expect(c.x).toBeGreaterThanOrEqual(bounds.minX - 1500);
      expect(c.x).toBeLessThanOrEqual(bounds.maxX + 1500);
    }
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
