import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Plane } from '../../src/physics/plane';
import { seaplaneAnchor } from '../../src/gameplay/seaplane-base';
import { phoenixLanding } from '../../src/gameplay/marinas';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import type { Place } from '../../src/world/map';
import { dockGround, mooringRules, seaplaneBase } from '../../src/gameplay/seaplane-base';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { readTerrain } from './map-files';

/** Land west of x = 100 rising gently, a beach, then a bay 4 m deep from x = 140 east. */
const shore = (x: number) => (x < 100 ? 1 + (100 - x) * 0.02 : x < 140 ? 1 - ((x - 100) / 40) * 5 : -4);
const world = flatWorld({ height: (x) => shore(x), waterLevel: 0 });
const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, 1e4).y;

/**
 * True if the airplane moored at `go` can taxi `distance` m straight ahead without its collision
 * footprint (its fuselage and wings) ever touching that of the airplane moored at `stay`.
 */
function clearWayOut(w: PhysicsWorld, go: { spot: Place; spec: PlaneSpec }, stay: { spot: Place; spec: PlaneSpec }, distance: number) {
  const moving = new Plane(go.spec),
    parked = new Plane(stay.spec);
  moving.place(w, go.spot.x, go.spot.z, go.spot.yaw);
  parked.place(w, stay.spot.x, stay.spot.z, stay.spot.yaw);
  const them = parked.footprint();
  const ahead = { x: -Math.sin(go.spot.yaw), z: -Math.cos(go.spot.yaw) };
  let closest = Infinity;
  for (let s = 0; s <= distance; s += 0.5)
    for (const c of moving.footprint())
      for (const o of them) closest = Math.min(closest, Math.hypot(c.x + ahead.x * s - o.x, c.z + ahead.z * s - o.z) - c.radius - o.radius);
  return closest;
}

