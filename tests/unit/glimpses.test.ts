// The T. rex glimpsed in the storm's lightning (specs/45-mesozoic-mountain.md#glimpses): rare,
// far off to one side, there for one flash.
import { describe, expect, it } from 'vitest';
import { Glimpses, glimpseRules } from '../../src/gameplay/glimpses';

const r = glimpseRules;
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const eye = { x: 1000, z: 2000 };
/** Looking north (−z). */
const facing = { x: 0, z: -1 };
const anywhere = () => true;

/** Every strike `every` seconds for `seconds`: the glimpses given, with their time. */
function storm(g: Glimpses, seconds: number, every = 5, clear: (x: number, z: number) => boolean = anywhere) {
  const out: { at: number; x: number; z: number }[] = [];
  for (let t = 0; t < seconds; t += every) {
    const spot = g.strike(t, eye, facing, random, clear);
    if (spot) out.push({ at: t, ...spot });
    g.visible(eye, 0);
  }
  return out;
}

describe('glimpses', () => {
  it('come no more than three a storm, well apart', () => {
    const g = new Glimpses();
    const seen = storm(g, 1200);
    expect(seen).toHaveLength(r.most);
    for (let i = 1; i < seen.length; i++) expect(seen[i].at - seen[i - 1].at).toBeGreaterThanOrEqual(r.gap);
    // A new storm starts over.
    g.reset();
    expect(storm(g, 1200)).toHaveLength(r.most);
  });

  it('stand far off and to one side, never dead ahead', () => {
    for (let k = 0; k < 40; k++) {
      const spot = new Glimpses().strike(0, eye, facing, random, anywhere)!;
      const dx = spot.x - eye.x,
        dz = spot.z - eye.z;
      const d = Math.hypot(dx, dz);
      expect(d).toBeGreaterThanOrEqual(r.near);
      expect(d).toBeLessThanOrEqual(r.far);
      const off = Math.abs(Math.atan2(dx, -dz));
      expect(off).toBeGreaterThanOrEqual(r.side[0] - 1e-9);
      expect(off).toBeLessThanOrEqual(r.side[1] + 1e-9);
    }
  });

  it('only stand where they’re let', () => {
    const g = new Glimpses();
    expect(storm(g, 600, 5, () => false)).toEqual([]);
  });

  it('last one flash, and are never drawn close', () => {
    const g = new Glimpses();
    const spot = g.strike(0, eye, facing, random, anywhere)!;
    expect(g.visible(eye, 1)).toBe(true);
    // The flicker within the flash.
    expect(g.visible(eye, 0.15)).toBe(false);
    expect(g.visible(eye, 0.8)).toBe(true);
    // Driven up to: not drawn.
    expect(g.visible({ x: spot.x, z: spot.z + r.hide - 5 }, 1)).toBe(false);
    // The flash over, it's gone for good, the next flash too.
    expect(g.visible(eye, 0)).toBe(false);
    expect(g.visible(eye, 1)).toBe(false);
  });
});
