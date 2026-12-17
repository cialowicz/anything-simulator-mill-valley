import { describe, expect, it, vi } from 'vitest';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';
import { Traffic, yourCarRules, busRules, pedestrianRules, reactionRules, edgeLimit, laneCount, laneOffset, speedLimit, trafficBraking, winterTraffic, type RoadNetwork, type TrafficEvening } from '../../src/gameplay/traffic';
import { laneLines } from '../../src/world/lanes';
import { bridgeRules, deckHalf, fitDecks, sidewalkOffset } from '../../src/world/bridges';
import { airfieldCircuit, sampleLoop } from '../../src/gameplay/air-traffic';
import { V3 } from '../../src/physics/math';
import { specs, type CarSpec, type CarStyle } from '../../src/gameplay/vehicles';
import { flatWorld, snowGrip } from '../../src/physics/world';
import { roadCreatures } from '../../src/gameplay/town-setup';
import { dt, hold, otherPlayer, stepTown, testGame, testLayout } from './helpers';
import { Simulation } from '../../src/gameplay/simulation';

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
  it('chooses the stopped driver you face while other proximity queries keep the closest door', () => {
    const { game, t } = traffic(street(), 0);
    const left = t.addCar(t.network.edges[0], true, 40);
    const right = t.addCar(t.network.edges[0], true, 80);
    Object.assign(left, { x: -1.6, z: 0, yaw: Math.PI, speed: 0 });
    Object.assign(right, { x: 2.7, z: 0, yaw: 0, speed: 0 });
    Object.assign(game.walker, { x: 0, z: 0, yaw: -Math.PI / 2 });
    expect(t.carAt(0, 0, 3)?.id).toBe(left.id);
    expect(game.nearby()).toBe('npc:' + right.id);
    game.walker.yaw = Math.PI / 2;
    expect(game.nearby()).toBe('npc:' + left.id);
  });

  it('drive exactly the same looking only at the blockers near them as at every one in town', () => {
    // Empty cars of yours in the lanes and at the curbs all over a grid, and people about: what
    // each driver stops for, swerves round and honks at has to come out the same.
    const spots = Array.from({ length: 60 }, (_, i) => {
      const j = i % 6,
        along = ((i * 37) % 560) - 280;
      const across = j * 120 - 300 + (i % 3 === 0 ? 1.8 : i % 3 === 1 ? -1.8 : 4.2);
      return i % 2 ? { id: `v${i}`, model: 'sedan' as const, x: along, z: across, yaw: Math.PI / 2 } : { id: `v${i}`, model: 'suv' as const, x: across, z: along, yaw: 0 };
    });
    const run = (near: boolean) => {
      const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 2.5, z: 0, yaw: 0 }, ...spots]);
      game.resume();
      const t = new Traffic(grid(6, 120), game.world, { cars: 40, people: 30, seed: 11 });
      t.blockerGrid = near;
      game.npcs = t;
      t.spawnAll(game.active, 0, 900);
      const trace: number[] = [];
      for (let s = 0; s < 40; s += dt) {
        game.step(dt, new Set());
        for (const car of t.cars) trace.push(car.x, car.z, car.speed, car.avoid);
      }
      return { trace, honks: t.honks.length, stopped: t.cars.filter((c) => c.speed < 0.1).length };
    };
    const everyone = run(false),
      near = run(true);
    // Something has to be in the way for the check to mean anything.
    expect(everyone.stopped).toBeGreaterThan(0);
    // The first number that differs, if any (a whole trace in a failure message takes minutes to print).
    const differs = everyone.trace.findIndex((v, i) => v !== near.trace[i]);
    expect(differs).toBe(-1);
    expect(near.trace.length).toBe(everyone.trace.length);
    expect(near.honks).toBe(everyone.honks);
  });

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
    const at = (kind: Kind, width: number, oneway = false) => buildEdge(0, 0, 1, [{ x: 0, z: 0 }, { x: 0, z: -100 }], kind, width, { oneway });
    expect(laneOffset(at(Kind.Residential, 7), true, 0)).toBeCloseTo(1.75);
    expect(laneOffset(at(Kind.Primary, 10), false, 0)).toBeCloseTo(1.8);
    const freeway = at(Kind.Motorway, 3 * 3.6 + 1.5, true);
    expect(freeway.lanes).toEqual([3, 0, 3]);
    expect([0, 1, 2].map((l) => laneOffset(freeway, true, l))).toEqual([-3.6, 0, 3.6].map((v) => expect.closeTo(v, 5)));
  });

  it('lays out tagged lanes: two forward, one back and a center turn lane', () => {
    const edge = buildEdge(0, 0, 1, [{ x: 0, z: 0 }, { x: 0, z: -100 }], Kind.Secondary, 14.2, { lanes: [2, 1, 4] });
    expect(laneCount(edge, true)).toBe(2);
    expect(laneCount(edge, false)).toBe(1);
    expect(laneOffset(edge, true, 0)).toBeCloseTo(1.775);
    expect(laneOffset(edge, true, 1)).toBeCloseTo(5.325);
    expect(laneOffset(edge, false, 0)).toBeCloseTo(5.325);
    const lines = laneLines(edge);
    expect(lines.center.map((v) => +v.toFixed(3))).toEqual([-3.55, 0]);
    expect(lines.dashes.map((v) => +v.toFixed(3))).toEqual([3.55]);
    // An untagged two-way street: one center line, no lane dashes.
    const plain = laneLines(buildEdge(0, 0, 1, [{ x: 0, z: 0 }, { x: 0, z: -100 }], Kind.Tertiary, 8));
    expect(plain).toEqual({ center: [0], dashes: [] });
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

  it("stops behind the player's car in its lane, goes round it when it's empty, and with you in it only after a long wait", () => {
    for (const inside of [false, true]) {
      const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 1.75, z: -150, yaw: 0 }]);
      game.resume();
      const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
      game.npcs = t;
      Object.assign(game.walker, inside ? { x: 0.4, z: -150 } : { x: 30, z: -150 });
      if (inside) game.interact();
      expect(game.mode === 'maluch').toBe(inside);
      const car = t.addCar(t.network.edges[0], true, 20, 'cautious');
      let stoppedAt = Infinity,
        nearest = Infinity,
        clearance = Infinity,
        slowed = Infinity,
        passed = Infinity;
      const maluch = game.entry('maluch')!;
      const at = maluch.physics.body.position;
      for (let s = 0; s < 40; s += dt) {
        game.step(dt, new Set());
        if (car.speed < 1 && -car.z < 150) stoppedAt = Math.min(stoppedAt, -car.z);
        if (car.speed < 1 && -car.z < 150) slowed = Math.min(slowed, s);
        if (-car.z > 150) passed = Math.min(passed, s);
        nearest = Math.min(nearest, Math.hypot(car.x - at.x, car.z - at.z));
        if (Math.abs(car.z - at.z) < (car.length + maluch.spec.length) / 2) clearance = Math.min(clearance, Math.abs(car.x - at.x) - (car.width + (maluch.spec as CarSpec).width) / 2);
      }
      // It slows almost to a stop short of it first, either way.
      expect(stoppedAt, `inside ${inside}`).toBeLessThan(150 - 4);
      expect(stoppedAt).toBeGreaterThan(120);
      // An empty car it passes on the left without touching; with you in it, it waits 10 s
      // (honking) first, then passes too, with room to spare (specs/06-living-town.md#your-cars).
      expect(-car.z, `inside ${inside}`).toBeGreaterThan(170);
      expect(nearest).toBeGreaterThan(1.8);
      expect(clearance).toBeGreaterThan(0.5);
      if (inside) expect(passed - slowed).toBeGreaterThan(yourCarRules.wait);
      else expect(passed - slowed).toBeLessThan(yourCarRules.wait);
    }
  });

  // Audit AI4: drivers waited for good behind you sitting in your car on a two-lane street.
  it('with you in your car, waits on behind you at the end of the street or queued behind another car', () => {
    for (const where of ['junction', 'queue'] as const) {
      // At the junction: 15 m from the end of the street. In a queue: behind a stalled car.
      const z = where === 'junction' ? -585 : -150;
      const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 1.75, z, yaw: 0 }]);
      game.resume();
      const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
      game.npcs = t;
      Object.assign(game.walker, { x: 0.4, z });
      game.interact();
      expect(game.mode).toBe('maluch');
      if (where === 'queue') t.addCar(t.network.edges[0], true, 150 + 9, 'cautious').stunned = 1e9;
      const car = t.addCar(t.network.edges[0], true, -z - 120, 'cautious');
      for (let s = 0; s < 60; s += dt) game.step(dt, new Set());
      expect(-car.z, where).toBeLessThan(-z - 4);
      expect(car.speed).toBeLessThan(0.1);
      expect(Math.abs(car.avoid), where).toBeLessThan(0.2);
    }
  });

  // Audit AI1: a car held up for good by your empty vehicle was moved away once it was 60 m from
  // you, in plain view (67 m off, it vanished before your eyes).
  it('held up for good by your empty car, goes elsewhere only once you can’t see it', () => {
    for (const looking of [true, false]) {
      // Empty sedans across the street and its sides, blocking both lanes.
      const game = testGame(
        {},
        [-7.5, -2.5, 2.5, 7.5].map((x, i) => ({ id: `s${i}`, model: 'sedan' as const, x, z: -150, yaw: Math.PI / 2 })),
      );
      game.resume();
      const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
      game.npcs = t;
      // 80 m back down the street, facing it or turned away.
      Object.assign(game.walker, { x: 4, z: -60, yaw: looking ? 0 : Math.PI });
      const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
      let gone = false,
        held = false;
      for (let s = 0; s < 30 && !gone; s += dt) {
        const was = { x: car.x, z: car.z };
        game.step(dt, new Set());
        held ||= car.speed < 0.1 && car.z < -130;
        // Off to go elsewhere (this one street may have no spot for it, far enough from you), or
        // moved there: a jump no driving does in a step.
        gone = car.stranded || Math.hypot(car.x - was.x, car.z - was.z) > 5;
      }
      expect(held).toBe(true);
      expect(gone, looking ? 'watched' : 'unwatched').toBe(!looking);
    }
  });

  // Audit AI1: the downtown bus stopped mid-turn by the start fleet waited there for good, while
  // you watched (it can't go round in a turn, and you could see it, so it wasn't moved).
  it('caught mid-turn by your empty car, gets through it after a while', () => {
    const nodes = [
      { x: -200, z: 0 },
      { x: 0, z: 0 },
      { x: 0, z: -200 },
    ];
    const network: RoadNetwork = {
      nodes,
      edges: [buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 7), buildEdge(1, 1, 2, [nodes[1], nodes[2]], Kind.Residential, 7)],
    };
    // An empty sedan parked across the corner, in the way of the turn north.
    const game = testGame({}, [{ id: 'sedan', model: 'sedan', x: 1.5, z: -5, yaw: Math.PI / 4 }]);
    game.resume();
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    // Watching from 80 m down the first street.
    Object.assign(game.walker, { x: -80, z: 4, yaw: -Math.PI / 2 });
    const car = t.addCar(network.edges[0], true, 150, 'cautious');
    let held = 0;
    for (let s = 0; s < 40 && !(car.edge === network.edges[1] && car.s > 30); s += dt) {
      game.step(dt, new Set());
      if (car.speed < 0.1 && car.turn) held += dt;
    }
    expect(held).toBeGreaterThan(2);
    expect(car.edge).toBe(network.edges[1]);
    expect(car.s).toBeGreaterThan(30);
    expect(car.stranded).toBe(false);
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

  // Any touch zeroed the car's speed and left it immovable: nudging one at 15 m/s with a
  // 1 m/s closing speed became a 15 m/s crash on the next step.
  it('nudged from behind, rolls on and brakes rather than turning into a wall', () => {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 1.75, z: -90, yaw: 0 }]);
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
    const body = game.car!.body;
    // Just behind its bumper, closing at 1 m/s.
    body.position = new V3(1.75, body.position.y, car.z + car.length / 2 + game.vehicle!.length / 2 + 0.05);
    body.velocity = new V3(0, 0, -16);
    car.speed = 15;
    hold(game, [], 0.3);
    expect(car.speed).toBeGreaterThan(8);
    expect(game.entry('maluch')!.condition).toBeGreaterThan(95);
    // And it still comes to a stop (then waits out its three seconds and drives on).
    let slowest = Infinity;
    for (let s = 0; s < 3; s += 0.1) {
      hold(game, ['Space'], 0.1);
      slowest = Math.min(slowest, car.speed);
    }
    expect(slowest).toBe(0);
  });

  /** You at the wheel of `model` on the street, `gap` m behind an NPC `style` standing in your lane, closing at `speed`. */
  function rammer(model: 'fireEngine' | 'maluch' | 'sedan', style: CarStyle, speed: number) {
    const game = testGame({}, [{ id: 'mine', model, x: 1.75, z: -60, yaw: 0 }]);
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    Object.assign(game.walker, game.entryPoint('mine', -1));
    game.interact();
    expect(game.mode).toBe('mine');
    const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
    Object.assign(car, { style, length: specs[style].length, width: specs[style].width, height: specs[style].height, speed: 0, stunned: 30 });
    hold(game, [], dt);
    const body = game.car!.body;
    body.position = new V3(1.75, body.position.y, car.z + car.length / 2 + specs[model].length / 2 + 0.3);
    body.velocity = new V3(0, 0, -speed);
    return { game, t, car };
  }

  it('thrown by a fire engine: a car in traffic becomes a real one, flung on, while the engine barely slows (finding 4.17)', () => {
    const { game, t, car } = rammer('fireEngine', 'sedan', 15);
    hold(game, [], 0.5);
    expect(t.cars).not.toContain(car);
    const thrown = game.vehicles.find((e) => e.taken && e.model === 'sedan');
    expect(thrown).toBeDefined();
    // Pushed ahead faster than the engine, and dented; the engine keeps its speed and its paint.
    expect(-thrown!.physics.body.velocity.z).toBeGreaterThan(-game.car!.body.velocity.z);
    expect(-game.car!.body.velocity.z).toBeGreaterThan(12);
    expect(thrown!.condition).toBeLessThan(80);
    expect(game.entry('mine')!.condition).toBeGreaterThan(97);
    expect(game.health).toBe(100);
    // Its driver gets out and runs.
    expect(t.people.length).toBe(1);
  });

  it('head on, a fire engine at 20 m/s keeps going and throws an oncoming car back the way it came', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -600 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Residential, 7);
    const game = testGame({}, [{ id: 'mine', model: 'fireEngine', x: -1.75, z: -200, yaw: 0 }]);
    game.resume();
    const t = new Traffic({ nodes, edges: [edge] }, game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = t;
    Object.assign(game.walker, game.entryPoint('mine', -1));
    game.interact();
    // Coming south in its own lane, straight at you on the wrong side, and not slowing.
    const car = t.addCar(edge, false, 360, 'cautious');
    Object.assign(car, { style: 'sedan', length: specs.sedan.length, width: specs.sedan.width, height: specs.sedan.height });
    const body = game.car!.body;
    body.velocity = new V3(0, 0, -20);
    for (let s = 0; s < 1.6; s += dt) {
      if (t.cars.includes(car)) car.speed = 13;
      game.step(dt, new Set(['KeyW']));
    }
    expect(t.cars).not.toContain(car);
    const thrown = game.vehicles.find((e) => e.taken)!;
    // Going north now, faster than the engine, which lost under a fifth of its speed.
    expect(-thrown.physics.body.velocity.z).toBeGreaterThan(-body.velocity.z);
    expect(-body.velocity.z).toBeGreaterThan(16);
    expect(game.entry('mine')!.condition).toBeGreaterThan(97);
  });

  it('a Maluch running into a bus in traffic is the one that stops, and the bus stays in traffic', () => {
    const { game, t, car } = rammer('maluch', 'bus', 10);
    hold(game, [], 0.5);
    expect(t.cars).toContain(car);
    expect(game.vehicles.some((e) => e.taken)).toBe(false);
    expect(Math.abs(game.car!.body.velocity.z)).toBeLessThan(4);
    expect(game.entry('mine')!.condition).toBeLessThan(90);
  });

  // Turning back at a dead end, a car flipped round on the spot and across the street in one step,
  // drawn sliding sideways into the other lane (finding 4.31).
  it('turns round at a dead end along a curve, without jumping across the street', () => {
    const { game, t } = traffic(street(), 0);
    const car = t.addCar(t.network.edges[0], true, 560, 'cautious');
    Object.assign(game.walker, { x: 40, z: -560 });
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    let x = car.x,
      z = car.z,
      yaw = car.yaw,
      jump = 0,
      swing = 0,
      back = false;
    hold(game, [], dt);
    for (let s = 0; s < 20; s += dt) {
      x = car.x;
      z = car.z;
      yaw = car.yaw;
      game.step(dt, new Set());
      jump = Math.max(jump, Math.hypot(car.x - x, car.z - z));
      swing = Math.max(swing, Math.abs(wrap(car.yaw - yaw)));
      if (!car.forward) back = true;
    }
    expect(back).toBe(true);
    expect(t.cars).toContain(car);
    // Driving speed a step at a time, and turning no faster than 9 rad/s.
    expect(jump).toBeLessThan(0.3);
    expect(swing).toBeLessThan(0.15);
  });

  // Round a bend or a right-angle turn, a car snapped to its new heading in a step, and a bus
  // pivoted its whole length about its middle (specs/06-living-town.md#traffic).
  /** Drives `car` for `seconds`: its biggest step beyond its speed, biggest turn in a step, and how long it took to swing from 10° to 80° round. */
  function swing(game: Simulation, car: { x: number; z: number; yaw: number; speed: number }, seconds: number, each?: () => void) {
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const start = car.yaw;
    let jump = 0,
      turn = 0,
      from = -1,
      to = -1;
    for (let s = 0; s < seconds; s += dt) {
      const [x, z, yaw] = [car.x, car.z, car.yaw];
      game.step(dt, new Set());
      jump = Math.max(jump, Math.hypot(car.x - x, car.z - z) - car.speed * dt);
      turn = Math.max(turn, Math.abs(wrap(car.yaw - yaw)));
      const round = Math.abs(wrap(car.yaw - start));
      if (from < 0 && round > (10 * Math.PI) / 180) from = s;
      if (to < 0 && round > (80 * Math.PI) / 180) to = s;
      each?.();
    }
    return { jump, turn, took: to - from, round: Math.abs(wrap(car.yaw - start)) };
  }

  it('rounds a bend in the street, never snapping to the new heading', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 200, z: -200 },
    ];
    const edge = buildEdge(0, 0, 1, [nodes[0], { x: 0, z: -200 }, nodes[1]], Kind.Residential, 7);
    const { game, t } = traffic({ nodes, edges: [edge] }, 0);
    const car = t.addCar(edge, true, 150, 'cautious');
    Object.assign(game.walker, { x: -60, z: -150 });
    const r = swing(game, car, 12);
    expect(r.round).toBeGreaterThan(1.4);
    expect(r.jump).toBeLessThan(0.02);
    expect(r.turn).toBeLessThan(0.05);
    expect(r.took).toBeGreaterThan(1);
  });

  it('swings a bus round a right-angle turn over its length', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -200 },
      { x: 200, z: -200 },
    ];
    const edges = [buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Tertiary, 9), buildEdge(1, 1, 2, [nodes[1], nodes[2]], Kind.Tertiary, 9)];
    const game = testGame({}, []);
    game.resume();
    const t = new Traffic({ nodes, edges }, game.world, { cars: 0, people: 0, seed: 7, buses: 1 });
    game.npcs = t;
    const bus = t.addCar(edges[0], true, 150);
    expect(bus.style).toBe('bus');
    Object.assign(game.walker, { x: -60, z: -150 });
    let lane = Infinity;
    const r = swing(game, bus, 16, () => {
      if (bus.edge === edges[1] && !bus.turning && bus.s > 27 && lane === Infinity) {
        const p = t.lanePoint(bus);
        lane = Math.abs(Math.atan2(Math.sin(bus.yaw - Math.atan2(-p.dx, -p.dz)), Math.cos(bus.yaw - Math.atan2(-p.dx, -p.dz))));
      }
    });
    expect(r.round).toBeGreaterThan(1.4);
    expect(r.jump).toBeLessThan(0.02);
    expect(r.turn).toBeLessThan(0.04);
    expect(r.took).toBeGreaterThan(1.5);
    expect(lane).toBeLessThan((3 * Math.PI) / 180);
  });

  // They stopped for people and players but drove straight through deer, monsters and loose
  // horses (finding 4.32).
  it('stops for a deer, a monster or a loose horse standing in the road', () => {
    for (const [what, radius] of [
      ['deer', 0.5],
      ['zombie', 0.35],
      ['horse', 1],
    ] as const) {
      const { game, t } = traffic(street(), 0);
      const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
      Object.assign(game.walker, { x: 40, z: -130 });
      hold(game, [], dt);
      const animal = { x: car.x, z: car.z - 35, radius };
      t.creatures.push(() => [animal]);
      let closest = Infinity;
      for (let s = 0; s < 8; s += dt) {
        game.step(dt, new Set());
        closest = Math.min(closest, car.z - animal.z);
      }
      expect(closest, what).toBeGreaterThan(car.length / 2 + radius);
      expect(car.speed, what).toBeLessThan(0.5);
    }
  });

  it('gathers the creatures drivers stop for: deer and monsters up and about, horses nobody rides', () => {
    const wildlife = { animals: [{ x: 1, z: 2, radius: 0.5, state: 'roam' }] };
    const monsters = { monsters: [{ x: 3, z: 4, kind: 'zombie', state: 'chase' }, { x: 9, z: 9, kind: 'runner', state: 'defeated' }] };
    const horses = { horses: [{ x: 5, z: 6, state: 'graze' }, { x: 7, z: 8, state: 'ridden' }] };
    const got = [...roadCreatures({ wildlife, monsters, horses } as unknown as Parameters<typeof roadCreatures>[0])()];
    expect(got.map((c) => [c.x, c.z])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
  });

  // spawnAll only topped up a short town, so after a fast trip nobody was near for a minute.
  it('fills the town around where you arrive after a fast trip, at once', () => {
    const { game, t } = traffic(grid(9, 400), 30, 30);
    t.spawnAll(game.active, 25, 700);
    hold(game, [], 0.1);
    const there = { x: 1500, z: 1500 };
    game.place({ ...there, yaw: 0 });
    t.spawnAll(there, 25, 700);
    const near = (list: { x: number; z: number }[], r: number) => list.filter((a) => Math.hypot(a.x - there.x, a.z - there.z) <= r).length;
    expect(near(t.people, t.despawn.people)).toBe(t.people.length);
    expect(t.people.length).toBe(30);
    expect(near(t.cars, t.despawn.cars)).toBe(t.cars.length);
    expect(t.cars.length).toBe(30);
  });

  // Sent back to traffic elsewhere, people kept a bench visit, panic or a crossing, and a
  // school bus its flashing lights.
  it('start afresh when sent back into traffic elsewhere', () => {
    const { game, t } = traffic(grid(9, 400), 1, 1);
    t.spawnAll(game.active, 25, 700);
    const [p] = t.people,
      [car] = t.cars;
    Object.assign(p, { bench: { index: 0, seat: 0, phase: 'go', time: 3 }, panic: 6, held: 2, webbed: 4, crossing: true, ease: { x: 3, z: 0 } });
    car.siren = true;
    game.place({ x: 1500, z: 1500, yaw: 0 });
    hold(game, [], 0.2);
    expect(Math.hypot(p.x - 1500, p.z - 1500)).toBeLessThan(t.despawn.people);
    expect(p).toMatchObject({ bench: null, panic: 0, held: 0, webbed: 0, crossing: false });
    expect(p.ease).toBeUndefined();
    expect(Math.hypot(car.x - 1500, car.z - 1500)).toBeLessThan(t.despawn.cars);
    expect(car.siren).toBe(false);
  });

  describe('as busy as its roads', () => {
    /** A 9 × 9 street grid 100 m apart round the origin, and a lone street 1.6 km long 5 km east. */
    function town(): RoadNetwork {
      const { nodes, edges } = grid(9, 100);
      const a = nodes.length;
      nodes.push({ x: 5000, z: 0 }, { x: 5000, z: -1600 });
      edges.push(buildEdge(edges.length, a, a + 1, [nodes[a], nodes[a + 1]], Kind.Residential, 7));
      return { nodes, edges };
    }
    const lone = { x: 5000, z: -800 };
    function busy() {
      const game = testGame({}, []);
      game.resume();
      // Full at 10 km to drive and 5 to walk: 3 cars and 6 people a km.
      const t = new Traffic(town(), game.world, { cars: 30, people: 30, seed: 7, fullAt: { cars: 10, people: 5 } });
      game.npcs = t;
      return { game, t };
    }

    it('has its full numbers where there are roads to spare, and only as many as a lone road calls for', () => {
      const { game, t } = busy();
      t.spawnAll(game.active, 25, 700);
      expect(t.cars.length).toBe(30);
      expect(t.people.length).toBe(30);
      // 1.6 km of road within 800 m: 5 cars; 680 m within 340 m: 4 people.
      game.place({ ...lone, yaw: 0 });
      t.spawnAll(lone, 25, 700);
      expect(t.cars.length).toBeGreaterThanOrEqual(4);
      expect(t.cars.length).toBeLessThanOrEqual(5);
      expect(t.people.length).toBeGreaterThanOrEqual(3);
      expect(t.people.length).toBeLessThanOrEqual(5);
    });

    it('lets those left behind go while there are more than the roads call for, and fills up again back in town', () => {
      const { game, t } = busy();
      t.spawnAll(game.active, 25, 700);
      // Gone without a fast trip's filling in: the town catches up as you go.
      game.place({ ...lone, yaw: 0 });
      hold(game, [], 3);
      const near = (list: { x: number; z: number }[], r: number) => list.filter((a) => Math.hypot(a.x - lone.x, a.z - lone.z) <= r).length;
      expect(t.cars.length).toBeLessThanOrEqual(5);
      expect(t.people.length).toBeLessThanOrEqual(5);
      expect(near(t.cars, t.despawn.cars)).toBe(t.cars.length);
      // And back in town, it fills up again, a car and a person a step.
      game.place({ x: 0, z: 0, yaw: 0 });
      hold(game, [], 3);
      expect(t.cars.length).toBe(30);
      expect(t.people.length).toBe(30);
    });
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

  // Out at sea the town kept driving everyone left behind, and scanned every road for them each
  // step: a step took half again as long as in town.
  it('over open water, waits for roads in range rather than scanning for them each step, and leaves the town still', () => {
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
    // Far out to sea (the test world's corner): every car and person falls behind, and no road
    // is within reach.
    Object.assign(game.walker, { x: 3000, z: 3000 });
    game.step(dt, new Set());
    const left = t.cars.map((c) => ({ x: c.x, z: c.z }));
    // Swimming on, a search that came up empty isn't made again for a second (or 50 m), and
    // those left behind, more than 1.8 km off, wait where they are rather than drive on.
    expect(inTown).toBeGreaterThan(0);
    expect(readsPerStep()).toBeLessThan(0.1 * inTown);
    const off = (c: { x: number; z: number }) => Math.hypot(c.x - 3000, c.z - 3000) > 1800;
    expect(t.cars.filter(off).length).toBeGreaterThan(0.9 * t.cars.length);
    expect(t.cars.every((c, i) => !off(left[i]) || (c.x === left[i].x && c.z === left[i].z))).toBe(true);
    // Back in town, everyone comes back around the player.
    Object.assign(game.walker, { x: 0, z: 0 });
    hold(game, [], 1);
    expect(t.cars.filter((c) => Math.hypot(c.x, c.z) < 900).length).toBeGreaterThanOrEqual(0.8 * t.cars.length);
    expect(t.people.filter((p) => Math.hypot(p.x, p.z) < 420).length).toBeGreaterThanOrEqual(0.8 * t.people.length);
  });
});

/**
 * A plus-shaped crossing at the origin. Edge 0 comes from the north, 1 from the east, 2 from
 * the south and 3 from the west, each running from its outer end into the center.
 */
function plus(kind: Kind, width: number, lanes?: [number, number, number], arm = 200): RoadNetwork {
  const nodes: Point[] = [
    { x: 0, z: 0 },
    { x: 0, z: -arm },
    { x: arm, z: 0 },
    { x: 0, z: arm },
    { x: -arm, z: 0 },
  ];
  return { nodes, edges: [1, 2, 3, 4].map((n, i) => buildEdge(i, n, 0, [nodes[n], nodes[0]], kind, width, { lanes })) };
}

/** Traffic on `network` with the player well out of the way. */
function quiet(network: RoadNetwork, seed = 3) {
  const { game, t } = traffic(network, 0, 0, seed);
  Object.assign(game.walker, { x: 600, z: 600 });
  return { game, t };
}

/** Sends a car out along arm `i` of a plus crossing (away from the center). */
const outAlong = (network: RoadNetwork, i: number) => ({ edge: network.edges[i], forward: false });

describe('traffic rules', () => {
  it('keeps to the limit posted on the road', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -800 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Secondary, 9, { limit: 11.2 });
    expect(edgeLimit(edge)).toBeCloseTo(11.2);
    expect(edgeLimit(buildEdge(0, 0, 1, nodes, Kind.Secondary, 9))).toBe(speedLimit(Kind.Secondary));
    const { game, t } = quiet({ nodes, edges: [edge] });
    const car = t.addCar(edge, true, 20, 'reckless');
    let fastest = 0;
    for (let s = 0; s < 20; s += dt) {
      game.step(dt, new Set());
      fastest = Math.max(fastest, car.speed);
    }
    expect(fastest).toBeGreaterThan(10.5);
    expect(fastest).toBeLessThanOrEqual(11.2 * 1.05);
  });

  it('moves to the left lane to turn left and the right lane to turn right, and enters the nearest lane', () => {
    for (const [exit, before, after] of [
      [3, 0, 0],
      [1, 1, 1],
    ] as const) {
      const net = plus(Kind.Secondary, 14.2, [2, 2, 4]);
      const { game, t } = quiet(net);
      // Coming up from the south, in the wrong lane for the turn.
      const car = t.addCar(net.edges[2], true, 60, 'cautious');
      car.laneIndex = 1 - before;
      car.lane = laneOffset(net.edges[2], true, car.laneIndex);
      t.place(car);
      car.next = outAlong(net, exit);
      let lane = -1;
      for (let s = 0; s < 40 && car.edge === net.edges[2]; s += dt) {
        game.step(dt, new Set());
        if (car.turning && lane < 0) lane = car.laneIndex;
        if (car.turning && lane >= 0) expect(Math.abs(car.turn!.p0.x - laneOffset(net.edges[2], true, before))).toBeLessThan(0.2);
      }
      expect(lane).toBe(before);
      expect(car.edge).toBe(net.edges[exit]);
      expect(car.laneIndex).toBe(after);
      expect(car.lane).toBeCloseTo(laneOffset(net.edges[exit], false, after));
    }
  });

  it('tries again only after a second when no respawn spot can be found, though a road is near', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -2000 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Secondary, 9);
    const { game, t } = quiet({ nodes, edges: [edge] });
    // Left behind 1.3 km off, with no spot on the road in the ring round the player.
    t.addCar(edge, true, 600);
    const ring = vi.spyOn(t as unknown as { ring: () => unknown }, 'ring');
    for (let s = 0; s < 1; s += dt) game.step(dt, new Set());
    expect(ring.mock.calls.length).toBeGreaterThan(0);
    expect(ring.mock.calls.length).toBeLessThanOrEqual(2);
    // It still drives on, being within 1.8 km of the player.
    expect(t.cars[0].s).not.toBeCloseTo(600, 0);
  });

  it('merges only into a clear lane, and passes a stalled car', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -900 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Secondary, 9, { oneway: true, lanes: [2, 0, 2] });
    const { game, t } = quiet({ nodes, edges: [edge] });
    const put = (s: number, laneIndex: number) => {
      const c = t.addCar(edge, true, s, 'cautious');
      c.laneIndex = laneIndex;
      c.lane = laneOffset(edge, true, laneIndex);
      c.speed = 0;
      t.place(c);
      return c;
    };
    const stalled = put(140, 0);
    stalled.stunned = 1e9;
    // Already queued behind it, with a car alongside in the other lane.
    const car = put(128, 0);
    const beside = put(128, 1);
    beside.stunned = 5;
    for (let s = 0; s < 5; s += dt) {
      game.step(dt, new Set());
      // The other lane isn't clear: it stays put behind the stalled car.
      expect(car.laneIndex).toBe(0);
      expect(Math.abs(car.lane - laneOffset(edge, true, 0))).toBeLessThan(0.05);
    }
    let passed = false;
    for (let s = 0; s < 20 && !passed; s += dt) {
      game.step(dt, new Set());
      passed = car.s > stalled.s + 10;
    }
    expect(passed).toBe(true);
    expect(car.laneIndex).toBe(1);
  });

  it('waits to turn left until an oncoming car has gone through', () => {
    const net = plus(Kind.Residential, 7);
    const { game, t } = quiet(net);
    // From the south, turning left (west); the oncoming car comes from the north, going straight.
    const left = t.addCar(net.edges[2], true, 175, 'cautious');
    left.next = outAlong(net, 3);
    left.speed = 4;
    const oncoming = t.addCar(net.edges[0], true, 140, 'cautious');
    oncoming.next = outAlong(net, 2);
    oncoming.speed = 10;
    let slowest = Infinity;
    let throughFirst = false;
    for (let s = 0; s < 25 && left.edge === net.edges[2]; s += dt) {
      game.step(dt, new Set());
      if (!left.turning) slowest = Math.min(slowest, left.speed);
      else if (!throughFirst) {
        throughFirst = oncoming.edge === net.edges[2];
        expect(throughFirst, 'the oncoming car is through before the left turn starts').toBe(true);
      }
    }
    expect(slowest).toBeLessThan(0.5);
    expect(left.edge).toBe(net.edges[3]);
  });

  // Left-turners cut across you and cars merged into you: right of way and lane changes looked
  // only at other NPC cars (finding 4.26).
  it('waits to turn left for you coming the other way', () => {
    const net = plus(Kind.Residential, 7);
    const game = testGame({}, [{ id: 'mine', model: 'sedan', x: -1.75, z: -50, yaw: Math.PI }]);
    game.resume();
    const t = new Traffic(net, game.world, { cars: 0, people: 0, seed: 3 });
    game.npcs = t;
    Object.assign(game.walker, game.entryPoint('mine', -1));
    game.interact();
    expect(game.mode).toBe('mine');
    // From the south, turning left (west) across your way south.
    const left = t.addCar(net.edges[2], true, 172, 'cautious');
    left.next = outAlong(net, 3);
    left.speed = 5;
    const body = game.car!.body;
    let cut = false;
    for (let s = 0; s < 12 && left.edge === net.edges[2]; s += dt) {
      body.velocity = new V3(0, body.velocity.y, 12);
      game.step(dt, new Set());
      if (left.turning && body.position.z < 4) cut = true;
    }
    expect(cut).toBe(false);
    expect(left.edge).toBe(net.edges[3]);
  });

  it('doesn’t change lanes into your car alongside', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -900 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Secondary, 9, { oneway: true, lanes: [2, 0, 2] });
    const game = testGame({}, [{ id: 'mine', model: 'sedan', x: laneOffset(edge, true, 1), z: -128, yaw: 0 }]);
    game.resume();
    const t = new Traffic({ nodes, edges: [edge] }, game.world, { cars: 0, people: 0, seed: 3 });
    game.npcs = t;
    Object.assign(game.walker, game.entryPoint('mine', -1));
    game.interact();
    const put = (s: number) => {
      const c = t.addCar(edge, true, s, 'cautious');
      c.laneIndex = 0;
      c.lane = laneOffset(edge, true, 0);
      c.speed = 0;
      t.place(c);
      return c;
    };
    const stalled = put(140);
    stalled.stunned = 1e9;
    const car = put(128);
    for (let s = 0; s < 6; s += dt) {
      game.step(dt, new Set(['Space']));
      expect(car.laneIndex).toBe(0);
    }
    // You drive off: now it pulls out and passes.
    game.car!.body.position = new V3(laneOffset(edge, true, 1), game.car!.body.position.y, -400);
    let passed = false;
    for (let s = 0; s < 20 && !passed; s += dt) {
      game.step(dt, new Set(['Space']));
      passed = car.s > stalled.s + 10;
    }
    expect(passed).toBe(true);
  });

  it('turns left without stopping when nothing is coming, and two left turns from opposite sides both go', () => {
    {
      const net = plus(Kind.Residential, 7);
      const { game, t } = quiet(net);
      const left = t.addCar(net.edges[2], true, 120, 'cautious');
      left.next = outAlong(net, 3);
      left.speed = 8;
      let slowest = Infinity;
      for (let s = 0; s < 20 && left.edge === net.edges[2]; s += dt) {
        game.step(dt, new Set());
        slowest = Math.min(slowest, left.speed);
      }
      expect(left.edge).toBe(net.edges[3]);
      expect(slowest).toBeGreaterThan(3.5);
    }
    {
      const net = plus(Kind.Residential, 7);
      const { game, t } = quiet(net);
      const a = t.addCar(net.edges[2], true, 160, 'cautious');
      a.next = outAlong(net, 3);
      const b = t.addCar(net.edges[0], true, 160, 'cautious');
      b.next = outAlong(net, 1);
      a.speed = b.speed = 6;
      for (let s = 0; s < 15 && (a.edge === net.edges[2] || b.edge === net.edges[0]); s += dt) game.step(dt, new Set());
      expect(a.edge).toBe(net.edges[3]);
      expect(b.edge).toBe(net.edges[1]);
    }
  });

  it('respawns a car at a one-way dead end instead of driving it backward', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -100 },
      { x: 0, z: -400 },
      { x: 0, z: -700 },
    ];
    const edges = [
      buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 7, { oneway: true }),
      buildEdge(1, 2, 3, [nodes[2], nodes[3]], Kind.Residential, 7),
    ];
    const { game, t } = quiet({ nodes, edges });
    // The only respawn spots are on the second street.
    Object.assign(game.walker, { x: 0, z: -720 });
    t.respawn.cars = [250, 600];
    const car = t.addCar(edges[0], true, 60, 'cautious');
    car.speed = 8;
    let last = car.s;
    for (let s = 0; s < 20 && car.edge === edges[0]; s += dt) {
      game.step(dt, new Set());
      if (car.edge !== edges[0]) break;
      expect(car.forward).toBe(true);
      expect(car.s).toBeGreaterThanOrEqual(last - 1e-9);
      last = car.s;
    }
    expect(car.edge).toBe(edges[1]);
  });
});

