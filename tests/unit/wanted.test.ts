import { describe, expect, it } from 'vitest';
import { Traffic, speedLimit, type NpcCar, type RoadNetwork } from '../../src/gameplay/traffic';
import { PoliceForce } from '../../src/gameplay/police';
import { followRoute, unstick, Wanted, roadsFrom, wantedRules, type Cell } from '../../src/gameplay/wanted';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import { Car } from '../../src/physics/car';
import { specs, type ModelId } from '../../src/gameplay/vehicles';
import { Plane } from '../../src/physics/plane';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import type { FlatWorldOptions } from '../../src/physics/world';
import { dt, testGame } from './helpers';

const limit = speedLimit(Kind.Residential);
const cell: Cell = { x: 60, z: 0, yaw: 0, half: 1.5, door: { x: 60, z: -3, yaw: 0 } };

/**
 * A flat town with one long residential street running north (toward -z) along x = 0, from
 * z = 1000 to z = -3000. Your Maluch is parked on it, a pickup beside the jail cell (east of
 * the street), and a Cessna on the street far south.
 */
function town(options: FlatWorldOptions = {}) {
  const nodes = [
    { x: 0, z: 1000 },
    { x: 0, z: -3000 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [
    { id: 'maluch', model: 'maluch', x: 2, z: 0, yaw: 0 },
    { id: 'pickup', model: 'pickup', x: 64.6, z: 0, yaw: 0 },
    { id: 'plane', model: 'plane', x: 0, z: 600, yaw: 0 },
  ]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  const wanted = new Wanted(roadsFrom(network), cell);
  game.wanted = wanted;
  Object.assign(game.walker, { x: 5, z: 0, yaw: 0 });
  return { game, traffic, wanted, edge: network.edges[0] };
}

/** Officers standing at these points, watching. */
function officers(game: Simulation, ...at: { x: number; z: number }[]) {
  game.police = new PoliceForce(at.map((p) => ({ ...p, yaw: 0 })));
  return game.police.officers;
}

/** A patrol car on the street driving south (toward +z) in the far lane, at `z`. */
function patrol(traffic: Traffic, edge: RoadNetwork['edges'][number], z: number): NpcCar {
  // Driving from the street's far end (z = -3000) toward +z: `s` from there puts it at `z`.
  const car = traffic.addCar(edge, false, 3000 + z, 'cautious');
  car.style = 'police';
  return car;
}

function drive(game: Simulation, id = 'maluch') {
  Object.assign(game.walker, game.entryPoint(id, -1));
  game.interact();
  expect(game.mode).toBe(id);
  return game.entry(id)!.physics as Car;
}

function run(game: Simulation, seconds: number, keys: string[] = []) {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) game.step(dt, set);
}

/** Holds your vehicle at `speed` straight ahead for `seconds`. */
function cruise(game: Simulation, speed: number, seconds: number, each?: (t: number) => void) {
  const p = game.current!.physics;
  for (let t = 0; t < seconds; t += dt) {
    p.body.velocity = p.body.forward.scale(speed);
    each?.(t);
    game.step(dt, new Set());
  }
}

/** Stops your vehicle dead and holds the brake. */
function stop(game: Simulation, seconds: number) {
  const p = game.current!.physics;
  p.body.velocity = new V3();
  p.body.angular = new V3();
  run(game, seconds, ['Space']);
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (e: { physics: { body: { position: V3 } } }) => e.physics.body.position;

describe('pulling you over', () => {
  it('is for over twice the limit, seen by a cop: not 1.9 times, not off the road, not in an airplane', () => {
    let t = town();
    officers(t.game, { x: 14, z: -10 });
    drive(t.game);
    cruise(t.game, limit * 1.9, 1);
    expect(t.wanted.state).toBe('clear');
    cruise(t.game, limit * 2.05, 1);
    expect(t.wanted.state).toBe('pullover');
    expect(t.game.notice).toContain('Pull over!');

    // Off the road (more than 30 m east of the street), at any speed.
    t = town();
    officers(t.game, { x: 40, z: -10 });
    drive(t.game);
    t.game.current!.physics.place(t.game.world, 30, 0, 0);
    t.game.current!.physics.body.wake();
    cruise(t.game, limit * 3, 1);
    expect(t.wanted.state).toBe('clear');

    // An airplane on the street.
    t = town();
    officers(t.game, { x: 14, z: 590 });
    drive(t.game, 'plane');
    cruise(t.game, limit * 3, 1);
    expect(t.wanted.state).toBe('clear');
  });

  // A job's three stars needed about twice the route's speed, near the pull-over line, and the
  // sergeant's own officers could stop you mid-mission (finding 7.21).
  it('lets you speed on a job, or with your lights and siren on', () => {
    for (const excuse of ['job', 'siren'] as const) {
      const t = town();
      officers(t.game, { x: 14, z: -10 });
      drive(t.game);
      if (excuse === 'job') t.game.onDuty = () => true;
      else t.game.current!.siren = true;
      cruise(t.game, limit * 2.5, 1);
      expect(t.wanted.state, excuse).toBe('clear');
    }
  });

  it('goes by the limit posted on the road', () => {
    const nodes = [
      { x: 0, z: 0 },
      { x: 0, z: -400 },
    ];
    const roads = roadsFrom({ nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Secondary, 9, { limit: 11.2 })] });
    expect(roads.limitAt(0, -200)).toBeCloseTo(11.2);
    expect(roadsFrom({ nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Secondary, 9)] }).limitAt(0, -200)).toBe(speedLimit(Kind.Secondary));
  });

  it('needs the cop within 60 m with a clear view', () => {
    const tries = [
      { cop: { x: 50, z: -5 }, boxes: [], pulled: true },
      { cop: { x: 80, z: -5 }, boxes: [], pulled: false },
      { cop: { x: 50, z: -5 }, boxes: [[20, -40, 25, 40, 8]] as [number, number, number, number, number][], pulled: false },
    ];
    for (const tr of tries) {
      const t = town({ boxes: tr.boxes });
      officers(t.game, tr.cop);
      drive(t.game);
      cruise(t.game, limit * 2.5, 0.6);
      expect(t.wanted.state, JSON.stringify(tr.cop)).toBe(tr.pulled ? 'pullover' : 'clear');
    }
  });

  it('gives a warning if you stop within 5 s, switching the lights off, and no pull-over for 30 s after', () => {
    const t = town();
    const car = patrol(t.traffic, t.edge, -40);
    drive(t.game);
    cruise(t.game, limit * 2.5, 0.6);
    expect(t.wanted.state).toBe('pullover');
    expect(car.siren).toBe(true);
    stop(t.game, 2);
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('Warning: slow down!');
    expect(car.siren).toBe(false);
    // Speeding again past the same car, inside the 30 s: let off.
    t.game.current!.physics.place(t.game.world, 2, 0, 0);
    t.game.current!.physics.body.wake();
    car.s = 3000 - 40;
    cruise(t.game, limit * 2.5, 2);
    expect(t.wanted.state).toBe('clear');
  });

  it("starts a chase if you don't stop, with the patrol car that saw you as the first pursuer", () => {
    const t = town();
    t.game.drivingModel = 'unassisted';
    const car = patrol(t.traffic, t.edge, -40);
    drive(t.game);
    cruise(t.game, limit * 2.5, 0.6);
    expect(t.wanted.state).toBe('pullover');
    const where = { x: car.x, z: car.z };
    cruise(t.game, limit * 2.5, wantedRules.pullOver);
    expect(t.wanted.state).toBe('chase');
    expect(t.traffic.cars).not.toContain(car);
    expect(t.wanted.pursuers).toHaveLength(1);
    // Taken over where the patrol car was, give or take its last few seconds of driving.
    expect(near(at(t.wanted.pursuers[0]), where)).toBeLessThan(60);
    expect(t.wanted.pursuers[0].siren).toBe(true);
    const pursuer = t.wanted.pursuers[0].physics as Car;
    expect(pursuer.wheels.every((wheel) => wheel.physical)).toBe(true);
    expect(pursuer.aids.stability).toBe(true);
  });
});

