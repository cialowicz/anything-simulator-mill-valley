import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, closestOnSegment, parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { obstacleContact, obstacleSpans } from '../../src/physics/world';
import { ParkObstacles, fitPlayground, layOutParks, minAreaRect, pieceObstacles, pieceRadius, pitchPaint, parkGround, type Piece } from '../../src/world/parks';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const layout = layOutParks(world);

const angleBetween = (a: number, b: number) => {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
};

describe('rectangles around pitches', () => {
  it('finds a turned rectangle and its long side', () => {
    const turn = 0.4;
    const ring = [
      [-12, -6],
      [12, -6],
      [12, 6],
      [-12, 6],
    ].map(([u, v]) => ({ x: 30 + u * Math.cos(turn) - v * Math.sin(turn), z: -5 + u * Math.sin(turn) + v * Math.cos(turn) }));
    const r = minAreaRect(ring);
    expect(r.length).toBeCloseTo(24, 5);
    expect(r.width).toBeCloseTo(12, 5);
    expect(r.x).toBeCloseTo(30, 5);
    expect(r.z).toBeCloseTo(-5, 5);
    expect(angleBetween(r.angle, turn)).toBeLessThan(1e-6);
  });
});

describe("Mill Valley's parks", () => {
  it('has the mapped pitches and playgrounds', () => {
    expect(world.parks.pitches.length).toBeGreaterThan(80);
    expect(world.parks.playgrounds.length).toBeGreaterThan(15);
    expect(world.pois.some((p) => p.kind === 'peak' && /Tamalpais/.test(p.name))).toBe(true);
    expect(world.pois.filter((p) => p.kind === 'pizza').length).toBeGreaterThan(4);
  });

  it('puts a net across the middle of every tennis court', () => {
    const tennis = layout.pitches.filter((p) => p.sport === 'tennis');
    expect(tennis.length).toBeGreaterThan(20);
    for (const p of tennis) {
      expect(p.rect.length).toBeGreaterThan(12);
      expect(p.rect.length).toBeLessThan(45);
      const nets = layout.pieces.filter((n) => n.kind === 'tennisNet' && pointInRing(p.ring, n.x, n.z));
      expect(nets.length).toBeGreaterThanOrEqual(1);
      for (const n of nets) {
        // The net's span (its model x axis) runs across the court.
        const span = -n.yaw;
        expect(angleBetween(span, p.rect.angle + Math.PI / 2)).toBeLessThan((10 * Math.PI) / 180);
        const along = (n.x - p.rect.x) * Math.cos(p.rect.angle) + (n.z - p.rect.z) * Math.sin(p.rect.angle);
        expect(Math.abs(along)).toBeLessThan(0.5);
      }
      // Lines lie on the court.
      for (const line of pitchPaint(p).lines) for (const q of line) expect(Math.hypot(q.x - p.rect.x, q.z - p.rect.z)).toBeLessThan(Math.hypot(p.rect.length, p.rect.width) / 2 + 0.5);
    }
  });

  it('gives every full basketball court two hoops facing each other', () => {
    const courts = layout.pitches.filter((p) => p.sport === 'basketball' && p.rect.length >= 20);
    expect(courts.length).toBeGreaterThan(3);
    for (const p of courts) {
      // The hoops on this court's own rectangle (courts can sit side by side).
      const c = Math.cos(p.rect.angle),
        s = Math.sin(p.rect.angle);
      const onCourt = (h: Piece) => {
        const dx = h.x - p.rect.x,
          dz = h.z - p.rect.z;
        return Math.abs(dx * c + dz * s) < p.rect.length / 2 + 2 && Math.abs(-dx * s + dz * c) < p.rect.width / 2;
      };
      const hoops = layout.pieces.filter((h) => h.kind === 'basketballHoop' && onCourt(h));
      expect(hoops).toHaveLength(2);
      const toward = (h: Piece) => ({ x: -Math.sin(h.yaw), z: -Math.cos(h.yaw) });
      for (const [h, other] of [
        [hoops[0], hoops[1]],
        [hoops[1], hoops[0]],
      ]) {
        const f = toward(h);
        const d = Math.hypot(other.x - h.x, other.z - h.z);
        expect((f.x * (other.x - h.x) + f.z * (other.z - h.z)) / d).toBeGreaterThan(0.98);
      }
    }
  });

  it('fills every playground with equipment that fits', () => {
    for (const g of layout.playgrounds) {
      // A tiny mapped playground may only take one piece.
      const rect = minAreaRect(g.ring);
      expect(g.pieces.length, g.name).toBeGreaterThanOrEqual(rect.length * rect.width > 200 ? 2 : 1);
      for (const a of g.pieces) {
        expect(pointInRing(g.ring, a.x, a.z)).toBe(true);
        for (const b of g.pieces)
          if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan((pieceRadius[a.kind] ?? 1) + (pieceRadius[b.kind] ?? 1) - 0.01);
      }
    }
  });

  it('stands nothing in a road you can drive: mapped benches, tables and fountains are moved to its side', () => {
    // Bridges pass over what stands beneath them.
    const drivable = world.edges.filter((e) => (e.kind <= Kind.Track || e.kind === Kind.Link) && !e.deck);
    for (const p of layout.pieces) {
      if (p.kind !== 'bench' && p.kind !== 'picnicTable' && p.kind !== 'fountain') continue;
      for (const e of drivable) {
        if (!e.points.some((q) => Math.abs(q.x - p.x) < 400 && Math.abs(q.z - p.z) < 400)) continue;
        for (let i = 1; i < e.points.length; i++) {
          const c = closestOnSegment(p.x, p.z, e.points[i - 1], e.points[i]);
          expect(c.distance, `${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} on ${e.name || e.kind}`).toBeGreaterThan(e.width / 2 + 0.3);
        }
      }
    }
    // The drinking fountain the map has in the middle of Angel Island's Fire Road stands beside it.
    const fountain = layout.pieces.find((p) => p.kind === 'fountain' && Math.hypot(p.x - 10795.1, p.z - 4766.6) < 8);
    expect(fountain).toBeDefined();
  });

  it('drapes pitch surfaces and wood chips onto the ground', () => {
    const mesh = parkGround(world, layout, () => true);
    expect(mesh.triangleCount).toBeGreaterThan(1000);
  });
});

