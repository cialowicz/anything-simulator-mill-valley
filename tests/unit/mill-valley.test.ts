import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BUILDING_BIT, Cover, Kind, ROAD_BIT, apronLift, parseMap, pointInRing, roadLift, type Edge, type MapJson, type Point } from '../../src/world/map';
import { Forest, placeTrunk } from '../../src/world/trees';
import { deckHeight } from '../../src/world/bridges';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { TrafficControl } from '../../src/gameplay/traffic-control';
import { Traffic } from '../../src/gameplay/traffic';
import { shopSpots } from '../../src/gameplay/shops';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { lighthouseClear, lighthouseLayout } from '../../src/world/lighthouse';
import { townSystems } from '../../src/gameplay/town-setup';
import { seaplaneAnchor } from '../../src/gameplay/seaplane-base';
// @ts-expect-error: a plain JavaScript build script
import { landingPad } from '../../scripts/made-roads.mjs';
import { Simulation } from '../../src/gameplay/simulation';
import { carChoices } from '../../src/gameplay/your-car';
import { streetlightSpots } from '../../src/world/street';
import { exposureAt, oceanField, pacificEdge, waterName } from '../../src/gameplay/water';
import { bikeStyles } from '../../src/gameplay/vehicles';
import { damageRules } from '../../src/gameplay/damage';
import { garageSpots } from '../../src/gameplay/garage';
import { storyMap, townSafeAreas } from '../../src/gameplay/story-map';
import { slicks } from '../../src/gameplay/climb';
import { findRoute } from '../../src/gameplay/navigation';
import { characterIds, Story, type StepId } from '../../src/gameplay/story';
import { airfieldOffLimits } from '../../src/gameplay/town-setup';
import { readTerrain } from './map-files';
// @ts-expect-error: a plain JavaScript build script
import { watershedRia } from '../../scripts/coastline.mjs';
import { heroHQRules } from '../../src/world/hero-hq-site';
import { giantWeight, muirWoodsRules } from '../../src/world/muir-woods';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
world.obstacles = (x, z, r) => forest.trunks(x, z, r);


/** Degrees between two directions [dx, dz]. */
function angleBetween(a: [number, number], b: [number, number]) {
  const c = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}
/** The points of edges joined end to end, in order from one loose end. */
function orderedLine(edges: { a: number; b: number; points: { x: number; z: number }[] }[]) {
  const uses = new Map<number, number>();
  for (const e of edges) for (const n of [e.a, e.b]) uses.set(n, (uses.get(n) ?? 0) + 1);
  let node = [...uses].find(([, c]) => c === 1)![0];
  const left = new Set(edges);
  const out: { x: number; z: number }[] = [];
  while (left.size) {
    const e = [...left].find((e) => e.a === node || e.b === node)!;
    left.delete(e);
    const pts = e.a === node ? e.points : [...e.points].reverse();
    out.push(...(out.length ? pts.slice(1) : pts));
    node = e.a === node ? e.b : e.a;
  }
  return out;
}
/** The tightest bend along a line, as the radius (m) of a circle through points 20 m apart. */
function tightest(line: { x: number; z: number }[]) {
  const even: { x: number; z: number }[] = [line[0]];
  for (const p of line) if (Math.hypot(p.x - even[even.length - 1].x, p.z - even[even.length - 1].z) >= 20) even.push(p);
  let least = Infinity;
  for (let i = 1; i + 1 < even.length; i++) {
    const [a, b, c] = [even[i - 1], even[i], even[i + 1]];
    const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
    if (cross > 1e-6) least = Math.min(least, (Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) * Math.hypot(c.x - a.x, c.z - a.z)) / (2 * cross));
  }
  return least;
}

