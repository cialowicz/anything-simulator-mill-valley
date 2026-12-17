// Ice on Richardson Bay (specs/48-seasons.md#ice), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { marinas } from '../../src/gameplay/marinas';
import { IceWatch, breaksUnder, iceFor, iceRules } from '../../src/gameplay/ice';
import { seaplaneAnchor } from '../../src/gameplay/seaplane-base';
import { specs, type BoatSpec } from '../../src/gameplay/vehicles';
import { Boat } from '../../src/physics/boat';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const layout = millValleyLayout(world);
const ice = iceFor(world, marinas);
const wet = (x: number, z: number) => world.terrain.heightAt(x, z) < world.waterLevel - 0.05;
/** The nearest water to (x, z) at least `out` m from dry land: a spot out on the bay off a place on its shore. */
function offshore(x: number, z: number, out = 60) {
  let best: { x: number; z: number } | null = null,
    bd = Infinity;
  for (let dz = -600; dz <= 600; dz += 10)
    for (let dx = -600; dx <= 600; dx += 10) {
      const px = x + dx,
        pz = z + dz;
      if (!wet(px, pz)) continue;
      let clear = true;
      for (let a = 0; a < 8 && clear; a++) if (!wet(px + Math.cos(a) * out, pz + Math.sin(a) * out)) clear = false;
      const d = Math.hypot(dx, dz);
      if (clear && d < bd) {
        bd = d;
        best = { x: px, z: pz };
      }
    }
  return best!;
}
const marina = (name: string) => marinas.find((m) => m.name === name)!.anchor;

