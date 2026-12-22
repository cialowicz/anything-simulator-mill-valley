import { formulaSpec } from '../../src/gameplay/formula';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { townSystems } from '../../src/gameplay/town-setup';
import { wildGround } from '../../src/gameplay/wildfire-map';
import { redFlagSites } from '../../src/gameplay/red-flag';
import { Car, minimumBrake } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs } from '../../src/gameplay/vehicles';
import { runoff, widthAt } from '../../src/world/ridge-profile';
import { Forest, crownRadiusOf } from '../../src/world/trees';
import { groveStyle } from '../../src/world/redwood-groves';
import { earthShare, detailRules } from '../../src/gameplay/surface-detail';
import { approachWidth, loop, plaza } from '../../src/world/lagunitas';
import { parseMap } from '../../src/world/map';
import { clearReach } from '../../src/gameplay/camera-reach';
import { ridgeMesh } from '../../src/world/lagunitas-mesh';
import { MeshData } from '../../src/world/lowpoly';
import { addRoad, edgePieces } from '../../src/world/road-mesh';
import { CHUNK_CELLS } from '../../src/world/terrain-mesh';
import { FAR, paintRoadTile, roadTileGrid } from '../../src/world/far-view';
import { readTerrain } from './map-files';

const bin = readTerrain();
const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.slice().buffer as ArrayBuffer);
const course = map.lagunitas!;

it('follows the ridge and closes a smooth, unobstructed 5.24 km lap', () => {
  const lap = course.lap;
  expect(lap.length).toBeCloseTo(5240, -1);
  const elevations = lap.points.map(p => p.y);
  expect(Math.max(...elevations) - Math.min(...elevations)).toBeCloseTo(111, -1);
  expect(lap.points.filter(p => Math.abs(p.y - p.original) < 10).length / lap.points.length).toBeGreaterThan(0.85);
  expect(Math.max(...lap.points.map(p => Math.abs(p.grade)))).toBeLessThan(0.14);
  expect(lap.at(0)).toEqual(lap.at(lap.length));
  let error = 0, buried = 0;
  for (let s = 0; s < lap.length; s += 2) for (const offset of [-7.08, -1, 1, 7.08]) {
    const { x, z, y } = lap.at(s, offset);
    const ground = map.ground(x, z, y + 1);
    if (ground.surface !== 'pavement' || map.solid(x, z, 0.5, y + 0.2, y + 2)) throw Error('Blocked at ' + s + ' offset ' + offset);
    error = Math.max(error, Math.abs(ground.y - y));
    buried = Math.max(buried, map.terrain.heightAt(x, z) - y);
  }
  expect(error).toBeLessThan(0.03);
  expect(buried).toBe(0);
});

it('routes public traffic into the infield with the full road and walkway beneath the straight', () => {
  const [road, continuation] = map.edges.filter(e => e.name === 'Lagunitas Ridge Road');
  expect(road.b).toBe(continuation.a);
  expect(map.edges.filter(e => e.name === 'Phoenix Ridge Road' && [e.a, e.b].includes(road.a))).toHaveLength(2);
  expect(map.edges.filter(e => e.name === 'Visitor Loop' && [e.a, e.b].includes(continuation.b))).toHaveLength(2);
  const { x, z, y } = course.access.at(1967);
  expect(map.ground(x, z, 1000).y - y).toBeGreaterThan(8);
  for (let s = 1; s < 2200; s += 2) for (const d of [-3.4, 0, 3.4, 5]) {
    const p = course.access.at(s, d);
    const floor = map.ground(p.x, p.z, p.y + 1);
    if (Math.abs(floor.y - p.y) > 0.05 || map.solid(p.x, p.z, 0.3, p.y + 0.2, p.y + 4.2)) throw Error('Blocked approach at ' + s + ' offset ' + d);
    if (Math.abs(s - 1967) < 45) {
      const clearance = map.ceiling(p.x, p.z, p.y + 1) - p.y;
      expect(clearance).toBeGreaterThan(5.5);
      expect(clearance).toBeLessThan(8);
    }
  }
});

