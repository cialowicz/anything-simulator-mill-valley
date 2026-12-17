import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { formulaSpec } from '../../src/gameplay/formula';
import { Simulation } from '../../src/gameplay/simulation';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { townSystems } from '../../src/gameplay/town-setup';
import { findRoute } from '../../src/gameplay/navigation';
import { parseMap, Kind, type Edge } from '../../src/world/map';
import { readTerrain } from './map-files';

const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer as ArrayBuffer);
const { lap, access } = map.lagunitas!;
const edge = (name: string) => map.edges.find(e => e.name === name)!;

it('routes team vehicles between the tunnel and apron in both directions', () => {
  const road = edge('Paddock Road');
  expect(road?.kind).toBe(Kind.Service);
  expect(road.width).toBeGreaterThanOrEqual(7);
  const start = access.at(1980),
    end = lap.at(650, 40);
  for (const [a, b] of [
    [start, end],
    [end, start],
  ]) {
    const route = findRoute(map, a, b, 'drive')!;
    expect(route.legs.map(l => l.edge.name).sort()).toEqual(['Lagunitas Ridge Road', 'Paddock Road']);
  }
  expect(findRoute(map, start, edge('Visitor Loop').points[5], 'drive')!.legs.every(l => l.edge !== road)).toBe(true);
  checkSurface(road, 0.1, 3.45);
  for (let i = 1; i < road.points.length - 1; i++) {
    const a = road.points[i - 1],
      b = road.points[i],
      c = road.points[i + 1];
    const cross = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    const r =
      (Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) * Math.hypot(c.x - a.x, c.z - a.z)) / (2 * Math.abs(cross));
    expect(r, 'bend ' + i).toBeGreaterThanOrEqual(25);
  }
});

function checkSurface(e: Edge, grade: number, half: number) {
  expect(e?.ridge, e?.name).toBeDefined();
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1],
      b = e.points[i],
      len = e.lengths[i] - e.lengths[i - 1];
    const rise = e.ridge![i] - e.ridge![i - 1];
    if (Math.abs(rise) > len * grade + 1e-6) throw Error(e.name + ' grade ' + rise / len + ' at ' + i);
    for (let k = 0; k <= Math.ceil(len); k++)
      for (const d of [-half, 0, half]) {
        const t = k / Math.ceil(len);
        const x = a.x + (b.x - a.x) * t - ((b.z - a.z) * d) / len,
          z = a.z + (b.z - a.z) * t + ((b.x - a.x) * d) / len;
        const y = e.ridge![i - 1] + t * rise,
          hit = map.ground(x, z, y + 0.3);
        const where = e.name + ' at ' + i + ' offset ' + d + ' ' + x + ',' + z;
        if (Math.abs(hit.y - y) > 0.05 || (e.kind === Kind.Service && hit.surface !== 'pavement'))
          throw Error(where + ' floor ' + hit.y + ' vs ' + y);
        if (map.terrain.heightAt(x, z) > y + 0.01) throw Error(where + ' buried');
        if (!d && map.solid(x, z, e.kind === Kind.Service ? 1.55 : 0.4, y + 0.15, y + (e.kind === Kind.Service ? 4.3 : 2)))
          throw Error(where + ' blocked');
      }
  }
}

it('connects both stands to the plaza via continuous graded walks', () => {
  const walk = edge('Paddock Walk');
  for (const name of ['Paddock Walk', 'Spectator Bridge', 'Stand Walk', 'Grid Walk', 'Braking Walk', 'Garage Walk']) {
    const e = edge(name);
    expect(e?.kind, name).toBe(Kind.Path);
    checkSurface(e, 0.12, 0.94);
    const route = findRoute(map, walk.points[1], e.points.at(-2)!, 'walk');
    expect(
      route?.legs.every(l => l.edge.kind === Kind.Path),
      name,
    ).toBe(true);
  }
  const creek = walk.points.findIndex(p => p.x > -5548);
  const p = walk.points[creek],
    y = walk.ridge![creek];
  expect(y - map.ground(p.x, p.z, y - 2).y).toBeGreaterThan(10);
  expect(map.solid(p.x, p.z + 1, 0.3, y, y + 1)).toBeTruthy();
});

