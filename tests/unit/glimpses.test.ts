// The T. rex glimpsed in the storm's lightning (specs/45-mesozoic-mountain.md#glimpses): rare,
// far off to one side, there for one flash.
import { describe, expect, it } from 'vitest';
import { Glimpses, amongTrees, clearView, glimpseRules } from '../../src/gameplay/glimpses';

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

  it('stand out in the mist a little to one side of ahead, never dead ahead and never close', () => {
    expect(r.near).toBeGreaterThanOrEqual(38);
    expect(r.far).toBeLessThanOrEqual(50);
    expect(r.side[0]).toBeGreaterThan(0.1);
    expect(r.side[1]).toBeLessThanOrEqual(0.4);
    expect(r.hide).toBeGreaterThanOrEqual(35);
  });

  // Never out in the open (specs/45-mesozoic-mountain.md#glimpses).
  it('stand among trees: at least two within 12 m', () => {
    const trees = [
      { x: 0, z: 0 },
      { x: 8, z: 0 },
      { x: 30, z: 0 },
    ];
    const near = (x: number, z: number, radius: number) => trees.filter((t) => Math.hypot(t.x - x, t.z - z) < radius).length;
    expect(amongTrees(4, 0, near)).toBe(true);
    expect(amongTrees(-5, 0, near)).toBe(false);
    expect(amongTrees(30, 2, near)).toBe(false);
    expect(amongTrees(100, 100, near)).toBe(false);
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

  it('look about a flash for somewhere they may stand, up to two dozen spots, then give up', () => {
    expect(r.tries).toBe(24);
    // Room only to the east: a glimpse there in every flash it's due.
    const east = (x: number) => x > eye.x;
    const seen = storm(new Glimpses(), 1200, 5, east);
    expect(seen).toHaveLength(r.most);
    for (const s of seen) expect(s.x).toBeGreaterThan(eye.x);
    // It asks about no more than two dozen.
    let asked = 0;
    new Glimpses().strike(0, eye, facing, random, () => (asked++, false));
    expect(asked).toBe(r.tries);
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

  it('stand nearer for the story’s sightings, always, and in view (specs/45-mesozoic-mountain.md#sightings)', () => {
    const g = new Glimpses();
    // However many glimpses have been, however recently.
    storm(g, 1200);
    for (let k = 0; k < 40; k++) {
      const spot = g.sight(1300 + k, eye, facing, random, anywhere)!;
      const dx = spot.x - eye.x,
        dz = spot.z - eye.z;
      const d = Math.hypot(dx, dz);
      expect(d).toBeGreaterThanOrEqual(r.sight.near);
      expect(d).toBeLessThanOrEqual(r.sight.far);
      const off = Math.abs(Math.atan2(dx, -dz));
      expect(off).toBeGreaterThanOrEqual(r.sight.side[0] - 1e-9);
      expect(off).toBeLessThanOrEqual(r.sight.side[1] + 1e-9);
      expect(g.visible(eye, 1)).toBe(true);
      g.visible(eye, 0);
    }
    // Where there's room on only one side, it stands there.
    const east = (x: number) => x > eye.x;
    for (let k = 0; k < 10; k++) expect(g.sight(2000, eye, facing, random, east)!.x).toBeGreaterThan(eye.x);
    expect(g.sight(2000, eye, facing, random, () => false)).toBeNull();
    // A chance glimpse doesn't follow straight after.
    const after = new Glimpses();
    after.sight(0, eye, facing, random, anywhere);
    after.visible(eye, 0);
    expect(after.strike(r.gap - 1, eye, facing, random, anywhere)).toBeNull();
  });
  it('stand only where you can see them: no hill, building or trunk between (specs/45-mesozoic-mountain.md#sightings)', () => {
    const from = { x: 0, z: 0 },
      to = { x: 0, z: -60 };
    const flat = () => 10;
    const nothing = () => false;
    expect(clearView(from, to, flat, nothing)).toBe(true);
    // A rise halfway along, higher than the line from your eyes to its head.
    const hill = (_x: number, z: number) => (Math.abs(z + 30) < 4 ? 10 + r.view.eye + 2 : 10);
    expect(clearView(from, to, hill, nothing)).toBe(false);
    // A low bank doesn't hide it.
    const bank = (_x: number, z: number) => (Math.abs(z + 30) < 4 ? 10 + 1 : 10);
    expect(clearView(from, to, bank, nothing)).toBe(true);
    // A hut in the way does; one off to the side doesn't.
    const hut = (cx: number) => (x: number, z: number, y0: number) => Math.abs(x - cx) < 3 && Math.abs(z + 20) < 3 && y0 < 14;
    expect(clearView(from, to, flat, hut(0))).toBe(false);
    expect(clearView(from, to, flat, hut(10))).toBe(true);
    // Something right at its feet, or at yours, doesn't count.
    const atFeet = (_x: number, z: number) => Math.abs(z + 59) < 1;
    expect(clearView(from, to, flat, atFeet)).toBe(true);
  });
  it('wait for somewhere in sight, a while, before roaring unseen (specs/45-mesozoic-mountain.md#sightings)', () => {
    const v = r.sight;
    const g = new Glimpses();
    expect(g.seek(0, eye, facing, anywhere, anywhere)).toBeNull();
    // Nowhere in sight yet: it keeps looking, a few times a second.
    g.want(2, 100);
    let looked = 0;
    const nowhere = () => (looked++, false);
    expect(g.seek(100, eye, facing, nowhere, anywhere)).toBeNull();
    const once = looked;
    expect(once).toBeGreaterThan(0);
    expect(g.seek(100 + v.every / 2, eye, facing, nowhere, anywhere)).toBeNull();
    expect(looked).toBe(once);
    // Somewhere comes into sight as you move on: it's there.
    const found = g.seek(100 + v.every, eye, facing, anywhere, anywhere)!;
    expect(found.n).toBe(2);
    expect(found.seen).toBe(true);
    expect(found.spot).not.toBeNull();
    expect(g.visible(eye, 1)).toBe(true);
    expect(g.seek(101, eye, facing, anywhere, anywhere)).toBeNull();
    // Never anywhere in sight: once the wait is over it roars from somewhere unseen, and isn't drawn.
    g.visible(eye, 0);
    g.want(1, 200);
    for (let t = 200; t < 200 + v.wait - 0.01; t += v.every) expect(g.seek(t, eye, facing, () => false, anywhere)).toBeNull();
    const unseen = g.seek(200 + v.wait, eye, facing, () => false, anywhere)!;
    expect(unseen.seen).toBe(false);
    expect(unseen.spot).not.toBeNull();
    expect(g.visible(eye, 1)).toBe(false);
    // A newer sighting takes over a wanted one.
    g.want(1, 300);
    g.want(3, 301);
    expect(g.seek(301, eye, facing, anywhere, anywhere)!.n).toBe(3);
    // Or one that's shown its own way drops it.
    g.want(1, 400);
    g.forget();
    expect(g.seek(400, eye, facing, anywhere, anywhere)).toBeNull();
  });
});