describe('the ice on Richardson Bay', () => {
  it('covers the bay beyond 1,080 m of its mouth and leaves the mouth open', () => {
    let frozen = 0,
      open = 0;
    for (let z = 500; z < 6000; z += 50)
      for (let x = 1100; x < 7700; x += 50) {
        if (!wet(x, z)) continue;
        const d = Math.hypot(x - iceRules.center.x, z - iceRules.center.z);
        if (d < iceRules.radius - 10) expect(ice.frozen(x, z), `${x},${z}`).toBe(false);
        if (ice.frozen(x, z)) frozen++;
        else open++;
      }
    expect(frozen).toBeGreaterThan(1500);
    expect(open).toBeGreaterThan(500);
  });

  it('is frozen off Bayfront Park and Blackie’s Pasture, and open off Dunphy Park and the Sausalito Yacht Club', () => {
    for (const p of [offshore(2019, 1321), offshore(5066, 1126)]) expect(ice.frozen(p.x, p.z), JSON.stringify(p)).toBe(true);
    const sausalito = offshore(marina('Sausalito Yacht Club').x, marina('Sausalito Yacht Club').z, 20);
    expect(ice.frozen(sausalito.x, sausalito.z)).toBe(false);
    // Dunphy Park, on Sausalito's waterfront inside the half-circle.
    const dunphy = offshore(4500, 4700, 20);
    expect(Math.hypot(dunphy.x - iceRules.center.x, dunphy.z - iceRules.center.z)).toBeLessThan(iceRules.radius);
    expect(ice.frozen(dunphy.x, dunphy.z)).toBe(false);
  });

  it('leaves Raccoon Strait and the Tiburon waterfront open', () => {
    const tiburon = offshore(8150, 3715, 20);
    expect(ice.frozen(tiburon.x, tiburon.z)).toBe(false);
    const strait = offshore(8000, 5200, 40);
    expect(ice.frozen(strait.x, strait.z)).toBe(false);
  });

  it('keeps open water from every dock and the seaplane base out to the open bay', () => {
    // Flood the open water from the mouth, on a 10 m grid.
    const r = iceRules;
    const cols = Math.ceil((r.maxX - r.minX) / 10) + 1,
      rows = Math.ceil((r.maxZ - r.minZ) / 10) + 1;
    const seen = new Uint8Array(cols * rows);
    const openAt = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && wet(r.minX + i * 10, r.minZ + j * 10) && !ice.frozen(r.minX + i * 10, r.minZ + j * 10);
    // From the channel's mouth, inside the half-circle (its very middle is on Sausalito's land).
    const mouth = r.channelPath[r.channelPath.length - 1];
    expect(wet(mouth.x, mouth.z)).toBe(true);
    const start = [Math.round((mouth.x - r.minX) / 10), Math.round((mouth.z - r.minZ) / 10)];
    const queue = [start];
    seen[start[1] * cols + start[0]] = 1;
    while (queue.length) {
      const [i, j] = queue.pop()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di,
          b = j + dj;
        if (!openAt(a, b) || seen[b * cols + a]) continue;
        seen[b * cols + a] = 1;
        queue.push([a, b]);
      }
    }
    const reached = (p: { x: number; z: number }) => {
      for (let dz = -30; dz <= 30; dz += 10)
        for (let dx = -30; dx <= 30; dx += 10) {
          const i = Math.round((p.x + dx - r.minX) / 10),
            j = Math.round((p.z + dz - r.minZ) / 10);
          if (i >= 0 && j >= 0 && i < cols && j < rows && seen[j * cols + i]) return true;
        }
      return false;
    };
    const inside = world.docks.filter((d) => d.a.x > r.minX && d.a.x < r.maxX && d.a.z > r.minZ && d.a.z < r.maxZ);
    expect(inside.length).toBeGreaterThan(3);
    for (const d of inside) expect(reached(d.b) || reached(d.a), `dock at ${Math.round(d.a.x)},${Math.round(d.a.z)}`).toBe(true);
    // The seaplane base's dock reaches out from its anchor on the shore.
    expect(reached({ x: seaplaneAnchor.x + 100, z: seaplaneAnchor.z })).toBe(true);
  });

  it('gives the seaplanes a straight, open 500 m run in the channel', () => {
    // The channel's middle leg.
    const [, from, to] = iceRules.channelPath;
    const l = Math.hypot(to.x - from.x, to.z - from.z);
    let run = 0,
      best = 0;
    for (let s = 0; s < l; s += 5) {
      const x = from.x + ((to.x - from.x) * s) / l,
        z = from.z + ((to.z - from.z) * s) / l;
      if (wet(x, z) && !ice.frozen(x, z)) best = Math.max(best, (run += 5));
      else run = 0;
    }
    expect(best).toBeGreaterThanOrEqual(500);
  });

  it('is thin within 60 m of open water, and thick beyond', () => {
    const p = offshore(2019, 1321);
    // Walk out from that frozen spot toward the channel until the ice ends.
    let thin = 0,
      thick = 0;
    for (let z = 500; z < 6000; z += 40)
      for (let x = 1100; x < 7700; x += 40) {
        const e = ice.edge(x, z);
        if (e <= 0) continue;
        if (ice.thin(x, z)) {
          thin++;
          expect(e).toBeLessThan(iceRules.thin);
        } else thick++;
      }
    expect(thin).toBeGreaterThan(50);
    expect(thick).toBeGreaterThan(thin);
    expect(ice.edge(p.x, p.z)).toBeGreaterThan(0);
  });

  it('breaks under a car near its edge but never a skater, and not under a car out on thick ice', () => {
    expect(breaksUnder(1600, 30, false)).toBe(true);
    expect(breaksUnder(1600, 100, false)).toBe(false);
    expect(breaksUnder(80, 30, true)).toBe(false);
    expect(breaksUnder(80, 10, true)).toBe(true);
    expect(breaksUnder(1600, 0, false)).toBe(false);
  });

  it('opens a hole where it breaks, and refreezes it after 10 game minutes', () => {
    const p = offshore(2019, 1321);
    expect(ice.frozen(p.x, p.z)).toBe(true);
    ice.breakThrough(p.x, p.z, 4, 1 + iceRules.holeHours);
    expect(ice.frozen(p.x, p.z)).toBe(false);
    expect(ice.frozen(p.x + 10, p.z)).toBe(true);
    expect(ice.refreeze(1.1)).toBe(false);
    expect(ice.refreeze(1.2)).toBe(true);
    expect(ice.frozen(p.x, p.z)).toBe(true);
  });
});

