// Bridge decks: sidewalks, shoulders and solid railings (specs/03-mill-valley-map.md#bridge-decks).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type Edge, type MapJson, type MillValley } from '../../src/world/map';
import { MeshData } from '../../src/world/lowpoly';
import { addRoad } from '../../src/world/road-mesh';
import { expectWellFormed } from './well-formed';
import { bridgeRules, deckHalf, deckHeight, sidewalkOffset } from '../../src/world/bridges';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';

const kinds = ['motorway', 'primary', 'secondary', 'tertiary', 'residential', 'service', 'track', 'path', 'footway', 'link', 'runway'];

interface TestEdge {
  from: [number, number];
  to: [number, number];
  kind: Kind;
  width: number;
  /** Deck height along it (meters), or at each of its points, or none for a road on the ground. */
  deck?: number | number[];
  /** Points between its ends. */
  via?: [number, number][];
}

/** Flat ground at 0 m, 600 m square in 10 m cells, with the given roads; shared ends join. */
function world(roads: TestEdge[]): MillValley {
  const cols = 61,
    rows = 61;
  const bin = new ArrayBuffer(cols * rows * 3);
  new Uint8Array(bin, cols * rows * 2, cols * rows).fill(3);
  const nodes: number[] = [];
  const node = (p: [number, number]) => {
    for (let i = 0; i < nodes.length; i += 2) if (nodes[i] === p[0] * 10 && nodes[i + 1] === p[1] * 10) return i / 2;
    nodes.push(p[0] * 10, p[1] * 10);
    return nodes.length / 2 - 1;
  };
  const edges = roads.map((r) => ({
    a: node(r.from),
    b: node(r.to),
    k: r.kind,
    w: Math.round(r.width * 10),
    p: (r.via ?? []).flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]),
    ...(r.deck !== undefined && { d: (typeof r.deck === 'number' ? Array((r.via?.length ?? 0) + 2).fill(r.deck) : r.deck).map((v: number) => v * 100) }),
  }));
  const json: MapJson = {
    version: 1,
    terrain: { minX: 0, minZ: 0, cols, rows, cell: 10 },
    kinds,
    buildingTypes: ['house'],
    nodes,
    edges,
    buildings: [],
    pools: [],
    streams: [],
    race: [0, 0, 100, 0],
    places: {
      start: { x: 0, z: 0, yaw: 0 },
      maluch: { x: 0, z: 0, yaw: 0 },
      parking: [],
      school: { x: 0, z: 0, yaw: 0 },
      towns: [],
      trailhead: { x: 0, z: 0, yaw: 0 },
      aircraft: [],
      airfield: { x: 0, z: 0, yaw: 0 },
    },
    airfield: { centerline: [0, 0, 10, 10], width: 30, elevation: 0, apron: [], taxiways: [] },
  };
  return parseMap(json, bin);
}

const street = (from: [number, number], to: [number, number], deck: number | number[], kind = Kind.Residential, width = 6.5): TestEdge => ({ from, to, kind, width, deck });
/** A body on foot (0.3 m round) standing at (x, z) on ground at `y`. */
const walker = (w: MillValley, x: number, z: number, y: number) => w.solid(x, z, 0.3, y + 0.3, y + 1.8);

