import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';
import { Traffic, laneOffset, speedLimit, type RoadNetwork } from '../../src/gameplay/traffic';
import { airfieldCircuit, sampleLoop } from '../../src/gameplay/air-traffic';
import { V3 } from '../../src/physics/math';
import { specs } from '../../src/gameplay/vehicles';
import { flatWorld } from '../../src/physics/world';
import { dt, hold, testGame } from './helpers';

/** A square street grid: `n` × `n` junctions `spacing` meters apart, centered on the origin. */
function grid(n: number, spacing: number, oneway: (e: { row: boolean; i: number; j: number }) => boolean = () => false): RoadNetwork {
  const nodes: Point[] = [];
  const edges: Edge[] = [];
  const offset = ((n - 1) * spacing) / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) nodes.push({ x: i * spacing - offset, z: j * spacing - offset });
  const id = (i: number, j: number) => j * n + i;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (i + 1 < n)
        edges.push(buildEdge(edges.length, id(i, j), id(i + 1, j), [nodes[id(i, j)], nodes[id(i + 1, j)]], Kind.Residential, 7, { oneway: oneway({ row: true, i, j }) }));
      if (j + 1 < n)
        edges.push(buildEdge(edges.length, id(i, j), id(i, j + 1), [nodes[id(i, j)], nodes[id(i, j + 1)]], Kind.Residential, 7, { oneway: oneway({ row: false, i, j }) }));
    }
  return { nodes, edges };
}

/** One straight north-bound street from z = 0 to z = -600. */
function street(kind = Kind.Residential): RoadNetwork {
  const nodes = [
    { x: 0, z: 0 },
    { x: 0, z: -600 },
  ];
  return { nodes, edges: [buildEdge(0, 0, 1, nodes, kind, 7)] };
}

function traffic(network: RoadNetwork, cars: number, people = 0, seed = 7) {
  const game = testGame({}, []);
  game.resume();
  const t = new Traffic(network, game.world, { cars, people, seed });
  game.npcs = t;
  return { game, t };
}