describe('wrecks', () => {
  /** A car shot up (or burnt out, or flattened) where it stands: it never moves again. */
  const wreck = (car: { disabled: boolean; stunned: number; speed: number }) => Object.assign(car, { disabled: true, stunned: Infinity, speed: 0 });

  // With one lane each way nothing could pass, and the queue stood until you were 900 m off.
  it('are steered round on a two-way street once the driver has waited 2 s', () => {
    const { game, t } = quiet(street());
    const dead = t.addCar(t.network.edges[0], true, 150, 'cautious');
    wreck(dead);
    const car = t.addCar(t.network.edges[0], true, 130, 'cautious');
    let closest = Infinity;
    for (let s = 0; s < 30; s += dt) {
      game.step(dt, new Set());
      if (Math.abs(car.z - dead.z) < (car.length + dead.length) / 2) closest = Math.min(closest, Math.abs(car.x - dead.x) - (car.width + dead.width) / 2);
    }
    expect(car.s).toBeGreaterThan(dead.s + 15);
    expect(closest).toBeGreaterThan(0.1);
    // And back in its lane afterwards.
    expect(Math.abs(car.avoid)).toBeLessThan(0.2);
  });

  it('in the middle of a junction don\'t freeze the other roads turning the same way', () => {
    const net = plus(Kind.Residential, 7);
    const { game, t } = quiet(net);
    // One car turns from the south arm onto the east arm, and dies halfway round.
    const dead = t.addCar(net.edges[2], true, 196, 'cautious');
    dead.next = outAlong(net, 1);
    for (let s = 0; s < 20 && !(dead.turn && dead.turn.progress > dead.turn.length / 2); s += dt) game.step(dt, new Set());
    expect(dead.turn).toBeTruthy();
    wreck(dead);
    // Another comes down from the north to turn the same way.
    const car = t.addCar(net.edges[0], true, 150, 'cautious');
    car.next = outAlong(net, 1);
    for (let s = 0; s < 40 && car.edge !== net.edges[1]; s += dt) game.step(dt, new Set());
    expect(car.edge).toBe(net.edges[1]);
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
    // Enough people that the share isn't at the mercy of the draw (about 100 adults left it 2 sd out).
    const { game, t } = traffic(grid(7, 150), 0, 400, 11);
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

  it("cross a bridge on its sidewalk, on the deck at the curb's height (specs/03-mill-valley-map.md#bridge-decks)", () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -300 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Residential, 6.5, { deck: [40, 40] });
    fitDecks([edge], () => 0);
    const { game, t } = traffic({ nodes, edges: [edge] }, 0);
    for (let k = 0; k < 12; k++) t.addPerson(edge, k % 2 === 0, 20 + k * 20);
    hold(game, [], 5);
    for (const p of t.people) {
      expect(Math.abs(Math.abs(p.side) - sidewalkOffset(edge)!)).toBeLessThan(0.05);
      expect(Math.abs(p.side) + 0.3).toBeLessThan(deckHalf(edge));
      expect(p.y - p.lift).toBeCloseTo(40 + bridgeRules.curb, 2);
    }
  });

  it('keep their dogs inside a bridge railing', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -300 },
    ];
    const edge = buildEdge(0, 0, 1, nodes, Kind.Residential, 6.5, { deck: [40, 40] });
    fitDecks([edge], () => 0);
    const { game, t } = traffic({ nodes, edges: [edge] }, 0, 0, 5);
    const owners = [];
    for (let k = 0; t.people.length < 40 && k < 400; k++) {
      const p = t.addPerson(edge, k % 2 === 0, 20 + (k % 12) * 20);
      if (p.dog) owners.push(p);
    }
    expect(owners.length).toBeGreaterThan(3);
    for (let s = 0; s < 20; s += dt) {
      game.step(dt, new Set());
      for (const p of owners) expect(Math.abs(p.dog!.x)).toBeLessThan(deckHalf(edge));
    }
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

describe('cars hitting people', () => {
  /** You in the sedan at z = 0, facing a person on a footway; each test drives it north at its own speed. */
  function drive(towardCar: boolean, react?: number) {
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
    // Walking toward the car (facing it), or away from it (their back to it), 60 m up the path.
    const person = t.addPerson(footway.edges[0], !towardCar, towardCar ? 340 : 20);
    person.side = person.baseSide = 0;
    if (react !== undefined) person.react = react;
    const offenses: string[] = [];
    game.offense = (what) => void offenses.push(what);
    Object.assign(game.walker, { x: 20, z: 0 });
    game.mode = 'sedan';
    const car = game.car!;
    car.body.wake();
    return { game, t, person, car, offenses };
  }

  it('dodge a car they see coming at them', () => {
    const { game, t, person, car } = drive(true);
    let passed = false;
    for (let s = 0; s < 8 && !passed; s += dt) {
      car.body.velocity = new V3(0, car.body.velocity.y, -10);
      game.step(dt, new Set());
      passed = game.active.z < person.z - 3;
    }
    expect(passed).toBe(true);
    expect(person.doll).toBeNull();
    expect(t.cries.some((c) => c.what === 'hurt')).toBe(false);
  });

  it('get knocked flying by a fast car from behind, which loses a little speed', () => {
    const { game, t, person, car, offenses } = drive(false, 0.5);
    let after = 20;
    for (let s = 0; s < 6 && !person.doll; s += dt) {
      car.body.velocity = new V3(0, car.body.velocity.y, -20);
      game.step(dt, new Set());
      after = -car.body.velocity.z;
    }
    expect(person.doll).not.toBeNull();
    expect(person.down).toBeGreaterThan(0);
    expect(after).toBeLessThan(19.6);
    expect(t.cries.filter((c) => c.what === 'hurt' && c.id === person.id)).toHaveLength(1);
    expect(offenses).toEqual(['person']);
    expect(game.impact).toBeGreaterThan(5);
    // Flung ahead of the car and up off the path.
    hold(game, [], 0.3);
    expect(person.doll!.center.y).toBeGreaterThan(0.5);
  });

  it('get shoved aside, not knocked over, by a car creeping into them', () => {
    const { game, t, person, car } = drive(true);
    let closest = Infinity;
    for (let s = 0; s < 40 && game.active.z > person.z - 3; s += dt) {
      car.body.velocity = new V3(0, car.body.velocity.y, -2);
      game.step(dt, new Set());
      if (Math.abs(game.active.z - person.z) < 2) closest = Math.min(closest, Math.abs(person.x - game.active.x));
    }
    expect(person.doll).toBeNull();
    expect(t.cries.some((c) => c.what === 'hurt')).toBe(false);
    expect(closest).toBeGreaterThan(1.2);
  });

  it('get knocked over by an NPC car too, whose driver stops; no offense', () => {
    const { game, t } = traffic(street(), 0);
    const offenses: string[] = [];
    game.offense = (what) => void offenses.push(what);
    const car = t.addCar(t.network.edges[0], true, 100);
    const person = t.addPerson(t.network.edges[0], true, 100 + car.length / 2 + 1.5);
    person.pace = 0;
    person.side = person.baseSide = car.lane;
    for (let s = 0; s < 3 && !person.doll; s += dt) {
      car.speed = 8;
      game.step(dt, new Set());
    }
    expect(person.doll).not.toBeNull();
    expect(car.stunned).toBeGreaterThan(0);
    expect(offenses).toEqual([]);
  });

  it('get up where the doll came to rest, then head back to their path', () => {
    const { game, t } = traffic(grid(4, 100), 0, 20);
    t.spawnAll(game.active, 0, 300);
    const p = t.people.find((q) => !q.cycle && Math.hypot(q.x - game.active.x, q.z - game.active.z) < 140)!;
    t.knock(p, new V3(6, 0, 0));
    let rest: V3 | null = null;
    for (let s = 0; s < 15 && p.doll; s += dt) {
      game.step(dt, new Set());
      if (p.doll?.settled && !rest) rest = p.doll.center;
    }
    expect(p.doll).toBeNull();
    expect(rest).not.toBeNull();
    expect(Math.hypot(p.x - rest!.x, p.z - rest!.z)).toBeLessThan(1);
    const off = Math.hypot(p.push.x, p.push.z);
    hold(game, [], 12);
    expect(Math.hypot(p.push.x, p.push.z)).toBeLessThan(off);
  });

  it('keep at most eight dolls tumbling at once', () => {
    const { game, t } = traffic(grid(4, 100), 0, 24);
    t.spawnAll(game.active, 0, 140);
    const knocked = t.people.slice(0, 12);
    for (const p of knocked) t.knock(p, new V3(8, 2, 0));
    expect(t.people.filter((p) => p.doll && !p.doll.settled).length).toBeLessThanOrEqual(8);
    expect(knocked.every((p) => p.doll)).toBe(true);
  });
});

describe('crowds gathering (specs/48-seasons.md#people-around-them)', () => {
  const footway = (): RoadNetwork => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -400 },
    ];
    return { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Footway, 2)] };
  };
  const crowd = (open: boolean) => {
    const game = testGame({}, []);
    game.resume();
    const net = footway();
    const spot = { x: 12, z: -200, yaw: Math.PI / 2, stand: true };
    const t = new Traffic(net, game.world, { cars: 0, people: 0, seed: 3, festive: { spots: [spot], places: [{ x: 12, z: -200 }], open: () => open } });
    game.npcs = t;
    const people = [t.addPerson(net.edges[0], true, 170), t.addPerson(net.edges[0], true, 175)];
    Object.assign(game.walker, { x: 30, z: -190 });
    return { game, t, people, spot };
  };

  it('walk over to stand round the tree when the crowd is on, and stay standing (not sitting)', () => {
    const { game, t, people, spot } = crowd(true);
    hold(game, [], 30);
    const there = people.filter((p) => p.bench && t.benches[p.bench.index].stand && p.bench.phase === 'sit');
    expect(there.length).toBeGreaterThanOrEqual(1);
    for (const p of there) expect(Math.hypot(p.x - spot.x, p.z - spot.z)).toBeLessThan(1);
  });

  it('pass by when it isn’t', () => {
    const { game, people } = crowd(false);
    hold(game, [], 30);
    expect(people.every((p) => !p.bench)).toBe(true);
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
    // Stepped 3 m aside already, not drifting there over the first steps (in the line of aim).
    aside.side += 3;
    aside.x += 3;
    const far = t.addPerson(net.edges[0], true, 80);
    // All on foot: a cyclist is never held up, so a bystander on a bike would prove nothing.
    for (const p of [target, aside, far]) p.cycle = null;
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

describe('a town for several players', () => {
  it('fills the town around two players far apart, with half again as many', () => {
    const game = testGame({}, []);
    game.resume();
    const t = new Traffic(grid(30, 120), game.world, { cars: 16, people: 24, seed: 5 });
    Object.assign(game.walker, { x: -1500, z: 0 });
    const other = otherPlayer('leo', 1500, 0);
    t.spawnAll(game.active, 250, 800);
    stepTown(game, t, [other.player], 30);
    expect(t.cars).toHaveLength(24);
    expect(t.people).toHaveLength(36);
    for (const p of [game.active, other.player]) {
      expect(t.cars.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) < 900).length).toBeGreaterThan(5);
      expect(t.people.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 420).length).toBeGreaterThan(5);
    }
    // Nothing is left near neither.
    for (const c of t.cars) expect(Math.min(Math.hypot(c.x + 1500, c.z), Math.hypot(c.x - 1500, c.z))).toBeLessThan(900);
  });

  it('stops a car for another player standing in its lane', () => {
    const game = testGame({}, []);
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 1 });
    Object.assign(game.walker, { x: 300, z: -300 });
    const other = otherPlayer('leo', 1.75, -150);
    const car = t.addCar(t.network.edges[0], true, 20, 'cautious');
    stepTown(game, t, [other.player], 25);
    expect(car.speed).toBeLessThan(0.1);
    expect(-car.z - car.length / 2).toBeLessThan(150);
  });

  it('counts running someone over against the player driving, not anyone else', () => {
    const game = testGame({}, []);
    game.resume();
    const footway: RoadNetwork = {
      nodes: [
        { x: 0, z: -40 },
        { x: 0, z: -400 },
      ],
      edges: [buildEdge(0, 0, 1, [{ x: 0, z: -40 }, { x: 0, z: -400 }], Kind.Footway, 2)],
    };
    const t = new Traffic(footway, game.world, { cars: 0, people: 0, seed: 3 });
    const person = t.addPerson(footway.edges[0], true, 20);
    person.side = person.baseSide = 0;
    person.react = 0.5;
    const mine: string[] = [];
    game.offense = (what) => void mine.push(what);
    Object.assign(game.walker, { x: 20, z: 0 });
    // Leo's car, coming up the path from behind at 20 m/s.
    let z = 0;
    const circles = () => [-1.4, 0, 1.4].map((dz) => ({ x: 0, z: z + dz, radius: 0.9, y0: 0.2, y1: 1.5 }));
    const v = new V3(0, 0, -20);
    const car = { circles: circles(), position: new V3(0, 0.6, z), forward: new V3(0, 0, -1), right: new V3(1, 0, 0), velocity: v, speed: 20, sleeping: false, width: 1.8, body: null, driver: null };
    const leo = otherPlayer('leo', 0, z, car);
    stepTown(game, t, [leo.player], 6, () => {
      if (person.doll) return;
      z -= 20 * dt;
      Object.assign(car, { circles: circles(), position: new V3(0, 0.6, z) });
      Object.assign(leo.player, { z });
    });
    expect(person.doll).not.toBeNull();
    expect(leo.log).toContain('offense person');
    expect(leo.log).toContain('thump');
    expect(mine).toEqual([]);
  });
});

