// The haunted house at Mountain Home Inn (specs/52-autumn.md#r5--the-haunted-house): on the inn's
// real footprint in two levels, solid walls and walkable floors on the real map, one way through
// six rooms, each scare once a visit, the skeleton a real rag doll, and the server agreeing.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { HauntedHouse, hauntedPlan, hauntedRoomOrder, hauntedRoute, installHauntedHouse, type HauntedRoomId } from '../../src/gameplay/haunted-house';
import { isMountainHomeInn } from '../../src/gameplay/halloween';
import { TownHost } from '../../src/net/town-host';
import { hauntedHouseModel } from '../../src/world/models/haunted';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const buffer = () => bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
const world = parseMap(json, buffer());
let season: 'summer' | 'autumn' = 'autumn';
const house = new HauntedHouse(world);
installHauntedHouse(world, house, () => season === 'autumn');

const radius = 0.35,
  tall = 1.8;

/** A walker as the game moves one (simulation.ts): pushed out of walls, up steps of at most 0.9 m. */
function walker(x: number, z: number) {
  return { x, z, y: world.ground(x, z, 1e4).y };
}
type Walker = ReturnType<typeof walker>;

/** Steps toward (tx, tz) at 3 m/s for up to `seconds`; true once within 0.3 m. `clock` counts the time taken. */
function walkTo(w: Walker, tx: number, tz: number, seconds = 30, each?: (w: Walker) => void, clock = { t: 0 }) {
  const dt = 1 / 50;
  for (let t = 0; t < seconds; t += dt) {
    const d = Math.hypot(tx - w.x, tz - w.z);
    if (d < 0.3) return true;
    clock.t += dt;
    const step = Math.min(d, 3 * dt);
    let x = w.x + ((tx - w.x) / d) * step,
      z = w.z + ((tz - w.z) / d) * step;
    for (let pass = 0; pass < 3; pass++) {
      const hit = world.solid(x, z, radius, w.y + 0.3, w.y + tall);
      if (hit) {
        x += hit.nx * hit.depth;
        z += hit.nz * hit.depth;
      }
    }
    const g = world.ground(x, z, w.y + 0.7).y;
    if (g > w.y + 0.9) continue;
    w.x = x;
    w.z = z;
    w.y = g;
    each?.(w);
  }
  return false;
}

