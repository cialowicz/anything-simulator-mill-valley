// Hero Headquarters up top, on the real map (specs/53-hero-headquarters.md#acceptance-checks): the
// express elevator, the observation lounge and its terrace, the side stairs down to the aircraft
// level, and the F-16s and Apaches parked there.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import { millValleyLayout, type Layout, type ParkingSpot } from '../../src/gameplay/fleet';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Plane } from '../../src/physics/plane';
import { heliRules } from '../../src/physics/helicopter';
import { V3 } from '../../src/physics/math';
import { heroHQAircraft, heroHQCeiling, heroHQCrownDoors, heroHQFloor, heroHQLiftDoor, heroHQRules as r, heroHQSolid, heroHQStops, liftRide, runwayDeck, toRunway, toSite } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const dt = 1 / 60;
const D = T.plaza + r.deck,
  O = T.plaza + r.observation;
/** A runway-frame point (across, along) in world meters. */
const rw = (x: number, z: number) => {
  const [sx, , sz] = toSite([x, 0, z]);
  return { x: T.x + sx, z: T.z + sz };
};
const aircraft = heroHQAircraft();

/** The aircraft up top and nothing else, you on foot at `start`. */
function game(start: { x: number; z: number; y: number }, extra: ParkingSpot[] = []) {
  const vehicles: ParkingSpot[] = [
    ...aircraft.f16.map((p, i) => ({ id: `hq-f16-${i}`, model: 'f16' as const, x: T.x + p.x, z: T.z + p.z, y: T.plaza + p.y, yaw: p.yaw })),
    ...aircraft.apache.map((p, i) => ({ id: `hq-apache-${i}`, model: 'apache' as const, x: T.x + p.x, z: T.z + p.z, y: T.plaza + p.y, yaw: p.yaw })),
    ...extra,
  ];
  const layout: Layout = {
    start: { x: start.x, z: start.z, yaw: 0 },
    vehicles,
    yours: vehicles[0].id,
    onRunway: () => false,
    bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 },
    places: [],
  };
  const g = new Simulation(world, layout);
  g.resume();
  g.placeWalker(start);
  return g;
}

/** Whether a world point is on the runway's surface (not the lounge high over it). */
function onRunway(x: number, y: number, z: number) {
  const [u, v] = toRunway(x - T.x, z - T.z);
  const deck = runwayDeck(v);
  return Math.abs(u) < r.runway.width / 2 && deck !== null && Math.abs(y - T.plaza - deck) < 3;
}

/** Walks through `route` (world points), failing at the first one it can't reach; checks `each` every step. */
function walk(g: Simulation, route: { x: number; z: number }[], each?: () => void) {
  const w = g.walker;
  for (const p of route) {
    for (let t = 0; t < 30 && Math.hypot(p.x - w.x, p.z - w.z) > 0.5; t += dt) {
      w.yaw = Math.atan2(-(p.x - w.x), -(p.z - w.z));
      g.step(dt, new Set(['KeyW']));
      each?.();
    }
    expect(Math.hypot(p.x - w.x, p.z - w.z), `to ${(p.x - T.x).toFixed(1)}, ${(p.z - T.z).toFixed(1)}`).toBeLessThan(1);
  }
  for (let t = 0; t < 0.5; t += dt) g.step(dt, new Set());
}

/**
 * To an aircraft's nearer door round its nose, from 4 m out beside it (not into its body or wing),
 * and the way back out the same way.
 */
function toDoor(g: Simulation, id: string) {
  const w = g.walker;
  const c = g.entry(id)!.physics.body.position;
  const doors = [-1, 1].map((sd) => g.entryPoint(id, sd)).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z));
  const d = doors[0];
  const out = Math.hypot(d.x - c.x, d.z - c.z) || 1;
  const f = g.entry(id)!.physics.body.forward;
  const ahead = Math.hypot(f.x, f.z) || 1;
  const nose = { x: c.x + (f.x / ahead) * 13, z: c.z + (f.z / ahead) * 13 },
    beside = { x: d.x + ((d.x - c.x) / out) * 4, z: d.z + ((d.z - c.z) / out) * 4 };
  return { there: [nose, beside, { x: d.x, z: d.z }], back: [beside, nose] };
}