describe('offenses', () => {
  it('starts a chase for a carjacking a cop sees, and not for one nobody sees', () => {
    for (const seen of [true, false]) {
      const t = town();
      if (seen) officers(t.game, { x: 20, z: -5 });
      const car = t.traffic.addCar(t.edge, true, 1000 + 10, 'cautious');
      car.stunned = 100;
      car.speed = 0;
      run(t.game, dt);
      Object.assign(t.game.walker, t.traffic.driverDoor(car));
      t.game.interact();
      expect(t.game.mode).toMatch(/^taken-/);
      run(t.game, 0.5);
      expect(t.wanted.state).toBe(seen ? 'chase' : 'clear');
    }
  });

  it('starts a chase for hitting a person a cop sees, and not for one nobody sees', () => {
    for (const seen of [true, false]) {
      const t = town();
      if (seen) officers(t.game, { x: 20, z: -5 });
      const p = t.traffic.addPerson(t.edge, true, 1000 + 1.5);
      Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
      Object.assign(t.game.walker, { x: 0, z: 0, yaw: 0 });
      t.game.selectWeapon('bat');
      run(t.game, dt, ['Mouse0']);
      run(t.game, 0.5);
      expect(p.down).toBeGreaterThan(0);
      expect(t.wanted.state).toBe(seen ? 'chase' : 'clear');
    }
  });

  it('always starts a chase for hitting an officer: they saw you', () => {
    const t = town();
    const [cop] = officers(t.game, { x: 5, z: -1.2 });
    Object.assign(t.game.walker, { x: 5, z: 0, yaw: 0 });
    t.game.selectWeapon('bat');
    run(t.game, dt, ['Mouse0']);
    run(t.game, 0.5);
    expect(cop.down).toBeGreaterThan(0);
    expect(t.wanted.state).toBe('chase');
    // Knocked out: a takedown, straight to three stars.
    expect(t.wanted.stars).toBe(3);
  });
});

/** The town with a walled courtyard 150 m east of the street, 10 m tall walls all round, to hide in. */
function courtyardTown() {
  const [x, z] = [150, 0];
  return town({
    boxes: [
      [x - 7, z - 7, x - 5, z + 7, 10],
      [x + 5, z - 7, x + 7, z + 7, 10],
      [x - 5, z - 7, x + 5, z - 5, 10],
      [x - 5, z + 5, x + 5, z + 7, 10],
    ],
  });
}

/** You, on foot in the middle of the courtyard. */
function hideInCourtyard(t: ReturnType<typeof town>) {
  t.game.mode = 'foot';
  Object.assign(t.game.walker, { x: 150, z: 0, yaw: 0 });
}

/** Sets the chase at `stars`: by the clock up to two, by police takedowns past that. */
function atStars(t: ReturnType<typeof town>, stars: number) {
  t.wanted.chaseTime = Math.min(stars - 1, 1) * wantedRules.escalate + 1;
  t.wanted.takedowns = Math.max(0, stars - 2);
  expect(t.wanted.stars).toBe(stars);
}

/** Starts a chase the way an offense would, with an officer watching. */
function chased(t: ReturnType<typeof town>) {
  officers(t.game, { x: 12, z: 0 });
  t.wanted.startChase(t.game);
  expect(t.wanted.state).toBe('chase');
}

