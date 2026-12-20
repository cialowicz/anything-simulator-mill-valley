// Marinas (specs/40-watercraft.md#where-they-are): a dock at each, its boats moored along it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { dockGround } from '../../src/world/map';
import { anchorages, marinaDock, marinaRules, marinas, mooredDepth, phoenixLanding, type MarinaDock } from '../../src/gameplay/marinas';
import { groupPlaces } from '../../src/gameplay/travel';
// @ts-expect-error: a plain JavaScript build script
import { landingPad } from '../../scripts/made-roads.mjs';
import { boatIds, specs, type BoatSpec } from '../../src/gameplay/vehicles';
import { Boat } from '../../src/physics/boat';
import { Plane } from '../../src/physics/plane';
import { readTerrain } from './map-files';

/** Water depth under any dock. */
const depthIn = (world: PhysicsWorld) => (x: number, z: number) => world.waterLevel - world.ground(x, z, world.waterLevel - 1).y;

/** The hull's outline at a mooring: points round its sides and ends, in the world. */
function hullPoints(spec: BoatSpec, spot: { x: number; z: number; yaw: number }) {
  const c = Math.cos(spot.yaw),
    s = Math.sin(spot.yaw);
  const out: { x: number; z: number }[] = [];
  for (const across of [-1, 0, 1])
    for (const along of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const x = (across * spec.width) / 2,
        z = along * spec.length;
      out.push({ x: spot.x + x * c + z * s, z: spot.z - x * s + z * c });
    }
  return out;
}

function checkDock(world: PhysicsWorld, m: MarinaDock) {
  const depth = depthIn(world);
  const { a, b } = m.dock;
  // From dry land out over the water deep enough for the deepest boat.
  expect(depth(a.x, a.z)).toBeLessThan(0);
  expect(depth(b.x, b.z)).toBeGreaterThan(mooredDepth(m.spots.map((s) => s.model)) - 0.01);
  expect(m.dock.y).toBeCloseTo(world.waterLevel + marinaRules.deckHeight, 6);
  const out = { x: (b.x - a.x) / Math.hypot(b.x - a.x, b.z - a.z), z: (b.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z) };
  for (const spot of m.spots) {
    const spec = specs[spot.model] as BoatSpec;
    // Water under the whole hull, keel and all, with room to spare.
    for (const p of hullPoints(spec, spot)) {
      expect(depth(p.x, p.z)).toBeGreaterThan(spec.draft + spec.keel + 0.29);
      // Clear of the dock.
      expect(dockGround([m.dock], p.x, p.z, 10)).toBeNull();
    }
    // Bow toward open water: forward is (−sin yaw, −cos yaw), along the dock outward.
    expect(-Math.sin(spot.yaw) * out.x - Math.cos(spot.yaw) * out.z).toBeGreaterThan(0.99);
  }
  // Clear of each other.
  for (const [i, p] of m.spots.entries())
    for (const q of m.spots.slice(i + 1)) {
      const sp = specs[p.model] as BoatSpec,
        sq = specs[q.model] as BoatSpec;
      const apart = Math.hypot(p.x - q.x, p.z - q.z);
      const sameSide = Math.abs((p.x - q.x) * out.z - (p.z - q.z) * out.x) < 1;
      // Along one side, end to end with a gap; across the dock, well apart.
      if (sameSide) expect(apart).toBeGreaterThan((sp.length + sq.length) / 2 + 0.9);
      else expect(apart).toBeGreaterThan((sp.width + sq.width) / 2 + marinaRules.dockWidth);
    }
  // You arrive on the dock.
  expect(dockGround([m.dock], m.arrival.x, m.arrival.z, 10)).not.toBeNull();
}

describe('a marina dock', () => {
  /** Land west of x = 100 rising gently, a beach, then a bay 4 m deep from x = 140 east. */
  const shore = (x: number) => (x < 100 ? 1 + (100 - x) * 0.02 : x < 140 ? 1 - ((x - 100) / 40) * 5 : -4);
  const world = flatWorld({ height: (x) => shore(x), waterLevel: 0 });

  it('runs out from the shore and moors every boat along it', () => {
    const m = marinaDock(world, { name: 'Test Harbor', anchor: { x: 60, z: 0 }, boats: ['runabout', 'jetski', 'sloop', 'yacht'] })!;
    expect(m).not.toBeNull();
    expect(m.spots.map((s) => s.model).sort()).toEqual(['jetski', 'runabout', 'sloop', 'yacht']);
    checkDock(world, m);
  });

  it('needs water: none on dry land', () => {
    const land = flatWorld({ height: () => 3, waterLevel: 0 });
    expect(marinaDock(land, { name: 'Dry', anchor: { x: 0, z: 0 }, boats: ['runabout'] })).toBeNull();
  });

  it('floats each moored boat where it was put', () => {
    const m = marinaDock(world, { name: 'Test Harbor', anchor: { x: 60, z: 0 }, boats: ['runabout', 'sloop'] })!;
    for (const spot of m.spots) {
      const boat = new Boat(specs[spot.model] as BoatSpec);
      boat.place(world, spot.x, spot.z, spot.yaw);
      expect(boat.afloat).toBe(true);
    }
  });
});