it('keeps the ravine under the bridge and surveyed trees off both roads', () => {
  const p = course.lap.at(4430);
  expect(p.y - map.ground(p.x, p.z, p.y - 3).y).toBeGreaterThan(30);
  const t = map.trees!;
  for (let i = 0; i < t.count; i++) {
    if (course.clears(t.x[i], t.z[i])) throw Error('Tree in works at ' + t.x[i] + ', ' + t.z[i]);
  }
});

it('provides an open pit lane, five stands and ten individual pit bikes at seven stops', () => {
  const layout = millValleyLayout(map);
  expect(course.stands).toHaveLength(5);
  expect(course.stops).toHaveLength(7);
  const bikes = layout.vehicles.filter(v => v.id.startsWith('pit-bike-'));
  expect(new Set(bikes.map(v => v.id)).size).toBe(10);
  for (const b of bikes) {
    expect(b.model).toBe('dirtBike');
    const y = map.ground(b.x, b.z, 1000).y;
    expect(map.solid(b.x, b.z, 0.8, y, y + 2)).toBeNull();
  }
  for (const kind of ['road', 'footpath']) expect(course.paths.filter(p => p.kind === kind)).toHaveLength(kind === 'road' ? 4 : 6);
  const car = layout.vehicles.find(v => v.id === 'ridge-sport')!;
  const door = layout.places.find(p => p.name === 'Lagunitas Ridge Racetrack')!.place;
  expect(Math.hypot(car.x - door.x, car.z - door.z)).toBeLessThan(3);
  expect(map.ground(car.x, car.z, 1000).surface).toBe('pavement');
});

it('parks team cars facing pit lane and keeps the trucks clear of the garages and bikes', () => {
  const { vehicles } = millValleyLayout(map);
  const team = vehicles.filter(v => v.id.startsWith('ridge-team-'));
  expect(team.filter(v => v.model === 'transporter')).toHaveLength(2);
  expect(team.filter(v => v.model === 'pickup')).toHaveLength(2);
  expect(team).toHaveLength(10);
  for (const v of team) {
    const rig = v.model === 'transporter';
    const bay = course.lap.project(v.x, v.z)!;
    if (!rig && v.model !== 'pickup') {
      expect(bay.s).toBeGreaterThan(510);
      expect(bay.s).toBeLessThan(620);
      expect(bay.d).toBeCloseTo(27, 0);
      expect(Math.cos(v.yaw - course.lap.at(bay.s).yaw - Math.PI / 2)).toBeCloseTo(1);
    }
    for (let s = rig ? -18 : -2; s <= (rig ? 25 : 8); s++) {
      const x = v.x - Math.sin(v.yaw) * s, z = v.z - Math.cos(v.yaw) * s;
      const p = map.ground(x, z, 1000);
      expect(p.surface, v.id).toBe('pavement');
      expect(map.solid(x, z, rig ? 1.5 : 1.05, p.y + 0.2, p.y + (rig ? 4.2 : 2)), v.id).toBeNull();
      if (rig) expect(course.clears(x, z)).toBe(true);
      for (const b of course.bikes) if (Math.hypot(b.x - x, b.z - z) < 3) throw Error(v.id + ' blocks ' + b.id);
    }
  }
});

it('keeps an elevated chase camera under the underpass roof', () => {
  const p = course.access.at(1967);
  const reach = clearReach(map, { ...p, y: p.y + 2 }, { ...p, y: p.y + 11 });
  expect(reach).toBeGreaterThan(0.35);
  expect(reach).toBeLessThan(0.5);
});

it('builds finite, upward-facing asphalt at the same elevations as the suspension', () => {
  const { pavement: m } = ridgeMesh(course, map.terrain);
  expect(m.positions.every(Number.isFinite)).toBe(true);
  let count = 0;
  for (let i = 0; i < m.positions.length; i += 9) {
    const k = i / 3 * 4;
    if (m.colors[k] > 0x46 || m.colors[k + 3] !== 255 - 7) continue;
    count++;
    if (m.normals[i + 1] < 0.97) throw Error('Inverted track');
    const avg = (a: number) => (m.positions[a] + m.positions[a + 3] + m.positions[a + 6]) / 3;
    const y = avg(i + 1);
    if (Math.abs(map.ground(avg(i), avg(i + 2), y + 1).y - y) > 0.03) throw Error('Floating pavement at ' + avg(i) + ', ' + avg(i + 2));
  }
  expect(count).toBeGreaterThan(10000);
});

