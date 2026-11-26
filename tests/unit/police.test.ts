import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { carModel } from '../../src/world/models';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Traffic } from '../../src/gameplay/traffic';
import { beaconColor, PoliceForce, policeStation } from '../../src/gameplay/police';
import { specs } from '../../src/gameplay/vehicles';
import { carChoices } from '../../src/gameplay/your-car';
import { V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

describe('the police cruiser', () => {
  it('is a car on the list, with red and blue light-bar parts', () => {
    const spec = specs.police;
    expect(spec.kind).toBe('car');
    expect(spec.name).toBe('Police cruiser');
    expect(carChoices().map((c) => c.model)).toContain('police');
    const model = carModel(spec);
    expect(model.beacons?.red.vertexCount).toBeGreaterThan(0);
    expect(model.beacons?.blue.vertexCount).toBeGreaterThan(0);
  });

  it('switches its lights and siren with L, and only a cruiser does', () => {
    const game = testGame({}, [
      { id: 'cruiser', model: 'police', x: 0, z: 0, yaw: 0 },
      { id: 'sedan', model: 'sedan', x: 20, z: 0, yaw: 0 },
    ]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('cruiser', -1));
    game.interact();
    game.toggleSiren();
    expect(game.entry('cruiser')!.siren).toBe(true);
    expect(game.notice).toBe('Lights and siren on');
    game.toggleSiren();
    expect(game.entry('cruiser')!.siren).toBe(false);
    expect(game.notice).toBe('Lights and siren off');
    game.interact();
    Object.assign(game.walker, game.entryPoint('sedan', -1));
    game.interact();
    game.toggleSiren();
    expect(game.entry('sedan')!.siren).toBeFalsy();
  });

  it('flashes red and blue, alternating twice a second', () => {
    expect(beaconColor(0.1)).toBe('red');
    expect(beaconColor(0.35)).toBe('blue');
    expect(beaconColor(0.6)).toBe('red');
    expect(beaconColor(0.85)).toBe('blue');
  });
});

describe('police in town', () => {
  const nodes = [
    { x: 0, z: 0 },
    { x: 0, z: -600 },
  ];
  const network = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 7)] };

  it('puts a cruiser in traffic now and then, in police paint', () => {
    const game = testGame({}, []);
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 11 });
    for (let i = 0; i < 600; i++) t.addCar(network.edges[0], true, 10 + (i % 50) * 10);
    const police = t.cars.filter((c) => c.style === 'police');
    expect(police.length / 600).toBeGreaterThan(0.03);
    expect(police.length / 600).toBeLessThan(0.1);
    for (const c of police) expect(c.paint).toBe(specs.police.paint);
  });

  it('has officers on foot among the pedestrians: grown-ups walking alone', () => {
    const game = testGame({}, []);
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 11 });
    for (let i = 0; i < 600; i++) t.addPerson(network.edges[0], true, 10 + (i % 50) * 10);
    const officers = t.people.filter((p) => p.officer);
    expect(officers.length / 600).toBeGreaterThan(0.02);
    expect(officers.length / 600).toBeLessThan(0.09);
    for (const o of officers) {
      expect(o.child).toBe(false);
      expect(o.dog).toBeNull();
      expect(o.cycle).toBeNull();
    }
  });
});