describe('pulling over for sirens', () => {
  /** An NPC car going north at 10 m/s at z = -200, and a police cruiser behind it at z = -150 (lights on or off). */
  function setup(siren: boolean) {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -900 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 7)] };
    const game = testGame({}, [{ id: 'cruiser', model: 'police', x: 1.6, z: -150, yaw: 0 }]);
    game.resume();
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 3 });
    game.npcs = t;
    const car = t.addCar(network.edges[0], true, 200, 'cautious');
    car.speed = 10;
    Object.assign(game.walker, game.entryPoint('cruiser', -1));
    game.interact();
    if (siren) game.toggleSiren();
    return { game, t, car };
  }
  /** Drives the cruiser at 12 m/s for `seconds`. */
  const chase = (game: ReturnType<typeof testGame>, seconds: number) => {
    for (let s = 0; s < seconds; s += dt) {
      const b = game.car!.body;
      b.velocity = b.forward.scale(12);
      game.step(dt, new Set());
    }
  };

  it('a car ahead slows to a stop at the right edge while a siren comes up behind, then drives on once it has passed', () => {
    const { game, car } = setup(true);
    chase(game, 3);
    expect(car.speed).toBeLessThan(1.5);
    expect(car.avoid).toBeGreaterThan(0.8);
    // The cruiser goes by and on up the road.
    game.car!.place(game.world, 1.6, car.z - 80, 0);
    for (let s = 0; s < 5; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeGreaterThan(5);
    expect(car.avoid).toBeLessThan(0.4);
  });

  it('pays no heed to a cruiser without its lights on', () => {
    const { game, car } = setup(false);
    chase(game, 3);
    expect(car.speed).toBeGreaterThan(7);
    expect(car.avoid).toBeLessThan(0.2);
  });

  it('pulls over for a police car of the town’s own with its siren on, too', () => {
    const { game, t, car } = setup(false);
    game.interact();
    Object.assign(game.walker, { x: 300, z: 300 });
    const cop = t.addCar(t.network.edges[0], true, 150, 'cautious');
    cop.style = 'police';
    cop.siren = true;
    cop.speed = 14;
    for (let s = 0; s < 3; s += dt) game.step(dt, new Set());
    expect(car.avoid).toBeGreaterThan(0.8);
  });

  /** One of the town's cruisers, lights on, at `s` along `edge`. */
  const cruiser = (t: Traffic, edge: RoadNetwork['edges'][number], forward: boolean, s: number) => {
    const cop = t.addCar(edge, forward, s, 'cautious');
    cop.style = 'police';
    cop.siren = true;
    cop.speed = 14;
    return cop;
  };

  // Cars a block away on a parallel street pulled over for a siren they'd never meet.
  it('pays no heed to a siren on a parallel street', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -900 },
      { x: 60, z: 0 },
      { x: 60, z: -900 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 7), buildEdge(1, 2, 3, [nodes[2], nodes[3]], Kind.Residential, 7)] };
    const { game, t } = quiet(network);
    const car = t.addCar(network.edges[0], true, 200, 'cautious');
    car.speed = 10;
    cruiser(t, network.edges[1], true, 185);
    for (let s = 0; s < 3; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeGreaterThan(7);
    expect(car.avoid).toBeLessThan(0.2);
  });

  // Cross traffic at the junction ahead drove on into the cruiser's path.
  it('stops short of the junction ahead while a siren comes up to it along the cross street, then drives on', () => {
    const net = plus(Kind.Residential, 7);
    const { game, t } = quiet(net);
    // Eastbound on the west arm, 45 m from the middle; the cruiser northbound on the south arm, 70 m out.
    const car = t.addCar(net.edges[3], true, 155, 'cautious');
    car.next = outAlong(net, 1);
    car.speed = 10;
    const cop = cruiser(t, net.edges[2], true, 130);
    cop.next = outAlong(net, 0);
    let entered = false;
    for (let s = 0; s < 3; s += dt) {
      game.step(dt, new Set());
      if (car.edge !== net.edges[3] || Math.hypot(car.x, car.z) < 6) entered = true;
    }
    expect(entered).toBe(false);
    expect(car.speed).toBeLessThan(1.5);
    // Once it's gone through, on it goes.
    t.removeCar(cop.id);
    for (let s = 0; s < 12 && car.edge === net.edges[3]; s += dt) game.step(dt, new Set());
    expect(car.edge).toBe(net.edges[1]);
  });
});

