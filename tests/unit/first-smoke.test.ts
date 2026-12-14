// First Smoke (specs/63-fire-season.md#first-smoke): the smokes, the glass, the call, and the engine.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActivityHost } from '../../src/gameplay/activities';
import { activityMap } from '../../src/gameplay/activity-map';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { behindCabin, engineStart, FirstSmoke, inSight, postFor, smokes } from '../../src/gameplay/first-smoke';
import { Simulation } from '../../src/gameplay/simulation';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const map = activityMap(world, millValleyLayout(world));
const post = world.lookout!.arrival;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (p: Point) => Math.atan2(p.x - post.x, -(p.z - post.z));
const apart = (a: Point, b: Point) => Math.abs(Math.atan2(Math.sin(bearing(a) - bearing(b)), Math.cos(bearing(a) - bearing(b))));
const site = map.smokeSite(0.2, [])!;

class Watch {
  readonly said: string[] = [];
  readonly cuts: string[] = [];
  readonly drove: string[] = [];
  readonly fires = new Fires();
  readonly run: FirstSmoke;
  readonly host: ActivityHost;
  constructor(from?: { marked: boolean }) {
    this.run = new FirstSmoke(site, ground, this.fires, 3, (t) => void this.said.push(t), from);
    this.host = {
      mode: 'foot',
      active: { ...site.post, speed: 0 },
      binoculars: 0,
      aimRay: null,
      knockedOut: 0,
      cut: (t: string) => void this.cuts.push(t),
      startDrive: (id: string, at: Point) => {
        this.drove.push(id);
        Object.assign(this.host.active, at);
        return true;
      },
    } as unknown as ActivityHost;
  }
  step(seconds: number, dt = 0.05) {
    for (let t = 0; t < seconds - 1e-9 && !this.run.ended; t += dt) this.run.step(dt, null, { x: 2, z: 0 }, this.host);
  }
  /** Looks at `p`, `up` m over its ground and `off` radians to the side. */
  look(p: Point, up = 50, off = 0) {
    // From the cabin's side that faces it.
    const post = postFor(world.lookout!, p);
    const y = ground.height(post.x, post.z) + 1.7;
    const a = Math.atan2(p.x - post.x, -(p.z - post.z)) + off;
    const flat = dist(p, post);
    const rise = ground.height(p.x, p.z) + up - y;
    const n = Math.hypot(flat, rise);
    this.host.aimRay = { origin: { x: post.x, y, z: post.z }, dir: { x: (Math.sin(a) * flat) / n, y: rise / n, z: (-Math.cos(a) * flat) / n } };
  }
}

it('the hilltop: no trees within 45 m of the summit, to see all round', () => {
  const { summit } = world.lookout!;
  for (let i = 0; i < world.trees!.count; i++) expect(Math.hypot(world.trees!.x[i] - summit.x, world.trees!.z[i] - summit.z)).toBeGreaterThan(45);
});

it('the smokes: at least 8 that show over the hills, two others well apart from each, and a start down the road', () => {
  const all = smokes(world, ground, map.wildfires);
  expect(all.length).toBeGreaterThanOrEqual(8);
  const seen = new Set<string>();
  const done: Point[] = [];
  for (let k = 0; k < 8; k++) {
    const s = map.smokeSite(k / 8, done)!;
    expect(s).not.toBeNull();
    done.push(s.smoke);
    seen.add(`${s.smoke.x},${s.smoke.z}`);
    const three = [s.smoke, ...s.others];
    expect(three).toHaveLength(3);
    for (const p of three) {
      expect(inSight(ground, postFor(world.lookout!, p), p)).toBe(true);
      expect(dist(p, post)).toBeGreaterThan(1499);
      expect(dist(p, post)).toBeLessThan(3701);
      for (const q of three) if (p !== q) expect(apart(p, q)).toBeGreaterThanOrEqual((24.9 * Math.PI) / 180);
    }
    // No home near where it starts.
    expect(nearHome(world, s.smoke.x, s.smoke.z, 79)).toBe(false);
    expect(dist(s.engine, s.smoke)).toBeLessThan(701);
    expect(dist(engineStart(world, map.hollis, s.smoke)!, s.engine)).toBeLessThan(1);
  }
  expect(seen.size).toBeGreaterThanOrEqual(6);
});