describe('deck widths', () => {
  it('gives street bridges sidewalks and footbridges, ramps and motorways none', () => {
    const w = world([
      street([100, 100], [160, 100], 5),
      street([100, 200], [160, 200], 5, Kind.Service, 4),
      street([100, 300], [160, 300], 5, Kind.Footway, 2.2),
      street([100, 400], [160, 400], 5, Kind.Link, 5.5),
      street([100, 500], [160, 500], 5, Kind.Motorway, 15.9),
    ]);
    const [res, service, foot, link, motorway] = w.edges;
    expect(res.sidewalk).toBe(bridgeRules.sidewalk);
    expect(service.sidewalk).toBe(bridgeRules.sidewalk);
    for (const e of [foot, link, motorway]) expect(e.sidewalk ?? 0).toBe(0);
    expect(deckHalf(res)).toBeCloseTo(6.5 / 2 + 2);
    expect(deckHalf(foot)).toBeCloseTo(1.1);
  });

  it('gives a long, high street bridge shoulders, counting all its joined pieces, and a short or low one none', () => {
    const w = world([
      street([100, 100], [220, 100], 20),
      street([100, 200], [160, 200], 20),
      street([100, 300], [220, 300], 3),
      street([100, 400], [160, 400], 20),
      street([160, 400], [220, 400], 20),
    ]);
    const [long, short, low, half1, half2] = w.edges;
    expect(long.shoulder).toBe(bridgeRules.shoulder);
    expect(short.shoulder ?? 0).toBe(0);
    expect(low.shoulder ?? 0).toBe(0);
    expect(half1.shoulder).toBe(bridgeRules.shoulder);
    expect(half2.shoulder).toBe(bridgeRules.shoulder);
    // The lanes stay as wide as the road's: only the deck grows.
    expect(long.width).toBeCloseTo(6.5);
    expect(deckHalf(long)).toBeCloseTo(6.5 / 2 + 2 + 2);
    expect(sidewalkOffset(long)).toBeCloseTo(6.5 / 2 + 2 + 1);
  });
});

describe('standing on a bridge', () => {
  const w = world([street([100, 100], [200, 100], 10)]);
  const e = w.edges[0];

  it("holds up someone on the sidewalk, where the street's walkers walk, at its curb height", () => {
    const y = w.ground(150, 100 + sidewalkOffset(e)!, 11).y;
    expect(y).toBeCloseTo(10 + bridgeRules.curb);
    expect(w.ground(150, 100, 11).y).toBeCloseTo(10);
    // Past the railing it's the ground below.
    expect(w.ground(150, 100 + deckHalf(e) + 1, 11).y).toBeCloseTo(0);
  });

  it('climbs a sloping bridge with no step where two of its pieces join', () => {
    const w = world([street([100, 100], [200, 100], [0, 8], Kind.Secondary, 14), street([200, 100], [300, 100], [8, 0], Kind.Secondary, 14)]);
    for (const z of [100, 105]) {
      let last = w.ground(120, z, 1e4).y;
      for (let x = 120.5; x <= 280; x += 0.5) {
        const { y } = w.ground(x, z, 1e4);
        expect(Math.abs(y - last), `at ${x}, ${z}`).toBeLessThan(0.05);
        last = y;
      }
    }
  });

  it("ends at the bridge's end: just past it, beside the road, there's no deck or curb", () => {
    const low = world([street([100, 100], [200, 100], 0.5)]);
    // 1 m past the end, where the sidewalk would run on, is the ground.
    expect(low.ground(99, 100 + sidewalkOffset(low.edges[0])!, 1).y).toBeCloseTo(0);
    // In line with the road it still meets the road off the end, as before, with no step.
    expect(low.ground(99.5, 101, 1).y).toBeCloseTo(0.5);
  });
});