it('continues the approach asphalt around the loop and gives the tent plaza earth detail', () => {
  const { pavement: m } = ridgeMesh(course, map.terrain);
  function surfaceAt(x: number, z: number) {
    let top: number[] | undefined;
    for (let i = 0; i < m.positions.length; i += 9) {
      if (m.normals[i + 1] < 0.99 || Math.abs(m.positions[i + 1] - loop.y) > 0.02) continue;
      const p = m.positions;
      if (![0, 3, 6].every(j => {
        const a = i + j, b = i + (j + 3) % 9;
        return (p[b] - p[a]) * (z - p[a + 2]) <= (p[b + 2] - p[a + 2]) * (x - p[a]);
      })) continue;
      const k = i / 3 * 4;
      const [r, g, b, alpha] = m.colors.slice(k, k + 4);
      if (!top || alpha < top[3]) top = [r, g, b, alpha];
    }
    if (!top) throw Error('No textured surface at ' + x + ', ' + z);
    expect(255 - top[3]).toBeLessThan(detailRules.paint.layer);
    return top.slice(0, 3);
  }
  for (const [dx, dz] of [[-16, 0], [0, 16], [0, -16]]) {
    expect(surfaceAt(loop.x + dx, loop.z + dz)).toEqual([0x53, 0x56, 0x55]);
  }
  const [r, g, b] = surfaceAt(plaza.x, plaza.z);
  expect(earthShare([r / 255, g / 255, b / 255])).toBe(1);
});

it('feathers rubber across the asphalt, from the outside to the apex and back on exit', () => {
  const { pavement: m } = ridgeMesh(course, map.terrain);
  const wear = (s: number) => {
    const a = course.lap.at(s);
    let darkest = 255, offset = 0;
    for (let k = 0; k < m.colors.length; k += 4) {
      if (m.colors[k] >= darkest || m.colors[k + 3] !== 248) continue;
      const i = k / 4 * 3;
      const x = m.positions[i] - a.x, z = m.positions[i + 2] - a.z;
      const d = x * Math.cos(a.yaw) - z * Math.sin(a.yaw);
      if (Math.abs(d) > widthAt(s) || Math.abs(x * Math.sin(a.yaw) + z * Math.cos(a.yaw)) > 3) continue;
      darkest = m.colors[k];
      offset = d;
    }
    return { darkest, offset };
  };
  const straight = wear(640), braking = wear(1140), apex = wear(1250), exit = wear(1340);
  expect(braking.offset).toBeLessThan(-2);
  expect(apex.offset).toBeGreaterThan(2);
  expect(exit.offset).toBeLessThan(-2);
  for (const zone of [braking, apex, exit]) expect(zone.darkest).toBeLessThan(straight.darkest - 3);
  expect(wear(3700).offset).toBeLessThan(-2);
  expect(wear(0)).toEqual(wear(course.lap.length));
});

it('leaves a continuous route between the visitor loop and the back of the garages', () => {
  const link = map.edges.find(e => e.name === 'Paddock Walk')!;
  const start = link.points[0], end = link.points.at(-1)!;
  expect(Math.hypot(start.x + 5614, start.z + 4069)).toBeLessThan(25);
  expect(Math.hypot(end.x + 5694, end.z + 4448)).toBeLessThan(10);
  for (const p of link.points) {
    const a = course.lap.project(p.x, p.z);
    if (a) expect(a.d).toBeGreaterThan(36);
  }
});

it('clears the sightline from each grandstand to the track', () => {
  for (const stand of course.stands) {
    const line = course.lap.at(stand.s);
    for (let t = 0.1; t < 1; t += 0.02) {
      const x = stand.x + (line.x - stand.x) * t, z = stand.z + (line.z - stand.z) * t;
      expect(map.terrain.heightAt(x, z), stand.name).toBeLessThan(stand.y + 2 + (line.y - stand.y - 1) * t);
    }
  }
});

