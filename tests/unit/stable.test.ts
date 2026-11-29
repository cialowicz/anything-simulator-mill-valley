// Horse Hill's stable and grazing ground on the real map (specs/44-horses.md).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { horseHerd } from '../../src/gameplay/town-setup';
import { otherPlayer } from './helpers';
import { Kind, parseMap, type MapJson, type MillValley } from '../../src/world/map';
import { grazingGround, stableRules, type StablePiece } from '../../src/world/stable';
import { ObstacleGrid, stableProps } from '../../src/world/solids';
import { Forest } from '../../src/world/trees';
import { readTerrain } from './map-files';

let world: MillValley;
let forest: Forest;

beforeAll(() => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  forest = new Forest(world);
  const solid = ObstacleGrid.ofProps(stableProps(world.stable!, (x, z) => world.terrain.heightAt(x, z)));
  world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...solid.near(x, z, r)];
}, 120_000);

const barns = () => world.stable!.pieces.filter((p) => p.kind === 'runInBarn' || p.kind === 'stallBarn');
/** A point in a piece's frame, in the world: `side` along its width, `ahead` out of its front. */
const at = (p: StablePiece, side: number, ahead: number) => ({
  x: p.x + side * Math.cos(p.yaw) - ahead * Math.sin(p.yaw),
  z: p.z - side * Math.sin(p.yaw) - ahead * Math.cos(p.yaw),
});
const blocked = (x: number, z: number, radius = 0.35) => {
  const y = world.ground(x, z, 1e4).y;
  return world.solid(x, z, radius, y + 0.3, y + 1.6) !== null;
};

describe('the stable', () => {
  it('has four run-in barns and a long barn on level, dry ground by the coordinates', () => {
    expect(barns().filter((b) => b.kind === 'runInBarn')).toHaveLength(4);
    expect(barns().filter((b) => b.kind === 'stallBarn')).toHaveLength(1);
    for (const b of barns()) {
      expect(Math.hypot(b.x - stableRules.at.x, b.z - stableRules.at.z)).toBeLessThan(60);
      const size = b.kind === 'runInBarn' ? stableRules.runIn : stableRules.stall;
      const heights = [-1, 1].flatMap((s) => [-1, 1].map((f) => world.terrain.heightAt(at(b, (s * size.width) / 2, (f * size.depth) / 2).x, at(b, (s * size.width) / 2, (f * size.depth) / 2).z)));
      expect(Math.min(...heights)).toBeGreaterThan(30);
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.7);
      expect(world.roadAt(b.x, b.z)).toBeFalsy();
      expect(world.buildingNear(b.x, b.z, 6)).toBe(false);
    }
  });

  it('has no tree or bush within 30 m of the middle of its yard', () => {
    const { yard } = world.stable!;
    const near = [...forest.within(yard.x - 40, yard.z - 40, yard.x + 40, yard.z + 40)].filter((t) => Math.hypot(t.x - yard.x, t.z - yard.z) < stableRules.clear);
    expect(near).toHaveLength(0);
  });

  it('lets you walk into each run-in from its open front, and stops you at its back wall', () => {
    for (const b of barns().filter((p) => p.kind === 'runInBarn')) {
      // In through the middle bay.
      for (let ahead = 3.6; ahead >= 0; ahead -= 0.2) expect(blocked(at(b, 0, ahead).x, at(b, 0, ahead).z), `${b.x} ${ahead}`).toBe(false);
      expect(blocked(at(b, 0, -2.6).x, at(b, 0, -2.6).z)).toBe(true);
    }
  });

  it('keeps the stalls, arrival and parking spot clear', () => {
    const s = world.stable!;
    for (const spot of s.stalls) expect(blocked(spot.x, spot.z, 0.6)).toBe(false);
    expect(blocked(s.arrival.x, s.arrival.z, 1)).toBe(false);
    expect(blocked(s.parking.x, s.parking.z, 2.4)).toBe(false);
    expect(world.roadAt(s.parking.x, s.parking.z)).toBeFalsy();
    const y = world.ground(s.parking.x, s.parking.z, 1e4).y;
    for (const dx of [-2, 2]) for (const dz of [-2, 2]) expect(Math.abs(world.ground(s.parking.x + dx, s.parking.z + dz, 1e4).y - y)).toBeLessThan(0.4);
  });
});

describe('grazing ground', () => {
  it("keeps every group's patch on the preserve's grass, clear of the freeway and the summit rack", () => {
    const ok = grazingGround(world, world.stable!);
    const freeway = world.edges.filter((e) => e.kind === Kind.Motorway).flatMap((e) => e.points);
    for (const p of world.stable!.paddocks) {
      expect(ok(p.x, p.z), p.name).toBe(true);
      // Most of each patch is good grass.
      let good = 0,
        all = 0;
      for (let dx = -p.range; dx <= p.range; dx += 5)
        for (let dz = -p.range; dz <= p.range; dz += 5) {
          if (Math.hypot(dx, dz) > p.range) continue;
          all++;
          const x = p.x + dx,
            z = p.z + dz;
          if (!ok(x, z)) continue;
          good++;
          expect(Math.hypot(x - stableRules.rack.x, z - stableRules.rack.z)).toBeGreaterThanOrEqual(stableRules.rack.keep);
          expect(Math.min(...freeway.map((f) => Math.hypot(f.x - x, f.z - z)))).toBeGreaterThan(30);
          expect(world.roadAt(x, z)).toBeFalsy();
        }
      expect(good / all, p.name).toBeGreaterThan(0.6);
    }
  });

  it('holds the herd for 3 minutes: on the grass, dry and grouped', () => {
    const herd = horseHerd(world)!;
    const ok = grazingGround(world, world.stable!);
    const { player } = otherPlayer('watcher', 2700, -330);
    const town = { time: 0, world, players: [player], vehicles: [], onRunway: () => false };
    for (let t = 0; t < 180; t += 1 / 30) {
      town.time = t;
      herd.step(1 / 30, town);
      if (Math.round(t * 30) % 90 !== 0) continue;
      for (const h of herd.horses) {
        expect(ok(h.x, h.z), `${h.name} at ${h.x.toFixed(0)} ${h.z.toFixed(0)} after ${t.toFixed(0)} s`).toBe(true);
        expect(world.terrain.heightAt(h.x, h.z)).toBeGreaterThan(1);
        const group = herd.horses.filter((o) => o.paddock === h.paddock);
        const mid = { x: group.reduce((s, o) => s + o.x, 0) / group.length, z: group.reduce((s, o) => s + o.z, 0) / group.length };
        expect(Math.hypot(h.x - mid.x, h.z - mid.z), h.name).toBeLessThan(30);
      }
    }
  }, 120_000);
});
