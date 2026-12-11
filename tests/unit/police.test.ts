import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { carModel } from '../../src/world/models';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { Traffic } from '../../src/gameplay/traffic';
import { beaconColor, PoliceForce, policeRules, policeStation } from '../../src/gameplay/police';
import { Monsters } from '../../src/gameplay/monsters';
import { specs } from '../../src/gameplay/vehicles';
import { carChoices } from '../../src/gameplay/your-car';
import { V3 } from '../../src/physics/math';
import { dt, hold, testGame } from './helpers';
import { readTerrain } from './map-files';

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
    // About one in 64.
    for (let i = 0; i < 3000; i++) t.addCar(network.edges[0], true, 10 + (i % 50) * 10);
    const police = t.cars.filter((c) => c.style === 'police');
    expect(police.length / 3000).toBeGreaterThan(0.008);
    expect(police.length / 3000).toBeLessThan(0.025);
    for (const c of police) expect(c.paint).toBe(specs.police.paint);
  });

  it('has officers on foot among the pedestrians: grown-ups walking alone', () => {
    const game = testGame({}, []);
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 11 });
    // About one in 64.
    for (let i = 0; i < 3000; i++) t.addPerson(network.edges[0], true, 10 + (i % 50) * 10);
    const officers = t.people.filter((p) => p.officer);
    expect(officers.length / 3000).toBeGreaterThan(0.008);
    expect(officers.length / 3000).toBeLessThan(0.025);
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
    // Knocked out: a police takedown (specs/32-wanted.md#the-chase).
    expect(offenses).toContain('takedown');
    // Up again where the doll came to rest (the rolling car can push it a long way down the
    // road), then back to the post.
    hold(game, [], 6);
    expect(o.doll).toBeNull();
    hold(game, [], 40);
    expect(Math.hypot(o.x - o.post.x, o.z - o.post.z)).toBeLessThan(0.2);
  });
});

