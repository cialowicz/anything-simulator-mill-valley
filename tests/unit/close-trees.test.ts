import { describe, expect, it } from 'vitest';
import { CloseTreeSet, closeTreeRules } from '../../src/world/close-trees';

/** A repeatable random number source. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('close trees (specs/23-parks-and-trees.md#close-trees)', () => {
  const random = seeded(3);
  const forest = Array.from({ length: 20_000 }, () => ({ x: (random() - 0.5) * 2000, z: (random() - 0.5) * 2000 }));
  const within = (minX: number, minZ: number, maxX: number, maxZ: number) => forest.filter((t) => t.x >= minX && t.x <= maxX && t.z >= minZ && t.z <= maxZ);

  it('gathers again only once the camera is 20 m from where it gathered, or a tree changed', () => {
    const set = new CloseTreeSet();
    expect(set.due(0, 0, 150)).toBe(true);
    set.gather(within, 0, 0, 150);
    expect(set.due(19, 0, 150)).toBe(false);
    expect(set.due(13, 13, 150)).toBe(false);
    expect(set.due(21, 0, 150)).toBe(true);
    expect(set.due(0, 0, 150, true)).toBe(true);
    // Switching the radius (graphics level) gathers again too.
    expect(set.due(0, 0, 0)).toBe(true);
    set.reset();
    expect(set.due(0, 0, 150)).toBe(true);
  });

  it('always holds every tree within 150 m of the camera, and none past the gathering radius', () => {
    const set = new CloseTreeSet();
    let held: { x: number; z: number }[] = [];
    let x = 0,
      z = 0,
      gathers = 0;
    for (let step = 0; step < 400; step++) {
      // Mostly driving; now and then a jump across the map.
      if (step % 97 === 0) {
        x = (random() - 0.5) * 1400;
        z = (random() - 0.5) * 1400;
      } else {
        x += (random() - 0.5) * 24;
        z += (random() - 0.5) * 24;
      }
      if (set.due(x, z, 150)) {
        held = set.gather(within, x, z, 150);
        gathers++;
      }
      const have = new Set(held);
      for (const t of forest) if (Math.hypot(t.x - x, t.z - z) < closeTreeRules.radius(150)) expect(have.has(t)).toBe(true);
      for (const t of held) expect(Math.hypot(t.x - set.at!.x, t.z - set.at!.z)).toBeLessThanOrEqual(closeTreeRules.gather(150));
    }
    expect(gathers).toBeLessThan(300);
  });

  it('gathers nothing with no radius (Low and Medium)', () => {
    const set = new CloseTreeSet();
    expect(set.gather(within, 0, 0, 0)).toEqual([]);
  });
});
