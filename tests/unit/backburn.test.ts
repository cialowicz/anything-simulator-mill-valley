// Backburn (specs/63-fire-season.md#backburn): the roads, the torch, the two fires meeting, the sparks, and walking it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActivityHost } from '../../src/gameplay/activities';
import { Backburn, backburnRules, burnLines, pickBurnLine } from '../../src/gameplay/backburn';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const all = burnLines(world, ground);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const N = backburnRules.line.length / backburnRules.line.every + 1;

/** Someone on the road, as far as a run needs. */
class Walk {
  readonly said: string[] = [];
  host: ActivityHost;
  run: Backburn;
  constructor(
    readonly line = all[0],
    seed = 3,
  ) {
    this.run = new Backburn(line, ground, new Fires(), seed, (t) => void this.said.push(t));
    const { x, z, yaw } = this.run.start;
    this.host = { mode: 'foot', time: 0, helpless: false, car: null, plane: null, active: { x, z, yaw, speed: 0 }, toolOn: false, message: () => {}, placeVehicle: () => false } as ActivityHost;
  }
  step(seconds: number, dt = 0.1) {
    for (let t = 0; t < seconds - 1e-9 && !this.run.ended; t += dt) this.run.step(dt, null, { x: 2, z: 0 }, this.host);
  }
  /** Walks to `p`, at `pace` m/s. */
  go(p: Point, pace = 4.2, dt = 0.1) {
    const a = this.host.active;
    for (let n = 0; n < 6000 && dist(a, p) > 0.4 && !this.run.ended; n++) {
      const d = dist(a, p),
        k = Math.min(1, (pace * dt) / d);
      a.x += (p.x - a.x) * k;
      a.z += (p.z - a.z) * k;
      this.run.step(dt, null, { x: 2, z: 0 }, this.host);
    }
  }
  /** The length of the road, going back for each spark that's yours when `tidy`. */
  walk(tidy: boolean, pace = 4.2) {
    for (const p of this.line.pieces) {
      this.go(p, pace);
      const s = tidy && this.run.sparks.find((s) => s.mine && !s.out);
      if (!s) continue;
      this.go(s, 7.5);
      this.step(3);
      this.go(p, 7.5);
    }
    // A moment more for the last of it.
    if (pace < 5) this.step(0.5);
  }
}

describe('the roads', () => {
  it('there are at least 8, 256 m long, gentle, off from homes, with ground that burns down one side', () => {
    expect(all.length).toBeGreaterThanOrEqual(8);
    for (const { pieces, name } of all) {
      expect(name).toBeTruthy();
      expect(pieces).toHaveLength(N);
      const [a, b] = [pieces[0], pieces.at(-1)!];
      expect(Math.abs(ground.height(a.x, a.z) - ground.height(b.x, b.z))).toBeLessThanOrEqual(52);
      let burns = 0;
      for (const p of pieces) {
        expect(nearHome(world, p.x, p.z, 149)).toBe(false);
        if (ground.burnable(p.x + p.out.x * 40, p.z + p.out.z * 40)) burns++;
      }
      expect(burns).toBeGreaterThan(N * 0.7);
    }
  });

  it('picks somewhere new while there is anywhere', () => {
    const one = pickBurnLine(world, ground, 0.5)!;
    expect(pickBurnLine(world, ground, 0.5, [one.pieces[0]])).not.toBe(one);
  });
});

describe('the torch', () => {
  it('walked with it on, every panel lights, the two fires meet and the road holds', () => {
    for (const line of all) {
      const w = new Walk(line);
      expect(w.host.tool).toBeUndefined();
      w.host.toolOn = true;
      w.walk(true);
      expect(w.host.tool).toBe('torch');
      expect(w.run.done, line.name).toBe(N);
      // Nobody waits about for the end.
      const from = w.said.length;
      w.step(60);
      expect(w.run.ended, line.name).toMatchObject({ won: true, stars: 3 });
      expect(w.said.slice(from).join()).not.toMatch(/gap/);
      // Not a patch burned on the safe side but sparks.
      const sparks = new Set(w.run.sparks.map((s) => s.key));
      for (const c of w.run.fire.cells()) {
        if (sparks.has(`${c.i},${c.j}`)) continue;
        const p = line.pieces.reduce((m, q) => (dist(q, c) < dist(m, c) ? q : m));
        expect((c.x - p.x) * p.out.x + (c.z - p.z) * p.out.z).toBeGreaterThan(0);
      }
      w.run.stop(w.host);
      expect(w.host.tool).toBeNull();
      expect(w.run.fire.burning).toHaveLength(0);
    }
  }, 60_000);

  it('run, it leaves gaps; off, it lights nothing', () => {
    const run = new Walk();
    run.host.toolOn = true;
    run.walk(false, 7.5);
    expect(run.run.done).toBeLessThan(N * 0.8);
    const off = new Walk();
    off.walk(false);
    expect(off.run.done).toBe(0);
  });

  it('says how long until the fire’s at the first grass not lit', () => {
    const w = new Walk();
    w.step(5);
    expect(w.run.objective().text).toBe(`Backburn · 0 / ${N} lit · fire’s here in 0:43`);
    expect(w.run.scene().panels).toHaveLength(N);
    w.host.toolOn = true;
    w.step(3);
    expect(w.run.done).toBeGreaterThan(0);
    expect(w.run.scene().panels.length).toBe(N - w.run.done);
    expect(w.run.objective().target).toMatchObject({ label: 'Light here' });
  });

  it('never lit, the fire’s at the road and over it: not counted, and the houses are fine', () => {
    const w = new Walk();
    w.step(200);
    expect(w.run.ended).toMatchObject({ won: false, stars: 0 });
    expect(w.run.ended!.said).toMatch(/engines have the houses/);
  });

  it('a gap or two the crew holds, at the cost of a star', () => {
    const w = new Walk();
    w.host.toolOn = true;
    const { pieces } = w.line;
    for (let i = 0; i < pieces.length; i++) {
      // Skips the last of it.
      w.host.toolOn = i < N - 2;
      if (i < N - 2) w.go(pieces[i]);
      const s = w.run.sparks.find((s) => s.mine && !s.out);
      if (!s) continue;
      w.go(s, 7.5);
      w.step(3);
      w.go(pieces[Math.min(i, N - 3)], 7.5);
    }
    w.host.toolOn = false;
    for (let t = 0; t < 200 && !w.run.ended; t++) {
      const s = w.run.sparks.find((s) => s.mine && !s.out);
      if (s) w.go(s, 7.5);
      w.step(1);
    }
    expect(w.run.gaps.filter(Boolean).length).toBeGreaterThan(0);
    expect(w.run.ended).toMatchObject({ won: true, stars: 2 });
    expect(w.run.ended!.said).toMatch(/held by the crew/);
  });
});