it('sends spectators over the full width of pit lane, the straight and runoff', () => {
  for (let d = -15; d <= 23; d++) {
    const p = lap.at(480, d);
    const top = map.ground(p.x, p.z, 1000).y;
    expect(top - p.y).toBeGreaterThan(6);
    expect(map.ceiling(p.x, p.z, p.y + 1) - p.y).toBeGreaterThanOrEqual(5.5);
    expect(map.solid(p.x, p.z, 0.35, top, top + 1.9)).toBeNull();
    if ((d >= -8 && d <= 8) || d >= 11) {
      expect(map.ground(p.x, p.z, p.y + 1).y).toBeCloseTo(p.y, 1);
      expect(map.solid(p.x, p.z, 0.4, p.y + 0.1, p.y + 4.4)).toBeNull();
    }
    for (const s of [478.8, 481.2]) {
      const r = lap.at(s, d);
      expect(map.solid(r.x, r.z, 0.28, top, top + 1)).toBeTruthy();
    }
  }
});

it('keeps dogs beside their walkers on the spectator deck even when they sniff near the rails', () => {
  const { traffic } = townSystems(map, { cars: 0, people: 100, benches: [], night: () => false });
  const bridge = edge('Spectator Bridge');
  const middle = bridge.points.findIndex(p => Math.abs(lap.project(p.x, p.z)!.d) < 2);
  expect(middle).toBeGreaterThan(0);
  let dogs = 0;
  for (let k = 0; k < 60; k++) {
    const p = traffic.addPerson(bridge, true, bridge.lengths[middle] + k % 10);
    if (!p.dog) continue;
    dogs++;
    expect(Math.abs(p.dog.y - p.y)).toBeLessThan(0.1);
    expect(Math.abs(lap.project(p.dog.x, p.dog.z)!.s - 480)).toBeLessThan(bridge.width / 2);
  }
  expect(dogs).toBeGreaterThan(3);
});

it('keeps a Formula car and a transporter on their own lanes beneath the spectator deck', () => {
  const vehicles = [new Car(formulaSpec), new Car(specs.transporter)];
  for (const [i, vehicle] of vehicles.entries()) {
    const p = lap.at(454, i ? 16 : 0);
    vehicle.place(map, p.x, p.z, p.yaw, p.y + 1);
    vehicle.body.velocity = vehicle.body.forward.scale(16);
    vehicle.driven = true;
    vehicle.body.wake();
  }
  for (let k = 0; k < 420; k++) {
    for (const vehicle of vehicles) {
      vehicle.step(1 / 120, map);
      const { x, y, z } = vehicle.body.position;
      const p = lap.project(x, z)!;
      if (vehicle.impact > 0.1 || y > p.y + 3 || y < p.y - 0.1) throw Error('Lost lower lane at ' + p.s);
    }
  }
  for (const vehicle of vehicles) {
    const { x, z } = vehicle.body.position;
    expect(lap.project(x, z)!.s).toBeGreaterThan(497);
  }
});

it('carries the Fairfax–Bolinas deck on an arch with an open waterway', () => {
  const e = map.edges.find(e => e.name === 'Fairfax-Bolinas Road' && e.deck && e.length > 690)!;
  const piers = map.piersOf(e);
  expect(piers.some(p => p.along > 500)).toBe(true);
  expect(piers.filter(p => p.along > 90 && p.along < 480)).toHaveLength(0);
  const arch = map.inletArch!;
  expect(arch.edge).toBe(e);
  for (const p of [arch.sections[0], arch.sections.at(-1)!]) expect(p.y).toBeLessThan(map.terrain.heightAt(p.x, p.z));
  // Check the entire navigable channel for leftover columns, also between ribs.
  for (const p of arch.sections) {
    if (map.terrain.heightAt(p.x, p.z) < -1) expect(map.solid(p.x, p.z, 4, 0, 10)).toBeNull();
  }
  const crown = arch.sections[Math.floor(arch.sections.length / 2)];
  expect(crown.y).toBeGreaterThan(210);
  expect(map.solid(crown.x, crown.z, 4, 0, 10)).toBeNull();
  expect(map.solid(crown.x, crown.z, 5, crown.y - 1, crown.y + 1)).toBeTruthy();
});

const layout = millValleyLayout(map);
layout.vehicles = layout.vehicles.filter(v => v.id === layout.yours || v.id.startsWith('ridge-') || v.id.startsWith('pit-bike-'));
const game = new Simulation(map, layout);
const parked = game.vehicles.flatMap(v => v.physics.footprint());

