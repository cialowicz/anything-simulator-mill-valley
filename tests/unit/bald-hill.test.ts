// Bald Hill's wild dinosaurs (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs): a herd of
// its own on the island in Phoenix Inlet, apart from the park's, and two off-roaders.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { Dinosaurs, isDinoRef, type Dino } from '../../src/gameplay/dinosaurs';
import { baldHill, baldHillCars, baldHillDinos, baldHillHerd, baldHillSummit, onBaldHill } from '../../src/gameplay/bald-hill';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Simulation } from '../../src/gameplay/simulation';
import { phoenixLanding } from '../../src/gameplay/marinas';
import { specs } from '../../src/gameplay/vehicles';
import type { Town, TownPlayer } from '../../src/gameplay/town';
import { dinoKind, townKinds } from '../../src/net/town-kinds';
import { townSystems } from '../../src/gameplay/town-setup';
import { hungerKey, wildRules } from '../../src/gameplay/wild-hunt';
import { otherPlayer } from './helpers';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const dry = (x: number, z: number) => world.ground(x, z, 1e4).y > world.waterLevel + 0.3;

/** Bald Hill island: the dry ground joined to its summit, on a 20 m grid. */
const island = (() => {
  const step = 20,
    size = 140;
  const ox = baldHill.x - (size / 2) * step,
    oz = baldHill.z - (size / 2) * step;
  const seen = new Uint8Array(size * size);
  const start = [Math.round((-2840 - ox) / step), Math.round((-6780 - oz) / step)];
  const queue = [start];
  seen[start[1] * size + start[0]] = 1;
  while (queue.length) {
    const [i, j] = queue.pop()!;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di,
        b = j + dj;
      if (a < 0 || b < 0 || a >= size || b >= size || seen[b * size + a]) continue;
      if (!dry(ox + a * step, oz + b * step)) continue;
      seen[b * size + a] = 1;
      queue.push([a, b]);
    }
  }
  // Dry where it stands, beside a cell of the island (a shore spot can round to a wet cell).
  return (x: number, z: number) => {
    if (!dry(x, z)) return false;
    const i0 = Math.round((x - ox) / step),
      j0 = Math.round((z - oz) / step);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) if (i >= 0 && j >= 0 && i < size && j < size && seen[j * size + i] === 1) return true;
    return false;
  };
})();

const count = (dinos: Dino[], species: string) => dinos.filter((d) => d.species === species).length;
function townWith(players: TownPlayer[]): Town {
  return { time: 0, world, players, vehicles: [] };
}
function run(herd: Dinosaurs, players: TownPlayer[], seconds: number, each?: () => void) {
  const town = townWith(players);
  for (let s = 0; s < seconds; s += 1 / 30) {
    town.time += 1 / 30;
    herd.step(1 / 30, town);
    each?.();
  }
}
/** Someone standing (or walking) on foot at (x, z), on the ground there. */
function someone(id: string, x: number, z: number, speed = 0) {
  const { player, log } = otherPlayer(id, x, z);
  const y = world.ground(x, z, 1e4).y;
  Object.assign(player, { y, speed, foot: { x, y, z } });
  return { player, log };
}