describe('solid equipment', () => {
  it('stops you at a swing set post but lets you walk across a sandbox', () => {
    const swings: Piece = { kind: 'swings', x: 0, z: 0, yaw: 0, variant: 0 };
    const sandbox: Piece = { kind: 'sandbox', x: 20, z: 0, yaw: 0, variant: 0 };
    expect(pieceObstacles(sandbox, 0)).toHaveLength(0);
    const obstacles = new ParkObstacles({ pitches: [], playgrounds: [], pieces: [swings, sandbox] }, () => 0);
    const hits = (x: number, z: number) => obstacles.near(x, z, 0.35).some((o) => obstacleSpans(o, 0.1, 1.7) && obstacleContact(o, x, z, 0.35) !== null);
    // Walking toward a leg of the swing frame at (1.75, 0.9).
    expect(hits(1.75, 1.2)).toBe(true);
    // Between the legs, under the seats, is open.
    expect(hits(0, 0)).toBe(false);
    expect(hits(20, 0)).toBe(false);
  });

  it('turns colliders with their piece', () => {
    const obstacles = pieceObstacles({ kind: 'swings', x: 5, z: 5, yaw: Math.PI / 2, variant: 0 }, 2);
    // Local (x, z) turned a quarter: x' = x cos + z sin, z' = −x sin + z cos. The A-frame at
    // local x = −1.75, 1.9 m deep along z, ends up along x at z' = 5 + 1.75.
    const blocked = (x: number, z: number) => obstacles.some((o) => obstacleSpans(o, 2.2, 3.5) && obstacleContact(o, x, z, 0.2) !== null);
    expect(blocked(5 + 0.8, 5 + 1.75)).toBe(true);
    expect(blocked(5 + 1.75, 5)).toBe(false);
    expect(Math.max(...obstacles.map((o) => o.height))).toBeCloseTo(2 + 2.4, 5);
  });

  it('fits nothing bigger than the playground allows', () => {
    const tiny = [
      { x: 0, z: 0 },
      { x: 7, z: 0 },
      { x: 7, z: 7 },
      { x: 0, z: 7 },
    ];
    const pieces = fitPlayground(tiny, ['playStructure', 'swings', 'springRider', 'springRider'], 0, 0);
    expect(pieces.length).toBeGreaterThanOrEqual(1);
    expect(pieces.every((p) => p.kind === 'springRider')).toBe(true);
  });
});
