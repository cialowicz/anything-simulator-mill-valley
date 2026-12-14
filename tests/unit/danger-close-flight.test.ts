// Danger Close flown in the simulation, on the real map (specs/63-fire-season.md#danger-close).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { checkPoints, DangerClose, dangerCloseSites } from '../../src/gameplay/danger-close';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { wildGround } from '../../src/gameplay/wildfire-map';
import { Plane } from '../../src/physics/plane';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = dangerCloseSites(world, ground);
const h = (p: { x: number; z: number }) => world.terrain.heightAt(p.x, p.z);

it('starts you in the air, flying on hands off toward the line', () => {
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  for (const site of [sites[0], sites[Math.floor(sites.length / 2)], sites[sites.length - 1]]) {
    expect(game.startFlight('cargo', site.start)).toBe(true);
    const p = game.entry('cargo')!.physics as Plane;
    // Wings level, whatever the hillside below (an air start once took its tilt, and turned away).
    expect(p.body.up.y).toBeGreaterThan(0.999);
    expect(Math.abs(Math.sin(p.body.yaw - site.start.yaw))).toBeLessThan(0.001);
    for (let t = 0; t < 35; t += 1 / 60) game.step(1 / 60, new Set());
    expect(p.crashed).toBe(false);
    expect(p.airborne).toBe(true);
    const first = site.stretches[0];
    // Coming up on the start of the line, near enough in line with it to steer the rest.
    const b = p.body.position;
    const along = (b.x - first.from.x) * first.dir.x + (b.z - first.from.z) * first.dir.z;
    const aside = Math.abs((b.x - first.from.x) * first.dir.z - (b.z - first.from.z) * first.dir.x);
    expect(along).toBeGreaterThan(-2200);
    expect(along).toBeLessThan(0);
    expect(aside).toBeLessThan(150);
    expect(b.y).toBeGreaterThan(h(first.from) + 50);
  }
}, 60_000);

it('flown straight along a stretch, 60–150 m over it, the ring from end to end coats it', () => {
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  const shares: number[] = [];
  for (const site of sites.slice(0, 8)) {
    const s = site.stretches[0];
    const run = new DangerClose(site, ground, new Fires(), 1, () => {});
    game.onRetardant = (x, z, r) => run.retardant(x, z, r);
    const back = 500;
    const top = Math.max(...checkPoints(s).map(h));
    game.startFlight('cargo', { x: s.from.x - s.dir.x * back, z: s.from.z - s.dir.z * back, y: top + 90, yaw: site.start.yaw, speed: 75 });
    for (let t = 0; t < 16; t += 1 / 60) {
      const a = game.retardantAim();
      const k = a ? (a.x - s.from.x) * s.dir.x + (a.z - s.from.z) * s.dir.z : -1;
      game.step(1 / 60, new Set(k >= -5 && k <= 225 ? ['Mouse0'] : []));
    }
    shares.push(run.share(0));
  }
  expect(shares.map((s) => Number(s.toFixed(2))).filter((s) => s < 0.6), shares.join(" ")).toEqual([]);
}, 60_000);
