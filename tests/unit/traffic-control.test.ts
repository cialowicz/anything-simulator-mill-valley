import { describe, expect, it } from 'vitest';
import { buildEdge, Kind, type Edge, type Point } from '../../src/world/map';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { TrafficControl, cycle } from '../../src/gameplay/traffic-control';
import { dt, testGame } from './helpers';

/** A plus-shaped crossing at the origin with arms `arm` meters long. */
function crossing(kinds: { ns: Kind; ew: Kind } = { ns: Kind.Tertiary, ew: Kind.Tertiary }, arm = 300): RoadNetwork {
  const nodes: Point[] = [
    { x: 0, z: 0 },
    { x: 0, z: -arm },
    { x: arm, z: 0 },
    { x: 0, z: arm },
    { x: -arm, z: 0 },
  ];
  const edges: Edge[] = [1, 2, 3, 4].map((n, i) => buildEdge(i, n, 0, [nodes[n], nodes[0]], n % 2 ? kinds.ns : kinds.ew, 8));
  return { nodes, edges };
}

/** Edge `i` of the crossing arrives at the center travelling forward (from its outer node). */
function setup(network: RoadNetwork, control: TrafficControl) {
  const game = testGame({}, []);
  game.resume();
  Object.assign(game.walker, { x: 1000, z: 1000 });
  const t = new Traffic(network, game.world, { cars: 0, people: 0, seed: 3 });
  t.control = control;
  game.npcs = t;
  return { game, t };
}

describe('placing controls', () => {
  it('fills gaps: a residential street meeting a tertiary road gets stops only on the residential side', () => {
    const net = crossing({ ns: Kind.Tertiary, ew: Kind.Residential });
    const c = new TrafficControl(net);
    const stops = c.approaches.filter((a) => a.kind === 'stop').map((a) => a.edge.kind);
    expect(stops.length).toBe(2);
    expect(stops.every((k) => k === Kind.Residential)).toBe(true);
    // Two equal roads with no map data: no controls.
    expect(new TrafficControl(crossing()).approaches.length).toBe(0);
  });

  it('puts opposite approaches on one axis and crossing approaches on the other', () => {
    const net = crossing();
    const c = new TrafficControl(net, { signals: [0], stops: [] });
    const axis = (i: number) => c.approaches.find((a) => a.edge === net.edges[i])!.axis;
    expect(axis(0)).toBe(axis(2));
    expect(axis(1)).toBe(axis(3));
    expect(axis(0)).not.toBe(axis(1));
  });

  it('runs signal junctions 20 m apart as one intersection', () => {
    const nodes: Point[] = [
      { x: 0, z: 0 },
      { x: 20, z: 0 },
      { x: -200, z: 0 },
      { x: 220, z: 0 },
      { x: 0, z: -200 },
      { x: 20, z: 200 },
    ];
    const edges = [
      buildEdge(0, 2, 0, [nodes[2], nodes[0]], Kind.Tertiary, 8),
      buildEdge(1, 0, 1, [nodes[0], nodes[1]], Kind.Tertiary, 8),
      buildEdge(2, 1, 3, [nodes[1], nodes[3]], Kind.Tertiary, 8),
      buildEdge(3, 4, 0, [nodes[4], nodes[0]], Kind.Tertiary, 8),
      buildEdge(4, 5, 1, [nodes[5], nodes[1]], Kind.Tertiary, 8),
    ];
    const c = new TrafficControl({ nodes, edges }, { signals: [0, 1], stops: [] });
    expect(new Set(c.approaches.map((a) => a.cluster)).size).toBe(1);
  });
});

describe('the signal cycle', () => {
  it('gives each axis green, yellow and red in turn and never both green', () => {
    const net = crossing();
    const c = new TrafficControl(net, { signals: [0], stops: [] });
    c.clusters[0].offset = 0;
    const a = c.approaches.find((x) => x.axis === 0)!,
      b = c.approaches.find((x) => x.axis === 1)!;
    expect(c.light(a, 0)).toBe('green');
    expect(c.light(a, 13.9)).toBe('green');
    expect(c.light(a, 14.1)).toBe('yellow');
    expect(c.light(a, 17.1)).toBe('red');
    expect(c.light(b, 18.4)).toBe('red');
    expect(c.light(b, 18.6)).toBe('green');
    expect(cycle.total).toBe(37);
    for (let t = 0; t < 80; t += 0.1) {
      const la = c.light(a, t),
        lb = c.light(b, t);
      expect(la === 'red' || lb === 'red').toBe(true);
    }
  });
});

