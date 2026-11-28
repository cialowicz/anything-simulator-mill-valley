import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { groupPlaces } from '../../src/gameplay/travel';
import { policeStation } from '../../src/gameplay/police';
import { specs } from '../../src/gameplay/vehicles';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const layout = millValleyLayout(world, forest);

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const place = (name: string) => {
  const found = layout.places.find((p) => p.name === name);
  expect(found, name).toBeTruthy();
  return found!.place;
};
const poi = (name: string) => world.pois.find((p) => p.name === name)!;

/** Each Mill Valley school's fast-travel name, and its name on the map. */
const schools: [string, string][] = [
  ['Old Mill Elementary', 'Old Mill Elementary School'],
  ['Park Elementary', 'Park Elementary School'],
  ['Edna Maguire Elementary', 'Edna Maguire Elementary School'],
  ['Tam Valley Elementary', 'Tamalpais Valley Elementary School'],
  ['Strawberry Point School', 'Strawberry Point School'],
  ['Mill Valley Middle School', 'Mill Valley Middle School'],
  ['Tamalpais High School', 'Tamalpais High School'],
  ['Marin Horizon School', 'Marin Horizon School'],
  ['Mt. Tam School', 'Mt. Tam School'],
  ['Terra Marin School', 'Terra Marin School'],
];

const added = [
  ...schools.map(([name]) => name).filter((n) => n !== 'Tam Valley Elementary'),
  'Community Center',
  "Mayor's Lookout",
  'Mill Valley Police Station',
  'Angel Island Barracks',
  'Fort Baker',
];

describe('fast-travel destinations', () => {
  it('has every Mill Valley school, near its school', () => {
    for (const [name, mapped] of schools) expect(dist(place(name), poi(mapped)), name).toBeLessThan(180);
  });

  it('names Gardner Lookout’s place Mt. Tam Peak', () => {
    expect(dist(place('Mt. Tam Peak'), world.lookout!.arrival)).toBeLessThan(1);
    expect(layout.places.some((p) => p.name === 'Gardner Lookout')).toBe(false);
  });

  it('has the Community Center, Mayor’s Lookout, the police station and Fort Baker', () => {
    const at = (lat: number, lon: number) => ({
      x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
      z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
    });
    expect(dist(place('Community Center'), at(37.8987822, -122.527883))).toBeLessThan(150);
    expect(dist(place("Mayor's Lookout"), world.mayorsLaunch!)).toBeLessThan(40);
    expect(dist(place('Mill Valley Police Station'), policeStation(world)!.door)).toBeLessThan(40);
    expect(dist(place('Fort Baker'), at(37.837055, -122.479662))).toBeLessThan(300);
    expect(layout.vehicles.some((v) => v.model === 'apache' && dist(v, place('Fort Baker')) < 120)).toBe(true);
  });

  it('parks two Apaches and two Humvees by the Angel Island Barracks', () => {
    const barracks = place('Angel Island Barracks');
    expect(dist(barracks, { x: 11112, z: 5000 })).toBeLessThan(200);
    for (const model of ['apache', 'humvee'] as const) {
      const near = layout.vehicles.filter((v) => v.model === model && dist(v, barracks) < 90);
      expect(near.length, model).toBe(2);
      for (const v of near) {
        const y = world.ground(v.x, v.z, 1e4).y;
        expect(y, v.id).toBeGreaterThan(world.waterLevel + 0.5);
        expect(world.solid(v.x, v.z, model === 'apache' ? specs.apache.wingspan / 2 : 2.4, y + 0.3, y + 1.8), v.id).toBeNull();
      }
    }
    expect(layout.vehicles.some((v) => v.model === 'humvee' && dist(v, barracks) < 40)).toBe(true);
  });

  it('arrives on clear, dry ground, clear of the parked vehicles', () => {
    for (const name of added) {
      const q = place(name);
      const y = world.ground(q.x, q.z, 1e4).y;
      expect(y, name).toBeGreaterThan(world.waterLevel + 0.3);
      expect(world.solid(q.x, q.z, 0.5, y + 0.2, y + 1.8), name).toBeNull();
      expect(forest.clutter(q.x, q.z, 0.5), name).toBe(false);
      for (const v of layout.vehicles) expect(dist(v, q), `${name}: ${v.id}`).toBeGreaterThan(2.5);
    }
  });

  it('arrives with a view: open ground ahead, and room for the camera behind', () => {
    for (const name of added.filter((n) => n !== "Mayor's Lookout")) {
      const q = place(name);
      const y = world.ground(q.x, q.z, 1e4).y;
      // Forward is (−sin yaw, −cos yaw); the camera follows about 6 m back.
      for (let d = -6; d <= 12; d++) {
        const x = q.x - Math.sin(q.yaw) * d,
          z = q.z - Math.cos(q.yaw) * d;
        expect(world.solid(x, z, 0.5, y + 1, y + 2.5), `${name} at ${d} m`).toBeNull();
      }
    }
  });

  it('has a ride within 40 m: a car, or at Mayor’s Lookout its hang glider', () => {
    for (const name of added) {
      const q = place(name);
      const ride = layout.vehicles.some((v) => {
        const spec = specs[v.model];
        if (dist(v, q) >= 40) return false;
        return name === "Mayor's Lookout" ? v.model === 'glider' : spec.kind === 'car' && !spec.bike;
      });
      expect(ride, name).toBe(true);
    }
  });

  it('gives every place a group of its own: none is left over around Marin', () => {
    const groups = groupPlaces(layout.places, (layout.marinas ?? []).map((m) => m.name));
    const around = groups.find((g) => g.group === 'Around Marin')!;
    expect(around.places.map((p) => p.name)).toEqual(['Sausalito', 'Tiburon', 'Bolinas', 'Stinson Beach', 'Muir Beach', 'Mt. Tam Peak']);
    expect(new Set(layout.places.map((p) => p.name)).size).toBe(layout.places.length);
  });

  it('keeps every vehicle’s id its own', () => {
    expect(new Set(layout.vehicles.map((v) => v.id)).size).toBe(layout.vehicles.length);
  });
});