describe('the seaplane base', () => {
  const base = seaplaneBase(world, { x: 60, z: 0 })!;

  it('finds water near the anchor and runs a dock out to it from the shore', () => {
    expect(base).not.toBeNull();
    const { a, b } = base.dock;
    // From dry land out over the water.
    expect(depth(a.x, a.z)).toBeLessThan(0);
    expect(depth(b.x, b.z)).toBeGreaterThan(mooringRules.depth - 0.01);
    expect(base.dock.y).toBeCloseTo(world.waterLevel + mooringRules.deckHeight, 6);
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(80);
    // Pointing out over 300 m of water.
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 5; s <= mooringRules.run; s += 10) expect(depth(b.x + ((b.x - a.x) / l) * s, b.z + ((b.z - a.z) / l) * s)).toBeGreaterThan(mooringRules.floatDepth);
  });

  it('forks at its end into two 12 m fingers, each 30° off the dock', () => {
    const { a, b } = base.dock;
    const line = Math.atan2(b.z - a.z, b.x - a.x);
    expect(base.fingers).toHaveLength(2);
    const turns = base.fingers.map((f) => {
      // Each starts at the dock's end, so the deck is one walk from the shore.
      expect(Math.hypot(f.a.x - b.x, f.a.z - b.z)).toBeLessThan(1e-6);
      expect(Math.hypot(f.b.x - f.a.x, f.b.z - f.a.z)).toBeCloseTo(mooringRules.finger, 6);
      expect(f.y).toBe(base.dock.y);
      expect(f.width).toBe(base.dock.width);
      expect(f.solid).toBeFalsy();
      // Out over the water.
      expect(depth(f.b.x, f.b.z)).toBeGreaterThan(mooringRules.depth - 0.01);
      return Math.atan2(Math.sin(Math.atan2(f.b.z - f.a.z, f.b.x - f.a.x) - line), Math.cos(Math.atan2(f.b.z - f.a.z, f.b.x - f.a.x) - line));
    });
    expect(Math.abs(turns[0])).toBeCloseTo(mooringRules.fork, 6);
    expect(turns[1]).toBeCloseTo(-turns[0], 6);
    // The deck is walkable all the way from the dock to each finger's end.
    for (const f of base.fingers)
      for (let t = 0; t <= 1; t += 0.05) expect(dockGround([base.dock, ...base.fingers], b.x + (f.b.x - b.x) * t, b.z + (f.b.z - b.z) * t, 10)).toBeCloseTo(base.dock.y, 6);
  });

  it('moors each airplane on the outside of its own finger, nose along it', () => {
    for (const [spot, finger] of [
      [base.spots.beaver, base.fingers[0]],
      [base.spots.cub, base.fingers[1]],
    ] as const) {
      const d = { x: finger.b.x - finger.a.x, z: finger.b.z - finger.a.z };
      const l = Math.hypot(d.x, d.z);
      // Facing along the finger, away from the dock.
      expect(-Math.sin(spot.yaw) * (d.x / l) - Math.cos(spot.yaw) * (d.z / l)).toBeGreaterThan(Math.cos(1e-3));
      // Beside it, away from the other finger.
      const other = finger === base.fingers[0] ? base.fingers[1] : base.fingers[0];
      const side = (p: { x: number; z: number }) => Math.sign(d.x * (p.z - finger.a.z) - d.z * (p.x - finger.a.x));
      expect(side(spot)).toBe(-side(other.b));
    }
  });

  it('lets each airplane taxi 60 m straight out without touching the other', () => {
    const beaver = { spot: base.spots.beaver, spec: specs.beaver as PlaneSpec },
      cub = { spot: base.spots.cub, spec: specs.cub as PlaneSpec };
    expect(clearWayOut(world, cub, beaver, 60)).toBeGreaterThan(0.5);
    expect(clearWayOut(world, beaver, cub, 60)).toBeGreaterThan(0.5);
  });

  it('moors the Beaver and the Super Cub either side of the dock, noses to open water', () => {
    const spots = [base.spots.beaver, base.spots.cub];
    for (const [spot, spec] of [
      [base.spots.beaver, specs.beaver],
      [base.spots.cub, specs.cub],
    ] as [typeof base.spots.cub, PlaneSpec][]) {
      // Deep enough under every float corner.
      const f = spec.floats!;
      for (const side of [-1, 1])
        for (const z of [f.front, f.back]) {
          const c = Math.cos(spot.yaw),
            s = Math.sin(spot.yaw);
          const x = spot.x + side * f.x * c + z * s,
            zz = spot.z - side * f.x * s + z * c;
          expect(depth(x, zz)).toBeGreaterThan(0.8);
        }
      // Facing out along the dock (which points away from the shore, east), turned the fork's 30° off it.
      const { a, b } = base.dock;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      expect((b.x - a.x) / l).toBeGreaterThan(0.7);
      expect(-Math.sin(spot.yaw) * ((b.x - a.x) / l) - Math.cos(spot.yaw) * ((b.z - a.z) / l)).toBeCloseTo(Math.cos(mooringRules.fork), 6);
    }
    // On opposite sides of the dock, clear of each other's wings.
    const d = { x: base.dock.b.x - base.dock.a.x, z: base.dock.b.z - base.dock.a.z };
    const side = (p: { x: number; z: number }) => Math.sign(d.x * (p.z - base.dock.a.z) - d.z * (p.x - base.dock.a.x));
    expect(side(spots[0])).toBe(-side(spots[1]));
    expect(Math.hypot(spots[0].x - spots[1].x, spots[0].z - spots[1].z)).toBeGreaterThan(10);
  });

  it('is walkable at deck height, and a floatplane door is within reach of it', () => {
    const { a, b, y } = base.dock;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    expect(dockGround([base.dock], mid.x, mid.z, 10)).toBeCloseTo(y, 6);
    expect(dockGround([base.dock], mid.x, mid.z, y - 1)).toBeNull();
    expect(dockGround([base.dock], mid.x + 20, mid.z + 20, 10)).toBeNull();
    // Each airplane's door on the dock side stands on the deck.
    for (const [spot, spec] of [
      [base.spots.beaver, specs.beaver],
      [base.spots.cub, specs.cub],
    ] as [typeof base.spots.cub, PlaneSpec][]) {
      const reach = spec.floats!.x + spec.floats!.width / 2 + 1;
      const doors = [-1, 1].map((side) => ({
        x: spot.x + side * reach * Math.cos(spot.yaw) + spec.eye[2] * Math.sin(spot.yaw),
        z: spot.z - side * reach * Math.sin(spot.yaw) + spec.eye[2] * Math.cos(spot.yaw),
      }));
      expect(doors.some((door) => dockGround([base.dock, ...base.fingers], door.x, door.z, 10) !== null)).toBe(true);
    }
  });

  it('arrives on the dock at its shore end', () => {
    expect(dockGround([base.dock], base.arrival.x, base.arrival.z, 10)).not.toBeNull();
  });

  it('gives up where there is no water', () => {
    expect(seaplaneBase(flatWorld({ waterLevel: -100 }), { x: 0, z: 0 })).toBeNull();
  });
});