it('lets you enter garage 01 from the pit apron and stops you at the back wall', () => {
  for (const d of [20, 22, 24, 26, 28]) {
    const { x, y, z } = course.lap.at(505, d);
    expect(map.solid(x, z, 0.65, y + 0.3, y + 1.5)).toBeNull();
  }
  const { x, y, z } = course.lap.at(505, 32.8);
  expect(map.solid(x, z, 0.65, y + 0.3, y + 1.5)).toBeTruthy();
  expect(map.ceiling(x, z, y + 1)).toBeCloseTo(y + 4.72, 1);
});

it('keeps the timing booth, bridge piers and team counters solid', () => {
  const p = course.lap.at(643, 24);
  expect(map.solid(p.x, p.z, 0.5, p.y + 0.2, p.y + 1)).toBeTruthy();
  expect(map.solid(-5621, -4103, 0.5, 368, 369)).toBeTruthy();
  const pier = course.lap.at(course.lap.points[879].s, 3);
  expect(map.solid(pier.x, pier.z, 0.5, pier.y - 10, pier.y - 8)).toBeTruthy();
});

it('keeps a recovery strip and a tree setback beyond both edges with extra room outside bends', () => {
  expect(widthAt(600)).toBeCloseTo(8.4);
  for (const [s, outer] of [[1250, -1], [1650, -1], [2100, 1], [2650, -1], [3800, 1], [4810, -1], [0, -1]]) {
    const side = outer as -1 | 1;
    expect(runoff(s, side)).toBeGreaterThanOrEqual(12);
    expect(runoff(s, -side)).toBeGreaterThanOrEqual(5);
    expect(runoff(s, -side)).toBeLessThan(9);
    const width = widthAt(s);
    const p = course.lap.at(s, side * (width + 8));
    expect(map.ground(p.x, p.z, p.y + 1).surface).toBe('sand');
    expect(map.solid(p.x, p.z, 1.5, p.y + 0.1, p.y + 1)).toBeNull();
    const margin = course.lap.at(s, side * (width + runoff(s, side) + 3.8));
    expect(course.clears(margin.x, margin.z)).toBe(true);
  }
});

it('sweeps the verge dry and grippy, and holds a car in the gravel (specs/82-driving-model.md#the-circuits-edges)', () => {
  for (const side of [-1, 1] as const) {
    const verge = course.lap.at(1250, side * (widthAt(1250) + 1.3));
    expect(map.ground(verge.x, verge.z, verge.y + 1)).toMatchObject({ surface: 'dirt', dry: true, grip: 0.9 });
  }
  const bed = course.lap.at(1250, -(widthAt(1250) + 8));
  const hit = map.ground(bed.x, bed.z, bed.y + 1);
  expect(hit).toMatchObject({ surface: 'sand', grip: 0.45, drag: 0.6 });
  // Braking on a wide bed of it, in the car players run wide in most.
  const world = flatWorld({ surface: 'sand' });
  const flat = world.ground;
  world.ground = (x, z, y) => ({ ...flat(x, z, y), grip: hit.grip, drag: hit.drag, tread: hit.tread });
  const car = new Car(specs.sport);
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.body.velocity = car.body.forward.scale(70 * 0.44704);
  for (let i = 0; i < 120 * 12 && car.speed > 0.5; i++) {
    car.controls = { player: true, playerKeys: true, steer: 0, brake: 1, throttle: 0, handbrake: false };
    car.step(1 / 120, world);
  }
  expect(car.speed).toBeLessThan(0.6);
  expect(-car.body.position.z).toBeLessThan(60);
});