describe('the chase', () => {
  it.each([60, 75])('keeps sight checks on the quarter second at %i Hz', hz => {
    const t = town();
    chased(t);
    const keys = new Set<string>();
    t.game.step(1 / hz, keys);
    // Move in plain sight so each new observation records a different position.
    // A fractional frame at 75 Hz must not delay every subsequent observation.
    let observed = t.wanted.lastSeen!.z, looks = 0;
    for (let i = 1; i <= hz * 2; i++) {
      t.game.walker.z = -i / hz;
      t.game.step(1 / hz, keys);
      if (t.wanted.lastSeen!.z === observed) continue;
      observed = t.wanted.lastSeen!.z;
      looks++;
      expect(Math.abs(i / hz - looks * wantedRules.look)).toBeLessThan(1 / hz);
    }
    expect(looks).toBe(2 / wantedRules.look);
  });

  it('escalates to two stars on the clock and no further; each police takedown is a star past that', () => {
    const t = town();
    drive(t.game);
    chased(t);
    const p = t.game.current!.physics;
    let z = 0;
    const along = () => {
      // Driving north up the street at 15 m/s, whatever's in the way.
      z -= 15 * dt;
      p.body.position = new V3(2, p.body.position.y, z);
    };
    cruise(t.game, 15, 1, along);
    expect(t.wanted.pursuers).toHaveLength(1);
    expect(t.wanted.stars).toBe(1);
    cruise(t.game, 15, wantedRules.escalate, along);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.pursuers).toHaveLength(2);
    expect(t.wanted.stars).toBe(2);
    // On the clock alone, that's as far as it goes.
    cruise(t.game, 15, 70, along);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.chaseTime).toBeGreaterThan(90);
    expect(t.wanted.stars).toBe(2);
    expect(t.wanted.pursuers).toHaveLength(2);
    expect(t.wanted.roadblock).toHaveLength(0);
    expect(t.wanted.ramming).toBe(false);
    // A police takedown: three stars, half as many cruisers again, and a roadblock ahead.
    t.game.offense('takedown');
    cruise(t.game, 15, 1, along);
    expect(t.wanted.stars).toBe(3);
    expect(t.wanted.pursuers).toHaveLength(3);
    expect(t.wanted.roadblock).toHaveLength(2);
    for (const e of t.wanted.roadblock) {
      const ahead = z - at(e).z;
      expect(ahead).toBeGreaterThan(wantedRules.roadblock[0] - 30);
      expect(ahead).toBeLessThan(wantedRules.roadblock[1] + 30);
      // Parked across the street, which runs along z.
      expect(Math.abs(Math.cos(e.physics.body.yaw))).toBeLessThan(0.4);
      expect(e.siren).toBe(true);
    }
    expect(t.wanted.ramming).toBe(false);
    // Another: four stars, twice as many cruisers, ramming.
    t.game.offense('takedown');
    cruise(t.game, 15, 1, along);
    expect(t.wanted.stars).toBe(4);
    expect(t.wanted.pursuers).toHaveLength(6);
    expect(t.wanted.ramming).toBe(true);
    // The three that came at once came from apart, not on top of each other.
    const [a, b, c] = t.wanted.pursuers.slice(3).map(at);
    for (const [p, q] of [[a, b], [b, c], [a, c]]) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(15);
  });

  it('parks the roadblock clear of a wall along the road', () => {
    // A wall along the street's east side, a meter past its edge.
    const t = town({ boxes: [[5, -3000, 9, -40, 3]] });
    drive(t.game);
    chased(t);
    const p = t.game.current!.physics;
    let z = 0;
    const along = () => {
      z -= 15 * dt;
      p.body.position = new V3(2, p.body.position.y, z);
    };
    cruise(t.game, 15, 1, along);
    t.game.offense('takedown');
    t.game.offense('takedown');
    cruise(t.game, 15, 1, along);
    expect(t.wanted.roadblock.length).toBeGreaterThan(0);
    for (const e of t.wanted.roadblock)
      for (const c of e.physics.footprint()) expect(t.game.world.solid(c.x, c.z, c.radius, c.y0, c.y1), `${e.id} at ${c.x}, ${c.z}`).toBeNull();
  });

  // Ramming cruisers during a chase changed nothing: the stars rose on the clock alone (finding 4.28).
  it('escalates sooner for what you do during it: ramming a cruiser, or hurting someone', () => {
    const t = town();
    drive(t.game);
    chased(t);
    run(t.game, 1);
    const before = t.wanted.chaseTime;
    // Into the cruiser, nose first at 8 m/s.
    const cruiser = t.wanted.pursuers[0];
    const p = t.game.current!.physics;
    const c = cruiser.physics.body.position;
    cruiser.physics.body.velocity = new V3();
    p.body.position = new V3(c.x, p.body.position.y, c.z + 5.5);
    p.body.velocity = new V3(0, 0, -8);
    p.body.wake();
    run(t.game, 0.5);
    expect(t.wanted.chaseTime - before).toBeGreaterThan(wantedRules.heat.police);
    // Twice within the gap counts once. (Backed off first, in sight, so the ram is over.)
    p.body.position = new V3(c.x + 20, p.body.position.y, c.z + 20);
    p.body.velocity = new V3();
    run(t.game, wantedRules.heatGap + 0.1);
    const after = t.wanted.chaseTime;
    t.game.offense('person');
    t.game.offense('person');
    expect(t.wanted.chaseTime - after).toBeCloseTo(wantedRules.heat.person, 1);
    // Driving on (stopped, the cruiser would pull up and catch you), hurting two more people:
    // about 11 s in, well short of the 45 s it takes on the clock.
    cruise(t.game, 10, wantedRules.heatGap + 0.1);
    t.game.offense('person');
    cruise(t.game, 10, wantedRules.heatGap + 0.1);
    t.game.offense('person');
    expect(t.wanted.stars).toBe(2);
    expect(t.wanted.state).toBe('chase');
  });

  // A burnt-out cruiser kept its place in the chase: no replacement came, it still saw you
  // from 150 m, and standing beside the wreck got you busted.
  it('drops a wrecked cruiser from the chase and sends another', () => {
    const t = town();
    t.wanted.cell = null;
    const p = drive(t.game);
    chased(t);
    run(t.game, 0.5);
    const wreck = t.wanted.pursuers[0];
    wreck.physics.place(t.game.world, 2, -8, 0);
    t.game.damageVehicle(wreck, 10_000);
    run(t.game, 0.5);
    expect(t.wanted.pursuers).not.toContain(wreck);
    run(t.game, 1);
    expect(t.wanted.pursuers).toHaveLength(1);
    // Stopped right beside the wreck, nobody else near: not caught.
    p.body.position = new V3(2, p.body.position.y, -3);
    p.body.velocity = new V3();
    for (const e of t.wanted.pursuers) e.physics.place(t.game.world, 300, 300, 0);
    run(t.game, 4, ['Space']);
    expect(t.wanted.state).toBe('chase');
  });

  it('sends cruisers that catch up, stop beside you without hitting you, and can’t be taken', () => {
    const t = town();
    t.wanted.cell = null;
    const p = drive(t.game);
    chased(t);
    const cruiser = t.wanted.pursuers[0];
    cruiser.physics.place(t.game.world, 2, 80, 0);
    cruiser.physics.body.wake();
    let closest = Infinity;
    cruise(t.game, 15, 20, () => (closest = Math.min(closest, near(at(cruiser), p.body.position))));
    expect(closest).toBeLessThan(25);
    // Stop: it pulls up within 8 m, gently, and 4 s later (at ★) you're caught.
    p.body.velocity = new V3();
    let fastest = 0;
    const set = new Set(['Space']);
    for (let t2 = 0; t2 < 12 && t.wanted.state === 'chase'; t2 += dt) {
      t.game.step(dt, set);
      const gap = near(at(cruiser), p.body.position);
      if (gap < 5) fastest = Math.max(fastest, cruiser.physics.body.velocity.sub(p.body.velocity).length());
    }
    expect(fastest).toBeLessThan(3);
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('Busted!');
    // You can't climb into a cruiser.
    const t3 = town();
    chased(t3);
    const other = t3.wanted.pursuers[0];
    other.physics.body.velocity = new V3();
    Object.assign(t3.game.walker, t3.game.entryPoint(other.id, -1));
    expect(t3.game.nearby()).not.toBe(other.id);
  });

  it('drives around by the road, not into the buildings between you', () => {
    // An L of road around a solid city block: north from (0, 100) to (0, -200), then east.
    // Everything is within 300 m, so the cruiser has to drive there, not be brought in.
    const nodes = [
      { x: 0, z: 100 },
      { x: 0, z: -200 },
      { x: 400, z: -200 },
    ];
    const network: RoadNetwork = {
      nodes,
      edges: [buildEdge(0, 0, 1, [nodes[0], nodes[1]], Kind.Residential, 8), buildEdge(1, 1, 2, [nodes[1], nodes[2]], Kind.Residential, 8)],
    };
    const game = testGame({ boxes: [[8, -192, 392, 95, 12]] }, [{ id: 'maluch', model: 'maluch', x: 2, z: 60, yaw: 0 }]);
    game.resume();
    game.npcs = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
    const wanted = new Wanted(roadsFrom(network), null);
    game.wanted = wanted;
    let busted = 0;
    wanted.onBusted = () => busted++;
    // You stand on the east road; an officer down the road keeps an eye on you.
    Object.assign(game.walker, { x: 120, z: -202, yaw: 0 });
    game.police = new PoliceForce([{ x: 150, z: -210, yaw: 0 }]);
    wanted.startChase(game);
    const cruiser = wanted.pursuers[0];
    cruiser.physics.place(game.world, 2, 40, 0);
    cruiser.physics.body.wake();
    let crashed = 0,
      jump = 0;
    for (let t = 0; t < 30 && !busted; t += dt) {
      const before = cruiser.physics.body.position;
      game.step(dt, new Set());
      crashed = Math.max(crashed, cruiser.physics.impact);
      // Driven all the way: never picked up and brought in.
      jump = Math.max(jump, cruiser.physics.body.position.sub(before).length());
    }
    expect(busted).toBe(1);
    expect(jump).toBeLessThan(2);
    expect(crashed).toBeLessThan(5);
  });

  it('ends after 12 s unseen at one star; being seen restarts the count; unseen, they head for where you were', () => {
    const t = town();
    chased(t);
    t.game.police = undefined;
    const hide = () => Object.assign(t.game.walker, { x: 0, z: -1500 });
    hide();
    run(t.game, 10);
    expect(t.wanted.state).toBe('chase');
    // No fast travel away from the police.
    t.game.travel({ x: 0, z: 0, yaw: 0 });
    expect(t.game.walker.z).toBe(-1500);
    // Unseen, the cruiser heads for where you were last seen (near z = 0), not for you.
    expect(Math.abs(at(t.wanted.pursuers[0]).z)).toBeLessThan(400);
    // Seen again: in plain view of the cruiser for a moment.
    const c = at(t.wanted.pursuers[0]);
    Object.assign(t.game.walker, { x: c.x + 30, z: c.z });
    run(t.game, 0.5);
    hide();
    run(t.game, 10);
    expect(t.wanted.state).toBe('chase');
    run(t.game, 2.5);
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('You lost them!');
  });

  // Unseen, every cruiser drove to where you were last seen and parked there, so hiding always
  // worked (finding 4.27).
  it('unseen, search on past where you were and fan out, rather than parking where you were seen', () => {
    const t = town();
    chased(t);
    t.game.police = undefined;
    atStars(t, 4);
    run(t.game, 1);
    expect(t.wanted.pursuers).toHaveLength(6);
    Object.assign(t.game.walker, { x: 900, z: 400 });
    run(t.game, 15);
    expect(t.wanted.state).toBe('chase');
    const seen = t.wanted.lastSeen!;
    const spots = t.wanted.pursuers.map(at);
    // Out past where you were, each headed its own way. Where they are on the way depends on the
    // roads they share (two can drive in line), so it's where they're headed that's apart.
    expect(Math.max(...spots.map((p) => near(p, seen)))).toBeGreaterThan(60);
    const goals = t.wanted.pursuers.map((_, i) => t.wanted.searchSpot(i)!);
    for (let i = 0; i < goals.length; i++) for (let j = i + 1; j < goals.length; j++) expect(near(goals[i], goals[j]), `${i} ${j}`).toBeGreaterThan(25);
  });

  it('takes longer to lose them the more stars you have, and the stars don’t rise while you hide', () => {
    for (const { stars, still, gone } of [
      { stars: 4, still: 55, gone: 60 },
      { stars: 2, still: 25, gone: 30 },
      { stars: 1, still: 9, gone: 12 },
    ]) {
      const t = courtyardTown();
      chased(t);
      t.game.police = undefined;
      // Near the next rise on the clock: hiding would cross it if the clock ran on.
      atStars(t, stars);
      if (stars === 1) t.wanted.chaseTime = wantedRules.escalate - 2;
      hideInCourtyard(t);
      run(t.game, 1);
      expect(t.wanted.objective()?.text).toBe(`Wanted ${'★'.repeat(stars)} · Hidden: ${wantedRules.hunt[stars - 1].escape - 1} s`);
      run(t.game, still - 1);
      expect(t.wanted.state, `${stars}`).toBe('chase');
      expect(t.wanted.stars).toBe(stars);
      run(t.game, gone - still + 0.5);
      expect(t.wanted.state, `${stars}`).toBe('clear');
      expect(t.game.notice).toContain('You lost them!');
    }
  });

  it('does not move a distant cruiser to an unseen position between sight checks', () => {
    const t = town();
    const car = drive(t.game);
    chased(t);
    t.game.step(dt, new Set());
    const seen = t.wanted.lastSeen!;
    const cruiser = t.wanted.pursuers[0];
    t.game.police = undefined;
    car.place(t.game.world, 2, -2500, 0);
    t.game.step(dt, new Set());
    expect(t.wanted.lastSeen).toBe(seen);
    expect(near(at(cruiser), seen)).toBeLessThan(wantedRules.far);
  });

  it('from two stars, search from where you would have got to, and farther out the more stars', () => {
    const spots: Record<number, number> = {};
    for (const stars of [1, 2, 4]) {
      const t = town();
      drive(t.game);
      chased(t);
      atStars(t, stars);
      // Seen driving north at 20 m/s, then gone.
      cruise(t.game, 20, 0.5);
      const seen = { ...t.wanted.lastSeen! };
      expect(seen.speed).toBeGreaterThan(19);
      t.game.police = undefined;
      const p = t.game.current!.physics;
      p.place(t.game.world, 2, -2500, 0);
      p.body.velocity = new V3();
      run(t.game, 0.5);
      const from = t.wanted.searching!;
      const ahead = stars === 1 ? 0 : seen.speed * wantedRules.hunt[stars - 1].lead;
      expect(near(from, { x: seen.x, z: seen.z - ahead }), `${stars}`).toBeLessThan(3);
      run(t.game, 7.5);
      spots[stars] = near(t.wanted.searchSpot(0)!, from);
    }
    expect(spots[4]).toBeGreaterThan(spots[1] + 30);
  });

  it('at three stars and up, a tip-off every so often brings the search to near where you hide', () => {
    const t = courtyardTown();
    officers(t.game, { x: 12, z: -1500 });
    Object.assign(t.game.walker, { x: 5, z: -1500 });
    t.wanted.startChase(t.game);
    atStars(t, 4);
    run(t.game, 1);
    t.game.police = undefined;
    hideInCourtyard(t);
    run(t.game, wantedRules.hunt[3].tip - 1);
    expect(t.wanted.tips).toBe(0);
    for (const e of t.wanted.pursuers) expect(near(at(e), t.game.walker)).toBeGreaterThan(1000);
    run(t.game, 1.5);
    expect(t.wanted.tips).toBe(1);
    expect(t.game.notice).toContain('Someone tipped off the police!');
    expect(near(t.wanted.searching!, t.game.walker)).toBeLessThan(60);
    // Brought in on the roads near there.
    run(t.game, 2);
    expect(t.wanted.pursuers.length).toBeGreaterThan(0);
    for (const e of t.wanted.pursuers) expect(near(at(e), t.game.walker)).toBeLessThan(400);
    expect(t.wanted.state).toBe('chase');
  });

  it('gets no tip-off at two stars, nor while you’re in the air', () => {
    for (const air of [false, true]) {
      const t = courtyardTown();
      chased(t);
      t.game.police = undefined;
      atStars(t, air ? 4 : 2);
      hideInCourtyard(t);
      if (air) {
        t.game.hero = 'steelsuit';
        Object.assign(t.game.walker, { y: 30, airborne: true, flight: { velocity: new V3(0, 0, 0), boost: false } });
      }
      run(t.game, 19);
      expect(t.wanted.tips, `${air}`).toBe(0);
    }
  });

  it('loses you once you fly', () => {
    const t = town();
    chased(t);
    t.game.police = undefined;
    t.game.mode = 'plane';
    const plane = t.game.entry('plane')!.physics as Plane;
    plane.driven = true;
    plane.body.wake();
    plane.body.position = new V3(0, 400, 0);
    plane.body.velocity = new V3(0, 0, -45);
    plane.airborne = true;
    plane.engine = 0.7;
    plane.controls = { ...plane.controls, throttle: 0.7 };
    t.game.center();
    run(t.game, wantedRules.hunt[0].escape + 1);
    expect(t.wanted.state).toBe('clear');
  });
});

