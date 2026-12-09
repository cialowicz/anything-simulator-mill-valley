// Muir Woods, phase 1: the place (specs/55-muir-woods.md#the-place), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { groupPlaces } from '../../src/gameplay/travel';
import { specs } from '../../src/gameplay/vehicles';
import { townSafeAreas } from '../../src/gameplay/story-map';
import { activityMap } from '../../src/gameplay/activity-map';
import { Activities, giverNames } from '../../src/gameplay/activities';
import { obstacleContact, type Obstacle } from '../../src/physics/world';
import { fernAt, giantWeight, inMuirWoods, muirWoodsObstacles, muirWoodsRules, trunkGuess } from '../../src/world/muir-woods';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);
const site = world.muirWoods!;
const solids = site ? muirWoodsObstacles(site) : [];

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const poi = (name: string) => world.pois.find((p) => p.name === name)!;
const blocked = (list: Obstacle[], x: number, z: number, radius: number) => list.some((o) => obstacleContact(o, x, z, radius));
/** Forward is (−sin yaw, −cos yaw); the angle between that and the way to `to`. */
const offAim = (from: { x: number; z: number; yaw: number }, to: { x: number; z: number }) => {
  const want = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  return Math.abs(Math.atan2(Math.sin(want - from.yaw), Math.cos(want - from.yaw)));
};
const trails = world.edges.filter((e) => e.kind >= Kind.Track && e.kind <= Kind.Footway && e.points.some((p) => dist(p, site.grove) < 800));
/** The map's streams near the grove (the whole map's are many). */
const streams = world.streams.filter((st) => st.some((p) => dist(p, site.grove) < 800));
const nearTrail = (x: number, z: number) => Math.min(...trails.flatMap((e) => e.points.slice(1).map((b, i) => segmentDistance(x, z, e.points[i], b))));

