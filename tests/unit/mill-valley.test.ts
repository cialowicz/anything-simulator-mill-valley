import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apronLift, parseMap, roadLift, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { TrafficControl } from '../../src/gameplay/traffic-control';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readFileSync('public/data/mill-valley.bin');
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
world.obstacles = (x, z, r) => forest.trunks(x, z, r);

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

  it('grows trees on the hills but never on roads or in buildings', () => {
    let count = 0,
      redwoods = 0;
    for (const t of forest.within(-1500, -1500, 0, 0)) {
      count++;
      if (t.kind === 'redwood') redwoods++;
      expect(world.roadAt(t.x, t.z)).toBeUndefined();
      expect(world.buildingNear(t.x, t.z, 1)).toBe(false);
    }
    expect(count).toBeGreaterThan(3000);
    expect(redwoods).toBeGreaterThan(count * 0.2);
  });
});