describe('railings', () => {
  it('push someone back onto the deck, and outward from outside, but not under a high deck', () => {
    const w = world([street([100, 100], [200, 100], 10)]);
    const R = deckHalf(w.edges[0]);
    const inside = walker(w, 150, 100 + R - 0.1, 10.15)!;
    expect(inside).not.toBeNull();
    expect(inside.nz).toBeLessThan(-0.99);
    expect(inside.depth).toBeCloseTo(0.2, 2);
    const left = walker(w, 150, 100 - R + 0.1, 10.15)!;
    expect(left.nz).toBeGreaterThan(0.99);
    const outside = walker(w, 150, 100 + R + bridgeRules.rail.road.thick + 0.1, 10)!;
    expect(outside.nz).toBeGreaterThan(0.99);
    // Clear in the middle and on the sidewalk.
    expect(walker(w, 150, 100, 10)).toBeNull();
    expect(walker(w, 150, 100 + sidewalkOffset(w.edges[0])!, 10.15)).toBeNull();
    // Underneath: the ground's 10 m down.
    expect(walker(w, 150, 100 + R, 0)).toBeNull();
  });

  it("are open at the bridge's ends, so walking on along the road meets nothing", () => {
    const w = world([
      { from: [50, 100], to: [100, 100], kind: Kind.Residential, width: 6.5 },
      street([100, 100], [200, 100], 0.5),
    ]);
    for (let x = 90; x <= 110; x += 0.5) for (const z of [97, 100, 103]) expect(walker(w, x, z, 0.5)).toBeNull();
  });

  it('stop a car driven at one across a high deck', () => {
    const w = world([street([50, 300], [550, 300], 30)]);
    const car = new Car(specs.sedan);
    // Heading east (yaw −90°), angled 25° toward the south railing.
    const yaw = -Math.PI / 2 - (25 * Math.PI) / 180;
    car.place(w, 120, 300, yaw);
    car.body.velocity = new V3(Math.cos((25 * Math.PI) / 180) * 15, 0, Math.sin((25 * Math.PI) / 180) * 15);
    const R = deckHalf(w.edges[0]);
    let lowest = Infinity,
      widest = 0;
    for (let t = 0; t < 4; t += 1 / 120) {
      car.controls = { throttle: 0.3, brake: 0, steer: 0, handbrake: false };
      car.step(1 / 120, w);
      lowest = Math.min(lowest, car.body.position.y);
      widest = Math.max(widest, Math.abs(car.body.position.z - 300));
    }
    expect(lowest).toBeGreaterThan(29);
    expect(widest).toBeLessThan(R);
  });

  it('run unbroken round a bend where two pieces meet', () => {
    const a: [number, number] = [100, 100],
      n: [number, number] = [200, 100],
      b: [number, number] = [200 + 100 * Math.cos(Math.PI / 6), 100 + 100 * Math.sin(Math.PI / 6)];
    const w = world([street(a, n, 10), street(n, b, 10)]);
    const ends = (e: Edge) => w.railsOf(e).flatMap((r) => [
      { x: r.ax, z: r.az },
      { x: r.bx, z: r.bz },
    ]);
    const first = ends(w.edges[0]),
      second = ends(w.edges[1]);
    // Every railing end at the joint meets one of the other piece's.
    const joint = (p: { x: number; z: number }) => Math.hypot(p.x - 200, p.z - 100) < 12;
    const meets = (p: { x: number; z: number }, others: { x: number; z: number }[]) => others.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-3);
    expect(first.filter(joint).length).toBe(2);
    for (const p of first.filter(joint)) expect(meets(p, second)).toBe(true);
    // A body on the deck at the outside of the bend (it turns right, so that's north) is held in.
    const outward = { x: Math.sin(Math.PI / 12), z: -Math.cos(Math.PI / 12) };
    const d = (deckHalf(w.edges[0]) + bridgeRules.rail.road.thick / 2) / Math.cos(Math.PI / 12) - 0.3;
    expect(walker(w, 200 + outward.x * d, 100 + outward.z * d, 10.15)).not.toBeNull();
  });

  it('join a wide piece to a narrow one with a cross wall', () => {
    const w = world([street([100, 100], [200, 100], 10), street([200, 100], [300, 100], 10, Kind.Footway, 2.2)]);
    // Between the railings' center lines: a road's concrete parapet and a footbridge's wooden rail.
    const wide = deckHalf(w.edges[0]) + bridgeRules.rail.road.thick / 2,
      narrow = deckHalf(w.edges[1]) + bridgeRules.rail.trail.thick / 2;
    const cross = [...w.railsOf(w.edges[0]), ...w.railsOf(w.edges[1])].filter((r) => Math.abs(r.ax - 200) < 1e-3 && Math.abs(r.bx - 200) < 1e-3);
    expect(cross.length).toBe(2);
    for (const r of cross) expect(Math.abs(Math.abs(r.az - r.bz) - (wide - narrow))).toBeLessThan(1e-3);
  });

  it('stand between two decks side by side at different heights, along the higher one', () => {
    const pair = (high: number) => world([street([100, 100], [200, 100], 5, Kind.Motorway, 16), street([100, 115], [200, 115], high, Kind.Motorway, 16)]);
    // A meter apart: the higher one's edge, over the lower deck, is railed, and stops a car on the lower one.
    const step = pair(6);
    const [low, high] = step.edges;
    const inner = step.railsOf(high).filter((r) => r.az < 110);
    expect(inner.reduce((sum, r) => sum + Math.abs(r.bx - r.ax), 0)).toBeCloseTo(100, 0);
    expect(step.railsOf(low).filter((r) => r.az > 105)).toEqual([]);
    expect(walker(step, 150, 106.7, 5)).not.toBeNull();
    // Level: the decks join, with no railing between.
    const flat = pair(5);
    expect(flat.railsOf(flat.edges[0]).filter((r) => r.az > 105)).toEqual([]);
    expect(flat.railsOf(flat.edges[1]).filter((r) => r.az < 110)).toEqual([]);
  });

  it('open where a side road joins mid-bridge, as wide as its surface', () => {
    const w = world([
      street([100, 100], [200, 100], 10),
      street([200, 100], [300, 100], 10),
      street([200, 100], [200, 200], 10, Kind.Footway, 2.2),
    ]);
    const R = deckHalf(w.edges[0]);
    // The footbridge's mouth, on the south side, is open.
    expect(walker(w, 200, 100 + R, 10.15)).toBeNull();
    expect(walker(w, 200.5, 100 + R, 10.15)).toBeNull();
    // Beyond its 2.2 m, the railing carries on.
    expect(walker(w, 203, 100 + R, 10.15)).not.toBeNull();
    expect(walker(w, 197, 100 + R, 10.15)).not.toBeNull();
    // The north side is unbroken.
    expect(walker(w, 200, 100 - R, 10.15)).not.toBeNull();
  });
});

