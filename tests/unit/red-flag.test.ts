// Red Flag Day (specs/63-fire-season.md#red-flag-day): where its six fires are, how each grows, and what a drop does.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Fires } from '../../src/gameplay/fires';
import { clearWay } from '../../src/gameplay/danger-close';
import { RedFlag, pickRedFlagSite, redFlagRules, redFlagSites, type Blaze } from '../../src/gameplay/red-flag';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = redFlagSites(world, ground);
const R = redFlagRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const breeze = { x: 5, z: 3 };

class Run {
  readonly fires = new Fires();
  readonly said: string[] = [];
  readonly game: RedFlag;
  time = 0;
  plane: { x: number; z: number; vx: number; vz: number } | null = null;
  constructor(readonly site = sites[0]) {
    this.game = new RedFlag(site, ground, this.fires, 7, (t) => this.said.push(t));
  }
  go(seconds: number, each?: () => void, dt = 0.1) {
    for (let t = 0; t < seconds - 1e-9 && !this.game.ended; t += dt) {
      this.time += dt;
      this.game.step(dt, this.plane, breeze);
      if (this.plane) (this.plane.x += this.plane.vx * dt), (this.plane.z += this.plane.vz * dt);
      each?.();
    }
  }
  /** A pass over a blaze, a burst every 8 m, `off` m to one side of its middle. */
  drop(b: Blaze, off = 0) {
    const { x, z } = b.fire!.extent();
    const { dir } = b.start.line;
    for (let d = -60; d <= 60; d += 8) this.game.retardant(x + dir.x * d - dir.z * off, z + dir.z * d + dir.x * off, 12);
  }
}

describe('where the fires are', () => {
  it('there are at least 10 places, each with six fires apart, in reach, named apart, on ground that burns, clear to fly and off from homes', () => {
    expect(sites.length).toBeGreaterThanOrEqual(10);
    for (const s of sites) {
      expect(s.fires).toHaveLength(6);
      expect(new Set(s.fires.map((f) => f.name)).size, s.fires.map((f) => f.name).join()).toBe(6);
      s.fires.forEach((f, i) => {
        expect(ground.burnable(f.x, f.z)).toBe(true);
        expect(nearHome(world, f.x, f.z, 149)).toBe(false);
        expect(f.homes).toBe(nearHome(world, f.x, f.z, R.near));
        expect(clearWay(world, ground, f.line.from, { x: -f.line.dir.x, z: -f.line.dir.z })).toBe(true);
        expect(clearWay(world, ground, f.line.to, f.line.dir)).toBe(true);
        for (const g of s.fires.slice(i + 1)) {
          expect(dist(f, g)).toBeGreaterThanOrEqual(R.apart);
          expect(dist(f, g)).toBeLessThan(2 * R.within + 1);
        }
      });
      const homes = s.fires.filter((f) => f.homes).length;
      expect(homes).toBeGreaterThan(0);
      expect(homes).toBeLessThanOrEqual(R.most);
      expect(s.fires.some((f) => f.fuel === 'grass')).toBe(true);
      expect(s.fires.some((f) => f.fuel !== 'grass')).toBe(true);
      expect(s.start.y - world.terrain.heightAt(s.start.x, s.start.z)).toBeGreaterThan(150);
    }
  });

  it('picks somewhere new while there is anywhere', () => {
    const one = pickRedFlagSite(world, ground, 0.3)!;
    const two = pickRedFlagSite(world, ground, 0.3, [one.fires[0]])!;
    expect(dist(one.fires[0], two.fires[0])).toBeGreaterThanOrEqual(R.apart);
  });
});

