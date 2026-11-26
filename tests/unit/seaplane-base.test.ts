import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Plane } from '../../src/physics/plane';
import { seaplaneAnchor } from '../../src/gameplay/seaplane-base';
import { flatWorld } from '../../src/physics/world';
import { dockGround, mooringRules, seaplaneBase } from '../../src/gameplay/seaplane-base';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';

/** Land west of x = 100 rising gently, a beach, then a bay 4 m deep from x = 140 east. */
const shore = (x: number) => (x < 100 ? 1 + (100 - x) * 0.02 : x < 140 ? 1 - ((x - 100) / 40) * 5 : -4);
const world = flatWorld({ height: (x) => shore(x), waterLevel: 0 });
const depth = (x: number, z: number) => world.waterLevel - world.ground(x, z, 1e4).y;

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
      // Facing away from the shore (east, which is yaw −90°).
      expect(-Math.sin(spot.yaw)).toBeGreaterThan(0.7);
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
      expect(doors.some((door) => dockGround([base.dock], door.x, door.z, 10) !== null)).toBe(true);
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
  const bin = readFileSync('public/data/mill-valley.bin');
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
    expect(layout.places.some((p) => p.name === 'Seaplane base')).toBe(true);
    // A car waits on the shore.
    expect(layout.vehicles.some((v) => v.id === 'seaplane-car')).toBe(true);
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
    // Straight ahead of the moored airplanes, 300 m of water at least 0.85 m deep: a take-off run.
    const { a, b } = mv.docks[0];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 5; s <= 300; s += 5)
      expect(mv.waterLevel - mv.ground(b.x + ((b.x - a.x) / l) * s, b.z + ((b.z - a.z) / l) * s, 1e4).y).toBeGreaterThan(0.85);
  });
});
