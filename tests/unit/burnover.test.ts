// Burnover (specs/63-fire-season.md#burnover): what counts as closed in, and where it can be on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Burnover, burnoverRules as B, burnoverSites, Enclosure, firstSide, pickBurnoverSite, type BurnoverSite, type Side } from '../../src/gameplay/burnover';
import { dangerCloseRules as R, type Dropper } from '../../src/gameplay/danger-close';
import { Fires } from '../../src/gameplay/fires';
import type { WildGround } from '../../src/gameplay/wildfire';
import { nearHome, wildGround } from '../../src/gameplay/wildfire-map';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

type Point = { x: number; z: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (p: Point, d: Point, s: number) => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const rad = Math.PI / 180;
const crew = { x: 1000, z: -500 };
/** The way `deg` on the compass, as a unit vector (north −z, east +x). */
const way = (deg: number) => ({ x: Math.sin(deg * rad), z: -Math.cos(deg * rad) });
/** A box's corner directions: northeast, southeast, southwest, northwest. */
const corners = [45, 135, 225, 315];

/** Lays retardant `length` m long, its middle `off` m from the crew toward `toward`°, turned `turn`° from square across. */
function lay(e: Enclosure, toward: number, off: number, length: number, turn = 0) {
  const mid = at(crew, way(toward), off);
  const along = way(toward + 90 + turn);
  for (let d = -length / 2; d <= length / 2; d += 7) {
    const p = at(mid, along, d);
    e.coat(p.x, p.z, 12);
  }
}

describe('closing the crew in (specs/63-fire-season.md#burnover)', () => {
  it('a square round them closes all four sides, one at a time', () => {
    const e = new Enclosure(crew, corners);
    expect(e.closed).toEqual([false, false, false, false]);
    // Sides run clockwise from the first corner: east, south, west, north.
    [90, 180, 270, 0].forEach((toward, i) => {
      expect(e.all).toBe(false);
      lay(e, toward, 110, 200);
      expect(e.closed[i]).toBe(true);
    });
    expect(e.all).toBe(true);
  });

  it('any angle, distance or pieces will do', () => {
    const turned = new Enclosure(crew, corners);
    for (const [k, toward] of [90, 180, 270, 0].entries()) lay(turned, toward, 110 + k * 12, 260, 25);
    expect(turned.all).toBe(true);
    const triangle = new Enclosure(crew, corners);
    for (const toward of [0, 120, 240]) lay(triangle, toward, 90, 350);
    expect(triangle.all).toBe(true);
    const ragged = new Enclosure(crew, corners);
    for (let b = 0; b < 360; b += 4) {
      const p = at(crew, way(b), 80 + ((b * 7) % 110));
      ragged.coat(p.x, p.z, 12);
    }
    expect(ragged.all).toBe(true);
  });

  it('three sides won’t do, nor too far out, nor right on top of them', () => {
    const three = new Enclosure(crew, corners);
    for (const toward of [90, 180, 270]) lay(three, toward, 110, 200);
    expect(three.closed).toEqual([true, true, true, false]);
    const far = new Enclosure(crew, corners);
    for (const toward of [0, 90, 180, 270]) lay(far, toward, 245, 480);
    expect(far.closed.some(Boolean)).toBe(false);
    const close = new Enclosure(crew, corners);
    for (const toward of [0, 90, 180, 270]) lay(close, toward, 25, 50);
    expect(close.closed.some(Boolean)).toBe(false);
  });

  it('knows whether a drop would close anything still open', () => {
    const e = new Enclosure(crew, corners);
    const north = at(crew, way(0), 100);
    expect(e.useful(north)).toBe(true);
    expect(e.useful(at(crew, way(0), 260))).toBe(false);
    expect(e.useful(at(crew, way(0), 20))).toBe(false);
    lay(e, 0, 110, 200);
    expect(e.useful(north)).toBe(false);
  });
});

const bearingTo = (a: Point, b: Point) => ((Math.atan2(b.x - a.x, a.z - b.z) / rad) + 360) % 360;
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const ground = wildGround(world);
const sites = burnoverSites(world, ground);

describe('where Burnover can be', () => {
  const h = (p: Point) => world.terrain.heightAt(p.x, p.z);

  it('has at least 12 places, no building within 400 m of the crew', () => {
    expect(sites.length, `${sites.length}: ${sites.map((s) => s.name).join(', ')}`).toBeGreaterThanOrEqual(12);
    for (const s of sites) expect(nearHome(world, s.crew.x, s.crew.z, 400)).toBe(false);
  });

  it('flying the four suggested sides closes them in, and the shapes vary', () => {
    const shapes = new Set<string>();
    for (const s of sites) {
      expect(s.sides).toHaveLength(4);
      const e = new Enclosure(s.crew, s.corners);
      s.sides.forEach((q: Side, i: number) => {
        expect(q.off).toBeGreaterThanOrEqual(80);
        expect(q.off).toBeLessThanOrEqual(150);
        expect(dist(q.from, s.crew)).toBeLessThanOrEqual(B.far);
        const length = dist(q.from, q.to);
        for (let d = 0; d <= length; d += 7) {
          const p = at(q.from, q.dir, d);
          e.coat(p.x, p.z, 12);
        }
        expect(e.closed[i]).toBe(true);
      });
      expect(e.all).toBe(true);
      shapes.add(s.sides.map((q) => `${Math.round(q.off)}:${Math.round(dist(q.from, q.to))}`).join());
    }
    expect(shapes.size).toBeGreaterThan(sites.length / 2);
  });

  it('every side is clear to fly, both ways', () => {
    for (const s of sites)
      for (const q of [...s.sides, s.out])
        for (let d = 50; d <= R.approach; d += 50) {
          expect(h(at(q.from, q.dir, -d))).toBeLessThanOrEqual(h(q.from) + R.bump + R.grade * d);
          expect(h(at(q.to, q.dir, d))).toBeLessThanOrEqual(h(q.to) + R.bump + R.grade * d);
        }
  });

  it('leaves room to turn: no ground within 1,500 m is much higher, and the Viewtower is well off', () => {
    for (const s of sites) expect(dist(s.crew, world.hq!)).toBeGreaterThan(2000);
    for (const s of sites) for (let a = 0; a < 360; a += 7) for (let r = 250; r <= 1500; r += 125) expect(h(at(s.crew, way(a), r))).toBeLessThan(h(s.crew) + 150);
  });

  it('has a way out from beside the crew to past the flames, and starts in the air in line with a side and with that', () => {
    for (const s of sites) {
      expect(dist(s.out.from, s.crew)).toBeLessThan(B.near);
      expect(dist(s.out.to, s.crew)).toBeGreaterThan(B.far);
      expect(s.starts.some((q) => q.side === 'out')).toBe(true);
      expect(s.starts.some((q) => q.side !== 'out')).toBe(true);
      for (const { side, pose } of s.starts) {
        const q = side === 'out' ? s.out : s.sides[side];
        const way = { x: -Math.sin(pose.yaw), z: -Math.cos(pose.yaw) };
        expect(Math.abs(way.x * q.dir.x + way.z * q.dir.z)).toBeCloseTo(1, 5);
        for (let d = 0; d <= B.start.back; d += 50) expect(pose.y).toBeGreaterThanOrEqual(h(at(pose, way, d)) + B.start.clear - 1);
      }
    }
  });

  it('comes in from the worst side, upwind, and goes somewhere new each time', () => {
    const s = sites.find((q) => new Set(q.starts.map((x) => x.side)).size === 5)!;
    for (const i of [0, 1, 2, 3]) {
      const o = s.sides[i].out;
      expect(firstSide(s, { x: -o.x * 5, z: -o.z * 5 })).toBe(i);
    }
    const flown: Point[] = [];
    for (let i = 0; i < 5; i++) {
      const p = pickBurnoverSite(world, ground, 0.4, flown)!;
      for (const f of flown) expect(dist(f, p.crew)).toBeGreaterThanOrEqual(B.apart);
      flown.push(p.crew);
    }
  });
});

/** Flat ground that burns everywhere, with the sides laid out as on the map. */
const flat: WildGround = { burnable: () => true, height: () => 0 };

class Run {
  said: string[] = [];
  fires = new Fires();
  game: Burnover;
  plane: Dropper;
  constructor(
    readonly site: BurnoverSite,
    first = 0,
    from?: { left: number; mistakes: number },
  ) {
    // Circling near them, so the clock's running.
    this.plane = { ...at(site.crew, { x: 0, z: 1 }, 600), vx: 65, vz: 0 };
    this.game = new Burnover(site, flat, this.fires, first, (t) => this.said.push(t), from);
  }
  go(seconds: number, dt = 0.1) {
    for (let t = 0; t < seconds && !this.game.ended; t += dt) {
      this.game.step(dt, this.plane, { x: 0, z: 0 });
      this.fires.step(dt);
    }
  }
  /** Drops along a line from `a` to `b`, in no time. */
  drop(a: Point, b: Point) {
    const d = dist(a, b);
    for (let k = 0; k <= d; k += 7) {
      const p = at(a, { x: (b.x - a.x) / d, z: (b.z - a.z) / d }, k);
      this.game.retardant(p.x, p.z, 12);
    }
  }
  side(i: number) {
    this.drop(this.site.sides[i].from, this.site.sides[i].to);
    this.go(0.2);
  }
  /** Flying along a side from its start, the drop landing `lead` m short of it, `aside` m to the right. */
  fly(i: number, lead: number, aside = 0) {
    const s = this.site.sides[i];
    const p = at(at(s.from, s.dir, -lead), { x: -s.dir.z, z: s.dir.x }, aside);
    this.plane = { ...at(p, s.dir, -90), vx: s.dir.x * 75, vz: s.dir.z * 75, aim: p };
  }
  box() {
    for (const i of [0, 1, 2, 3]) this.side(i);
  }
  path() {
    this.drop(this.site.out.from, this.site.out.to);
    this.go(0.2);
  }
}

describe('a run of Burnover', () => {
  const site = sites[0];

  it('starts with four minutes, the fire all round, and the worst side named with both headings', () => {
    const r = new Run(site, 2);
    r.go(0.2);
    expect(r.game.objective().text).toMatch(/^Burnover 0 \/ 4 closed · 4:00 · \w+ side, try \d{3} or \d{3}$/);
    expect(r.game.current).toBe(2);
    expect(r.said[0]).toMatch(/side's the worst! Try \d{3} or \d{3}/);
    // Flames on every quarter, none near them.
    for (const c of [0, 90, 180, 270]) expect(r.fires.burning.some((p) => Math.abs(((bearingTo(site.crew, p) - c + 540) % 360) - 180) < 30)).toBe(true);
    expect(Math.min(...r.fires.burning.map((p) => dist(p, site.crew)))).toBeGreaterThan(230);
  });

  it('the big column of smoke stands downwind past a corner, clear of the crew and of flying every side', () => {
    for (const s of sites)
      for (const wind of [{ x: 4, z: 0 }, { x: -3, z: 3 }, { x: 0, z: 0 }]) {
        const c = new Run(s).game.column(wind);
        expect(dist(c, s.crew)).toBeGreaterThan(450);
        for (const q of s.sides) expect(Math.abs((c.x - q.from.x) * q.dir.z - (c.z - q.from.z) * q.dir.x), s.name).toBeGreaterThan(100);
      }
  });

  it('a shift in the wind leaves the foot of the big column where it was', () => {
    const { game } = new Run(site);
    const first = { ...game.column({ x: 6, z: 0 }) };
    expect(game.column({ x: -6, z: 2 })).toEqual(first);
  });

  it('the clock, and the flames, wait till you get there, or your first drop lands', () => {
    const r = new Run(site);
    r.plane = { ...at(site.crew, { x: 0, z: 1 }, 2000), vx: 0, vz: -65 };
    r.go(20);
    expect(r.game.left).toBe(B.clock);
    r.plane = { ...at(site.crew, { x: 0, z: 1 }, 650), vx: 0, vz: -65 };
    r.go(5);
    expect(r.game.left).toBeCloseTo(B.clock - 5, 0);
    const d = new Run(site);
    d.plane = { ...at(site.crew, { x: 0, z: 1 }, 2000), vx: 0, vz: -65 };
    d.side(0);
    d.go(5);
    expect(d.game.left).toBeLessThan(B.clock - 4);
  });

  it('the flames creep in, quickest on the worst side, and never too many to draw', () => {
    const r = new Run(site);
    let last = Infinity;
    for (let t = 0; t < 4; t++) {
      r.go(50);
      const near = Math.min(...r.fires.burning.map((p) => dist(p, site.crew)));
      expect(near).toBeLessThan(last);
      expect(r.fires.burning.length).toBeLessThanOrEqual(B.flames);
      last = near;
    }
    const along = (p: Point) => (p.x - site.crew.x) * site.sides[0].out.x + (p.z - site.crew.z) * site.sides[0].out.z;
    const reach = (w: 1 | -1) => Math.min(...r.fires.burning.filter((p) => along(p) * w > 0.9 * dist(p, site.crew)).map((p) => dist(p, site.crew)));
    expect(reach(1)).toBeLessThan(reach(-1));
  });

  it('closing all four, in any order, stops the clock at the checkpoint; then the way out brings all eight out', () => {
    const r = new Run(site);
    r.go(60);
    for (const [n, i] of [2, 0, 3].entries()) {
      r.side(i);
      expect(r.game.objective().text).toContain(`${n + 1} / 4 closed`);
      expect(r.game.phase).toBe('box');
    }
    r.side(1);
    expect(r.game.phase).toBe('out');
    expect(r.game.boxed!.left).toBeCloseTo(B.clock - 60, -0.5);
    expect(r.said.join(' ')).toContain("That's all the way round!");
    expect(r.game.objective().text).toMatch(/^Burnover · The way out · 1:(30|29) · Fly \d{3} or \d{3}( · \d+%)?$/);
    r.path();
    expect(r.game.phase).toBe('run');
    r.go(60);
    expect(r.game.ended).toMatchObject({ won: true, stars: 3, mistakes: 0 });
    for (const c of r.game.crew) expect(dist(c, site.crew)).toBeGreaterThan(140);
  });

  it('retardant holds the flames, and drops inside them throw them back to it', () => {
    const r = new Run(site);
    r.go(200);
    r.box();
    r.go(20);
    const q = site.sides[0];
    const toward = r.fires.burning.filter((p) => (p.x - site.crew.x) * q.out.x + (p.z - site.crew.z) * q.out.z > 0.9 * dist(p, site.crew));
    expect(toward.length).toBeGreaterThan(0);
    for (const p of toward) expect(dist(p, site.crew)).toBeGreaterThan(q.off);
  });

  it('out of time, they take shelter: nobody hurt, and not counted', () => {
    const r = new Run(site);
    r.go(B.clock + 1);
    expect(r.game.phase).toBe('shelter');
    expect(r.said.join(' ')).toMatch(/Two minutes.*One minute.*Thirty seconds.*Shelters! Shelters!/);
    r.go(10);
    expect(r.game.ended).toMatchObject({ won: false, stars: 0, why: 'late' });
    expect(Math.min(...r.fires.burning.map((p) => dist(p, site.crew)))).toBeGreaterThan(35);
    const late = new Run(site);
    late.box();
    late.go(B.path + 10);
    expect(late.game.ended).toMatchObject({ won: false, why: 'late' });
  });

  it('starts again from the checkpoint, boxed in, with what it was worth', () => {
    const r = new Run(site, 0, { left: 30, mistakes: 1 });
    r.go(0.2);
    expect(r.game.phase).toBe('out');
    r.path();
    r.go(60);
    expect(r.game.ended).toMatchObject({ won: true, stars: 1, mistakes: 1 });
  });

  it('hitting them costs a star, and the third time ends it', () => {
    const r = new Run(site);
    for (let i = 0; i < 3; i++) {
      r.game.retardant(r.game.crew[2].x, r.game.crew[2].z, 12);
      r.go(8);
    }
    expect(r.said.join(' ')).toMatch(/You just painted \w+/);
    expect(r.game.ended).toMatchObject({ won: false, why: 'hit' });
  });

  it('the ring shows what a drop would do', () => {
    const r = new Run(site);
    r.go(0.2);
    const s = site.sides[1];
    const mid = at(s.from, s.dir, dist(s.from, s.to) / 2);
    expect(r.game.aimAt(mid)).toBe('line');
    expect(r.game.aimAt(site.crew)).toBe('crew');
    expect(r.game.aimAt(at(site.crew, s.out, 400))).toBe('off');
    r.side(1);
    expect(r.game.aimAt(mid)).toBe('off');
  });

  it('the last of the drops that close the box aren’t scolded for missing the way out; a run wide of it is', () => {
    const r = new Run(site);
    for (const i of [0, 1, 2, 3]) r.side(i);
    const s = site.sides[3];
    r.drop(s.from, s.to);
    r.go(8);
    expect(r.said.join(' ')).not.toMatch(/not on our way out/);
    r.drop(s.from, s.to);
    r.go(8);
    expect(r.said.join(' ')).toMatch(/not on our way out/);
  });

  it('the marker follows you to whichever open side you head for, never a closed one', () => {
    const r = new Run(site);
    r.side(2);
    r.fly(1, 1200);
    r.go(3);
    expect(r.game.current).toBe(1);
    r.fly(2, 1200);
    r.go(3);
    expect(r.game.current).toBe(1);
  });

  it('on a run along the side it’s on, the marker stays there, though you’d run on to finish what’s left of the next', () => {
    // Each side done but for the end by the corner you'd run on over: going straight on would finish that too.
    const moved: string[] = [];
    let tried = 0;
    for (const site of sites.slice(0, 12))
      for (const i of [0, 1, 2, 3])
        for (const [j, from, to] of [
          [(i + 1) % 4, 0.3, 1],
          [(i + 3) % 4, 0, 0.7],
        ]) {
          const r = new Run(site, i);
          const s = site.sides[j];
          const d = dist(s.from, s.to);
          r.drop(at(s.from, s.dir, d * from), at(s.from, s.dir, d * to));
          r.go(0.2);
          if (r.game.ring.closed.some(Boolean)) continue;
          tried++;
          for (let lead = 900; lead > 100; lead -= 15) {
            r.fly(i, lead);
            r.go(0.2, 0.2);
          }
          if (r.game.current !== i) moved.push(`${site.name}: from ${i} to ${r.game.current}`);
        }
    expect(tried).toBeGreaterThan(20);
    expect(moved).toEqual([]);
  });

  it('close in on a side, the marker comes to it, though you’re still correcting all the way', () => {
    const wrong: string[] = [];
    for (const site of sites.slice(0, 12))
      for (const i of [0, 1, 2, 3]) {
        const r = new Run(site, (i + 1) % 4);
        const s = site.sides[i];
        for (let lead = 900, k = 0; lead > 60; lead -= 7.5, k++) {
          // Weaving 2° to either side, at up to 5° a second.
          const a = Math.atan2(s.dir.z, s.dir.x) + 0.035 * Math.sin(k * 0.25);
          const p = at(s.from, s.dir, -lead);
          r.plane = { ...at(p, s.dir, -90), vx: Math.cos(a) * 75, vz: Math.sin(a) * 75, aim: p };
          r.go(0.1, 0.1);
        }
        if (r.game.current !== i) wrong.push(`${site.name}: ${r.game.current}, not ${i}`);
      }
    expect(wrong).toEqual([]);
  });

  it('in a turn, the marker stays where it was till you roll out', () => {
    const r = new Run(site);
    r.side(2);
    const s = site.sides[1];
    for (let k = 0; k < 40; k++) {
      // Sweeping round at 6° a second, past the line of another side.
      const a = Math.atan2(s.dir.z, s.dir.x) + (k - 20) * 0.1 * 0.105;
      const p = at(s.from, s.dir, -1200);
      r.plane = { ...at(p, s.dir, -90), vx: Math.cos(a) * 75, vz: Math.sin(a) * 75, aim: p };
      r.go(0.1, 0.1);
    }
    expect(r.game.current).toBe(0);
  });

  it('talks you in wherever you fly that will do, and which way to come when it won’t', () => {
    const flyIn = (aside: number) => {
      const r = new Run(site);
      r.go(0.2);
      r.said.length = 0;
      for (let lead = 1200; lead > -500; lead -= 7.5) {
        r.fly(0, lead, aside);
        r.go(0.1, 0.1);
      }
      return r.said;
    };
    const order = /Good line.*Ready… ready….*Drop, drop, drop!.*Let go!/;
    // Right of the way it's flown (clockwise) is in toward the crew.
    expect(flyIn(0).join(' ')).toMatch(order);
    expect(flyIn(-40).join(' ')).toMatch(order);
    expect(flyIn(site.sides[0].off)[0]).toMatch(/Come left, \d+ feet/);
    expect(flyIn(-260)[0]).toMatch(/Come right, \d+ feet/);
    expect(flyIn(-260).join(' ')).not.toMatch(/Drop, drop/);
  });
});
