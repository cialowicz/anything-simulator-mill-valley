import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { bridgeRuns, hugShore, profileRoad, routeRoad, untangle } from '../../scripts/made-roads.mjs';

type Point = { x: number; z: number };
type Ground = (x: number, z: number) => number;

/** A 5 m grid 3 km by 2 km, from (0, 0). */
function gridOf(g: Ground) {
  const cell = 5,
    cols = 3000 / cell + 1,
    rows = 2000 / cell + 1;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) heights[r * cols + c] = g(c * cell, r * cell);
  return { heights, cols, rows, minX: 0, minZ: 0, cell };
}
const length = (pts: Point[]) => pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
const from = { x: 200, z: 1000 },
  to = { x: 2800, z: 1000 };

describe('routing a made-up road', () => {
  it('runs nearly straight over flat ground, from one end to the other', () => {
    const route = routeRoad(gridOf(() => 20), from, to) as Point[];
    expect(route[0]).toEqual(from);
    expect(route[route.length - 1]).toEqual(to);
    expect(length(route)).toBeLessThan(2600 * 1.03);
  });

  it('goes round a steep hill rather than over it', () => {
    // A cone 250 m high, 400 m across its foot, square in the way.
    const hill: Ground = (x, z) => 20 + Math.max(0, 250 - Math.hypot(x - 1500, z - 1000) * 1.25);
    const route = routeRoad(gridOf(hill), from, to) as Point[];
    for (const p of route) expect(hill(p.x, p.z), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeLessThan(60);
    expect(length(route)).toBeLessThan(2600 * 1.4);
  });

  it('crosses a channel at its narrows, on a short bridge, rather than anywhere', () => {
    // Water 300 m wide across the whole grid from x = 1300 to 1600, but only 60 m (1420–1480)
    // at z = 1500, 500 m off the straight line.
    const wet = (x: number, z: number) => x > 1300 && x < 1600 && !(Math.abs(z - 1500) < 60 && (x < 1420 || x > 1480));
    const route = routeRoad(
      gridOf((x, z) => (wet(x, z) ? -10 : 20)),
      from,
      to,
    ) as Point[];
    let over = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (wet(mid.x, mid.z)) over += Math.hypot(b.x - a.x, b.z - a.z);
    }
    expect(over).toBeGreaterThan(40);
    expect(over).toBeLessThan(100);
  });

  it('keeps to the line it was sketched along: through each point it is given', () => {
    const via = [{ x: 1500, z: 400 }];
    const route = routeRoad(gridOf(() => 20), from, to, { via }) as Point[];
    expect(Math.min(...route.map((p) => Math.hypot(p.x - 1500, p.z - 400)))).toBeLessThan(15);
  });

  it('follows a line of its own where told to, even round a hairpin on ground too steep for the lattice', () => {
    // A bank rising 60% northward, everywhere: the lattice would never wind down it.
    const bank: Ground = (_x, z) => 400 - z * 0.6;
    // East 200 m, a half circle 40 m round, back west 150 m, 20 m apart.
    const line: Point[] = [];
    for (let x = 220; x <= 400; x += 20) line.push({ x, z: 1000 });
    for (let a = 1; a < 6; a++) line.push({ x: 400 + Math.sin((a / 6) * Math.PI) * 40, z: 1040 - Math.cos((a / 6) * Math.PI) * 40 });
    for (let x = 400; x >= 270; x -= 20) line.push({ x, z: 1080 });
    const end = { x: 250, z: 1080 };
    const route = routeRoad(gridOf(bank), from, end, { line }) as Point[];
    expect(route[0]).toEqual(from);
    expect(route[route.length - 1]).toEqual(end);
    // Within 15 m of the line all the way, and reaching round the hairpin's far side.
    const all = [from, ...line, end];
    const toLine = (p: Point) =>
      Math.min(
        ...all.slice(1).map((b, i) => {
          const a = all[i],
            dx = b.x - a.x,
            dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
        }),
      );
    for (const p of route) expect(toLine(p), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeLessThan(15);
    expect(Math.max(...route.map((p) => p.x))).toBeGreaterThan(425);
    // No tighter than 20 m round: under 0.5 rad of turn per 10 m.
    for (let i = 2; i < route.length; i++) {
      const a = Math.atan2(route[i - 1].z - route[i - 2].z, route[i - 1].x - route[i - 2].x),
        b = Math.atan2(route[i].z - route[i - 1].z, route[i].x - route[i - 1].x);
      const turn = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const run = Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
      expect(turn / run, `${i}`).toBeLessThan(0.05);
    }
  });

  it('leaves its street along a start of its own, then finds its way', () => {
    // Flat ground: left alone, the road would set off straight for its end, due east.
    const flatGround: Ground = () => 50;
    const end = { x: from.x + 1200, z: from.z };
    // Told to set off north first, curving round to the east over 200 m.
    const start: Point[] = [
      { x: from.x, z: from.z - 60 },
      { x: from.x + 40, z: from.z - 140 },
      { x: from.x + 120, z: from.z - 200 },
    ];
    const route = routeRoad(gridOf(flatGround), from, end, { start }) as Point[];
    expect(route[0]).toEqual(from);
    expect(route[route.length - 1]).toEqual(end);
    // It leaves heading north, within 20°, and passes within 15 m of the start's last point.
    const heading = Math.atan2(route[2].x - route[0].x, -(route[2].z - route[0].z));
    expect(Math.abs(heading)).toBeLessThan((20 * Math.PI) / 180);
    expect(Math.min(...route.map((p) => Math.hypot(p.x - start[2].x, p.z - start[2].z)))).toBeLessThan(15);
  });

  it('never doubles back on itself: a switchback is cut short before it can knot', () => {
    // 10 m steps east, a hairpin back west 20 m north, then east again 20 m further north.
    const path: Point[] = [];
    for (let x = 0; x <= 100; x += 10) path.push({ x, z: 0 });
    for (let x = 100; x >= 40; x -= 10) path.push({ x, z: -20 });
    for (let x = 40; x <= 300; x += 10) path.push({ x, z: -40 });
    const out = untangle(path, { gap: 40, ratio: 0.5 }) as Point[];
    expect(out[0]).toEqual(path[0]);
    expect(out[out.length - 1]).toEqual(path[path.length - 1]);
    const along = [0];
    for (let i = 1; i < out.length; i++) along.push(along[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const gap = Math.hypot(out[j].x - out[i].x, out[j].z - out[i].z);
        if (gap < 40) expect(gap, `${i}–${j}`).toBeGreaterThanOrEqual((along[j] - along[i]) * 0.5);
      }
    // A gentle bend stays as it was.
    const bend = Array.from({ length: 30 }, (_, i) => ({ x: Math.sin(i / 10) * 100, z: Math.cos(i / 10) * 100 }));
    expect(untangle(bend, { gap: 40, ratio: 0.5 })).toEqual(bend);
  });

  it('turns no corner sharper than a street does: points close together, gently bending', () => {
    const hill: Ground = (x, z) => 20 + Math.max(0, 250 - Math.hypot(x - 1500, z - 1000) * 1.25);
    const route = routeRoad(gridOf(hill), from, to) as Point[];
    for (let i = 1; i < route.length; i++) expect(Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z)).toBeLessThanOrEqual(12);
    for (let i = 2; i < route.length; i++) {
      const a = Math.atan2(route[i - 1].z - route[i - 2].z, route[i - 1].x - route[i - 2].x),
        b = Math.atan2(route[i].z - route[i - 1].z, route[i].x - route[i - 1].x);
      const turn = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      expect(turn, `${i}`).toBeLessThan(0.35);
    }
  });
});

describe('a made-up road climbing a hillside of ravines', () => {
  // Rising 20% to the south, cut by ravines running down it every 300 m, 40 m deep at the bottom
  // of the grid and fading out at its top, with ridges between them.
  const ravines: Ground = (x, z) => 50 + 0.2 * z - 40 * Math.max(0, 1 - z / 2000) * Math.exp(-(((x % 300) - 150) ** 2) / (2 * 35 ** 2));
  const grid = gridOf(ravines);
  const high = { x: 300, z: 1500 },
    low = { x: 1500, z: 900 };
  const climb = { grade: 0.08, margin: 150 };
  /** Its heights at a 10% grade between the ground at its ends, and its bridges. */
  const laidOut = (route: Point[]) => {
    const g = (x: number, z: number) => ravines(x, z);
    const y = profileRoad(route, g, { grade: 0.1, start: g(high.x, high.z), end: g(low.x, low.z) }) as number[];
    const ground = route.map((p) => g(p.x, p.z));
    const runs = bridgeRuns(route, y, ground, route.map(() => false), { over: 9 }) as { from: number; to: number; bridge: boolean }[];
    const bridged = runs.filter((r) => r.bridge).reduce((sum, r) => sum + length(route.slice(r.from, r.to + 1)), 0);
    return { y, ground, bridged };
  };

  it('winds down on the ground when found over its height too: no bridge, little cut or fill', () => {
    const route = routeRoad(grid, high, low, { climb }) as Point[];
    expect(route[0]).toEqual(high);
    expect(route[route.length - 1]).toEqual(low);
    const { y, ground, bridged } = laidOut(route);
    expect(bridged).toBe(0);
    for (let i = 0; i < route.length; i++) expect(Math.abs(y[i] - ground[i]), `${Math.round(route[i].x)}, ${Math.round(route[i].z)}`).toBeLessThan(9);
    // As gently bending as any made road: points close together, no turn over 150° within 80 m.
    for (let i = 1; i < route.length; i++) expect(Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z)).toBeLessThanOrEqual(12);
    for (let i = 0; i < route.length; i++)
      for (let j = i + 2, run = 0, turn = 0; j < route.length && run < 80; j++) {
        run += Math.hypot(route[j].x - route[j - 1].x, route[j].z - route[j - 1].z);
        const a = Math.atan2(route[j - 1].z - route[j - 2].z, route[j - 1].x - route[j - 2].x),
          b = Math.atan2(route[j].z - route[j - 1].z, route[j].x - route[j - 1].x);
        turn += ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        expect(Math.abs(turn), `${i}`).toBeLessThan((150 * Math.PI) / 180);
      }
  });

  it('climbs only its last leg so: through its sketched points first, by the lattice', () => {
    const via = [{ x: 700, z: 1600 }];
    const route = routeRoad(grid, high, low, { via, climb }) as Point[];
    expect(Math.min(...route.map((p) => Math.hypot(p.x - 700, p.z - 1600)))).toBeLessThan(15);
    expect(laidOut(route).bridged).toBe(0);
  });

  it("says so if there's no way down on the ground at its grade", () => {
    // A cliff across the whole grid: 100 m straight down at z = 1200, too deep to cut through.
    const cliff = gridOf((_x, z) => (z > 1200 ? 300 : 200));
    expect(() => routeRoad(cliff, { x: 1000, z: 1300 }, { x: 1000, z: 1100 }, { climb: { grade: 0.08, margin: 60 } })).toThrow(/No way/);
  });
});