describe('getting caught on foot', () => {
  it('standing still by a cruiser that pulls up, or with an officer within 4 m even moving', () => {
    // A cruiser stops its car's length away, beside you standing in the street.
    let t = town();
    t.wanted.cell = null;
    let busted = 0;
    t.wanted.onBusted = () => busted++;
    chased(t);
    t.game.police = undefined;
    Object.assign(t.game.walker, { x: 0, z: -100, yaw: 0 });
    const cruiser = t.wanted.pursuers[0];
    cruiser.physics.place(t.game.world, 2, -80, 0);
    cruiser.physics.body.wake();
    run(t.game, 12);
    expect(busted).toBe(1);
    // Walking around an officer, within 4 m of them.
    t = town();
    t.wanted.cell = null;
    busted = 0;
    t.wanted.onBusted = () => busted++;
    const [cop] = officers(t.game, { x: 30, z: 30 });
    t.wanted.startChase(t.game);
    for (let i = 0; i < 6 / dt && t.wanted.state === 'chase'; i++) {
      const a = i * dt;
      Object.assign(t.game.walker, { x: cop.x + Math.cos(a) * 3, z: cop.z + Math.sin(a) * 3 });
      t.game.step(dt, new Set());
    }
    expect(busted).toBe(1);
  });
});

