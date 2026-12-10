// The Canopy Line's course on the real map (specs/55-muir-woods.md#the-course): the anchors, the
// decks' heights, the lines' clearances and hands-off arrivals, the ladders, and the same course
// every time.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { Forest, crownBottomAt, crownRadiusOf, placeTrunk, type Tree } from '../../src/world/trees';
import { crownTiers } from '../../src/world/canopy-line-mesh';
import { treeParts } from '../../src/world/models/nature';
import { canopyRules } from '../../src/world/canopy-line';
import { muirWoodsObstacles } from '../../src/world/muir-woods';
import { obstacleContact } from '../../src/physics/world';
import { arrivalGrade, handsOff, riderVelocity, ziplineRules } from '../../src/gameplay/zipline';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import { readTerrain } from './map-files';

type Point = { x: number; z: number };

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const load = () => parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const world = load();
const site = world.muirWoods!;
const course = site.course!;
const forest = new Forest(world);
const solids = muirWoodsObstacles(site);

describe('the Canopy Line', () => {
  it('runs 12 lines from a launch deck up a redwood on the ridge near the arch, 130 m or more over the landing deck on the ground', () => {
    expect(course).toBeTruthy();
    expect(course.lines).toHaveLength(12);
    expect(course.decks).toHaveLength(13);
    const launch = course.decks[0],
      landing = course.decks[12];
    expect(launch.tree).not.toBeNull();
    expect(launch.anchor!.kind).toBe('redwood');
    expect(launch.anchor!.height).toBeGreaterThanOrEqual(canopyRules.anchor.launch);
    expect(launch.y - world.terrain.heightAt(launch.x, launch.z)).toBeLessThanOrEqual(35 + 1e-6);
    expect(Math.hypot(launch.x - site.arch.x, launch.z - site.arch.z)).toBeLessThan(450);
    expect(landing.tree).toBeNull();
    expect(launch.y - landing.y).toBeGreaterThanOrEqual(130);
  });

  it('ends low: the last two decks in the trees 22 m or less up, the last line 60 m or more', () => {
    for (const d of course.decks.slice(-3, -1)) expect(d.y - world.terrain.heightAt(d.x, d.z)).toBeLessThanOrEqual(22 + 1e-6);
    const last = course.decks.at(-1)!,
      before = course.decks.at(-2)!;
    expect(Math.hypot(last.x - before.x, last.z - before.z)).toBeGreaterThanOrEqual(60);
  });

  it('never crosses one line over another in plan', () => {
    const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
    const ls = course.lines;
    for (let i = 0; i < ls.length; i++)
      for (let j = i + 2; j < ls.length; j++) {
        const [a, b, c, d] = [ls[i].start, ls[i].end, ls[j].start, ls[j].end];
        expect(o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0, `lines ${i} and ${j} cross`).toBe(false);
      }
  });

  /** Whether (x, z) is on one of the map's own paths or footbridges. */
  const onMapTrail = (p: Point) =>
    world.edges.some((e) => e.kind >= Kind.Service && e.kind <= Kind.Footway && e.points.some((q, i) => i > 0 && segmentDistance(p, e.points[i - 1], q) < e.width / 2 + 1));
  const segmentDistance = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
  };

  it('runs the Canopy Line Trail from a trail by the landing deck up to the launch ladder, never steeper than 20%, off the creek but on a footbridge, with no tree on it', () => {
    const trail = site.canopyTrail;
    expect(trail.length).toBeGreaterThan(2);
    const landing = course.decks.at(-1)!;
    const lad = course.decks[0].ladder!;
    // From the map's trail nearest the landing deck.
    expect(Math.hypot(trail[0].x - landing.x, trail[0].z - landing.z)).toBeLessThan(60);
    expect(onMapTrail(trail[0])).toBe(true);
    expect(Math.hypot(trail.at(-1)!.x - lad.foot.x, trail.at(-1)!.z - lad.foot.z)).toBeLessThan(3);
    // Walked every 5 m.
    const pts: Point[] = [];
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1],
        b = trail[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1));
      for (let k = 0; k < n; k++) pts.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    pts.push(trail.at(-1)!);
    const h = (p: Point) => world.terrain.heightAt(p.x, p.z);
    let run = 0,
      from = pts[0];
    for (let i = 1; i < pts.length; i++) {
      run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (run < 5) continue;
      expect(Math.abs(h(pts[i]) - h(from)) / run, `steep at (${pts[i].x.toFixed(0)}, ${pts[i].z.toFixed(0)})`).toBeLessThanOrEqual(0.2 + 1e-6);
      run = 0;
      from = pts[i];
    }
    for (const p of pts) {
      // Over the creek only on a footbridge, on the trail that crosses it.
      if (site.creekDistance(p.x, p.z, 4) < 3) expect(onMapTrail(p), `by the creek off a footbridge at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`).toBe(true);
      for (const t of forest.within(p.x - 6, p.z - 6, p.x + 6, p.z + 6)) {
        if (t.kind === 'bush') continue;
        expect(Math.hypot(t.x - p.x, t.z - p.z) - t.trunk, `a ${t.kind} on the trail at (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`).toBeGreaterThan(0.8);
      }
    }
  });

  it('anchors each deck in the trees on a redwood of 40 m or more with no path within 6 m, its deck 12 m up to 65% of it', () => {
    for (const d of course.decks.filter((d) => d.tree !== null)) {
      // The anchor stands where the deck is, drawn by the course, not the forest.
      const tree = d.anchor;
      expect(tree && Math.hypot(tree.x - d.x, tree.z - d.z)).toBeLessThan(0.01);
      expect([...forest.within(d.x - 1, d.z - 1, d.x + 1, d.z + 1)].some((t) => Math.hypot(t.x - d.x, t.z - d.z) < 0.01)).toBe(false);
      expect(tree?.kind).toBe('redwood');
      expect(tree!.height).toBeGreaterThanOrEqual(canopyRules.anchor.least);
      // (The Canopy Line Trail ends at the launch's ladder, by its tree.)
      if (d !== course.decks[0]) expect(site.trailClearance(d.x, d.z, 10)).toBeGreaterThanOrEqual(canopyRules.anchor.path);
      expect(site.boardwalkClearance(d.x, d.z, 10)).toBeGreaterThanOrEqual(canopyRules.anchor.path);
      const up = d.y - world.terrain.heightAt(d.x, d.z);
      expect(up).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(up).toBeLessThanOrEqual(0.65 * tree!.height + 1e-6);
      // Its crown trimmed to over the deck, with room for the post, you and the camera behind you,
      // but still a crown: at least three of its seven tiers left.
      expect(d.crownCut).toBeGreaterThanOrEqual(d.y + canopyRules.deck.headroom);
      const kept = crownTiers(treeParts(tree!.kind, tree!.variant, true).crown).filter((t) => tree!.y - 0.2 + t.low * tree!.scale >= d.crownCut);
      expect(kept.length, `deck ${course.decks.indexOf(d)}'s tree keeps too little crown`).toBeGreaterThanOrEqual(3);
      // Its floor is the ground there, and the drawn trunk stays inside the deck's hole.
      expect(world.ground(d.x + d.bark + 1, d.z, d.y + 1).y).toBeCloseTo(d.y, 5);
      const trunk = placeTrunk(tree!).filter((o) => d.y + 1 <= o.height && d.y + 1 >= (o.bottom ?? -Infinity));
      for (const o of trunk) expect(Math.hypot(o.x - d.x, o.z - d.z) + o.radius).toBeLessThanOrEqual(d.bark + 1e-6);
    }
  });

  it('brings every line in at 5–11 m/s ridden hands-off', () => {
    for (const l of course.lines) {
      const v = handsOff(l.cable);
      expect(v).not.toBeNull();
      expect(v!).toBeGreaterThanOrEqual(5);
      expect(v!).toBeLessThanOrEqual(11);
    }
  });

  it('keeps a rider’s feet 1 m off the ground and 1.5 m off every trunk left standing, clearing at most 12 trees a line and no anchor', () => {
    const anchors = course.decks.filter((d) => d.tree !== null);
    for (const [k, l] of course.lines.entries()) {
      expect(course.clearedPer[k]).toBeLessThanOrEqual(12);
      for (const d of anchors) expect(course.cleared.has(`${d.x},${d.z}`)).toBe(false);
      // From the post you leave to the block you stop at.
      for (let s = 0.5; s <= l.cable.length - ziplineRules.block; s += 1) {
        const p = l.cable.at(s);
        const feet = p.y - ziplineRules.hang;
        expect(feet - world.terrain.heightAt(p.x, p.z)).toBeGreaterThanOrEqual(1);
        for (const t of [...forest.within(p.x - 12, p.z - 12, p.x + 12, p.z + 12), ...anchors.map((d) => d.anchor!)]) {
          // The decks' own anchors are passed at their posts, on the deck.
          const own = [course.decks[l.from], course.decks[l.to]].some((d) => Math.hypot(t.x - d.x, t.z - d.z) < 0.01);
          for (const o of placeTrunk(t)) {
            if (o.height < feet || (o.bottom ?? -Infinity) > p.y) continue;
            const gap = Math.hypot(o.x - p.x, o.z - p.z) - o.radius;
            if (own) expect(gap).toBeGreaterThanOrEqual(canopyRules.deck.post - 0.2);
            else expect(gap, `line ${k} at ${s.toFixed(0)} m passes a ${t.kind} at (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`).toBeGreaterThanOrEqual(1.5);
          }
        }
      }
    }
  });

  it('never takes a rider, or the camera just over them, through a crown left standing', () => {
    for (const [k, l] of course.lines.entries())
      for (let s = 0.5; s <= l.cable.length - ziplineRules.block; s += 1) {
        const p = l.cable.at(s);
        const low = p.y - ziplineRules.hang,
          high = p.y + canopyRules.clear.above;
        for (const t of forest.within(p.x - 16, p.z - 16, p.x + 16, p.z + 16)) {
          if (t.kind === 'bush' || crownBottomAt(t) > high || t.y + t.height < low) continue;
          const gap = Math.hypot(t.x - p.x, t.z - p.z) - crownRadiusOf(t);
          expect(gap, `line ${k} at ${s.toFixed(0)} m goes through a ${t.kind}'s crown at (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`).toBeGreaterThanOrEqual(0);
        }
        // The anchors' crowns are trimmed over where the lines pass.
        for (const d of course.decks) {
          const t: Tree | null = d.anchor;
          if (!t || Math.hypot(t.x - p.x, t.z - p.z) > crownRadiusOf(t)) continue;
          expect(d.crownCut, `line ${k} at ${s.toFixed(0)} m goes through deck ${course.decks.indexOf(d)}'s anchor's crown`).toBeGreaterThan(high);
        }
      }
  });

  it('puts each line’s post on its deck, with a ladder down from every deck in the trees, the launch’s too', () => {
    for (const l of course.lines) {
      const a = course.decks[l.from];
      expect(world.ground(l.start.x, l.start.z, a.y + 1).y).toBeCloseTo(a.y, 5);
      // Where you stop, short of the far post: over its deck.
      const stop = l.cable.at(l.cable.length - ziplineRules.block);
      const b = course.decks[l.to];
      expect(world.ground(stop.x, stop.z, b.y + 1).y).toBeCloseTo(b.y, 5);
      expect(course.clipAt(l.start.x + 0.5, a.y, l.start.z)).toBe(course.lines.indexOf(l));
    }
    for (const d of course.decks.filter((d) => d.tree !== null)) {
      const lad = d.ladder!;
      expect(lad).toBeTruthy();
      expect(world.ground(lad.top.x, lad.top.z, d.y + 1).y).toBeCloseTo(d.y, 5);
      expect(course.ladderAt(lad.top.x, d.y, lad.top.z)).toMatchObject({ down: true });
      expect(course.ladderAt(lad.foot.x, lad.foot.y, lad.foot.z)).toMatchObject({ down: false });
      expect(lad.foot.y).toBeCloseTo(world.terrain.heightAt(lad.foot.x, lad.foot.z), 5);
    }
  });

  it('lets you walk round each deck in the trees, with the rail stopping you at the edge', () => {
    for (const d of course.decks.filter((d) => d.tree !== null)) {
      const mid = (d.bark + d.outer) / 2;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = d.x + Math.cos(a) * mid,
          z = d.z + Math.sin(a) * mid;
        expect(world.ground(x, z, d.y + 1).y).toBeCloseTo(d.y, 5);
        // A person (0.3 m round) standing at the very edge of the floor touches the rail.
        const out = { x: d.x + Math.cos(a) * d.outer, z: d.z + Math.sin(a) * d.outer };
        const blocked = solids.some((o) => o.height > d.y + 0.5 && (o.bottom ?? -Infinity) < d.y + 1 && obstacleContact(o, out.x, out.z, 0.3));
        const gap = d.gaps.some((g) => Math.abs(Math.atan2(Math.sin(a - g.angle), Math.cos(a - g.angle))) * d.outer < g.half + 0.5);
        if (!gap) expect(blocked, `deck at (${d.x.toFixed(0)}, ${d.z.toFixed(0)}) open at ${((a * 180) / Math.PI).toFixed(0)}°`).toBe(true);
      }
    }
  });

  it('lays out the same course from the same map', () => {
    const again = load().muirWoods!.course!;
    expect(again.decks.map((d) => [d.x, d.y, d.z])).toEqual(course.decks.map((d) => [d.x, d.y, d.z]));
    expect([...again.cleared].sort()).toEqual([...course.cleared].sort());
  });
});