describe('NPC cars', () => {
  it('drive the grid, enter one-way streets only forward, keep to their lane and the limit', () => {
    const { game, t } = traffic(
      grid(6, 120, ({ row, j }) => row && j === 2),
      30,
    );
    t.spawnAll(game.active, 0, 900);
    const limit = speedLimit(Kind.Residential);
    let checked = 0;
    for (let s = 0; s < 60; s += dt) {
      game.step(dt, new Set());
      for (const car of t.cars) {
        if (car.edge.oneway) expect(car.forward).toBe(true);
        expect(car.speed).toBeLessThanOrEqual(limit * 1.05);
        if (car.turning) continue;
        const p = t.lanePoint(car);
        expect(Math.hypot(p.x - car.x, p.z - car.z)).toBeLessThan(0.5);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // Cars actually travel across the town.
    expect(t.cars.filter((c) => c.travelled > 200).length).toBeGreaterThan(20);
  });

  it('drives on the right of two-way streets and spreads over one-way lanes', () => {
    expect(laneOffset({ oneway: false, width: 7, kind: Kind.Residential } as Edge, 0)).toBeCloseTo(1.75);
    expect(laneOffset({ oneway: false, width: 10, kind: Kind.Primary } as Edge, 0)).toBeCloseTo(1.8);
    const freeway = { oneway: true, width: 3 * 3.6 + 1.5, kind: Kind.Motorway } as Edge;
    expect([0, 1, 2].map((l) => laneOffset(freeway, l))).toEqual([-3.6, 0, 3.6].map((v) => expect.closeTo(v, 5)));
  });

  it('stops behind a stopped car without touching it', () => {
    const { game, t } = traffic(street(), 0);
    const front = t.addCar(t.network.edges[0], true, 120);
    const back = t.addCar(t.network.edges[0], true, 40);
    back.speed = speedLimit(Kind.Residential);
    front.stunned = 1e9;
    for (let s = 0; s < 20; s += dt) game.step(dt, new Set());
    const gap = back.s - front.s;
    expect(Math.abs(gap) - (front.length + back.length) / 2).toBeGreaterThan(4);
    expect(back.speed).toBeLessThan(0.1);
    expect(back.s).toBeGreaterThan(80);
  });

  it("stops for the player's parked vehicle in its lane", () => {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 1.75, z: -150, yaw: 0 }]);
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    Object.assign(game.walker, { x: 30, z: -150 });
    const car = t.addCar(t.network.edges[0], true, 20, 'cautious');
    for (let s = 0; s < 30; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeLessThan(0.1);
    expect(-car.z).toBeLessThan(150 - 4);
    expect(-car.z).toBeGreaterThan(120);
  });

  it('breaks a gridlock between two NPC cars within ten seconds, whatever the cars and drivers', () => {
    // Two streets meeting at a corner; each car's turn crosses the other's path. Each seed
    // draws different cars (long and short) and drivers (cautious, bold, reckless).
    for (let seed = 1; seed <= 40; seed++) {
      const nodes = [
        { x: -200, z: 0 },
        { x: 0, z: 0 },
        { x: 0, z: -200 },
      ];
      const network: RoadNetwork = {
        nodes,
        edges: [buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 7), buildEdge(1, 1, 2, [nodes[1], nodes[2]], Kind.Residential, 7)],
      };
      const { game, t } = traffic(network, 0, 0, seed);
      // Well away from the junction: drivers wait for a player in the road (and never ease through one).
      Object.assign(game.walker, { x: 300, z: 300 });
      const east = t.addCar(network.edges[0], true, 190);
      const south = t.addCar(network.edges[1], false, 190);
      east.speed = south.speed = 0;
      let both = false;
      for (let s = 0; s < 10 && !both; s += dt) {
        game.step(dt, new Set());
        both = east.travelled > 25 && south.travelled > 25;
      }
      expect(both, `seed ${seed}: ${east.style} (${east.temper}) and ${south.style} (${south.temper})`).toBe(true);
    }
  });

  it('stops for three seconds after the player hits it', () => {
    const { game, t } = traffic(street(), 0);
    const car = t.addCar(t.network.edges[0], true, 100);
    car.speed = 8;
    game.step(dt, new Set());
    t.obstacles(car.x, car.z, 5)[0].onHit!();
    game.step(dt, new Set());
    expect(car.speed).toBe(0);
    for (let s = 0; s < 2.5; s += dt) game.step(dt, new Set());
    expect(car.speed).toBe(0);
    for (let s = 0; s < 2; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeGreaterThan(0.5);
  });

  it('trims to a smaller car count, farthest first, and clears and refills', () => {
    const { game, t } = traffic(grid(9, 400), 40, 20);
    t.spawnAll(game.active, 0, 800);
    hold(game, [], 0.1);
    const p = game.active;
    const nearest = [...t.cars].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 10).map((c) => c.id);
    t.resize(10, p);
    expect(t.cars.map((c) => c.id).sort()).toEqual(nearest.sort());
    t.clear();
    expect(t.cars.length + t.people.length).toBe(0);
    t.spawnAll(game.active, 0, 800);
    expect(t.cars.length).toBe(10);
    expect(t.people.length).toBe(20);
  });

  it('keeps the town busy around the player wherever they go', () => {
    const { game, t } = traffic(grid(9, 400), 40);
    t.spawnAll(game.active, 0, 800);
    hold(game, [], 1);
    Object.assign(game.walker, { x: 1400, z: 1400 });
    hold(game, [], 1);
    const near = t.cars.filter((c) => Math.hypot(c.x - 1400, c.z - 1400) < 900);
    expect(near.length).toBeGreaterThanOrEqual(0.8 * t.cars.length);
  });

  it('looks for respawn spots once per step when no road is in range, as over open water', () => {
    const network = grid(30, 120);
    // Count every read of an edge's points: scanning the network for a respawn spot reads them all.
    let reads = 0;
    for (const e of network.edges) {
      const points = e.points;
      Object.defineProperty(e, 'points', {
        get: () => {
          reads++;
          return points;
        },
      });
    }
    const { game, t } = traffic(network, 70, 80);
    t.spawnAll(game.active, 0, 800);
    hold(game, [], 0.2);
    const steps = 30;
    const readsPerStep = () => {
      reads = 0;
      for (let i = 0; i < steps; i++) game.step(dt, new Set());
      return reads / steps;
    };
    // In town, the cars' driving and people's walking read their own edges.
    const inTown = readsPerStep();
    // Far out to sea: every car and person falls behind, and no road is within reach.
    Object.assign(game.walker, { x: 8000, z: 8000 });
    // On top of that, at most one scan for cars and one for people each step (a scan reads
    // each edge's points twice), not one for every car and person.
    expect(readsPerStep() - inTown).toBeLessThan(5 * network.edges.length);
    // Back in town, everyone comes back around the player.
    Object.assign(game.walker, { x: 0, z: 0 });
    hold(game, [], 1);
    expect(t.cars.filter((c) => Math.hypot(c.x, c.z) < 900).length).toBeGreaterThanOrEqual(0.8 * t.cars.length);
    expect(t.people.filter((p) => Math.hypot(p.x, p.z) < 420).length).toBeGreaterThanOrEqual(0.8 * t.people.length);
  });
});