describe('the marinas on the map', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  // Before the layout puts the docks into the world, where they'd stand in their own way.
  const found = marinas.map((m) => ({ marina: m, dock: marinaDock(world, m) }));
  const layout = millValleyLayout(world);

  it('builds a dock at almost every marina, and at all of Sausalito’s', () => {
    expect(found.filter((f) => f.dock).length).toBeGreaterThanOrEqual(marinas.length - 1);
    for (const name of ['Schoonmaker Point Marina', 'Clipper Yacht Harbor', 'Richardson Bay Marina', 'Sausalito Yacht Club']) expect(found.find((f) => f.marina.name === name)?.dock).toBeTruthy();
  });

  it('puts each dock within 400 m of its marina, with its boats safely moored', () => {
    for (const { marina, dock } of found) {
      if (!dock) continue;
      expect(Math.hypot(dock.dock.b.x - marina.anchor.x, dock.dock.b.z - marina.anchor.z)).toBeLessThan(marinaRules.search + 1);
      checkDock(world, dock);
    }
  });

  it('parks every boat model in the layout, at the docks the map has', () => {
    const models = new Set(layout.vehicles.map((v) => v.model));
    for (const id of boatIds) expect(models.has(id)).toBe(true);
    // The docks are walkable ground for the map.
    for (const { dock } of found) if (dock) expect(world.docks.some((d) => d.a.x === dock.dock.a.x && d.b.z === dock.dock.b.z)).toBe(true);
  });

  it('builds Phoenix Landing: the marina and the second seaplane base side by side below Lagunitas Road, and none below the Meadow Club', () => {
    // The car park the map build levels at the water is where the game looks for it.
    expect([phoenixLanding.x, phoenixLanding.z]).toEqual([landingPad.x, landingPad.z]);
    const marina = found.find((f) => f.marina.name === 'Phoenix Landing Marina')!.dock!;
    expect(marina).toBeTruthy();
    expect(marina.spots.map((s) => s.model).sort()).toEqual(['jetski', 'runabout', 'sloop', 'speedboat']);
    const base = layout.seaplaneBases![1];
    const sea = world.docks.find((d) => d.b.x === base.x && d.b.z === base.z)!;
    expect(sea).toBeTruthy();
    const fingers = world.docks.filter((d) => d !== sea && Math.hypot(d.a.x - sea.b.x, d.a.z - sea.b.z) < 0.5);
    expect(fingers).toHaveLength(2);
    // Both from the shore by the car park, apart but in sight of each other.
    for (const dock of [marina.dock, sea]) expect(Math.hypot(dock.a.x - phoenixLanding.x, dock.a.z - phoenixLanding.z)).toBeLessThan(60);
    const apart = Math.hypot(marina.dock.a.x - sea.a.x, marina.dock.a.z - sea.a.z);
    expect(apart).toBeGreaterThan(30);
    expect(apart).toBeLessThan(150);
    // What's moored at each is clear of what's moored at the other, and of the other's dock.
    const toDock = (p: { x: number; z: number }, d: { a: { x: number; z: number }; b: { x: number; z: number } }) => {
      const dx = d.b.x - d.a.x,
        dz = d.b.z - d.a.z;
      const t = Math.max(0, Math.min(1, ((p.x - d.a.x) * dx + (p.z - d.a.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(p.x - d.a.x - dx * t, p.z - d.a.z - dz * t);
    };
    const reachOf = (m: keyof typeof specs) => {
      const s = specs[m];
      return s.kind === 'plane' ? s.wingspan / 2 : Math.max((s as BoatSpec).length, (s as BoatSpec).width) / 2;
    };
    const planes = ['phoenix-beaver', 'phoenix-cub'].map((id) => layout.vehicles.find((v) => v.id === id)!);
    for (const plane of planes) {
      expect(plane, 'moored').toBeTruthy();
      expect(toDock(plane, marina.dock) - reachOf(plane.model), plane.id).toBeGreaterThan(10);
      for (const boat of marina.spots) expect(Math.hypot(boat.x - plane.x, boat.z - plane.z) - reachOf(plane.model) - reachOf(boat.model), `${plane.id} by the ${boat.model}`).toBeGreaterThan(10);
    }
    for (const boat of marina.spots) for (const d of [sea, ...fingers]) expect(toDock(boat, d) - reachOf(boat.model), boat.model).toBeGreaterThan(10);
    // A car waits by the car park, which Phoenix Landing Road reaches.
    const car = layout.vehicles.find((v) => v.id === 'phoenix-landing-car')!;
    expect(car).toBeTruthy();
    expect(Math.hypot(car.x - phoenixLanding.x, car.z - phoenixLanding.z)).toBeLessThan(40);
    const road = world.edges.filter((e) => e.name === 'Phoenix Landing Road').flatMap((e) => e.points);
    expect(Math.min(...road.map((p) => Math.hypot(p.x - phoenixLanding.x, p.z - phoenixLanding.z)))).toBeLessThan(landingPad.radius);
    // Two places: the marina under Marinas, on its dock; the seaplane base under Airfields, on its own.
    const place = (name: string) => layout.places.find((p) => p.name === name)!.place;
    expect(toDock(place('Phoenix Landing Marina'), marina.dock)).toBeLessThan(3);
    expect(toDock(place('Phoenix Landing Seaplane Base'), sea)).toBeLessThan(3);
    const groups = groupPlaces(layout.places, layout.marinas!.map((m) => m.name));
    const inGroup = (g: string) => groups.find((x) => x.group === g)!.places.map((p) => p.name);
    expect(inGroup('Marinas')).toContain('Phoenix Landing Marina');
    expect(inGroup('Airfields')).toContain('Phoenix Landing Seaplane Base');
    // Nothing is left under the peninsula, where Deer Park Landing was.
    expect(world.docks.some((d) => Math.hypot(d.a.x + 4680, d.a.z + 7330) < 800)).toBe(false);
    expect(layout.places.map((p) => p.name)).not.toContain('Deer Park Landing');
  });

  it('builds a dock below Duxbury Point Light, whose place is the lighthouse', () => {
    const dux = found.find((f) => f.marina.name === 'Duxbury Point')!.dock!;
    expect(dux).toBeTruthy();
    expect(Math.hypot(dux.dock.b.x - world.lighthouse!.x, dux.dock.b.z - world.lighthouse!.z)).toBeLessThan(500);
    expect(layout.places.map((p) => p.name)).not.toContain('Duxbury Point');
  });

  it('lists each marina with a dock as a fast-travel place, but Ayala Cove', () => {
    const names = layout.places.map((p) => p.name);
    for (const { marina, dock } of found) if (dock && marina.place !== false) expect(names).toContain(marina.name);
    // Mesozoic Mountain's landing is the island's only place.
    expect(found.find((f) => f.marina.name === 'Ayala Cove Marina')!.dock).toBeTruthy();
    expect(names).not.toContain('Ayala Cove Marina');
  });

  it('starts every moored boat and floatplane clear of every solid dock', () => {
    for (const v of layout.vehicles) {
      const spec = specs[v.model];
      if (spec.kind === 'car') continue;
      const physics = spec.kind === 'boat' ? new Boat(spec) : new Plane(spec);
      // On its own floor where its spot has one, as the game places it (Hero Headquarters' decks).
      physics.place(world, v.x, v.z, v.yaw, v.y === undefined ? 1e4 : v.y + 1.5);
      for (const c of physics.footprint()) expect(world.solid(c.x, c.z, c.radius, c.y0, c.y1), `${v.id}`).toBeNull();
    }
  });

  it('lays fourteen sailboats at anchor out in the bay, apart, clear of the airfield and the docks', () => {
    const anchored = layout.vehicles.filter((v) => v.id.startsWith('anchored-'));
    expect(anchored).toHaveLength(14);
    const [a, b] = world.airfield.centerline;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    for (const v of anchored) {
      expect(v.model).toBe('sloop');
      expect(depthIn(world)(v.x, v.z), v.id).toBeGreaterThanOrEqual(2.5);
      expect(Math.hypot(v.x - mid.x, v.z - mid.z)).toBeGreaterThanOrEqual(650);
      for (const d of world.docks) for (const end of [d.a, d.b]) expect(Math.hypot(v.x - end.x, v.z - end.z), v.id).toBeGreaterThanOrEqual(150);
      for (const o of anchored) if (o !== v) expect(Math.hypot(v.x - o.x, v.z - o.z)).toBeGreaterThanOrEqual(60);
      const boat = new Boat(specs.sloop as BoatSpec);
      boat.place(world, v.x, v.z, v.yaw);
      expect(boat.afloat, v.id).toBe(true);
    }
    expect(new Set(anchored.map((v) => v.paint)).size).toBeGreaterThanOrEqual(2);
    // The same every time.
    expect(anchorages(world, world.docks, world.airfield.centerline).map(({ x, z }) => ({ x, z }))).toEqual(anchored.map(({ x, z }) => ({ x, z })));
  });

  it("makes the docks' sides solid to boats but walkable on top", () => {
    const dock = found.find((f) => f.dock)!.dock!.dock;
    const mid = { x: (dock.a.x + dock.b.x) / 2, z: (dock.a.z + dock.b.z) / 2 };
    // A hull alongside, low in the water, is pushed off the dock.
    expect(world.solid(mid.x, mid.z, 1, -0.5, 1.2)).not.toBeNull();
    // Someone walking along the deck isn't.
    expect(world.solid(mid.x, mid.z, 0.3, dock.y, dock.y + 1.8)).toBeNull();
  });

  it('keeps the same docks and seaplane arrivals when rebuilding the fleet', () => {
    const docks = world.docks;
    const rebuilt = millValleyLayout(world);
    expect(rebuilt.seaplaneBases).toEqual(layout.seaplaneBases);
    expect(world.docks).toEqual(docks);
  });
});