it('raises only the red and white curb panels, leaving the straight, asphalt and gravel at survey height', () => {
  const sample = (s: number, side: number, across: number) => {
    const p = course.lap.at(s, side * (widthAt(s) + across));
    const hit = map.ground(p.x, p.z, p.y + 1);
    return { ...hit, height: hit.y - p.y };
  };
  // Both edges have curbs here. Adjacent red and white panels each have
  // a rounded crest and a level joint, including at the circuit seam.
  for (const side of [-1, 1]) {
    for (const i of [0, 249, 250, 251, 420]) {
      const a = course.lap.points[i], b = course.lap.points[i + 1];
      const s = (a.s + b.s) / 2;
      const crest = sample(s, side, 0.525);
      expect(crest.surface).toBe('pavement');
      expect(crest.dry).toBe(true);
      expect(crest.height).toBeCloseTo(0.035, 3);
      expect(sample(a.s, side, 0.525).height).toBeCloseTo(0, 3);
      expect(sample(s, side, -0.1).height).toBeCloseTo(0, 3);
      const outer = sample(s, side, 1.15);
      expect(outer.surface).toBe('dirt');
      expect(outer.height).toBeCloseTo(0, 3);
      const edge = sample(s, side, 0.26);
      expect(edge.normal.length()).toBeCloseTo(1);
      // The uphill edge faces back toward the racing line.
      expect(side * (-a.dz * edge.normal.x + a.dx * edge.normal.z)).toBeLessThan(-0.04);
    }
    expect(sample(600, side, 0.525).height).toBeCloseTo(0, 3);
  }
  expect(sample(600, -1, 0.525).surface).toBe('dirt');
});

function holdFirstRight(car: Car) {
  const speed = () => car.body.velocity.length() / 0.44704;
  const location = () => course.lap.project(car.body.position.x, car.body.position.z)!;
  car.controls = { player: true, playerKeys: true, steer: 1, brake: minimumBrake, throttle: 1, handbrake: false };
  let inside = 0, driven = 0;
  for (let tick = 0; tick < 720 && location().s < 1320; tick++) {
    car.step(1 / 120, map);
    const { s, d } = location();
    inside = Math.max(inside, d);
    if (car.wheels.some(w => w.rotation!.drive > 0 && w.rotation!.fx > 0)) driven++;
    if (car.impact || car.wheels.some(w => !w.contact || w.surface !== 'pavement')) {
      throw Error(`Left the track at ${s.toFixed(1)} m, offset ${d.toFixed(1)} m, ${speed().toFixed(1)} mph`);
    }
  }
  expect(location().s).toBeGreaterThanOrEqual(1320);
  expect(inside).toBeGreaterThan(2);
  expect(driven).toBeGreaterThan(240);
  const v = car.body.velocity;
  const error = Math.atan2(-v.x, -v.z) - course.lap.at(location().s).yaw;
  expect(Math.abs(Math.atan2(Math.sin(error), Math.cos(error)))).toBeLessThan(12 * Math.PI / 180);
  return speed();
}

it.each(['approach', 'apex'])('takes the uphill first right from the pits with power from 80 mph at the %s', timing => {
  const car = new Car(specs.sport);
  const { x, z, yaw } = course.car;
  car.place(map, x, z, yaw);
  car.driven = true;
  car.body.wake();
  const speed = () => car.body.velocity.length() / 0.44704;
  const location = () => course.lap.project(car.body.position.x, car.body.position.z)!;
  const drive = (keys: string, ticks: number) => {
    car.controls = {
      player: true, playerKeys: true, handbrake: false,
      throttle: +keys.includes('W'), brake: keys.includes('S') ? 1 : minimumBrake,
      steer: +keys.includes('D') - +keys.includes('A'),
    };
    for (let i = 0; i < ticks; i++) car.step(1 / 120, map);
  };
  // Merge past the end of the pit wall and line up with the outside rubber.
  drive('W', 1110);
  if (timing === 'approach') {
    drive('WA', 60);
    drive('W', 60);
    drive('WD', 30);
    drive('W', 180);
    drive('WA', 30);
    drive('W', 30);
    drive('WD', 30);
    drive('W', 240);
  } else {
    drive('WA', 52);
    drive('W', 313);
    drive('WD', 23);
    drive('W', 280);
  }
  expect(speed()).toBeGreaterThan(135);
  expect(speed()).toBeLessThan(140);
  expect(location().d).toBeLessThan(-2);
  if (timing === 'approach') {
    drive('S', 70);
    drive('SD', 185);
    expect(location().s).toBeLessThan(1200);
  } else {
    drive('S', 35);
    drive('SD', 185);
    drive('D', 145);
    expect(location().s).toBeGreaterThan(1230);
  }
  expect(speed()).toBeGreaterThan(78);
  expect(speed()).toBeLessThan(82);
  const exit = holdFirstRight(car);
  expect(exit).toBeGreaterThan(70);
  drive('W', 120);
  expect(speed()).toBeGreaterThan(exit + 4);
});