describe("Bald Hill's wild dinosaurs", () => {
  it('stands on the real map, its summit dry and high', () => {
    expect(dry(-2840, -6780)).toBe(true);
    expect(world.ground(-2840, -6780, 1e4).y).toBeGreaterThan(150);
    expect(island(-2840, -6780)).toBe(true);
    // Not joined to the mainland: Phoenix Landing, across the water, isn't on it.
    expect(island(phoenixLanding.x, phoenixLanding.z)).toBe(false);
  });

  it('are two brachiosaurs, three parasaurolophuses, two triceratops, two stegosaurs, a pack of three raptors and a T. rex, all on the island', () => {
    const herd = baldHillDinos(world)!;
    expect(herd).toBeTruthy();
    const { dinos } = herd;
    expect([count(dinos, 'brachio'), count(dinos, 'parasaur'), count(dinos, 'trike'), count(dinos, 'stego'), count(dinos, 'raptor'), count(dinos, 'rex')]).toEqual([2, 3, 2, 2, 3, 1]);
    expect(dinos).toHaveLength(13);
    expect(new Set(dinos.filter((d) => d.species === 'raptor').map((d) => d.pack)).size).toBe(1);
    for (const d of dinos) {
      expect(island(d.x, d.z), `${d.species} ${d.id} at ${d.x}, ${d.z}`).toBe(true);
      expect(d.paddock).toBe(-1);
      expect(d.home).toBeTruthy();
    }
    // Each kind's home its own, well apart from the others'.
    const homes = baldHillHerd.roamers.map(([, home]) => home);
    for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) expect(dist(homes[i], homes[j])).toBeGreaterThan(120);
    // The T. rex keeps to the summit.
    expect(dist(dinos.find((d) => d.species === 'rex')!.home!, { x: -2840, z: -6780 })).toBeLessThan(80);
  });

  it('keeps ids and a name apart from the park’s', () => {
    const herd = baldHillDinos(world)!;
    const park = new Dinosaurs(world.mesozoic!, world, { seed: 45 });
    const parkIds = new Set(park.dinos.map((d) => d.id));
    for (const d of herd.dinos) expect(parkIds.has(d.id)).toBe(false);
    expect(herd.name).toBe('baldhill');
    expect(park.name).toBe('dino');
    const brachio = herd.dinos.find((d) => d.species === 'brachio')!;
    const [target] = herd.targets(brachio.x, brachio.z, 5);
    expect(target.ref).toEqual({ on: 'baldhill', id: brachio.id });
    expect(isDinoRef('baldhill') && isDinoRef('dino')).toBe(true);
    expect(isDinoRef('monster')).toBe(false);
  });

  it('leaves the park’s herd as it was: none of it on Bald Hill', () => {
    const park = new Dinosaurs(world.mesozoic!, world, { seed: 45 });
    expect(park.dinos).toHaveLength(34);
    expect(park.dinos.every((d) => d.id < 1000)).toBe(true);
    expect(park.dinos.some((d) => dist(d, baldHill) < baldHill.radius + 2000)).toBe(false);
  });

  it('keeps still with nobody within 600 m of the island', () => {
    const herd = baldHillDinos(world)!;
    const before = herd.dinos.map((d) => [d.x, d.z]);
    const { player } = someone('far', baldHill.x + baldHill.radius + 700, baldHill.z);
    run(herd, [player], 20);
    herd.dinos.forEach((d, i) => expect([d.x, d.z]).toEqual(before[i]));
  });

  it('wander with someone on the island, but never off it', () => {
    const herd = baldHillDinos(world)!;
    // Standing still by the houses at the north end, out of everyone's notice.
    const { player } = someone('sam', baldHillCars[1].x, baldHillCars[1].z);
    const start = herd.dinos.map((d) => ({ x: d.x, z: d.z }));
    run(herd, [player], 300, () => {
      for (const d of herd.dinos) expect(island(d.x, d.z), `${d.species} ${d.id} at ${d.x}, ${d.z}`).toBe(true);
    });
    // They did move about.
    expect(herd.dinos.filter((d, i) => dist(d, start[i]) > 5).length).toBeGreaterThan(6);
  });

  it('has the T. rex come after someone walking near the summit, and grab them by its own name', () => {
    const herd = baldHillDinos(world)!;
    const rex = herd.dinos.find((d) => d.species === 'rex')!;
    for (const d of herd.dinos) if (d !== rex) Object.assign(d, { state: 'asleep', timer: 1e9 });
    const { player, log } = someone('pat', rex.x + 25, rex.z, 1.4);
    let hunted = false;
    run(herd, [player], 20, () => {
      // Walking on the spot, so it keeps noticing them.
      Object.assign(player, { y: world.ground(player.x, player.z, 1e4).y });
      if (rex.state === 'hunt' && rex.prey === 'pat') hunted = true;
    });
    expect(hunted).toBe(true);
    expect(log.some((l) => l === `grab baldhill ${rex.id}`)).toBe(true);
  });

  it('lets someone feed a brachiosaurus, and puts any of them to sleep', () => {
    const herd = baldHillDinos(world)!;
    const brachio = herd.dinos.find((d) => d.species === 'brachio')!;
    const by = { x: brachio.x + 8, z: brachio.z };
    expect(herd.feedable(by.x, by.z)?.id).toBe(brachio.id);
    expect(herd.feed(brachio.id, by)).toBe(true);
    expect(brachio.state).toBe('eat');
    const trike = herd.dinos.find((d) => d.species === 'trike')!;
    herd.hit(trike, 10_000, { x: 1, z: 0 }, 'rifle');
    expect(trike.state).toBe('asleep');
  });

  it('has two off-roaders on the island: on dry, level ground off any road, one across the water from Phoenix Landing and one by the north-east end’s houses', () => {
    const layout = millValleyLayout(world, new Forest(world));
    const cars = layout.vehicles.filter((v) => v.id.startsWith('bald-hill-'));
    expect(cars).toHaveLength(2);
    for (const v of cars) {
      expect(specs[v.model].kind).toBe('car');
      expect(v.model).toBe('offroad');
      expect(island(v.x, v.z), v.id).toBe(true);
      expect(world.roadAt(v.x, v.z), v.id).toBeFalsy();
      const y = world.ground(v.x, v.z, 1e4).y;
      for (const [dx, dz] of [
        [-2, -2],
        [2, -2],
        [2, 2],
        [-2, 2],
      ])
        expect(Math.abs(world.ground(v.x + dx, v.z + dz, 1e4).y - y), v.id).toBeLessThan(0.35);
    }
    const [landing, north] = baldHillCars;
    expect(cars.some((v) => v.id === 'bald-hill-landing' && dist(v, landing) < 40)).toBe(true);
    expect(cars.some((v) => v.id === 'bald-hill-north' && dist(v, north) < 40)).toBe(true);
    // One on the shore across the channel from Phoenix Landing, the other by the houses.
    expect(landing.x).toBeGreaterThan(baldHill.x + 250);
    expect(dist(landing, phoenixLanding)).toBeLessThan(800);
    expect(world.buildings.some((b) => b.ring.some((p) => dist(p, north) < 120))).toBe(true);
    // Bald Hill is no fast-travel place.
    expect(layout.places.some((p) => dist(p.place, baldHill) < baldHill.radius && island(p.place.x, p.place.z))).toBe(false);
  });
});

