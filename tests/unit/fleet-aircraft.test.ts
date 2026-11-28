import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { layOutParks, ParkObstacles } from '../../src/world/parks';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { specs, type ModelId, type PlaneSpec } from '../../src/gameplay/vehicles';
import { flightCourses } from '../../src/gameplay/challenges';
import { Helicopter } from '../../src/physics/helicopter';
import { Gyro } from '../../src/physics/gyro';
import { Plane } from '../../src/physics/plane';

// Aircraft around town (specs/05-flight.md#aircraft-around-town), laid out as the game does:
// with the forest and the parks' equipment in the way.
const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readFileSync('public/data/mill-valley.bin');
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const parks = layOutParks(world);
const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r)];
const layout = millValleyLayout(world, forest);
const courses = flightCourses(world, world.lookout);

const project = (lat: number, lon: number) => ({
  x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
  z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
});
const reach = (model: ModelId) => {
  const s = specs[model];
  return s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
};

const places: { name: string; at: { x: number; z: number }; within: number; ids: [string, ModelId][] }[] = [
  { name: 'Boyle Park', at: project(37.905204, -122.53819), within: 150, ids: [['boyle-heli', 'md500']] },
  {
    name: 'the community center',
    at: project(37.8987822, -122.527883),
    within: 400,
    ids: [
      ['community-heli', 'md500'],
      ['community-gyro', 'gyro'],
      ['community-apache', 'apache'],
    ],
  },
  {
    name: 'Fort Baker',
    at: project(37.837055, -122.479662),
    within: 400,
    ids: [
      ['fort-heli', 'md500'],
      ['fort-gyro', 'gyro'],
      ['fort-apache', 'apache'],
    ],
  },
  { name: 'Old Mill Elementary', at: project(37.906137, -122.552533), within: 60, ids: [['oldmill-heli', 'md500']] },
];

describe('aircraft around town', () => {
  for (const place of places)
    for (const [id, model] of place.ids)
      it(`parks the ${model} ${id} near ${place.name}, on open, level ground`, () => {
        const v = layout.vehicles.find((w) => w.id === id)!;
        expect(v, id).toBeDefined();
        expect(v.model).toBe(model);
        expect(Math.hypot(v.x - place.at.x, v.z - place.at.z)).toBeLessThan(place.within);
        const R = reach(model);
        const y = world.ground(v.x, v.z, 1e4).y;
        expect(y).toBeGreaterThan(world.waterLevel + 0.5);
        let lo = y,
          hi = y;
        for (let k = 0; k < 16; k++) {
          const x = v.x + Math.cos((k * Math.PI) / 8) * R,
            z = v.z + Math.sin((k * Math.PI) / 8) * R;
          const g = world.ground(x, z, 1e4).y;
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
          expect(world.roadAt(x, z), `${id} road at ${k}`).toBeFalsy();
        }
        expect(hi - lo).toBeLessThanOrEqual(0.4);
        expect(world.roadAt(v.x, v.z)).toBeFalsy();
        expect(world.solid(v.x, v.z, R, y + 0.2, y + 3)).toBeNull();
        expect(forest.clutter(v.x, v.z, R)).toBe(false);
        for (const piece of parks.pieces) expect(Math.hypot(piece.x - v.x, piece.z - v.z), piece.kind).toBeGreaterThan(R + 1);
        for (const c of courses) if (c.target) expect(Math.hypot(c.target.x - v.x, c.target.z - v.z), c.id).toBeGreaterThan(c.target.radius + R);
        for (const w of layout.vehicles) if (w !== v) expect(Math.hypot(w.x - v.x, w.z - v.z), w.id).toBeGreaterThan(reach(w.model) + R + 2);
      });

  it.each(['community-gyro', 'fort-gyro'])('gives %s a level, clear lane 120 m long for its takeoff run', (id) => {
    const v = layout.vehicles.find((w) => w.id === id)!;
    const y = world.ground(v.x, v.z, 1e4).y;
    const fx = -Math.sin(v.yaw),
      fz = -Math.cos(v.yaw);
    const half = (specs.gyro as PlaneSpec).gyro!.radius;
    for (let d = 0; d <= 120; d += 5)
      for (const side of [-half, 0, half]) {
        const x = v.x + fx * d + fz * side,
          z = v.z + fz * d - fx * side;
        const g = world.ground(x, z, 1e4).y;
        expect(Math.abs(g - y), `${d} m, ${side}`).toBeLessThan(1.5);
        expect(world.solid(x, z, 1, g + 0.2, g + 3), `${d} m, ${side}`).toBeNull();
        expect(forest.clutter(x, z, 1.5), `${d} m, ${side}`).toBe(false);
      }
  });

  it('rests each helicopter and gyrocopter level without crashing', () => {
    for (const place of places)
      for (const [id, model] of place.ids) {
        const v = layout.vehicles.find((w) => w.id === id)!;
        const spec = specs[model] as PlaneSpec;
        const p: Plane = spec.rotor ? new Helicopter(spec) : spec.gyro ? new Gyro(spec) : new Plane(spec);
        p.place(world, v.x, v.z, v.yaw);
        p.body.wake();
        for (let t = 0; t < 2; t += 1 / 120) p.step(1 / 120, world);
        expect(p.crashed, id).toBe(false);
        expect(Math.abs(Math.asin(p.body.forward.y)), id).toBeLessThan((4 * Math.PI) / 180);
      }
  });
});