// Enter from the outside rubber on a rolling start. The same key timings
// used to send both RS cars into the wall and the coupe across the edge.
it.each([
  // model, station, mph, ticks braking straight, ticks braking into turn, mph on W
  ['rs6', 1104, 130, 31, 194, 79],
  ['rstron', 1118, 123, 31, 156, 76],
  ['coupe', 1140, 100, 29, 90, 75],
  ['sedan', 1147, 92, 29, 58, 74],
  ['hatchback', 1147, 90, 29, 46, 75],
] as const)('%s holds the uphill first right on full throttle', (model, station, mph, brake, turn, target) => {
  // Moving W by four physics ticks on either side must still work.
  for (const timing of [turn - 4, turn, turn + 4]) {
    const car = new Car(specs[model]);
    const start = course.lap.at(station, -4.3);
    car.place(map, start.x, start.z, start.yaw - 0.03);
    car.driven = true;
    car.body.wake();
    car.body.velocity = car.body.forward.scale(mph * 0.44704);
    car.controls = { player: true, playerKeys: true, steer: 0, brake: 1, throttle: 0, handbrake: false };
    for (let i = 0; i < brake; i++) car.step(1 / 120, map);
    car.controls.steer = 1;
    for (let i = 0; i < timing; i++) car.step(1 / 120, map);
    const speed = () => car.body.velocity.length() / 0.44704;
    expect(Math.abs(speed() - target)).toBeLessThan(2);
    expect(holdFirstRight(car)).toBeGreaterThan(65);
  }
});

it.each([60, 120])('changes suspension load and tire forces when the sports car clips a curb at %i Hz', hz => {
  // A control with the same grip and surveyed road profile, but no raised panels.
  const smooth: PhysicsWorld = {
    waterLevel: map.waterLevel,
    solid: map.solid.bind(map),
    ground(x, z, fromY) {
      const p = course.lap.project(x, z)!;
      const hit = map.ground(x, z, fromY);
      return { ...hit, y: p.y, normal: new V3(-p.dx * p.grade, 1, -p.dz * p.grade).normalize() };
    },
  };
  const drive = (world: PhysicsWorld) => {
    const car = new Car(specs.sport);
    const at = course.lap.at(1655, -6);
    car.place(world, at.x, at.z, at.yaw + 0.08, at.y + 1);
    car.body.wake();
    car.driven = true;
    car.body.velocity = car.body.forward.scale(18);
    car.controls = { throttle: 0.4, brake: 0.02, handbrake: false, steer: 0.02 };
    const left = car.wheels.find(w => w.front && w.side < 0)!;
    left.patch = { slip: 0, longitudinal: 0, lateral: 0, limit: 0 };
    const samples = [];
    for (let i = 0; i < hz / 2; i++) {
      car.step(1 / hz, world);
      samples.push({ load: left.load, force: left.patch.lateral, rise: left.rise });
      expect(car.impact).toBe(0);
      expect(car.body.up.y).toBeGreaterThan(0.98);
    }
    return samples;
  };
  const curb = drive(map), road = drive(smooth);
  // Compare simultaneous readings. The initial steering input can cause a
  // larger lateral-force peak than the later disturbance from the curb.
  expect(curb.some((c, i) => c.rise - road[i].rise > 0.01 && c.load > 1.2 * road[i].load)).toBe(true);
  expect(Math.max(...curb.map((c, i) => Math.abs(c.force - road[i].force)))).toBeGreaterThan(50);
});