describe('the day', () => {
  it('three burn at first, then another at 40, 85 and 130 s, and Vega says what and where', () => {
    const r = new Run();
    const burning = () => r.game.blazes.filter((b) => b.state !== 'later').length;
    r.go(1);
    expect(burning()).toBe(3);
    for (const [at, n] of [[39, 3], [41, 4], [84, 4], [86, 5], [129, 5], [131, 6]]) {
      r.go(at - r.time);
      expect(burning(), `${at}`).toBe(n);
    }
    const calls = r.said.filter((t) => /New start!/.test(t));
    expect(calls).toHaveLength(3);
    calls.forEach((t, i) => expect(t).toContain(r.site.fires[3 + i].name));
    for (const t of calls) expect(t).toMatch(/Grass|Brush|Timber/);
    expect(r.said.some((t) => /homes/i.test(t))).toBe(true);
  });

  it('left alone each gets away in about its ground’s time, grass first, never within 30 m of a building, and it isn’t counted', () => {
    for (const site of [sites[0], sites[Math.floor(sites.length / 2)]]) {
      const r = new Run(site);
      const gone = new Map<Blaze, number>();
      r.go(600, () => {
        r.game.blazes.forEach((b) => {
          if (b.state === 'away' && !gone.has(b)) gone.set(b, r.time - R.calls[r.game.blazes.indexOf(b)]);
        });
      });
      expect(gone.size).toBe(6);
      for (const [b, t] of gone) expect(Math.abs(t / R.pace[b.start.fuel] - 1), `${b.start.name} ${b.start.fuel} ${t}`).toBeLessThan(0.15);
      for (const b of r.game.blazes) for (const c of b.fire!.cells()) expect(nearHome(world, c.x, c.z, 30)).toBe(false);
      expect(r.game.ended).toMatchObject({ won: false, stars: 0, out: 0 });
      expect(r.said.some((t) => /got away.*(houses are fine|ground crews)/.test(t))).toBe(true);
      expect(r.said.join(' ')).not.toMatch(/house.*(lost|burn)/i);
    }
  });

  it('one pass puts a young one out; an old one it only slows, and coated ground never catches', () => {
    const r = new Run();
    r.go(3);
    const young = r.game.blazes[0];
    r.drop(young);
    r.go(0.2);
    expect(young.state).toBe('out');
    expect(r.said.at(-1)).toMatch(new RegExp(`${young.start.name}'s out! Five to go`));
    const old = r.game.blazes[1];
    r.go(R.pace[old.start.fuel] * 0.75 - r.time);
    const n = old.fire!.burning.length;
    const left = r.game.left(old);
    r.drop(old, 14);
    expect(old.state).toBe('burning');
    expect(old.fire!.burning.length).toBeLessThan(n * 0.8);
    expect(r.game.left(old)).toBeGreaterThan(left + 10);
    const coated = old.fire!.cells().filter((c) => c.state === 'coated').map((c) => `${c.i},${c.j}`);
    expect(coated.length).toBeGreaterThan(0);
    r.go(15);
    const now = new Map(old.fire!.cells().map((c) => [`${c.i},${c.j}`, c.state]));
    for (const k of coated) expect(now.get(k)).toBe('coated');
    // Said once the tanker's gone by: how long it has now.
    expect(r.said.some((t) => t.includes(`slowed ${old.start.name} down`))).toBe(true);
  });

  it('all six out is 3 stars; one away by homes costs a star; one away with none near does not', () => {
    const play = (leave: (b: Blaze) => boolean) => {
      const r = new Run();
      const spared = r.game.blazes.find(leave);
      r.go(700, () => r.game.blazes.forEach((b) => b.state === 'burning' && b !== spared && r.drop(b)));
      return r.game.ended!;
    };
    expect(play(() => false)).toMatchObject({ won: true, stars: 3, out: 6 });
    expect(play((b) => !b.start.homes)).toMatchObject({ won: true, stars: 3, out: 5 });
    expect(play((b) => b.start.homes)).toMatchObject({ won: true, stars: 2, out: 5 });
  });
});

describe('choosing', () => {
  it('leads to whichever gets away soonest, then the one you roll out toward, and never one that’s out', () => {
    const r = new Run();
    r.go(1);
    const { game } = r;
    const soonest = [0, 1, 2].reduce((m, i) => (game.left(game.blazes[i]) < game.left(game.blazes[m]) ? i : m));
    expect(game.current).toBe(soonest);
    const other = [0, 1, 2].find((i) => i !== soonest)!;
    const to = game.blazes[other].start;
    const { dir } = to.line;
    r.plane = { x: to.x - dir.x * 2500, z: to.z - dir.z * 2500, vx: dir.x * 80, vz: dir.z * 80 };
    r.go(3);
    expect(game.current).toBe(other);
    expect(game.objective().text).toContain(` · ${to.name} · `);
    expect(game.objective().target).toMatchObject({ x: to.x, z: to.z });
    r.drop(game.blazes[other]);
    r.go(0.2);
    expect(game.current).not.toBe(other);
    expect(game.objective().text).toMatch(/^Red Flag Day 1 \/ 6 out/);
  });

  it('marks every fire called in, with its time, for the maps', () => {
    const r = new Run();
    r.go(1);
    const marks = r.game.objective().marks!;
    expect(marks).toHaveLength(3);
    for (const m of marks) expect(m.left).toMatch(/^\d:\d\d$/);
    r.drop(r.game.blazes[0]);
    r.go(0.2);
    expect(r.game.objective().marks![0]).toMatchObject({ state: 'out', left: '' });
  });

  it('the ring is green over flames, not beside them, and Vega calls the run in', () => {
    const r = new Run();
    r.go(1);
    const b = r.game.blazes[0];
    const { x, z } = b.fire!.extent();
    expect(r.game.aimAt({ x, z })).toBe('line');
    expect(r.game.aimAt({ x: x + 90, z })).toBe('off');
    const { dir } = b.start.line;
    const call = (off: number) => {
      const said: string[] = [];
      const game = new RedFlag(r.site, ground, new Fires(), 7, (t) => said.push(t));
      for (let d = -1500; d < 200; d += 8) game.step(0.1, { x: x + dir.x * (d - 100), z: z + dir.z * (d - 100), vx: dir.x * 80, vz: dir.z * 80, aim: { x: x + dir.x * d - dir.z * off, z: z + dir.z * d + dir.x * off } }, breeze);
      return said.join(' | ');
    };
    expect(call(0)).toMatch(/Lined up.*Ready… ready….*Drop, drop, drop!/);
    expect(call(60)).toMatch(/Come left, 200 feet/);
    expect(call(60)).not.toMatch(/Drop, drop/);
    expect(call(-60)).toMatch(/Come right, 200 feet/);
  });
});