describe('looking', () => {
  it('the gray one, held in the middle of the glass, is called in with its bearing', () => {
    const w = new Watch();
    w.look(site.smoke);
    // Not with the naked eye.
    w.step(3);
    expect(w.run.phase).toBe('look');
    w.host.binoculars = 6;
    w.step(1);
    expect(w.run.phase).toBe('look');
    w.step(0.5);
    expect(w.run.phase).toBe('called');
    const degrees = String(Math.round(((bearing(site.smoke) * 180) / Math.PI + 360) % 360)).padStart(3, '0');
    expect(w.said.at(-1)).toContain(`Smoke, bearing ${degrees}`);
    w.step(6);
    expect(w.run.phase).toBe('engine');
    expect(w.drove).toEqual(['wildland-engine']);
    expect(w.cuts).toEqual([`Ten minutes later · ${site.name}`]);
  });
  it('a white one is crossed off, and is nothing', () => {
    const w = new Watch();
    w.host.binoculars = 6;
    expect(w.run.scene()!.smoke.map((s) => s.kind)).toEqual(['gray', 'white', 'white']);
    w.look(site.others[0]);
    w.step(1.5);
    expect(w.said.at(-1)).toMatch(/Keep looking/);
    expect(w.run.crossed).toEqual([true, false]);
    expect(w.run.phase).toBe('look');
    expect(w.run.scene()!.smoke).toHaveLength(2);
  });
  it('off to the side, or sweeping past, finds nothing', () => {
    const w = new Watch();
    w.host.binoculars = 6;
    w.look(site.smoke, 50, 0.05);
    w.step(3);
    for (let i = 0; i < 6; i++) {
      w.look(site.smoke);
      w.step(0.8);
      w.look(site.smoke, 50, 0.3);
      w.step(0.2);
    }
    expect(w.run.phase).toBe('look');
  });
  it('not through the cabin', () => {
    const w = new Watch();
    w.host.binoculars = 6;
    w.look(site.smoke);
    const { summit } = world.lookout!;
    // The same look, from the far side.
    const o = w.host.aimRay!.origin;
    const far = { x: 2 * summit.x - o.x, z: 2 * summit.z - o.z };
    expect(behindCabin(site.cabin, o, site.smoke)).toBe(false);
    expect(behindCabin(site.cabin, far, site.smoke)).toBe(true);
    Object.assign(o, far);
    w.step(3);
    expect(w.run.phase).toBe('look');
  });
  it('a hint at 40 s, and the marker at 80 s', () => {
    const w = new Watch();
    w.step(39);
    expect(w.said).toHaveLength(1);
    w.step(2);
    expect(w.said.at(-1)).toMatch(/smell smoke, somewhere (north|south|east|west)/);
    expect(w.run.objective().target).toBeNull();
    w.step(40);
    expect(w.run.marked).toBe(true);
    expect(w.run.objective().target).toMatchObject({ x: site.smoke.x, z: site.smoke.z });
  });
  it('leaving the lookout, or being knocked out, ends it, not counted', () => {
    const away = new Watch();
    away.step(1);
    away.host.active.x += 200;
    away.step(1);
    expect(away.run.ended?.won).toBe(false);
    const out = new Watch();
    out.host.knockedOut = 3;
    out.step(1);
    expect(out.run.ended?.won).toBe(false);
  });
});

describe('the engine', () => {
  it('put out, it’s the wildfire’s stars, less one for the marker; burned out, it isn’t counted', () => {
    for (const [marked, stars] of [[false, 3], [true, 2]] as const) {
      const w = new Watch({ marked });
      w.step(0.1);
      expect(w.run.phase).toBe('engine');
      expect(w.run.checkpoint()).toEqual({ marked });
      expect(w.run.wildfires()).toHaveLength(1);
      expect(w.run.objective().text).toMatch(/Put it out · 5 patches burning/);
      w.fires.burning = [];
      w.step(0.1);
      expect(w.run.ended).toMatchObject({ won: true, stars });
    }
    const w = new Watch({ marked: false });
    w.step(0.1);
    w.run.fire!.lost = true;
    w.step(0.1);
    expect(w.run.ended).toMatchObject({ won: false, stars: 0 });
    expect(w.fires.burning.length).toBeGreaterThan(0);
    w.run.stop();
    expect(w.fires.burning).toHaveLength(0);
  });
  it('sets the engine down on its wheels, you at the wheel, at every start', () => {
    const layout = millValleyLayout(world);
    const game = new Simulation(world, layout);
    for (const p of smokes(world, ground, map.wildfires)) {
      const at = engineStart(world, map.hollis, p);
      if (!at) continue;
      expect(game.startDrive('wildland-engine', at)).toBe(true);
      expect(game.mode).toBe('wildland-engine');
      for (let t = 0; t < 2; t += 1 / 60) game.step(1 / 60, new Set());
      const b = game.entry('wildland-engine')!.physics.body;
      expect(dist(b.position, at)).toBeLessThan(6);
      expect(b.up.y).toBeGreaterThan(0.9);
    }
  });
});