it('keeps a padded face along the lap, leaving the pit merges and the public tunnel clear', () => {
  for (let s = 0; s < course.lap.length; s += 3) for (const side of [-1, 1]) {
    if (side > 0 && s > 170 && s < 930) continue;
    const p = course.lap.at(s, side * (widthAt(s) + runoff(s, side)));
    const contact = map.solid(p.x, p.z, 0.4, p.y + 0.1, p.y + 1);
    if (!contact?.padded) throw Error('No padding at ' + s + ' side ' + side);
  }
  for (const s of [285, 845]) for (let d = 7; d < 17; d += 0.5) {
    const p = course.lap.at(s, d);
    expect(map.solid(p.x, p.z, 0.9, p.y + 0.1, p.y + 1)).toBeNull();
  }
  const p = course.access.at(1967, 6.18);
  expect(map.solid(p.x, p.z, 0.3, p.y + 0.1, p.y + 1)?.padded).toBeFalsy();
});

it.each([40, 80])('absorbs a direct %i m/s hit without throwing the car back into traffic', speed => {
  const car = new Car(specs.sport);
  const p = course.lap.at(660);
  car.place(map, p.x, p.z, p.yaw + Math.PI / 2);
  car.body.velocity = car.body.forward.scale(speed);
  car.driven = true;
  car.body.wake();
  let impact = 0, sound = 0, rebound = 0, furthest = 0;
  for (let i = 0; i < 100; i++) {
    car.step(1 / 120, map);
    impact = Math.max(impact, car.impact);
    sound = Math.max(sound, car.loud);
    rebound = Math.max(rebound, -car.speed);
    for (const c of car.footprint()) furthest = Math.max(furthest, -course.lap.project(c.x, c.z)!.d + c.radius);
  }
  expect(sound).toBeGreaterThan(speed * 0.88);
  expect(impact).toBeGreaterThan(4);
  expect(impact).toBeLessThan(8);
  expect(rebound).toBeLessThan(2);
  expect(furthest).toBeLessThan(widthAt(660) + runoff(660, -1) + 0.1);
});

it('cuts old trail ribbons outside the barriers without removing the woodland stretches', () => {
  const t = map.terrain;
  const conflicts = new Set<string>();
  for (const edge of course.closedTrails) {
    const mesh = new MeshData();
    for (const range of edgePieces(edge, CHUNK_CELLS * t.cell, { x: t.minX, z: t.minZ })) addRoad(mesh, map, edge, range);
    const v = mesh.positions;
    for (let i = 0; i < v.length; i += 3) {
      if (course.onCourse(v[i], v[i + 2])) conflicts.add(edge.name || String(edge.index));
    }
    // The same edge can enter and leave the course several times.
    for (const p of edge.points) {
      if (course.onCourse(p.x, p.z, 10)) continue;
      if (!v.some((x, i) => i % 3 === 0 && Math.hypot(x - p.x, v[i + 2] - p.z) < 1)) throw Error('Missing trail at ' + edge.index);
    }
  }
  expect(conflicts).toEqual(new Set());
});

it('keeps trail paint off the circuit on distant terrain tiles', () => {
  const grid = roadTileGrid(map.terrain);
  const center = course.lap.at(1130);
  const i = Math.floor((center.x - grid.x0) / grid.span), j = Math.floor((center.z - grid.z0) / grid.span);
  const tile = new Uint8Array(FAR.tileTexels ** 2 * 4);
  for (const edge of course.closedTrails) paintRoadTile(map, grid, i, j, tile, edge.index, edge.index + 1);
  let woods = 0, track = 0;
  for (let k = 0; k < tile.length / 4; k++) {
    if (!tile[k * 4 + 3]) continue;
    const x = grid.x0 + i * grid.span + (k % FAR.tileTexels + 0.5) * FAR.texel;
    const z = grid.z0 + j * grid.span + (Math.floor(k / FAR.tileTexels) + 0.5) * FAR.texel;
    if (course.onCourse(x, z)) track++;
    else woods++;
  }
  expect(woods).toBeGreaterThan(100);
  expect(track).toBe(0);
});