describe('driver temperaments', () => {
  function walkerInLane(temper: 'cautious' | 'bold' | 'reckless', start = 20) {
    const game = testGame({}, []);
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    Object.assign(game.walker, { x: 1.75, z: -150, yaw: 0 });
    const car = t.addCar(t.network.edges[0], true, start, temper);
    return { game, t, car };
  }

  it('cautious drivers stop at least 5 m back', () => {
    const { game, car } = walkerInLane('cautious');
    for (let s = 0; s < 25; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeLessThan(0.1);
    expect(-car.z - car.length / 2).toBeLessThan(150);
    expect(150 - (-car.z + car.length / 2)).toBeGreaterThan(4.5);
    expect(game.health).toBe(100);
  });

  it('bold drivers swerve around with room to spare and keep going', () => {
    const { game, car } = walkerInLane('bold');
    let clearance = Infinity;
    for (let s = 0; s < 40; s += dt) {
      game.step(dt, new Set());
      if (Math.abs(car.z + 150) < car.length / 2 + 0.4) clearance = Math.min(clearance, Math.abs(car.x - 1.75) - car.width / 2 - 0.4);
    }
    expect(clearance).toBeGreaterThanOrEqual(1);
    expect(-car.z).toBeGreaterThan(200);
    expect(game.health).toBe(100);
  });

  it('reckless drivers floor it into a pedestrian in their lane', () => {
    const { game } = walkerInLane('reckless', 140 - 15 + 2);
    let hit = false;
    for (let s = 0; s < 6 && !hit; s += dt) {
      game.step(dt, new Set());
      hit = game.walker.tumble !== null;
    }
    expect(hit).toBe(true);
    expect(game.health).toBeLessThan(100);
  });

  it('assigns mostly cautious drivers, some bold and a few reckless ones', () => {
    const t = new Traffic(grid(4, 100), flatWorld(), { cars: 0, people: 0, seed: 9 });
    const tempers = Array.from({ length: 400 }, () => t.addCar(t.network.edges[0], true, 10).temper);
    const share = (k: string) => tempers.filter((x) => x === k).length / tempers.length;
    expect(share('cautious')).toBeGreaterThan(0.5);
    expect(share('bold')).toBeGreaterThan(0.2);
    expect(share('reckless')).toBeGreaterThan(0.04);
    expect(share('reckless')).toBeLessThan(0.16);
  });
});

describe('the airfield and dogs', () => {
  it('keeps NPC cars and pedestrians off airfield edges', () => {
    const net = grid(5, 120);
    // Call the middle row the airfield.
    const airfield = (e: Edge) => e.points.every((p) => Math.abs(p.z) < 1);
    const game = testGame({}, []);
    game.resume();
    const t = new Traffic(net, game.world, { cars: 20, people: 20, seed: 5, offLimits: airfield });
    game.npcs = t;
    t.spawnAll(game.active, 0, 600);
    for (let s = 0; s < 60; s += dt) {
      game.step(dt, new Set());
      for (const c of t.cars) expect(airfield(c.edge)).toBe(false);
      for (const p of t.people) expect(airfield(p.edge)).toBe(false);
    }
  });

  it('gives about a quarter of adults a dog that stays on its leash', () => {
    const { game, t } = traffic(grid(7, 150), 0, 120, 11);
    t.spawnAll(game.active, 0, 500);
    const adults = t.people.filter((p) => !p.child);
    const share = adults.filter((p) => p.dog).length / adults.length;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.35);
    for (let s = 0; s < 20; s += dt) {
      game.step(dt, new Set());
      for (const p of t.people) if (p.dog) expect(Math.hypot(p.dog.x - p.x, p.dog.z - p.z)).toBeLessThanOrEqual(2.5 + 1e-6);
    }
    expect(t.people.some((p) => p.dog && p.dog.speed > 0.5)).toBe(true);
  });
});

