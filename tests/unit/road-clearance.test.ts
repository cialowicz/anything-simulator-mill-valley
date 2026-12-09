// Buildings give way to the island's roads (specs/45-mesozoic-mountain.md#the-island): one that
// juts onto a road moves back clear of it; one a road runs through splits either side of it.
import { describe, expect, it } from 'vitest';
import { clearOfRoads, roadClearance } from '../../src/world/road-clearance';
import { closestOnSegment, pointInRing, type Point } from '../../src/world/map';

const square = (x: number, z: number, w: number, d: number): Point[] => [
  { x, z },
  { x: x + w, z },
  { x: x + w, z: z + d },
  { x, z: z + d },
];
const area = (ring: Point[]) => Math.abs(ring.reduce((t, p, i) => t + p.x * ring[(i + 1) % ring.length].z - ring[(i + 1) % ring.length].x * p.z, 0)) / 2;
/** A 6 m road along z = 0, from x = −100 to 100. */
const road = { a: { x: -100, z: 0 }, b: { x: 100, z: 0 }, half: 3 };
/** How far the ring keeps from the road's edge: negative inside it. */
const clearance = (ring: Point[]) => {
  let least = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length];
    for (let t = 0; t <= 1; t += 0.05) {
      const x = p.x + (q.x - p.x) * t,
        z = p.z + (q.z - p.z) * t;
      least = Math.min(least, closestOnSegment(x, z, road.a, road.b).distance - road.half);
    }
  }
  for (let x = road.a.x; x <= road.b.x; x += 0.5) if (pointInRing(ring, x, 0)) return -Infinity;
  return least;
};

describe('buildings clear of the roads', () => {
  it('leave a building clear of the road just as it is', () => {
    const ring = square(-5, 6, 10, 10);
    expect(clearOfRoads(ring, [road])).toEqual([ring]);
  });

  it('move one that juts onto the road back just clear of it, the same shape', () => {
    const ring = square(-5, 1.5, 10, 10);
    const out = clearOfRoads(ring, [road]);
    expect(out).toHaveLength(1);
    expect(clearance(out[0])).toBeGreaterThanOrEqual(roadClearance.margin - 0.01);
    expect(clearance(out[0])).toBeLessThan(roadClearance.margin + 0.2);
    expect(area(out[0])).toBeCloseTo(100, 3);
    // Moved straight back, not along the road.
    expect(out[0][0].x).toBeCloseTo(-5, 3);
  });

  it('split one the road runs through in two, either side of it', () => {
    const ring = square(-20, -15, 40, 30);
    const out = clearOfRoads(ring, [road]);
    expect(out).toHaveLength(2);
    for (const piece of out) expect(clearance(piece)).toBeGreaterThanOrEqual(roadClearance.margin - 0.01);
    expect(out.map((p) => Math.sign(p[0].z)).sort()).toEqual([-1, 1]);
    const cut = 40 * 2 * (road.half + roadClearance.margin);
    expect(out.reduce((t, p) => t + area(p), 0)).toBeCloseTo(40 * 30 - cut, 1);
  });

  it('drop a scrap too small to stand', () => {
    // Only a sliver past the road's far side.
    const ring = square(-20, -3.8, 40, 9.3);
    const out = clearOfRoads(ring, [road]);
    for (const piece of out) expect(area(piece)).toBeGreaterThan(roadClearance.least);
    expect(out).toHaveLength(1);
  });

  it('split one a road runs through on the slant too', () => {
    const slant = { a: { x: -50, z: -50 }, b: { x: 50, z: 50 }, half: 2 };
    const out = clearOfRoads(square(-15, -15, 30, 30), [slant]);
    expect(out).toHaveLength(2);
    for (const piece of out)
      for (const p of piece) expect(closestOnSegment(p.x, p.z, slant.a, slant.b).distance).toBeGreaterThanOrEqual(slant.half + roadClearance.margin - 0.01);
  });
});