describe('police takedowns', () => {
  /** What a hit near (x, z) would strike: everything the simulation's weapons and blasts reach. */
  const targets = (g: Simulation, x: number, z: number) => (g as unknown as { targetsNear(x: number, z: number, r: number): Target[] }).targetsNear(x, z, 1);
  const swing = (tgt: Target, weapon: 'bat' | 'web') => tgt.hit(30, { x: 0, z: -1 }, new V3(tgt.x, 1, tgt.z), weapon === 'bat', weapon);

  it('count an officer knocked out, not one webbed or already down', () => {
    const t = town();
    const [cop] = officers(t.game, { x: 20, z: 0 });
    const officer = () => targets(t.game, cop.x, cop.z).find((x) => x.ref?.on === 'officer')!;
    // Webbed: attacking the police, a chase at one star, but nobody's knocked out.
    swing(officer(), 'web');
    expect(cop.down).toBe(0);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(1);
    // Knocked out: three stars. Hit again while down: still three.
    swing(officer(), 'bat');
    expect(cop.down).toBeGreaterThan(0);
    expect(t.wanted.stars).toBe(3);
    swing(officer(), 'bat');
    expect(t.wanted.stars).toBe(3);
  });

  it('count an officer run down', () => {
    const t = town();
    drive(t.game);
    const [cop] = officers(t.game, { x: 2, z: -20 });
    cruise(t.game, 12, 2.5);
    expect(cop.down).toBeGreaterThan(0);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(3);
  });

  it('count a patrol car wrecked in traffic', () => {
    const t = town();
    const car = patrol(t.traffic, t.edge, -40);
    run(t.game, dt);
    t.game.blast(new V3(car.x, car.y + 0.5, car.z), { radius: 6, damage: 2000, shove: 2 });
    expect(car.health).toBeLessThanOrEqual(0);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(3);
  });

  it('count a chasing cruiser you hit that is then wrecked, not one wrecked without you', () => {
    for (const yours of [false, true]) {
      const t = town();
      t.wanted.cell = null;
      chased(t);
      run(t.game, 0.5);
      const cruiser = t.wanted.pursuers[0];
      if (yours) {
        const c = at(cruiser);
        const hit = targets(t.game, c.x, c.z).find((x) => x.kind === 'vehicle' && x.police)!;
        hit.hit(10, { x: 0, z: -1 }, new V3(c.x, c.y, c.z), false, 'pistol');
      }
      t.game.damageVehicle(cruiser, 10_000);
      run(t.game, 0.5);
      expect(t.wanted.pursuers, `${yours}`).not.toContain(cruiser);
      expect(t.wanted.stars, `${yours}`).toBe(yours ? 3 : 1);
    }
  });

  /** A tank shell bursting on `e` (specs/39-military-vehicles.md#the-turret). */
  const shell = (g: Simulation, e: { physics: { body: { position: V3 } } }) => g.blast(at(e), { radius: 9, damage: 400, shove: 14 }, { shell: true });

  // The bullet that wrecked it counted, and then so did the wreck.
  it('count a chasing cruiser once, when the hit that wrecks it is a shot', () => {
    const t = town();
    chased(t);
    run(t.game, 0.5);
    const c = at(t.wanted.pursuers[0]);
    const hit = targets(t.game, c.x, c.z).find((x) => x.kind === 'vehicle' && x.police)!;
    hit.hit(50_000, { x: 0, z: -1 }, new V3(c.x, c.y, c.z), false, 'pistol');
    run(t.game, 0.1);
    expect(t.wanted.takedowns).toBe(1);
  });

  // Blown up by a shell or a rocket, or driven over by a tank, a chasing cruiser never counted:
  // a rampage in a tank stayed short of five stars however many it wrecked.
  it('count a chasing cruiser blown up, but not by the military’s own fire', () => {
    for (const police of [false, true]) {
      const t = town();
      chased(t);
      t.game.police = undefined;
      run(t.game, 0.1);
      const cruiser = t.wanted.pursuers[0];
      if (police) t.game.blast(at(cruiser), { radius: 9, damage: 400, shove: 14 }, { police });
      else shell(t.game, cruiser);
      run(t.game, 0.1);
      expect(t.wanted.takedowns, `${police}`).toBe(police ? 0 : 1);
    }
  });

  it('twelve cruisers blown up one after another bring five stars', () => {
    const t = town();
    chased(t);
    t.game.police = undefined;
    for (let i = 0; i < 12; i++) {
      expect(t.wanted.stars, `${i}`).toBeLessThan(5);
      run(t.game, 0.1);
      const before = t.wanted.takedowns;
      shell(t.game, t.wanted.pursuers[0]);
      run(t.game, 0.1);
      expect(t.wanted.takedowns, `${i}`).toBeGreaterThan(before);
    }
    expect(t.wanted.stars).toBe(5);
  });

  it('count a cruiser called to look around that you blow up: three stars at once', () => {
    const t = town();
    t.game.offense('wreck');
    expect(t.wanted.state).toBe('clear');
    shell(t.game, t.wanted.responders[0]);
    run(t.game, 0.1);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.takedowns).toBe(1);
    expect(t.wanted.stars).toBe(3);
  });

  /** You in a tank rolling north up the street. */
  function tank() {
    const t = town();
    const physics = new Car(specs.tank);
    physics.place(t.game.world, 2, 0, 0);
    t.game.addVehicle({ ...t.game.entry('maluch')!, id: 'tank', model: 'tank', spec: specs.tank, physics, dents: [] });
    physics.body.wake();
    t.game.mode = 'tank';
    t.game.entry('maluch')!.physics.place(t.game.world, 40, 60, 0);
    return t;
  }

  it('count a chasing cruiser the tank drives over, once', () => {
    const t = tank();
    chased(t);
    t.game.police = undefined;
    const cruiser = t.wanted.pursuers[0];
    cruiser.physics.place(t.game.world, 2, -9, 0);
    cruise(t.game, 8, 1.5);
    expect(cruiser.crushed).toBe(true);
    expect(t.wanted.takedowns).toBe(1);
  });

  it('count a patrol car in traffic the tank drives over, once; another car is a car wrecked', () => {
    for (const style of ['police', 'sedan'] as const) {
      const t = tank();
      const car = t.traffic.addCar(t.edge, true, 1000 + 12, 'cautious');
      Object.assign(car, { style, stunned: 1e9, speed: 0 });
      cruise(t.game, 8, 2);
      expect(car.crushed, style).toBe(true);
      expect(t.wanted.takedowns, style).toBe(style === 'police' ? 1 : 0);
      if (style === 'police') expect(t.wanted.stars).toBe(3);
      // Nobody from the police saw the other: someone calls them.
      else expect(t.wanted.call).not.toBeNull();
    }
  });
});

describe('chase upkeep', () => {
  // The roadblock was marked done before it was placed, so a chase off the road at 60 s never
  // got one.
  it('puts up the roadblock once you’re back on a road, if there was none to put it on', () => {
    const t = town();
    chased(t);
    t.game.police = undefined;
    Object.assign(t.game.walker, { x: 200, z: -100 });
    atStars(t, 3);
    run(t.game, 2);
    expect(t.wanted.roadblock).toHaveLength(0);
    Object.assign(t.game.walker, { x: 2, z: -100 });
    run(t.game, 2);
    expect(t.wanted.roadblock).toHaveLength(2);
  });

  // A route that couldn't be found was asked for again every step: a whole-network search
  // each frame.
  it('waits before asking again for a route that could not be found', () => {
    let asked = 0;
    const car = new Car(specs.police);
    car.place(town().game.world, 0, 0, 0);
    const d = { stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 };
    for (let s = 0; s < 1; s += dt) followRoute(car, d, { x: 500, z: 500 }, dt, { route: () => (asked++, null), direct: 30, replan: wantedRules.replan, mayPlan: () => true });
    expect(asked).toBe(1);
  });

  // Audit AI2: close in, cruisers drove straight at you, into the buildings between.
  it('takes the roads even close in when a building stands in the straight line', () => {
    const car = new Car(specs.police);
    car.place(town().game.world, 0, 0, 0);
    const fresh = () => ({ stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 });
    const to = { x: 0, z: -40 };
    let asked = 0;
    const route = () => (asked++, [{ x: 0, z: 0 }, { x: 30, z: -20 }, to]);
    const options = (straight: boolean) => ({ route, direct: 60, replan: wantedRules.replan, mayPlan: () => true, straight: () => straight });
    // A clear line: straight at you, no route.
    expect(followRoute(car, fresh(), to, dt, options(true))).toBeNull();
    expect(asked).toBe(0);
    // A building in the way: round by the route.
    expect(followRoute(car, fresh(), to, dt, options(false))).not.toBeNull();
    expect(asked).toBe(1);
  });

  // Audit AI2: stuck time only ever added up, so a cruiser stuck now and then was moved away
  // long after it had got going again.
  it('forgets stuck time while it drives on freely', () => {
    const car = new Car(specs.police);
    car.place(town().game.world, 0, 0, 0);
    const d = { stuck: 0, reverse: 0, lost: 8, route: null, routeTo: null, along: 0, replan: 0 };
    const go = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    // Barely moving with the throttle down: it counts.
    const moving = (v: number) => (car.body.velocity = car.body.forward.scale(v));
    moving(0.5);
    for (let s = 0; s < 1; s += dt) unstick(d, car, go, dt);
    expect(d.lost).toBeGreaterThan(8.9);
    // Driving along: it wears off.
    moving(12);
    for (let s = 0; s < 5; s += dt) unstick(d, car, go, dt);
    expect(d.lost).toBeLessThan(4.5);
    for (let s = 0; s < 10; s += dt) unstick(d, car, go, dt);
    expect(d.lost).toBe(0);
  });
});

describe('in the air on foot', () => {
  // flying() knew only airplanes: hovering on a jet pack or as Steelsuit over a cruiser that
  // pulled up underneath read as standing still beside it.
  it('can’t be caught hovering above a cruiser', () => {
    const t = town();
    t.wanted.cell = null;
    let busted = 0;
    t.wanted.onBusted = () => busted++;
    chased(t);
    t.game.police = undefined;
    t.game.hero = 'steelsuit';
    Object.assign(t.game.walker, { x: 0, z: -100, y: 5, yaw: 0, airborne: true, flight: { velocity: new V3(0, 0, 0), boost: false } });
    const cruiser = t.wanted.pursuers[0];
    cruiser.physics.place(t.game.world, 2, -80, 0);
    cruiser.physics.body.wake();
    run(t.game, 12);
    expect(t.game.walker.flight).toBeTruthy();
    expect(busted).toBe(0);
  });
});