/** E at the elevator's doors opens its panel; picking stop `to` rides there. The time the ride took. */
function ride(g: Simulation, to: number) {
  g.interact();
  g.chooseLift(to);
  let t = 0;
  for (; t < 20 && g.lift !== null; t += dt) g.step(dt, new Set());
  return t;
}

const door = heroHQLiftDoor();
const lobbyStand = { x: T.x + door.stand.x, z: T.z + door.stand.z, y: T.plaza };
const deckStand = { ...lobbyStand, y: O };

describe('the plan up top', () => {
  it('rides lobby to deck in 12 s at most, top speed 60 m/s', () => {
    const ride = liftRide(0, r.observation);
    expect(ride.duration).toBeLessThanOrEqual(12);
    expect(ride.height(0)).toBe(0);
    expect(ride.height(ride.duration)).toBeCloseTo(r.observation, 6);
    let fastest = 0;
    for (let t = 0; t < ride.duration; t += 0.05) fastest = Math.max(fastest, (ride.height(t + 0.05) - ride.height(t)) / 0.05);
    expect(fastest).toBeLessThanOrEqual(r.lift.speed + 1e-6);
    // And back down, the same.
    const down = liftRide(r.observation, 0);
    expect(down.height(down.duration / 2)).toBeCloseTo(r.observation / 2, 6);
  });

  it('stops at the lobby, the launch platform and the observation deck', () => {
    expect(heroHQStops.map((s) => s.name)).toEqual(['Grand Lobby', 'Launch Platform', 'Observation Deck']);
    expect(heroHQStops.map((s) => s.y)).toEqual([0, r.launch, r.observation]);
  });

  it('has the vestibule level with the lounge, and four doors in the glass', () => {
    const vest = heroHQFloor(door.stand.x, door.stand.z, r.observation + 1)!;
    const [lx, , lz] = toSite([0, 0, 25]);
    const lounge = heroHQFloor(lx, lz, r.observation + 1)!;
    expect(Math.abs(vest.y - lounge.y)).toBeLessThanOrEqual(0.02);
    expect(vest.y).toBeCloseTo(r.observation, 6);
    expect(heroHQCrownDoors()).toHaveLength(4);
  });

  it('parks both F-16s on the apron at the runway’s height, off the runway, joined to its start', () => {
    for (const p of aircraft.f16) {
      const f = heroHQFloor(p.x, p.z, r.deck + 1)!;
      expect(f.floor.name).toBe('apron');
      expect(Math.abs(f.y - r.deck)).toBeLessThanOrEqual(0.02);
      const [u] = toRunway(p.x, p.z);
      // A wingspan clear of the runway's edge.
      expect(-r.runway.width / 2 - u).toBeGreaterThan((specs.f16 as PlaneSpec).wingspan / 2);
    }
    // The apron meets the runway's edge on the level, all along the bays.
    for (const v of [-56, -32]) {
      const [sx, , sz] = toSite([-r.runway.width / 2 - 0.5, 0, v]);
      const [tx, , tz] = toSite([-r.runway.width / 2 + 0.5, 0, v]);
      expect(heroHQFloor(sx, sz, r.deck + 1)!.y).toBeCloseTo(r.deck, 6);
      expect(heroHQFloor(tx, tz, r.deck + 1)!.y).toBeCloseTo(r.deck, 6);
    }
  });

  it('decks the helipad’s side from the runway’s parapet out, round the north-east stair’s foot', () => {
    // Every point beside the runway on the north-east side, from its parapet to the helipad, is deck.
    for (let x = r.runway.width / 2 + 0.5; x < r.helipad.x[1]; x += 1)
      for (let z = r.helipad.z[0] + 0.5; z < r.helipad.z[1]; z += 1) {
        const [sx, , sz] = toSite([x, 0, z]);
        const f = heroHQFloor(sx, sz, r.deck + 1);
        if (f?.floor.name.startsWith('north-east stair')) continue;
        expect(f?.y, `deck at ${x}, ${z}`).toBeCloseTo(r.deck, 6);
      }
    // And a parapet stands between it and the runway the whole way.
    for (let z = r.helipad.z[0] + 0.5; z < r.helipad.z[1]; z += 1) {
      const [sx, , sz] = toSite([r.runway.width / 2 + 0.15, 0, z]);
      expect(heroHQSolid(sx, sz, 0.1, r.deck + 0.2, r.deck + 1.2), `parapet at ${z}`).not.toBeNull();
    }
  });

  it('keeps each Apache’s rotor 25 m from the runway and 10 m from the tower', () => {
    const rotor = 7.4;
    for (const p of aircraft.apache) {
      const [u] = toRunway(p.x, p.z);
      expect(heroHQFloor(p.x, p.z, r.deck + 1)!.floor.name).toBe('helipad');
      expect(u - rotor - r.runway.width / 2).toBeGreaterThanOrEqual(25);
      expect(u - rotor - r.shaft.across).toBeGreaterThanOrEqual(10);
      // And clear of the crown's rim overhead, roof and all, by 5 m.
      expect(Math.hypot(p.x, p.z) - rotor - (r.crown.radius + 3)).toBeGreaterThanOrEqual(5);
    }
  });

  it('asks from the sky find the ground under the decks, not the decks', () => {
    // A point on the forecourt, under the apron.
    const [x, , z] = toSite([-40, 0, -20]);
    expect(heroHQFloor(x, z, r.deck + 1)!.floor.name).toBe('apron');
    const top = world.ground(T.x + x, T.z + z, 1e4).y;
    expect(top).toBeLessThan(T.plaza + 50);
    expect(world.ground(T.x + x, T.z + z, D + 1).y).toBeCloseTo(D, 6);
  });

  it('has the decks’ and the crown’s undersides overhead', () => {
    const [x, , z] = toSite([-40, 0, -20]);
    expect(heroHQCeiling(x, z, r.deck - 20)).toBeCloseTo(r.deck - 2.5, 6);
    // The lounge's ceiling round the Mission Room, and the room's own over the middle (specs/57-rescues.md#the-mission-room).
    expect(heroHQCeiling(r.missionRoom.radius + 3, 0, r.observation + 1)).toBeCloseTo(r.observation + r.crown.ceiling, 6);
    expect(heroHQCeiling(0, 0, r.observation + 1)).toBeCloseTo(r.observation + r.missionRoom.height, 6);
    expect(heroHQCeiling(0, 0, r.roof + 1)).toBe(Infinity);
  });

  it('puts the F-16s and the Apaches in the game’s fleet', () => {
    const ids = millValleyLayout(world).vehicles.filter((v) => v.id.startsWith('hq-')).map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(['hq-f16-0', 'hq-f16-1', 'hq-apache-0', 'hq-apache-1']));
  });
});

