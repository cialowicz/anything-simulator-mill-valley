// Hero Headquarters' site plan and its place on the map (specs/53-hero-headquarters.md#the-site).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heroHQBays, heroHQDriveway, heroHQFloor, heroHQFooting, heroHQLiftDoor, heroHQLegs, heroHQRules as r, heroHQSolid, inPodium, toSite } from '../../src/world/hero-hq-site';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const F = r.forecourt.y;
/** What stops a walker (0.35 m round, from knee to head) standing on the floor at (x, z). */
const walkerBlocked = (x: number, z: number, y: number) => heroHQSolid(x, z, 0.35, y + 0.3, y + 1.8) !== null;
/** What stops a car (1.1 m round, bumper to roof) on the floor at (x, z). */
const carBlocked = (x: number, z: number, y: number) => heroHQSolid(x, z, 1.1, y + 0.25, y + 1.6) !== null;

describe('the site plan', () => {
  it('puts the forecourt and garage level with the paved road end, 4.4 m under the lobby', () => {
    expect(r.site.plaza + F).toBeCloseTo(224.85, 1);
    expect(r.garage.floor).toBe(F);
    expect(heroHQFloor(-70, 5, F)?.y).toBe(F);
    expect(heroHQFloor(-30, 8, F)?.y).toBe(F);
    // Over the garage, from the lobby: the lobby's floor.
    expect(heroHQFloor(-30, 8, 0)?.y).toBe(0);
  });

  it('has 20 or more marked bays, an 8 m aisle and an 18 m turnaround, with 3.4 m overhead', () => {
    const bays = heroHQBays();
    expect(bays.length).toBeGreaterThanOrEqual(20);
    const g = r.garage;
    expect(g.aisle.z[1] - g.aisle.z[0]).toBeGreaterThanOrEqual(8);
    expect(Math.min(g.turnaround.x[1] - g.turnaround.x[0], g.z[1] - g.z[0])).toBeGreaterThanOrEqual(18);
    expect(g.ceiling - g.floor).toBeGreaterThanOrEqual(3.4);
    // Every bay is on the garage floor, out of the aisle and the turnaround, and clear for a car.
    for (const b of bays) {
      expect(heroHQFloor(b.x, b.z, F)?.y).toBe(F);
      expect(b.z < g.aisle.z[0] - 2 || b.z > g.aisle.z[1] + 2).toBe(true);
      expect(b.x).toBeLessThan(g.turnaround.x[0]);
      expect(heroHQSolid(b.x, b.z, 0.9, F + 0.25, F + 1.6)).toBeNull();
    }
    // The aisle, from the door to the turnaround, and the turnaround itself, are clear for a car.
    for (let x = r.podium.x[0] - 3; x <= g.turnaround.x[1] - 1.2; x += 0.5)
      for (let z = g.aisle.z[0] + 1.2; z <= g.aisle.z[1] - 1.2; z += 0.5) expect(carBlocked(x, z, F), `${x}, ${z}`).toBe(false);
    for (let x = g.turnaround.x[0] + 1.2; x <= g.turnaround.x[1] - 1.2; x += 1)
      for (let z = g.z[0] + 1.2; z <= g.z[1] - 1.2; z += 1) expect(carBlocked(x, z, F), `${x}, ${z}`).toBe(false);
  });

  it('pushes a car embedded in a lower step back toward the foot of the flight', () => {
    for (const stairs of [r.stair, r.steps]) {
      const x = stairs.x[0] + 1.75;
      const z = (stairs.z[0] + stairs.z[1]) / 2;
      const hit = heroHQSolid(x, z, 0.5, F + 0.2, F + 1.4);
      expect(hit?.nx).toBe(-1);
      expect(hit?.depth).toBeCloseTo(1.25);
    }
  });

  it("keeps cars out of the garage stair and off the entry steps, but lets people by", () => {
    const S = r.stair;
    const foot = { x: S.x[0] - 1, z: (S.z[0] + S.z[1]) / 2 };
    expect(carBlocked(foot.x, foot.z, F)).toBe(true);
    expect(carBlocked(foot.x, foot.z - 1, F) || carBlocked(foot.x, foot.z + 1, F)).toBe(true);
    expect(walkerBlocked(foot.x, foot.z + 0.85, F)).toBe(false);
    for (let z = r.steps.z[0] + 0.5; z <= r.steps.z[1] - 0.5; z += 0.25) expect(carBlocked(r.steps.x[0] - 0.6, z, F), `${z}`).toBe(true);
    expect(walkerBlocked(r.steps.x[0] - 0.6, r.steps.z[0] + 1, F)).toBe(false);
  });

  it('walks up the garage stair into the lobby, and up the entry steps through the doors', () => {
    const climb = (from: [number, number], to: [number, number], startY: number, endY: number) => {
      let y = startY;
      const steps = 200;
      for (let i = 0; i <= steps; i++) {
        const x = from[0] + ((to[0] - from[0]) * i) / steps,
          z = from[1] + ((to[1] - from[1]) * i) / steps;
        const g = heroHQFloor(x, z, y + 0.7);
        expect(g, `floor at ${x}, ${z}`).not.toBeNull();
        expect(g!.y - y, `step at ${x}, ${z}`).toBeLessThan(0.4);
        y = g!.y;
        expect(walkerBlocked(x, z, y), `blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
      }
      expect(y).toBeCloseTo(endY, 2);
    };
    const S = r.stair;
    const mid = (S.z[0] + S.z[1]) / 2;
    climb([S.x[0] - 2, mid + 0.85], [S.x[1] + 3, mid + 0.85], F, 0);
    const door = (r.podium.door.z[0] + r.podium.door.z[1]) / 2;
    climb([r.steps.x[0] - 3, door], [r.podium.x[0] + 6, door], F, 0);
  });

  it('keeps the express elevator in view from the front doors', () => {
    const [ex, , ez] = toSite([r.elevator.x, 0, r.elevator.z]);
    const door = { x: r.podium.x[0] + 1.5, z: (r.podium.door.z[0] + r.podium.door.z[1]) / 2 };
    // Its doors face back toward the front doors, with room to stand before them.
    const lift = heroHQLiftDoor();
    const back = { x: door.x - lift.x, z: door.z - lift.z };
    expect((back.x * lift.facing.x + back.z * lift.facing.z) / Math.hypot(back.x, back.z)).toBeGreaterThan(Math.cos(Math.PI / 6));
    expect(walkerBlocked(lift.stand.x, lift.stand.z, 0)).toBe(false);
    const d = Math.hypot(ex - door.x, ez - door.z);
    for (let t = 0; t <= 1; t += 0.01) {
      const x = door.x + (ex - door.x) * t,
        z = door.z + (ez - door.z) * t;
      if (Math.hypot(ex - x, ez - z) < r.elevator.radius + 0.2) break;
      expect(heroHQSolid(x, z, 0.05, 1.6, 1.8), `at ${(t * d).toFixed(1)} m`).toBeNull();
    }
    expect(d).toBeLessThan(60);
  });

  it('stops a camera under the lobby slab and the roof, but not in the open lobby or garage', () => {
    expect(heroHQSolid(-30, 8, 0.3, -0.8, -0.4)).toEqual({ nx: 0, nz: 0, depth: 0 });
    expect(heroHQSolid(-40, -10, 0.3, 10.2, 10.6)).toEqual({ nx: 0, nz: 0, depth: 0 });
    expect(heroHQSolid(-45, -10, 0.3, 4, 4.4)).toBeNull();
    expect(heroHQSolid(-30, 8, 0.3, -3, -2.6)).toBeNull();
  });

  it('keeps the shaft out of the garage but solid outside the podium and in the lobby', () => {
    expect(heroHQSolid(0, 8, 0.5, F + 0.3, F + 1.8)).toBeNull();
    expect(heroHQSolid(0, 0, 0.5, 0.3, 1.8)).not.toBeNull();
    // Its south corner stands out past the podium's south wall.
    const [sx, , sz] = toSite([-r.shaft.across + 2, 0, r.shaft.along[0] - 1]);
    expect(inPodium(sx, sz)).toBe(false);
    expect(heroHQSolid(sx, sz, 0.5, -10, -8)).not.toBeNull();
  });
});

// The map, as built with the headquarters' earthworks.
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson & { hq?: { x: number; z: number; plaza: number } };
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const terrain = (x: number, z: number) => world.terrain.heightAt(T.x + x, T.z + z) - T.plaza;
const local = (p: { x: number; z: number }) => ({ x: p.x - T.x, z: p.z - T.z });
const inRect = (p: { x: number; z: number }, x: readonly number[], z: readonly number[], pad = 0) => p.x >= x[0] - pad && p.x <= x[1] + pad && p.z >= z[0] - pad && p.z <= z[1] + pad;
const segmentDistance = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
};

describe('the headquarters on the map', () => {
  it('records the site', () => {
    expect(json.hq).toEqual({ x: T.x, z: T.z, plaza: T.plaza });
    expect(world.hq).toBeTruthy();
  });

  it('levels the forecourt just under its paving and cuts the podium under the garage floor', () => {
    // On the terrain grid's points (5 m apart; the podium's edges are on its lines), the forecourt's
    // short of the podium's wall.
    for (let x = r.forecourt.x[0]; x <= r.podium.x[0] - 5; x += 5)
      for (let z = r.forecourt.z[0]; z <= r.forecourt.z[1]; z += 5) {
        expect(terrain(x, z), `${x}, ${z}`).toBeLessThanOrEqual(F + 0.01);
        expect(terrain(x, z), `${x}, ${z}`).toBeGreaterThanOrEqual(F - 0.15);
      }
    for (let x = r.podium.x[0]; x <= r.podium.x[1]; x += 2.5)
      for (let z = r.podium.z[0]; z <= r.podium.z[1]; z += 2.5) expect(terrain(x, z), `${x}, ${z}`).toBeLessThanOrEqual(F - 0.5 + 0.02);
    // You stand on the forecourt and the garage floor, and the lobby above it.
    expect(world.ground(T.x - 70, T.z + 5, T.plaza + F + 1).y).toBeCloseTo(T.plaza + F, 2);
    expect(world.ground(T.x - 30, T.z + 8, T.plaza + F + 1).y).toBeCloseTo(T.plaza + F, 2);
    expect(world.ground(T.x - 30, T.z + 8, T.plaza + 1).y).toBeCloseTo(T.plaza, 2);
  });

  it('meets the paved road at the forecourt, level', () => {
    const road = world.edges.find((e) => e.name === 'Meadow Club Road' && e.kind !== 6 && e.points.some((p) => inRect(local(p), r.forecourt.x, r.forecourt.z, 2)));
    expect(road).toBeTruthy();
    const end = road!.points.map(local).reduce((a, b) => (b.x > a.x ? b : a));
    expect(world.ground(T.x + end.x - 3, T.z + end.z, 1e4).y).toBeCloseTo(T.plaza + F, 1);
  });

  it('ends the dirt track on its bench south of the tower, off the site', () => {
    const tracks = world.edges.filter((e) => e.kind === 6 && e.points.some((p) => Math.hypot(local(p).x, local(p).z) < 120));
    for (const e of tracks) for (const p of e.points) expect(inRect(local(p), [r.forecourt.x[0], r.podium.x[1]], r.forecourt.z, 3), `${e.name} at ${local(p).x}, ${local(p).z}`).toBe(false);
    const ends = tracks.flatMap((e) => [e.points[0], e.points[e.points.length - 1]].map(local));
    expect(ends.some((p) => Math.hypot(p.x - r.trackEnd[0], p.z - r.trackEnd[1]) < 6)).toBe(true);
  });

  it('leaves every building clear of the forecourt and podium', () => {
    for (const b of world.buildings)
      for (const p of b.ring) expect(inRect(local(p), [r.forecourt.x[0], r.podium.x[1] + 5], [r.podium.z[0] - 5, r.podium.z[1] + 5], 3)).toBe(false);
  });

  it('stands each footing clear of roads, paths and buildings, the legs reaching their ground', () => {
    const legs = heroHQLegs((x, z) => terrain(x, z));
    legs.forEach((leg, i) => expect(Math.hypot(leg.foot[0], leg.foot[2])).toBeCloseTo(r.legs.placements[i].out, 3));
    for (const leg of legs) {
      const f = { x: T.x + leg.foot[0], z: T.z + leg.foot[2] };
      const half = 7;
      for (const e of world.edges) {
        if (!e.points.some((p) => Math.abs(p.x - f.x) < 300 && Math.abs(p.z - f.z) < 300)) continue;
        const need = e.kind === 7 || e.kind === 8 ? 4 : 8;
        for (let i = 1; i < e.points.length; i++) expect(segmentDistance(f, e.points[i - 1], e.points[i]) - e.width / 2 - half, `${leg.bearing}° to ${e.name}`).toBeGreaterThanOrEqual(need - 0.5);
      }
      for (const b of world.buildings) {
        if (Math.abs(b.minX - f.x) > 300 || Math.abs(b.minZ - f.z) > 300) continue;
        for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) expect(segmentDistance(f, b.ring[j], b.ring[i]) - half, `${leg.bearing}° to a building`).toBeGreaterThanOrEqual(7.5);
      }
    }
  });

  it('sits each footing flush on its slope: no corner or edge above the ground', () => {
    const ground = (x: number, z: number) => terrain(x, z);
    for (const leg of heroHQLegs(ground)) {
      const f = heroHQFooting(leg.foot, ground);
      for (let i = -1; i <= 1; i += 0.1) for (let j = -1; j <= 1; j += 0.1) expect(f.bottom, `${leg.bearing}° footing`).toBeLessThanOrEqual(ground(f.x + i * f.half, f.z + j * f.half));
      expect(f.top - leg.foot[1]).toBeCloseTo(r.legs.plinth, 6);
    }
  });

  it('keeps town traffic off the paved road that dead-ends at the forecourt, and only that one', () => {
    const spur = world.edges.filter((e) => heroHQDriveway(e, T));
    expect(spur.map((e) => `${e.name} ${e.kind}`)).toEqual(['Meadow Club Road 4']);
    expect(world.edges.filter((e) => e.name === 'Fairfax-Bolinas Road').some((e) => heroHQDriveway(e, T))).toBe(false);
  });

  it('clears the scanned trees from the site and round each footing', () => {
    const legs = heroHQLegs((x, z) => terrain(x, z));
    const trees = world.trees!;
    expect(trees.count).toBeGreaterThan(0);
    for (let i = 0; i < trees.count; i++) {
      const p = local({ x: trees.x[i], z: trees.z[i] });
      if (Math.abs(p.x) > 250 || Math.abs(p.z) > 250) continue;
      expect(inRect(p, r.forecourt.x, r.forecourt.z) || inRect(p, [r.podium.x[0], r.podium.x[1] + 5], [r.podium.z[0] - 5, r.podium.z[1] + 5]), `tree at ${p.x}, ${p.z}`).toBe(false);
      for (const leg of legs) expect(Math.hypot(p.x - leg.foot[0], p.z - leg.foot[2]), `tree by the ${leg.bearing}° footing`).toBeGreaterThan(10);
    }
  });
});