describe('busted', () => {
  it('puts you in the cell, sends your car home and ends the chase; a minute later you walk free', () => {
    const t = town();
    const p = drive(t.game);
    p.place(t.game.world, 2, -200, 0);
    p.body.wake();
    chased(t);
    const cruiser = t.wanted.pursuers[0];
    cruiser.physics.place(t.game.world, -2, -200, 0);
    stop(t.game, wantedRules.hunt[0].caught + 0.5);
    expect(t.wanted.state).toBe('jail');
    expect(t.game.notice).toContain('Busted!');
    expect(t.game.mode).toBe('foot');
    expect(near(t.game.walker, cell)).toBeLessThan(cell.half * Math.SQRT2);
    // Your Maluch is back on its spot, and nobody is chasing you.
    expect(near(at(t.game.entry('maluch')!), { x: 2, z: 0 })).toBeLessThan(1.5);
    expect(t.wanted.pursuers).toHaveLength(0);
    for (const e of t.game.vehicles) expect(e.siren ?? false).toBe(false);
    expect(t.wanted.objective()?.text).toMatch(/In jail · 0:5\d/);

    // Locked in: walking, travel, weapons and the pickup beside the bars all do nothing.
    run(t.game, 8, ['KeyW', 'KeyD']);
    expect(Math.abs(t.game.walker.x - cell.x)).toBeLessThan(cell.half + 0.05);
    expect(Math.abs(t.game.walker.z - cell.z)).toBeLessThan(cell.half + 0.05);
    t.game.travel({ x: 0, z: 0, yaw: 0 });
    run(t.game, dt);
    expect(near(t.game.walker, cell)).toBeLessThan(cell.half * Math.SQRT2 + 0.1);
    t.game.selectWeapon('pistol');
    expect(t.game.armory.current).toBe(null);
    Object.assign(t.game.walker, { x: cell.x + cell.half, z: cell.z });
    t.game.interact();
    expect(t.game.mode).toBe('foot');

    run(t.game, wantedRules.jail - 8 + 0.5);
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('Free to go');
    expect(near(t.game.walker, cell.door)).toBeLessThan(1);
    // Free: you can walk away from the cell.
    run(t.game, 2, ['KeyW']);
    expect(near(t.game.walker, cell)).toBeGreaterThan(cell.half + 1);
  });
});

describe('going easy at one star', () => {
  it('drives the cruiser at no more than three-quarters throttle and 80% of its top speed; at two stars, flat out', () => {
    for (const stars of [1, 2]) {
      const t = town();
      drive(t.game);
      chased(t);
      atStars(t, stars);
      const car = t.wanted.pursuers[0].physics as Car;
      // 150 m behind you on the street, facing north after you.
      car.place(t.game.world, 2, 150, 0);
      car.body.wake();
      let most = 0;
      cruise(t.game, 30, 3, () => (most = Math.max(most, car.controls.throttle)));
      if (stars === 1) expect(most).toBeLessThanOrEqual(0.75);
      else expect(most).toBeGreaterThan(0.9);
      // Going faster than 80% of its top speed: off the throttle at one star.
      car.body.velocity = car.body.forward.scale(car.spec.topSpeed * 0.85);
      cruise(t.game, 30, 2 * dt);
      if (stars === 1) expect(car.controls.throttle).toBe(0);
    }
  });
});

describe('nudges', () => {
  // Any bump into a patrol car in traffic was attacking the police: a fender-bender started a chase.
  it('a bump into a patrol car in traffic starts no chase; ramming it does', () => {
    for (const [speed, chase] of [
      [3, false],
      [8, true],
    ] as const) {
      const t = town();
      const car = patrol(t.traffic, t.edge, -40);
      car.stunned = 100;
      car.speed = 0;
      run(t.game, dt);
      const p = drive(t.game);
      // Behind it, nose to its tail, facing north into it.
      p.place(t.game.world, car.x, car.z + 5.5, 0);
      p.body.wake();
      p.body.velocity = p.body.forward.scale(speed);
      run(t.game, 1);
      expect(t.wanted.state, `${speed}`).toBe(chase ? 'chase' : 'clear');
    }
  });
});

/** A bush of `radius` m at (x, z), as the forest reports one: how deep a circle is into it. */
function bush(game: Simulation, x: number, z: number, radius: number) {
  game.bushes = { brush: (bx, bz, r) => Math.max(0, 1 - Math.hypot(bx - x, bz - z) / (radius + r)) };
}

describe('hiding in the bushes', () => {
  /** On foot 100 m east of the street, facing it, an officer in plain view at `officer` m east; chased at `stars`. */
  function inTheOpen(stars = 1, officer = 130) {
    const t = town();
    officers(t.game, { x: officer, z: 0 });
    Object.assign(t.game.walker, { x: 100, z: 0, yaw: Math.PI / 2 });
    t.wanted.startChase(t.game);
    atStars(t, stars);
    return t;
  }

  it('at one star, keeping still in a bush hides you from a cop 30 m off, and you lose them', () => {
    const t = inTheOpen();
    expect(t.game.notice).toContain('Quick, hide in the bushes!');
    run(t.game, 1);
    expect(t.wanted.objective()?.text).toBe('Wanted ★ · Lose them');
    bush(t.game, 100, 0, 1.5);
    run(t.game, 1);
    expect(t.wanted.objective()?.text).toMatch(/^Wanted ★ · In the bushes: \d+ s$/);
    run(t.game, wantedRules.hunt[0].escape);
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('You lost them!');
  });

  it('doesn’t hide you moving, within 8 m of a cop, or from three stars', () => {
    // Walking through a big bush.
    let t = inTheOpen();
    bush(t.game, 100, 0, 20);
    run(t.game, 1, ['KeyW']);
    expect(Math.abs(t.game.walker.x - 100)).toBeGreaterThan(0.5);
    expect(t.wanted.objective()?.text).toBe('Wanted ★ · Lose them');
    // Still, but 6 m from the officer.
    t = inTheOpen(1, 106);
    bush(t.game, 100, 0, 1.5);
    run(t.game, 1);
    expect(t.wanted.objective()?.text).toBe('Wanted ★ · Lose them');
    // Three stars.
    t = inTheOpen(3);
    bush(t.game, 100, 0, 1.5);
    run(t.game, 1);
    expect(t.wanted.objective()?.text).toBe('Wanted ★★★ · Lose them');
  });

  it('hides a car stopped with its middle in a bush, not one rolling through', () => {
    for (const rolling of [false, true]) {
      const t = town();
      officers(t.game, { x: 130, z: 0 });
      const p = drive(t.game);
      p.place(t.game.world, 100, 0, 0);
      p.body.wake();
      bush(t.game, 100, 0, rolling ? 20 : 2);
      t.wanted.startChase(t.game);
      if (rolling) cruise(t.game, 3, 1.5);
      else stop(t.game, 1.5);
      const text = t.wanted.objective()?.text;
      if (rolling) expect(text).toBe('Wanted ★ · Lose them');
      else expect(text).toMatch(/^Wanted ★ · In the bushes: \d+ s$/);
    }
  });
});