describe('emergency stops and crashes', () => {
  it('stamps on the brakes for someone stepping out close ahead, harder than its usual stop, and stops short', () => {
    const { game, t } = traffic(street(Kind.Primary), 0);
    const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
    car.speed = 14;
    for (let s = 0; s < 0.2; s += dt) game.step(dt, new Set());
    car.speed = 14;
    // You step into the lane 14 m ahead of its nose.
    const ahead = t.pointAt(t.network.edges[0], true, car.s + car.length / 2 + 14, car.lane);
    Object.assign(game.walker, { x: ahead.x, z: ahead.z, y: 0 });
    const before = car.speed;
    for (let s = 0; s < 0.5; s += dt) game.step(dt, new Set());
    expect(before - car.speed).toBeGreaterThan(4.5);
    expect(car.emergency).toBeGreaterThan(0);
    for (let s = 0; s < 3; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeLessThan(0.1);
    expect(Math.hypot(car.x - ahead.x, car.z - ahead.z)).toBeGreaterThan(car.length / 2 + 0.4);
  });

  it('slows to a crawl past a crash nearby and honks, then carries on', () => {
    const { game, t } = traffic(street(), 0);
    const car = t.addCar(t.network.edges[0], true, 100, 'cautious');
    car.speed = 10;
    Object.assign(game.walker, { x: 300, z: 300 });
    const at = t.pointAt(t.network.edges[0], true, 130, car.lane);
    t.crashed(at.x + 8, at.z, 15);
    for (let s = 0; s < 2; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeLessThan(3.5);
    expect(t.honks.some((h) => h.car === car.id)).toBe(true);
    for (let s = 0; s < 6; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeGreaterThan(5);
    // Far away, nothing changes.
    const far = t.addCar(t.network.edges[0], true, 400, 'cautious');
    far.speed = 10;
    t.crashed(at.x, at.z, 15);
    for (let s = 0; s < 1; s += dt) game.step(dt, new Set());
    expect(far.speed).toBeGreaterThan(8);
  });
});

describe('buses', () => {
  /** A long tertiary road north from z = 0 to z = -2000, with a school beside it at z = -900. */
  function route(options: { buses?: number; schoolBus?: boolean } = {}) {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -2000 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Tertiary, 8)] };
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 300, z: 300 });
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 5, schools: [{ x: 25, z: -900 }], ...options });
    game.npcs = t;
    return { game, t, edge: network.edges[0] };
  }

  it('are driven carefully: a bus driver is never reckless or bold, whatever was asked for', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -2000 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Tertiary, 10)] };
    const game = testGame({}, []);
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 3, buses: 2, schoolBus: true });
    const cars = [100, 400, 700, 1000].map((s) => t.addCar(network.edges[0], true, s, 'reckless'));
    const buses = cars.filter((c) => c.style === 'bus' || c.style === 'schoolBus');
    expect(buses.length).toBe(3);
    for (const b of buses) expect(b.temper).toBe('cautious');
    expect(cars.find((c) => !buses.includes(c))!.temper).toBe('reckless');
  });

  it('are drawn from the town’s traffic only when asked for: up to the number of buses on the big roads, and one school bus', () => {
    const plain = route();
    expect(plain.t.addCar(plain.edge, true, 100).style).not.toBe('bus');
    const { t, edge } = route({ buses: 2, schoolBus: true });
    const styles = [100, 300, 500, 700].map((s) => t.addCar(edge, true, s).style);
    expect(styles.filter((s) => s === 'bus').length).toBe(2);
    expect(styles.filter((s) => s === 'schoolBus').length).toBe(1);
    // Bus stops along the big road every 400 m or so, on both sides; a school stop by the school.
    expect(t.busStops.filter((s) => !s.school).length).toBeGreaterThanOrEqual(8);
    expect(t.busStops.filter((s) => s.school).length).toBe(2);
  });

  it('a bus pulls in and waits at its stop, then drives on', () => {
    const { game, t, edge } = route({ buses: 1 });
    const bus = t.addCar(edge, true, 20);
    expect(bus.style).toBe('bus');
    const stop = t.busStops.filter((s) => !s.school && s.forward).sort((a, b) => a.s - b.s)[0];
    bus.s = stop.s - 60;
    bus.speed = 10;
    let waited = 0;
    for (let s = 0; s < 30 && bus.s < stop.s + 20; s += dt) {
      game.step(dt, new Set());
      if (bus.speed < 0.1) waited += dt;
    }
    expect(waited).toBeGreaterThan(busRules.dwell - 0.5);
    expect(Math.abs(bus.s + bus.length / 2 - stop.s) < 6 || bus.s > stop.s).toBe(true);
    expect(bus.speed).toBeGreaterThan(2);
  });

  it('the school bus stops at the school with its red lights flashing, and traffic both ways stops for it', () => {
    const { game, t, edge } = route({ schoolBus: true });
    const bus = t.addCar(edge, true, 20);
    expect(bus.style).toBe('schoolBus');
    const stop = t.busStops.find((s) => s.school && s.forward)!;
    // You're by the school, watching.
    Object.assign(game.walker, { x: 40, z: -880 });
    bus.s = stop.s - 40;
    bus.speed = 8;
    const behind = t.addCar(edge, true, stop.s - 90);
    behind.speed = 10;
    let flashing = false;
    for (let s = 0; s < 12; s += dt) {
      game.step(dt, new Set());
      if (bus.siren && bus.speed < 0.1) flashing = true;
    }
    expect(flashing).toBe(true);
    expect(behind.speed).toBeLessThan(1);
    for (let s = 0; s < 15; s += dt) game.step(dt, new Set());
    expect(bus.siren).toBe(false);
    expect(bus.speed).toBeGreaterThan(2);
  });
});

