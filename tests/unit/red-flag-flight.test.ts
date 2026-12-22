// Red Flag Day flown in the simulation, on the real map (specs/63-fire-season.md#red-flag-day).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { RedFlag, redFlagSites, type RedFlagSite } from '../../src/gameplay/red-flag';
import { Simulation } from '../../src/gameplay/simulation';
import { wildGround } from '../../src/gameplay/wildfire-map';
import type { Plane } from '../../src/physics/plane';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

type Point = { x: number; z: number };
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = redFlagSites(world, ground);
const breeze = { x: 5, z: 3 };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

type Choice = 'called' | 'wise';

/**
 * A pilot who flies straight at a fire from wherever they are, and on until it's outside their turning circle.
 * Which next: as they were `called`, or `wise`ly the most worth saving that they can reach in time.
 * Returns the way to turn, rad, each time it's asked.
 */
function pilot(run: RedFlag, choice: Choice) {
  let target = 0;
  return ( b: Point, heading: number) => {
    const burning = run.blazes.flatMap((z, i) => (z.state === 'burning' ? [i] : []));
    const turnTo = (q: Point) => Math.atan2(Math.sin(Math.atan2(q.z - b.z, q.x - b.x) - heading), Math.cos(Math.atan2(q.z - b.z, q.x - b.x) - heading));
    /** Roughly how long to get there: round the turn, and straight on. */
    const eta = (i: number) => dist(b, run.blazes[i].start) / 78 + Math.abs(turnTo(run.blazes[i].start)) * 9;
    const worth = (i: number) => run.left(run.blazes[i]) / (run.blazes[i].start.homes ? 1.6 : 1) + eta(i);
    if (burning.length) {
      const inTime = burning.filter((i) => eta(i) < run.left(run.blazes[i]));
      target = choice === 'called' ? burning[0] : (inTime.length ? inTime : burning).reduce((m, i) => (worth(i) < worth(m) ? i : m));
    }
    const at = run.blazes[target].fire?.extent() ?? run.blazes[target].start;
    // Inside the circle she'd turn in, she'd go round and round it: straight on, then.
    const turn = turnTo(at);
    const side = heading + (Math.sign(turn) * Math.PI) / 2;
    const middle = { x: b.x + Math.cos(side) * 1070, z: b.z + Math.sin(side) * 1070 };
    return { turn: Math.abs(turn) > 0.3 && dist(middle, at) < 1000 ? 0 : turn, at };
  };
}

it('in the simulation, from the start, a simple pilot has the first fire out in a pass or two, and never hits the ground', () => {
  for (const site of [sites[5], sites[Math.floor(sites.length / 2)]]) {
    const game = new Simulation(world, millValleyLayout(world));
    game.resume();
    game.flight = 'aim';
    const run = new RedFlag(site, ground, new Fires(), 7, () => {});
    game.onRetardant = (x, z, r) => run.retardant(x, z, r);
    expect(game.startFlight('cargo', site.start)).toBe(true);
    const p = game.entry('cargo')!.physics as Plane;
    const h = (x: number, z: number) => world.terrain.heightAt(x, z);
    const fly = pilot(run, 'called');
    const dt = 1 / 60;
    let t = 0;
    for (; t < 150 && run.blazes[0].state !== 'out'; t += dt) {
      const b = p.body.position,
        v = p.body.velocity;
      const heading = Math.atan2(v.z, v.x);
      const { turn, at } = fly(b, heading);
      const to = heading + Math.max(-0.6, Math.min(0.6, turn * 1.4));
      game.aimYaw = Math.atan2(-Math.cos(to), -Math.sin(to));
      let y = dist(b, at) < 1500 ? h(at.x, at.z) + 110 : 0;
      for (let k = 0; k < 1600; k += 100) y = Math.max(y, h(b.x + (v.x / 78) * k, b.z + (v.z / 78) * k) + 100);
      game.aimPitch = Math.max(-0.2, Math.min(0.3, (y - b.y) / 350));
      const aim = game.retardantAim();
      const keys = new Set<string>();
      if (aim && run.aimAt(aim) === 'line') keys.add('Mouse0');
      if (p.airspeed < 76) keys.add('KeyW');
      if (p.airspeed > 80) keys.add('KeyS');
      game.step(dt, keys);
      run.step(dt, { x: b.x, z: b.z, vx: v.x, vz: v.z, aim }, breeze);
      expect(p.crashed).toBe(false);
    }
    expect(run.blazes[0].state, `${site.fires[0].name} ${t}`).toBe('out');
  }
}, 120_000);

/** The whole day with the tanker as a point: 78 m/s, turning as fast as she does banked 30°, dropping 100 m ahead. */
function day(site: RedFlagSite, choice: Choice) {
  const run = new RedFlag(site, ground, new Fires(), 7, () => {});
  const fly = pilot(run, choice);
  const b = { x: site.start.x, z: site.start.z };
  let heading = Math.atan2(-Math.cos(site.start.yaw), -Math.sin(site.start.yaw));
  const dt = 0.1;
  let t = 0;
  for (; t < 900 && !run.ended; t += dt) {
    const { turn } = fly(b, heading);
    heading += Math.max(-0.073 * dt, Math.min(0.073 * dt, turn));
    const vx = Math.cos(heading) * 78,
      vz = Math.sin(heading) * 78;
    b.x += vx * dt;
    b.z += vz * dt;
    const aim = { x: b.x + Math.cos(heading) * 100, z: b.z + Math.sin(heading) * 100 };
    if (run.aimAt(aim) === 'line') run.retardant(aim.x, aim.z, 12);
    run.step(dt, { ...b, vx, vz, aim }, breeze);
  }
  return { t: Math.round(t), out: run.ended?.out ?? -1, stars: run.ended?.stars ?? -1 };
}

// Every site, not a sample: which ones there are shifts with any change to the map, and a sample of 15 swings between
// 25% and 67% of places worth 2 stars on the same mission. Over 160 picks it's 41%, with 1 in 7 flown out past 900 s
// by this simple pilot (December 2026, before and after the rally stages' roads were levelled).
it('all day, choosing well beats taking them as they come, and is worth 2 stars at a good share of places', () => {
  const flown = sites.map((s) => ({ name: s.fires[0].name, called: day(s, 'called'), wise: day(s, 'wise') }));
  const told = flown.map((r) => `${r.name}: called ${JSON.stringify(r.called)}, wise ${JSON.stringify(r.wise)}`).join('\n');
  const total = (k: 'called' | 'wise') => flown.reduce((n, r) => n + r[k].stars, 0);
  const share = (of: (r: (typeof flown)[number]) => boolean) => flown.filter(of).length / flown.length;
  expect(share((r) => r.called.t < 900 && r.wise.t < 900), told).toBeGreaterThan(0.75);
  expect(total('wise'), told).toBeGreaterThan(1.2 * total('called'));
  expect(share((r) => r.wise.stars >= 2), told).toBeGreaterThan(0.3);
}, 120_000);