// Follow the survey with a simple look-ahead driver, including the trailer's
// inside cut and tail swing. Check the entire footprint on the way back out.
it.each(['sedan', 'transporter'] as const)('drives a %s through the junction, round the apron and back', model => {
  const car = new Car(specs[model]);
  const road = edge('Paddock Road');
  const approach = access.points.filter(p => p.s > 1990 && p.s < map.lagunitas!.routes.junction - 6);
  const straight = road.points.filter((_, i) => road.lengths[i] > 5 && road.lengths[i] < 267);
  const points = [
    ...approach,
    ...straight,
    ...Array.from({ length: 6 }, (_, i) => lap.at(719 - i * 5, 40 + (20 * i) / 6)),
    ...Array.from({ length: 25 }, (_, i) => lap.at(691 - 14 * Math.sin((Math.PI * i) / 24), 46 + 14 * Math.cos((Math.PI * i) / 24))),
    ...Array.from({ length: 6 }, (_, i) => lap.at(694 + i * 5, 32 + (8 * i) / 6)),
    ...straight.slice().reverse(),
    ...approach.slice().reverse(),
  ];
  const p = access.at(approach[0].s);
  car.place(map, p.x, p.z, p.yaw, p.y + 1);
  car.driven = true;
  car.body.wake();
  // The longer rig needs more look-ahead than the sedan, but at 9 m it
  // starts cutting the inside of the Paddock Road junction.
  const lookAhead = model === 'sedan' ? 6 : 8;
  let target = 1;
  for (let k = 0; k < 24000; k++) {
    const { x, z } = car.body.position;
    while (target < points.length && Math.hypot(points[target].x - x, points[target].z - z) < lookAhead) target++;
    if (target === points.length) break;
    const dx = points[target].x - x,
      dz = points[target].z - z;
    const f = car.body.forward;
    const steer = (2 * car.spec.wheelbase * (f.x * dz - f.z * dx)) / ((dx * dx + dz * dz) * car.spec.steer);
    car.controls.steer = Math.max(-1, Math.min(1, steer));
    car.controls.throttle = Math.min(1, Math.max(0, (5.25 - car.speed) * 1.5));
    car.controls.brake = Math.max(0, Math.min(1, (car.speed - 5.4) * 0.6));
    car.step(1 / 120, map);
    if (car.impact > 0.1) throw Error('Impact at waypoint ' + target);
    if (k % 12 === 0)
      for (const c of car.footprint()) {
        if (parked.some(p => (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < (c.radius + p.radius) ** 2))
          throw Error('Parked vehicle at waypoint ' + target);
        for (const side of [-1, 1]) {
          for (const [px, pz] of [
            [c.x + side * c.radius, c.z],
            [c.x, c.z + side * c.radius],
          ]) {
            if (map.ground(px, pz, car.body.position.y + 1).surface !== 'pavement') throw Error('Off road at waypoint ' + target);
          }
        }
      }
  }
  expect(target).toBe(points.length);
});

it('walks to the apron and both stand entrances and back with the parked fleet present', () => {
  game.resume();
  const path = (name: string) => edge(name).points;
  const visit = (name: string) => [...path(name), ...path(name).slice().reverse()];
  const out = [
    ...path('Paddock Walk'),
    ...visit('Garage Walk'),
    ...path('Spectator Bridge'),
    ...visit('Grid Walk'),
    ...path('Stand Walk'),
    ...path('Braking Walk'),
  ];
  game.travel({ ...out[0], yaw: 0 });
  const w = game.walker,
    keys = new Set(['KeyW', 'ShiftLeft']);
  for (const p of [...out, ...out.slice().reverse()]) {
    let tries = 0;
    while (Math.hypot(w.x - p.x, w.z - p.z) > 0.25) {
      if (++tries > 120) throw Error('Stopped at ' + w.x + ',' + w.z + ' going to ' + p.x + ',' + p.z);
      w.yaw = Math.atan2(w.x - p.x, w.z - p.z);
      game.step(1 / 20, keys);
      if (w.airborne || w.swimming) throw Error('Lost footing at ' + w.x + ',' + w.z);
    }
  }
}, 30000);
