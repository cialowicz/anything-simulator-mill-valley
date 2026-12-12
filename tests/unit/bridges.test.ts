// Bridge decks: sidewalks, shoulders and solid railings (specs/03-mill-valley-map.md#bridge-decks).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type Edge, type MapJson, type MillValley } from '../../src/world/map';
import { bridgeRules, deckHalf, sidewalkOffset } from '../../src/world/bridges';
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
  /** Deck height along it (meters), or none for a road on the ground. */
  deck?: number;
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
    p: [],
    ...(r.deck !== undefined && { d: [r.deck * 100, r.deck * 100] }),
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

const street = (from: [number, number], to: [number, number], deck: number, kind = Kind.Residential, width = 6.5): TestEdge => ({ from, to, kind, width, deck });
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

describe('on the real map', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const w = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);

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
