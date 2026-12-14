// Burnover flown in the simulation, on the real map (specs/63-fire-season.md#burnover).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Burnover, burnoverSites, firstSide, type BurnoverSite } from '../../src/gameplay/burnover';
import type { Stretch } from '../../src/gameplay/danger-close';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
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
const sites = burnoverSites(world, ground);

const turnBy = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** The quickest way from one place and heading to another turning no tighter than `r`: its length, and which way it turns first (1 right, −1 left, 0 straight on). Two turns with a straight between. */
function route(p: Point, a0: number, q: Point, a1: number, r: number) {
  const center = (c: Point, a: number, s: 1 | -1) => ({ x: c.x - Math.sin(a) * s * r, z: c.z + Math.cos(a) * s * r });
  let best = { length: Infinity, first: 0 };
  for (const s0 of [1, -1] as const)
    for (const s1 of [1, -1] as const) {
      const c0 = center(p, a0, s0),
        c1 = center(q, a1, s1);
      const d = Math.hypot(c1.x - c0.x, c1.z - c0.z);
      const line = Math.atan2(c1.z - c0.z, c1.x - c0.x);
      const cross = s0 !== s1;
      if (cross && d < 2 * r) continue;
      const a = cross ? line + s0 * Math.asin((2 * r) / d) : line;
      const t0 = turnBy((a - a0) * s0),
        t1 = turnBy((a1 - a) * s1);
      const length = r * (t0 + t1) + (cross ? Math.sqrt(d * d - 4 * r * r) : d);
      if (length < best.length) best = { length, first: t0 < 0.03 || t0 > 6.2 ? 0 : s0 };
    }
  return best;
}

/**
 * A simple pilot: flies the mouse aim to the open side and the end of it that are quickest to
 * line up for, `level` s of straight flight before it, 110 m over the line, holding the click
 * while the ring is green. `radius`: how wide it turns, m.
 */
function fly(site: BurnoverSite, { level, radius, speed }: { level: number; radius: number; speed: number }, from?: { left: number; mistakes: number }) {
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  game.flight = 'aim';
  const first = firstSide(site, { x: 3, z: 1 });
  const run = new Burnover(site, ground, new Fires(), first, () => {}, from);
  game.onRetardant = (x, z, r) => run.retardant(x, z, r);
  expect(game.startFlight('cargo', site.starts.find((s) => s.side === (from ? 'out' : first))!.pose)).toBe(true);
  const p = game.entry('cargo')!.physics as Plane;
  const h = (q: Point) => world.terrain.heightAt(q.x, q.z);
  type Pass = { line: Stretch; way: 1 | -1 };
  let pass: Pass | null = null;
  let on = false;
  let gone = false;
  const closedAt: number[] = [];
  const dt = 1 / 60;
  for (let t = 0; t < 330 && !run.ended && run.phase !== 'run' && (from || run.phase === 'box'); t += dt) {
    const b = p.body.position,
      v = p.body.velocity;
    const heading = Math.atan2(v.z, v.x);
    const ends = ({ line, way }: Pass) => {
      const dir = { x: line.dir.x * way, z: line.dir.z * way };
      const start = way > 0 ? line.from : line.to;
      return { dir, start, length: Math.hypot(line.to.x - line.from.x, line.to.z - line.from.z), gate: { x: start.x - dir.x * level * speed, z: start.z - dir.z * level * speed } };
    };
    const way = (q: Pass) => {
      const e = ends(q);
      return route(b, heading, e.gate, Math.atan2(e.dir.z, e.dir.x), radius);
    };
    if (!on) {
      const lines = run.phase === 'out' ? [site.out] : site.sides.filter((_, i) => !run.ring.closed[i]);
      const all = lines.flatMap((line) => ([1, -1] as const).map((w): Pass => ({ line, way: w })));
      const best = all.reduce((m, q) => (way(q).length < way(m).length ? q : m));
      // Made up its mind, it keeps to it until that side's done, or gone by.
      if (!pass || !lines.includes(pass.line) || gone) pass = best;
      gone = false;
    }
    const e = ends(pass!);
    const s = (b.x - e.start.x) * e.dir.x + (b.z - e.start.z) * e.dir.z;
    const aside = (b.z - e.start.z) * e.dir.x - (b.x - e.start.x) * e.dir.z;
    const off = Math.atan2(Math.sin(heading - Math.atan2(e.dir.z, e.dir.x)), Math.cos(heading - Math.atan2(e.dir.z, e.dir.x)));
    // Most of the way round the last turn, it just steers onto the line.
    if (!on && s < 0 && Math.abs(off) < 1.3 && aside * off <= 0 && Math.abs(aside) < radius * (1 - Math.cos(off)) + 120) on = true;
    if (on && s > e.length) (on = false), (gone = true);
    let to: number;
    if (on) to = Math.atan2(e.start.z + e.dir.z * (s + 350) - b.z, e.start.x + e.dir.x * (s + 350) - b.x);
    else to = heading + way(pass!).first * 0.6;
    game.aimYaw = Math.atan2(-Math.cos(to), -Math.sin(to));
    // Over the line, and never low over the ground ahead.
    let y = Math.max(h(pass!.line.from), h(pass!.line.to)) + 110;
    for (let d = 0; d < 900; d += 100) y = Math.max(y, h({ x: b.x + (v.x / 75) * d, z: b.z + (v.z / 75) * d }) + 90);
    game.aimPitch = Math.max(-0.2, Math.min(0.25, (y - b.y) / 350));
    const a = game.retardantAim();
    const before = run.ring.closed.filter(Boolean).length;
    const keys = new Set<string>();
    if (a && run.aimAt(a) === 'line') keys.add('Mouse0');
    if (p.airspeed < speed - 2) keys.add('KeyW');
    if (p.airspeed > speed + 2) keys.add('KeyS');
    game.step(dt, keys);
    run.step(dt, { x: b.x, z: b.z, vx: v.x, vz: v.z, aim: a }, { x: 0, z: 0 });
    if (p.crashed) return { closedAt, crashed: true, run };
    if (run.ring.closed.filter(Boolean).length > before) closedAt.push(Math.round(t));
  }
  return { closedAt, crashed: false, run };
}

/** Four hills spread over the map. */
const hills = [0, 1, 2, 3].map((k) => sites[Math.floor(((k + 0.5) * sites.length) / 4)]);
const pilot = { level: 7, radius: 620, speed: 65 };

it('slow, a simple pilot closes all four sides in time, on nearly every hill', () => {
  const flown = hills.map((s) => ({ name: s.name, ...fly(s, pilot) }));
  const told = flown.map((r) => `${r.name}: ${r.closedAt.join(' ')}${r.crashed ? ' crashed' : ''}, ${r.run.boxed?.left.toFixed(0) ?? 'none'} s left`).join('\n');
  expect(flown.filter((r) => r.crashed), told).toHaveLength(0);
  expect(flown.filter((r) => r.run.boxed).length, told).toBeGreaterThanOrEqual(3);
  // Tense, but not down to the last second.
  for (const r of flown) if (r.run.boxed) expect(r.run.boxed.left, told).toBeGreaterThan(10);
}, 300_000);

it('and from the checkpoint, opens the way out in time', () => {
  for (const s of hills.slice(0, 2)) {
    const { run, crashed } = fly(s, pilot, { left: 50, mistakes: 0 });
    expect(crashed).toBe(false);
    expect(run.phase, s.name).toBe('run');
  }
}, 120_000);
