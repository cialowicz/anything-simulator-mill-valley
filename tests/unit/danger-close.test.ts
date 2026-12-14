// Danger Close (specs/63-fire-season.md#danger-close): where it can be on the real map, and the run itself.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPoints, crewNames, DangerClose, dangerCloseRules as R, dangerCloseSites, lineHeadings, offLine, pickDangerSite, standOff, type DangerSite, type Dropper } from '../../src/gameplay/danger-close';
import { Fires } from '../../src/gameplay/fires';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import type { WildGround } from '../../src/gameplay/wildfire';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

type Point = { x: number; z: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (p: Point, d: Point, s: number) => ({ x: p.x + d.x * s, z: p.z + d.z * s });

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = dangerCloseSites(world, ground);

describe('where Danger Close can be', () => {
  const h = (p: Point) => world.terrain.heightAt(p.x, p.z);

  it('has at least 15 places', () => {
    expect(sites.length).toBeGreaterThanOrEqual(15);
  });

  it('has three stretches of 220 m end to end, round the fire', () => {
    for (const s of sites) {
      expect(s.stretches).toHaveLength(3);
      s.stretches.forEach((q, i) => {
        expect(dist(q.from, q.to)).toBeCloseTo(R.length, 3);
        if (i) expect(dist(q.from, s.stretches[i - 1].to)).toBeLessThan(1e-6);
        expect(offLine(q, s.fire)).toBeGreaterThan(R.fire + R.gap - 1);
        // The crew's side is away from the fire.
        const m = at(q.from, q.dir, R.length / 2);
        expect(dist(at(m, q.out, 30), s.fire)).toBeGreaterThan(dist(m, s.fire));
      });
    }
  });

  it('is dry land, no building within 150 m of the line, the crew or the fire (no home ever burns)', () => {
    for (const s of sites) {
      const points = s.stretches.flatMap((q, i) => [...checkPoints(q), ...crewNames.map((_, n) => standOff(q, n, R.offsets[i]))]);
      for (let a = 0; a < 6.3; a += 0.4) points.push({ x: s.fire.x + Math.cos(a) * R.fire, z: s.fire.z + Math.sin(a) * R.fire });
      for (const p of points) {
        expect(nearHome(world, p.x, p.z, R.homes)).toBe(false);
        expect(h(p)).toBeGreaterThan(world.waterLevel);
      }
    }
  });

  it('is open in and out of each stretch, and starts you in the air in line with the first', () => {
    const t = world.terrain;
    for (const s of sites) {
      for (const q of s.stretches)
        for (let d = 50; d <= 1500; d += 50) {
          expect(h(at(q.from, q.dir, -d))).toBeLessThanOrEqual(h(q.from) + 15 + 0.12 * d);
          expect(h(at(q.to, q.dir, d))).toBeLessThanOrEqual(h(q.to) + 15 + 0.12 * d);
        }
      const { start } = s;
      const first = s.stretches[0];
      expect(start.x > t.minX && start.x < t.maxX && start.z > t.minZ && start.z < t.maxZ).toBe(true);
      expect(dist(start, first.from)).toBeCloseTo(4000, 0);
      expect(-Math.sin(start.yaw)).toBeCloseTo(first.dir.x, 5);
      expect(-Math.cos(start.yaw)).toBeCloseTo(first.dir.z, 5);
      expect(start.y).toBeLessThanOrEqual(h(first.from) + 350);
      for (let d = 0; d <= 4000; d += 50) expect(start.y).toBeGreaterThanOrEqual(h(at(first.from, first.dir, -d)) + 149);
    }
  });

  it('picks somewhere new each time', () => {
    const flown: Point[] = [];
    for (let i = 0; i < 5; i++) {
      const s = pickDangerSite(world, ground, 0.4, flown)!;
      for (const f of flown) expect(dist(f, s.fire)).toBeGreaterThanOrEqual(R.apart);
      flown.push(s.fire);
    }
  });
});

/** Flat ground that burns everywhere, with the line laid out as on the map. */
const flat: WildGround = { burnable: () => true, height: () => 0 };
const site: DangerSite = sites[0];
const still = { x: 0, z: 0 };

class Run {
  said: string[] = [];
  fires = new Fires();
  game = new DangerClose(site, flat, this.fires, 3, (t) => this.said.push(t));
  plane: Dropper = { ...site.start, vx: 0, vz: 0 };
  go(seconds: number, dt = 0.1) {
    for (let t = 0; t < seconds && !this.game.ended; t += dt) {
      this.game.step(dt, this.plane, still);
      this.fires.step(dt);
    }
  }
  /** Puts the tanker `d` m short of the stretch's middle, flying along it. */
  short(d: number) {
    const s = this.game.stretch;
    this.plane = { ...at(s.from, s.dir, R.length / 2 - d), vx: s.dir.x * 80, vz: s.dir.z * 80 };
  }
  /** Until the line's clear, the tanker waiting `d` m off. */
  wait(d = 3000, longest = 120) {
    this.short(d);
    for (let t = 0; t < longest && !this.game.cleared; t += 0.5) this.go(0.5);
    expect(this.game.cleared).toBe(true);
  }
  /** Flies down the stretch dropping over the share `from`–`to` of it, `aside` m off toward the crew, then on past; `back`, from its blue end. */
  pass(from = 0, to = 1, aside = 0, back = false) {
    const s = this.game.stretch;
    const drop = this.game.drop;
    for (let d = -1500; d < R.length + 1500; d += 8) {
      const way = back ? -1 : 1;
      const here = at(s.from, s.dir, back ? R.length - d : d);
      this.plane = { ...here, vx: s.dir.x * 80 * way, vz: s.dir.z * 80 * way };
      if (d >= from * R.length && d <= to * R.length && this.game.drop === drop) {
        const p = at(here, s.out, aside);
        this.game.retardant(p.x, p.z, 12);
      }
      this.go(0.1);
    }
    this.short(3000);
    this.go(5);
  }
  /** Pike's trip back for her saw: run in, hear it, and go by. */
  goAround() {
    this.short(1000);
    this.go(6);
    expect(this.game.cleared).toBe(false);
    this.short(-200);
    this.go(1);
    this.short(-1500);
    this.go(1);
    this.wait();
  }
}

describe('the talk-in (specs/63-fire-season.md#danger-close)', () => {
  /** Flies in along the stretch (the other way with `heading` −1) `aside` m to the right of it, the drop landing 90 m ahead; what Teo says, with how far along the line the drop would land. */
  const flyIn = (aside: number, heading = 1) => {
    const r = new Run();
    r.wait();
    r.said.length = 0;
    const s = r.game.stretch;
    const right = { x: -s.dir.z * heading, z: s.dir.x * heading };
    const heard: { text: string; at: number }[] = [];
    for (let d = -1500; d < 400; d += 8) {
      const p = at(at(s.from, s.dir, heading > 0 ? d : R.length - d), right, aside);
      const v = { x: s.dir.x * 80 * heading, z: s.dir.z * 80 * heading };
      r.plane = { ...p, vx: v.x, vz: v.z, aim: at(p, s.dir, 90 * heading) };
      const n = r.said.length;
      r.go(0.1, 0.1);
      for (const text of r.said.slice(n)) heard.push({ text, at: d + 90 });
    }
    return heard;
  };

  it('lined up, says so, then ready, then drop as the ring reaches the line, then stop at its end', () => {
    const heard = flyIn(0);
    expect(heard.map((h) => h.text)).toEqual(['📻 Teo: Lined up. Hold it there.', '📻 Teo: Ready… ready…', '📻 Teo: Drop, drop, drop!', "📻 Teo: That's the end! Let go!"]);
    const [, ready, drop, stop] = heard.map((h) => h.at);
    expect(ready).toBeLessThan(-100);
    // Half a second early, for your finger.
    expect(drop).toBeGreaterThan(-60);
    expect(drop).toBeLessThan(0);
    expect(stop).toBeGreaterThan(R.length - 45);
    expect(stop).toBeLessThan(R.length + 10);
  });

  it('off to one side, says which way and how far, and never drop from too far off', () => {
    expect(flyIn(60)[0].text).toBe('📻 Teo: Come left, 200 feet.');
    expect(flyIn(-60)[0].text).toBe('📻 Teo: Come right, 200 feet.');
    expect(flyIn(60).some((h) => /Drop/.test(h.text))).toBe(false);
  });

  it('is the same from the other end, blue smoke to orange', () => {
    expect(flyIn(0, -1)).toEqual(flyIn(0, 1));
    expect(flyIn(60, -1)[0].text).toBe('📻 Teo: Come left, 200 feet.');
    expect(flyIn(-60, -1)[0].text).toBe('📻 Teo: Come right, 200 feet.');
  });

  it('gives both headings, to the nearest 5°, when they’re clear and for the next stretch', () => {
    // North is −z, east +x.
    const s = (x: number, z: number) => ({ dir: { x, z } });
    expect(lineHeadings(s(0, -1))).toEqual([0, 180]);
    expect(lineHeadings(s(1, 0))).toEqual([90, 270]);
    expect(lineHeadings(s(-1, 0))).toEqual([270, 90]);
    const r = new Run();
    r.wait();
    const name = (i: number) => lineHeadings(site.stretches[i]).map((h) => String((Math.round(h / 5) * 5) % 360 || 360).padStart(3, '0')).join(' or ');
    expect(r.said.at(-1)).toContain(`Heading ${name(0)}, between the smokes`);
    expect(r.game.objective().text).toBe(`Danger Close 1 / 3 · CLEARED, fly ${name(0)}`);
    expect(r.game.objective().headings).toEqual(lineHeadings(site.stretches[0]));
    r.pass();
    expect(r.said.join(' ')).toContain(`Next one's heading ${name(1)}`);
  });
});

describe('the crew (specs/63-fire-season.md#danger-close)', () => {
  it('works on the line till you come, then stands 70 m clear of it on the side away from the fire', () => {
    const r = new Run();
    r.plane = { ...at(site.stretches[0].from, site.stretches[0].dir, -9000), vx: 0, vz: 0 };
    r.go(5);
    expect(r.game.crew.map((c) => c.name)).toEqual([...crewNames]);
    expect(r.game.cleared).toBe(false);
    for (const c of r.game.crew) expect(offLine(site.stretches[0], c)).toBeLessThan(1);
    expect(r.game.objective().text).toMatch(/Danger Close 1 \/ 3 · HOLD, crew on the line/);
    r.wait();
    for (const c of r.game.crew) {
      expect(offLine(site.stretches[0], c)).toBeGreaterThanOrEqual(67);
      expect(dist(c, site.fire)).toBeGreaterThan(R.away);
    }
    expect(r.said.join(' ')).toMatch(/📻 Teo: .*Hold your drop.*📻 Teo: Line's clear/);
    expect(r.game.objective().text).toMatch(/CLEARED, fly \d{3} or \d{3}$/);
  });

  it('on the second drop Pike goes back for her saw once, and you go around', () => {
    const r = new Run();
    r.wait();
    r.pass();
    expect(r.game.drop).toBe(1);
    r.wait();
    for (const c of r.game.crew) expect(offLine(r.game.stretch, c)).toBeGreaterThanOrEqual(42);
    r.goAround();
    expect(r.said.filter((t) => /Go around!.*Pike/.test(t))).toHaveLength(1);
    // Cleared again, and she stays clear this time.
    r.short(1000);
    r.go(6);
    expect(r.game.cleared).toBe(true);
    r.pass();
    expect(r.game.drop).toBe(2);
    r.wait();
    const near = Math.min(...r.game.crew.map((c) => offLine(r.game.stretch, c)));
    expect(near).toBeGreaterThanOrEqual(27);
    expect(near).toBeLessThan(32);
  });
});

describe('dropping (specs/63-fire-season.md#danger-close)', () => {
  const won = (r: Run, shares: [number, number][]) => {
    for (const [i, [a, b]] of shares.entries()) {
      r.wait();
      if (i === 1) r.goAround();
      r.pass(a, b);
    }
  };

  it('right along each stretch once cleared wins 3 stars with nobody hit', () => {
    const r = new Run();
    won(r, [[0, 1], [0, 1], [0, 1]]);
    expect(r.game.ended).toMatchObject({ won: true, stars: 3, mistakes: 0, why: 'done' });
    expect(r.game.ended!.share).toBeGreaterThanOrEqual(0.9);
    expect(r.game.crew.some((c) => c.painted)).toBe(false);
  });

  it('counts the same flown from the blue smoke to the orange', () => {
    const r = new Run();
    r.wait();
    r.pass(0, 1, 0, true);
    expect(r.game.coat[0].filter(Boolean).length).toBeGreaterThanOrEqual(r.game.coat[0].length * 0.9);
    expect(r.game.drop).toBe(1);
  });

  it('marks the end of the line you’re nearer, changing only once you’re past it', () => {
    const r = new Run();
    const s = site.stretches[0];
    r.short(3000);
    r.go(0.1);
    expect(r.game.objective().target).toMatchObject({ ...s.from, label: 'Orange smoke' });
    r.short(-50);
    r.go(0.1);
    expect(r.game.objective().target.label).toBe('Orange smoke');
    r.short(-400);
    r.go(0.1);
    expect(r.game.objective().target).toMatchObject({ ...s.to, label: 'Blue smoke' });
  });

  it('wide of the line, Teo says so, how far and which side as you flew it, and it isn’t a pass', () => {
    const out = new Run();
    const s = site.stretches[0];
    // Which side of you the crew's is, flying from orange to blue.
    const right = -s.out.x * s.dir.z + s.out.z * s.dir.x > 0;
    out.wait();
    for (let i = 0; i < 4; i++) out.pass(0, 1, -30);
    expect(out.game.coat[0].some(Boolean)).toBe(false);
    expect(out.game.drop).toBe(0);
    const wide = out.said.filter((t) => /wide/.test(t));
    expect(wide[0]).toBe(`📻 Teo: That went wide, 100 feet ${right ? 'left' : 'right'} of the line. Put it between the smokes.`);
    expect(wide).toHaveLength(4);
    const back = new Run();
    back.wait();
    back.pass(0, 1, -30, true);
    expect(back.said.join(' ')).toContain(`100 feet ${right ? 'right' : 'left'} of the line`);
  });

  it('retardant that runs on past a finished stretch isn’t a poor pass at the next', () => {
    const r = new Run();
    r.wait();
    // Over its far end, the last of the drop still coming down.
    r.short(-R.length / 2);
    r.go(0.1);
    for (const p of checkPoints(site.stretches[0])) r.game.retardant(p.x, p.z, 12);
    expect(r.game.drop).toBe(1);
    const p = at(site.stretches[1].from, site.stretches[1].dir, 5);
    r.game.retardant(p.x, p.z, 12);
    r.short(-1500);
    r.go(6);
    r.short(3000);
    r.go(20);
    expect(r.said.join(' ')).not.toMatch(/thin/);
  });

  it('the ring says what a drop now would do: land on the line, on the crew, or neither', () => {
    const r = new Run();
    const s = site.stretches[0];
    const mid = at(s.from, s.dir, R.length / 2);
    r.plane = { ...at(s.from, s.dir, -9000), vx: 0, vz: 0 };
    r.go(1);
    // They're still on it.
    expect(r.game.aimAt(mid)).toBe('crew');
    r.wait();
    expect(r.game.aimAt(mid)).toBe('line');
    expect(r.game.aimAt(at(mid, s.out, -30))).toBe('off');
    expect(r.game.aimAt(at(s.from, s.dir, -40))).toBe('off');
    expect(r.game.aimAt(r.game.crew[3])).toBe('crew');
  });

  it('half a stretch gets you sent round again, and filling it in finishes it', () => {
    const r = new Run();
    r.wait();
    r.pass(0, 0.3);
    expect(r.game.drop).toBe(0);
    expect(r.said.join(' ')).toMatch(/That's thin.*Come around/);
    r.pass(0.35, 1);
    expect(r.game.drop).toBe(1);
  });

  it('after three thin passes they work with it, and under 40% in all doesn’t count', () => {
    const r = new Run();
    for (let i = 0; i < 3; i++) {
      r.wait();
      if (i === 1) r.goAround();
      for (let k = 0; k < 3; k++) {
        expect(r.game.drop).toBe(i);
        r.pass(0, 0.1);
      }
    }
    expect(r.game.ended).toMatchObject({ won: false, why: 'thin' });
  });

  it('on the crew knocks them down, paints them and costs one star however many it hit; they get up', () => {
    const r = new Run();
    r.wait();
    r.pass(0, 1, 70);
    expect(r.game.mistakes).toBe(1);
    const hit = r.game.crew.filter((c) => c.painted);
    expect(hit.length).toBeGreaterThan(1);
    expect(r.said.some((t) => /You just painted/.test(t))).toBe(true);
    expect(hit.every((c) => c.down === 0)).toBe(true);
    r.pass();
    r.wait();
    r.goAround();
    r.pass();
    r.wait();
    r.pass();
    expect(r.game.ended).toMatchObject({ won: true, stars: 2, mistakes: 1 });
  });

  it('on the crew three times ends it, not counted', () => {
    const r = new Run();
    r.wait();
    for (let k = 0; k < 3; k++) {
      r.pass(0.3, 0.7, 70);
      r.go(8);
    }
    expect(r.game.ended).toMatchObject({ won: false, why: 'hit', mistakes: 3 });
    expect(r.said.at(-1)).toMatch(/Get that tanker out of my sky/);
  });
});

describe('its fire', () => {
  it('left for 10 minutes still burns, never near the line or the crew', () => {
    const r = new Run();
    r.plane = { ...at(site.stretches[0].from, site.stretches[0].dir, -9000), vx: 0, vz: 0 };
    for (let t = 0; t < 600; t += 0.5) {
      r.game.step(0.5, r.plane, { x: site.stretches[1].out.x * 10, z: site.stretches[1].out.z * 10 });
      r.fires.step(0.5);
    }
    const f = r.game.fire;
    expect(f.burning.length).toBeGreaterThan(9);
    expect(f.done).toBe(false);
    for (const c of f.cells()) {
      expect(dist(c, site.fire)).toBeLessThanOrEqual(R.fire);
      for (const s of site.stretches) expect(offLine(s, c)).toBeGreaterThanOrEqual(R.gap);
      for (const p of r.game.crew) expect(dist(c, p)).toBeGreaterThanOrEqual(R.gap);
    }
    r.game.stop();
    expect(r.fires.burning).toHaveLength(0);
  });
});
