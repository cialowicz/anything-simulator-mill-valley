// Named roads as one path (src/gameplay/road-path.ts), for laying rescues out along real roads.
import { describe, expect, it } from 'vitest';
import { along, nearestAlong, roadPath } from '../../src/gameplay/road-path';
import type { Edge } from '../../src/world/map';

/** An edge from node a to b through `pts`. */
function edge(index: number, a: number, b: number, pts: [number, number][], name = 'Elm Street'): Edge {
  const points = pts.map(([x, z]) => ({ x, z }));
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return { index, a, b, kind: 4 as Edge['kind'], width: 6, points, lengths, length: lengths[lengths.length - 1], oneway: false, lanes: [1, 1, 2], name, unpaved: false };
}

describe('a named road as one path', () => {
  // A road of three edges, one laid backward, with a short spur off its middle, and another road.
  const edges = [
    edge(0, 1, 2, [[0, 0], [100, 0]]),
    edge(1, 3, 2, [[100, 100], [100, 50], [100, 0]]),
    edge(2, 3, 4, [[100, 100], [200, 100]]),
    edge(3, 2, 5, [[100, 0], [110, -20]]),
    edge(4, 4, 6, [[200, 100], [900, 100]], 'Oak Avenue'),
  ];

  it('chains the edges end to end along the longest run, skipping the spur and other roads', () => {
    const p = roadPath(edges, 'Elm Street', { x: 0, z: 0 })!;
    expect(p.points[0]).toEqual({ x: 0, z: 0 });
    expect(p.points[p.points.length - 1]).toEqual({ x: 200, z: 100 });
    expect(p.length).toBeCloseTo(300, 6);
    expect(p.points).toHaveLength(5);
  });

  it('starts from the end nearest the point given', () => {
    const p = roadPath(edges, 'Elm Street', { x: 210, z: 90 })!;
    expect(p.points[0]).toEqual({ x: 200, z: 100 });
  });

  it('finds the point and heading along it, and how far along a point is', () => {
    const p = roadPath(edges, 'Elm Street', { x: 0, z: 0 })!;
    expect(along(p, 50)).toMatchObject({ x: 50, z: 0, dx: 1, dz: 0 });
    expect(along(p, 150)).toMatchObject({ x: 100, z: 50, dx: 0, dz: 1 });
    expect(along(p, 1000)).toMatchObject({ x: 200, z: 100 });
    expect(nearestAlong(p, { x: 105, z: 60 })).toBeCloseTo(160, 6);
  });

  it('is null for a road the map doesn’t have', () => {
    expect(roadPath(edges, 'Maple Lane')).toBeNull();
  });
});