describe('official mayoral business', () => {
  const onStory = (t: ReturnType<typeof town>) => (t.game.mayoral = () => true);

  it('on a story mission, honking lets you off a pull-over', () => {
    const t = town();
    officers(t.game, { x: 14, z: -10 });
    drive(t.game);
    onStory(t);
    cruise(t.game, limit * 2.05, 1);
    expect(t.wanted.state).toBe('pullover');
    expect(t.game.notice).toContain('Honk');
    t.game.honked();
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('official mayoral business');
    expect(t.wanted.grace).toBeGreaterThan(wantedRules.grace - 0.1);
  });

  it('on a story mission, honking in a chase a cop can see ends it, and the cruiser switches off its siren', () => {
    const t = town();
    drive(t.game);
    onStory(t);
    chased(t);
    expect(t.game.notice).toContain('Honk');
    run(t.game, 0.5);
    expect(t.wanted.objective()?.text).toBe('Wanted ★ · Honk: official business');
    const cruiser = t.wanted.pursuers[0];
    t.game.honked();
    expect(t.wanted.state).toBe('clear');
    expect(t.game.notice).toContain('official mayoral business');
    expect(cruiser.siren).toBe(false);
  });

  it('does nothing off the story, on foot, unseen, or once you went for the police in this chase; the next chase it works', () => {
    // Off the story: the message says to hide instead.
    let t = town();
    drive(t.game);
    chased(t);
    expect(t.game.notice).not.toContain('Honk');
    expect(t.game.notice).toContain('hide in the bushes');
    t.game.honked();
    expect(t.wanted.state).toBe('chase');
    // On foot: no horn.
    t = town();
    onStory(t);
    chased(t);
    expect(t.game.notice).not.toContain('Honk');
    t.game.honked();
    expect(t.wanted.state).toBe('chase');
    // Unseen: they can't hear you.
    t = town();
    drive(t.game);
    onStory(t);
    chased(t);
    t.game.police = undefined;
    const p = t.game.current!.physics;
    p.place(t.game.world, 900, 400, 0);
    p.body.wake();
    run(t.game, 1);
    expect(t.wanted.objective()?.text).toContain('Hidden');
    t.game.honked();
    expect(t.wanted.state).toBe('chase');
    // Went for the police: no pass for the rest of this chase.
    t = town();
    drive(t.game);
    onStory(t);
    chased(t);
    t.game.offense('police');
    run(t.game, 0.5);
    expect(t.wanted.objective()?.text).toBe('Wanted ★ · Lose them');
    t.game.honked();
    expect(t.wanted.state).toBe('chase');
    // The next chase, it works again.
    t.wanted.callOff(t.game);
    t.wanted.startChase(t.game);
    run(t.game, 0.5);
    t.game.honked();
    expect(t.wanted.state).toBe('clear');
  });
});

describe('wrecking a car', () => {
  const targets = (g: Simulation, x: number, z: number) => (g as unknown as { targetsNear(x: number, z: number, r: number): Target[] }).targetsNear(x, z, 1);

  it('starts a chase when an officer sees a car in traffic shot to a wreck; one of your own vehicles doesn’t', () => {
    for (const whose of ['traffic', 'yours'] as const) {
      const t = town();
      officers(t.game, { x: 20, z: -5 });
      let at: { x: number; z: number };
      if (whose === 'traffic') {
        const car = t.traffic.addCar(t.edge, true, 1000 - 40, 'cautious');
        run(t.game, dt);
        at = { x: car.x, z: car.z };
      } else at = t.game.entry('maluch')!.physics.body.position;
      const hit = targets(t.game, at.x, at.z).find((x) => (x.kind === 'car' || x.kind === 'vehicle') && Math.hypot(x.x - at.x, x.z - at.z) < 3)!;
      // One shot big enough to wreck it, and nobody else hurt.
      hit.hit(5000, { x: 0, z: -1 }, new V3(hit.x, 1, hit.z), false, 'pistol');
      expect(hit.down?.(), whose).toBe(true);
      run(t.game, 0.2);
      expect(t.wanted.state, whose).toBe(whose === 'traffic' ? 'chase' : 'clear');
      if (whose === 'traffic') expect(t.wanted.stars).toBe(1);
    }
  });
});

// On one of Sergeant Ogden's missions, running someone over in the police cruiser got you chased,
// and being busted ended the mission.
describe('in a police, fire or military vehicle', () => {
  /** The town with you in a `model`, parked on the street in place of your Maluch. */
  function aboard(model: ModelId, watched = true) {
    const t = town();
    if (watched) officers(t.game, { x: 14, z: -10 });
    const you = t.game.entry('maluch')!;
    const spec = specs[model];
    const physics = spec.kind === 'car' ? new Car(spec) : spec.kind === 'plane' ? new Plane(spec) : null;
    if (!physics) throw new Error(model);
    physics.place(t.game.world, 2, 0, 0);
    t.game.addVehicle({ ...you, id: 'ride', model, spec, physics, dents: [] });
    t.game.mode = 'ride';
    expect(t.game.current!.model).toBe(model);
    return t;
  }
  const offenses = ['person', 'wreck', 'police', 'takedown', 'carjacking'] as const;

  // A rampage in a tank brings the police like any other; only speeding is let off.
  it('a military one is let off speeding, and nothing else', () => {
    for (const model of ['humvee', 'tank'] as const) {
      const t = aboard(model);
      cruise(t.game, limit * 2.5, 1);
      expect(t.wanted.state, model).toBe('clear');
    }
    for (const model of ['humvee', 'tank', 'apache', 'f16', 'spooky'] as const) {
      let t = aboard(model);
      t.game.offense('wreck');
      expect(t.wanted.state, `${model}, seen`).toBe('chase');
      t = aboard(model, false);
      t.game.offense('wreck');
      expect(t.wanted.call, `${model}, unseen`).not.toBeNull();
      expect(t.wanted.responders.length, `${model}, unseen`).toBeGreaterThan(0);
    }
  });

  it('in a police or fire one, nothing you do starts a chase or a call to the police', () => {
    for (const model of ['police', 'fireEngine', 'wildland'] as const)
      for (const watched of [true, false]) {
        const t = aboard(model, watched);
        for (let i = 0; i < 2; i++)
          for (const what of offenses) {
            t.game.offense(what);
            expect(t.wanted.state, `${model} ${what}`).toBe('clear');
          }
        expect(t.wanted.trouble, model).toBe(0);
        expect(t.wanted.call, model).toBeNull();
      }
  });

  it('is not for a pickup, nor once you get out', () => {
    let t = aboard('pickup');
    t.game.offense('person');
    expect(t.wanted.state).toBe('chase');
    t = aboard('police');
    t.game.mode = 'foot';
    Object.assign(t.game.walker, { x: 5, z: 0 });
    t.game.offense('person');
    expect(t.wanted.state).toBe('chase');
  });

  it('you’re not pulled over, siren off', () => {
    const t = aboard('police');
    expect(t.game.current!.siren).toBeFalsy();
    cruise(t.game, limit * 2.5, 1);
    expect(t.wanted.state).toBe('clear');
  });

  it('running someone down in the cruiser beside an officer leaves you be', () => {
    for (const model of ['police', 'pickup'] as const) {
      const t = aboard(model);
      // Standing on the street a few meters ahead of you.
      const p = t.traffic.addPerson(t.edge, true, 1000 + 6);
      Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
      t.game.current!.physics.place(t.game.world, 0, 0, 0);
      t.game.current!.physics.body.wake();
      cruise(t.game, 15, 1);
      expect(p.down, model).toBeGreaterThan(0);
      expect(t.wanted.state, model).toBe(model === 'police' ? 'clear' : 'chase');
    }
  });

  it('cruisers called to look around don’t go after you', () => {
    for (const model of ['police', 'pickup'] as const) {
      const t = aboard(model, false);
      t.game.mode = 'foot';
      t.game.offense('wreck');
      expect(t.wanted.responders.length).toBeGreaterThan(0);
      t.game.mode = 'ride';
      const c = t.wanted.responders[0].physics as Car;
      c.place(t.game.world, 2, 25, 0);
      run(t.game, 0.6);
      expect(t.wanted.state, model).toBe(model === 'police' ? 'clear' : 'chase');
    }
  });

  it('a chase already on carries on, and what you do in it counts', () => {
    const t = aboard('police');
    t.game.mode = 'foot';
    t.wanted.startChase(t.game);
    t.game.mode = 'ride';
    run(t.game, 0.5);
    expect(t.wanted.state).toBe('chase');
    t.game.offense('takedown');
    expect(t.wanted.stars).toBe(3);
  });
});