describe('parking and pulling out', () => {
  /** A long street north with three cars on it, and you standing by it. */
  function town() {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -1500 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 15, z: -300 });
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 9 });
    game.npcs = t;
    for (const s of [100, 900, 1300]) t.addCar(network.edges[0], true, s, 'cautious');
    return { game, t, edge: network.edges[0] };
  }

  it('a parked car pulls out from the curb into its lane and drives off, one of the town’s cars come to life', () => {
    const { game, t } = town();
    const count = t.cars.length;
    // Parked at the curb on the right going north, at z = -400.
    const car = t.pullOut({ x: 4.8, z: -400, yaw: 0 }, 'wagon', 0x2f5f9e)!;
    expect(car).not.toBeNull();
    expect(t.cars.length).toBe(count);
    expect(car.style).toBe('wagon');
    expect(car.paint).toBe(0x2f5f9e);
    expect(car.forward).toBe(true);
    expect(car.speed).toBe(0);
    expect(Math.hypot(car.x - 4.8, car.z + 400)).toBeLessThan(1.5);
    for (let s = 0; s < 6; s += dt) game.step(dt, new Set());
    expect(car.speed).toBeGreaterThan(3);
    expect(Math.abs(car.avoid)).toBeLessThan(0.5);
  });

  it('a passing car pulls into an empty spot ahead, stops there, and is gone to park', () => {
    const { game, t, edge } = town();
    const spot = { id: 77, edge, forward: true, s: 300, x: 4.8, z: -300 };
    t.vacancies = (e, forward) => (e === edge && forward ? [spot] : []);
    t.parkingChance = 1;
    const car = t.cars[0];
    // A car (motorcycles don't take these spots).
    car.style = 'sedan';
    car.speed = 9;
    let arrived: { car: number; id: number; style: string; paint: number } | null = null;
    for (let s = 0; s < 40 && !arrived; s += dt) {
      game.step(dt, new Set());
      arrived = t.arrivals.shift() ?? null;
    }
    expect(arrived).toEqual({ car: car.id, id: 77, style: car.style, paint: car.paint });
    expect(car.stranded).toBe(true);
  });
});