const dt = 1 / 60;
function game(at: { x: number; z: number; y: number; yaw?: number }) {
  const layout: Layout = { start: { x: at.x, z: at.z, yaw: 0 }, vehicles: [], yours: '', onRunway: () => false, bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 }, places: [] };
  const g = new Simulation(world, layout);
  g.resume();
  g.placeWalker(at);
  return g;
}
/** Steps until `done` or `seconds` pass; `keys` may change with the step. */
function run(g: Simulation, seconds: number, done: () => boolean = () => false, keys: (g: Simulation) => string[] = () => []) {
  for (let t = 0; t < seconds && !done(); t += dt) g.step(dt, new Set(keys(g)));
}
/** Standing at line `k`'s post, as you'd walk up to it. */
const atPost = (k: number) => {
  const l = course.lines[k];
  const d = course.decks[l.from];
  const toward = { x: l.start.x - d.x, z: l.start.z - d.z };
  const n = Math.hypot(toward.x, toward.z) || 1;
  // A step back from the post toward the deck's middle (or on a ground deck, just short of it).
  return { x: l.start.x - (toward.x / n) * 1, z: l.start.z - (toward.z / n) * 1, y: d.y };
};
const offAim = (yaw: number, from: { x: number; z: number }, to: { x: number; z: number }) => {
  const want = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  return Math.abs(Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)));
};

