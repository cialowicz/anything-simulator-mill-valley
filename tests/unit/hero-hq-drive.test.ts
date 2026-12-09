// Driving into Hero Headquarters' garage and out again, and walking up into the lobby, on the
// real map (specs/53-hero-headquarters.md#acceptance-checks).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout, ParkingSpot } from '../../src/gameplay/fleet';
import type { ModelId } from '../../src/gameplay/vehicles';
import { heroHQLiftDoor, heroHQRules as r } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const F = T.plaza + r.forecourt.y;
const dt = 1 / 60;
const at = (x: number, z: number) => ({ x: T.x + x, z: T.z + z });

/** Just the cars under test, waiting at the paved road's end facing the forecourt. */
function game(models: ModelId[], start = at(-84, -11.5)) {
  const vehicles: ParkingSpot[] = models.map((model, i) => ({ id: model, model, x: start.x - i * 12, z: start.z, yaw: -Math.PI / 2, y: F }));
  const layout: Layout = {
    start: { x: start.x, z: start.z - 4, yaw: 0 },
    vehicles,
    yours: models[0],
    onRunway: () => false,
    bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 },
    places: [],
  };
  const g = new Simulation(world, layout);
  g.resume();
  return g;
}

/** Steers the car you're in through `points` (site frame) at about `speed` m/s; how far it got along them. */
function drive(g: Simulation, points: [number, number][], speed: number, seconds: number, reverse = false) {
  let next = 0;
  for (let t = 0; t < seconds && next < points.length; t += dt) {
    const a = g.active;
    const [tx, tz] = points[next];
    const p = at(tx, tz);
    const dx = p.x - a.x,
      dz = p.z - a.z;
    if (Math.hypot(dx, dz) < 3) {
      next++;
      continue;
    }
    // The way it should face: its nose (−sin yaw, −cos yaw) toward the point, or its tail in reverse.
    const want = Math.atan2(reverse ? dx : -dx, reverse ? dz : -dz);
    const err = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw));
    const keys = new Set<string>();
    const fast = Math.abs(a.speed) > speed;
    if (!fast) keys.add(reverse ? 'KeyS' : 'KeyW');
    // Left raises the yaw; in reverse the wheel works the other way round.
    if (Math.abs(err) > 0.05) keys.add((err > 0) !== reverse ? 'KeyA' : 'KeyD');
    g.step(dt, keys);
  }
  return next;
}

const into: [number, number][] = [
  [-72, -6],
  [-62, 7.5],
  [-50, 7.5],
  [-20, 7.5],
  [4, 7.5],
  // Round the turnaround and back down the aisle.
  [13, 5],
  [16, 10],
  [12, 14],
  [4, 11],
  [-10, 7.5],
  [-40, 7.5],
  [-60, 7.5],
  [-72, -4],
  [-86, -11.5],
];

describe('driving into the garage', () => {
  for (const model of ['hatchback', 'suv', 'sport', 'humvee'] as ModelId[])
    it(`takes the ${model} in from the road, round the turnaround and back out`, () => {
      const g = game([model]);
      Object.assign(g.walker, g.entryPoint(model, -1));
      g.interact();
      expect(g.mode).toBe(model);
      const reached = drive(g, into, 5, 120);
      expect(reached, `stopped short of ${into[reached]}`).toBe(into.length);
      const a = g.active;
      expect(a.y).toBeLessThan(F + 2);
      // Never higher than a car's own height off the floor: no climbing walls or into the slab.
      expect(g.entry(model)!.condition).toBeGreaterThan(90);
    });

  it('is on the garage floor inside, under the lobby', () => {
    const g = game(['hatchback']);
    Object.assign(g.walker, g.entryPoint('hatchback', -1));
    g.interact();
    drive(g, into.slice(0, 4), 5, 60);
    const a = g.active;
    expect(a.x - T.x).toBeGreaterThan(r.podium.x[0] + 20);
    expect(a.y).toBeGreaterThan(F - 0.2);
    expect(a.y).toBeLessThan(F + 1.5);
  });

  it('stops a car driven at the entry steps or the garage stair', () => {
    for (const [from, ...to] of [
      [
        [-80, -20],
        [-60, -20],
      ],
      [
        [-46, 7.5],
        [-51, -0.75],
        [-40, -0.75],
      ],
    ] as [number, number][][]) {
      const s = at(from[0], from[1]);
      const g = game(['hatchback'], s);
      Object.assign(g.walker, g.entryPoint('hatchback', -1));
      g.interact();
      drive(g, to, 4, 12);
      const a = g.active;
      // Short of the steps' top and the stair's top: still at the forecourt's level.
      expect(a.y, `${from} → ${to.join(' → ')}`).toBeLessThan(F + 1.2);
    }
  });
});

describe('a car where it should never be', () => {
  it('is pushed off the garage stair or the entry steps, never launched up them', () => {
    for (const [x, z] of [
      [-48.5, -0.75],
      [-70, -20],
    ]) {
      const p = at(x, z);
      const g = game(['hatchback'], p);
      const car = g.entry('hatchback')!.physics;
      // Dropped onto the stair, part on its slope, then driven at it.
      car.place(world, p.x, p.z, -Math.PI / 2, F + 1.5);
      Object.assign(g.walker, g.entryPoint('hatchback', -1));
      g.interact();
      let highest = -Infinity;
      for (let t = 0; t < 3; t += dt) {
        g.step(dt, new Set(['KeyW']));
        highest = Math.max(highest, car.body.position.y);
      }
      expect(highest, `${x}, ${z}`).toBeLessThan(T.plaza + 1.5);
    }
  });
});

describe('walking from the garage to the elevator', () => {
  it('climbs the stair into the lobby and walks to the elevator doors', () => {
    const g = game(['hatchback'], at(-45, 14));
    const w = g.walker;
    Object.assign(w, { x: T.x - 40, z: T.z + 8, y: F });
    const { x: ex, z: ez } = heroHQLiftDoor().stand;
    const S = r.stair;
    const route: [number, number][] = [
      [S.x[0] - 2.5, 0.1],
      [S.x[0] + 1, 0.1],
      [S.x[1] + 2, 0.1],
      // Round the Mt. Tam model.
      [-33, -3],
      [-31, 6],
      [ex, ez],
    ];
    for (const [x, z] of route) {
      const p = at(x, z);
      for (let t = 0; t < 30 && Math.hypot(p.x - w.x, p.z - w.z) > 0.6; t += dt) {
        w.yaw = Math.atan2(-(p.x - w.x), -(p.z - w.z));
        g.step(dt, new Set(['KeyW']));
      }
      expect(Math.hypot(p.x - w.x, p.z - w.z), `to ${x}, ${z}`).toBeLessThan(1);
    }
    expect(w.y).toBeCloseTo(T.plaza, 1);
  });
});