describe('the station', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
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
  const bin = readTerrain();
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

describe('recruits', () => {
  function station(posts = 2, vehicles: Parameters<typeof testGame>[1] = []) {
    const game = testGame({}, vehicles);
    game.resume();
    const police = new PoliceForce(Array.from({ length: posts }, (_, i) => ({ x: i * 3, z: -10, yaw: 0 })));
    game.police = police;
    return { game, police };
  }
  const near = (game: ReturnType<typeof testGame>, o: { x: number; z: number }) => Math.hypot(o.x - game.walker.x, o.z - game.walker.z);

  it('asks an officer on duty along with E, up to two at once, each with a name', () => {
    const { game, police } = station(3);
    for (const i of [0, 1, 2]) {
      Object.assign(game.walker, { x: police.officers[i].x + 1, z: -10 });
      hold(game, [], 0.1);
      expect(game.nearby()).toBe('officer:' + i);
      expect(police.officers[i].name).toMatch(/^Officer [A-Z][a-z]+$/);
      game.interact();
    }
    expect(police.recruits().map((o) => o.id)).toEqual([0, 1]);
    expect(game.notice).toBe('Two officers is all the station can spare');
  });

  it('follow you on foot, and catch up when left far behind', () => {
    const { game, police } = station();
    Object.assign(game.walker, { x: 1, z: -10 });
    hold(game, [], 0.1);
    game.interact();
    const o = police.officers[0];
    Object.assign(game.walker, { x: 1, z: -40 });
    hold(game, [], 8);
    expect(near(game, o)).toBeLessThan(4);
    expect(near(game, o)).toBeGreaterThan(1);
    // Far off (a jump across town): there within a few seconds.
    Object.assign(game.walker, { x: 600, z: 400 });
    hold(game, [], policeRules.catchUp + 1);
    expect(near(game, o)).toBeLessThan(6);
  });

  // They walked in a straight line, through buildings.
  // Officers met a wall head-on and stood there: a recruit couldn't follow you out of the station.
  it('don’t walk through walls following you or going back to their post, but round them', () => {
    const game = testGame({ boxes: [[-10, -26, 10, -22, 4]] }, []);
    game.resume();
    const police = new PoliceForce([{ x: 0, z: -10, yaw: 0 }]);
    game.police = police;
    const o = police.officers[0];
    Object.assign(game.walker, { x: 1, z: -10 });
    hold(game, [], 0.1);
    game.interact();
    expect(police.recruits()).toHaveLength(1);
    // Closer to the wall than an officer's 0.35 m reach, corners rounded.
    const inWall = () => Math.hypot(Math.max(-10 - o.x, 0, o.x - 10), Math.max(-26 - o.z, 0, o.z + 22)) < 0.3;
    let through = false;
    Object.assign(game.walker, { x: 1, z: -40 });
    for (let t = 0; t < 12; t += dt) {
      game.step(dt, new Set());
      through ||= inWall();
    }
    expect(through).toBe(false);
    expect(Math.hypot(o.x - game.walker.x, o.z - game.walker.z)).toBeLessThan(5);
    // Sent back from the far side of the wall: around it, never through it, and home in the end.
    Object.assign(o, { x: 1, z: -35 });
    police.dismissAll();
    // Walking round, not put back at the post for being stuck.
    for (let t = 0; t < 40; t += dt) {
      game.step(dt, new Set());
      through ||= inWall();
    }
    expect(through).toBe(false);
    expect(Math.hypot(o.x - 0, o.z + 10)).toBeLessThan(0.5);
  });

  it('ride along in a car with a free seat and get out beside you; with no seat they wait', () => {
    const { game, police } = station(2, [{ id: 'sedan', model: 'sedan', x: 6, z: -20, yaw: 0 }]);
    for (const i of [0, 1]) {
      Object.assign(game.walker, { x: police.officers[i].x + 1, z: -10 });
      hold(game, [], 0.1);
      game.interact();
    }
    Object.assign(game.walker, game.entryPoint('sedan', -1));
    hold(game, [], 2);
    game.interact();
    expect(game.mode).toBe('sedan');
    hold(game, [], 0.5);
    expect(police.recruits().every((o) => o.riding)).toBe(true);
    // Drive off 200 m and get out: they're right there.
    game.car!.place(game.world, 6, -220, 0);
    hold(game, [], 0.5);
    game.interact();
    hold(game, [], 0.5);
    for (const o of police.recruits()) {
      expect(o.riding).toBe(false);
      expect(near(game, o)).toBeLessThan(5);
    }
  });

  it('shoot monsters near you, and never anyone else', () => {
    const { game, police } = station(1);
    const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    game.monsters = monsters;
    Object.assign(game.walker, { x: 1, z: -10 });
    hold(game, [], 0.1);
    game.interact();
    const [z] = monsters.addGroup('zombie', 1, -32, 1);
    hold(game, [], 8);
    expect(police.shots.length + police.fired).toBeGreaterThan(0);
    expect(z.state).toBe('defeated');
  });

  it('go back to the station with E beside them, or when you’re busted', () => {
    const { game, police } = station();
    for (const i of [0, 1]) {
      Object.assign(game.walker, { x: police.officers[i].x + 1, z: -10 });
      hold(game, [], 0.1);
      game.interact();
    }
    Object.assign(game.walker, { x: 20, z: -40 });
    hold(game, [], 8);
    const first = police.recruits()[0];
    Object.assign(game.walker, { x: first.x + 1, z: first.z });
    hold(game, [], 0.1);
    expect(game.nearby()).toBe('officer:' + first.id);
    game.interact();
    expect(police.recruits().length).toBe(1);
    hold(game, [], 40);
    expect(Math.hypot(first.x - first.post.x, first.z - first.post.z)).toBeLessThan(0.2);
    police.dismissAll();
    expect(police.recruits().length).toBe(0);
  });

  it('stand on the ground at their post when sent back from riding along, whatever the height of the ride', () => {
    const police = new PoliceForce([{ x: 0, z: -10, yaw: 0 }], () => 3);
    const o = police.officers[0];
    expect(police.recruit(o.id)).toBe(true);
    // Riding along in a helicopter, 120 m up, when you're busted.
    Object.assign(o, { riding: true, x: 400, y: 126.3, z: 200 });
    police.dismissAll();
    expect(o).toMatchObject({ riding: false, x: 0, y: 3, z: -10 });
  });

  it('come before someone to talk to who stands farther off', () => {
    const { game, police } = station(1);
    let talked = false;
    game.story = { step() {}, talkable: () => ({ id: 'ortiz', distance: 2.5, name: 'Sergeant Ogden' }) };
    game.onTalk = () => (talked = true);
    Object.assign(game.walker, { x: police.officers[0].x + 1, z: -10 });
    hold(game, [], 0.1);
    game.interact();
    expect(talked).toBe(false);
    expect(police.recruits().length).toBe(1);
  });

  it('can’t be asked along while you’re wanted', () => {
    const { game, police } = station();
    game.wanted = { stars: 1, jailed: false, step() {}, driving: () => [] } as never;
    Object.assign(game.walker, { x: 1, z: -10 });
    hold(game, [], 0.1);
    game.interact();
    expect(police.recruits().length).toBe(0);
    expect(game.notice).toBe('Not while the police are after you');
  });
});