describe('townspeople going places', () => {
  /** A 6 × 6 grid of streets 100 m apart, with one person on foot. */
  function town(destinations?: Point[]) {
    const network = grid(6, 100);
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 0, z: 0 });
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 11, destinations });
    game.npcs = t;
    const p = t.addPerson(network.edges[0], true, 10);
    p.cycle = null;
    return { game, t, p };
  }

  it('head for somewhere in town, getting there, then on to the next place after a look around', () => {
    // Two blocks over and two up from where they start, at the grid's corner.
    const goal = { x: -50, z: -50 };
    const { game, t, p } = town([goal, { x: 250, z: 250 }]);
    p.dest = goal;
    const start = Math.hypot(p.x - goal.x, p.z - goal.z);
    let closest = start,
      arrived = false;
    for (let s = 0; s < 500 && !arrived; s += 0.05) {
      hold(game, [], 0.05);
      closest = Math.min(closest, Math.hypot(p.x - goal.x, p.z - goal.z));
      if (p.dest !== goal) arrived = true;
    }
    expect(closest).toBeLessThan(pedestrianRules.arrive + 5);
    expect(arrived).toBe(true);
    expect(t.people[0].dest).not.toBeNull();
  });

  it('wait at the curb for a car coming before crossing the street, then cross', () => {
    const { game, t, p } = town();
    // At a corner, about to cross the street to the other side.
    // A car just setting off up the cross street from this corner.
    const crossing = t.addCar(t.network.edges[1], true, 6, 'cautious');
    crossing.speed = 8;
    p.crossing = true;
    p.baseSide = -p.side;
    p.s = 0.2;
    const side = p.side;
    hold(game, [], 0.5);
    // Held at the curb, not stepping out.
    expect(p.speed).toBe(0);
    expect(p.side).toBe(side);
    // Away down the road: they go.
    crossing.stunned = 1e9;
    Object.assign(crossing, { x: p.x + 300, z: p.z + 300 });
    t.rebuildBoxes();
    hold(game, [], 1);
    expect(p.speed).toBeGreaterThan(0.8);
    expect(p.crossing).toBe(false);
  });
});

