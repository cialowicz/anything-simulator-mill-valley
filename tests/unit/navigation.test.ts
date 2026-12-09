import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';
import { Navigator, arrowsAhead, findRoute, nextManeuver, routeArrowRules, routeArrows } from '../../src/gameplay/navigation';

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

  // A T. rex standing in the road at the fork (specs/45-mesozoic-mountain.md#the-fork).
  it('keeps off roads it is told to avoid, taking another way, or none if there is no other', () => {
    const n = grid();
    const straight = findRoute(n, { x: 0, z: 0 }, { x: 200, z: 50 }, 'drive')!;
    expect(straight.length).toBeCloseTo(250, 0);
    const blocked = n.edges[1];
    const round = findRoute(n, { x: 0, z: 0 }, { x: 200, z: 50 }, 'drive', new Set([blocked]))!;
    expect(round.length).toBeCloseTo(350, 0);
    expect(round.points.some((p) => p.x > 150 && p.z < 10)).toBe(false);
    // Cut off every way in: no route.
    const cut = new Set([n.edges[1], n.edges[3], n.edges[11]]);
    expect(findRoute(n, { x: 0, z: 0 }, { x: 200, z: 50 }, 'drive', cut)).toBeNull();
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

  it('finds the way again at once when told to keep off a road, and keeps off it', () => {
    const n = grid();
    const nav = new Navigator(n);
    nav.setDestination({ x: 200, z: 50 }, 'the side');
    nav.update({ x: 0, z: 0 }, 'drive', 0);
    expect(nav.route!.length).toBeCloseTo(250, 0);
    nav.setAvoid(new Set([n.edges[1]]));
    nav.update({ x: 0, z: 0 }, 'drive', 0.1);
    expect(nav.route!.length).toBeCloseTo(350, 0);
    nav.setAvoid(null);
    nav.update({ x: 0, z: 0 }, 'drive', 0.2);
    expect(nav.route!.length).toBeCloseTo(250, 0);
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

describe('arrows on the road (specs/45-mesozoic-mountain.md#directions)', () => {
  it('lie along a route every 15 m from 7.5 m in, each pointing along its stretch', () => {
    // East 200 m along the top row, then south 200 m down the east side.
    const route = findRoute(grid(), { x: 0, z: 0 }, { x: 200, z: 200 }, 'drive')!;
    const arrows = routeArrows(route);
    expect(routeArrowRules.every).toBe(15);
    expect(arrows[0].along).toBeCloseTo(7.5, 6);
    for (let i = 1; i < arrows.length; i++) expect(arrows[i].along - arrows[i - 1].along).toBeCloseTo(15, 6);
    expect(arrows.at(-1)!.along).toBeLessThan(route.length);
    for (const a of arrows) {
      // On the route where it says, and pointing the way the route goes there.
      const i = route.lengths.findIndex((l) => l > a.along);
      const p = route.points[i - 1],
        q = route.points[i];
      const l = route.lengths[i] - route.lengths[i - 1];
      expect(a.dx).toBeCloseTo((q.x - p.x) / l, 6);
      expect(a.dz).toBeCloseTo((q.z - p.z) / l, 6);
      expect(a.x).toBeCloseTo(p.x + a.dx * (a.along - route.lengths[i - 1]), 6);
      expect(a.z).toBeCloseTo(p.z + a.dz * (a.along - route.lengths[i - 1]), 6);
    }
  });

  it('shows those from just behind you to 160 m ahead', () => {
    const route = findRoute(grid(), { x: 0, z: 0 }, { x: 200, z: 200 }, 'drive')!;
    const shown = arrowsAhead(routeArrows(route), 100);
    expect(shown[0].along).toBeGreaterThanOrEqual(100 - 7.5);
    expect(shown.at(-1)!.along).toBeLessThanOrEqual(260);
    expect(shown.length).toBe(11);
  });
});