it('keeps walkers and their dogs off the old trail crossings and leaves the underpass and spectator paths open', () => {
  const { traffic } = townSystems(map, { cars: 2, people: 20, benches: [], night: () => false });
  const closed = traffic.options.offLimits!;
  for (const edge of map.edges) {
    if (edge.ridge || edge.name === 'Visitor Loop' || edge.name === 'Grid Walk') expect(closed(edge)).toBe(false);
    else if (edge.points.some(p => Math.abs(course.lap.project(p.x, p.z)?.d ?? Infinity) < 12))
      expect(closed(edge), edge.name || String(edge.index)).toBe(true);
  }
});

it('keeps wildlife in the surrounding hills, including the whole herd when spawning close to the track', () => {
  const { wildlife } = townSystems(map, { cars: 0, people: 0, benches: [], night: () => false });
  let count = 0;
  for (let s = 0; s < course.lap.length; s += 130) {
    wildlife.spawnAll(course.lap.at(s));
    for (const a of wildlife.animals) {
      const p = course.lap.project(a.x, a.z);
      if (p && Math.abs(p.d) <= widthAt(p.s) + runoff(p.s, p.d)) throw Error(a.kind + ' inside barriers at ' + p.s);
      count++;
    }
  }
  expect(count).toBeGreaterThan(100);
});

it('keeps the racing surface and grandstands clear of wildfire and lightning starts', () => {
  const ground = wildGround(map);
  for (const p of [...course.lap.points, ...course.stands]) expect(ground.burnable(p.x, p.z)).toBe(false);
  for (const site of redFlagSites(map, ground)) for (const f of site.fires)
    expect(course.lap.points.every(p => Math.hypot(p.x - f.x, p.z - f.z) >= 150)).toBe(true);
});

it('keeps roaming monsters outside the barriers and pit lane after dark', () => {
  const { monsters } = townSystems(map, { cars: 0, people: 0, benches: [], night: () => true });
  for (const { x, z } of [...course.lap.points, course.car]) expect(monsters.isSafe(x, z)).toBe(true);
});

it('keeps full crowns below or beside both decks, including the tall ravine redwoods', () => {
  const forest = new Forest(map);
  let below = 0;
  const hits: number[] = [];
  for (const t of forest.within(-6500, -5000, -3550, -3500)) {
    const style = t.kind === 'redwood' ? groveStyle(t.x, t.z, t.height) : { width: 1, lean: 0 };
    const reach = crownRadiusOf(t) * style.width + Math.abs(style.lean) * t.height;
    for (const line of [course.lap, course.access]) {
      const p = line.project(t.x, t.z);
      if (!p) continue;
      const edge = line === course.lap ? widthAt(p.s) + runoff(p.s, p.d) : approachWidth(p.s);
      if (Math.abs(p.d) > edge + reach || t.y > p.y + 5) continue;
      if (t.y + t.height > p.y - 2) hits.push(Math.round(p.s));
      else if (Math.abs(p.d) < edge) below++;
    }
  }
  expect(hits).toEqual([]);
  expect(below, 'preserve short trees below the spans').toBeGreaterThan(0);
});

it('brakes and rotates into the second right on the dry racing surface', () => {
  const run = (braking: boolean) => {
    const c = new Car(formulaSpec),
      p = course.lap.at(1585, -3);
    c.place(map, p.x, p.z, p.yaw, p.y + 1);
    c.body.velocity = c.body.forward.scale(70 * 0.44704);
    c.body.wake();
    c.controls.steer = 1;
    // Compare lines 30 m into the bend. At equal time the slower car is still near turn-in.
    for (let i = 0; i < 240; i++) {
      c.heat = 1;
      c.controls.brake = braking && i < 60 ? 1 : 0;
      c.step(1 / 120, map);
      const pos = c.body.position;
      const at = course.lap.project(pos.x, pos.z)!;
      if (at.s >= 1615) return { d: at.d, speed: c.speed };
    }
    throw new Error('Did not reach the comparison point in Turn 2');
  };
  const coast = run(false),
    brake = run(true);
  expect(brake.speed).toBeLessThan(coast.speed);
  expect(brake.d).toBeGreaterThan(coast.d + 0.5);
  expect(map.ground(course.car.x, course.car.z, course.car.y + 1).dry).toBe(true);
});