describe('the haunted house at Mountain Home Inn (specs/52-autumn.md#r5--the-haunted-house)', () => {
  it('stands on the inn’s real footprint, in two levels each above the hillside', () => {
    const inn = house.inn!;
    expect(inn).not.toBeNull();
    expect(isMountainHomeInn(inn)).toBe(true);
    expect(inn.maxX - inn.minX).toBeGreaterThan(30);
    expect(inn.maxZ - inn.minZ).toBeGreaterThan(30);
    for (const id of hauntedRoomOrder) {
      expect(house.rooms[id].length, id).toBeGreaterThan(0);
      // Every floor is above the ground under it (or the hillside would show through).
      for (const poly of house.rooms[id]) {
        const xs = poly.map((p) => p.x),
          zs = poly.map((p) => p.z);
        for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.4)
          for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.4) {
            if (!pointInRing(poly, x, z)) continue;
            expect(house.floorAt(x, z), `${id} ${x}, ${z}`).toBeGreaterThan(world.terrain.heightAt(x, z) + 0.02);
          }
      }
    }
    // Two levels, about 6 m apart, with the hillside's 10 m fall across the footprint.
    expect(hauntedPlan.upper - hauntedPlan.lower).toBeGreaterThan(5);
    expect(world.terrain.heightAt(-2542, -400) - world.terrain.heightAt(-2519, -405)).toBeGreaterThan(9);
  });

  it('walks from the uphill door through all six rooms in order to the lower yard', () => {
    house.rearm();
    const w = walker(hauntedRoute[0].x, hauntedRoute[0].z);
    const rooms: HauntedRoomId[] = [];
    const fired: number[] = [];
    const clock = { t: 100 };
    for (const p of hauntedRoute) {
      const ok = walkTo(
        w,
        p.x,
        p.z,
        30,
        (q) => {
          const r = house.roomAt(q.x, q.z);
          if (r && rooms[rooms.length - 1] !== r) rooms.push(r);
          for (const s of house.step(clock.t, q.x, q.z)) fired.push(s.id);
        },
        clock,
      );
      expect(ok, `reached ${p.x}, ${p.z} (stuck at ${w.x.toFixed(2)}, ${w.z.toFixed(2)}, y ${w.y.toFixed(2)})`).toBe(true);
    }
    expect(rooms).toEqual([...hauntedRoomOrder]);
    // Out in the yard, on the hillside, about 10 m below the front door.
    expect(w.y).toBeCloseTo(world.terrain.heightAt(w.x, w.z), 1);
    expect(hauntedPlan.upper - w.y).toBeGreaterThan(9);
    expect(fired.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('has solid walls: a walker can’t cross from room to room, or in from outside, except at doors', () => {
    const tries: [string, number, number, number, number][] = [
      ['foyer → dining (portrait wall)', -2539, -403.95, -2529.5, -403.95],
      ['dining → library', -2530, -400, -2530, -393],
      ['hall → crypt', -2531, -407.5, -2524, -409],
      ['library → shut-off north-east', -2527, -392, -2518, -390],
      ['Edgewood Avenue → inside', -2520, -381, -2525, -392],
      ['highway → foyer through the wall', -2546, -397.5, -2540, -397.5],
      ['yard → crypt', -2520, -414, -2525, -413],
    ];
    for (const [name, x0, z0, x1, z1] of tries) {
      const w = walker(x0, z0);
      expect(walkTo(w, x1, z1, 20), name).toBe(false);
    }
    // The back porch's railing holds you on it.
    const w = walker(-2516, -402);
    expect(w.y).toBeCloseTo(hauntedPlan.lower, 1);
    expect(walkTo(w, -2510, -402, 10)).toBe(false);
    expect(w.y).toBeCloseTo(hauntedPlan.lower, 1);
  });

  it('leaves one way through: outside → foyer → hall → dining → library → cellar → crypt → outside', () => {
    const step = 0.25;
    const [bx0, bx1, bz0, bz1] = house.bounds;
    const cols = Math.ceil((bx1 - bx0) / step),
      rows = Math.ceil((bz1 - bz0) / step);
    const label = (x: number, z: number) => house.roomAt(x, z) ?? (house.inside(x, z) ? 'void' : 'outside');
    const seen = new Uint8Array(cols * rows);
    const ys = new Float64Array(cols * rows);
    const edges = new Set<string>();
    const start = { c: Math.round((-2546.5 - bx0) / step), r: Math.round((-400.6 - bz0) / step) };
    const queue = [start.r * cols + start.c];
    seen[queue[0]] = 1;
    ys[queue[0]] = world.ground(-2546.5, -400.6, 1e4).y;
    while (queue.length) {
      const i = queue.pop()!;
      const c = i % cols,
        r = (i - c) / cols;
      const x = bx0 + c * step,
        z = bz0 + r * step;
      const from = label(x, z);
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nc = c + dc,
          nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const j = nr * cols + nc;
        const nx = bx0 + nc * step,
          nz = bz0 + nr * step;
        const y = world.ground(nx, nz, ys[i] + 0.7).y;
        if (y > ys[i] + 0.9) continue;
        if (world.solid(nx, nz, radius, y + 0.3, y + tall)) continue;
        const to = label(nx, nz);
        if (to !== from) edges.add([from, to].sort().join('-'));
        if (seen[j]) continue;
        seen[j] = 1;
        ys[j] = y;
        queue.push(j);
      }
    }
    expect([...edges].sort()).toEqual(
      [
        ['foyer', 'outside'],
        ['foyer', 'hall'],
        ['dining', 'hall'],
        ['dining', 'library'],
        ['cellar', 'library'],
        ['cellar', 'crypt'],
        ['crypt', 'outside'],
      ]
        .map((e) => e.sort().join('-'))
        .sort(),
    );
  });

  it('takes the inn’s old box out of the way in autumn only', () => {
    const spots = [
      { x: -2539, z: -400.5 },
      { x: -2531, z: -398.5 },
      { x: -2530, z: -393 },
      { x: -2521, z: -409 },
    ];
    for (const p of spots) {
      const y = house.floorAt(p.x, p.z);
      expect(world.solid(p.x, p.z, radius, y + 0.3, y + tall), `${p.x}, ${p.z}`).toBeNull();
      expect(world.ground(p.x, p.z, y + 0.7).y).toBeCloseTo(y, 5);
    }
    season = 'summer';
    try {
      const y = world.terrain.heightAt(-2539, -400.5);
      expect(world.solid(-2539, -400.5, radius, y + 0.3, y + tall)).not.toBeNull();
      expect(world.ground(-2539, -400.5, 1e4).y).toBeCloseTo(y, 1);
    } finally {
      season = 'autumn';
    }
  });

  it('fires each scare once a visit, and again only after you’ve left and come back', () => {
    house.rearm();
    let fired = 0;
    for (const s of house.scares) fired += house.step(10, s.x, s.z).length;
    expect(fired).toBe(6);
    // Walking round inside again fires nothing.
    for (const s of house.scares) expect(house.step(20, s.x, s.z)).toEqual([]);
    // A few seconds out on the highway isn't leaving.
    house.step(21, -2550, -400.6);
    house.step(25, -2550, -400.6);
    expect(house.step(26, house.scares[0].x, house.scares[0].z)).toEqual([]);
    // Out longer than the gap: armed again.
    house.step(30, -2550, -400.6);
    house.step(30 + hauntedPlan.visitGap + 1, -2550, -400.6);
    expect(house.step(50, house.scares[0].x, house.scares[0].z).map((s) => s.cue)).toEqual(['organ']);
    // A friend's scare fires on this copy too, once.
    expect(house.fire(4, 51)?.cue).toBe('ghostScream');
    expect(house.fire(4, 52)).toBeNull();
  });

  it('pops the giant skeleton out in the crypt and knocks it over as a real rag doll', () => {
    house.rearm();
    expect(house.skeleton.popped).toBe(false);
    house.fire(6, 1);
    expect(house.skeleton.popped).toBe(true);
    expect(house.knockSkeleton(2, { x: 0, z: 5 })).toBe(true);
    expect(house.knockSkeleton(2.1)).toBe(false);
    const doll = house.skeleton.doll!;
    expect(doll).not.toBeNull();
    const headBefore = doll.point('head').y;
    expect(headBefore - hauntedPlan.lower).toBeGreaterThan(2.6);
    for (let t = 0; t < 6; t += 1 / 60) house.stepDoll(1 / 60, world);
    const head = doll.point('head');
    // Down on the crypt's floor, inside the house, not through it.
    expect(head.y - hauntedPlan.lower).toBeLessThan(1);
    for (const p of doll.points()) {
      expect(p.y, 'above the floor').toBeGreaterThan(hauntedPlan.lower - 0.1);
      expect(house.inside(p.x, p.z), 'inside the house').toBe(true);
    }
    // The next visit stands it back up in its coffin.
    house.rearm();
    expect(house.skeleton.knocked).toBe(false);
    expect(house.skeleton.doll).toBeNull();
  });

  it('is the same on the server: the inn’s box gone and the floors walked on in autumn', () => {
    const host = TownHost.fromMap(json, buffer());
    const y = hauntedPlan.upper;
    host.season = 'autumn';
    expect(host.world.solid(-2539, -400.5, radius, y + 0.3, y + tall)).toBeNull();
    expect(host.world.ground(-2539, -400.5, y + 0.7).y).toBeCloseTo(y, 5);
    expect(host.world.solid(-2535, -400.5, radius, y + 0.3, y + tall)).not.toBeNull();
    host.season = 'summer';
    const g = host.world.terrain.heightAt(-2539, -400.5);
    expect(host.world.solid(-2539, -400.5, radius, g + 0.3, g + tall)).not.toBeNull();
  });

  it('is drawn low-poly: a few merged meshes within an iPad budget, every vertex a number', () => {
    const m = hauntedHouseModel(house, (x, z) => world.terrain.heightAt(x, z), house.center);
    const counts = { shell: m.shell.triangleCount, shellGlow: m.shellGlow.triangleCount, inside: m.inside.triangleCount, insideGlow: m.insideGlow.triangleCount };
    expect(counts.shell).toBeLessThan(12_000);
    expect(counts.inside).toBeLessThan(7_000);
    expect(counts.shellGlow + counts.insideGlow).toBeLessThan(4_000);
    for (const mesh of [m.shell, m.shellGlow, m.inside, m.insideGlow]) expect(mesh.positions.every(Number.isFinite)).toBe(true);
  });
});