describe('townspeople on bikes', () => {
  it('mixes motorcycles into traffic and cyclists onto paths, with mountain bikes on trails', () => {
    // A grid of streets with a fire road loop around it.
    const net = grid(7, 150);
    const trail = net.edges.length;
    net.nodes.push({ x: -700, z: -700 }, { x: 700, z: -700 });
    net.edges.push(buildEdge(trail, net.nodes.length - 2, net.nodes.length - 1, [net.nodes[net.nodes.length - 2], net.nodes[net.nodes.length - 1]], Kind.Track, 4));
    let motorcycles = 0,
      cars = 0,
      cyclists = 0,
      people = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { game, t } = traffic(net, 40, 60, seed);
      t.spawnAll(game.active, 0, 900);
      for (const c of t.cars) {
        cars++;
        if (specs[c.style].bike) motorcycles++;
      }
      for (const p of t.people) {
        people++;
        if (p.cycle) cyclists++;
        if (p.cycle && p.edge.kind === Kind.Track) expect(p.cycle).toBe('mountainBike');
        if (p.cycle) expect(p.pace).toBeGreaterThan(3.5);
        if (p.cycle) expect(p.dog).toBeNull();
      }
    }
    expect(motorcycles / cars).toBeGreaterThan(0.05);
    expect(motorcycles / cars).toBeLessThan(0.15);
    expect(cyclists / people).toBeGreaterThan(0.08);
    expect(cyclists / people).toBeLessThan(0.18);
  });
});

describe('honking', () => {
  function blocked(temper: 'cautious' | 'bold', byPlayer = true) {
    const { game, t } = traffic(street(), 0);
    const car = t.addCar(t.network.edges[0], true, 100, temper);
    car.speed = 0;
    if (byPlayer) Object.assign(game.walker, { ...t.pointAt(t.network.edges[0], true, 108, car.lane), y: 0 });
    else {
      Object.assign(game.walker, { x: 500, z: 500 });
      const front = t.addCar(t.network.edges[0], true, 107, 'cautious');
      front.stunned = 1e9;
    }
    return { game, t, car };
  }
  const honksBy = (t: Traffic, id: number) => t.honks.filter((h) => h.car === id).length;

  it('cautious drivers honk after 2 s in your way, then wait 4 s before honking again', () => {
    const { game, t, car } = blocked('cautious');
    const times: number[] = [];
    for (let s = 0; s < 7; s += dt) {
      game.step(dt, new Set());
      if (honksBy(t, car.id)) times.push(s);
      t.honks.length = 0;
    }
    expect(times[0]).toBeGreaterThan(1.9);
    expect(times[0]).toBeLessThan(2.2);
    expect(times.length).toBe(2);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(4);
  });

  it('bold drivers honk sooner, and nobody honks at another NPC car', () => {
    const bold = blocked('bold');
    let first = Infinity;
    for (let s = 0; s < 3 && first === Infinity; s += dt) {
      bold.game.step(dt, new Set());
      if (honksBy(bold.t, bold.car.id)) first = s;
    }
    expect(first).toBeLessThan(1.2);
    const npc = blocked('cautious', false);
    for (let s = 0; s < 5; s += dt) npc.game.step(dt, new Set());
    expect(npc.t.honks.length).toBe(0);
  });
});