describe('the elevator', () => {
  it('rides from the lobby to the vestibule within 12 s and back, on E', () => {
    const g = game(lobbyStand);
    expect(g.eAction()).toEqual({ kind: 'lift' });
    const up = ride(g, 2);
    expect(up).toBeLessThanOrEqual(12.1);
    const w = g.walker;
    expect(Math.hypot(w.x - deckStand.x, w.z - deckStand.z)).toBeLessThan(0.3);
    expect(w.y).toBeCloseTo(O, 1);
    // Still there a moment later: standing on the vestibule's floor.
    for (let t = 0; t < 1; t += dt) g.step(dt, new Set());
    expect(w.y).toBeCloseTo(O, 1);
    expect(g.eAction()).toEqual({ kind: 'lift' });
    const down = ride(g, 0);
    expect(down).toBeLessThanOrEqual(12.1);
    expect(w.y).toBeCloseTo(T.plaza, 1);
    expect(Math.hypot(w.x - lobbyStand.x, w.z - lobbyStand.z)).toBeLessThan(0.3);
  });

  it('carries you up the tube: partway, you’re in it, higher than the lobby', () => {
    const g = game(lobbyStand);
    g.interact();
    g.chooseLift(2);
    for (let t = 0; t < 5; t += dt) g.step(dt, new Set());
    const [ex, , ez] = toSite([r.elevator.x, 0, r.elevator.z]);
    expect(Math.hypot(g.walker.x - T.x - ex, g.walker.z - T.z - ez)).toBeLessThan(0.5);
    expect(g.walker.y).toBeGreaterThan(T.plaza + 100);
    expect(g.walker.y).toBeLessThan(O);
    // Nothing to do with E on the way.
    expect(g.eAction()).toBeNull();
  });

  it('isn’t offered away from its doors, or from a car', () => {
    const g = game({ ...lobbyStand, x: lobbyStand.x + 6 });
    expect(g.eAction()?.kind).not.toBe('lift');
  });
});