describe('Bald Hill, nobody about', () => {
  it('is the island and only the island: its trails, not the mainland across the water', () => {
    expect(onBaldHill(baldHillSummit.x, baldHillSummit.z)).toBe(true);
    for (const d of baldHillHerd.wild!.haunts) expect(onBaldHill(d.x, d.z)).toBe(true);
    expect(onBaldHill(phoenixLanding.x, phoenixLanding.z)).toBe(false);
    for (const e of world.edges.filter((e) => e.kind <= Kind.Service)) expect(e.points.some((p) => onBaldHill(p.x, p.z)), e.name).toBe(false);
  });

  it('has no town traffic or townspeople, even with someone standing on it', () => {
    const town = townSystems(world, { cars: 50, people: 80, benches: [], night: () => false });
    // With its trails off limits the island has no roads to call for anyone at all; so that's
    // not all that keeps them off, the whole town is brought in round it.
    Object.assign(town.traffic.options, { fullAt: undefined });
    town.traffic.spawnAll({ x: baldHillSummit.x, z: baldHillSummit.z, yaw: 0, speed: 0 } as never, 25, 1500);
    expect(town.traffic.people.length + town.traffic.cars.length).toBeGreaterThan(0);
    expect([...town.traffic.cars, ...town.traffic.people].filter((c) => onBaldHill(c.x, c.z))).toEqual([]);
    // Nor do any walk or drive onto it.
    const here = townWith([someone('me', baldHillSummit.x, baldHillSummit.z).player]);
    for (let i = 0; i < 600; i++) {
      here.time += 0.1;
      town.traffic.step(0.1, here);
    }
    expect([...town.traffic.cars, ...town.traffic.people].filter((c) => onBaldHill(c.x, c.z))).toEqual([]);
  });
});

describe("Bald Hill's herd, shared", () => {
  it('is a kind of its own, baldhill, apart from the park’s dinos, that packs, mirrors and grips its own', () => {
    const systems = townSystems(world, { cars: 0, people: 0, benches: [], night: () => false });
    expect(systems.baldHill).toBeTruthy();
    const kinds = townKinds(systems);
    expect(kinds.dinos!.on).toEqual(['dino']);
    expect(kinds.baldhill!.name).toBe('baldhill');
    expect(kinds.baldhill!.on).toEqual(['baldhill']);
    const packed = kinds.baldhill!.pack(() => true) as { i: number }[];
    expect(packed.map((n) => n.i).sort()).toEqual(systems.baldHill!.dinos.map((d) => d.id).sort());
    const rex = systems.baldHill!.dinos.find((d) => d.species === 'rex')!;
    expect(kinds.baldhill!.grip?.(rex.id)).toBeTruthy();
    // A device's copy takes on the server's.
    const device = baldHillDinos(world)!;
    device.dinos.length = 0;
    dinoKind(device).mirror(packed as never, { dt: 0, time: 0, clock: 0, boom: () => {} });
    expect(device.dinos.map((d) => d.id).sort()).toEqual(packed.map((n) => n.i).sort());
  });
});