describe('pedestrians', () => {
  it('walk sidewalks and paths at walking pace', () => {
    const { game, t } = traffic(grid(4, 100), 0, 20);
    t.spawnAll(game.active, 0, 300);
    hold(game, [], 20);
    expect(t.people.length).toBe(20);
    for (const p of t.people) {
      // Walkers stroll; cyclists ride at 4–5 m/s.
      expect(p.speed).toBeLessThanOrEqual(p.cycle ? 5 : 1.65);
      // On a street, people keep to the sidewalk beside the carriageway.
      expect(Math.abs(p.side)).toBeGreaterThanOrEqual(7 / 2 + 0.8);
    }
    expect(t.people.some((p) => p.child)).toBe(true);
  });

  it('hop out of the way of a vehicle coming at them', () => {
    const game = testGame({}, [{ id: 'sedan', model: 'sedan', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    const footway: RoadNetwork = {
      nodes: [
        { x: 0, z: -40 },
        { x: 0, z: -400 },
      ],
      edges: [buildEdge(0, 0, 1, [{ x: 0, z: -40 }, { x: 0, z: -400 }], Kind.Footway, 2)],
    };
    const t = new Traffic(footway, game.world, { cars: 0, people: 0, seed: 3 });
    game.npcs = t;
    const person = t.addPerson(footway.edges[0], true, 0);
    Object.assign(game.walker, { x: 20, z: 0 });
    game.mode = 'sedan';
    const car = game.car!;
    car.body.wake();
    let passed = false;
    for (let s = 0; s < 8 && !passed; s += dt) {
      car.body.velocity = new V3(0, car.body.velocity.y, -10);
      game.step(dt, new Set());
      if (game.active.z < person.z) {
        passed = true;
        expect(Math.abs(person.x - game.active.x)).toBeGreaterThan(1.6);
      }
    }
    expect(passed).toBe(true);
    // They cry out as they jump, once.
    expect(t.cries.filter((c) => c.what === 'startled' && c.id === person.id)).toHaveLength(1);
  });

  it('cry out when hit, and their dogs yelp', () => {
    const { game, t } = traffic(grid(4, 100), 0, 40);
    t.spawnAll(game.active, 0, 300);
    const owner = t.people.find((p) => p.dog)!;
    expect(owner).toBeDefined();
    t.cries.length = 0;
    const hits = t.targets(owner.x, owner.z, 3);
    hits.find((h) => h.kind === 'person' && h.x === owner.x)!.hit(10, { x: 1, z: 0 }, new V3(owner.x, 1, owner.z), true);
    hits.find((h) => h.kind === 'animal')!.hit(10, { x: 1, z: 0 }, new V3(owner.dog!.x, 0.4, owner.dog!.z), true);
    expect(t.cries.map((c) => `${c.who} ${c.what}`)).toEqual(['person hurt', 'dog yelp']);
    expect(t.cries[0]).toMatchObject({ id: owner.id, x: owner.x, z: owner.z, child: owner.child, look: owner.look });
    t.clear();
    expect(t.cries).toHaveLength(0);
  });
});

describe('townspeople reacting', () => {
  const footway = (): RoadNetwork => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -400 },
    ];
    return { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Footway, 2)] };
  };
  const scene = (benches: { x: number; z: number; yaw: number }[] = []) => {
    const game = testGame({}, []);
    game.resume();
    const net = footway();
    const t = new Traffic(net, game.world, { cars: 0, people: 0, seed: 3, benches });
    game.npcs = t;
    return { game, t, net };
  };

  it('holds up someone down the line of aim, then they run', () => {
    const { game, t, net } = scene();
    const target = t.addPerson(net.edges[0], true, 60);
    const aside = t.addPerson(net.edges[0], true, 60);
    aside.side += 3;
    const far = t.addPerson(net.edges[0], true, 80);
    const officer = t.addPerson(net.edges[0], true, 57);
    officer.officer = true;
    // You stand 10 m short of them, facing up the path, pistol out.
    Object.assign(game.walker, { x: target.x, z: -50, yaw: 0 });
    game.lookPitch = 0;
    game.armory.select('pistol');
    hold(game, [], 0.5);
    expect(target.held).toBeGreaterThan(0);
    expect(target.speed).toBe(0);
    for (const p of [aside, far, officer]) expect(p.held).toBe(0);
    hold(game, [], 3);
    expect(target.held).toBe(0);
    expect(target.panic).toBeGreaterThan(0);
    expect(target.speed).toBeGreaterThan(2);
  });

  it('sends a held-up person running at a gunshot', () => {
    const { game, t, net } = scene();
    const target = t.addPerson(net.edges[0], true, 60);
    t.menace(new V3(target.x, 1.5, -50), new V3(0, 0, -1), 20);
    expect(target.held).toBeGreaterThan(0);
    t.alarm(target.x, -50, 40);
    expect(target.held).toBe(0);
    hold(game, [], 0.3);
    expect(target.speed).toBeGreaterThan(2);
  });

  it('drags a carjacked driver out onto the road, then they run', () => {
    const { game, t } = traffic(street(), 1);
    t.spawnAll(game.active, 0, 300);
    const car = t.cars[0];
    const pose = t.takeCar(car.id)!;
    const driver = t.people.at(-1)!;
    expect(driver.down).toBeGreaterThan(0);
    expect(Math.hypot(driver.x - pose.x, driver.z - pose.z)).toBeLessThan(2.5);
    hold(game, [], 2.5);
    expect(driver.down).toBe(0);
    expect(driver.panic).toBeGreaterThan(0);
    expect(driver.speed).toBeGreaterThan(2);
  });

  it('sits people on a park bench by the path, two at most, and they walk on', () => {
    // A bench 4 m east of a busy north–south path, facing it.
    const bench = { x: 4, z: -150, yaw: Math.PI / 2 };
    const { game, t, net } = scene([bench]);
    for (let i = 0; i < 24; i++) t.addPerson(net.edges[0], i % 2 === 0, 20 + i * 14);
    for (const p of t.people) [p.dog, p.cycle, p.officer] = [null, null, false];
    const seats = [-0.42, 0.42].map((lx) => ({ x: bench.x + lx * Math.cos(bench.yaw), z: bench.z - lx * Math.sin(bench.yaw) }));
    const sat = new Set<number>();
    let left = false;
    for (let s = 0; s < 300 && !(sat.size && left); s += dt) {
      game.step(dt, new Set());
      const sitting = t.people.filter((p) => p.bench?.phase === 'sit');
      expect(sitting.length).toBeLessThanOrEqual(2);
      for (const p of sitting) {
        expect(p.speed).toBe(0);
        expect(Math.min(...seats.map((q) => Math.hypot(p.x - q.x, p.z - q.z)))).toBeLessThan(0.6);
        expect(Math.abs(Math.atan2(Math.sin(p.yaw - bench.yaw), Math.cos(p.yaw - bench.yaw)))).toBeLessThan(0.05);
        sat.add(p.id);
      }
      for (const id of sat) {
        const p = t.people.find((q) => q.id === id);
        if (p && !p.bench && Math.abs(p.x) < 2) left = true;
      }
    }
    expect(sat.size).toBeGreaterThan(0);
    expect(left).toBe(true);
  });

  it('gets a sitter up and running when alarmed', () => {
    const bench = { x: 4, z: -150, yaw: Math.PI / 2 };
    const { game, t, net } = scene([bench]);
    for (let i = 0; i < 24; i++) t.addPerson(net.edges[0], i % 2 === 0, 20 + i * 14);
    for (const p of t.people) [p.dog, p.cycle, p.officer] = [null, null, false];
    let sitter: (typeof t.people)[number] | undefined;
    for (let s = 0; s < 300 && !sitter; s += dt) {
      game.step(dt, new Set());
      sitter = t.people.find((p) => p.bench?.phase === 'sit');
    }
    expect(sitter).toBeDefined();
    t.alarm(bench.x, bench.z, 10);
    hold(game, [], 0.3);
    expect(sitter!.bench?.phase).not.toBe('sit');
    expect(sitter!.speed).toBeGreaterThan(2);
  });
});