describe('the lounge, the terrace and the side stairs', () => {
  it('walks out of the vestibule, through the lounge onto the terrace, and can’t walk off it', () => {
    const g = game(deckStand);
    walk(g, [rw(-26.5, -4.75), rw(-21, -4.75), rw(-10, 0)]);
    expect(g.walker.y).toBeCloseTo(O, 1);
    // Out through a door to the terrace.
    const [a0, a1] = heroHQCrownDoors()[0];
    const a = (a0 + a1) / 2;
    const at = (rr: number) => ({ x: T.x + Math.cos(a) * rr, z: T.z + Math.sin(a) * rr });
    walk(g, [at(30), at(40)]);
    expect(g.walker.y).toBeCloseTo(O, 1);
    // On toward the edge: the parapet holds.
    const w = g.walker;
    w.yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    for (let t = 0; t < 5; t += dt) g.step(dt, new Set(['KeyW']));
    expect(Math.hypot(w.x - T.x, w.z - T.z)).toBeLessThan(r.crown.radius);
    expect(w.y).toBeCloseTo(O, 1);
  });

  it('can’t walk out through the lounge’s glass between its doors', () => {
    const g = game(deckStand);
    walk(g, [rw(-26.5, -4.75), rw(-21, -4.75), rw(-10, 0)]);
    const [, a1] = heroHQCrownDoors()[0];
    const [b0] = heroHQCrownDoors()[1];
    const a = (a1 + b0) / 2;
    walk(g, [{ x: T.x + Math.cos(a) * 30, z: T.z + Math.sin(a) * 30 }]);
    const w = g.walker;
    w.yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    for (let t = 0; t < 6; t += dt) g.step(dt, new Set(['KeyW']));
    expect(Math.hypot(w.x - T.x, w.z - T.z)).toBeLessThan(r.crown.glass);
  });

  it('goes down the south-west stair to both F-16s, up again and down the north-east stair to both Apaches, never on the runway', () => {
    const g = game(deckStand);
    const w = g.walker;
    let strayed = false;
    const check = () => {
      if (onRunway(w.x, w.y, w.z)) strayed = true;
    };
    const down = (sx: number) => {
      const inner = sx * 19.2,
        outer = sx * 21.2;
      return [rw(inner, -8), rw(inner, -12), rw(inner, -20), rw(outer, -20), rw(outer, -12), rw(inner, -12), rw(inner, -20), rw(outer, -20), rw(outer, -12), rw(sx * 24, -12)];
    };
    walk(g, [rw(-26.5, -4.75), rw(-21, -4.75), rw(-19.2, -6)], check);
    walk(g, down(-1), check);
    expect(w.y).toBeCloseTo(D, 1);
    // Beside each F-16's cockpit, where E boards it.
    for (const id of ['hq-f16-1', 'hq-f16-0']) {
      const e = g.entry(id)!;
      const p = e.physics.body.position;
      expect(p.y).toBeLessThan(D + 4);
      expect(p.y).toBeGreaterThan(D);
      const route = toDoor(g, id);
      walk(g, route.there, check);
      expect(g.eAction()).toMatchObject({ kind: 'target', id });
      walk(g, route.back, check);
    }
    // Back up the south-west stair, across the lounge and down the north-east one.
    walk(g, [rw(-30, -16), rw(-24, -12), ...down(-1).reverse().slice(1)], check);
    expect(w.y).toBeCloseTo(O, 1);
    // Round the Mission Room in the middle of the lounge.
    walk(g, [rw(-12, -9), rw(0, -11.5), rw(12, -9), rw(19.2, -6)], check);
    walk(g, [...down(1), rw(30, -12)], check);
    expect(w.y).toBeCloseTo(D, 1);
    for (const id of ['hq-apache-0', 'hq-apache-1']) {
      const route = toDoor(g, id);
      walk(g, route.there, check);
      expect(g.eAction()).toMatchObject({ kind: 'target', id });
      walk(g, route.back, check);
    }
    expect(strayed).toBe(false);
  });
});