/** The committed map, parsed once. */
const real = (() => {
  let w: MillValley | undefined;
  return () => {
    if (w) return w;
    const bin = readTerrain();
    return (w = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer));
  };
})();

describe('on the real map', () => {
  const w = real();

  it('lets the Dipsea Trail across Muir Woods Road, where two pieces of its bridge meet', () => {
    const trails = w.edges.filter((e) => e.name === 'Dipsea Trail' && !e.deck);
    const road = w.edges.find((e) => e.name === 'Muir Woods Road' && e.deck && trails.some((t) => [e.a, e.b].includes(t.a) && [e.a, e.b].some((n) => trails.filter((o) => o.a === n || o.b === n).length > 1)))!;
    expect(road).toBeTruthy();
    const node = [road.a, road.b].find((n) => trails.filter((t) => t.a === n || t.b === n).length > 1)!;
    for (const t of trails.filter((o) => o.a === node || o.b === node)) {
      let out = t.a === node ? t.points : [...t.points].reverse(),
        length = t.length;
      // Mapped in short pieces: on along the next.
      const far = t.a === node ? t.b : t.a;
      const next = trails.find((o) => o !== t && (o.a === far || o.b === far));
      if (next && length < 9) {
        out = [...out, ...(next.a === far ? next.points : [...next.points].reverse()).slice(1)];
        length += next.length;
      }
      for (let d = 0; d < Math.min(9, length); d += 0.25) {
        let left = d,
          i = 1;
        while (i < out.length - 1 && left > Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z)) left -= Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z), i++;
        const l = Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z);
        const x = out[i - 1].x + ((out[i].x - out[i - 1].x) * left) / l,
          z = out[i - 1].z + ((out[i].z - out[i - 1].z) * left) / l;
        expect(walker(w, x, z, w.ground(x, z, 1e4).y), `${d} m out`).toBeNull();
      }
    }
  });

  it('gives the gorge bridge and the Phoenix Ridge viaducts shoulders', () => {
    const named = (name: string) => w.edges.filter((e) => e.deck && e.name === name && e.length > 100);
    expect(named('Fairfax-Bolinas Road').length).toBeGreaterThan(0);
    for (const e of named('Fairfax-Bolinas Road')) expect(e.shoulder).toBe(bridgeRules.shoulder);
    expect(named('Phoenix Ridge Road').length).toBe(2);
    for (const e of named('Phoenix Ridge Road')) expect(e.shoulder).toBe(bridgeRules.shoulder);
  });

  it("puts every street bridge's walkers on its deck, inside its railings", () => {
    let checked = 0;
    for (const e of w.edges) {
      if (!e.deck || e.kind < Kind.Primary || e.kind > Kind.Service || e.length < 4) continue;
      const off = sidewalkOffset(e)!;
      expect(off + 0.3).toBeLessThan(deckHalf(e));
      for (const side of [-1, 1]) {
        const p = w.along(e, e.length / 2);
        const x = p.x - p.dz * off * side,
          z = p.z + p.dx * off * side;
        const i = Math.max(1, e.lengths.findIndex((l) => l >= e.length / 2));
        const t = (e.length / 2 - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1] || 1);
        const deck = e.deck[i - 1] + (e.deck[i] - e.deck[i - 1]) * t;
        // On the deck (or, where two decks overlap, the other one, within a step), not the ground below.
        const y = w.ground(x, z, deck + 1).y;
        expect(y).toBeGreaterThan(deck + bridgeRules.curb - 0.1);
        expect(y).toBeLessThan(deck + 0.7);
        // And no railing in the way.
        expect(w.solid(x, z, 0.3, y + 0.3, y + 1.8)).toBeNull();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('piers', () => {
  it('seats a flared pier in the hillside and carries the slope through to the underside', () => {
    const w = world([{ from: [100, 100], to: [300, 100], kind: Kind.Tertiary, width: 7, deck: [190, 210] }]);
    const edge = w.edges[0], p = w.piersOf(edge)[0];
    expect(p.along).toBe(15);
    expect(p.thick).toBeGreaterThan(3);
    const mesh = new MeshData();
    w.terrain.heightAt = (_x, z) => z - p.z;
    addRoad(mesh, w, edge);
    expectWellFormed(mesh);
    const cap = new Set<number>(), corners = new Set<string>();
    let foot = 0, neck = 0, span = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const [x, y, z] = mesh.positions.slice(i, i + 3);
      if (Math.abs(x - p.x) > p.thick / 2 + 0.001 || Math.abs(z - p.z) >= deckHalf(edge)) continue;
      const width = Math.abs(z - p.z) * 2;
      const gap = deckHeight(edge, x - 100) - bridgeRules.rail.below - y;
      if (Math.abs(Math.abs(x - p.x) - p.thick / 2) < 0.001 && y < w.terrain.heightAt(x, z)) {
        expect(y).toBeCloseTo(w.terrain.heightAt(x, z) - bridgeRules.pier.foot, 5);
        corners.add([x, z].join());
        foot = Math.max(foot, width);
      }
      if (gap > 3 && gap < 9) neck = Math.max(neck, width);
      if (Math.abs(gap) < 0.15 && width > p.wide) {
        expect(gap).toBeLessThanOrEqual(0);
        span = Math.max(span, width);
        cap.add(Math.sign(x - p.x));
      }
    }
    expect(corners.size).toBe(4);
    expect(foot).toBeGreaterThan(neck);
    expect(neck).toBeGreaterThan(3);
    expect(span).toBeGreaterThan(foot);
    expect([...cap].sort()).toEqual([-1, 1]);
  });

  it('keeps the narrow shaft where widening it would encroach on a road below', () => {
    const w = world([street([100, 100], [300, 100], 200), { from: [119, 50], to: [119, 150], kind: Kind.Tertiary, width: 5 }]);
    const [nearRoad, free] = w.piersOf(w.edges[0]);
    expect(nearRoad.along).toBe(15);
    expect(nearRoad.thick).toBe(bridgeRules.pier.thick.road);
    expect(free.thick).toBeGreaterThan(nearRoad.thick);
  });

  it('stand every 30 m, square to the deck, where nothing is below', () => {
    const w = world([street([100, 100], [240, 200], 10)]);
    const piers = w.piersOf(w.edges[0]);
    expect(piers.map((p) => p.along)).toEqual([15, 45, 75, 105, 135]);
    const d = Math.hypot(140, 100);
    for (const p of piers) {
      expect(p.ux).toBeCloseTo(140 / d);
      expect(p.uz).toBeCloseTo(100 / d);
    }
  });

  it('move off the roads below, onto the median and the verges', () => {
    // Two carriageways 16 m wide with a 3 m median, under the middle of a 75 m overpass.
    const w = world([street([200, 100], [275, 100], 10), { from: [228, 20], to: [228, 180], kind: Kind.Motorway, width: 16 }, { from: [247, 20], to: [247, 180], kind: Kind.Motorway, width: 16 }]);
    const piers = w.piersOf(w.edges[0]);
    expect(piers.length).toBe(2);
    for (const p of piers) for (const x of [228, 247]) expect(Math.abs(p.x - x), `pier at ${p.x}`).toBeGreaterThan(8 + p.thick / 2);
    expect(piers.some((p) => Math.abs(p.x - 237.5) < 1)).toBe(true);
  });

  it('leave one out where the road below fills all the room', () => {
    const w = world([street([200, 100], [240, 100], 10), { from: [220, 20], to: [220, 180], kind: Kind.Motorway, width: 60 }]);
    expect(w.piersOf(w.edges[0])).toEqual([]);
  });

  it("don't run through a lower deck, and ignore a higher one", () => {
    const w = world([street([100, 100], [130, 100], 12), street([115, 60], [115, 140], 6)]);
    const [upper, lower] = w.edges;
    for (const p of w.piersOf(upper)) expect(Math.abs(p.x - 115)).toBeGreaterThan(deckHalf(lower));
    expect(w.piersOf(lower).map((p) => p.along)).toEqual([15, 45]);
  });
});

/** A footbridge ramp winding once and three quarters round a 4 m circle, from the ground up to 8 m. */
const spiral = (() => {
  const steps = 28;
  const at = (k: number): [number, number] => [200 + 4 * Math.cos((k / 16) * 2 * Math.PI), 200 + 4 * Math.sin((k / 16) * 2 * Math.PI)];
  const round = ([x, z]: [number, number]): [number, number] => [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
  const points = Array.from({ length: steps + 1 }, (_, k) => round(at(k)));
  const deck = points.map((_, k) => (8 * k) / steps);
  return { points, deck, edge: { from: points[0], to: points[steps], via: points.slice(1, -1), kind: Kind.Footway, width: 2.2, deck } };
})();

describe('a spiral ramp', () => {
  const w = world([spiral.edge]);

  it('holds you up on the turn you stand on, not the one above or below', () => {
    for (let k = 1; k < spiral.points.length - 1; k++) {
      const [x, z] = spiral.points[k];
      expect(w.ground(x, z, spiral.deck[k] + 0.2).y, `point ${k}`).toBeCloseTo(spiral.deck[k], 1);
    }
  });

  it('can be walked to the top with nothing in the way', () => {
    let y = 0;
    for (let k = 1; k < spiral.points.length; k++)
      for (let t = 0; t < 1; t += 0.1) {
        const [ax, az] = spiral.points[k - 1],
          [bx, bz] = spiral.points[k];
        const x = ax + (bx - ax) * t,
          z = az + (bz - az) * t;
        y = w.ground(x, z, y).y;
        expect(walker(w, x, z, y), `point ${k}`).toBeNull();
      }
    expect(y).toBeGreaterThan(7.5);
  });

  it('stands on a column in its middle', () => {
    const columns = w.spiralsOf(w.edges[0]);
    expect(columns).toHaveLength(1);
    expect(Math.hypot(columns[0].x - 200, columns[0].z - 200)).toBeLessThan(0.5);
    expect(columns[0].arms.length).toBeGreaterThanOrEqual(6);
    for (const a of columns[0].arms) expect(Math.hypot(a.x - 200, a.z - 200)).toBeCloseTo(4, 0);
    // A straight bridge, or one that only bends, has none.
    const bend = world([{ from: [100, 100], to: [140, 140], via: [[130, 105]], kind: Kind.Footway, width: 2.2, deck: 5 }]);
    expect(bend.spiralsOf(bend.edges[0])).toEqual([]);
  });
});

describe('the bridges over US 101', () => {
  const w = real();
  const rise = (x: number, z: number) => w.ground(x, z, 1e4).y - w.ground(x, z, w.terrain.heightAt(x, z) + 1).y;

  it('raise the Strawberry footbridge to a level span over the freeway, up a walkable spiral at each end', () => {
    const span = w.edges.find((e) => e.deck && e.kind === Kind.Footway && e.length > 45 && Math.hypot(e.points[0].x - 2773, e.points[0].z - 1931) < 10)!;
    expect(span).toBeDefined();
    for (const x of [2725, 2737, 2746, 2754, 2766]) expect(rise(x, 1931), `over ${x}`).toBeGreaterThan(5);
    expect(Math.max(...span.deck!) - Math.min(...span.deck!)).toBeLessThan(1.2);
    // From each end of the bridge, walking its center line up never meets a wall or a step.
    for (const end of [span.a, span.b]) {
      const way: Edge[] = [span];
      let node = end;
      for (;;) {
        const next = w.edges.find((e) => e.deck && !way.includes(e) && (e.a === node || e.b === node));
        if (!next) break;
        way.push(next);
        node = next.a === node ? next.b : next.a;
      }
      expect(way.length).toBeGreaterThan(1);
      let y = -Infinity;
      for (const e of way.reverse()) {
        const points = e.b === node ? [...e.points].reverse() : e.points;
        node = e.b === node ? e.a : e.b;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i];
          const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
          for (let k = 0; k < n; k++) {
            const x = a.x + ((b.x - a.x) * k) / n,
              z = a.z + ((b.z - a.z) * k) / n;
            const at = w.ground(x, z, y === -Infinity ? w.terrain.heightAt(x, z) + 0.5 : y).y;
            if (y > -Infinity) expect(Math.abs(at - y), `step at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.12);
            y = at;
            expect(walker(w, x, z, y), `wall at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeNull();
          }
        }
      }
      expect(y).toBeGreaterThan(7.5);
    }
    const columns = w.edges.filter((e) => e.deck).flatMap((e) => w.spiralsOf(e)).filter((s) => Math.abs(s.x - 2746) < 40 && Math.abs(s.z - 1931) < 20);
    expect(columns).toHaveLength(2);
  });

  it('leave at least 3 m over every street, ramp and freeway on the ground', () => {
    const roads = w.edges.filter((e) => !e.deck && (e.kind <= Kind.Service || e.kind === Kind.Link));
    let crossed = 0;
    for (const e of w.edges) {
      if (!e.deck) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        for (const o of roads) {
          if ([o.a, o.b].some((n) => n === e.a || n === e.b)) continue;
          for (let j = 1; j < o.points.length; j++) {
            const c = o.points[j - 1],
              d = o.points[j];
            if (Math.min(c.x, d.x) > Math.max(a.x, b.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) || Math.min(c.z, d.z) > Math.max(a.z, b.z) || Math.max(c.z, d.z) < Math.min(a.z, b.z)) continue;
            const cross = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
            if (Math.abs(cross) < 1e-9) continue;
            const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / cross,
              u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / cross;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            crossed++;
            const x = a.x + (b.x - a.x) * t,
              z = a.z + (b.z - a.z) * t;
            const deck = e.deck[i - 1] + (e.deck[i] - e.deck[i - 1]) * t;
            expect(deck - w.terrain.heightAt(x, z), `${e.name || 'a bridge'} over ${o.name || 'a street'} at ${Math.round(x)}, ${Math.round(z)}`).toBeGreaterThan(3);
          }
        }
      }
    }
    expect(crossed).toBeGreaterThan(30);
  });

  it('stand no pier on a road', () => {
    const roads = w.edges.filter((e) => !e.deck && (e.kind <= Kind.Service || e.kind === Kind.Link));
    let piers = 0;
    for (const e of w.edges) {
      if (!e.deck) continue;
      for (const p of w.piersOf(e)) {
        piers++;
        for (const o of roads)
          for (let i = 1; i < o.points.length; i++) {
            const a = o.points[i - 1],
              b = o.points[i];
            if (Math.min(a.x, b.x) - 20 > p.x || Math.max(a.x, b.x) + 20 < p.x || Math.min(a.z, b.z) - 20 > p.z || Math.max(a.z, b.z) + 20 < p.z) continue;
            const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1)));
            expect(Math.hypot(p.x - a.x - (b.x - a.x) * t, p.z - a.z - (b.z - a.z) * t), `${e.name || 'a bridge'} on ${o.name || 'a street'} at ${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(o.width / 2);
          }
      }
    }
    expect(piers).toBeGreaterThan(100);
    // Tiburon Boulevard's overpass has one in the freeway's median.
    const tiburon = w.edges.filter((e) => e.deck && e.name === 'Tiburon Boulevard');
    expect(tiburon).toHaveLength(2);
    for (const e of tiburon) expect(w.piersOf(e).some((p) => Math.abs(p.x - 2837) < 6)).toBe(true);
  });

  it('are joined with no step: driving onto each one, the road carries you right up to the deck', () => {
    let joints = 0;
    for (const e of w.edges) {
      if (e.deck || e.length < 15 || (e.kind > Kind.Residential && e.kind !== Kind.Link)) continue;
      for (const node of [e.a, e.b]) {
        const deck = w.edges.find((o) => o.deck && o.kind === e.kind && o.name === e.name && (o.a === node || o.b === node));
        if (!deck) continue;
        joints++;
        // From 12 m down the road up to the deck's end. The deck reaches half a meter out over the road,
        // a step of 11 cm at most where that climbs steeply.
        const points = e.b === node ? e.points : [...e.points].reverse();
        let last = NaN;
        let run = 0;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          for (let d = 0; d < len; d += 0.25) {
            if (run + d < e.length - 12) continue;
            const y = w.ground(a.x + ((b.x - a.x) * d) / len, a.z + ((b.z - a.z) * d) / len, (Number.isNaN(last) ? 1e4 : last) + 0.5).y;
            if (!Number.isNaN(last)) expect(Math.abs(y - last), `${e.name || 'a ramp'} at ${Math.round(a.x)}, ${Math.round(a.z)}, ${(e.length - run - d).toFixed(1)} m from its bridge`).toBeLessThan(0.11);
            last = y;
          }
          run += len;
        }
      }
    }
    expect(joints).toBeGreaterThan(50);
  });

  it('have no ground coming up through a road deck, 10 m or more from its ends', () => {
    for (const e of w.edges) {
      if (!e.deck || (e.kind > Kind.Service && e.kind !== Kind.Link)) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = 0; d < len; d += 2) {
          const along = e.lengths[i - 1] + d;
          if (along < 10 || along > e.length - 10) continue;
          for (const k of [-1, -0.5, 0, 0.5, 1]) {
            const o = k * deckHalf(e);
            const x = a.x + ((b.x - a.x) * d - (b.z - a.z) * o) / len,
              z = a.z + ((b.z - a.z) * d + (b.x - a.x) * o) / len;
            const over = w.terrain.heightAt(x, z) - (e.deck[i - 1] + ((e.deck[i] - e.deck[i - 1]) * d) / len);
            if (over > 0.02) expect(over, `${e.name || 'a ramp'} at ${Math.round(x)}, ${Math.round(z)}`).toBeLessThan(0.02);
          }
        }
      }
    }
  });

  it("run level onto the ground at Manzanita: no hump near the viaduct's end", () => {
    const decks = w.edges.filter((e) => e.deck && e.name === 'Redwood Highway' && e.points.some((p) => Math.hypot(p.x - 2867, p.z - 3062) < 60));
    expect(decks.length).toBeGreaterThanOrEqual(2);
    for (const e of decks)
      for (let i = 1; i < e.points.length - 1; i++) {
        const slope = (k: number) => (e.deck![k] - e.deck![k - 1]) / Math.hypot(e.points[k].x - e.points[k - 1].x, e.points[k].z - e.points[k - 1].z);
        expect(Math.abs(slope(i + 1) - slope(i)), `at ${Math.round(e.points[i].x)}, ${Math.round(e.points[i].z)}`).toBeLessThan(0.025);
      }
  });
});