describe('riding the Canopy Line', () => {
  it('clips on at a post with E, and riding hands-off unclips you onto the next deck, facing the next post', () => {
    const g = game(atPost(0));
    expect(g.eAction()).toEqual({ kind: 'clip' });
    g.interact();
    expect(g.walker.zip).toMatchObject({ line: 0 });
    expect(g.zipEvents.splice(0)).toEqual([{ kind: 'clip', line: 0 }]);
    // Hanging under the cable.
    const top = course.lines[0].cable.at(g.walker.zip!.ride.d).y;
    expect(top - g.walker.y).toBeCloseTo(ziplineRules.hang, 5);
    run(g, 60, () => !g.walker.zip);
    const [arrive] = g.zipEvents.splice(0);
    expect(arrive).toMatchObject({ kind: 'arrive', line: 0 });
    if (arrive.kind !== 'arrive') throw new Error('no arrival');
    expect(arrive.speed).toBeCloseTo(course.lines[0].handsOff, 1);
    expect(arrive.grade).toBe(arrivalGrade(arrive.speed).grade);
    const d = course.decks[1];
    expect(g.walker.y).toBeCloseTo(d.y, 5);
    expect(world.ground(g.walker.x, g.walker.z, d.y + 1).y).toBeCloseTo(d.y, 5);
    expect(offAim(g.walker.yaw, g.walker, course.lines[1].start)).toBeLessThan(0.05);
    // A few steps on, still standing on the deck.
    run(g, 2.5);
    expect(g.walker.y).toBeCloseTo(d.y, 2);
  });

  it('brakes into a smooth arrival holding S through the flagged last stretch', () => {
    // On the line that comes in fastest, so the brake has work to do.
    const k = course.lines.reduce((best, l, i) => (l.handsOff > course.lines[best].handsOff ? i : best), 0);
    const g = game(atPost(k));
    g.interact();
    const l = course.lines[k];
    run(g, 120, () => !g.walker.zip, (h) => (h.walker.zip && h.walker.zip.ride.d > l.cable.length - ziplineRules.flag && h.walker.zip.ride.v > 3 ? ['KeyS'] : []));
    const arrive = g.zipEvents.find((e) => e.kind === 'arrive');
    expect(arrive).toMatchObject({ grade: 'smooth' });
    expect(g.message).toBeDefined();
  });

  it('lets you go with Space, with the trolley’s velocity, and you fall to the ground', () => {
    const g = game(atPost(1));
    g.interact();
    run(g, 4);
    const z = g.walker.zip!;
    const v = riderVelocity(course.lines[1].cable, z.ride);
    g.step(dt, new Set(['Space']));
    expect(g.walker.zip).toBeNull();
    expect(g.walker.airborne).toBe(true);
    expect(g.walker.fling).toMatchObject({ vx: expect.closeTo(v.x, 0), vz: expect.closeTo(v.z, 0) });
    expect(g.zipEvents.at(-1)).toEqual({ kind: 'drop', line: 1 });
    // Down as from any fall: from this high, in a tumble on the ground.
    run(g, 20, () => !g.walker.fling);
    expect(g.walker.fling).toBeNull();
    const t = g.walker.tumble;
    const body = t ? t.center : { x: g.walker.x, y: g.walker.y, z: g.walker.z };
    expect(body.y - world.ground(body.x, body.z, body.y + 1).y).toBeLessThan(1.5);
  });

  it('knocks you flat with 20 damage coming in over 14 m/s, and staggers you over 8', () => {
    for (const [speed, flat] of [[15, true], [10, false]] as const) {
      const g = game(atPost(0));
      g.interact();
      const z = g.walker.zip!;
      z.ride.d = course.lines[0].cable.length - ziplineRules.block - 0.05;
      z.ride.v = speed;
      const health = g.health;
      g.step(dt, new Set());
      expect(g.walker.zip).toBeNull();
      if (flat) {
        expect(g.health).toBeCloseTo(health - 20, 5);
        expect(g.walker.tumble).toBeTruthy();
      } else {
        expect(g.health).toBe(health);
        expect(g.staggered).toBeGreaterThan(1.9);
        const at = { x: g.walker.x, z: g.walker.z };
        run(g, 1, () => false, () => ['KeyW']);
        expect(Math.hypot(g.walker.x - at.x, g.walker.z - at.z)).toBeLessThan(0.01);
      }
    }
  });

  it('takes you down a ladder with E at its top, and back up with E at its foot', () => {
    const d = course.decks[3];
    const lad = d.ladder!;
    const g = game({ x: lad.top.x, z: lad.top.z, y: d.y });
    expect(g.eAction()).toEqual({ kind: 'ladder', down: true });
    g.interact();
    run(g, (lad.top.y - lad.foot.y) / 3 + 1, () => !g.walker.ladder);
    expect(g.walker.ladder).toBeNull();
    expect(g.walker.y).toBeCloseTo(world.ground(g.walker.x, g.walker.z, lad.foot.y + 1).y, 1);
    expect(g.walker.y).toBeLessThan(d.y - 10);
    // Back to the ladder's foot, and up.
    g.placeWalker({ x: lad.foot.x + lad.out.x * 0.5, z: lad.foot.z + lad.out.z * 0.5 });
    expect(g.eAction()).toEqual({ kind: 'ladder', down: false });
    g.interact();
    run(g, (lad.top.y - lad.foot.y) / 1.5 + 1, () => !g.walker.ladder);
    expect(g.walker.y).toBeCloseTo(d.y, 5);
    expect(world.ground(g.walker.x, g.walker.z, d.y + 1).y).toBeCloseTo(d.y, 5);
  });
});

describe('looking around and tucking on the line (specs/55-muir-woods.md#riding)', () => {
  it('turns the view left and right with the mouse while you hang along the cable, and faces you ahead again once off', () => {
    const g = game(atPost(0));
    g.interact();
    const cableYaw = () => {
      const z = g.walker.zip!;
      const t = course.lines[z.line].cable.tangent(z.ride.d);
      return Math.atan2(-t.x, -t.z) - z.ride.twist;
    };
    run(g, 0.5);
    g.look(200, 0);
    run(g, 0.5);
    // The body still hangs along the cable; only the view turned.
    expect(g.walker.yaw).toBeCloseTo(cableYaw(), 5);
    expect(Math.abs(g.lookYaw)).toBeGreaterThan(0.3);
    run(g, 60, () => !g.walker.zip);
    expect(g.lookYaw).toBe(0);
  });

  it('draws the knees up as W tucks, easing in and back out', () => {
    const g = game(atPost(0));
    g.interact();
    run(g, 0.6, () => false, () => ['KeyW']);
    expect(g.walker.zip!.ride.tuck).toBeGreaterThan(0.9);
    run(g, 0.6);
    expect(g.walker.zip!.ride.tuck).toBeLessThan(0.1);
  });
});