describe('the aircraft level', () => {
  it('an F-16 at full throttle from the runway’s start leaves the ramp and climbs away above its stall speed', () => {
    const spec = specs.f16 as PlaneSpec;
    const plane = new Plane(spec);
    const start = rw(0, r.runway.start + 10);
    // Nose along the runway: the runway frame's +z on the site.
    const [fx, , fz] = toSite([0, 0, 1]);
    plane.place(world, start.x, start.z, Math.atan2(-fx, -fz), D + 2);
    plane.body.wake();
    expect(plane.body.position.y).toBeLessThan(D + 4);
    const stall = Math.sqrt((2 * spec.mass * 9.81) / (1.225 * spec.wingArea * spec.maxLift));
    let left = false,
      lowest = Infinity,
      climbing = false,
      rolledOffSide = false;
    for (let t = 0; t < 40 && !plane.crashed; t += 1 / 120) {
      const p = plane.body.position;
      const [u, v] = toRunway(p.x - T.x, p.z - T.z);
      const end = r.runway.level + r.runway.ramp;
      if (v < end && Math.abs(u) > r.runway.width / 2) rolledOffSide = true;
      if (v > end) left = true;
      // Full throttle, straight, and pulled up once past the ramp's end.
      plane.controls = { ...plane.controls, throttle: 1, brake: 0, pitch: left ? 0.6 : 0, roll: 0, yaw: 0, steer: 0 };
      plane.step(1 / 120, world);
      if (left) {
        lowest = Math.min(lowest, p.y);
        if (plane.body.velocity.y > 2 && plane.body.velocity.length() > stall) climbing = true;
      }
      if (climbing) break;
    }
    expect(plane.crashed, plane.crashReason).toBe(false);
    expect(rolledOffSide).toBe(false);
    expect(left).toBe(true);
    expect(climbing).toBe(true);
    expect(D - lowest).toBeLessThan(120);
  });

  it('an Apache lifts straight off its pad, clear of everything', () => {
    const p = aircraft.apache[0];
    const g = game({ x: T.x + p.x + 8, z: T.z + p.z, y: D });
    g.enterVehicle('hq-apache-0');
    const e = g.entry('hq-apache-0')!;
    const y0 = e.physics.body.position.y;
    expect(y0).toBeGreaterThan(D - 0.5);
    // The rotor spools up, then W raises the collective.
    const lift = heliRules.spoolUp + 1;
    for (let t = 0; t < lift + 12; t += dt) {
      g.step(dt, new Set(t < lift ? [] : t < lift + 7 ? ['KeyW'] : ['Space']));
    }
    const b = e.physics.body.position;
    expect(b.y).toBeGreaterThan(y0 + 20);
    expect(Math.hypot(b.x - T.x - p.x, b.z - T.z - p.z)).toBeLessThan(15);
    expect(g.mode).toBe('hq-apache-0');
    expect((e.physics as Plane).crashed).toBe(false);
  });
});

describe('collision up top', () => {
  it('stops Steelsuit flying up under the apron', () => {
    const at = rw(-40, -40);
    const g = game({ ...at, y: D - 60 });
    g.hero = 'steelsuit';
    g.walker.airborne = true;
    g.walker.flight = { velocity: new V3(0, 20, 0), boost: false } as never;
    for (let t = 0; t < 6; t += dt) g.step(dt, new Set(['Space']));
    // Its head just under the slab's underside, not through it onto the deck.
    expect(g.walker.y + 1.6).toBeLessThanOrEqual(D - 2.5);
    expect(g.walker.y).toBeGreaterThan(D - 2.5 - 3);
    expect(Math.hypot(g.walker.x - at.x, g.walker.z - at.z)).toBeLessThan(3);
  });

  it('crashes a plane flown into the shaft', () => {
    const spec = specs.plane as PlaneSpec;
    const plane = new Plane(spec);
    const from = rw(0, -400);
    plane.place(world, from.x, from.z, 0, 1e4);
    const [fx, , fz] = toSite([0, 0, 1]);
    plane.body.wake();
    plane.body.position = new V3(from.x, T.plaza + 200, from.z);
    plane.body.velocity = new V3(fx * 60, 0, fz * 60);
    plane.airborne = true;
    plane.engine = 0.7;
    for (let t = 0; t < 12 && !plane.crashed; t += 1 / 120) {
      plane.controls = { ...plane.controls, throttle: 0.7, brake: 0, pitch: 0, roll: 0, yaw: 0, steer: 0 };
      // Held level, straight at it.
      plane.body.velocity = new V3(fx * 60, 0, fz * 60);
      plane.step(1 / 120, world);
    }
    expect(plane.crashed).toBe(true);
  });
});