describe('how the ice behaves', () => {
  const frozen = iceFor(world, marinas);
  /** A spot on the ice `edge` m from open water, give or take 5. */
  function at(edge: number) {
    for (let z = 500; z < 6000; z += 10)
      for (let x = 1100; x < 7700; x += 10) if (frozen.edge(x, z) > 0 && Math.abs(frozen.edge(x, z) - edge) < 5 && frozen.edge(x + 10, z) > 0 && frozen.edge(x - 10, z) > 0) return { x, z };
    throw new Error(`no ice ${edge} m from the edge`);
  }

  it('is solid ground to anything on it, but not to a swimmer or a hull below it', () => {
    world.ice = frozen;
    const p = at(100);
    const on = world.ground(p.x, p.z, 5);
    expect(on.surface).toBe('ice');
    expect(on.y).toBeCloseTo(world.waterLevel + iceRules.top, 6);
    expect(world.ground(p.x, p.z, -1.5).y).toBeLessThan(world.waterLevel - 0.5);
    world.ice = null;
    expect(world.ground(p.x, p.z, 5).surface).not.toBe('ice');
  });

  it('stops a boat at its edge, but not a car driving on it', () => {
    world.ice = frozen;
    const p = at(2);
    expect(world.solid(p.x, p.z, 3, world.waterLevel - 0.5, world.waterLevel + 1)).not.toBeNull();
    expect(world.solid(p.x, p.z, 1, world.waterLevel + iceRules.top + 0.2, world.waterLevel + 2)).toBeNull();
    world.ice = null;
  });

  it('pushes a hull just past its edge back toward open water, by no more than its width', () => {
    world.ice = frozen;
    try {
      for (const edge of [2, 5]) {
        const p = at(edge);
        const c = world.solid(p.x, p.z, 4, world.waterLevel - 0.5, world.waterLevel + 1)!;
        expect(c).not.toBeNull();
        expect(c.depth).toBeLessThanOrEqual(8);
        expect(frozen.edge(p.x + c.nx * c.depth, p.z + c.nz * c.depth)).toBeLessThan(frozen.edge(p.x, p.z));
      }
    } finally {
      world.ice = null;
    }
  });

  it('holds the sailboats at anchor fast where they float, frozen in, without throwing them anywhere', () => {
    world.ice = frozen;
    try {
      const anchored = layout.vehicles.filter((v) => v.id.startsWith('anchored-'));
      expect(anchored.filter((v) => frozen.frozen(v.x, v.z)).length).toBeGreaterThanOrEqual(10);
      for (const v of anchored) {
        const boat = new Boat(specs.sloop as BoatSpec);
        boat.place(world, v.x, v.z, v.yaw);
        let impact = 0,
          high = -Infinity;
        for (let t = 0; t < 10; t += 1 / 60) {
          boat.step(1 / 60, world);
          impact = Math.max(impact, boat.impact);
          high = Math.max(high, boat.body.position.y);
        }
        const p = boat.body.position;
        expect(Math.hypot(p.x - v.x, p.z - v.z), v.id).toBeLessThan(0.5);
        expect(high - world.waterLevel, v.id).toBeLessThan(3);
        expect(boat.body.up.y, v.id).toBeGreaterThan(0.95);
        expect(impact, v.id).toBeLessThan(1);
      }
      // Motoring with the sails up in a fresh breeze, it stays put.
      const v = anchored.find((a) => frozen.edge(a.x, a.z) > 20)!;
      const boat = new Boat(specs.sloop as BoatSpec);
      boat.place(world, v.x, v.z, v.yaw);
      boat.windAt = () => ({ x: 8, z: 3 });
      boat.controls = { throttle: 1, steer: 1, sail: 1, motor: true };
      boat.driven = true;
      for (let t = 0; t < 10; t += 1 / 60) boat.step(1 / 60, world);
      expect(boat.frozenIn).toBe(true);
      expect(Math.hypot(boat.body.position.x - v.x, boat.body.position.z - v.z)).toBeLessThan(0.5);
    } finally {
      world.ice = null;
    }
  });

  it('drops a sedan 30 m from its edge through within 3 s, but not a skater there, or a sedan 100 m in', () => {
    const run = (edge: number, mass: number, light: boolean) => {
      const ice = iceFor(world, marinas);
      const watch = new IceWatch(ice);
      const p = at(edge);
      for (let t = 0; t < 3; t += 1 / 60) {
        const { broke } = watch.step(1 / 60, 1, [{ id: 'x', ...p, mass, light, size: 5 }]);
        if (broke.length) return !ice.frozen(p.x, p.z);
      }
      return false;
    };
    expect(run(30, 1600, false)).toBe(true);
    expect(run(30, 80, true)).toBe(false);
    expect(run(100, 1600, false)).toBe(false);
    expect(run(10, 80, true)).toBe(true);
  });

  it('says when something starts cracking the ice, once, before it goes through', () => {
    const watch = new IceWatch(ice);
    const p = at(30);
    const heavy = { id: 'car', ...p, mass: 1600, light: false, size: 5 };
    const first = watch.step(1 / 60, 1, [heavy]);
    expect(first.cracking.map((o) => o.id)).toEqual(['car']);
    expect(first.broke).toEqual([]);
    expect(watch.step(1 / 60, 1, [heavy]).cracking).toEqual([]);
    let broke = false;
    for (let t = 0; t < 3 && !broke; t += 1 / 60) broke = watch.step(1 / 60, 1, [heavy]).broke.length > 0;
    expect(broke).toBe(true);
  });

  it('creaks under anything over 400 kg on thin ice', () => {
    const watch = new IceWatch(iceFor(world, marinas));
    const p = at(40);
    expect(watch.step(0.1, 1, [{ id: 'car', ...p, mass: 1400, light: false, size: 4 }, { id: 'me', ...p, mass: 80, light: true, size: 1 }]).creaking).toEqual(['car']);
  });
});