describe('officers on duty', () => {
  function force() {
    const game = testGame({}, []);
    game.resume();
    const police = new PoliceForce([
      { x: 0, z: -10, yaw: 0 },
      { x: 3, z: -10, yaw: 0 },
    ]);
    game.police = police;
    return { game, police };
  }

  it('stay at their posts and face you when you come close', () => {
    const { game, police } = force();
    Object.assign(game.walker, { x: 30, z: -10 });
    hold(game, [], 1);
    for (const o of police.officers) expect(o.yaw).toBeCloseTo(0, 5);
    Object.assign(game.walker, { x: 6, z: -4 });
    hold(game, [], 1);
    const o = police.officers[0];
    const facing = { x: -Math.sin(o.yaw), z: -Math.cos(o.yaw) };
    const toYou = { x: 6 - o.x, z: -4 - o.z };
    expect((facing.x * toYou.x + facing.z * toYou.z) / Math.hypot(toYou.x, toYou.z)).toBeGreaterThan(0.95);
    expect(Math.hypot(o.x - o.post.x, o.z - o.post.z)).toBeLessThan(0.01);
  });

  it('fall when hit, get up after 3 s and walk back to their posts', () => {
    const { game, police } = force();
    Object.assign(game.walker, { x: 30, z: -10 });
    const target = police.targets(0, -10, 2).find((t) => Math.hypot(t.x, t.z + 10) < 0.5)!;
    target.hit(30, { x: 4, z: 0 }, new V3(0, 1, -10), false);
    const o = police.officers[0];
    expect(o.down).toBeGreaterThan(0);
    hold(game, [], 0.5);
    expect(Math.hypot(o.x - o.post.x, o.z - o.post.z)).toBeGreaterThan(0.3);
    hold(game, [], 3);
    expect(o.down).toBe(0);
    hold(game, [], 4);
    expect(Math.hypot(o.x - o.post.x, o.z - o.post.z)).toBeLessThan(0.2);
  });

  it('go down as rag dolls when you drive into them, which is always an offense', () => {
    const game = testGame({}, [{ id: 'sedan', model: 'sedan', x: 0, z: 20, yaw: 0 }]);
    game.resume();
    const police = new PoliceForce([{ x: 0, z: -10, yaw: 0 }]);
    game.police = police;
    const offenses: string[] = [];
    game.offense = (what) => void offenses.push(what);
    const o = police.officers[0];
    Object.assign(game.walker, { x: 30, z: 20 });
    game.mode = 'sedan';
    const car = game.car!;
    car.body.wake();
    for (let s = 0; s < 4 && !o.doll; s += 1 / 60) {
      car.body.velocity = new V3(0, car.body.velocity.y, -12);
      game.step(1 / 60, new Set());
    }
    expect(o.doll).not.toBeNull();
    expect(o.down).toBeGreaterThan(0);
    expect(offenses).toContain('police');
    // Up again where the doll came to rest, then back to the post.
    hold(game, [], 6);
    expect(o.doll).toBeNull();
    hold(game, [], 20);
    expect(Math.hypot(o.x - o.post.x, o.z - o.post.z)).toBeLessThan(0.2);
  });
});

describe('the station', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readFileSync('public/data/mill-valley.bin');
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const forest = new Forest(world);

  it('has two cruisers parked out front and two officers by the door', () => {
    const station = policeStation(world)!;
    expect(station).toBeTruthy();
    expect(station.name).toMatch(/Mill Valley Police/);
    const layout = millValleyLayout(world, forest);
    const cruisers = layout.vehicles.filter((v) => v.model === 'police');
    expect(cruisers).toHaveLength(2);
    for (const c of cruisers) expect(Math.hypot(c.x - station.x, c.z - station.z)).toBeLessThan(60);
    expect(station.posts).toHaveLength(2);
    for (const p of station.posts) {
      expect(Math.hypot(p.x - station.x, p.z - station.z)).toBeLessThan(25);
      const y = world.ground(p.x, p.z, 1e4).y;
      expect(y).toBeGreaterThan(world.waterLevel + 0.3);
      expect(world.roadAt(p.x, p.z)).toBeUndefined();
      expect(world.solid(p.x, p.z, 0.4, y + 0.2, y + 1.6)).toBeNull();
    }
  });
});

describe('the station’s armor', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readFileSync('public/data/mill-valley.bin');
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const forest = new Forest(world);

  it('has a tank and a Humvee parked out front, clear of the cruisers and the officers', () => {
    const station = policeStation(world)!;
    const layout = millValleyLayout(world, forest);
    const reach = (model: keyof typeof specs) => {
      const s = specs[model];
      return Math.max(s.length, s.kind === 'car' ? s.width : 0) / 2;
    };
    for (const [id, model] of [
      ['police-humvee', 'humvee'],
      ['police-tank', 'tank'],
    ] as const) {
      const v = layout.vehicles.find((q) => q.id === id)!;
      expect(v, id).toBeTruthy();
      expect(v.model).toBe(model);
      expect(Math.hypot(v.x - station.door.x, v.z - station.door.z)).toBeLessThan(60);
      const r = reach(model);
      const y = world.ground(v.x, v.z, 1e4).y;
      expect(world.roadAt(v.x, v.z)).toBeUndefined();
      expect(world.solid(v.x, v.z, r, y + 0.2, y + 1.8), id).toBeNull();
      for (const dx of [-r + 1, r - 1]) for (const dz of [-r + 1, r - 1]) expect(Math.abs(world.ground(v.x + dx, v.z + dz, 1e4).y - y)).toBeLessThan(0.6);
      for (const p of station.posts) expect(Math.hypot(p.x - v.x, p.z - v.z)).toBeGreaterThan(r + 1);
      for (const w of layout.vehicles) if (w !== v && specs[w.model].kind === 'car') expect(Math.hypot(w.x - v.x, w.z - v.z), `${id} and ${w.id}`).toBeGreaterThan(r + reach(w.model) + 0.5);
    }
  });
});
