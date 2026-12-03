import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';
import { Navigator, findRoute, nextManeuver } from '../../src/gameplay/navigation';

/** Builds a network from node coordinates and [a, b, kind?, options?] links. */
function net(points: [number, number][], links: [number, number, Kind?, { oneway?: boolean; name?: string }?][]) {
  const nodes: Point[] = points.map(([x, z]) => ({ x, z }));
  const edges: Edge[] = links.map(([a, b, kind = Kind.Residential, options = {}], i) =>
    buildEdge(i, a, b, [nodes[a], nodes[b]], kind, 7, options),
  );
  return { nodes, edges };
}

// A 3 × 3 grid, 100 m apart: nodes 0–8, row by row from the north-west.
const grid = () =>
  net(
    [
      [0, 0],
      [100, 0],
      [200, 0],
      [0, 100],
      [100, 100],
      [200, 100],
      [0, 200],
      [100, 200],
      [200, 200],
    ],
    [
      [0, 1],
      [1, 2],
      [3, 4],
      [4, 5],
      [6, 7],
      [7, 8],
      [0, 3],
      [3, 6],
      [1, 4],
      [4, 7],
      [2, 5],
      [5, 8],
    ],
  );

describe('routing', () => {
  it('finds the shortest route along the streets', () => {
    const route = findRoute(grid(), { x: 0, z: 0 }, { x: 200, z: 200 }, 'drive')!;
    expect(route.length).toBeCloseTo(400, 0);
    const detour = findRoute(grid(), { x: 0, z: 2 }, { x: 100, z: 0 }, 'drive')!;
    expect(detour.length).toBeCloseTo(102, 0);
  });

  it('never drives the wrong way down a one-way street, but walks it', () => {
    // Only street from 0 to 1 is one-way 1 → 0; the way round is 300 m.
    const n = net(
      [
        [0, 0],
        [100, 0],
        [0, 100],
        [100, 100],
      ],
      [
        [1, 0, Kind.Residential, { oneway: true }],
        [0, 2],
        [2, 3],
        [3, 1],
      ],
    );
    expect(findRoute(n, { x: 0, z: 0 }, { x: 100, z: 0 }, 'drive')!.length).toBeCloseTo(300, 0);
    expect(findRoute(n, { x: 0, z: 0 }, { x: 100, z: 0 }, 'walk')!.length).toBeCloseTo(100, 0);
  });

  it('walks a footpath that cars cannot use', () => {
    const n = net(
      [
        [0, 0],
        [100, 0],
        [0, 300],
        [100, 300],
      ],
      [
        [0, 1, Kind.Footway],
        [0, 2],
        [2, 3],
        [3, 1],
      ],
    );
    expect(findRoute(n, { x: 0, z: 0 }, { x: 100, z: 0 }, 'walk')!.length).toBeCloseTo(100, 0);
    expect(findRoute(n, { x: 0, z: 0 }, { x: 100, z: 0 }, 'drive')!.length).toBeCloseTo(700, 0);
  });
});

describe('turn calls', () => {
  const corner = (endX: number, endZ: number) =>
    net(
      [
        [0, 200],
        [0, 0],
        [endX, endZ],
      ],
      [
        [0, 1, Kind.Residential, { name: 'Miller Avenue' }],
        [1, 2, Kind.Residential, { name: 'Throckmorton Avenue' }],
      ],
    );

  it('calls left and right turns onto the next street by name', () => {
    // Heading north (-z), then west (-x) is a left turn.
    let n = corner(-150, 0);
    let route = findRoute(n, { x: 0, z: 200 }, { x: -150, z: 0 }, 'drive')!;
    let m = nextManeuver(route, { x: 0, z: 150 }, 'the corner');
    expect(m.text).toBe('Turn left onto Throckmorton Avenue');
    expect(m.arrow).toBe('↰');
    expect(m.distance).toBeCloseTo(150, 0);
    n = corner(150, 0);
    route = findRoute(n, { x: 0, z: 200 }, { x: 150, z: 0 }, 'drive')!;
    m = nextManeuver(route, { x: 0, z: 150 }, 'the corner');
    expect(m.text).toBe('Turn right onto Throckmorton Avenue');
  });

  it('treats a gentle bend as continuing, and calls the last leg an arrival', () => {
    const n = corner(Math.sin(0.17) * 150, -Math.cos(0.17) * 150);
    const route = findRoute(n, { x: 0, z: 200 }, { x: Math.sin(0.17) * 150, z: -Math.cos(0.17) * 150 }, 'drive')!;
    expect(nextManeuver(route, { x: 0, z: 150 }, 'the trailhead').text).toBe('Arrive at the trailhead');
  });
});

describe('the navigator', () => {
  it('reroutes after straying more than 30 m, at most once a second', () => {
    const nav = new Navigator(grid());
    nav.setDestination({ x: 200, z: 200 }, 'the corner');
    nav.update({ x: 0, z: 0 }, 'drive', 0);
    const first = nav.route;
    expect(first).toBeTruthy();
    nav.update({ x: 25, z: 25 }, 'drive', 2);
    expect(nav.route).toBe(first);
    nav.update({ x: 50, z: 50 }, 'drive', 2.5);
    expect(nav.route).not.toBe(first);
    const second = nav.route;
    nav.update({ x: 150, z: 50 }, 'drive', 3);
    expect(nav.route).toBe(second);
    nav.update({ x: 150, z: 50 }, 'drive', 3.6);
    expect(nav.route).not.toBe(second);
  });

  it("says you've arrived within 20 m", () => {
    const nav = new Navigator(grid());
    nav.setDestination({ x: 200, z: 200 }, 'the corner');
    nav.update({ x: 200, z: 185 }, 'walk', 0);
    expect(nav.instruction?.text).toBe("You've arrived");
    expect(nav.arrived).toBe(true);
  });

  // Hal's plow route gives its own drive to follow (specs/48-seasons.md#the-snowplow).
  it('follows a route it is given without rerouting, calling its turns, until given a destination', () => {
    const n = grid();
    const nav = new Navigator(n);
    const given = findRoute(n, { x: 0, z: 0 }, { x: 200, z: 200 }, 'drive')!;
    nav.follow(given, 'the end');
    expect(nav.followed).toBe(true);
    // Far off it, it doesn't find another.
    nav.update({ x: 0, z: 200 }, 'drive', 5);
    expect(nav.route).toBe(given);
    nav.update({ x: 0, z: 0 }, 'drive', 7);
    expect(nav.instruction).toEqual(nextManeuver(given, { x: 0, z: 0 }, 'the end'));
    nav.setDestination({ x: 100, z: 100 }, 'the middle');
    expect(nav.followed).toBe(false);
    nav.update({ x: 0, z: 0 }, 'drive', 8);
    expect(nav.route).not.toBe(given);
  });
});