describe('the real Mill Valley map', () => {
  it('has the downtown streets, the railroad grade and the airfield', () => {
    const names = new Set(world.edges.map((e) => e.name));
    for (const street of ['Throckmorton Avenue', 'Miller Avenue', 'East Blithedale Avenue', 'Old Railroad Grade Fire Road'])
      expect(names).toContain(street);
    expect(world.raceLength).toBeGreaterThan(2500);
    expect(world.airfield.elevation).toBeCloseTo(2.5, 1);
    expect(world.onRunway(...(Object.values(world.airfield.centerline[0]) as [number, number]))).toBe(false);
    const [a, b] = world.airfield.centerline;
    expect(world.onRunway((a.x + b.x) / 2, (a.z + b.z) / 2)).toBe(true);
    expect(world.ground((a.x + b.x) / 2, (a.z + b.z) / 2, 100).y).toBeCloseTo(2.5, 0);
  });

  it('has real traffic signals and stop signs on real junctions', () => {
    const { signals, stops } = world.controls;
    expect(signals.length).toBeGreaterThanOrEqual(60);
    expect(stops.length / 2).toBeGreaterThanOrEqual(300);
    const degree = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const n of signals) expect(degree.get(n)).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < stops.length; i += 2) {
      const e = world.edges[stops[i + 1]];
      expect(degree.get(stops[i])).toBeGreaterThanOrEqual(3);
      expect([e.a, e.b]).toContain(stops[i]);
    }
    // Downtown has signals or stops near Lytton Square.
    const control = new TrafficControl(world, world.controls);
    expect(control.approaches.some((a) => Math.hypot(world.nodes[a.node].x, world.nodes[a.node].z) < 300)).toBe(true);
  });

  it('knows the posted speed limits and lane counts of the real roads', () => {
    const posted = world.edges.filter((e) => e.limit !== undefined);
    expect(posted.length).toBeGreaterThan(500);
    // Residential Mill Valley is 25 mph.
    const throck = world.edges.filter((e) => e.name === 'Throckmorton Avenue' && e.limit !== undefined);
    expect(throck.some((e) => Math.abs(e.limit! - 25 * 0.44704) < 0.1)).toBe(true);
    const multi = world.edges.filter((e) => e.lanes[0] > 1 || e.lanes[1] > 1);
    expect(multi.length).toBeGreaterThan(500);
    // Redwood Highway (US 101) is one-way each side, four lanes or more.
    const freeway = world.edges.filter((e) => e.kind === Kind.Motorway && e.name === 'Redwood Highway');
    expect(freeway.length).toBeGreaterThan(10);
    expect(freeway.every((e) => e.oneway && e.lanes[1] === 0)).toBe(true);
    expect(freeway.filter((e) => e.lanes[0] >= 4).length).toBeGreaterThan(freeway.length / 2);
    // Every road traffic drives has lanes 2.4 m wide or more.
    for (const e of world.edges)
      if (e.kind <= Kind.Residential || e.kind === Kind.Link) expect(e.width / Math.max(e.lanes[2], e.lanes[0] + e.lanes[1]), e.name).toBeGreaterThan(2.4);
  });

  it('keeps town traffic moving for four minutes: nobody stuck, nobody the wrong way', () => {
    const game = new Simulation(world, millValleyLayout(world));
    game.resume();
    const t = new Traffic(world, world, { cars: 70, people: 0, seed: 2026, offLimits: (e) => e.kind === Kind.Runway || ['Taxiway', 'Airfield Road', 'Airport Road'].includes(e.name) });
    t.control = new TrafficControl(world, world.controls);
    game.npcs = t;
    t.spawnAll(game.active, 25, 700);
    const still = new Map<number, number>();
    let longest = 0;
    for (let s = 0; s < 240; s += 1 / 60) {
      game.step(1 / 60, new Set());
      for (const c of t.cars) {
        expect(c.edge.oneway && !c.forward).toBe(false);
        const w = c.speed < 0.1 ? (still.get(c.id) ?? 0) + 1 / 60 : 0;
        still.set(c.id, w);
        longest = Math.max(longest, w);
      }
    }
    expect(longest).toBeLessThan(30);
    // Seeded, so the outcome never varies; only its time does, and the pre-commit hook runs it
    // beside every other test (180 s ran out under load).
  }, 420_000);

  it('has a spawn spot on the sidewalk outside Tam Valley Elementary', () => {
    const school = world.pois.find((p) => p.kind === 'school' && p.name === 'Tamalpais Valley Elementary School')!;
    expect(school).toBeTruthy();
    const spot = world.places.school;
    expect(Math.hypot(spot.x - school.x, spot.z - school.z)).toBeLessThan(150);
    const y = world.ground(spot.x, spot.z, 1e4).y;
    expect(y).toBeGreaterThan(world.waterLevel);
    expect(world.solid(spot.x, spot.z, 0.35, y + 0.2, y + 1.7)).toBeNull();
    // Barbers and repair shops are among the points of interest.
    expect(world.pois.filter((p) => p.kind === 'hairdresser' || p.kind === 'barber').length).toBeGreaterThan(5);
    expect(world.pois.filter((p) => p.kind === 'car_repair').length).toBeGreaterThan(2);
  });

  it('puts a barber pole or clothes rack on the sidewalk in front of each shop', () => {
    const spots = shopSpots(world);
    const barbers = spots.filter((s) => s.kind === 'barber'),
      clothes = spots.filter((s) => s.kind === 'clothes');
    expect(barbers.length).toBeGreaterThanOrEqual(10);
    expect(clothes.length).toBeGreaterThanOrEqual(25);
    for (const s of spots) {
      const y = world.ground(s.x, s.z, 1e4).y;
      expect(world.solid(s.x, s.z, 0.35, y + 0.2, y + 1.7)).toBeNull();
      const shop = s.shop!;
      expect(Math.hypot(shop.x - s.x, shop.z - s.z)).toBeLessThan(40);
    }
  });

  it('parks seven bikes on clear ground downtown, at the trailhead and at the motorcycle shop', () => {
    const layout = millValleyLayout(world);
    const all = layout.vehicles.filter((v) => (bikeStyles as readonly string[]).includes(v.model));
    // Besides the Canopy Line's two mountain bikes at Muir Woods (specs/55-muir-woods.md#the-course).
    const town = all.filter(v => !v.id.startsWith('pit-bike-'));
    expect(all.length - town.length).toBe(10);
    const bikes = town.filter((v) => !v.id.startsWith('canopy-bike'));
    expect(bikes.map((b) => b.model).sort()).toEqual([...bikeStyles].sort());
    expect(town.length - bikes.length).toBe(2);
    const near = (id: string, place: { x: number; z: number }, within: number) => {
      const b = bikes.find((v) => v.id === id)!;
      expect(Math.hypot(b.x - place.x, b.z - place.z)).toBeLessThan(within);
    };
    for (const id of ['bmx', 'roadBike', 'scooter']) near(id, world.places.start, 25);
    for (const id of ['mountainBike', 'dirtBike']) near(id, world.places.trailhead, 25);
    const shop = world.pois.find((p) => p.kind === 'motorcycle')!;
    for (const id of ['sportBike', 'cruiser']) near(id, shop, 40);
    for (const b of all) {
      const y = world.ground(b.x, b.z, 1e4).y;
      expect(y).toBeGreaterThan(world.waterLevel);
      expect(world.solid(b.x, b.z, 0.9, y + 0.2, y + 1.6)).toBeNull();
      for (const o of layout.vehicles) if (o !== b) expect(Math.hypot(o.x - b.x, o.z - b.z)).toBeGreaterThan(1.8);
    }
  });

  it('gives most buildings real heights, estimated from imagery, that vary like the town', () => {
    const measured = world.buildings.filter((b) => b.measured);
    expect(measured.length / world.buildings.length).toBeGreaterThan(0.85);
    const houses = measured.filter((b) => b.type === 'house');
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    const tall = (b: (typeof houses)[number]) => b.height + (b.rise ?? 0) / 2;
    const m = mean(houses.map(tall));
    const spread = Math.sqrt(mean(houses.map((b) => (tall(b) - m) ** 2)));
    expect(spread).toBeGreaterThan(0.6);
    for (const b of houses) {
      expect(b.height).toBeGreaterThanOrEqual(2.2);
      if (b.rise !== undefined) expect(b.rise).toBeGreaterThanOrEqual(0.5), expect(b.rise).toBeLessThanOrEqual(6);
    }
    // Downtown's shops and offices stand taller than the houses.
    const start = world.places.start;
    const downtown = measured.filter((b) => b.type === 'commercial' && Math.hypot(b.minX - start.x, b.minZ - start.z) < 400);
    expect(downtown.length).toBeGreaterThan(10);
    expect(mean(downtown.map((b) => b.height))).toBeGreaterThan(m);
  });

  it('measures roofs from LiDAR where the scan shows them clearly', () => {
    const scanned = world.buildings.filter((b) => b.roof);
    expect(scanned.length / world.buildings.length).toBeGreaterThan(0.25);
    const houses = scanned.filter((b) => b.type === 'house');
    for (const shape of ['flat', 'gable', 'hip'] as const) expect(houses.filter((b) => b.roof === shape).length / houses.length).toBeGreaterThan(0.1);
    for (const b of scanned) {
      expect(b.height).toBeGreaterThanOrEqual(2.2);
      if (b.roof === 'flat') expect(b.rise).toBeUndefined();
      else expect(b.rise).toBeGreaterThanOrEqual(0.5), expect(b.ridge).toBeGreaterThanOrEqual(0), expect(b.ridge).toBeLessThan(Math.PI);
    }
  });

  it('sets the story in the real town: people, sightings, the creek, the nest, discoveries and acorns', () => {
    const layout = millValleyLayout(world);
    const safe = townSafeAreas(world);
    const m = storyMap(world, layout, garageSpots(world), safe);
    const dry = (q: { x: number; z: number }) => world.ground(q.x, q.z, 1e4).y > world.waterLevel + 0.3;
    const clear = (q: { x: number; z: number }) => {
      const y = world.ground(q.x, q.z, 1e4).y;
      return world.solid(q.x, q.z, 0.5, y + 0.2, y + 1.6) === null;
    };
    const outsideAll = (q: { x: number; z: number }) => safe.every((s) => Math.hypot(q.x - s.x, q.z - s.z) > s.radius);
    const library = world.pois.filter((p) => p.kind === 'library').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    const homes = { mayor: layout.start, scientist: library, coach: world.places.school };
    for (const id of characterIds) {
      const c = m.characters[id];
      expect(dry(c) && clear(c), id).toBe(true);
      expect(world.roadAt(c.x, c.z), id).toBeUndefined();
    }
    for (const [id, home] of Object.entries(homes)) {
      const c = m.characters[id as keyof typeof homes];
      expect(Math.hypot(c.x - home.x, c.z - home.z), id).toBeLessThan(40);
    }
    expect(m.sightings).toHaveLength(3);
    for (const s of m.sightings) {
      expect(Math.hypot(s.x - safe[0].x, s.z - safe[0].z)).toBeGreaterThan(safe[0].radius);
      expect(Math.hypot(s.x - layout.start.x, s.z - layout.start.z)).toBeLessThan(1300);
      for (const o of m.sightings) if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(500);
    }
    // One short loop, in order: Rosa, round the three, and on to Dr. Patel.
    const stops = [m.characters.mayor, ...m.sightings, m.characters.scientist];
    const legs = stops.slice(1).map((b, i) => findRoute(world, stops[i], b, 'drive')!.length);
    expect(Math.max(...legs)).toBeLessThan(2000);
    expect(legs.reduce((a, b) => a + b, 0)).toBeLessThan(5000);
    expect(outsideAll(m.nest)).toBe(true);
    expect(outsideAll(m.slimeCreek)).toBe(true);
    expect(m.waveStarts).toHaveLength(3);
    expect(m.discoveries.length).toBeGreaterThanOrEqual(30);
    expect(new Set(m.discoveries.map((d) => d.name)).size).toBe(m.discoveries.length);
    // None waits where you arrive, so the prompt to hop in isn't hidden by a message, and
    // nobody stands close enough there to answer E instead of the car.
    for (const { name, place } of layout.places) {
      // Mayor's Lookout is itself a viewpoint to discover.
      if (name !== "Mayor's Lookout")
        for (const d of m.discoveries) expect(Math.hypot(d.x - place.x, d.z - place.z)).toBeGreaterThan(60);
      for (const id of characterIds) expect(Math.hypot(m.characters[id].x - place.x, m.characters[id].z - place.z)).toBeGreaterThan(4.9);
    }
    expect(m.acorns).toHaveLength(20);
    for (const a of m.acorns) expect(dry(a) && clear(a)).toBe(true);
    expect(m.aid.length).toBeGreaterThan(5);
    // The ending (specs/22-story.md#the-ending): everyone gathered round Rosa on open ground,
    // apart from each other and clear of where fast travel drops you, and the Golden Pickle nearby.
    const rosa = m.characters.mayor;
    expect(m.gathering.mayor).toEqual(rosa);
    for (const id of characterIds) {
      const g = m.gathering[id];
      expect(dry(g) && clear(g), id).toBe(true);
      expect(world.roadAt(g.x, g.z), id).toBeUndefined();
      if (id !== 'mayor') {
        const d = Math.hypot(g.x - rosa.x, g.z - rosa.z);
        expect(d, id).toBeGreaterThanOrEqual(3);
        expect(d, id).toBeLessThanOrEqual(9);
        for (const o of characterIds) if (o !== id) expect(Math.hypot(m.gathering[o].x - g.x, m.gathering[o].z - g.z), `${id} and ${o}`).toBeGreaterThan(1.9);
      }
      for (const { place } of layout.places) expect(Math.hypot(g.x - place.x, g.z - place.z)).toBeGreaterThan(4.9);
    }
    expect(dry(m.keepsake) && clear(m.keepsake)).toBe(true);
    expect(world.roadAt(m.keepsake.x, m.keepsake.z)).toBeUndefined();
    expect(Math.hypot(m.keepsake.x - rosa.x, m.keepsake.z - rosa.z)).toBeLessThan(40);
    for (const id of characterIds) expect(Math.hypot(m.keepsake.x - m.gathering[id].x, m.keepsake.z - m.gathering[id].z)).toBeGreaterThan(3);
  });

  it('lays the climb up the Old Railroad Grade: four fights in order, on the road, outside every safe area', () => {
    const safe = townSafeAreas(world);
    const m = storyMap(world, millValleyLayout(world), garageSpots(world), safe);
    expect(m.climb.map((c) => c.name)).toEqual(['The Wreck', 'The Hairpin', 'The Goo', 'The Guardian']);
    const along = m.climb.map((c) => world.raceDistance(c.x, c.z));
    for (const d of along) expect(d).toBeDefined();
    for (let i = 1; i < along.length; i++) expect(along[i]!).toBeGreaterThan(along[i - 1]! + 300);
    for (const c of m.climb) {
      expect(safe.every((s) => Math.hypot(c.x - s.x, c.z - s.z) > s.radius + 50), c.name).toBe(true);
      expect(Math.hypot(c.dx, c.dz)).toBeCloseTo(1, 3);
      // Lying in wait off the road (the Hairpin), or on it.
      expect(Math.hypot(c.lurk.x - c.x, c.lurk.z - c.z)).toBeLessThan(45);
    }
    // On the road itself, the Goo's slicks too.
    for (const c of m.climb) expect(world.roadAt(c.x, c.z), c.name).toBeDefined();
    for (const s of slicks(m)) expect(world.roadAt(s.x, s.z)).toBeDefined();
    // The Hairpin's runners wait above the road, in the woods.
    const h = m.climb[1];
    expect(world.roadAt(h.lurk.x, h.lurk.z)).toBeUndefined();
    expect(world.ground(h.lurk.x, h.lurk.z, 1e4).y).toBeGreaterThan(world.ground(h.x, h.z, 1e4).y);
    // The Guardian stands short of the nest's clearing.
    expect(Math.hypot(m.climb[3].x - m.nest.x, m.climb[3].z - m.nest.z)).toBeGreaterThan(100);
  });

  it('offers a skip on every trip between missions over 2 miles by road, but not where there is something on the way (specs/22-story.md#skipping-a-dull-drive)', () => {
    const m = storyMap(world, millValleyLayout(world), garageSpots(world), townSafeAreas(world));
    const c = m.characters;
    const story = new Story(m);
    const beach = m.pools.eggs[0];
    const trips: [StepId, boolean, { x: number; z: number }, { x: number; z: number }][] = [
      ['home', false, m.nest, c.mayor],
      ['glow', false, c.scientist, c.pilot],
      ['pools', false, c.pilot, c.coach],
      ['pools', true, c.coach, beach],
      ['boat', false, beach, c.mechanic],
      ['boat', true, c.mechanic, m.bay.kai],
      ['mother', false, m.dive.wake, c.scientist],
      ['mother', true, c.scientist, m.bay.kai],
      ['homecoming', false, m.mother.shore, c.mayor],
    ];
    for (const [step, rallied, from, to] of trips) {
      story.progress = { ...story.progress, step, rallied };
      const road = findRoute(world, from, to, 'drive')!.length;
      const trip = story.trip({ active: { ...from, y: 0, yaw: 0 }, knockedOut: 0, mode: 'foot', travelBlocked: () => null } as unknown as Simulation);
      if (road > 3200) expect(trip, `${step} ${rallied}: ${Math.round(road)} m`).not.toBeNull();
      if (trip) expect(Math.hypot(trip.to.x - to.x, trip.to.z - to.z), step).toBeLessThan(60);
    }
    for (const step of ['defend', 'source', 'nest'] as const) {
      story.progress = { ...story.progress, step, rallied: false };
      expect(story.trip({ active: { x: 9000, y: 0, z: 9000, yaw: 0 }, knockedOut: 0, mode: 'foot', travelBlocked: () => null } as unknown as Simulation), step).toBeNull();
    }
  });

  it('puts the green glows on the beaches: dry, at the water, outside every safe area, far apart (specs/49-the-tide-things.md#glow-watch)', () => {
    const safe = townSafeAreas(world);
    const m = storyMap(world, millValleyLayout(world), garageSpots(world), safe);
    expect(m.glows.map((g) => g.name)).toEqual(['Muir Beach', 'Stinson Beach', 'Bolinas Lagoon']);
    const towns = new Map(world.places.towns.map((t) => [t.name, t]));
    for (const g of m.glows) {
      expect(world.ground(g.x, g.z, 1e4).y, g.name).toBeGreaterThan(world.waterLevel + 0.3);
      expect(world.solid(g.x, g.z, 1, -1e4, 1e4), g.name).toBeNull();
      // At the water's edge.
      let wet = false;
      for (let a = 0; a < 32 && !wet; a++) wet = world.ground(g.x + Math.cos(a * 0.196) * 25, g.z + Math.sin(a * 0.196) * 25, 1e4).y < world.waterLevel;
      expect(wet, g.name).toBe(true);
      expect(safe.every((s) => Math.hypot(g.x - s.x, g.z - s.z) > s.radius + 80), g.name).toBe(true);
    }
    // Each by its own beach.
    const near = (name: string, town: string, within: number) => {
      const g = m.glows.find((q) => q.name === name)!;
      const t = towns.get(town)!;
      expect(Math.hypot(g.x - t.x, g.z - t.z), name).toBeLessThan(within);
    };
    near('Muir Beach', 'Muir Beach', 700);
    near('Stinson Beach', 'Stinson Beach', 1500);
    near('Bolinas Lagoon', 'Bolinas', 1500);
    for (const a of m.glows) for (const b of m.glows) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2000);
  });

  it("puts Tide Pools' clusters along Muir Beach by the water, the surf off them, and the wake-up spot in Muir Beach (specs/49-the-tide-things.md#tide-pools)", () => {
    const safe = townSafeAreas(world);
    const m = storyMap(world, millValleyLayout(world), garageSpots(world), safe);
    const { eggs, surf, wake } = m.pools;
    expect(eggs).toHaveLength(3);
    expect(eggs[0]).toMatchObject({ x: m.glows[0].x, z: m.glows[0].z });
    const wetNear = (x: number, z: number, r: number) => {
      for (let a = 0; a < 32; a++) if (world.ground(x + Math.cos(a * 0.196) * r, z + Math.sin(a * 0.196) * r, 1e4).y < world.waterLevel) return true;
      return false;
    };
    eggs.forEach((e, i) => {
      expect(world.ground(e.x, e.z, 1e4).y, `egg ${i}`).toBeGreaterThan(world.waterLevel + 0.3);
      expect(world.solid(e.x, e.z, 1.5, -1e4, 1e4), `egg ${i}`).toBeNull();
      expect(wetNear(e.x, e.z, 25), `egg ${i}`).toBe(true);
      expect(safe.every((s) => Math.hypot(e.x - s.x, e.z - s.z) > s.radius + 80), `egg ${i}`).toBe(true);
      for (const o of eggs.slice(0, i)) expect(Math.hypot(e.x - o.x, e.z - o.z)).toBeGreaterThanOrEqual(12);
      if (i) expect(Math.min(...eggs.slice(0, i).map((o) => Math.hypot(e.x - o.x, e.z - o.z)))).toBeLessThanOrEqual(40);
      // Its surf point: in the water, 30–50 m off.
      const s = surf[i];
      expect(world.ground(s.x, s.z, 1e4).y, `surf ${i}`).toBeLessThan(world.waterLevel - 0.5);
      const d = Math.hypot(s.x - e.x, s.z - e.z);
      expect(d).toBeGreaterThan(29.9);
      expect(d).toBeLessThanOrEqual(50);
    });
    expect(surf).toHaveLength(3);
    // Waking: dry, open ground inside the Muir Beach safe area, near enough to walk back.
    expect(world.ground(wake.x, wake.z, 1e4).y).toBeGreaterThan(world.waterLevel + 0.5);
    expect(world.solid(wake.x, wake.z, 1.5, -1e4, 1e4)).toBeNull();
    expect(safe.some((s) => Math.hypot(wake.x - s.x, wake.z - s.z) < s.radius)).toBe(true);
    expect(Math.hypot(wake.x - eggs[0].x, wake.z - eggs[0].z)).toBeLessThan(300);
  });

  it("moors the Sea Pickle at Schoonmaker Point with Kai on the dock beside it, and floats Run the Bay's rafts out on Richardson Bay (specs/49-the-tide-things.md#run-the-bay)", () => {
    const safe = townSafeAreas(world);
    const layout = millValleyLayout(world);
    const m = storyMap(world, layout, garageSpots(world), safe);
    const pickle = layout.vehicles.find((v) => v.id === m.bay.pickle)!;
    expect(pickle.model).toBe('seaPickle');
    const marina = layout.marinas!.find((h) => h.name === 'Schoonmaker Point Marina')!;
    expect(Math.hypot(pickle.x - marina.x, pickle.z - marina.z)).toBeLessThan(150);
    // Kai on the dock's deck, beside her.
    const { kai } = m.bay;
    expect(Math.hypot(kai.x - pickle.x, kai.z - pickle.z)).toBeLessThan(8);
    expect(world.ground(kai.x, kai.z, 10).y).toBeGreaterThan(world.waterLevel + 0.2);
    expect(m.bay.rafts).toHaveLength(3);
    const boats = layout.vehicles.filter((v) => v.id.startsWith('marina-') || v.id.startsWith('anchored-'));
    m.bay.rafts.forEach((r, i) => {
      expect(world.ground(r.x, r.z, world.waterLevel - 1).y, `raft ${i}`).toBeLessThan(world.waterLevel - 2.5);
      expect(safe.every((s) => Math.hypot(r.x - s.x, r.z - s.z) > s.radius + 300), `raft ${i}`).toBe(true);
      expect(boats.every((b) => Math.hypot(r.x - b.x, r.z - b.z) > 60), `raft ${i}`).toBe(true);
      for (const o of m.bay.rafts.slice(0, i)) expect(Math.hypot(r.x - o.x, r.z - o.z)).toBeGreaterThanOrEqual(600);
    });
  });

  it("lays The Dive's pods on the floor of Horseshoe Cove's mouth, with Dee on Schoonmaker Point's dock and the wake-up on Travis Marina's (specs/49-the-tide-things.md#the-dive)", () => {
    const layout = millValleyLayout(world);
    const m = storyMap(world, layout, garageSpots(world), townSafeAreas(world));
    const { pods, dee, wake } = m.dive;
    const travis = layout.marinas!.find((h) => h.name === 'Travis Marina')!;
    const place = (name: string) => layout.places.find((p) => p.name === name)!.place;
    expect(dee).toMatchObject({ x: place('Schoonmaker Point Marina').x, z: place('Schoonmaker Point Marina').z });
    expect(wake).toMatchObject({ x: place('Travis Marina').x, z: place('Travis Marina').z });
    for (const p of [dee, wake]) expect(world.ground(p.x, p.z, 10).y).toBeGreaterThan(world.waterLevel + 0.2);
    expect(pods).toHaveLength(3);
    const moored = layout.vehicles.filter((v) => v.id.startsWith('marina-') || v.id.startsWith('anchored-'));
    pods.forEach((p, i) => {
      const floor = world.ground(p.x, p.z, world.waterLevel - 1).y;
      expect(world.waterLevel - floor, `pod ${i}`).toBeGreaterThanOrEqual(4);
      expect(world.waterLevel - floor, `pod ${i}`).toBeLessThanOrEqual(8);
      expect(p.y - floor, `pod ${i}`).toBeGreaterThan(0);
      expect(p.y - floor, `pod ${i}`).toBeLessThan(1.5);
      expect(Math.hypot(p.x - travis.x, p.z - travis.z)).toBeLessThan(600);
      expect(moored.every((v) => Math.hypot(v.x - p.x, v.z - p.z) >= 40), `pod ${i}`).toBe(true);
      if (i > 0) {
        const d = Math.hypot(p.x - pods[i - 1].x, p.z - pods[i - 1].z);
        expect(d).toBeGreaterThanOrEqual(12);
        expect(d).toBeLessThanOrEqual(20);
      }
    });
  });

  it("lays the Tide Mother's stages along Richardson Bay: off Sausalito, mid-bay and off the Mill Valley shore, with water between them (specs/49-the-tide-things.md#the-tide-mother)", () => {
    const safe = townSafeAreas(world);
    const layout = millValleyLayout(world);
    const { spots, paths, shore } = storyMap(world, layout, garageSpots(world), safe).mother;
    const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, world.waterLevel - 1).y;
    expect(spots).toHaveLength(3);
    spots.forEach((p, i) => {
      expect(depth(p.x, p.z), `spot ${i}`).toBeGreaterThanOrEqual(3);
      expect(safe.every((a) => Math.hypot(p.x - a.x, p.z - a.z) >= a.radius + 200), `spot ${i}`).toBe(true);
    });
    const sausalito = layout.places.find((p) => p.name === 'Sausalito')!.place;
    expect(Math.hypot(spots[0].x - sausalito.x, spots[0].z - sausalito.z)).toBeLessThan(1200);
    // The last 60–200 m off dry land, and her shore spot on it.
    let land = Infinity;
    for (let r = 10; r <= 250 && land === Infinity; r += 5)
      for (let k = 0; k < 72; k++) if (depth(spots[2].x + Math.cos((k / 72) * Math.PI * 2) * r, spots[2].z + Math.sin((k / 72) * Math.PI * 2) * r) <= 0) land = Math.min(land, r);
    expect(land).toBeGreaterThanOrEqual(60);
    expect(land).toBeLessThanOrEqual(200);
    expect(depth(shore.x, shore.z)).toBeLessThan(0);
    expect(world.solid(shore.x, shore.z, 0.5, -1e4, 1e4)).toBeFalsy();
    expect(Math.hypot(shore.x - spots[2].x, shore.z - spots[2].z)).toBeLessThanOrEqual(200);
    // A swim of water at least 1.5 m deep from each to the next.
    expect(paths).toHaveLength(2);
    paths.forEach((path, i) => {
      expect(path[0]).toEqual(spots[i]);
      expect(path.at(-1)).toEqual(spots[i + 1]);
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1],
          b = path[k];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 10);
        for (let j = 0; j <= n; j++) expect(depth(a.x + ((b.x - a.x) * j) / n, a.z + ((b.z - a.z) * j) / n), `path ${i} leg ${k}`).toBeGreaterThanOrEqual(1.5);
      }
    });
  });

  it('lays ambushes along the long drives: on the route, on the road, outside every safe area, in order', () => {
    const safe = townSafeAreas(world);
    const m = storyMap(world, millValleyLayout(world), garageSpots(world), safe);
    expect(m.drives.map((d) => d.step)).toEqual(['defend', 'source', 'nest', 'home']);
    expect(m.drives.map((d) => d.ambushes.map((a) => a.kind))).toEqual([['crossing'], ['pack', 'bigOne'], [], []]);
    for (const d of m.drives) {
      const route = findRoute(world, d.from, d.to, 'drive')!.points;
      // How far along the route a point is, and how far off it.
      const along = (q: { x: number; z: number }) => {
        let best = { off: Infinity, at: 0 },
          total = 0;
        for (let i = 1; i < route.length; i++) {
          const a = route[i - 1],
            b = route[i];
          const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.z - a.z) * (b.z - a.z)) / (l * l)));
          const off = Math.hypot(q.x - a.x - (b.x - a.x) * t, q.z - a.z - (b.z - a.z) * t);
          if (off < best.off) best = { off, at: total + l * t };
          total += l;
        }
        return best;
      };
      const at = d.ambushes.map((a) => along(a));
      for (const [i, a] of d.ambushes.entries()) {
        expect(at[i].off, a.kind).toBeLessThan(1);
        expect(world.roadAt(a.x, a.z), a.kind).toBeDefined();
        expect(safe.every((s) => Math.hypot(a.x - s.x, a.z - s.z) > s.radius + 59), a.kind).toBe(true);
        expect(Math.hypot(a.lurk.x - a.x, a.lurk.z - a.z)).toBeLessThan(40);
        if (i) expect(at[i].at).toBeGreaterThan(at[i - 1].at + 300);
      }
    }
  });

  // Lat/lon to world meters, as the build projects them.
  const project = (lat: number, lon: number) => ({
    x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
  });

  it('is an island: deep water all round the edge, and the real headlands and islands are land', () => {
    const t = world.terrain;
    const rim: number[] = [];
    for (let c = 0; c < t.cols; c++) rim.push(t.height(c), t.height((t.rows - 1) * t.cols + c));
    for (let r = 0; r < t.rows; r++) rim.push(t.height(r * t.cols), t.height(r * t.cols + t.cols - 1));
    expect(Math.max(...rim)).toBeLessThanOrEqual(-10);
    for (const [name, lat, lon] of [
      ['Point Bonita', 37.8157, -122.5297],
      ['Angel Island', 37.8613, -122.4325],
      ['Alcatraz', 37.8267, -122.423],
      ['Belvedere', 37.87, -122.464],
      ['Tiburon', 37.8735, -122.4566],
      ['Bolinas', 37.9094, -122.6862],
      ['the Bolinas mesa', 37.912, -122.712],
      ['Larkspur', 37.934, -122.535],
      ['Kentfield', 37.949, -122.552],
    ] as const) {
      const p = project(lat, lon);
      expect(t.heightAt(p.x, p.z), name).toBeGreaterThan(2);
    }
    // North of the made-up coast, the land is gone.
    for (const [name, lat, lon] of [
      ['Fairfax', 37.987, -122.589],
      ['San Anselmo', 37.975, -122.562],
      ['San Rafael', 37.9735, -122.5311],
      ['San Quentin', 37.938, -122.488],
      ['Point San Pablo', 37.965, -122.43],
      ['Olema Valley', 37.96, -122.76],
    ] as const) {
      const p = project(lat, lon);
      expect(t.heightAt(p.x, p.z), name).toBeLessThan(-5);
    }
  });

  it("drowns the watershed's lakes into fjords open to the sea", () => {
    const t = world.terrain;
    for (const [name, lat, lon] of [
      ['Alpine Lake', 37.94063, -122.63428],
      ['Bon Tempe Lake', 37.95519, -122.61077],
      ['Lake Lagunitas', 37.94671, -122.59639],
      ['Kent Lake', 37.95016, -122.65134],
      ['Phoenix Lake', 37.95504, -122.57624],
    ] as const) {
      const p = project(lat, lon);
      expect(t.heightAt(p.x, p.z), name).toBeLessThan(-3);
    }
    // Sailing from Lake Lagunitas down the chain, or from Phoenix Lake down its inlet, to the
    // open sea, the water never runs out: every lake's water joins the sea's.
    for (const [name, lat, lon] of [
      ['Lake Lagunitas', 37.94671, -122.59639],
      ['Phoenix Lake', 37.95504, -122.57624],
    ] as const) {
      const start = project(lat, lon);
      const seen = new Uint8Array(t.cols * t.rows);
      const queue = [Math.round((start.z - t.minZ) / t.cell) * t.cols + Math.round((start.x - t.minX) / t.cell)];
      seen[queue[0]] = 1;
      let reached = false;
      for (let head = 0; head < queue.length && !reached; head++) {
        const k = queue[head];
        if (Math.floor(k / t.cols) < 20) reached = true;
        for (const n of [k - 1, k + 1, k - t.cols, k + t.cols])
          if (n >= 0 && n < seen.length && !seen[n] && t.height(n) < -0.5) (seen[n] = 1), queue.push(n);
      }
      expect(reached, name).toBe(true);
    }
  });

  it('has no sheer steps on dry ground in the north: nothing steeper than the shores\' faces', () => {
    // The shore's rock faces rise 7 m from one 5 m grid point to the next, the old made-up
    // coast's 11 m; the island against the shore, or the ground under two roads at different
    // heights, made steps of 50–70 m.
    const t = world.terrain;
    const steps: string[] = [];
    // Except a held road's wall, spread over the water's first 25 m and eased into the ground
    // either side (specs/03-mill-valley-map.md#the-drowned-valleys): its steps stand within 40 m
    // of the water.
    const byWater = (x: number, z: number) => {
      for (let a = 0; a < 32; a++) for (let d = 5; d <= 40; d += 5) if (t.heightAt(x + Math.cos((a * Math.PI) / 16) * d, z + Math.sin((a * Math.PI) / 16) * d) < 0) return true;
      return false;
    };
    const hq = world.hq!;
    const { podium } = heroHQRules;
    const inHQPodium = (x: number, z: number) => x >= hq.x + podium.x[0] - 0.1 && x <= hq.x + podium.x[1] + 0.1 && z >= hq.z + podium.z[0] - 0.1 && z <= hq.z + podium.z[1] + 0.1;
    const c0 = Math.round((-14000 - t.minX) / t.cell),
      c1 = Math.round((-1500 - t.minX) / t.cell),
      r0 = Math.round((-9400 - t.minZ) / t.cell),
      r1 = Math.round((-2500 - t.minZ) / t.cell);
    for (let r = r0; r < r1; r++)
      for (let c = c0; c < c1; c++) {
        const i = r * t.cols + c;
        const h = t.height(i);
        if (h < 1) continue;
        // And Hero Headquarters' podium, cut into the hill, whose walls stand against the bank.
        if (inHQPodium(t.minX + c * t.cell, t.minZ + r * t.cell)) continue;
        for (const o of [i + 1, i + t.cols]) {
          const g = t.height(o);
          if (g >= 1 && Math.abs(g - h) > 20 && !byWater(t.minX + c * t.cell, t.minZ + r * t.cell)) steps.push(`${Math.round(t.minX + c * t.cell)}, ${Math.round(t.minZ + r * t.cell)}: ${h.toFixed(0)} to ${g.toFixed(0)}`);
        }
      }
    expect(steps.slice(0, 40)).toEqual([]);
  });

  it('leaves the hills north of the Meadow Club as hills: on their real slopes, with nothing on them but the two roads', () => {
    const t = world.terrain;
    // The coast runs a good 700 m north of Bolinas–Fairfax Road; between them, the ground as it
    // was, falling to the sea (the road's junction with Sky Oaks Road about 154 m up, and ridges
    // 100 m up 400–600 m north of the road, between the drowned valleys' coves).
    expect(t.heightAt(-5001, -7384)).toBeGreaterThan(140);
    expect(t.heightAt(-6400, -7800)).toBeGreaterThan(80);
    expect(t.heightAt(-5000, -7900)).toBeGreaterThan(80);
    // Neither road stops short of the other: they meet as they do, the junction a node of both.
    const at = (name: string) => new Set(world.edges.filter((e) => e.name === name).flatMap((e) => [e.a, e.b]));
    const fb = at('Fairfax-Bolinas Road'),
      oaks = at('Sky Oaks Road');
    const joined = [...fb].filter((n) => oaks.has(n)).map((n) => world.nodes[n]);
    expect(joined.some((p) => Math.hypot(p.x + 5001, p.z + 7384) < 40)).toBe(true);
    // No piece of Fairfax north of them: no buildings, and no other road.
    const north = (p: Point) => p.z < -7750 && p.x > -7500 && p.x < -3800;
    expect(world.buildings.filter((b) => b.ring.some(north)).length).toBe(0);
    const others = world.edges.filter((e) => !['Fairfax-Bolinas Road', 'Sky Oaks Road'].includes(e.name) && e.points.some(north));
    expect(others.map((e) => `${e.name} at ${Math.round(e.points[0].x)}, ${Math.round(e.points[0].z)}`)).toEqual([]);
  });

  it('rings Bald Hill with water: no dry ground within 60 m of the island that isn\'t the island', () => {
    // Its south end ran on along a ridge just under 170 m; without the moat the island stood
    // 5 m high against the mainland's cut shore, 60 m up, a sheer slot between them.
    const t = world.terrain;
    const at = (x: number, z: number) => t.heightAt(x, z);
    for (let z = -5960; z <= -5780; z += 5) {
      const row: number[] = [];
      for (let x = -2820; x <= -2620; x += 5) row.push(at(x, z));
      for (let i = 1; i < row.length; i++) if (row[i] >= 1 && row[i - 1] >= 1) expect(Math.abs(row[i] - row[i - 1]), `${-2820 + i * 5}, ${z}`).toBeLessThan(20);
    }
  });

  it('keeps the roads over the new shores as gentle as they were: they hold their height', () => {
    const t = world.terrain;
    // Every 20 m stretch on dry ground, steeper than `limit`: north of the Meadow Club too, where
    // the made-up coast once cut the hills away under Bolinas–Fairfax and Sky Oaks Roads.
    const steep = (name: string, limit: number) => {
      let n = 0,
        stretches = 0;
      for (const e of world.edges.filter((e) => e.name === name && !e.deck)) {
        // Along the whole piece, however close its points.
        const at: number[] = [0];
        for (let i = 1; i < e.points.length; i++) at.push(at[i - 1] + Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].z - e.points[i - 1].z));
        const pointAt = (s: number) => {
          let i = 1;
          while (i < e.points.length - 1 && at[i] < s) i++;
          const a = e.points[i - 1],
            b = e.points[i];
          const f = at[i] > at[i - 1] ? (s - at[i - 1]) / (at[i] - at[i - 1]) : 0;
          return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
        };
        for (let d = 0; d + 20 <= at[at.length - 1]; d += 10) {
          const p0 = pointAt(d),
            p1 = pointAt(d + 20);
          const h0 = t.heightAt(p0.x, p0.z),
            h1 = t.heightAt(p1.x, p1.z);
          if (h0 < 0.5 || h1 < 0.5) continue;
          stretches++;
          if (Math.abs(h1 - h0) / 20 > limit) n++;
        }
      }
      expect(stretches, name).toBeGreaterThan(50);
      return n;
    };
    expect(steep('Ridgecrest Boulevard', 0.25)).toBe(0);
    expect(steep('East Ridgecrest Boulevard', 0.25)).toBe(0);
    // Only where they reach the water's edge.
    expect(steep('Fairfax-Bolinas Road', 0.3)).toBeLessThanOrEqual(4);
    expect(steep('Sky Oaks Road', 0.3)).toBeLessThanOrEqual(4);
  });

  it('drowns the valleys either side of the Meadow Club, keeping its peninsula, its roads and Bald Hill', () => {
    const t = world.terrain;
    for (const [name, lat, lon] of [
      ["Kent Lake's valley", 37.9502, -122.6513],
      ['Carson Creek', 37.968, -122.665],
      ['Deer Park', 37.9655, -122.5915],
      ["Bald Hill's west slope", 37.9675, -122.5880],
    ] as const) {
      const p = project(lat, lon);
      expect(t.heightAt(p.x, p.z), name).toBeLessThan(-1);
    }
    // Bald Hill's top stands above the sea, an island.
    expect(t.heightAt(-2840, -6780)).toBeGreaterThan(150);
    // The Meadow Club, and the roads either side of it, stand on dry ground, with none of the new
    // water within 40 m of them: only the fjords reach them, at Alpine Dam.
    for (const [x, z] of [
      [-6000, -7000],
      [-5600, -6800],
      [-6400, -7200],
    ])
      expect(t.heightAt(x, z), `${x}, ${z}`).toBeGreaterThan(2);
    for (const [name, length] of [
      ['Fairfax-Bolinas Road', 15900],
      ['Sky Oaks Road', 1850],
    ] as const) {
      const edges = world.edges.filter((e) => e.name === name);
      expect(edges.reduce((sum, e) => sum + e.length, 0), name).toBeGreaterThan(length);
      for (const e of edges)
        for (const p of e.points)
          for (let a = 0; a < 8; a++) {
            const x = p.x + Math.cos((a * Math.PI) / 4) * 40,
              z = p.z + Math.sin((a * Math.PI) / 4) * 40;
            if (t.heightAt(x, z) < 0) expect(waterName(x, z), `${name} at ${Math.round(p.x)}, ${Math.round(p.z)}`).toBe('Lagunitas Fjord');
          }
    }
    // The coast between Bolinas Ridge and Ross, in and out of the valleys, is far longer than
    // its guide: count the edges between dry and wet points, less a staircase's overcount.
    const guide = watershedRia.guide.filter(([, , strength]: number[]) => strength > 0);
    let guideLength = 0;
    for (let i = 1; i < guide.length; i++) guideLength += Math.hypot(guide[i][0] - guide[i - 1][0], guide[i][1] - guide[i - 1][1]);
    let edges = 0;
    for (let r = 1; r < t.rows; r++)
      for (let c = 1; c < t.cols; c++) {
        const x = t.minX + c * t.cell,
          z = t.minZ + r * t.cell;
        if (x < -12500 || x > -2200 || z < -8500 || z > -3000) continue;
        const k = r * t.cols + c;
        const dry = t.height(k) > 0;
        for (const n of [k - 1, k - t.cols]) {
          if (t.height(n) > 0 === dry) continue;
          const wet = dry ? n : k;
          const wx = t.minX + (wet % t.cols) * t.cell,
            wz = t.minZ + Math.floor(wet / t.cols) * t.cell;
          if (waterName(wx, wz) !== 'Lagunitas Fjord') edges++;
        }
      }
    expect(edges * t.cell * (Math.PI / 4)).toBeGreaterThan(2 * guideLength);
  });

  it('crosses the drowned dams on bridges: Bolinas–Fairfax Road runs whole from Ridgecrest Boulevard to the Meadow Club', () => {
    const t = world.terrain;
    // Its old line along Alpine Lake's west shore is back, so it's one road, with no dead end
    // round the fjord.
    const fb = world.edges.filter((e) => e.name === 'Fairfax-Bolinas Road');
    expect(fb.reduce((sum, e) => sum + e.length, 0)).toBeGreaterThan(15900 + 3400);
    const degree = new Map<number, number>();
    for (const e of world.edges) if (e.kind <= Kind.Track || e.kind === Kind.Link) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const e of fb)
      for (const [n, p] of [
        [e.a, e.points[0]],
        [e.b, e.points[e.points.length - 1]],
      ] as const)
        if (p.x > -8400 && p.x < -7000 && p.z > -5700 && p.z < -3200) expect(degree.get(n), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(1);
    // Where Alpine Dam stood, a bridge at the road's own height, high over the water, on its own
    // ground at both ends.
    for (const [name, x, z] of [['Fairfax-Bolinas Road', -7836, -3760]] as const) {
      // The whole bridge: its deck pieces joined end to end, and the ends not shared.
      const decks = world.edges.filter((e) => e.name === name && e.deck);
      const first = decks.find((e) => e.points.some((p) => Math.hypot(p.x - x, p.z - z) < 80));
      expect(first, name).toBeDefined();
      const group = new Set([first!]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const e of decks) if (!group.has(e) && [...group].some((g) => [g.a, g.b].some((n) => n === e.a || n === e.b))) group.add(e), (grew = true);
      }
      const uses = new Map<number, number>();
      for (const e of group) for (const n of [e.a, e.b]) uses.set(n, (uses.get(n) ?? 0) + 1);
      const ends = [...group].flatMap((e) => [[e.a, e.points[0]] as const, [e.b, e.points[e.points.length - 1]] as const]).filter(([n]) => uses.get(n) === 1).map(([, p]) => p);
      expect(ends.length, name).toBe(2);
      const bridge = { deck: [...group].flatMap((e) => e.deck!), points: [...group].flatMap((e) => e.points) };
      for (const p of ends) expect(t.heightAt(p.x, p.z), `${name} bank`).toBeGreaterThan(180);
      // A gentle curve from rim to rim, not the road's mapped line down off the dam into the
      // gorge and back (whose hairpins high in the air would throw a car off the side), nor a
      // straight span the road turns square onto at each end: no tighter than 300 m round, and
      // at each end running on the way the road runs beyond it, within 15°.
      const deckLength = [...group].reduce((sum, e) => sum + e.length, 0);
      expect(deckLength, name).toBeLessThan(Math.hypot(ends[0].x - ends[1].x, ends[0].z - ends[1].z) * 1.1);
      const line = orderedLine([...group]);
      expect(tightest(line), name).toBeGreaterThan(300);
      for (const end of [line[0], line[line.length - 1]]) {
        const inner = line[0] === end ? line[Math.min(line.length - 1, 4)] : line[Math.max(0, line.length - 5)];
        const beyond = fb.filter((e) => !group.has(e)).flatMap((e) => e.points).filter((p) => Math.hypot(p.x - end.x, p.z - end.z) > 15 && Math.hypot(p.x - end.x, p.z - end.z) < 40);
        expect(beyond.length, `${name} beyond ${Math.round(end.x)}`).toBeGreaterThan(0);
        const out = beyond.reduce((a, b) => (Math.hypot(b.x - end.x, b.z - end.z) < Math.hypot(a.x - end.x, a.z - end.z) ? b : a));
        expect(angleBetween([end.x - inner.x, end.z - inner.z], [out.x - end.x, out.z - end.z]), `${name} at ${Math.round(end.x)}`).toBeLessThan(15);
      }
      // The road's old line down into the gorge, to its hairpin at the foot of the dam, is gone.
      expect(fb.flatMap((e) => e.points).filter((p) => p.x > -7960 && p.x < -7880 && p.z > -3470 && p.z < -3330)).toEqual([]);
      expect(Math.min(...bridge!.deck!), name).toBeGreaterThan(180);
      expect(bridge!.points.some((p) => t.heightAt(p.x, p.z) < 0), `${name} over water`).toBe(true);
    }
  });

  it('joins the fjords by channels down their creeks\' valleys, not straight cuts, and fills Lake Lagunitas\'s south arm', () => {
    const t = world.terrain;
    // The ridge the old straight cut from Kent Sound to Alpine Dam ran through (280 m up) stands
    // again: the channel winds round by Lagunitas Creek.
    expect(t.heightAt(-8300, -4130)).toBeGreaterThan(60);
    // Below Alpine Dam the creek's gorge is water, under the bridge.
    expect(t.heightAt(-7860, -3760)).toBeLessThan(-1);
    // Lake Lagunitas's south arm is land; its basin is still water.
    expect(t.heightAt(-4230, -4260)).toBeGreaterThan(20);
    expect(t.heightAt(-4050, -4480)).toBeLessThan(-3);
  });

  it('runs Phoenix Ridge Road on from Sky Oaks Road the way it heads, and Duxbury Point Road round into Shoreline Highway: no switchback, no square turn', () => {
    const t = world.terrain;
    /** The direction a road's edges leave `node` by, over their first 25 m. */
    const leaving = (name: string, node: number) =>
      world.edges
        .filter((e) => e.name === name && (e.a === node || e.b === node))
        .map((e) => {
          const pts = e.a === node ? e.points : [...e.points].reverse();
          const far = pts.find((p) => Math.hypot(p.x - pts[0].x, p.z - pts[0].z) >= 25) ?? pts[pts.length - 1];
          return [far.x - pts[0].x, far.z - pts[0].z] as [number, number];
        });
    const shared = (a: string, b: string) => {
      const ends = new Set(world.edges.filter((e) => e.name === a).flatMap((e) => [e.a, e.b]));
      return [...new Set(world.edges.filter((e) => e.name === b).flatMap((e) => [e.a, e.b]))].filter((n) => ends.has(n));
    };
    for (const [road, street] of [
      ['Phoenix Ridge Road', 'Sky Oaks Road'],
      ['Duxbury Point Road', 'Shoreline Highway'],
    ] as const) {
      const nodes = shared(road, street);
      expect(nodes.length, road).toBe(1);
      const out = leaving(road, nodes[0])[0];
      // Arriving along the street, the road carries on within 35° of the way it was heading.
      const ways = leaving(street, nodes[0]);
      const best = Math.min(...ways.map((w) => angleBetween([-w[0], -w[1]], out)));
      expect(best, road).toBeLessThan(35);
    }
    // Phoenix Ridge Road leaves Sky Oaks Road at its junction on the shelf, not at the far end of its spur.
    const [oaks] = shared('Phoenix Ridge Road', 'Sky Oaks Road');
    const n = world.nodes[oaks];
    expect(Math.hypot(n.x + 4219, n.z + 5053)).toBeLessThan(40);
    // It heads on south-east over the ravine below the shelf, never back north down it.
    for (const e of world.edges.filter((e) => e.name === 'Phoenix Ridge Road')) for (const p of e.points) expect(p.z, `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(-5070);
    // Sky Oaks Road runs on down its spur, dry, to the car park above Lake Lagunitas.
    const spur = world.edges.filter((e) => e.name === 'Sky Oaks Road').flatMap((e) => e.points);
    const end = spur.reduce((a, p) => (Math.hypot(p.x + 4335, p.z + 4844) < Math.hypot(a.x + 4335, a.z + 4844) ? p : a));
    expect(Math.hypot(end.x + 4335, end.z + 4844)).toBeLessThan(15);
    for (const p of spur.filter((p) => p.z > -5030)) expect(t.heightAt(p.x, p.z), `${Math.round(p.x)}, ${Math.round(p.z)}`).toBeGreaterThan(200);
    // ...on its shelf, not a fin: the ground 40 m either side of it is still over 120 m up.
    for (const p of spur.filter((p) => p.z > -5000 && p.z < -4870))
      for (const side of [-40, 40]) expect(t.heightAt(p.x + side, p.z), `${Math.round(p.x + side)}, ${Math.round(p.z)}`).toBeGreaterThan(120);
    // At the Duxbury junction the old corner is dirt: Shoreline Highway's piece up to it and the
    // track on from it.
    const corner = world.edges.filter((e) => e.kind === Kind.Track && e.points.some((p) => Math.hypot(p.x + 13780, p.z + 3894) < 3));
    expect(corner.length).toBeGreaterThanOrEqual(2);
  });

  it('is as busy as downtown for its roads: the full town at the start, a handful by Duxbury Point Light', () => {
    const town = townSystems(world, { cars: 70, people: 80, benches: [], night: () => false });
    const start = world.places.start;
    town.traffic.spawnAll(start, 25, 800);
    expect(town.traffic.cars.length).toBeGreaterThanOrEqual(69);
    expect(town.traffic.people.length).toBeGreaterThanOrEqual(78);
    // Not only at the start: on nine streets in ten within 1 km of it, nearly the full town.
    const downtown = world.edges.flatMap((e) => e.points).filter((p) => Math.hypot(p.x - start.x, p.z - start.z) < 1000);
    const room = downtown.map((p) => town.traffic.room(p));
    const tenth = (of: number[]) => of.sort((a, b) => a - b)[Math.floor(of.length / 10)];
    expect(tenth(room.map((r) => r.cars))).toBeGreaterThanOrEqual(60);
    expect(tenth(room.map((r) => r.people))).toBeGreaterThanOrEqual(64);
    const light = world.lighthouse!;
    town.traffic.spawnAll(light, 25, 800);
    expect(town.traffic.cars.length).toBeGreaterThan(0);
    expect(town.traffic.cars.length).toBeLessThanOrEqual(8);
    expect(town.traffic.people.length).toBeGreaterThan(0);
    expect(town.traffic.people.length).toBeLessThanOrEqual(16);
  });

  it('makes up the roads the drowned coast needs: joined at both ends, gently graded, dry or bridged', () => {
    const t = world.terrain;
    const degree = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const [name, km, joins] of [
      ['Duxbury Point Road', 2.5, ['Shoreline Highway', 'Mesa Road']],
      ['Lighthouse Road', 0.25, ['Mesa Road']],
      ['Phoenix Ridge Road', 3, ['Sky Oaks Road', 'Phoenix Road']],
      ['Shore Drive', 0.7, ['Lagunitas Road', 'Sir Francis Drake Boulevard']],
      ['Phoenix Landing Road', 0.2, ['Lagunitas Road']],
    ] as const) {
      const road = world.edges.filter((e) => e.name === name);
      expect(road.reduce((sum, e) => sum + e.length, 0), name).toBeGreaterThan(km * 1000);
      // Its own pieces join end to end, and it meets each street it joins.
      const ends = new Map<number, number>();
      for (const e of road) for (const n of [e.a, e.b]) ends.set(n, (ends.get(n) ?? 0) + 1);
      const loose = [...ends].filter(([, c]) => c === 1).map(([n]) => n);
      expect(loose.length, name).toBe(2);
      for (const street of joins) expect(world.edges.some((e) => e.name === street && loose.some((n) => n === e.a || n === e.b)), `${name} meets ${street}`).toBe(true);
      // It never turns more than 150° within 80 m: no switchback knotted into a curl.
      // A new junction can split a road, appending its second piece after
      // the original edges. Walk connected pieces in road order.
      const first = road.find(e => loose.includes(e.a))!;
      const line = [...first.points];
      let last = first;
      for (let n = 1; n < road.length; n++) {
        last = road.find(e => e.a === last.b)!;
        line.push(...last.points.slice(1));
      }
      for (let i = 0; i < line.length; i++) {
        let turn = 0;
        for (let j = i + 2, run = 0; j < line.length && run < 80; j++) {
          run += Math.hypot(line[j].x - line[j - 1].x, line[j].z - line[j - 1].z);
          const h0 = Math.atan2(line[j - 1].z - line[j - 2].z, line[j - 1].x - line[j - 2].x),
            h1 = Math.atan2(line[j].z - line[j - 1].z, line[j].x - line[j - 1].x);
          if (Math.hypot(line[j].x - line[j - 1].x, line[j].z - line[j - 1].z) < 0.5 || Math.hypot(line[j - 1].x - line[j - 2].x, line[j - 1].z - line[j - 2].z) < 0.5) continue;
          turn += ((h1 - h0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
          expect(Math.abs(turn), `${name} at ${Math.round(line[i].x)}, ${Math.round(line[i].z)}`).toBeLessThan((150 * Math.PI) / 180);
        }
      }
      // Except within 50 m of its ends, where it meets its street on that street’s own grading.
      const tips = road.flatMap((e) => [[e.a, e.points[0]] as const, [e.b, e.points[e.points.length - 1]] as const]).filter(([n]) => loose.includes(n)).map(([, p]) => p);
      for (const e of road) {
        const pts = e.points;
        for (let i = 1; i < pts.length; i++) {
          if (tips.some((q) => Math.hypot(pts[i].x - q.x, pts[i].z - q.z) < 50)) continue;
          const y = (p: Point, k: number) => (e.deck ? e.deck[k] : t.heightAt(p.x, p.z));
          const run = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
          if (run > 3) expect(Math.abs(y(pts[i], i) - y(pts[i - 1], i - 1)) / run, `${name} grade at ${Math.round(pts[i].x)}, ${Math.round(pts[i].z)}`).toBeLessThan(0.14);
          if (!e.deck) expect(t.heightAt(pts[i].x, pts[i].z), `${name} dry at ${Math.round(pts[i].x)}, ${Math.round(pts[i].z)}`).toBeGreaterThan(0.5);
        }
      }
    }
  });

  it("walls Shore Drive off from the sea, with nothing left between them, and levels the lighthouse's pad", () => {
    const t = world.terrain;
    expect(world.seawalls.length).toBe(1);
    const wall = world.seawalls[0];
    const drive = world.edges.filter((e) => e.name === 'Shore Drive').flatMap((e) => e.points);
    expect(wall.length).toBeGreaterThan(50);
    for (const p of wall) {
      // Beside the road, a little above it.
      const near = Math.min(...drive.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
      expect(near).toBeLessThan(5);
      expect(p.top - t.heightAt(p.x, p.z)).toBeGreaterThan(0.5);
    }
    // No building between the drive and the water.
    const seaward = (x: number, z: number) => {
      let best = 0,
        d = Infinity;
      drive.forEach((q, i) => {
        const dd = Math.hypot(q.x - x, q.z - z);
        if (dd < d) (d = dd), (best = i);
      });
      if (best === 0 || best === drive.length - 1 || d > 200) return false;
      const a = drive[best - 1],
        b = drive[best];
      return (x - a.x) * (b.z - a.z) - (z - a.z) * (b.x - a.x) > 0;
    };
    for (const b of world.buildings) if (Math.abs(b.ring[0].x + 600) < 700) expect(seaward(b.ring[0].x, b.ring[0].z), `${Math.round(b.ring[0].x)}, ${Math.round(b.ring[0].z)}`).toBe(false);
    // The pad: level, on the bluff, with Lighthouse Road reaching it.
    const pad = world.lighthouse!;
    expect(pad.name).toBe('Duxbury Point Light');
    expect(pad.y).toBeGreaterThan(20);
    for (let a = 0; a < 12; a++)
      for (const r of [0, 10, 20]) expect(t.heightAt(pad.x + Math.cos(a) * r, pad.z + Math.sin(a) * r)).toBeCloseTo(pad.y, 0);
    const road = world.edges.filter((e) => e.name === 'Lighthouse Road').flatMap((e) => e.points);
    expect(Math.min(...road.map((p) => Math.hypot(p.x - pad.x, p.z - pad.z)))).toBeLessThan(pad.radius);
    // Phoenix Landing's car park: level at the water, with its road ending on it.
    for (let a = 0; a < 12; a++) for (const r of [0, 6, 12]) expect(t.heightAt(landingPad.x + Math.cos(a) * r, landingPad.z + Math.sin(a) * r), `car park ${a} ${r}`).toBeCloseTo(landingPad.y, 0);
    const lane = world.edges.filter((e) => e.name === 'Phoenix Landing Road').flatMap((e) => e.points);
    expect(Math.min(...lane.map((p) => Math.hypot(p.x - landingPad.x, p.z - landingPad.z)))).toBeLessThan(landingPad.radius);
  });

  it('wraps the cut highways round into other roads', () => {
    const named = (name: string) => world.edges.filter((e) => e.name === name);
    const nodesOf = (name: string) => new Set(named(name).flatMap((e) => [e.a, e.b]));
    const meets = (a: string, b: string) => [...nodesOf(a)].some((n) => nodesOf(b).has(n));
    // Shoreline Highway turns into Bolinas–Fairfax Road and Olema–Bolinas Road at the head of
    // the lagoon, and Bolinas–Fairfax Road climbs to Ridgecrest Boulevard.
    expect(meets('Shoreline Highway', 'Fairfax-Bolinas Road')).toBe(true);
    expect(meets('Shoreline Highway', 'Olema Bolinas Road')).toBe(true);
    expect(meets('Fairfax-Bolinas Road', 'Ridgecrest Boulevard')).toBe(true);
    // US 101 ends at Greenbrae on Sir Francis Drake Boulevard, which runs on to College Avenue.
    expect(meets('Sir Francis Drake Boulevard', 'College Avenue')).toBe(true);
    // No driveable road runs off into the sea north of the old map: every dead end of these
    // roads stands well clear of the water.
    const degree = new Map<number, number>();
    for (const e of world.edges) if (e.kind <= Kind.Track || e.kind === Kind.Link) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const name of ['Shoreline Highway', 'US 101', 'Redwood Highway', 'Sir Francis Drake Boulevard', 'Fairfax-Bolinas Road', 'Magnolia Avenue'])
      for (const e of named(name))
        for (const [n, p] of [
          [e.a, e.points[0]],
          [e.b, e.points[e.points.length - 1]],
        ] as const) {
          if (degree.get(n) !== 1) continue;
          let wet = false;
          for (let a = 0; a < 8; a++) if (world.terrain.heightAt(p.x + Math.cos(a) * 40, p.z + Math.sin(a) * 40) < -0.5) wet = true;
          expect(wet, `${name} ends in the sea at ${Math.round(p.x)}, ${Math.round(p.z)}`).toBe(false);
        }
  });

  it('ends the land in the north in a made-up coast of cliffs and beaches, with nothing in the sea', () => {
    const t = world.terrain;
    // Walking south from the north edge down each column, to the first dry ground.
    const cliffs: number[] = [];
    let beaches = 0,
      columns = 0;
    for (let c = 100; c < t.cols - 100; c += 20) {
      // Only where the land runs to the made-up coast: from Palomarin to Greenbrae.
      const x = t.minX + c * t.cell;
      if (x < -16500 || x > 2500) continue;
      let r = 0;
      while (r < t.rows && t.height(r * t.cols + c) <= 0) r++;
      columns++;
      const h = (dr: number) => t.height((r + dr) * t.cols + c);
      cliffs.push(Math.max(...[2, 4, 6, 8, 10, 12].map(h)) - h(0));
      if (h(6) - h(0) < 4) beaches++;
    }
    expect(columns).toBeGreaterThan(100);
    expect(cliffs.filter((rise) => rise > 40).length).toBeGreaterThan(50);
    expect(beaches).toBeGreaterThan(10);
    // North of the old map, where the coast and the fjords are made up, nothing stands in the sea.
    const nearEdge = (p: { x: number; z: number }) => p.z < -2500;
    for (const e of world.edges)
      if (!e.deck) for (const p of e.points) if (nearEdge(p)) expect(t.heightAt(p.x, p.z), e.name).toBeGreaterThan(0);
    for (const b of world.buildings) for (const p of b.ring) if (nearEdge(p)) expect(t.heightAt(p.x, p.z)).toBeGreaterThan(0);
    const trees = world.trees!;
    for (let i = 0; i < trees.count; i++)
      if (nearEdge({ x: trees.x[i], z: trees.z[i] })) expect(t.heightAt(trees.x[i], trees.z[i])).toBeGreaterThan(0.5);
  });

  it('leaves out the Golden Gate Bridge, and forks US 101 onto Alexander Avenue and Conzelman Road', () => {
    expect(world.edges.some((e) => e.name === 'Golden Gate Bridge')).toBe(false);
    // Down 101 southbound from Sausalito, through the open cut where the Waldo Tunnel was.
    const outOf = new Map<number, typeof world.edges>();
    const into = new Map<number, number>();
    for (const e of world.edges) {
      for (const [from, to] of e.oneway ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]]) {
        if (!outOf.has(from)) outOf.set(from, []);
        outOf.get(from)!.push(e);
        into.set(to, (into.get(to) ?? 0) + 1);
      }
    }
    const marinCity = project(37.865, -122.512);
    const south = world.edges
      .filter((e) => e.kind === Kind.Motorway && e.oneway && e.points[e.points.length - 1].z > e.points[0].z)
      .sort((a, b) => Math.hypot(a.points[0].x - marinCity.x, a.points[0].z - marinCity.z) - Math.hypot(b.points[0].x - marinCity.x, b.points[0].z - marinCity.z))[0];
    // Along the motorway and its ramps, then up to 250 m along the streets they lead onto.
    const best = new Map<number, number>([[south.b, 0]]);
    const queue: [number, number][] = [[south.b, 0]];
    const reached = new Set<string>();
    while (queue.length) {
      const [n, street] = queue.shift()!;
      for (const e of outOf.get(n) ?? []) {
        const highway = e.kind === Kind.Motorway || e.kind === Kind.Link;
        if (!highway) reached.add(e.name);
        const further = highway && street === 0 ? 0 : street + e.length;
        if (further > 250) continue;
        const next = e.oneway || e.a === n ? e.b : e.a;
        if ((best.get(next) ?? Infinity) <= further) continue;
        best.set(next, further);
        queue.push([next, further]);
      }
    }
    expect([...reached]).toEqual(expect.arrayContaining(['Alexander Avenue', 'Conzelman Road']));
    // No motorway or ramp near the old bridge leads nowhere, or comes from nowhere.
    const bridgeEnd = project(37.8323, -122.4809);
    for (const e of world.edges) {
      if ((e.kind !== Kind.Motorway && e.kind !== Kind.Link) || !e.oneway) continue;
      if (!e.points.some((p) => Math.hypot(p.x - bridgeEnd.x, p.z - bridgeEnd.z) < 800)) continue;
      expect(outOf.get(e.b)?.length ?? 0, `${e.name} ${e.index}`).toBeGreaterThan(0);
      expect(into.get(e.a) ?? 0, `${e.name} ${e.index}`).toBeGreaterThan(0);
    }
  });

  it('makes all of Richardson Bay water, out to the coastline, and keeps the seaplane dock by its hangar', () => {
    const water = (lat: number, lon: number) => {
      const p = project(lat, lon);
      return world.waterLevel - world.terrain.heightAt(p.x, p.z);
    };
    // The mud flats the elevation data has a little above the sea: off Seaplane Adventures,
    // off Strawberry, along the Tiburon shore, Pickleweed Inlet and the bay's north end.
    for (const [name, lat, lon] of [
      ['off Seaplane Adventures', 37.87977, -122.51157],
      ['off Strawberry', 37.89391, -122.50104],
      ['Pickleweed Inlet', 37.8883, -122.52125],
      ['off Blackie\'s Pasture', 37.89436, -122.4888],
      ['off Sausalito', 37.86202, -122.48823],
    ] as const)
      expect(water(lat, lon), name).toBeGreaterThan(0.5);
    // The seaplane dock stands in it, off the hangar.
    const layout = millValleyLayout(world);
    const base = layout.places.find((p) => p.name === 'Manzanita Seaplane Base')!.place;
    expect(Math.hypot(base.x - seaplaneAnchor.x, base.z - seaplaneAnchor.z)).toBeLessThan(150);
  });

  it('lays Bothin Marsh level just above the water, cut by Coyote Creek and its tidal channels', () => {
    const t = world.terrain;
    // The marsh's middle: low, level and wetland underfoot.
    const marsh = project(37.88269, -122.51992);
    const y = t.heightAt(marsh.x, marsh.z);
    expect(y).toBeGreaterThan(0.15);
    expect(y).toBeLessThan(0.6);
    expect(world.surfaceAt(marsh.x, marsh.z, y)).toBe('mud');
    // Across the marsh there is both marsh and water.
    let wet = 0,
      marshy = 0;
    for (let lat = 37.878; lat <= 37.886; lat += 0.0003)
      for (let lon = -122.526; lon <= -122.516; lon += 0.0003) {
        const p = project(lat, lon);
        const h = t.heightAt(p.x, p.z);
        if (h < 0) wet++;
        else if (h < 0.6 && (t.coverAt(p.x, p.z) & 15) === 4) marshy++;
      }
    expect(marshy).toBeGreaterThan(30);
    expect(wet).toBeGreaterThan(30);
  });

  it('cuts the Waldo Tunnel open so US 101 climbs gently over the hill', () => {
    const [n, s] = [project(37.846, -122.4863), project(37.8433, -122.4857)];
    const mid = { x: (n.x + s.x) / 2, z: (n.z + s.z) / 2 };
    // Both carriageways cross the middle of where the tunnel was.
    const through = world.edges.filter(
      (e) =>
        e.kind === Kind.Motorway &&
        e.points.some((p, i) => i > 0 && (p.z - mid.z) * (e.points[i - 1].z - mid.z) <= 0 && Math.abs((p.x + e.points[i - 1].x) / 2 - mid.x) < 60),
    );
    expect(through.length).toBeGreaterThanOrEqual(2);
    // The road runs at the bottom of the cut, not over the hill.
    for (const e of through) {
      const p = e.points.reduce((best, q) => (Math.hypot(q.x - mid.x, q.z - mid.z) < Math.hypot(best.x - mid.x, best.z - mid.z) ? q : best));
      expect(world.ground(p.x, p.z, 1e4).y - world.terrain.heightAt(p.x, p.z)).toBeLessThan(1);
    }
    for (const e of through)
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const run = Math.hypot(b.x - a.x, b.z - a.z);
        if (run < 5) continue;
        const rise = Math.abs(world.ground(b.x, b.z, 1e4).y - world.ground(a.x, a.z, 1e4).y);
        expect(rise / run).toBeLessThan(0.08);
      }
  });

  it('reaches over the mountain to Stinson Beach and Bolinas, south to Muir Beach and across the bay to Sausalito and Tiburon', () => {
    // Lat/lon to world meters, as the build projects them.
    const at = (lat: number, lon: number) => ({
      x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
      z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
    });
    const t = world.terrain;
    for (const p of [at(37.9005, -122.6444), at(37.8624, -122.5797), at(37.8562, -122.4789)]) {
      expect(p.x).toBeGreaterThan(t.minX + 500);
      expect(p.x).toBeLessThan(t.maxX - 500);
      expect(p.z).toBeLessThan(t.maxZ - 500);
    }
    const centers = [at(37.90055, -122.64435), at(37.8609, -122.5768), at(37.8566, -122.4782), at(37.8735, -122.4566), at(37.9094, -122.6862)];
    expect(world.places.towns.map((t) => t.name)).toEqual(['Stinson Beach', 'Muir Beach', 'Sausalito', 'Tiburon', 'Bolinas']);
    // Each on its main street's sidewalk.
    expect(world.places.towns.map((t) => t.street)).toEqual(['Shoreline Highway', 'Pacific Way', 'Bridgeway', 'Tiburon Boulevard', 'Wharf Road']);
    world.places.towns.forEach((town, i) => {
      expect(Math.hypot(town.x - centers[i].x, town.z - centers[i].z), town.name).toBeLessThan(250);
      expect(world.ground(town.x, town.z, 1e4).y, town.name).toBeGreaterThan(world.waterLevel + 0.3);
    });
    const names = new Set(world.edges.map((e) => e.name));
    for (const road of ['Shoreline Highway', 'Panoramic Highway', 'Bridgeway']) expect(names).toContain(road);
    expect(millValleyLayout(world).places.map((p) => p.name)).toEqual(expect.arrayContaining(['Stinson Beach', 'Muir Beach', 'Sausalito', 'Tiburon']));
  });

  it('opens Stinson Beach and Muir Beach to the Pacific swell, and shelters Bolinas Lagoon and Richardson Bay', () => {
    const at = (lat: number, lon: number) => ({
      x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
      z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
    });
    const ocean = oceanField(world.terrain, { openSea: pacificEdge });
    const open = (p: { x: number; z: number }) => exposureAt(ocean, p.x, p.z);
    // Offshore of each beach.
    expect(open(at(37.8925, -122.648))).toBeGreaterThan(0.8);
    expect(open(at(37.8565, -122.582))).toBeGreaterThan(0.8);
    expect(open(at(37.908, -122.664))).toBeLessThan(0.1); // Bolinas Lagoon
    expect(open(at(37.875, -122.49))).toBeLessThan(0.1); // Richardson Bay
    expect(open(at(37.8575, -122.475))).toBeLessThan(0.1); // off Sausalito
    // Walking from Stinson Beach's main street out to sea: the beach shelves gently, so open
    // water under 4.5 m deep (where the surf breaks) runs out at least 50 m from the sand.
    const town = world.places.towns[0];
    let shore = -1,
      surfZone = 0;
    for (let s = 0; s < 1000; s += 5) {
      const x = town.x - 0.43 * s,
        z = town.z + 0.9 * s;
      const depth = -world.terrain.heightAt(x, z);
      if (depth <= 0) continue;
      if (shore < 0) shore = s;
      if (depth < 4.5 && exposureAt(ocean, x, z) > 0.5) surfZone = s - shore;
      else if (depth >= 4.5) break;
    }
    expect(shore).toBeGreaterThan(0);
    expect(surfZone).toBeGreaterThan(50);
  });

  it('keeps the trail pickup on all four wheels pulling away from the trailhead, at any frame rate', () => {
    // A sliver of a physics substep at the end of a 100 Hz frame made the dampers spike, and
    // the rear wheels flickered to no load at all.
    const speeds: number[] = [];
    for (const dt of [1 / 144, 1 / 100, 1 / 75, 1 / 60, 1 / 50]) {
      const game = new Simulation(world, millValleyLayout(world));
      game.resume();
      Object.assign(game.walker, game.entryPoint('pickup', -1));
      game.interact();
      expect(game.mode).toBe('pickup');
      const keys = new Set(['KeyW']);
      const car = game.car!;
      let lightest = Infinity;
      for (let frame = 0; frame < Math.round(2 / dt); frame++) {
        game.step(dt, keys);
        if (frame * dt > 0.2) lightest = Math.min(lightest, ...car.wheels.map((w) => (w.contact ? w.load : 0)));
      }
      expect(lightest, `at ${Math.round(1 / dt)} Hz`).toBeGreaterThan(3000);
      // A 0.47 g launch gives 9.22 m/s in 2 s before road load and the residual brake.
      expect(Math.abs(car.speed - 8.9)).toBeLessThan(0.2);
      speeds.push(car.speed);
    }
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(0.05);
    // About 14 s alone, but past the usual 30 s beside the rest of the tests on a busy machine.
  }, 90_000);

  it('leaves every parked vehicle at home while nobody has touched it', () => {
    const game = new Simulation(world, millValleyLayout(world));
    const restore = vi.spyOn(game as unknown as { restore: () => void }, 'restore');
    game.resume();
    // Far off and out of sight of everything.
    game.eye = { x: 50000, y: 10, z: 50000, dx: 1, dz: 0 };
    for (let t = 0; t < 4; t += 1 / 60) game.step(1 / 60, new Set());
    expect(restore).not.toHaveBeenCalled();
  });

  it('fits any car or bike in your car\'s spot at the start, clear of buildings', () => {
    const layout = millValleyLayout(world);
    const game = new Simulation(world, layout);
    for (const { model } of carChoices()) {
      expect(game.chooseCar({ model }), model).toBe(true);
      const b = game.entry(layout.yours)!.physics.body.position;
      expect(Math.hypot(b.x - layout.start.x, b.z - layout.start.z), model).toBeLessThan(20);
      const y = world.ground(b.x, b.z, 1e4).y;
      expect(world.solid(b.x, b.z, 0.8, y + 0.3, y + 1.4), model).toBeNull();
    }
  });

  it('lines downtown streets with streetlights, none in a building or on a road', () => {
    const lights = streetlightSpots(world);
    expect(lights.length).toBeGreaterThan(100);
    for (const l of lights) {
      expect(world.buildingNear(l.x, l.z, 0.5)).toBe(false);
      expect(world.roadAt(l.x, l.z)).toBeUndefined();
    }
  });

  it('parks no car or bike in a bush or on a tree trunk', () => {
    const layout = millValleyLayout(world, forest);
    for (const v of layout.vehicles) {
      const spec = specs[v.model];
      if (spec.kind !== 'car') continue;
      const reach = Math.max(spec.length, spec.width) / 2;
      expect(forest.clutter(v.x, v.z, reach), v.id).toBe(false);
    }
    // The check itself: a bush's crown or a trunk under the circle counts.
    const bush = [...forest.within(-9000, 0, -7500, 1500)].find((t) => t.kind === 'bush')!;
    expect(forest.clutter(bush.x + 0.5, bush.z, 1)).toBe(true);
    const tree = [...forest.within(-1000, -1000, 1000, 1000)].find((t) => t.trunk > 0)!;
    expect(forest.clutter(tree.x + tree.trunk + 0.5, tree.z, 1)).toBe(true);
  });

  it('makes every trunk solid where the tree is drawn, and keeps trunks off the roads', () => {
    let widest = 0,
      onRoad = 0,
      trees = 0,
      wrong = 0;
    // Town and the wooded canyons around it.
    for (const t of forest.within(-3000, -3000, 3000, 3000)) {
      widest = Math.max(widest, t.trunk);
      // The renderer draws two variants of each kind.
      if (t.variant !== 0 && t.variant !== 1) wrong++;
      if (t.kind === 'bush') continue;
      trees++;
      // Its solid trunk is the drawn one: scaled, turned and sunk like the model.
      const solid = placeTrunk(t);
      if (Math.abs(Math.max(...solid.map((o) => o.height)) - (t.y + t.height - 0.2)) > 0.05) wrong++;
      if (Math.abs(Math.max(...solid.map((o) => Math.hypot(o.x - t.x, o.z - t.z) + o.radius)) - t.trunk) > 1e-3) wrong++;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if (world.roadAt(t.x + Math.cos(a) * t.trunk, t.z + Math.sin(a) * t.trunk)) {
          onRoad++;
          break;
        }
      }
    }
    expect(trees).toBeGreaterThan(50000);
    expect(wrong).toBe(0);
    // A drawn trunk only reaches a road where the tree can't be narrowed enough (a handful).
    expect(onRoad).toBeLessThan(25);
    // `Forest.trunks` looks 6 m past the circle it's asked about.
    expect(widest).toBeLessThan(6);
    const tree = [...forest.within(-1000, -1000, 1000, 1000)].find((t) => t.trunk > 1)!;
    expect(forest.trunks(tree.x, tree.z, 0).length).toBeGreaterThan(0);
  }, 120_000);

  it('parks a car within 40 m of every fast-travel place, at a marina a boat, at the lookouts a hang glider, and on Hawk Hill a helicopter', () => {
    const layout = millValleyLayout(world);
    const marinas = new Set((layout.marinas ?? []).map((m) => m.name));
    for (const { name, place } of layout.places) {
      const cars = layout.vehicles.filter((v) => {
        const spec = specs[v.model];
        if (name === 'Mt. Tam Peak' || name === "Mayor's Lookout") return v.model === 'glider';
        if (name === 'Hawk Hill') return v.model === 'md500' && Math.hypot(v.x - place.x, v.z - place.z) < 60;
        return marinas.has(name) ? spec.kind === 'boat' : spec.kind === 'car' && !spec.bike;
      });
      const near = cars.filter((c) => name === 'Hawk Hill' || Math.hypot(c.x - place.x, c.z - place.z) < 40);
      expect(near.length, name).toBeGreaterThan(0);
    }
    // The RS Wagon waits downtown, a short walk from the start.
    const rs6 = layout.vehicles.find((v) => v.id === 'rs6')!;
    expect(rs6.model).toBe('rs6');
    expect(Math.hypot(rs6.x - layout.start.x, rs6.z - layout.start.z)).toBeLessThan(200);
    // The RS Tron waits at the trailhead (specs/51-rs-tron.md).
    const tron = layout.vehicles.find((v) => v.id === 'rstron')!;
    expect(tron.model).toBe('rstron');
    expect(Math.hypot(tron.x - world.places.trailhead.x, tron.z - world.places.trailhead.z)).toBeLessThan(60);
    // And another at Duxbury Point Light, clear of its tower and cottage.
    const lightTron = layout.vehicles.find((v) => v.id === 'duxbury-rstron')!;
    expect(lightTron.model).toBe('rstron');
    expect(Math.hypot(lightTron.x - world.lighthouse!.x, lightTron.z - world.lighthouse!.z)).toBeLessThan(60);
    const light = lighthouseLayout(world.lighthouse!, (x, z) => world.terrain.heightAt(x, z));
    expect(lighthouseClear(light, lightTron.x, lightTron.z, 3.5)).toBe(true);
    // And three on Porsche Marin's lot (specs/28-parked-cars.md#the-dealers-lot); nowhere else.
    expect(layout.vehicles.filter((v) => v.model === 'rstron' && !v.id.startsWith('dealer-')).map((v) => v.id)).toEqual(['rstron', 'duxbury-rstron']);
    expect(layout.vehicles.filter((v) => v.model === 'rstron')).toHaveLength(5);
    for (const id of ['suv', 'compact', 'rs6', 'rstron', 'duxbury-rstron']) {
      const c = layout.vehicles.find((v) => v.id === id)!;
      const y = world.ground(c.x, c.z, 1e4).y;
      expect(y).toBeGreaterThan(world.waterLevel + 0.3);
      expect(world.solid(c.x, c.z, 2.4, y + 0.2, y + 1.6)).toBeNull();
      expect(world.onRunway(c.x, c.z)).toBe(false);
      for (const dx of [-2, 2]) for (const dz of [-2, 2]) expect(Math.abs(world.ground(c.x + dx, c.z + dz, 1e4).y - y)).toBeLessThan(0.4);
      for (const { place } of layout.places) expect(Math.hypot(c.x - place.x, c.z - place.z)).toBeGreaterThan(5);
      for (const o of layout.vehicles) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(4);
    }
  });

  it('puts wheels and feet on top of the drawn road surface, not sunk into it', () => {
    const { maluch } = world.places;
    const road = world.roadAt(maluch.x, maluch.z)!;
    expect(road).toBeTruthy();
    const drawn = (x: number, z: number) => world.terrain.heightAt(x, z) + roadLift[world.roadAt(x, z)!.kind];
    expect(world.ground(maluch.x, maluch.z, 1e4).y).toBeCloseTo(drawn(maluch.x, maluch.z), 3);
    const car = new Car(specs.maluch);
    car.place(world, maluch.x, maluch.z, maluch.yaw);
    car.body.wake();
    for (let t = 0; t < 2; t += 1 / 120) car.step(1 / 120, world);
    for (const w of car.wheels) {
      const bottom = w.center.y - w.radius;
      expect(Math.abs(bottom - drawn(w.center.x, w.center.z))).toBeLessThan(0.03);
    }
    // Parked airplanes stand on the apron, which is drawn just above the pad.
    const plane = world.places.aircraft[0];
    expect(world.ground(plane.x, plane.z, 1e4).y).toBeCloseTo(world.airfield.elevation + apronLift, 2);
    // Off the road, the ground eases back down to the terrain within a short ramp.
    const p = world.along(road, road.length / 2);
    const off = road.width / 2 + 1;
    const x = p.x - p.dz * off,
      z = p.z + p.dx * off;
    if (!world.roadAt(x, z)) expect(world.ground(x, z, 1e4).y).toBeCloseTo(world.terrain.heightAt(x, z), 3);
  });

  it('joins every bridge smoothly to the roads at its ends, and lifts it clear in the middle', () => {
    const atNode = new Map<number, typeof world.edges>();
    for (const e of world.edges)
      for (const n of [e.a, e.b]) {
        if (!atNode.has(n)) atNode.set(n, []);
        atNode.get(n)!.push(e);
      }
    let ends = 0;
    for (const e of world.edges) {
      if (!e.deck) continue;
      const last = e.points.length - 1;
      for (const [node, i] of [
        [e.a, 0],
        [e.b, last],
      ] as const) {
        // A land end: the bridge meets an ordinary road (or just stops) here.
        const others = atNode.get(node)!.filter((o) => o !== e);
        if (others.some((o) => o.deck)) continue;
        const p = e.points[i];
        expect(Math.abs(e.deck[i] - (world.terrain.heightAt(p.x, p.z) + roadLift[e.kind]))).toBeLessThan(0.05);
        ends++;
      }
    }
    expect(ends).toBeGreaterThan(150);
    // Long single-span bridges clear what's under their middle: road bridges by over a meter.
    for (const e of world.edges) {
      if (!e.deck || e.length < 40) continue;
      if ([e.a, e.b].some((n) => atNode.get(n)!.some((o) => o !== e && o.deck))) continue;
      e.points.forEach((p, i) => {
        if (e.lengths[i] < 15 || e.length - e.lengths[i] < 15) return;
        // Footbridges and trails need less room under them than roads.
        expect(e.deck![i] - Math.max(world.terrain.heightAt(p.x, p.z), 0)).toBeGreaterThan(e.kind >= Kind.Path ? 0.35 : 1.1);
      });
    }
  });

  // A bridge's deck height a distance along it.
  const deckAt = (e: (typeof world.edges)[number], s: number) => {
    let i = 1;
    while (i < e.lengths.length - 1 && e.lengths[i] < s) i++;
    const t = Math.max(0, Math.min(1, (s - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1] || 1)));
    return { x: e.points[i - 1].x + (e.points[i].x - e.points[i - 1].x) * t, z: e.points[i - 1].z + (e.points[i].z - e.points[i - 1].z) * t, y: e.deck![i - 1] + (e.deck![i] - e.deck![i - 1]) * t };
  };
  // How far (x, z) is from a ring's edge.
  const edgeDistance = (ring: { x: number; z: number }[], x: number, z: number) => {
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
    }
    return best;
  };
  const pondsAt = (x: number, z: number) => world.pools.flatMap((ring, i) => (pointInRing(ring, x, z) ? [{ ring, level: world.poolLevels[i] }] : []));

  it('puts the ground exactly on a humped deck, with no step on or off it', () => {
    const e = world.edges.find((e) => e.name === 'Flamingo Road' && e.deck)!;
    expect(e.points.length).toBeGreaterThan(4);
    // At every deck point, and between them, the ground is the deck there, not a neighbor's height.
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      for (const t of [0, 0.5]) {
        const x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t;
        const deck = e.deck![i - 1] + (e.deck![i] - e.deck![i - 1]) * t;
        expect(world.ground(x, z, 1e4).y, `${i} ${t}`).toBeCloseTo(deck, 2);
      }
    }
  });

  // Decks reported a level surface, so climbing a bridge's ramp cost nothing (finding 4.8).
  it('tilts the ground with a deck’s slope, up its ramps and down', () => {
    const e = world.edges.find((e) => e.name === 'Flamingo Road' && e.deck)!;
    let sloped = 0;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1],
        b = e.points[i];
      const run = Math.hypot(b.x - a.x, b.z - a.z);
      const grade = (e.deck![i] - e.deck![i - 1]) / run;
      if (Math.abs(grade) > 0.02) sloped++;
      const n = world.ground((a.x + b.x) / 2, (a.z + b.z) / 2, 1e4).normal;
      // Along the road the normal leans downhill by the grade.
      const along = (n.x * (b.x - a.x) + n.z * (b.z - a.z)) / run;
      expect(along / n.y, `${i}`).toBeCloseTo(-grade, 2);
    }
    expect(sloped).toBeGreaterThan(1);
  });

  it('keeps traffic on a humped deck and on the road just off it, never sunk into the ramp', () => {
    const deck = world.edges.find((e) => e.name === 'Flamingo Road' && e.deck)!;
    const t = new Traffic(world, world, { cars: 0, people: 0, seed: 3 });
    // Every piece of Flamingo Road, including those leading onto the bridge, driven both ways.
    const roads = world.edges.filter((e) => e.name === 'Flamingo Road' && (e === deck || [e.a, e.b].some((n) => n === deck.a || n === deck.b)));
    expect(roads.length).toBeGreaterThan(1);
    for (const e of roads)
      for (const forward of [true, false]) {
        const car = t.addCar(e, forward, 0);
        for (let s = 0; s <= e.length; s += 0.5) {
          car.s = s;
          t.place(car);
          // The car's middle sits on the road surface there, within a few centimeters.
          const ground = world.ground(car.x, car.z, car.y + 1).y;
          expect(Math.abs(car.y - ground), `${e.name} ${e === deck ? 'deck' : 'approach'} ${forward} ${s}`).toBeLessThan(0.15);
        }
        t.cars.splice(t.cars.indexOf(car), 1);
      }
  });

  it('drives a car up the ramp, over the canal bridge and down the other side, wheels on the deck', () => {
    const e = world.edges.find((e) => e.name === 'Flamingo Road' && e.deck)!;
    for (const [from, to] of [
      [e.points[0], e.points[e.points.length - 1]],
      [e.points[e.points.length - 1], e.points[0]],
    ]) {
      const dx = to.x - from.x,
        dz = to.z - from.z,
        l = Math.hypot(dx, dz);
      for (const model of ['sport', 'maluch'] as const) {
        const car = new Car(specs[model]);
        // 15 m back from the bridge, heading over it.
        car.place(world, from.x - (dx / l) * 15, from.z - (dz / l) * 15, Math.atan2(-dx, -dz));
        car.body.wake();
        let lowest = Infinity;
        for (let t = 0; t < 12; t += 1 / 120) {
          car.controls = { throttle: car.speed < 6 ? 0.6 : 0, brake: 0, steer: 0, handbrake: false };
          car.step(1 / 120, world);
          const p = car.body.position;
          const along = ((p.x - from.x) * dx + (p.z - from.z) * dz) / l;
          if (along < 2 || along > l - 2) continue;
          // Over the bridge, every wheel stays on top of the deck.
          for (const w of car.wheels) {
            const at = ((w.center.x - from.x) * dx + (w.center.z - from.z) * dz) / l;
            if (at < 0 || at > l) continue;
            // The deck runs from `e.points[0]`: measure from whichever end that is.
            const d = from === e.points[0] ? at : l - at;
            lowest = Math.min(lowest, w.center.y - w.radius - deckHeight(e, d));
          }
        }
        expect(lowest, model).toBeGreaterThan(-0.15);
        const p = car.body.position;
        expect(((p.x - from.x) * dx + (p.z - from.z) * dz) / l, `${model} crossed`).toBeGreaterThan(l + 5);
      }
    }
  });

  it('lifts Flamingo Road over its canal, with the canal drawn once at its own water level', () => {
    const t = world.terrain;
    const [a, b] = [project(37.8788076, -122.5264483), project(37.8785714, -122.5265482)];
    const bridge = world.edges.find((e) => e.name === 'Flamingo Road' && e.deck && Math.hypot((a.x + b.x) / 2 - e.points[0].x, (a.z + b.z) / 2 - e.points[0].z) < 30)!;
    expect(bridge).toBeDefined();
    const mid = deckAt(bridge, bridge.length / 2);
    // One sheet of water under the bridge, at the canal's own level: over its bed, not over the road.
    const ponds = pondsAt(mid.x, mid.z);
    expect(ponds.length).toBe(1);
    const { ring, level } = ponds[0];
    let bed = Infinity;
    for (let s = 0; s <= bridge.length; s++) {
      const p = deckAt(bridge, s);
      bed = Math.min(bed, t.heightAt(p.x, p.z));
    }
    expect(level).toBeGreaterThan(bed);
    expect(level).toBeLessThan(bed + 0.8);
    // The deck humps up over the canal and clears its water by over a meter in the middle.
    const ends = Math.max(bridge.deck![0], bridge.deck![bridge.deck!.length - 1]);
    expect(mid.y - ends).toBeGreaterThan(0.2);
    expect(mid.y - level).toBeGreaterThan(1);
    // No creek ribbon runs inside the canal's water as well.
    for (const s of world.streams)
      for (let i = 1; i < s.length; i++) {
        const n = Math.ceil(Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z));
        for (let k = 0; k <= n; k++) {
          const x = s[i - 1].x + ((s[i].x - s[i - 1].x) * k) / n,
            z = s[i - 1].z + ((s[i].z - s[i - 1].z) * k) / n;
          if (pointInRing(ring, x, z)) expect(edgeDistance(ring, x, z)).toBeLessThan(2);
        }
      }
  });

  it('draws ponds at their own water level, lifts bridges clear of them and runs no creek through them', () => {
    const t = world.terrain;
    expect(world.poolLevels.length).toBe(world.pools.length);
    // No pond's water floats above most of the ground inside it (a 5 m grid's worth of cells).
    world.pools.forEach((ring, i) => {
      const xs = ring.map((p) => p.x),
        zs = ring.map((p) => p.z);
      const inside: number[] = [];
      for (let x = Math.ceil(Math.min(...xs) / t.cell) * t.cell; x <= Math.max(...xs); x += t.cell)
        for (let z = Math.ceil(Math.min(...zs) / t.cell) * t.cell; z <= Math.max(...zs); z += t.cell) if (pointInRing(ring, x, z)) inside.push(t.heightAt(x, z));
      if (inside.length < 8) return;
      inside.sort((p, q) => p - q);
      expect(world.poolLevels[i], `pond at ${xs[0].toFixed(0)}, ${zs[0].toFixed(0)}`).toBeLessThan(inside[inside.length >> 1] + 0.3);
      // Sea water is drawn by the sea, not a second sheet over it.
      expect(world.poolLevels[i]).toBeGreaterThan(world.waterLevel);
    });
    // Every bridge over a pond stands clear of its water, away from its very ends.
    let over = 0;
    for (const e of world.edges) {
      if (!e.deck) continue;
      for (let s = 5; s <= e.length - 5; s++) {
        const p = deckAt(e, s);
        for (const { level } of pondsAt(p.x, p.z)) {
          over++;
          expect(p.y - level, e.name ?? `edge ${e.index}`).toBeGreaterThan(0.3);
        }
      }
    }
    expect(over).toBeGreaterThan(10);
    // A creek mapped down the middle of a pond isn't drawn again on top of it.
    const big = world.pools
      .filter((ring) => ring.length > 8)
      .map((ring) => ({ ring, minX: Math.min(...ring.map((p) => p.x)), maxX: Math.max(...ring.map((p) => p.x)), minZ: Math.min(...ring.map((p) => p.z)), maxZ: Math.max(...ring.map((p) => p.z)) }));
    for (const s of world.streams)
      for (let i = 1; i < s.length; i++) {
        const n = Math.ceil(Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z) / 2);
        for (let k = 0; k <= n; k++) {
          const x = s[i - 1].x + ((s[i].x - s[i - 1].x) * k) / n,
            z = s[i - 1].z + ((s[i].z - s[i - 1].z) * k) / n;
          for (const { ring, minX, maxX, minZ, maxZ } of big)
            if (x > minX && x < maxX && z > minZ && z < maxZ && pointInRing(ring, x, z)) expect(edgeDistance(ring, x, z)).toBeLessThan(2.5);
        }
      }
  });

  it('keeps the main streets smooth, and the side streets smoother than they were', () => {
    // Each meter along a road's centerline off bridges, how far the ground strays from the
    // straight line between the points 5 m either side: the share of samples over 10 and 20 cm.
    const bumps = (kinds: (k: Kind) => boolean) => {
      let samples = 0,
        over10 = 0,
        over20 = 0;
      for (const e of world.edges) {
        if (e.deck || !kinds(e.kind)) continue;
        const at = (s: number) => {
          let i = 1;
          while (i < e.lengths.length - 1 && e.lengths[i] < s) i++;
          const a = e.points[i - 1],
            b = e.points[i];
          const t = (s - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1] || 1);
          return world.terrain.heightAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
        };
        for (let s = 5; s <= e.length - 5; s++) {
          const off = Math.abs(at(s) - (at(s - 5) + at(s + 5)) / 2);
          samples++;
          if (off > 0.1) over10++;
          if (off > 0.2) over20++;
        }
      }
      return { samples, over10: over10 / samples, over20: over20 / samples };
    };
    // Motorways, primary, secondary and tertiary roads and slip roads (about 8% and 2.6% before
    // roads were graded whole, bigger ones first).
    const main = bumps((k) => k <= Kind.Tertiary || k === Kind.Link);
    expect(main.samples).toBeGreaterThan(100_000);
    expect(main.over10).toBeLessThan(0.01);
    expect(main.over20).toBeLessThan(0.0025);
    // Residential streets may be bumpier on their hills (about 20% and 8.7% before).
    const side = bumps((k) => k === Kind.Residential);
    expect(side.samples).toBeGreaterThan(200_000);
    expect(side.over10).toBeLessThan(0.075);
    expect(side.over20).toBeLessThan(0.025);
  });

  it('lets a pickup drive the whole Old Railroad Grade without the road surface damaging it', () => {
    const spec = specs.pickup as import('../../src/gameplay/vehicles').CarSpec;
    const car = new Car(spec);
    const route = world.race;
    const start = route[0],
      next = route[3];
    car.place(world, start.x, start.z, Math.atan2(-(next.x - start.x), -(next.z - start.z)));
    car.body.wake();
    let worst = 0,
      along = 0;
    // A simple autopilot: steer toward a point 12 m ahead on the course, about 12 m/s on the
    // straights and slower into the hairpins, like a careful driver.
    const heading = (d: number) => {
      const a = world.raceAt(Math.min(world.raceLength, d)),
        b = world.raceAt(Math.min(world.raceLength, d + 2));
      return Math.atan2(b.x - a.x, b.z - a.z);
    };
    const bend = (from: number) => {
      let most = 0;
      const h0 = heading(from);
      for (let k = 4; k <= 30; k += 2) {
        const turn = Math.abs(Math.atan2(Math.sin(heading(from + k) - h0), Math.cos(heading(from + k) - h0)));
        most = Math.max(most, turn);
      }
      return most;
    };
    for (let t = 0; t < 600 && along < world.raceLength - 30; t += 1 / 120) {
      const p = car.body.position;
      along = world.raceDistance(p.x, p.z, 30) ?? along;
      const aim = world.raceAt(Math.min(world.raceLength, along + 12));
      const r = car.body.right;
      const dx = aim.x - p.x,
        dz = aim.z - p.z;
      const side = (dx * r.x + dz * r.z) / (Math.hypot(dx, dz) || 1);
      const speed = car.speed;
      const turn = bend(along);
      const want = turn > 1.2 ? 4 : turn > 0.6 ? 7 : 12;
      car.controls = { throttle: speed < want ? 0.8 : 0, brake: speed > want + 1.5 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, side * 2.5)), handbrake: false };
      car.step(1 / 120, world);
      if (car.hullContact) worst = Math.max(worst, car.impact);
    }
    expect(along).toBeGreaterThan(world.raceLength - 60);
    // Hull scrapes only cost condition above the free impact speed.
    expect(worst).toBeLessThan(damageRules.free);
  });

  it('finds the street nearest a house, for its front door', () => {
    const edge = world.edges.find((e) => e.name === 'Throckmorton Avenue' && !e.deck)!;
    const p = edge.points[edge.points.length >> 1];
    const q = edge.points[(edge.points.length >> 1) + 1] ?? edge.points[(edge.points.length >> 1) - 1];
    // 15 m off to the side of the street.
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const x = p.x + ((q.z - p.z) / len) * 15,
      z = p.z - ((q.x - p.x) / len) * 15;
    const near = world.streetNear(x, z, 40)!;
    expect(Math.hypot(near.x - x, near.z - z)).toBeLessThanOrEqual(15.01);
    expect(world.streetNear(x, z, 5)).toBeUndefined();
  });

  it('deepens Richardson Bay away from its shores', () => {
    const t = world.terrain;
    let deepest = 0,
      shallowNearShore = true;
    // Only Richardson Bay: the Pacific, the Golden Gate and the islands have real cliffs that
    // drop straight down.
    for (let r = 1; r < t.rows - 1; r++)
      for (let c = 1; c < t.cols - 1; c++) {
        const h = t.height(r * t.cols + c);
        if (h >= 0 || waterName(t.minX + c * t.cell, t.minZ + r * t.cell) !== 'Richardson Bay') continue;
        deepest = Math.min(deepest, h);
        // A water cell next to land is within 15 m of the shore.
        const nearLand = [-1, 1].some((d) => t.height(r * t.cols + c + d) >= 0 || t.height((r + d) * t.cols + c) >= 0);
        if (nearLand && h < -2) shallowNearShore = false;
      }
    expect(deepest).toBeLessThan(-10);
    expect(shallowNearShore).toBe(true);
  });

  it('builds Bolinas Mesa Air Base on the mesa west-north-west of Bolinas (specs/38-military-base.md)', () => {
    const base = world.airfields.find((f) => f.military)!;
    expect(base?.name).toBe('Bolinas Mesa Air Base');
    expect(world.airfields.filter((f) => f.military)).toHaveLength(1);
    const [a, b] = base.centerline;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    // West-north-west of the town, within 4 km.
    const town = world.places.towns.find((t) => t.name === 'Bolinas')!;
    expect(mid.x).toBeLessThan(town.x);
    expect(Math.hypot(mid.x - town.x, mid.z - town.z)).toBeLessThan(4000);
    expect(length).toBeGreaterThan(2399);
    expect(base.width).toBeGreaterThanOrEqual(45);
    expect(base.grade).toBe(0);
    const plane = (t: number) => base.elevation + base.grade * Math.max(-length / 2, Math.min(length / 2, t));
    // The runway and its shoulders match their plane, high above the sea.
    for (let t = -length / 2; t <= length / 2; t += 25)
      for (const s of [-30, -15, 0, 15, 30]) {
        const x = mid.x + u.x * t - u.z * s,
          z = mid.z + u.z * t + u.x * s;
        expect(Math.abs(world.terrain.heightAt(x, z) - plane(t))).toBeLessThan(0.15);
        expect(world.terrain.heightAt(x, z)).toBeGreaterThan(20);
        expect(world.buildingNear(x, z, 0.5)).toBeFalsy();
        const road = world.roadAt(x, z);
        if (road) expect(['Runway 15/33', 'Taxiway', 'Air Base Road']).toContain(road.name);
      }
    expect(world.onRunway(mid.x, mid.z)).toBe(true);
    // The flight line and the grounds are level.
    for (const ring of [base.apron, base.grounds!]) {
      const c = { x: ring.reduce((t, p) => t + p.x, 0) / 4, z: ring.reduce((t, p) => t + p.z, 0) / 4 };
      for (const p of [c, ...ring]) expect(Math.abs(world.terrain.heightAt(p.x * 0.9 + c.x * 0.1, p.z * 0.9 + c.z * 0.1) - base.apronElevation)).toBeLessThan(0.15);
    }
    // The whole flight line is paved, even 800 m from its first corner.
    const [west, east, corner] = base.apron;
    expect(world.roadRaise(east.x * 0.93 + corner.x * 0.05 + west.x * 0.02, east.z * 0.93 + corner.z * 0.05 + west.z * 0.02)).toBe(apronLift);
    // Air Base Road joins Mesa Road, on dry land and never steeper than 12%.
    const road = world.edges.find((e) => e.name === 'Air Base Road')!;
    expect(road).toBeDefined();
    const ends = new Set(world.edges.filter((e) => e.name === 'Air Base Road').flatMap((e) => [e.a, e.b]));
    expect(world.edges.some((e) => e.name === 'Mesa Road' && (ends.has(e.a) || ends.has(e.b)))).toBe(true);
    for (const e of world.edges.filter((q) => q.name === 'Air Base Road'))
      for (let i = 1; i < e.points.length; i++) {
        const p = e.points[i - 1],
          q = e.points[i];
        const hp = world.ground(p.x, p.z, 1e4).y,
          hq = world.ground(q.x, q.z, 1e4).y;
        expect(hp).toBeGreaterThan(0.5);
        expect(Math.abs(hq - hp) / Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.12);
      }
    // Traffic keeps off it, as off the other airfields.
    const off = airfieldOffLimits(world);
    expect(off(road)).toBe(true);
    expect(world.edges.filter((e) => e.name === 'Runway 15/33').every(off)).toBe(true);
    // A fast-travel place with a car, and no civilian aircraft.
    const strip = world.places.airstrips.find((p) => p.name === 'Bolinas Mesa Air Base')!;
    expect(strip.aircraft).toHaveLength(0);
    const layout = millValleyLayout(world);
    expect(layout.places.map((p) => p.name)).toContain('Bolinas Mesa Air Base');
    const onBase = (v: { x: number; z: number }) => pointInRing(base.apron, v.x, v.z) || pointInRing(base.grounds!, v.x, v.z);
    // You arrive by the Humvees and tanks, the cars waiting there.
    const arrival = layout.places.find((p) => p.name === 'Bolinas Mesa Air Base')!.place;
    expect(layout.vehicles.some((v) => specs[v.model].kind === 'car' && Math.hypot(v.x - arrival.x, v.z - arrival.z) < 40)).toBe(true);
    expect(layout.vehicles.filter((v) => (v.model === 'plane' || v.model === 'md500') && onBase(v))).toHaveLength(0);
    expect(layout.onRunway(mid.x, mid.z)).toBe(true);
  });

  it('levels the whole airfield pad, from the apron across the runway', () => {
    const [a, b] = world.airfield.centerline;
    const spot = world.places.aircraft[0];
    for (let t = 0; t <= 1; t += 0.1)
      for (let s = 0; s <= 1; s += 0.1) {
        // From the parked aircraft to every point along the runway's far edge.
        const edge = { x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s };
        const x = spot.x + (edge.x - spot.x) * t,
          z = spot.z + (edge.z - spot.z) * t;
        expect(world.terrain.heightAt(x, z)).toBeCloseTo(world.airfield.elevation, 1);
      }
  });

  it('starts on clear ground beside the Maluch on a paved street', () => {
    const { start, maluch } = world.places;
    expect(Math.hypot(start.x - maluch.x, start.z - maluch.z)).toBeLessThan(3.5);
    expect(world.solid(start.x, start.z, 0.35, world.ground(start.x, start.z, 1e3).y, 2)).toBeNull();
    expect(world.ground(maluch.x, maluch.z, 1e3).surface).toBe('pavement');
  });

  it('parks every vehicle level and clear of buildings and trees', () => {
    const spots = [world.places.maluch, ...world.places.parking, world.places.trailhead];
    expect(spots.length).toBe(11);
    for (const spot of spots) {
      const car = new Car(specs.suv);
      car.place(world, spot.x, spot.z, spot.yaw);
      const tilt = Math.acos(car.body.up.y) * (180 / Math.PI);
      expect(tilt).toBeLessThan(12);
      for (const c of car.footprint()) expect(world.solid(c.x, c.z, c.radius * 0.8, c.y0, c.y1)).toBeNull();
    }
    for (const spot of world.places.aircraft) expect(world.onRunway(spot.x, spot.z)).toBe(false);
  });

  it('grows the real trees from the LiDAR scan, off the roads and out of buildings', () => {
    const scan = world.trees!;
    expect(scan.count).toBeGreaterThan(50000);
    const counts: Record<string, number> = {};
    // Muir Woods' canyon is grown grander than life (specs/55-muir-woods.md#the-place, the giants).
    let tallest = 0,
      giant = 0;
    for (let i = 0; i < scan.count; i++) {
      counts[scan.kinds[scan.kind[i]]] = (counts[scan.kinds[scan.kind[i]]] ?? 0) + 1;
      if (giantWeight(scan.x[i], scan.z[i], world.terrain.heightAt(scan.x[i], scan.z[i])) > 0) giant = Math.max(giant, scan.h[i]);
      else tallest = Math.max(tallest, scan.h[i]);
    }
    expect(giant).toBeLessThanOrEqual(muirWoodsRules.giants.tallest);
    const trees = scan.count - (counts.bush ?? 0);
    expect(trees).toBeGreaterThan(50000);
    expect(counts.redwood).toBeGreaterThan(trees * 0.1);
    expect(counts.oak).toBeGreaterThan(trees * 0.15);
    expect(tallest).toBeGreaterThan(40);
    expect(tallest).toBeLessThan(80);
    let count = 0;
    for (const t of forest.within(-1500, -1500, 0, 0)) {
      count++;
      expect(world.roadAt(t.x, t.z)).toBeUndefined();
      expect(world.buildingNear(t.x, t.z, 1)).toBe(false);
      expect(t.spread).toBeGreaterThanOrEqual(t.scale * 0.6 - 1e-6);
      expect(t.spread).toBeLessThanOrEqual(t.scale * 1.6 + 1e-6);
    }
    expect(count).toBeGreaterThan(3000);
  });

  it("stands Old Mill Park's tall redwoods where they really are", () => {
    const park = world.pois.find((p) => p.name === 'Old Mill Park')!;
    expect(park).toBeDefined();
    const heights = [...forest.within(park.x - 80, park.z - 80, park.x + 80, park.z + 80)]
      .filter((t) => t.kind !== 'bush' && Math.hypot(t.x - park.x, t.z - park.z) < 80)
      .map((t) => t.height)
      .sort((a, b) => a - b);
    expect(heights.length).toBeGreaterThan(20);
    expect(heights[heights.length >> 1]).toBeGreaterThan(25);
    const redwoods = [...forest.within(park.x - 80, park.z - 80, park.x + 80, park.z + 80)].filter((t) => t.kind === 'redwood').length;
    expect(redwoods).toBeGreaterThan(heights.length * 0.4);
  });
});

// The map's own checks (specs/03-mill-valley-map.md#checks): defects the 8 December audit found
// in the north that the tests above missed. Each runs over the whole committed map in well under
// a second. Where some remain by design they are listed, with why; shrink those lists, never grow them.
describe('the map checks itself', () => {
  const t = world.terrain;
  const northRows = Math.round((-2000 - t.minZ) / t.cell);
  const xOf = (k: number) => t.minX + (k % t.cols) * t.cell,
    zOf = (k: number) => t.minZ + Math.floor(k / t.cols) * t.cell;
  const hq = world.hq!;
  const { podium } = heroHQRules;
  // Hero Headquarters' podium is cut into the hill, its walls standing against the bank.
  const inHQPodium = (x: number, z: number) => x >= hq.x + podium.x[0] - 5.1 && x <= hq.x + podium.x[1] + 5.1 && z >= hq.z + podium.z[0] - 5.1 && z <= hq.z + podium.z[1] + 5.1;
  /** Every one-cell step in the north, from land to land or land to water (not water to water). */
  const northSteps = (() => {
    const out: { k: number; o: number; d: number }[] = [];
    for (let r = 0; r < northRows; r++)
      for (let c = 0; c < t.cols - 1; c++) {
        const k = r * t.cols + c,
          a = t.height(k);
        for (const o of [k + 1, k + t.cols]) {
          const b = t.height(o);
          if (Math.max(a, b) < 0) continue;
          const d = Math.abs(a - b);
          if (d > 12 && !inHQPodium(xOf(k), zOf(k))) out.push({ k, o, d });
        }
      }
    return out;
  })();

  it('has no sheer one-cell steps in the north, from land to land or down to the water', () => {
    const worst = northSteps.reduce((m, s) => (s.d > m.d ? s : m), { k: 0, o: 0, d: 0 });
    // The held roads' walls over the fjords stood up to 225 m in one 5 m cell under Sky Oaks Road
    // (1,745 steps over 60 m, 2,175 over 40 m). Spread over the water's first 25 m, only the
    // walls of the channels kept open to Lagunitas and Phoenix are left, up to 123 m where
    // Bolinas-Fairfax Road runs above one (-7345, -4475); 11 steps are over 60 m, 96 over 40 m.
    expect(worst.d, `${xOf(worst.k)}, ${zOf(worst.k)}`).toBeLessThan(125);
    expect(northSteps.filter((s) => s.d > 60).length).toBeLessThanOrEqual(12);
    expect(northSteps.filter((s) => s.d > 40).length).toBeLessThanOrEqual(100);
  });

  it('grows no tree, and paints no grass, beside a step of over 20 m', () => {
    const steep = new Uint8Array(t.cols * t.rows);
    for (const s of northSteps) if (s.d > 20) steep[s.k] = steep[s.o] = 1;
    const bad: string[] = [];
    const rock: string[] = [];
    for (const s of northSteps)
      for (const k of [s.k, s.o]) if (s.d > 20 && t.height(k) > 0 && (t.cover[k] & 15) !== Cover.rock && !(t.cover[k] & (ROAD_BIT | BUILDING_BIT))) rock.push(`${xOf(k)}, ${zOf(k)}`);
    const trees = world.trees!;
    for (let i = 0; i < trees.count; i++) {
      if (trees.z[i] > -2000) continue;
      const k = Math.floor((trees.z[i] - t.minZ) / t.cell) * t.cols + Math.floor((trees.x[i] - t.minX) / t.cell);
      if (steep[k] || steep[k + 1] || steep[k + t.cols] || steep[k + t.cols + 1]) bad.push(`${Math.round(trees.x[i])}, ${Math.round(trees.z[i])}`);
    }
    // There were 604 trees on the fjords' walls under the held roads.
    expect(bad, bad.slice(0, 10).join('; ')).toEqual([]);
    expect(rock.length, rock.slice(0, 10).join('; ')).toBe(0);
  });

  it('leaves no pits of water in the hills: none under 100 grid points that the sea never reaches', () => {
    const seen = new Uint8Array(t.cols * t.rows);
    const pits: string[] = [];
    for (let r = 1; r < northRows; r++)
      for (let c = 1; c < t.cols - 1; c++) {
        const start = r * t.cols + c;
        if (seen[start] || t.height(start) >= 0) continue;
        const stack = [start],
          cells: number[] = [];
        seen[start] = 1;
        let rim = -Infinity;
        while (stack.length && cells.length < 100) {
          const k = stack.pop()!;
          cells.push(k);
          for (const o of [k - 1, k + 1, k - t.cols, k + t.cols]) {
            if (o < 0 || o >= seen.length) continue;
            if (t.height(o) >= 0) rim = Math.max(rim, t.height(o));
            else if (!seen[o]) (seen[o] = 1), stack.push(o);
          }
        }
        // In the hills: the ground round it stands over 10 m (a low creek bed by the bay is not).
        if (!stack.length && cells.length < 100 && rim > 10) pits.push(`${cells.length} at ${xOf(start)}, ${zOf(start)}`);
        // A big one: mark the rest of it seen.
        while (stack.length) {
          const k = stack.pop()!;
          for (const o of [k - 1, k + 1, k - t.cols, k + t.cols]) if (o >= 0 && o < seen.length && !seen[o] && t.height(o) < 0) (seen[o] = 1), stack.push(o);
        }
      }
    // There were 8, left by the fjords' carving.
    expect(pits, pits.join('; ')).toEqual([]);
  });

  it("doesn't step at the edge of the hold north of the Meadow Club, and lets Bald Hill down to its shore", () => {
    // Along z = -6800, the hold's south edge: no step on land across the rows there over 3 m and
    // over twice the steps just north and south of it (the hills are steep there anyway; a
    // step at the edge would stand out from them).
    const jumps: string[] = [];
    for (let r = Math.round((-6810 - t.minZ) / t.cell); r <= Math.round((-6790 - t.minZ) / t.cell); r++)
      for (let c = Math.round((-7600 - t.minX) / t.cell); c <= Math.round((-3500 - t.minX) / t.cell); c++) {
        const k = r * t.cols + c;
        const step = (i: number) => Math.abs(t.height(i + t.cols) - t.height(i));
        // (Not a fjord's wall, 35 m from the water, which crosses the rows where it will.)
        if (Math.min(t.height(k), t.height(k + t.cols)) < 0 || [1, 2, 3, 4, 5, 6, 7].some((d) => [k - d, k + d, k - d * t.cols, k + d * t.cols].some((o) => t.height(o) < 0))) continue;
        if (step(k) > 3 && step(k) > 2 * Math.max(step(k - t.cols), step(k + t.cols)) + 1) jumps.push(`${xOf(k)}, ${zOf(k)}: ${step(k).toFixed(1)} m`);
      }
    expect(jumps).toEqual([]);
    // Bald Hill: the island's points beside the water, and how many drop over 5 m to it.
    const start = Math.round((-6780 - t.minZ) / t.cell) * t.cols + Math.round((-2840 - t.minX) / t.cell);
    const isle = new Set([start]);
    const stack = [start];
    let shore = 0,
      cliffs = 0;
    while (stack.length) {
      const k = stack.pop()!;
      let drop = -1;
      for (const o of [k - 1, k + 1, k - t.cols, k + t.cols]) {
        if (t.height(o) > 0) {
          if (!isle.has(o)) isle.add(o), stack.push(o);
        } else drop = Math.max(drop, t.height(k) - t.height(o));
      }
      if (drop >= 0) (shore++, drop > 5 && cliffs++);
    }
    expect(isle.size * 25).toBeLessThan(4e6);
    expect(shore).toBeGreaterThan(300);
    // 89% of its shore dropped over 5 m to the water; now the outer 35 m eases down to it.
    expect(cliffs / shore).toBeLessThanOrEqual(0.02);
  });

  it('puts no pitch or playground on a road, nor within 2 m of its edge', () => {
    // Every stretch of driveable road, in 50 m cells.
    const G = 50;
    const cells = new Map<number, { a: Point; b: Point; m: number; e: Edge }[]>();
    for (const e of world.edges) {
      if (!(e.kind <= Kind.Track || e.kind === Kind.Link)) continue;
      const m = e.width / 2 + 2;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        for (let gx = Math.floor((Math.min(a.x, b.x) - m) / G); gx <= Math.floor((Math.max(a.x, b.x) + m) / G); gx++)
          for (let gz = Math.floor((Math.min(a.z, b.z) - m) / G); gz <= Math.floor((Math.max(a.z, b.z) + m) / G); gz++) {
            const key = gx * 100000 + gz;
            cells.set(key, [...(cells.get(key) ?? []), { a, b, m, e }]);
          }
      }
    }
    const segDist = (p: Point, a: Point, b: Point) => {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const s = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(p.x - a.x - dx * s, p.z - a.z - dz * s);
    };
    const crosses = (a: Point, b: Point, c: Point, d: Point) => {
      const o = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
      return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
    };
    const onRoad: string[] = [];
    for (const [what, list] of [
      ['pitch', world.parks.pitches],
      ['playground', world.parks.playgrounds],
    ] as const)
      for (const park of list) {
        const ring = park.ring;
        const xs = ring.map((p) => p.x),
          zs = ring.map((p) => p.z);
        let hit: Edge | undefined;
        for (let gx = Math.floor(Math.min(...xs) / G); gx <= Math.floor(Math.max(...xs) / G) && !hit; gx++)
          for (let gz = Math.floor(Math.min(...zs) / G); gz <= Math.floor(Math.max(...zs) / G) && !hit; gz++)
            for (const { a, b, m, e } of cells.get(gx * 100000 + gz) ?? []) {
              const near =
                pointInRing(ring, a.x, a.z) ||
                pointInRing(ring, b.x, b.z) ||
                ring.some((p, j) => {
                  const q = ring[(j + 1) % ring.length];
                  return crosses(p, q, a, b) || segDist(p, a, b) < m || segDist(a, p, q) < m || segDist(b, p, q) < m;
                });
              if (near) {
                hit = e;
                break;
              }
            }
        if (hit) onRoad.push(`${what} at ${Math.round(ring[0].x)}, ${Math.round(ring[0].z)} on ${hit.name || hit.kind}`);
      }
    // There were nine: the tennis and pickleball courts across Shore Drive, and seven by service roads and tracks.
    expect(onRoad, onRoad.join('; ')).toEqual([]);
  });

  it('buries no bridge deck under dry ground, and makes up no bridge that never clears it', () => {
    const at = new Map<number, Edge[]>();
    for (const e of world.edges) for (const n of [e.a, e.b]) at.set(n, [...(at.get(n) ?? []), e]);
    const seen = new Set<Edge>();
    const buried: string[] = [],
      flat: string[] = [];
    const made = new Set(['Duxbury Point Road', 'Lighthouse Road', 'Phoenix Ridge Road', 'Shore Drive', 'Phoenix Landing Road']);
    for (const first of world.edges) {
      if (!first.deck || seen.has(first)) continue;
      const group: Edge[] = [];
      const stack = [first];
      seen.add(first);
      while (stack.length) {
        const e = stack.pop()!;
        group.push(e);
        for (const n of [e.a, e.b]) for (const o of at.get(n)!) if (o.deck && !seen.has(o)) seen.add(o), stack.push(o);
      }
      // Where it meets the ground: a node with an ordinary road, or a dead end.
      const abutment = (n: number) => at.get(n)!.length === 1 || at.get(n)!.some((o) => !o.deck);
      let lowest = Infinity,
        highest = -Infinity,
        wet = false;
      let where = group[0].points[0];
      for (const e of group)
        for (let s = 0; s <= e.length; s += 1) {
          if ((abutment(e.a) && s < 2) || (abutment(e.b) && e.length - s < 2)) continue;
          const i = Math.max(1, e.lengths.findIndex((l) => l >= s));
          const f = Math.max(0, Math.min(1, (s - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1] || 1)));
          const p = { x: e.points[i - 1].x + (e.points[i].x - e.points[i - 1].x) * f, z: e.points[i - 1].z + (e.points[i].z - e.points[i - 1].z) * f };
          const ground = t.heightAt(p.x, p.z);
          if (ground < 0) wet = true;
          const clear = deckHeight(e, s) - Math.max(ground, 0);
          if (clear < lowest) (lowest = clear), (where = p);
          highest = Math.max(highest, clear);
        }
      const name = `${group[0].name || group[0].kind} at ${Math.round(where.x)}, ${Math.round(where.z)}`;
      if (!wet && lowest < -0.05) buried.push(`${name} (${lowest.toFixed(2)} m)`);
      if (made.has(group[0].name) && !wet && highest < 1) flat.push(`${name} (${highest.toFixed(2)} m at most)`);
    }
    // There were eighteen trail and track bridges, their straight decks through a bump in the
    // ground, and two 20 m bridges on Phoenix Ridge Road that its own grading filled under. Left: a track at 3179, -3990 and six footways south of the town, each within
    // 1.6 m of the ground, beside water (so not folded in).
    expect(buried.length, buried.join('; ')).toBeLessThanOrEqual(7);
    expect(flat, flat.join('; ')).toEqual([]);
  });

  it("keeps Phoenix Ridge Road's viaduct down the hillside east of the ridge: about 1 km long, high over the ravines", () => {
    const t = world.terrain;
    const decks = world.edges.filter((e) => e.name === 'Phoenix Ridge Road' && e.deck);
    // The ravine below the shelf, and the viaduct (989 m, up to 40 m up).
    expect(decks.length).toBe(2);
    const viaduct = decks.find((e) => e.length > 600)!;
    expect(viaduct, decks.map((e) => `${Math.round(e.length)} m`).join('; ')).toBeDefined();
    expect(viaduct.length).toBeGreaterThan(900);
    let highest = 0;
    for (let d = 0; d <= viaduct.length; d += 5) {
      const i = Math.max(1, viaduct.lengths.findIndex((l) => l >= d));
      const f = Math.max(0, Math.min(1, (d - viaduct.lengths[i - 1]) / (viaduct.lengths[i] - viaduct.lengths[i - 1] || 1)));
      const x = viaduct.points[i - 1].x + (viaduct.points[i].x - viaduct.points[i - 1].x) * f,
        z = viaduct.points[i - 1].z + (viaduct.points[i].z - viaduct.points[i - 1].z) * f;
      highest = Math.max(highest, deckHeight(viaduct, d) - t.heightAt(x, z));
    }
    expect(highest).toBeGreaterThan(30);
  });

  it("grades the dead-end streets the made-up coast steepened: Greenbrae's Corte Elena, about 25%, and Corte Balboa left as steep as it is", () => {
    const t = world.terrain;
    for (const [name, most] of [
      ['Corte Elena', 0.3],
      ['Corte Balboa', 0.4],
    ] as const) {
      let worst = 0,
        at = '';
      const theirs = world.edges.filter((e) => e.name === name);
      const ends = new Set(theirs.flatMap((e) => [e.a, e.b]));
      const other = world.edges.filter((e) => e.name !== name && (ends.has(e.a) || ends.has(e.b))).flatMap((e) => [e.points[0], e.points[e.points.length - 1]]).filter((q) => theirs.some((e) => e.points.some((r) => r.x === q.x && r.z === q.z)));
      for (const e of theirs)
        for (let s = 10; s <= e.length; s += 2) {
          const p = (d: number) => {
            const i = Math.max(1, e.lengths.findIndex((l) => l >= d));
            const f = Math.max(0, Math.min(1, (d - e.lengths[i - 1]) / (e.lengths[i] - e.lengths[i - 1] || 1)));
            return { x: e.points[i - 1].x + (e.points[i].x - e.points[i - 1].x) * f, z: e.points[i - 1].z + (e.points[i].z - e.points[i - 1].z) * f };
          };
          const a = p(s - 10),
            b = p(s);
          // Not where it meets the other street, whose own grade its bed and slopes carry across.
          if (other.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 15)) continue;
          const g = Math.abs(t.heightAt(b.x, b.z) - t.heightAt(a.x, a.z)) / 10;
          if (g > worst) (worst = g), (at = `${Math.round(b.x)}, ${Math.round(b.z)}`);
        }
      // Corte Elena was 73% (1357, -5093). Corte Balboa is 37% (1382, -5085), about as the real
      // street climbs. The roads' own grading over the graded ground can steepen a 10 m stretch.
      expect(worst, `${name} at ${at}`).toBeLessThan(most);
    }
  });

  it('lays the made-up and held roads level across: no cross-slope a car would slide on', () => {
    const uses = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) uses.set(n, (uses.get(n) ?? 0) + 1);
    // Junctions, in 50 m cells.
    const junctions = new Map<string, Point[]>();
    for (const [n, c] of uses)
      if (c >= 3) {
        const key = `${Math.floor(world.nodes[n].x / 50)},${Math.floor(world.nodes[n].z / 50)}`;
        junctions.set(key, [...(junctions.get(key) ?? []), world.nodes[n]]);
      }
    const nearJunction = (x: number, z: number, r: number) => {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) for (const p of junctions.get(`${Math.floor(x / 50) + i},${Math.floor(z / 50) + j}`) ?? []) if (Math.hypot(p.x - x, p.z - z) < r) return true;
      return false;
    };
    const names = ['Duxbury Point Road', 'Lighthouse Road', 'Phoenix Ridge Road', 'Shore Drive', 'Phoenix Landing Road', 'Fairfax-Bolinas Road', 'Sky Oaks Road', 'Ridgecrest Boulevard'];
    const worst = new Map<string, { slope: number; at: string }>();
    for (const e of world.edges) {
      if (!names.includes(e.name) || e.deck) continue;
      const hw = e.width / 2;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.5) continue;
        const nx = -(b.z - a.z) / len,
          nz = (b.x - a.x) / len;
        for (let s = 0; s <= len; s += 2) {
          const x = a.x + ((b.x - a.x) * s) / len,
            z = a.z + ((b.z - a.z) * s) / len;
          if (nearJunction(x, z, hw + 12)) continue;
          const slope = Math.abs(t.heightAt(x + nx * hw, z + nz * hw) - t.heightAt(x - nx * hw, z - nz * hw)) / (2 * hw);
          if (slope > (worst.get(e.name)?.slope ?? 0)) worst.set(e.name, { slope, at: `${Math.round(x)}, ${Math.round(z)}` });
        }
      }
    }
    const report = [...worst].map(([n, w]) => `${n} ${(w.slope * 100).toFixed(0)}% at ${w.at}`).join('; ');
    // There were 94% on Phoenix Ridge Road beside Lakeview Fire Road, 392% on Sky Oaks Road on the
    // brink of its wall and 33% on Shore Drive; now 10%, 43% (its very end, by the car park's
    // edge) and 3%. Bolinas-Fairfax Road's 36% (-9361, -3516) is on a hairpin of the real road:
    // its legs run 14 m apart and 7 m apart in height, so the 5 m grid can't hold a level 6.5 m
    // road beside the bank between them.
    for (const [name, w] of worst) expect(w.slope, report).toBeLessThan(name === 'Sky Oaks Road' ? 0.45 : name === 'Fairfax-Bolinas Road' ? 0.37 : 0.2);
  });
});