/** Saves kept in memory. */
class Memory {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

function segmentDistance(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

describe('Muir Woods', () => {
  it('is found on the real map, at Founders Grove and the tree slice', () => {
    expect(site).toBeTruthy();
    expect(dist(site.grove, poi('Founders Grove'))).toBeLessThan(1);
    expect(dist(site.slice, poi('Redwood Tree Slice'))).toBeLessThan(25);
  });

  it('is a fast-travel place in Around Marin: on dry, level ground on the plaza, facing the arch, with a car parked', () => {
    const groups = groupPlaces(layout.places, []);
    expect(groups.find((g) => g.group === 'Around Marin')!.places.some((p) => p.name === 'Muir Woods')).toBe(true);
    const arrival = layout.places.find((p) => p.name === 'Muir Woods')!.place;
    expect(dist(arrival, site.arch)).toBeLessThan(25);
    expect(dist(arrival, site.plaza)).toBeLessThan(site.plaza.radius);
    expect(world.terrain.heightAt(arrival.x, arrival.z)).toBeGreaterThan(1);
    const n = world.terrain.normalAt(arrival.x, arrival.z);
    expect(Math.acos(n.y)).toBeLessThan((12 * Math.PI) / 180);
    expect(offAim(arrival, site.arch)).toBeLessThan((35 * Math.PI) / 180);
    expect(
      layout.vehicles.some((v) => {
        const spec = specs[v.model];
        return spec.kind === 'car' && !spec.bike && dist(v, arrival) < 80;
      }),
    ).toBe(true);
  });

  it('has an arch on the main trail with its posts solid and the way between them open', () => {
    const { arch } = site;
    expect(nearTrail(arch.x, arch.z)).toBeLessThan(2);
    const across = { x: Math.cos(arch.yaw), z: -Math.sin(arch.yaw) };
    const half = muirWoodsRules.arch.span / 2;
    for (const s of [-1, 1]) expect(blocked(solids, arch.x + across.x * s * half, arch.z + across.z * s * half, 0.1)).toBe(true);
    for (const t of [-1.5, -0.75, 0, 0.75, 1.5]) expect(blocked(solids, arch.x + across.x * t, arch.z + across.z * t, 0.3)).toBe(false);
  });

  it('has a solid kiosk, with Ranger Ash beside it to talk to', () => {
    expect(blocked(solids, site.kiosk.x, site.kiosk.z, 0.1)).toBe(true);
    const map = activityMap(world, layout);
    expect(dist(map.ash, site.kiosk)).toBeLessThan(6);
    expect(blocked(solids, map.ash.x, map.ash.z, 0.35)).toBe(false);
    expect(giverNames.ash).toBe('Ranger Ash');
    const acts = new Activities(map, { storage: new Memory() });
    const host = { mode: 'foot', helpless: false, active: { x: map.ash.x - Math.sin(map.ash.yaw) * 1.5, z: map.ash.z - Math.cos(map.ash.yaw) * 1.5 } };
    expect(acts.talkable(host as never)?.id).toBe('ash');
    expect(acts.conversation('ash', 'Sam').length).toBeGreaterThan(0);
  });

  it('runs a boardwalk from the arch to Bridge 2, just over the ground', () => {
    const walk = site.boardwalk;
    expect(dist(walk[0], site.arch)).toBeLessThan(4);
    const bridge2 = world.edges.find((e) => e.name === 'Bridge 2')!;
    expect(Math.min(...bridge2.points.map((p) => dist(p, walk[walk.length - 1])))).toBeLessThan(10);
    let length = 0;
    for (let i = 1; i < walk.length; i++) length += dist(walk[i - 1], walk[i]);
    expect(length).toBeGreaterThan(350);
    for (let i = 1; i < walk.length; i++) {
      const x = (walk[i - 1].x + walk[i].x) / 2,
        z = (walk[i - 1].z + walk[i].z) / 2;
      if (world.onDeck(x, z, 1)) continue;
      const over = world.ground(x, z, 200).y - world.terrain.heightAt(x, z);
      expect(over, `${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(0.05);
      expect(over).toBeLessThanOrEqual(0.25);
    }
  });

  it('stands the tree slice beside the boardwalk, solid', () => {
    expect(blocked(solids, site.slice.x, site.slice.z, 0.1)).toBe(true);
    const fromWalk = Math.min(...site.boardwalk.slice(1).map((b, i) => segmentDistance(site.slice.x, site.slice.z, site.boardwalk[i], b)));
    expect(fromWalk).toBeGreaterThan(muirWoodsRules.boardwalk.width / 2);
    expect(fromWalk).toBeLessThan(8);
  });

  it('hollows a giant redwood beside the boardwalk: you can walk into its room, not through its walls', () => {
    const h = site.hollow;
    expect(dist(h, site.grove)).toBeLessThan(150);
    expect(h.height).toBeGreaterThan(40);
    // The scanned tree is gone: nothing else is drawn or solid where it stood.
    expect(forest.trunks(h.x, h.z, 0.5).length).toBe(0);
    // The room is open...
    expect(blocked(solids, h.x, h.z, 0.35)).toBe(false);
    // ...through its opening, which faces the boardwalk...
    const out = { x: -Math.sin(h.yaw), z: -Math.cos(h.yaw) };
    for (const d of [0.5, 1, h.outer, h.outer + 0.6]) expect(blocked(solids, h.x + out.x * d, h.z + out.z * d, 0.3), `out ${d}`).toBe(false);
    const toWalk = Math.min(...site.boardwalk.slice(1).map((b, i) => segmentDistance(h.x + out.x * (h.outer + 2), h.z + out.z * (h.outer + 2), site.boardwalk[i], b)));
    expect(toWalk).toBeLessThan(h.outer + 2);
    // ...and walled everywhere else.
    for (let k = 2; k <= 10; k++) {
      const a = h.yaw + (k / 12) * Math.PI * 2;
      const r = (h.room + h.outer) / 2;
      expect(blocked(solids, h.x - Math.sin(a) * r, h.z - Math.cos(a) * r, 0.2), `wall ${k}`).toBe(true);
    }
  });

  it('grows ferns in the grove, but never on a trail, the boardwalk or the creek', () => {
    let grown = 0;
    for (let x = site.grove.x - 300; x < site.grove.x + 300; x += 3)
      for (let z = site.grove.z - 300; z < site.grove.z + 300; z += 3) {
        if (!fernAt(site, world, x, z)) continue;
        grown++;
        expect(world.roadAt(x, z), `${x}, ${z}`).toBeUndefined();
        expect(nearTrail(x, z)).toBeGreaterThan(1.2);
        expect(streams.some((s) => s.slice(1).some((b, i) => segmentDistance(x, z, s[i], b) < 2))).toBe(false);
      }
    expect(grown).toBeGreaterThan(2000);
    expect(fernAt(site, world, site.grove.x + 900, site.grove.z)).toBe(false);
  });

  it('lays about 20 fallen logs off the trails, clear of trunks, that you can stand on', () => {
    expect(site.logs.length).toBeGreaterThanOrEqual(16);
    expect(site.logs.length).toBeLessThanOrEqual(24);
    for (const log of site.logs) {
      const length = dist(log.a, log.b);
      expect(length).toBeGreaterThanOrEqual(6);
      expect(length).toBeLessThanOrEqual(20);
      const mid = { x: (log.a.x + log.b.x) / 2, z: (log.a.z + log.b.z) / 2 };
      expect(dist(mid, site.grove)).toBeLessThan(400);
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const x = log.a.x + (log.b.x - log.a.x) * t,
          z = log.a.z + (log.b.z - log.a.z) * t;
        expect(nearTrail(x, z)).toBeGreaterThan(3);
        expect(forest.trunks(x, z, log.radius).length).toBe(0);
      }
      // Its top is ground to stand on.
      const top = world.ground(mid.x, mid.z, 500).y;
      expect(top).toBeGreaterThan(world.terrain.heightAt(mid.x, mid.z) + log.radius);
    }
  });

  it('grows the canyon floor grander than life: taller redwoods, more of them, and no eucalyptus', () => {
    const t = world.trees!;
    const near: number[] = [];
    let eucalyptus = 0;
    for (let i = 0; i < t.count; i++) {
      const d = Math.hypot(t.x[i] - site.grove.x, t.z[i] - site.grove.z);
      if (d < 600 && t.kinds[t.kind[i]] === 'eucalyptus') eucalyptus++;
      if (d < 300 && t.kinds[t.kind[i]] === 'redwood') near.push(t.h[i]);
    }
    near.sort((a, b) => a - b);
    expect(near[near.length >> 1], 'median').toBeGreaterThanOrEqual(55);
    expect(near[near.length - 1], 'tallest').toBeGreaterThanOrEqual(100);
    expect(near[near.length - 1]).toBeLessThanOrEqual(muirWoodsRules.giants.tallest + 0.01);
    const hectares = (Math.PI * 300 * 300) / 10_000;
    expect(near.length / hectares, 'redwoods a hectare').toBeGreaterThanOrEqual(30);
    expect(eucalyptus).toBe(0);
  });

  it('stretches only the canyon: full at the grove, nothing downtown or high on the ridge', () => {
    const at = (p: { x: number; z: number }) => giantWeight(p.x, p.z, world.terrain.heightAt(p.x, p.z));
    expect(at(site.grove)).toBe(1);
    expect(at({ x: 0, z: 0 }), 'downtown').toBe(0);
    expect(giantWeight(site.grove.x, site.grove.z, 240)).toBe(0);
  });

  it('plants new redwoods clear of the boardwalk, trails, creek, logs, the plaza and every other trunk', () => {
    const t = world.trees!;
    const r = muirWoodsRules.giants;
    expect(site.planted, 'trees planted').toBeGreaterThan(300);
    const all = Array.from({ length: t.count }, (_, i) => i).filter((i) => Math.hypot(t.x[i] - site.grove.x, t.z[i] - site.grove.z) < 2200);
    for (let i = t.count - site.planted; i < t.count; i++) {
      const x = t.x[i],
        z = t.z[i];
      const trunk = trunkGuess(t.kinds[t.kind[i]], t.crown[i], t.h[i]);
      expect(t.kinds[t.kind[i]]).toBe('redwood');
      expect(giantWeight(x, z, world.terrain.heightAt(x, z))).toBeGreaterThanOrEqual(r.plantFrom);
      expect(site.boardwalkClearance(x, z, 12), 'boardwalk').toBeGreaterThanOrEqual(trunk + r.clear.walk - 0.01);
      expect(site.trailClearance(x, z, 12), 'trail').toBeGreaterThanOrEqual(trunk + r.clear.road - 0.01);
      expect(world.roadAt(x, z), 'road').toBeUndefined();
      expect(site.creekDistance(x, z, 12), 'creek').toBeGreaterThanOrEqual(trunk + r.clear.creek - 0.01);
      expect(site.clear(x, z, trunk + 1), 'arch, kiosk, slice, hollow').toBe(true);
      expect(dist({ x, z }, site.plaza)).toBeGreaterThan(site.plaza.radius + trunk);
      for (const log of site.logs) expect(segmentDistance(x, z, log.a, log.b), 'log').toBeGreaterThan(log.radius + trunk);
      for (const j of all) {
        if (j === i || Math.abs(t.x[j] - x) > 40 || Math.abs(t.z[j] - z) > 40) continue;
        const apart = Math.hypot(t.x[j] - x, t.z[j] - z);
        expect(apart, 'trunks apart').toBeGreaterThanOrEqual(trunk + trunkGuess(t.kinds[t.kind[j]], t.crown[j], t.h[j]) + r.clear.trunk - 0.01);
      }
    }
  });

  it('names the woods in the location panel, off the road within 700 m of Founders Grove', () => {
    expect(inMuirWoods(site, site.grove.x, site.grove.z)).toBe(true);
    expect(inMuirWoods(site, site.grove.x + 650, site.grove.z)).toBe(true);
    expect(inMuirWoods(site, site.grove.x + 750, site.grove.z)).toBe(false);
  });

  it('is a monster safe area covering the entrance, the grove and the course', () => {
    const safe = townSafeAreas(world);
    const area = safe.find((a) => dist(a, muirWoodsRules.safe) < 1);
    expect(area?.radius).toBe(600);
    for (const p of [site.arch, site.grove, site.hollow, site.boardwalk[site.boardwalk.length - 1]]) expect(dist(p, area!)).toBeLessThan(area!.radius);
  });
});

describe("the ranger jobs' spots (specs/55-muir-woods.md#ranger-jobs)", () => {
  const bridge = (name: string) => world.edges.find((e) => e.name === name && e.points.some((p) => dist(p, site.ash) < 2500))!;
  const middle = (e: { points: { x: number; z: number }[] }) => ({ x: (e.points[0].x + e.points.at(-1)!.x) / 2, z: (e.points[0].z + e.points.at(-1)!.z) / 2 });

  it('finds redds in Redwood Creek from the entrance up to Bridge 4, each within 30 m of a trail or footbridge', () => {
    const redds = site.redds;
    expect(redds.length).toBeGreaterThanOrEqual(40);
    for (const r of redds) {
      expect(site.creekDistance(r.x, r.z, 3), 'in the creek').toBeLessThan(1);
      expect(Math.min(site.trailClearance(r.x, r.z, 32), site.boardwalkClearance(r.x, r.z, 32)), 'near a trail').toBeLessThanOrEqual(muirWoodsRules.redds.trail);
      expect(r.y).toBeCloseTo(world.terrain.heightAt(r.x, r.z), 5);
    }
    // In order upstream, from by Bridge 1 to by Bridge 4.
    for (let i = 1; i < redds.length; i++) expect(redds[i].along).toBeGreaterThan(redds[i - 1].along);
    expect(dist(redds[0], middle(bridge('Bridge 1')))).toBeLessThan(150);
    expect(dist(redds.at(-1)!, middle(bridge('Bridge 4')))).toBeLessThan(150);
    // Room for five 80 m apart, many times over.
    expect(redds.at(-1)!.along - redds[0].along).toBeGreaterThan(800);
  });

  it('puts the Last Clutch in Redwood Creek, within 40 m upstream of Bridge 2, inside the safe area', () => {
    const c = site.clutch!;
    expect(c).toBeTruthy();
    expect(site.creekDistance(c.x, c.z, 3), 'in the creek').toBeLessThan(1);
    const b2 = middle(bridge('Bridge 2'));
    const atBridge = site.redds.reduce((a, b) => (dist(b, b2) < dist(a, b2) ? b : a));
    expect(c.along - atBridge.along).toBeGreaterThan(0);
    expect(c.along - atBridge.along).toBeLessThanOrEqual(40);
    expect(dist(c, b2)).toBeLessThan(45);
    expect(c.y).toBeCloseTo(world.terrain.heightAt(c.x, c.z), 5);
    expect(townSafeAreas(world).some((a) => dist(c, a) < a.radius - 50)).toBe(true);
  });

  it('keeps Redwood Creek running in winter over every redd, with the zone a circle round them', () => {
    const t = site.thaw;
    for (const r of site.redds) expect(Math.hypot(r.x - t.x, r.z - t.z) + muirWoodsRules.redds.thawMargin).toBeLessThanOrEqual(t.radius + 1e-6);
    // No bigger than it needs to be: the creeks of the ridge above stay frozen.
    expect(t.radius).toBeLessThan(900);
  });

  it('puts lost hikers beside the named trails, 300–1500 m from Ash, on dry, level ground', () => {
    const spots = site.lostSpots;
    expect(spots.length).toBeGreaterThanOrEqual(60);
    const trails = new Set(spots.map((s) => s.trail));
    expect(trails.size).toBeGreaterThanOrEqual(5);
    for (const s of spots) {
      expect(muirWoodsRules.lost.trails).toContain(s.trail);
      const d = dist(s, site.ash);
      expect(d).toBeGreaterThanOrEqual(300);
      expect(d).toBeLessThanOrEqual(1500);
      expect(world.terrain.normalAt(s.x, s.z).y, 'level').toBeGreaterThanOrEqual(muirWoodsRules.lost.level);
      expect(site.creekDistance(s.x, s.z, 10), 'dry').toBeGreaterThan(muirWoodsRules.lost.dry);
      expect(world.roadAt(s.x, s.z)).toBeFalsy();
      expect(s.y).toBeCloseTo(world.terrain.heightAt(s.x, s.z), 5);
    }
  });
});