describe('townspeople walking on', () => {
  // On a new edge they started at s = 0 with their old sidewalk offset in the new edge's frame:
  // a 7 m jump at a right-angle corner, and across the street at a dead end.
  it('never jump at a corner or turning back at a dead end', () => {
    for (const network of [grid(3, 100), street()]) {
      const { game, t } = traffic(network, 0, 1);
      const p = t.addPerson(network.edges[0], true, network.edges[0].length - 6);
      t.people.splice(0, t.people.length, p);
      // Near enough that they're never sent back to traffic elsewhere.
      Object.assign(game.walker, { x: p.x + 40, z: p.z });
      Object.assign(p, { dog: null, cycle: null, dest: null });
      let x = p.x,
        z = p.z,
        worst = 0,
        turns = 0;
      const edge = () => `${p.edge.index}${p.forward}`;
      let was = edge();
      for (let s = 0; s < 60; s += dt) {
        game.step(dt, new Set());
        if (!p.doll && p.down <= 0) worst = Math.max(worst, Math.hypot(p.x - x, p.z - z));
        if (edge() !== was) turns++;
        was = edge();
        x = p.x;
        z = p.z;
      }
      expect(turns).toBeGreaterThan(0);
      // Walking (about 1.4 m/s) plus easing over to the new sidewalk (2.5 m/s), a step at a time.
      expect(worst).toBeLessThan(0.1);
    }
  });
});