describe('drivers obey', () => {
  it('stops at a red light before the line and goes on green', () => {
    const net = crossing();
    const control = new TrafficControl(net, { signals: [0], stops: [] });
    const { game, t } = setup(net, control);
    control.clusters[0].offset = 0;
    // Edge 1 arrives from the east: put it on the axis that starts red.
    const approach = control.approaches.find((a) => a.edge === net.edges[1])!;
    t.time = approach.axis === 0 ? 20 : 0;
    const car = t.addCar(net.edges[1], true, 150, 'cautious');
    car.speed = 12;
    const line = control.stopLine(approach);
    let stoppedAt = Infinity;
    for (let s = 0; s < 14; s += dt) {
      game.step(dt, new Set());
      if (car.edge === net.edges[1] && car.speed < 0.1) stoppedAt = Math.min(stoppedAt, line - (car.s + car.length / 2));
    }
    expect(stoppedAt).toBeGreaterThanOrEqual(0);
    expect(stoppedAt).toBeLessThan(4);
    for (let s = 0; s < 30 && car.edge === net.edges[1]; s += dt) game.step(dt, new Set());
    expect(car.edge).not.toBe(net.edges[1]);
  });

  it('stops in time for a light at the end of a very short approach', () => {
    // A long street, then a 9 m stub into the junction, as divided roads often are in OSM.
    const nodes: Point[] = [
      { x: 0, z: 0 },
      { x: 0, z: 9 },
      { x: 0, z: 300 },
      { x: 200, z: 0 },
      { x: -200, z: 0 },
      { x: 0, z: -200 },
    ];
    const edges = [
      buildEdge(0, 2, 1, [nodes[2], nodes[1]], Kind.Secondary, 8),
      buildEdge(1, 1, 0, [nodes[1], nodes[0]], Kind.Secondary, 8),
      buildEdge(2, 3, 0, [nodes[3], nodes[0]], Kind.Secondary, 8),
      buildEdge(3, 4, 0, [nodes[4], nodes[0]], Kind.Secondary, 8),
      buildEdge(4, 5, 0, [nodes[5], nodes[0]], Kind.Secondary, 8),
    ];
    const net = { nodes, edges };
    const control = new TrafficControl(net, { signals: [0], stops: [] });
    const { game, t } = setup(net, control);
    control.clusters[0].offset = 0;
    const a = control.approach(edges[1], true)!;
    t.time = a.axis === 0 ? 17.5 : 0;
    const car = t.addCar(edges[0], true, 150, 'cautious');
    car.speed = 13;
    for (let s = 0; s < 15; s += dt) game.step(dt, new Set());
    expect(control.light(a, t.time)).toBe('red');
    expect(car.edge === edges[0] || car.edge === edges[1]).toBe(true);
    expect(car.speed).toBeLessThan(0.3);
    expect(Math.hypot(car.x, car.z)).toBeGreaterThan(6);
  });

  it('cautious drivers stop for a yellow they can stop for; reckless ones go', () => {
    for (const [temper, passes] of [
      ['cautious', false],
      ['reckless', true],
    ] as const) {
      const net = crossing();
      const control = new TrafficControl(net, { signals: [0], stops: [] });
      const { game, t } = setup(net, control);
      control.clusters[0].offset = 0;
      const approach = control.approaches.find((a) => a.edge === net.edges[1])!;
      // Yellow starts in 0.05 s.
      t.time = approach.axis === 0 ? 13.95 : 32.45;
      const line = control.stopLine(approach);
      const car = t.addCar(net.edges[1], true, line - 30 - 2.2, temper);
      car.speed = 12;
      // Long enough to get round a left turn at 5 m/s, slowing for it from 12.
      for (let s = 0; s < 8; s += dt) game.step(dt, new Set());
      expect(car.edge !== net.edges[1]).toBe(passes);
    }
  });

  it('comes to a full stop at a stop sign, then continues; reckless drivers roll through', () => {
    for (const temper of ['cautious', 'reckless'] as const) {
      const net = crossing({ ns: Kind.Tertiary, ew: Kind.Residential });
      const control = new TrafficControl(net);
      const { game, t } = setup(net, control);
      const car = t.addCar(net.edges[1], true, 150, temper);
      car.speed = 10;
      let slowest = Infinity;
      for (let s = 0; s < 40 && car.edge === net.edges[1]; s += dt) {
        game.step(dt, new Set());
        if (car.edge === net.edges[1]) slowest = Math.min(slowest, car.speed);
      }
      expect(car.edge).not.toBe(net.edges[1]);
      if (temper === 'cautious') expect(slowest).toBeLessThan(0.3);
      else expect(slowest).toBeGreaterThan(2);
    }
  });

  it('waits at a stop sign for a car coming along the main road, then goes', () => {
    // Edges 0 (from the north) and 2 (from the south) are the tertiary main road; 1 and 3 the side street.
    const net = crossing({ ns: Kind.Tertiary, ew: Kind.Residential });
    const control = new TrafficControl(net);
    const { game, t } = setup(net, control);
    const approach = control.approach(net.edges[1], true)!;
    expect(approach.kind).toBe('stop');
    const side = t.addCar(net.edges[1], true, 0, 'cautious');
    side.s = control.stopLine(approach) - side.length / 2 - 1;
    side.speed = 0;
    side.next = { edge: net.edges[3], forward: false };
    t.place(side);
    const main = t.addCar(net.edges[0], true, 250, 'cautious');
    main.speed = 13;
    main.next = { edge: net.edges[2], forward: false };
    let stoppedAt: number | null = null;
    for (let s = 0; s < 20 && side.edge === net.edges[1]; s += dt) {
      game.step(dt, new Set());
      if (stoppedAt === null && side.stopWait > 0.5) stoppedAt = side.s;
      // It stays at the line, not pulling out to brake in the junction, until the other car is through.
      if (stoppedAt !== null && main.edge !== net.edges[2]) expect(side.s - stoppedAt).toBeLessThan(0.3);
    }
    expect(stoppedAt).not.toBeNull();
    expect(side.edge).toBe(net.edges[3]);
  });

  it('turns right on red after a full stop; going straight waits for green', () => {
    for (const [exit, turns] of [
      [0, true],
      [3, false],
    ] as const) {
      const net = crossing();
      const control = new TrafficControl(net, { signals: [0], stops: [] });
      const { game, t } = setup(net, control);
      control.clusters[0].offset = 0;
      const approach = control.approach(net.edges[1], true)!;
      // Red for the next 18 s or more.
      t.time = approach.axis === 0 ? 17.2 : 0;
      // From the east, heading west: north (edge 0) is a right turn, west (edge 3) straight on.
      const car = t.addCar(net.edges[1], true, control.stopLine(approach) - 40, 'cautious');
      car.speed = 10;
      car.next = { edge: net.edges[exit], forward: false };
      let slowest = Infinity;
      let turnedOnRed = false;
      for (let s = 0; s < 14; s += dt) {
        game.step(dt, new Set());
        if (car.edge === net.edges[1]) slowest = Math.min(slowest, car.speed);
        else turnedOnRed ||= control.light(approach, t.time) === 'red';
      }
      expect(slowest).toBeLessThan(0.3);
      expect(turnedOnRed).toBe(turns);
      if (!turns) expect(car.edge).toBe(net.edges[1]);
    }
  });

  it('never locks up a four-way stop', () => {
    const net = crossing({ ns: Kind.Residential, ew: Kind.Residential });
    const control = new TrafficControl(net, { signals: [], stops: [0, 0, 0, 1, 0, 2, 0, 3] });
    const { game, t } = setup(net, control);
    const passed = new Set<number>();
    const cars = [];
    for (let i = 0; i < 4; i++) for (const s of [200, 230, 260]) cars.push(t.addCar(net.edges[i], true, s, 'cautious'));
    for (let s = 0; s < 120; s += dt) {
      game.step(dt, new Set());
      for (const c of cars) if (c.travelled > 120) passed.add(c.id);
    }
    expect(passed.size).toBe(cars.length);
  });
});