describe("Bald Hill's wild ways", () => {
  const haunts = baldHillHerd.wild!.haunts;
  /** Out of everyone's notice, by the north-east houses, but near enough to wake them. */
  const watcher = () => someone('sam', baldHillCars[1].x, baldHillCars[1].z).player;
  /** Every dinosaur but `keep` asleep for good. */
  const only = (herd: Dinosaurs, keep: Dino[]) => {
    for (const d of herd.dinos) if (!keep.includes(d)) Object.assign(d, { state: 'asleep', timer: 1e9 });
  };
  const of = (herd: Dinosaurs, species: string) => herd.dinos.filter((d) => d.species === species);
  /** `d` set on gentle open ground near the summit, `off` m east of the T. rex's spot. */
  const set = (d: Dino, x: number, z: number) => Object.assign(d, { x, z, y: world.ground(x, z, 1e4).y, state: 'graze', timer: 30, speed: 0, calm: 0, target: null });
  const hungry = (herd: Dinosaurs, d: Dino, on = true) => herd.wild!.hunger.set(hungerKey(d), on ? 0 : 1e9);

  it('has nine haunts or more, all on the island and spread over it, its kinds’ first homes among them', () => {
    expect(haunts.length).toBeGreaterThanOrEqual(9);
    for (const h of haunts) expect(island(h.x, h.z), `${h.x}, ${h.z}`).toBe(true);
    for (let i = 0; i < haunts.length; i++) for (let j = i + 1; j < haunts.length; j++) expect(dist(haunts[i], haunts[j])).toBeGreaterThan(150);
    // From the north finger to the south shoulder.
    expect(Math.min(...haunts.map((h) => h.z))).toBeLessThan(-7450);
    expect(Math.max(...haunts.map((h) => h.z))).toBeGreaterThan(-6150);
    for (const [, home] of baldHillHerd.roamers) expect(haunts.some((h) => dist(h, home) < 1)).toBe(true);
  });

  it('explores: over 45 minutes every kind lives at four haunts or more, and none leaves the island', () => {
    const herd = baldHillDinos(world)!;
    const player = watcher();
    const visited = new Map<string, Set<number>>();
    let t = 0;
    run(herd, [player], 2700, () => {
      // Hunting is checked apart: here nobody's ever hungry.
      for (const d of herd.dinos) if (d.species === 'rex' || d.species === 'raptor') hungry(herd, d, false);
      if ((t += 1 / 30) < 1) return;
      t = 0;
      for (const d of herd.dinos) {
        expect(island(d.x, d.z), `${d.species} ${d.id} at ${Math.round(d.x)}, ${Math.round(d.z)}`).toBe(true);
        const k = haunts.findIndex((h) => dist(h, d) < 60);
        if (k >= 0 && dist(haunts[k], d.home!) < 1) visited.set(d.species, (visited.get(d.species) ?? new Set()).add(k));
      }
    });
    for (const species of ['rex', 'raptor', 'trike', 'parasaur', 'stego', 'brachio']) expect(visited.get(species)?.size ?? 0, species).toBeGreaterThanOrEqual(4);
  });

  it('has a hungry T. rex run down a parasaurolophus, which runs, and feed at it, and then not be hungry', () => {
    const herd = baldHillDinos(world)!;
    const rex = of(herd, 'rex')[0];
    const prey = of(herd, 'parasaur')[0];
    only(herd, [rex, prey]);
    set(rex, -2840, -6780);
    set(prey, -2790, -6780);
    hungry(herd, rex);
    let ran = 0,
      fed = false;
    run(herd, [watcher()], 60, () => {
      if (prey.state === 'flee') ran = Math.max(ran, prey.speed);
      if (rex.state === 'eat' && prey.state === 'asleep' && dist(rex, prey) < 12) fed = true;
    });
    expect(ran).toBeGreaterThan(4);
    expect(fed).toBe(true);
    expect(herd.wild!.hunger.get(hungerKey(rex))!).toBeGreaterThan(120);
  });

  it('has a hungry raptor pack run down a parasaurolophus, all three feeding', () => {
    const herd = baldHillDinos(world)!;
    const raptors = of(herd, 'raptor');
    const prey = of(herd, 'parasaur')[0];
    only(herd, [...raptors, prey]);
    raptors.forEach((r, i) => set(r, -2840 + i * 3, -6780));
    set(prey, -2790, -6760);
    hungry(herd, raptors[0]);
    let all = false;
    run(herd, [watcher()], 60, () => {
      if (prey.state === 'asleep' && raptors.every((r) => r.state === 'eat' && dist(r, prey) < 10)) all = true;
    });
    expect(all).toBe(true);
  });

  it('has a triceratops gore a hungry T. rex coming for it', () => {
    const herd = baldHillDinos(world)!;
    const rex = of(herd, 'rex')[0];
    const trike = of(herd, 'trike')[0];
    only(herd, [rex, trike]);
    set(rex, -2840, -6780);
    set(trike, -2800, -6780);
    hungry(herd, rex);
    let hurt = false;
    run(herd, [watcher()], 30, () => {
      if (rex.stamina < 900 - wildRules.gore + 1) hurt = true;
    });
    expect(hurt).toBe(true);
  });

  it('has the T. rex go for a raptor within 25 m, which runs', () => {
    const herd = baldHillDinos(world)!;
    const rex = of(herd, 'rex')[0];
    const raptor = of(herd, 'raptor')[0];
    only(herd, [rex, raptor]);
    set(rex, -2840, -6780);
    set(raptor, -2820, -6780);
    hungry(herd, rex, false);
    hungry(herd, raptor, false);
    let went = false,
      ran = false;
    run(herd, [watcher()], 10, () => {
      if (rex.quarry === raptor.id) went = true;
      if (raptor.state === 'flee' && raptor.speed > 5) ran = true;
    });
    expect(went).toBe(true);
    expect(ran).toBe(true);
  });

  it('has a hungry pack mob a weakened T. rex', () => {
    const herd = baldHillDinos(world)!;
    const rex = of(herd, 'rex')[0];
    const raptors = of(herd, 'raptor');
    only(herd, [rex, ...raptors]);
    set(rex, -2840, -6780);
    raptors.forEach((r, i) => set(r, -2790, -6780 + i * 4));
    rex.stamina = 300;
    hungry(herd, rex, false);
    hungry(herd, raptors[0]);
    let mobbed = false;
    run(herd, [watcher()], 30, () => {
      if (raptors.some((r) => r.quarry === rex.id) && rex.stamina < 300) mobbed = true;
    });
    expect(mobbed).toBe(true);
  });

  it('has a T. rex after a parasaurolophus turn on someone walking within 30 m', () => {
    const herd = baldHillDinos(world)!;
    const rex = of(herd, 'rex')[0];
    const prey = of(herd, 'parasaur')[0];
    only(herd, [rex, prey]);
    set(rex, -2840, -6780);
    set(prey, -2760, -6780);
    hungry(herd, rex);
    run(herd, [watcher()], 1);
    expect(rex.quarry).toBe(prey.id);
    const { player } = someone('pat', rex.x - 20, rex.z, 1.4);
    let turned = false;
    run(herd, [watcher(), player], 5, () => {
      if (rex.prey === 'pat') turned = true;
    });
    expect(turned).toBe(true);
  });

  it('sends each one home when called off, as a T. rex giving up a chase is, and goes on about the island', () => {
    const herd = baldHillDinos(world)!;
    const { player } = someone('sam', baldHillCars[1].x, baldHillCars[1].z);
    for (const d of herd.dinos) herd.retire(d);
    // Long enough to walk home, arrive, and pick somewhere new to wander.
    expect(() => run(herd, [player], 60)).not.toThrow();
    for (const d of herd.dinos) {
      expect(d.home, `${d.species} ${d.id}`).not.toBeNull();
      expect(Number.isFinite(d.x) && Number.isFinite(d.z)).toBe(true);
    }
  });

  it('wakes someone knocked out by one at Phoenix Landing, across the water, not at Mesozoic Mountain', () => {
    const layout = millValleyLayout(world, new Forest(world));
    const g = new Simulation(world, layout);
    g.resume();
    const at = { x: baldHillCars[1].x + 6, z: baldHillCars[1].z };
    g.placeWalker({ ...at, y: world.ground(at.x, at.z, 1e4).y });
    g.bitten('rex', 1e4);
    expect(g.knockedOut).toBeGreaterThan(0);
    for (let s = 0; s < 10 && g.knockedOut > 0; s += 1 / 60) g.step(1 / 60, new Set());
    expect(g.knockedOut).toBe(0);
    expect(dist(g.walker, phoenixLanding)).toBeLessThan(1500);
    expect(onBaldHill(g.walker.x, g.walker.z)).toBe(false);
    expect(g.notice).toContain('Phoenix Landing');
  });

  it('leaves the park’s herd as it was: it never hunts its own', () => {
    const park = new Dinosaurs(world.mesozoic!, world, { seed: 45 });
    expect(park.wild).toBeNull();
    const rex = park.dinos.find((d) => d.species === 'rex')!;
    const prey = park.dinos.find((d) => d.species === 'parasaur')!;
    Object.assign(prey, { x: rex.x + 20, z: rex.z, y: rex.y });
    const { player } = someone('far', rex.x + 500, rex.z);
    run(park, [player], 20);
    expect(prey.state).not.toBe('asleep');
    expect(rex.quarry ?? null).toBeNull();
  });
});