describe("Grandma Dot's courses in winter", () => {
  it('offers only the courses whose every gate is on open water, and says when the cove is iced in', async () => {
    const { Activities } = await import('../../src/gameplay/activities');
    const { activityMap } = await import('../../src/gameplay/activity-map');
    const layout = millValleyLayout(world);
    const map = activityMap(world, layout);
    const a = new Activities(map, {});
    const dots = () => map.courses.filter((c) => c.craft === 'speedboat');
    expect(dots().length).toBeGreaterThan(0);
    a.season = 'winter';
    a.frozen = (x, z) => ice.frozen(x, z);
    const open = dots().filter((c) => !ice.frozen(c.start.x, c.start.z) && (!c.target || !ice.frozen(c.target.x, c.target.z)) && !c.rings.some((r) => ice.frozen(r.x, r.z)));
    expect(open.map(c => c.id)).toEqual(['slalom', 'goldenGate']);
    expect(a.conversation('dot', 'Sam')[0].choices?.slice(0, -1).map(c => c.label)).toEqual(open.map(c => expect.stringContaining(c.name)));
    expect(a.hasNews('dot')).toBe(open.length > 0);
    if (!open.length) expect(a.conversation('dot', 'Sam')[0].text).toMatch(/iced in/);
    a.season = 'summer';
    expect(a.hasNews('dot')).toBe(true);
  });
});

describe('frozen creeks', () => {
  it('are ice underfoot where the creek shader draws them frozen, and only on the creek', async () => {
    const { CreekIce, creekIceRules } = await import('../../src/gameplay/creek-ice');
    const { heightShare } = await import('../../src/gameplay/snow');
    const creeks = new CreekIce(world.streams, world.terrain);
    let high = 0,
      low = 0;
    // Every segment's middle, and the bank beside every seventh (finding what's near is slow).
    let n = 0;
    for (const s of world.streams)
      for (let k = 1; k < s.length; k++) {
        const bank = n++ % 7 === 0;
        const a = s[k - 1],
          b = s[k];
        const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const share = heightShare(Math.max(world.terrain.heightAt(m.x, m.z), 0) + 0.07);
        if (Math.abs(share - creekIceRules.share) < 0.01) continue;
        const frozen = share > creekIceRules.share;
        expect(creeks.at(m.x, m.z), `(${m.x.toFixed(0)}, ${m.z.toFixed(0)})`).toBe(frozen);
        if (frozen) high++;
        else low++;
        // 4 m to the side is the bank, not the creek (unless another creek runs there).
        if (!bank) continue;
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const off = { x: m.x - ((b.z - a.z) / len) * 4, z: m.z + ((b.x - a.x) / len) * 4 };
        const near = world.streams.some((t) => t.some((p, i) => i > 0 && segDistance(off, t[i - 1], p) < 1.5));
        if (!near) expect(creeks.at(off.x, off.z)).toBe(false);
      }
    // Most of the creeks are up in the hills; the lowest reaches stay open.
    expect(high).toBeGreaterThan(low);
    expect(low).toBeGreaterThan(0);
  });

  it('spans the creek ribbon’s width and no more', async () => {
    const { CreekIce, creekIceRules } = await import('../../src/gameplay/creek-ice');
    const flat = { heightAt: () => 100 };
    const creeks = new CreekIce([[{ x: 0, z: 0 }, { x: 50, z: 0 }]], flat);
    expect(creeks.at(25, 0)).toBe(true);
    expect(creeks.at(25, creekIceRules.half - 0.05)).toBe(true);
    expect(creeks.at(25, creekIceRules.half + 0.3)).toBe(false);
    expect(creeks.at(-2, 0)).toBe(false);
    // Below the snow line nothing freezes.
    expect(new CreekIce([[{ x: 0, z: 0 }, { x: 50, z: 0 }]], { heightAt: () => 2 }).at(25, 0)).toBe(false);
  });

  it('leaves a creek running inside a thaw circle (Redwood Creek through Muir Woods, specs/55-muir-woods.md#salmon-count-winter-only)', async () => {
    const { CreekIce } = await import('../../src/gameplay/creek-ice');
    const flat = { heightAt: () => 100 };
    const creeks = new CreekIce([[{ x: 0, z: 0 }, { x: 50, z: 0 }]], flat, { x: 0, z: 0, radius: 20 });
    expect(creeks.at(10, 0)).toBe(false);
    expect(creeks.at(19, 0)).toBe(false);
    expect(creeks.at(25, 0)).toBe(true);
  });
});

function segDistance(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