describe('air traffic', () => {
  const runway = { centerline: [{ x: 0, z: 0 }, { x: 0, z: -900 }] as [Point, Point], elevation: 2.5 };

  it('flies a closed airfield circuit that touches down and climbs back to pattern height', () => {
    const loop = airfieldCircuit(runway, flatWorld(), false);
    const first = sampleLoop(loop, 0),
      last = sampleLoop(loop, loop.length - 0.01);
    expect(Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z)).toBeLessThan(2);
    let lowest = Infinity,
      highest = -Infinity;
    for (let d = 0; d < loop.length; d += 5) {
      const p = sampleLoop(loop, d);
      if (Math.abs(p.x) < 15 && p.z < -50 && p.z > -850) lowest = Math.min(lowest, p.y);
      highest = Math.max(highest, p.y);
      const next = sampleLoop(loop, d + 5);
      expect(Math.hypot(next.x - p.x, next.z - p.z)).toBeLessThan(6);
    }
    expect(lowest).toBeLessThan(runway.elevation + 2);
    expect(highest).toBeGreaterThan(295);
    // A low pass when the runway is busy.
    const pass = airfieldCircuit(runway, flatWorld(), true);
    let passLow = Infinity;
    for (let d = 0; d < pass.length; d += 5) passLow = Math.min(passLow, sampleLoop(pass, d).y);
    expect(passLow).toBeGreaterThanOrEqual(58);
  });
});