// A time trial past a patrol car ended in a chase.
describe('racing', () => {
  const offenses = ['person', 'wreck', 'police', 'takedown', 'carjacking'] as const;

  it('covers a timed race, a lap of Lagunitas Ridge and a race on foot', () => {
    const { game } = town();
    expect(game.racing).toBe(false);
    game.timedRace = () => true;
    expect(game.racing).toBe(true);
    game.timedRace = () => false;
    game.timedLap = () => true;
    expect(game.racing).toBe(true);
    game.timedLap = undefined;
    game.footRace = { over: false, walking: false } as Simulation['footRace'];
    expect(game.racing).toBe(true);
  });

  it('gets you no pull-over, chase or call, whatever you do', () => {
    for (const watched of [true, false]) {
      const t = town();
      if (watched) officers(t.game, { x: 14, z: -10 });
      drive(t.game);
      t.game.timedRace = () => true;
      cruise(t.game, limit * 2.5, 1);
      expect(t.wanted.state).toBe('clear');
      for (let i = 0; i < 2; i++)
        for (const what of offenses) {
          t.game.offense(what);
          expect(t.wanted.state, what).toBe('clear');
        }
      expect(t.wanted.trouble).toBe(0);
      expect(t.wanted.call).toBeNull();
    }
  });

  it('drops a pull-over as it starts, siren off', () => {
    const t = town();
    const car = patrol(t.traffic, t.edge, -40);
    drive(t.game);
    cruise(t.game, limit * 2.5, 0.6);
    expect(t.wanted.state).toBe('pullover');
    expect(car.siren).toBe(true);
    t.game.timedRace = () => true;
    cruise(t.game, limit * 2.5, wantedRules.pullOver + 1);
    expect(t.wanted.state).toBe('clear');
    expect(car.siren).toBe(false);
  });

  it('sends off cruisers called to look around', () => {
    const t = town();
    t.game.offense('wreck');
    expect(t.wanted.responders).toHaveLength(2);
    t.game.timedRace = () => true;
    run(t.game, 0.1);
    expect(t.wanted.call).toBeNull();
    expect(t.wanted.responders).toHaveLength(0);
  });

  it('leaves you 30 s to slow down after, but an offense counts at once', () => {
    const t = town();
    officers(t.game, { x: 14, z: -10 });
    drive(t.game);
    t.game.timedRace = () => true;
    run(t.game, 0.5);
    t.game.timedRace = () => false;
    cruise(t.game, limit * 2.5, 0.6);
    expect(t.wanted.state).toBe('clear');
    expect(t.wanted.grace).toBeGreaterThan(wantedRules.grace - 1);
    t.game.offense('police');
    expect(t.wanted.state).toBe('chase');
  });

  it('doesn’t shake off a chase already on', () => {
    const t = town();
    drive(t.game);
    t.wanted.startChase(t.game);
    t.game.timedRace = () => true;
    run(t.game, 0.5);
    expect(t.wanted.state).toBe('chase');
    t.game.offense('takedown');
    expect(t.wanted.stars).toBe(3);
  });
});

describe('someone calls the police', () => {
  const R = wantedRules.calls;
  /** Two people hit, nobody from the police watching: a call. */
  function twoHit(t: ReturnType<typeof town>) {
    t.game.offense('person');
    run(t.game, R.gap + 0.1);
    t.game.offense('person');
  }

  it('comes for two people hit, or one car blown up; not for one person, one car taken, or two a minute apart', () => {
    // One person hit, one car taken: separately, no call.
    for (const what of ['person', 'carjacking'] as const) {
      const t = town();
      t.game.offense(what);
      run(t.game, 1);
      expect(t.wanted.call, what).toBeNull();
      expect(t.wanted.responders).toHaveLength(0);
    }
    // Two people hit, 2 s apart: two quiet cruisers 250–400 m away.
    let t = town();
    twoHit(t);
    expect(t.game.notice).toContain('Someone called the police!');
    expect(t.wanted.call).not.toBeNull();
    expect(t.wanted.state).toBe('clear');
    expect(t.wanted.responders).toHaveLength(2);
    for (const e of t.wanted.responders) {
      expect(e.siren).toBe(false);
      expect(e.model).toBe('police');
      const d = near(at(e), { x: 5, z: 0 });
      expect(d).toBeGreaterThan(R.spawn[0] - 10);
      expect(d).toBeLessThan(R.spawn[1] + 10);
    }
    // One car in traffic blown up, nobody watching.
    t = town();
    const car = t.traffic.addCar(t.edge, true, 1000 - 40, 'cautious');
    run(t.game, dt);
    t.game.blast(new V3(car.x, car.y + 0.5, car.z), { radius: 6, damage: 2000, shove: 2 });
    run(t.game, 0.5);
    expect(car.health).toBeLessThanOrEqual(0);
    expect(t.wanted.responders).toHaveLength(2);
    // One hit, a minute's wait, another: the first has faded.
    t = town();
    t.game.offense('person');
    run(t.game, 60);
    t.game.offense('person');
    run(t.game, 0.5);
    expect(t.wanted.call).toBeNull();
  });

  it('comes slowly, by the road, and a chase at one star with them all if they find you where you were', () => {
    const t = town();
    twoHit(t);
    const scene = { x: t.game.walker.x, z: t.game.walker.z };
    const last = new Map(t.wanted.responders.map((e) => [e, { x: at(e).x, z: at(e).z }]));
    // Not within 40 m inside 20 s, and never moved closer.
    for (let s = 0; s < 20; s += 0.5) {
      run(t.game, 0.5);
      for (const e of t.wanted.responders) {
        expect(near(at(e), scene), `${s} s`).toBeGreaterThan(R.there);
        expect(near(at(e), last.get(e)!)).toBeLessThan(R.pace * 0.5 + 3);
        last.set(e, { x: at(e).x, z: at(e).z });
      }
    }
    const came = [...t.wanted.responders];
    for (let s = 0; s < 40 && t.wanted.state === 'clear'; s += 0.5) run(t.game, 0.5);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(1);
    expect(t.wanted.responders).toHaveLength(0);
    expect(t.wanted.call).toBeNull();
    for (const e of came) {
      expect(t.wanted.pursuers).toContain(e);
      expect(e.siren).toBe(true);
    }
  });

  it('gives up after 2 minutes if you’re out of sight, and the cruisers go', () => {
    const t = courtyardTown();
    twoHit(t);
    const came = t.wanted.responders.map((e) => e.id);
    hideInCourtyard(t);
    run(t.game, 60);
    // They got there and are looking around.
    expect(t.wanted.call!.looking).toBeGreaterThan(0);
    run(t.game, R.give - 60 + 0.5);
    expect(t.wanted.state).toBe('clear');
    expect(t.wanted.call).toBeNull();
    expect(t.wanted.responders).toHaveLength(0);
    expect(t.game.notice).toContain('The police stopped looking');
    // Gone once you can't see them: you far off.
    Object.assign(t.game.walker, { x: 150, z: -2000 });
    run(t.game, 1);
    for (const id of came) expect(t.game.entry(id), id).toBeUndefined();
  });

  it('sends one more for each further call, to where you are now, up to four', () => {
    const t = courtyardTown();
    twoHit(t);
    hideInCourtyard(t);
    run(t.game, 5);
    expect(t.wanted.call!.left).toBeLessThan(R.give - 4);
    twoHit(t);
    expect(t.wanted.responders).toHaveLength(3);
    expect(near(t.wanted.call!, { x: 150, z: 0 })).toBeLessThan(1);
    expect(t.wanted.call!.left).toBeCloseTo(R.give, 0);
    run(t.game, R.gap + 0.1);
    twoHit(t);
    expect(t.wanted.responders).toHaveLength(4);
    run(t.game, R.gap + 0.1);
    twoHit(t);
    expect(t.wanted.responders).toHaveLength(4);
  });

  it('goes at once when the police are called off for a match', () => {
    const t = town();
    twoHit(t);
    const came = t.wanted.responders.map((e) => e.id);
    t.wanted.callOff(t.game);
    expect(t.wanted.call).toBeNull();
    expect(t.wanted.responders).toHaveLength(0);
    for (const id of came) expect(t.game.entry(id)).toBeUndefined();
  });
});