describe("a made-up road's heights", () => {
  const pts = Array.from({ length: 101 }, (_, i) => ({ x: i * 10, z: 0 }));

  it('follows the ground where it can, never steeper than its grade, from its ends', () => {
    // Along x, from 0 to 1000 m: flat at 20 m, a 30% ramp from 300 to 400 m, then flat at 50.
    const ground = (x: number) => (x < 300 ? 20 : x < 400 ? 20 + (x - 300) * 0.3 : 50);
    const y = profileRoad(pts, (x: number) => ground(x), { grade: 0.15, start: 20, end: 50 }) as number[];
    expect(y[0]).toBe(20);
    expect(y[100]).toBe(50);
    for (let i = 1; i < y.length; i++) expect(Math.abs(y[i] - y[i - 1]) / 10, `${i}`).toBeLessThanOrEqual(0.15 + 1e-6);
    // Well away from the ramp it's on the ground.
    expect(y[5]).toBeCloseTo(20, 0);
    expect(y[95]).toBeCloseTo(50, 0);
  });

  it('fills rather than cut deep where the ground falls faster than its grade', () => {
    // Flat at 100 m, then a 40% drop from 400 to 500 m, then flat at 60 m: at 10% the road takes
    // 400 m to come down. It stays on the ground above the drop, cuts at most a few meters, and
    // runs out on fill (a bridge, where deep) below it.
    const g = (x: number) => (x < 400 ? 100 : x < 500 ? 100 - (x - 400) * 0.4 : 60);
    const y = profileRoad(pts, (x: number) => g(x), { grade: 0.1, start: 100, end: 60, smooth: 0 }) as number[];
    expect(Math.max(...pts.map((p, i) => g(p.x) - y[i]))).toBeLessThan(7);
    expect(Math.max(...pts.map((p, i) => y[i] - g(p.x)))).toBeGreaterThan(10);
    expect(y[30]).toBeCloseTo(100, 0);
  });

  it("cuts no more than a few meters into a ridge where it can fill instead: other roads cross over it", () => {
    // A ridge 20 m high and 60 m across at 500 m: with fill cheaper than a deep cut, the road
    // climbs onto it rather than cutting through at the ground's mean.
    const g = (x: number) => 50 + Math.max(0, 20 - Math.abs(x - 500) * (20 / 30));
    const y = profileRoad(pts, (x: number) => g(x), { grade: 0.1, start: 50, end: 50, smooth: 0 }) as number[];
    // 5 m, give or take the rounding off of its levels' steps.
    expect(Math.max(...pts.map((p, i) => g(p.x) - y[i]))).toBeLessThan(7);
  });

  it('spans water on a straight line between its banks', () => {
    // Water from 400 to 500 m.
    const y = profileRoad(pts, (x: number) => (x > 400 && x < 500 ? -10 : 50), { grade: 0.1, start: 50, end: 50, wet: (x: number) => x > 400 && x < 500 }) as number[];
    for (let i = 41; i < 50; i++) expect(y[i]).toBeCloseTo(50, 3);
  });
});