describe('the seaplane base in Mill Valley', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const mv = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const layout = millValleyLayout(mv);

  it('moors the Beaver and Super Cub at a dock on the bay near Seaplane Adventures', () => {
    const beaver = layout.vehicles.find((v) => v.model === 'beaver')!;
    const cub = layout.vehicles.find((v) => v.model === 'cub')!;
    expect(beaver).toBeDefined();
    expect(cub).toBeDefined();
    for (const v of [beaver, cub]) expect(Math.hypot(v.x - seaplaneAnchor.x, v.z - seaplaneAnchor.z)).toBeLessThan(800);
    // Its dock is the map's first; the marinas' follow (specs/40-watercraft.md).
    const dock = mv.docks[0];
    expect(Math.hypot(dock.b.x - seaplaneAnchor.x, dock.b.z - seaplaneAnchor.z)).toBeLessThan(800);
    expect(Math.hypot(dock.b.x - beaver.x, dock.b.z - beaver.z)).toBeLessThan(20);
    expect(layout.places.some((p) => p.name === 'Manzanita Seaplane Base')).toBe(true);
    // A car waits on the shore.
    expect(layout.vehicles.some((v) => v.id === 'seaplane-car')).toBe(true);
  });

  it('moors a second Beaver and Super Cub at Phoenix Landing on Phoenix Inlet, with a clear way out', () => {
    const second = ['phoenix-beaver', 'phoenix-cub'].map((id) => layout.vehicles.find((v) => v.id === id)!);
    for (const v of second) {
      expect(v, 'moored').toBeDefined();
      expect(Math.hypot(v.x - phoenixLanding.x, v.z - phoenixLanding.z)).toBeLessThan(150);
      const plane = new Plane(specs[v.model] as PlaneSpec);
      plane.place(mv, v.x, v.z, v.yaw);
      expect(plane.afloat).toBe(true);
    }
    expect(clearWayOut(mv, { spot: second[1], spec: specs.cub as PlaneSpec }, { spot: second[0], spec: specs.beaver as PlaneSpec }, 60)).toBeGreaterThan(0.5);
    // The HUD leads floatplanes home to the nearer base.
    expect(layout.seaplaneBases?.length).toBe(2);
    expect(layout.places.filter((p) => p.name === 'Manzanita Seaplane Base').length).toBe(1);
    expect(layout.places.some((p) => p.name === 'Phoenix Landing Seaplane Base')).toBe(true);
  });

  it('floats both airplanes at their moorings, facing a take-off run down the channel', () => {
    for (const model of ['beaver', 'cub'] as const) {
      const spot = layout.vehicles.find((v) => v.model === model)!;
      const plane = new Plane(specs[model]);
      plane.place(mv, spot.x, spot.z, spot.yaw);
      expect(plane.afloat).toBe(true);
      plane.body.wake();
      for (let t = 0; t < 3; t += 1 / 120) plane.step(1 / 120, mv);
      expect(plane.afloat).toBe(true);
      expect(plane.crashed).toBe(false);
      expect(plane.wet).toBe(false);
    }
    // Each can taxi straight out past the other.
    const moored = (model: 'beaver' | 'cub') => ({ spot: layout.vehicles.find((v) => v.model === model)!, spec: specs[model] as PlaneSpec });
    expect(clearWayOut(mv, moored('cub'), moored('beaver'), 60)).toBeGreaterThan(0.5);
    expect(clearWayOut(mv, moored('beaver'), moored('cub'), 60)).toBeGreaterThan(0.5);
    // The dock's fingers follow it in the map's docks.
    expect(mv.docks.slice(1, 3).every((f) => Math.hypot(f.a.x - mv.docks[0].b.x, f.a.z - mv.docks[0].b.z) < 1e-6)).toBe(true);
    // Straight ahead of the moored airplanes, 300 m of water at least 0.85 m deep: a take-off run.
    const { a, b } = mv.docks[0];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 5; s <= 300; s += 5)
      expect(mv.waterLevel - mv.ground(b.x + ((b.x - a.x) / l) * s, b.z + ((b.z - a.z) / l) * s, 1e4).y).toBeGreaterThan(0.85);
  });
});