describe('townspeople at a busy curb', () => {
  it('give up crossing after a while and stay on their side', () => {
    const network = grid(3, 100);
    const game = testGame({}, []);
    game.resume();
    Object.assign(game.walker, { x: 0, z: 0 });
    const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 11 });
    game.npcs = t;
    const p = t.addPerson(network.edges[0], true, 10);
    p.cycle = null;
    const side = p.baseSide;
    p.baseSide = -side;
    p.crossing = true;
    // Cars that keep passing right by them, along their street.
    const car = t.addCar(network.edges[0], true, 2, 'cautious');
    for (let s = 0; s < pedestrianRules.patience + 2; s += dt) {
      Object.assign(car, { s: 4, speed: 8 });
      game.step(dt, new Set());
    }
    expect(p.crossing).toBe(false);
    expect(p.baseSide).toBe(side);
  });
});

// Traffic in winter (specs/48-seasons.md#traffic-and-townspeople).
describe('traffic on a snowy road', () => {
  /** Drives one car up the street behind a stopped one, on packed snow or not: its top speed and where it stops. */
  function drive(snowy: boolean) {
    const game = new Simulation(flatWorld(snowy ? { snow: { condition: 'packed', depth: 0.05 } } : {}), testLayout([]));
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 7 });
    game.npcs = t;
    const front = t.addCar(t.network.edges[0], true, 400);
    front.stunned = 1e9;
    const car = t.addCar(t.network.edges[0], true, 20);
    let top = 0;
    for (let s = 0; s < 60; s += dt) {
      game.step(dt, new Set());
      top = Math.max(top, car.speed);
    }
    return { top, gap: front.s - car.s - (front.length + car.length) / 2 };
  }

  it('drives at most 70% as fast on packed snow and stops at least 1.5 times as far back', () => {
    const dry = drive(false),
      snow = drive(true);
    expect(snow.top).toBeLessThanOrEqual(dry.top * winterTraffic.speed + 0.05);
    expect(snow.gap).toBeGreaterThanOrEqual(dry.gap * 1.5);
  });

  /** Drives one car up the street toward the dead end on `condition`, where it turns round: its hardest braking, and its speed 30 m before the end and turning. */
  function approach(condition: 'ice' | 'packed' | null) {
    const game = new Simulation(flatWorld(condition ? { snow: { condition, depth: 0.02 } } : {}), testLayout([]));
    game.resume();
    const t = new Traffic(street(), game.world, { cars: 0, people: 0, seed: 7 });
    game.npcs = t;
    const car = t.addCar(t.network.edges[0], true, 300);
    let hardest = 0,
      before = Infinity,
      last = car.speed;
    let turning = Infinity;
    // Until it has turned round at the end.
    for (let s = 0; s < 120 && car.forward; s += dt) {
      game.step(dt, new Set());
      hardest = Math.max(hardest, (last - car.speed) / dt);
      last = car.speed;
      const left = car.edge.length - car.s;
      if (before === Infinity && left < 30) before = car.speed;
      turning = Math.min(turning, car.speed);
    }
    return { hardest, before, turning };
  }

  it('brakes no harder than the condition’s grip allows, slowing for the end of the road sooner', () => {
    const dry = approach(null),
      packed = approach('packed'),
      ice = approach('ice');
    for (const [r, condition] of [[packed, 'packed'], [ice, 'ice']] as const) {
      expect(r.hardest, condition).toBeLessThanOrEqual(trafficBraking(snowGrip[condition].standard).brake + 0.01);
    }
    expect(ice.before).toBeLessThan(packed.before);
    expect(packed.before).toBeLessThan(dry.before);
    // And turns round slower.
    expect(ice.turning).toBeLessThan(dry.turning - 1);
  });

  it('takes a junction slower on ice than on a dry road', () => {
    const dry = trafficBraking(1),
      ice = trafficBraking(snowGrip.ice.standard);
    expect(ice.turn(1.5)).toBeLessThan(dry.turn(1.5));
    expect(ice.turn(1.5)).toBeLessThan(4);
    // A dry road's turns are as they were: no slower than 5 m/s round a sharp corner.
    expect(dry.turn(1.5)).toBe(5);
    expect(dry.turn(0.8)).toBe(7);
    expect(dry.plan).toBe(3);
    expect(dry.brake).toBe(reactionRules.brake);
    expect(dry.hard).toBe(reactionRules.hard);
  });
});

describe('an evening that closes streets (specs/52-autumn.md#r4--halloween-night)', () => {
  it('keeps cars off closed streets, doubles walkers where it asks, and adds spots after the benches', () => {
    // The middle row of a grid closed, as Halloween closes a neighborhood's streets.
    const network = grid(5, 120);
    const closed = new Set(network.edges.filter((e) => e.points[0].z === 0 && e.points[e.points.length - 1].z === 0));
    expect(closed.size).toBe(4);
    const { game, t } = traffic(network, 30, 20);
    let busy = 1;
    const evening: TrafficEvening = {
      closed: (e) => closed.has(e),
      step: () => {},
      walk: () => false,
      destination: () => undefined,
      people: () => busy,
      dress: () => {},
    };
    t.evening = evening;
    const before = t.benches.length;
    expect(t.addSpots([{ x: 0, z: 10, yaw: 0, stand: true, kind: 'door' }])).toBe(before);
    expect(t.benches.length).toBe(before + 1);
    // Cars already on them are sent elsewhere once nobody's near; none turns onto them.
    game.walker.x = 0;
    game.walker.z = 330;
    t.spawnAll(game.active, 0, 900);
    let on = 0;
    for (let s = 0; s < 60; s += dt) {
      game.step(dt, new Set());
      if (s > 2) for (const car of t.cars) if (closed.has(car.edge)) on++;
    }
    expect(on).toBe(0);
    expect(t.cars.length).toBeGreaterThan(10);
    // Twice the walkers wanted where the evening asks.
    game.walker.x = 0;
    game.walker.z = 0;
    for (let s = 0; s < 30; s += dt) game.step(dt, new Set());
    const plain = t.people.length;
    busy = 2;
    for (let s = 0; s < 60; s += dt) game.step(dt, new Set());
    expect(t.people.length).toBeGreaterThan(plain * 1.5);
  });
});