describe('keeping a made-up road to the shore', () => {
  it('puts each point its distance in from the shore, across a line along the coast', () => {
    // The sea is north of z = 100 + x / 10 (z less than that); the line runs east along z = 0.
    const ground = (x: number, z: number) => (z < 100 + x / 10 ? -5 : 3);
    const pts = hugShore([[0, 0], [400, 0]], ground, { inland: 20, every: 100 }) as Point[];
    expect(pts.map((p) => p.x)).toEqual([0, 100, 200, 300, 400]);
    for (const p of pts) expect(p.z - (100 + p.x / 10)).toBeGreaterThanOrEqual(20);
    for (const p of pts) expect(p.z - (100 + p.x / 10)).toBeLessThan(22.5);
  });
});

describe("a made-up road's bridges", () => {
  const pts = Array.from({ length: 21 }, (_, i) => ({ x: i * 10, z: 0 }));
  const y = pts.map(() => 50);
  it('bridges water and deep fill, and grades the rest', () => {
    // A ravine 30 m deep from 60 to 100 m.
    const ground = pts.map((p) => (p.x >= 60 && p.x <= 100 ? 20 : 49));
    const runs = bridgeRuns(pts, y, ground, pts.map(() => false), { over: 9 }) as { from: number; to: number; bridge: boolean }[];
    expect(runs.map((r) => [r.from, r.to, r.bridge])).toEqual([
      [0, 5, false],
      [5, 11, true],
      [11, 20, false],
    ]);
  });
  it('fills a short hollow rather than bridging it: no bridge under 40 m over dry land', () => {
    // A hollow 12 m deep at one point: a 20 m bridge whose ends' grading would fill under it.
    const ground = pts.map((p) => (p.x === 80 ? 38 : 49));
    const runs = bridgeRuns(pts, y, ground, pts.map(() => false), { over: 9 }) as { from: number; to: number; bridge: boolean }[];
    expect(runs.every((r) => !r.bridge)).toBe(true);
    expect(runs[0].from).toBe(0);
    expect(runs[runs.length - 1].to).toBe(20);
    // Over water it's still a bridge, however short.
    const wet = pts.map((p) => p.x === 80);
    expect((bridgeRuns(pts, y, ground, wet, { over: 9 }) as { bridge: boolean }[]).some((r) => r.bridge)).toBe(true);
  });

  it('makes one bridge of two with a short stretch of ground between', () => {
    const ground = pts.map((p) => (p.x === 80 ? 49 : p.x >= 60 && p.x <= 100 ? 20 : 49));
    const runs = bridgeRuns(pts, y, ground, pts.map(() => false), { over: 9 }) as { bridge: boolean }[];
    expect(runs.map((r) => r.bridge)).toEqual([false, true, false]);
  });
});