describe('the sparks', () => {
  it('every other one is yours; the crew puts out the rest, and one left too long costs a star, once', () => {
    const w = new Walk();
    w.host.toolOn = true;
    w.walk(false);
    const mine = w.run.sparks.filter((s) => s.mine),
      theirs = w.run.sparks.filter((s) => !s.mine);
    expect(mine.length).toBeGreaterThan(0);
    expect(theirs.length).toBeGreaterThan(0);
    for (let t = 0; t < 200 && !w.run.ended; t++) w.step(1);
    expect(theirs.every((s) => s.out && !s.big)).toBe(true);
    expect(mine.some((s) => s.big)).toBe(true);
    expect(w.run.ended).toMatchObject({ won: true, stars: 2 });
    expect(w.run.ended!.said).toMatch(/got away/);
  });

  it('beside one for 2.5 s, it’s out', () => {
    const w = new Walk();
    w.host.toolOn = true;
    for (const p of w.line.pieces) {
      w.go(p);
      if (w.run.sparks.length) break;
    }
    const [s] = w.run.sparks;
    expect(s.mine).toBe(true);
    expect(w.run.objective().marks).toHaveLength(1);
    w.go({ x: s.x + 1, z: s.z }, 7.5);
    w.step(1);
    expect(s.out).toBe(false);
    w.step(2);
    expect(s.out).toBe(true);
    expect(w.run.objective().marks).toHaveLength(0);
  });
});

it('wandering off or being knocked out ends it, not counted', () => {
  const w = new Walk();
  w.go({ x: w.line.pieces[0].x + 300, z: w.line.pieces[0].z }, 20);
  expect(w.run.ended).toMatchObject({ won: false });
  const k = new Walk();
  k.host.knockedOut = 2;
  k.step(0.2);
  expect(k.run.ended).toMatchObject({ won: false });
});

it('walked in the simulation: the click drips fire instead of throwing punches, and the whole road lights', () => {
  const line = all[1];
  const game = new Simulation(world, millValleyLayout(world));
  game.resume();
  const host = game as unknown as ActivityHost;
  const run = new Backburn(line, ground, new Fires(), 3, () => {});
  game.placeWalker(run.start);
  run.step(0, null, game.wind, host);
  const dt = 1 / 60;
  const keys = new Set(['KeyW', 'Mouse0']);
  for (let i = 0, t = 0; t < 140 && i < line.pieces.length; t += dt) {
    const p = line.pieces[i];
    if (dist(game.walker, p) < 1.2) i++;
    // Stands at the end of it a moment.
    if (i >= line.pieces.length - 1 && run.done === N - 1) keys.delete('KeyW');
    if (run.done === N) break;
    game.walker.yaw = Math.atan2(-(p.x - game.walker.x), -(p.z - game.walker.z));
    game.step(dt, keys);
    run.step(dt, null, game.wind, host);
  }
  expect(game.tool).toBe('torch');
  expect(game.swings).toHaveLength(0);
  expect(run.done).toBe(N);
  expect(run.gaps.some(Boolean)).toBe(false);
  run.stop(host);
  expect(game.tool).toBeNull();
}, 60_000);

it('always comes to an end, however late you start or whatever you leave', () => {
  const ends: string[] = [];
  for (const line of all)
    for (const lag of [0, 15, 25, 35])
      for (const tidy of [true, false]) {
        const w = new Walk(line, 5 + lag);
        w.host.toolOn = true;
        w.step(lag);
        w.walk(tidy);
        w.step(240);
        expect(w.run.ended, `${line.name}, ${lag} s late`).not.toBeNull();
        if (tidy) ends.push(`${lag} ${line.name} ${w.run.ended!.stars} ${w.run.gaps.filter(Boolean).length} ${w.run.sparks.length}`);
      }
  // On time and tidy it's 3 stars everywhere; there's time to spare for someone slower, but not for ever.
  expect(ends.filter((e) => e.startsWith('0 ')).map((e) => e.split(' ').at(-3))).toEqual(all.map(() => '3'));
  expect(ends.filter((e) => e.startsWith('15 ') && !/ 0 \d+ \d+$/.test(e)).length, ends.join('\n')).toBeGreaterThan(all.length * 0.7);
}, 120_000);
