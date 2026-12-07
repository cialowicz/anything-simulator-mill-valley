import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { obstacleContact } from '../../src/physics/world';
import { ObstacleGrid } from '../../src/world/solids';
import { parseMap, type MapJson } from '../../src/world/map';
import { beamYaw, lighthouseLayout, lighthouseMesh, lighthouseObstacles, lighthouseRules } from '../../src/world/lighthouse';
import { hold, testGame } from './helpers';
import { readTerrain } from './map-files';

// A pad 24 m round at (0, 0), 40 m up on a plateau; the sea lies west, past x = -60.
const pad = { name: 'Test Light', x: 0, z: 0, y: 40, radius: 24 };
const ground = (x: number) => (x < -60 ? -5 : 40);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('a lighthouse on its pad', () => {
  const layout = lighthouseLayout(pad, (x) => ground(x));

  it('stands the tower on the seaward side and the cottage on the landward side, both on the pad', () => {
    expect(dist(layout.tower, pad)).toBeCloseTo(lighthouseRules.towerOffset, 0);
    expect(layout.tower.x).toBeLessThan(-lighthouseRules.towerOffset * 0.9);
    expect(layout.cottage.x).toBeGreaterThan(0);
    for (const corner of layout.cottage.corners) expect(dist(corner, pad), 'cottage on the pad').toBeLessThan(pad.radius);
    expect(dist(layout.tower, pad) + lighthouseRules.towerBase / 2).toBeLessThan(pad.radius);
    // Room to walk between them.
    for (const corner of layout.cottage.corners) expect(dist(corner, layout.tower)).toBeGreaterThan(lighthouseRules.towerBase / 2 + 3);
    expect(layout.base).toBe(pad.y);
  });

  it('is solid: someone on foot goes round the tower, not through it, and the cottage stands in the way', () => {
    const grid = new ObstacleGrid(lighthouseObstacles(layout));
    const { tower, cottage } = layout;
    expect(grid.near(tower.x, tower.z, 0.4).some((o) => obstacleContact(o, tower.x, tower.z, 0.4))).toBe(true);
    expect(grid.near(cottage.x, cottage.z, 0.4).some((o) => obstacleContact(o, cottage.x, cottage.z, 0.4))).toBe(true);
    // Walking at the tower from 10 m east of it, on the flat test ground.
    const game = testGame({ obstacles: (x, z, r) => grid.near(x, z, r) });
    game.resume();
    // Forward is (−sin yaw, −cos yaw): yaw π/2 walks west, at the tower.
    Object.assign(game.walker, { x: tower.x + 10, z: tower.z, yaw: Math.PI / 2 });
    // It slides round the round tower, never into it.
    for (let t = 0; t < 6; t += 0.1) {
      hold(game, ['KeyW'], 0.1);
      expect(dist(game.walker, tower)).toBeGreaterThan(lighthouseRules.towerBase / 2);
    }
  });

  it('is drawn: a white tower 16 m to its lantern, a cottage, all under 3,000 triangles', () => {
    const mesh = lighthouseMesh(layout);
    const ys: number[] = [];
    for (let i = 1; i < mesh.positions.length; i += 3) ys.push(mesh.positions[i]);
    expect(Math.max(...ys) - pad.y).toBeGreaterThan(lighthouseRules.towerHeight);
    expect(Math.max(...ys) - pad.y).toBeLessThan(lighthouseRules.towerHeight + 6);
    expect(mesh.positions.length / 9).toBeLessThan(3000);
  });

  it('sweeps its beam round once every 10 s', () => {
    expect(beamYaw(0)).toBeCloseTo(0);
    expect(beamYaw(2.5)).toBeCloseTo(Math.PI / 2);
    expect(Math.cos(beamYaw(10))).toBeCloseTo(1);
  });
});

describe('Duxbury Point Light on the map', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

  it('stands its tower over the sea side of the bluff', () => {
    const light = world.lighthouse!;
    expect(light.name).toBe('Duxbury Point Light');
    const layout = lighthouseLayout(light, (x, z) => world.terrain.heightAt(x, z));
    // 60 m on from the tower, away from the pad's middle, is the sea or the cliff down to it.
    const u = { x: (layout.tower.x - light.x) / lighthouseRules.towerOffset, z: (layout.tower.z - light.z) / lighthouseRules.towerOffset };
    expect(world.terrain.heightAt(layout.tower.x + u.x * 60, layout.tower.z + u.z * 60)).toBeLessThan(light.y - 15);
    // Neither stands on Lighthouse Road.
    for (const p of [layout.tower, layout.cottage, ...layout.cottage.corners]) expect(world.roadAt(p.x, p.z), `${p.x}, ${p.z}`).toBeFalsy();
  });
});
