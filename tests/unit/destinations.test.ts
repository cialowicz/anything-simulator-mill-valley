import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { activityMap } from '../../src/gameplay/activity-map';
import { groupPlaces } from '../../src/gameplay/travel';
import { policeStation } from '../../src/gameplay/police';
import { specs } from '../../src/gameplay/vehicles';
import { readTerrain } from './map-files';
import { lighthouseLayout, lighthouseRules } from '../../src/world/lighthouse';
import { heroHQRules } from '../../src/world/hero-hq-site';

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
/** Whether a point is inside a footprint (even-odd rule). */
const inside = (ring: { x: number; z: number }[], v: { x: number; z: number }) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > v.z !== b.z > v.z && v.x < ((b.x - a.x) * (v.z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
};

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
  'Mill Valley Fire Station',
  'Throckmorton Ridge Fire Station',
  'Mesozoic Mountain Landing',
  'Fort Baker',
  'Larkspur',
  'Redwood High School',
  'Corte Madera Town Park',
  'College of Marin',
  'Vindicators Viewtower',
  'Duxbury Point Light',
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

  it('has both fire stations: Mill Valley’s by Chief Ruiz, facing the fire engine, and Throckmorton Ridge’s up on the ridge', () => {
    const { ruiz, dana } = activityMap(world, layout);
    const downtown = place('Mill Valley Fire Station');
    expect(dist(downtown, ruiz)).toBeLessThan(40);
    // Not on top of them.
    expect(dist(downtown, ruiz)).toBeGreaterThan(2);
    expect(dist(downtown, dana)).toBeGreaterThan(2);
    const engine = layout.vehicles.find((v) => v.id === 'fire-engine')!;
    const to = { x: engine.x - downtown.x, z: engine.z - downtown.z };
    // Forward is (−sin yaw, −cos yaw): the engine is within 45° of straight ahead.
    expect((-Math.sin(downtown.yaw) * to.x - Math.cos(downtown.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.7);
    expect(dist(place('Throckmorton Ridge Fire Station'), poi('Throckmorton Fire Station'))).toBeLessThan(150);
    // The wildland engine waits at Throckmorton, the ride there (specs/42-jobs.md#wildfires).
    const brush = layout.vehicles.find((v) => v.id === 'wildland-engine')!;
    expect(brush.model).toBe('wildland');
    expect(dist(brush, place('Throckmorton Ridge Fire Station'))).toBeLessThan(40);
  });

  it('puts the wildland engine and Captain Hollis on Throckmorton Ridge Fire Station’s west side, and you arrive facing them (specs/42-jobs.md#wildfires)', () => {
    const station = poi('Throckmorton Fire Station');
    const building = world.buildings.find((b) => inside(b.ring, station))!;
    expect(building).toBeDefined();
    const cx = building.ring.reduce((t, p) => t + p.x, 0) / building.ring.length;
    // Its west wall: the side whose outward face points most to the west, by length.
    const walls = building.ring.map((p, i) => [p, building.ring[(i + 1) % building.ring.length]] as const);
    const westness = ([p, q]: (typeof walls)[number]) => Math.abs(q.z - p.z) * (p.x + q.x < 2 * cx ? 1 : -1);
    const [p, q] = walls.reduce((best, w) => (westness(w) > westness(best) ? w : best));
    const along = { x: (q.x - p.x) / dist(p, q), z: (q.z - p.z) / dist(p, q) };
    const fromWall = (v: { x: number; z: number }) => Math.abs((v.x - p.x) * along.z - (v.z - p.z) * along.x);
    const { hollis } = activityMap(world, layout);
    const brush = layout.vehicles.find((v) => v.id === 'wildland-engine')!;
    for (const who of [brush, hollis]) {
      expect(inside(building.ring, who)).toBe(false);
      expect(who.x).toBeLessThan(cx);
      // Beside the wall, not off past either end of it.
      const t = (who.x - p.x) * along.x + (who.z - p.z) * along.z;
      expect(t).toBeGreaterThan(-2);
      expect(t).toBeLessThan(dist(p, q) + 2);
    }
    expect(fromWall(brush)).toBeLessThan(6);
    expect(fromWall(hollis)).toBeLessThan(8);
    // Parked along the wall: its forward (−sin yaw, −cos yaw) within 20° of the wall's line.
    expect(Math.abs(-Math.sin(brush.yaw) * along.x - Math.cos(brush.yaw) * along.z)).toBeGreaterThan(Math.cos((20 * Math.PI) / 180));
    // Level enough to stay put, with nothing solid where it stands.
    const y = world.ground(brush.x, brush.z, 1e4).y;
    expect(world.solid(brush.x, brush.z, 1, y + 0.3, y + 2)).toBeNull();
    for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) expect(Math.abs(world.ground(brush.x + dx, brush.z + dz, 1e4).y - y)).toBeLessThan(0.5);
    // Hollis clear of the engine (its doors take E first), on open ground, facing west.
    expect(dist(hollis, brush)).toBeGreaterThan(4);
    expect(dist(hollis, brush)).toBeLessThan(10);
    const hy = world.ground(hollis.x, hollis.z, 1e4).y;
    expect(world.solid(hollis.x, hollis.z, 0.6, hy + 0.2, hy + 1.8)).toBeNull();
    expect(world.roadAt(hollis.x, hollis.z)).toBeUndefined();
    expect(forest.clutter(hollis.x, hollis.z, 0.8)).toBe(false);
    expect(-Math.sin(hollis.yaw)).toBeLessThan(-0.7);
    // Fast travel: on that side too, within 25 m of them both, facing Hollis within 45°.
    const arrive = place('Throckmorton Ridge Fire Station');
    expect(arrive.x).toBeLessThan(cx);
    expect(dist(arrive, hollis)).toBeLessThan(25);
    expect(dist(arrive, brush)).toBeLessThan(25);
    expect(dist(arrive, hollis)).toBeGreaterThan(3);
    const to = { x: hollis.x - arrive.x, z: hollis.z - arrive.z };
    expect((-Math.sin(arrive.yaw) * to.x - Math.cos(arrive.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.7);
    // Nearly straight ahead, with nothing in the way of him: no wall, tree, bush or rise of the
    // ground between, nor round where the camera hangs behind you.
    expect((-Math.sin(arrive.yaw) * to.x - Math.cos(arrive.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(Math.cos((15 * Math.PI) / 180));
    const eye = world.ground(arrive.x, arrive.z, 1e4).y + 1.6,
      face = world.ground(hollis.x, hollis.z, 1e4).y + 1.5;
    const d = dist(arrive, hollis);
    for (let t = -4; t < d - 1; t += 0.5) {
      const x = arrive.x + (to.x / d) * t,
        z = arrive.z + (to.z / d) * t;
      const sight = eye + ((face - eye) * Math.max(0, t)) / d;
      expect(forest.clutter(x, z, 0.4), `plant ${t.toFixed(1)} m along`).toBe(false);
      expect(world.solid(x, z, 0.3, sight - 0.4, sight + 0.4), `solid ${t.toFixed(1)} m along`).toBeNull();
      expect(world.ground(x, z, 1e4).y, `ground ${t.toFixed(1)} m along`).toBeLessThan(sight - 0.5);
    }
  });

  it('has Larkspur, Redwood High, Corte Madera Town Park and College of Marin, each where it is', () => {
    const at = (lat: number, lon: number) => ({
      x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
      z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
    });
    // Downtown Larkspur, by the street on Magnolia Avenue.
    const larkspur = place('Larkspur');
    expect(dist(larkspur, at(37.93459, -122.53519))).toBeLessThan(150);
    expect(world.edges.some((e) => e.name === 'Magnolia Avenue' && e.points.some((p) => dist(p, larkspur) < 60))).toBe(true);
    expect(dist(place('Redwood High School'), poi('Redwood High School'))).toBeLessThan(250);
    expect(dist(place('Corte Madera Town Park'), at(37.92698, -122.52454))).toBeLessThan(200);
    expect(dist(place('College of Marin'), at(37.9515, -122.5488))).toBeLessThan(250);
    // Redwood High's MD 500 and the park's gyrocopter are a short walk away.
    expect(layout.vehicles.some((v) => v.model === 'md500' && dist(v, place('Redwood High School')) < 250)).toBe(true);
    expect(layout.vehicles.some((v) => v.model === 'gyro' && dist(v, place('Corte Madera Town Park')) < 250)).toBe(true);
  });

  it('puts Vindicators Viewtower on its forecourt, facing the entry steps, with a car beside you, in place of the Meadow Club', () => {
    const hq = world.hq!;
    const at = place('Vindicators Viewtower');
    const local = { x: at.x - hq.x, z: at.z - hq.z };
    const r = heroHQRules;
    expect(local.x).toBeGreaterThan(r.forecourt.x[0]);
    expect(local.x).toBeLessThan(r.terrace.x[0]);
    expect(local.z).toBeGreaterThan(r.terrace.z[1]);
    expect(local.z).toBeLessThan(r.garage.door.z[0]);
    expect(world.ground(at.x, at.z, 1e4).y).toBeCloseTo(hq.plaza + r.forecourt.y, 2);
    // Facing the steps' foot, within 45°.
    const foot = { x: hq.x + r.steps.x[0], z: hq.z + (r.steps.z[0] + r.steps.z[1]) / 2 };
    const want = Math.atan2(-(foot.x - at.x), -(foot.z - at.z));
    expect(Math.abs(Math.atan2(Math.sin(at.yaw - want), Math.cos(at.yaw - want)))).toBeLessThan(Math.PI / 4);
    expect(layout.vehicles.some((v) => specs[v.model].kind === 'car' && dist(v, at) < 15)).toBe(true);
    expect(layout.places.some((p) => p.name === 'Meadow Club')).toBe(false);
  });

  it('has Duxbury Point Light: on its pad, facing the tower, clear of it and the cottage, with a car by the cottage', () => {
    const light = world.lighthouse!;
    const { tower, cottage } = lighthouseLayout(light, (x, z) => world.terrain.heightAt(x, z));
    const at = place('Duxbury Point Light');
    expect(dist(at, light)).toBeLessThan(light.radius);
    expect(dist(at, tower)).toBeGreaterThan(lighthouseRules.towerBase / 2 + 2);
    for (const c of [cottage, ...cottage.corners]) expect(dist(at, c)).toBeGreaterThan(2);
    // Facing the tower: forward is (−sin yaw, −cos yaw).
    const to = { x: tower.x - at.x, z: tower.z - at.z };
    expect((-Math.sin(at.yaw) * to.x - Math.cos(at.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.7);
    expect(layout.vehicles.some((v) => specs[v.model].kind === 'car' && dist(v, cottage) < 40)).toBe(true);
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
    expect(around.places.map((p) => p.name)).toEqual([
      'Sausalito',
      'Tiburon',
      'Larkspur',
      'Corte Madera Town Park',
      'Bolinas',
      'Stinson Beach',
      'Muir Beach',
      'Muir Woods',
      'Mt. Tam Peak',
      'Lagunitas Ridge Racetrack',
      'Ridge Paddock',
      'Duxbury Point Light',
      'Mesozoic Mountain Landing',
    ]);
    expect(new Set(layout.places.map((p) => p.name)).size).toBe(layout.places.length);
  });

  it('keeps every vehicle’s id its own', () => {
    expect(new Set(layout.vehicles.map((v) => v.id)).size).toBe(layout.vehicles.length);
  });
});
