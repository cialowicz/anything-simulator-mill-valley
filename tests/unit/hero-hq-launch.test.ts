// Hero Headquarters' launch platform, on the real map (specs/53-hero-headquarters.md#acceptance-checks):
// the elevator's middle stop and its floor panel, and the launch itself, for a human and for
// heroes who fly or glide.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { Simulation } from '../../src/gameplay/simulation';
import type { Layout } from '../../src/gameplay/fleet';
import type { HeroId } from '../../src/gameplay/heroes';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Plane } from '../../src/physics/plane';
import { V3 } from '../../src/physics/math';
import { heroHQLaunchSpot, heroHQLegs, heroHQLiftDoor, heroHQRules as r, heroHQSolid, heroHQStops, toSite } from '../../src/world/hero-hq-site';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const T = r.site;
const dt = 1 / 60;
const spot = heroHQLaunchSpot();
const spotAt = { x: T.x + spot.x, z: T.z + spot.z, y: T.plaza + r.launch };

function game(start: { x: number; z: number; y: number }, hero?: HeroId) {
  const layout: Layout = {
    start: { x: start.x, z: start.z, yaw: 0 },
    vehicles: [],
    yours: '',
    onRunway: () => false,
    bounds: { minX: -20000, maxX: 20000, minZ: -20000, maxZ: 20000 },
    places: [],
  };
  const g = new Simulation(world, layout);
  g.resume();
  if (hero) g.hero = hero;
  g.placeWalker(start);
  return g;
}

const stand = (faces: 1 | -1, y: number) => {
  const d = heroHQLiftDoor(1.5, faces);
  return { x: T.x + d.stand.x, z: T.z + d.stand.z, y: T.plaza + y };
};

/** Steps until `done` or `seconds` pass. */
function run(g: Simulation, seconds: number, done: () => boolean = () => false, keys: string[] = []) {
  for (let t = 0; t < seconds && !done(); t += dt) g.step(dt, new Set(keys));
}

describe('the elevator’s middle stop', () => {
  it('has three stops, the launch platform between the lobby and the deck', () => {
    expect(heroHQStops.map((s) => s.name)).toEqual(['Grand Lobby', 'Launch Platform', 'Observation Deck']);
    expect(heroHQStops[1].y).toBe(r.launch);
  });

  it('opens a floor panel on E; from the lobby, Launch Platform rides up and opens onto the walkway', () => {
    const g = game(stand(-1, 0));
    expect(g.eAction()).toMatchObject({ kind: 'lift' });
    g.interact();
    expect(g.liftPanel).toEqual({ from: 0 });
    // The stop you're at can't be picked.
    g.chooseLift(0);
    expect(g.lift).toBeNull();
    g.chooseLift(1);
    expect(g.liftPanel).toBeNull();
    run(g, 15, () => g.lift === null);
    const w = g.walker,
      at = stand(1, r.launch);
    expect(Math.hypot(w.x - at.x, w.z - at.z)).toBeLessThan(0.3);
    expect(w.y).toBeCloseTo(at.y, 1);
    run(g, 1);
    expect(w.y).toBeCloseTo(at.y, 1);
    // Back at its doors on the walkway, E offers the panel again.
    expect(g.eAction()).toMatchObject({ kind: 'lift' });
  });

  it('from the deck, Launch Platform rides down to it', () => {
    const g = game(stand(-1, r.observation));
    g.interact();
    expect(g.liftPanel).toEqual({ from: 2 });
    g.chooseLift(1);
    run(g, 15, () => g.lift === null);
    expect(g.walker.y).toBeCloseTo(T.plaza + r.launch, 1);
  });

  it('closes the panel on E again, or walking away', () => {
    const g = game(stand(-1, 0));
    g.interact();
    g.interact();
    expect(g.liftPanel).toBeNull();
    g.interact();
    expect(g.liftPanel).not.toBeNull();
    // Out of the doors' way and off.
    g.walker.yaw = Math.atan2(-heroHQLiftDoor().facing.x, -heroHQLiftDoor().facing.z);
    run(g, 3, () => false, ['KeyW']);
    expect(g.liftPanel).toBeNull();
  });

  it('walks from the elevator along the walkway to the launch spot', () => {
    const g = game(stand(1, r.launch));
    const w = g.walker;
    for (let t = 0; t < 20 && Math.hypot(spotAt.x - w.x, spotAt.z - w.z) > 0.4; t += dt) {
      w.yaw = Math.atan2(-(spotAt.x - w.x), -(spotAt.z - w.z));
      g.step(dt, new Set(['KeyW']));
    }
    expect(Math.hypot(spotAt.x - w.x, spotAt.z - w.z)).toBeLessThan(0.6);
    expect(w.y).toBeCloseTo(spotAt.y, 1);
    expect(g.eAction()).toEqual({ kind: 'launch' });
  });

  it('keeps you on the platform: its rim stops you at the tip', () => {
    const g = game(spotAt);
    const w = g.walker;
    w.yaw = Math.atan2(-spot.heading.x, -spot.heading.z);
    run(g, 5, () => false, ['KeyW']);
    expect(w.y).toBeCloseTo(spotAt.y, 1);
  });
});

describe('riding together', () => {
  it('takes along anyone on the lit square when someone else’s ride leaves, side by side', () => {
    const d = heroHQLiftDoor();
    const base = stand(-1, 0);
    // Across the doors from the stand spot.
    const side = { x: -d.facing.z, z: d.facing.x };
    const g = game({ ...base, x: base.x + side.x * 0.8, z: base.z + side.z * 0.8 });
    // A friend picked the deck a moment ago.
    expect(g.joinLift(0, 2, 0.3)).toBe(true);
    expect(g.lift).toMatchObject({ from: 0, to: 2 });
    run(g, 2);
    const [ex, , ez] = toSite([r.elevator.x, 0, r.elevator.z]);
    const w = g.walker;
    // Beside the middle of the cabin, not on it, where the friend stands.
    const off = Math.hypot(w.x - T.x - ex, w.z - T.z - ez);
    expect(off).toBeGreaterThan(0.5);
    expect(off).toBeLessThan(1.1);
    run(g, 15, () => g.lift === null);
    expect(w.y).toBeCloseTo(T.plaza + r.observation, 1);
    const at = stand(-1, r.observation);
    expect(Math.hypot(w.x - at.x, w.z - at.z)).toBeCloseTo(0.8, 1);
  });

  it('leaves behind anyone off the square, at another stop, or a ride already well under way', () => {
    const base = stand(-1, 0);
    const d = heroHQLiftDoor();
    expect(game({ ...base, x: base.x - d.facing.x * 2, z: base.z - d.facing.z * 2 }).joinLift(0, 2, 0.3)).toBe(false);
    expect(game(base).joinLift(1, 2, 0.3)).toBe(false);
    expect(game(base).joinLift(0, 2, 3)).toBe(false);
  });

  it('tells others about your ride in your pose', () => {
    const g = game(stand(-1, 0));
    g.interact();
    g.chooseLift(1);
    run(g, 1);
    expect(g.lift).toMatchObject({ from: 0, to: 1 });
    expect(g.lift!.t).toBeCloseTo(1, 1);
  });
});

describe('the launch platform’s rim', () => {
  it('stops you at every edge but where the walkway joins', () => {
    const LP = r.launchPad;
    const L = r.launch;
    const edge = (x: number, z: number) => {
      const [sx, , sz] = toSite([x, 0, z]);
      return heroHQSolid(sx, sz, 0.3, L + 0.2, L + 1.5) !== null;
    };
    // Along both long edges and the tip, every 0.5 m.
    for (let z = LP.pad.z[0] + 0.3; z < LP.pad.z[1]; z += 0.5) {
      expect(edge(LP.pad.x[0], z), `outer edge at ${z}`).toBe(true);
      expect(edge(LP.pad.x[1], z), `shaft-side edge at ${z}`).toBe(true);
    }
    for (let x = LP.pad.x[0]; x <= LP.pad.x[1]; x += 0.5) expect(edge(x, LP.pad.z[1]), `tip at ${x}`).toBe(true);
    // The near edge, but for the walkway's opening.
    for (let x = LP.pad.x[0]; x <= LP.pad.x[1]; x += 0.5) {
      const open = x > LP.walkway.x[0] + 0.4 && x < LP.walkway.x[1] - 0.4;
      expect(edge(x, LP.pad.z[0]), `near edge at ${x}`).toBe(!open);
    }
  });
});

/** Launches from the spot and flies hands-off (or with `act` at times) until down; where and how. */
function launch(hero?: HeroId, act?: (g: Simulation, t: number) => string[]) {
  const g = game(spotAt, hero);
  expect(g.eAction()).toEqual({ kind: 'launch' });
  g.interact();
  const w = g.walker;
  const path: { x: number; y: number; z: number; t: number }[] = [];
  let t = 0;
  for (; t < 200; t += dt) {
    g.step(dt, new Set(act?.(g, t) ?? []));
    path.push({ x: w.x, y: w.y, z: w.z, t });
    if (t > 1 && !w.airborne && !w.fall && !w.launch && !w.flight && !w.glide) break;
  }
  return { g, path, t };
}

describe('the launch', () => {
  it('flings a hands-off human about a mile out along 150°, and lands them safely under a full canopy', () => {
    const g0 = game(spotAt);
    const health = g0.health;
    const { g, path } = launch();
    const w = g.walker;
    const out = Math.hypot(w.x - spotAt.x, w.z - spotAt.z);
    expect(out).toBeGreaterThan(1450);
    expect(out).toBeLessThan(1750);
    // On the meadow.
    const [mx, mz] = r.launchArc.meadow;
    expect(Math.hypot(w.x - T.x - mx, w.z - T.z - mz)).toBeLessThan(r.launchArc.meadowRadius);
    // Along the launch's heading, give or take the canopy's drift.
    const along = (w.x - spotAt.x) * spot.heading.x + (w.z - spotAt.z) * spot.heading.z;
    expect(along / out).toBeGreaterThan(0.95);
    expect(w.swimming ?? false).toBe(false);
    expect(g.health).toBe(health);
    expect(w.tumble ?? null).toBeNull();
    // Dry, gentle ground.
    const n = world.ground(w.x, w.z, w.y + 1).normal;
    expect(Math.tan(Math.acos(n.y))).toBeLessThan(0.25);
    expect(w.y).toBeGreaterThan(world.waterLevel + 1);
    // Down under the canopy, not straight down: the last 10 m took seconds.
    const last = path[path.length - 1];
    const tenUp = [...path].reverse().find((p) => p.y > last.y + 10)!;
    expect(last.t - tenUp.t).toBeGreaterThan(1.5);
  });

  it('opens the parachute by itself as the arc turns down, well clear of the ground', () => {
    const g = game(spotAt);
    g.interact();
    const w = g.walker;
    let sink = 0,
      high = 0;
    for (let t = 0; t < 60 && !w.fall?.opened; t += dt) {
      sink = -w.vy;
      g.step(dt, new Set());
      high = w.y - world.ground(w.x, w.z, w.y).y;
    }
    expect(w.fall?.opened).toBe(true);
    expect(sink).toBeGreaterThan(r.launchArc.openSink - 1);
    expect(sink).toBeLessThan(r.launchArc.openSink + 1);
    expect(high).toBeGreaterThan(r.launchArc.chute);
  });

  it('flies the canopy hands-off to the landing meadow and stops when you steer', () => {
    const g = game(spotAt);
    g.interact();
    const w = g.walker;
    run(g, 20);
    expect(w.fall?.aim).toBeTruthy();
    run(g, 0.1, () => false, ['KeyA']);
    expect(w.fall?.aim ?? null).toBeNull();
  });

  it('gives someone who can’t fly a parachute to open with E any time after the launch', () => {
    const g = game(spotAt, 'wolfclaw');
    g.interact();
    run(g, 3);
    expect(g.walker.launch).toBeTruthy();
    expect(g.eAction()).toEqual({ kind: 'chute' });
    g.interact();
    expect(g.walker.launch ?? null).toBeNull();
    expect(g.walker.fall?.opened).toBe(true);
  });

  it('keeps 25 m clear of the tower, its legs and decks all the way out', () => {
    const { path } = launch();
    for (const p of path) {
      // From 45 m off the spot: the platform itself is under you at the start.
      if (Math.hypot(p.x - spotAt.x, p.y - spotAt.y, p.z - spotAt.z) < 45) continue;
      expect(world.solid(p.x, p.z, 25, p.y - 25, p.y + 25), `${p.t.toFixed(2)} s`).toBeNull();
      for (const [dx, dz] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25]]) {
        const top = world.ground(p.x + dx, p.z + dz, p.y + 25).y;
        // A deck within 25 m above or below.
        if (top > T.plaza + 100) expect(Math.abs(top - p.y), `${p.t.toFixed(2)} s`).toBeGreaterThan(25);
      }
    }
  });

  it('lets Steelsuit take over and fly with Space', () => {
    const g = game(spotAt, 'steelsuit');
    g.interact();
    run(g, 2);
    run(g, 0.2, () => false, ['Space']);
    expect(g.walker.launch ?? null).toBeNull();
    expect(g.walker.flight).toBeTruthy();
  });

  it('lets the Billionaire open his glide with Space', () => {
    const g = game(spotAt, 'billionaire');
    g.interact();
    run(g, 2);
    run(g, 0.2, () => false, ['Space']);
    expect(g.walker.launch ?? null).toBeNull();
    expect(g.walker.glide).toBeTruthy();
  });

  it('works for anyone, with nothing to wear: a human with no gear launches the same', () => {
    const g = game(spotAt);
    expect(g.eAction()).toEqual({ kind: 'launch' });
    g.interact();
    run(g, 0.5);
    const w = g.walker;
    expect(w.launch).toBeTruthy();
    expect(w.y).toBeGreaterThan(spotAt.y);
  });
});

describe('the legs', () => {
  it('are solid: a plane flown into one crashes', () => {
    const legs = heroHQLegs((x, z) => world.terrain.heightAt(T.x + x, T.z + z) - T.plaza);
    const knee = legs[0].knee;
    const plane = new Plane(specs.plane as PlaneSpec);
    const at = { x: T.x + knee[0], z: T.z + knee[2] };
    plane.place(world, at.x, at.z, 0, 1e4);
    plane.body.wake();
    // 300 m east of the knee, flying west at it.
    plane.body.position = new V3(at.x + 300, T.plaza + knee[1], at.z);
    plane.airborne = true;
    plane.engine = 0.7;
    for (let t = 0; t < 10 && !plane.crashed; t += 1 / 120) {
      plane.controls = { ...plane.controls, throttle: 0.7, brake: 0, pitch: 0, roll: 0, yaw: 0, steer: 0 };
      plane.body.velocity = new V3(-60, 0, 0);
      plane.step(1 / 120, world);
    }
    expect(plane.crashed).toBe(true);
  });

  it('stops someone walking into a footing', () => {
    const legs = heroHQLegs((x, z) => world.terrain.heightAt(T.x + x, T.z + z) - T.plaza);
    const f = legs[4].foot;
    const at = { x: T.x + f[0], z: T.z + f[2] };
    const g = game({ x: at.x + 12, z: at.z, y: world.ground(at.x + 12, at.z, 1e4).y });
    g.walker.yaw = Math.PI / 2;
    run(g, 10, () => false, ['KeyW']);
    expect(Math.hypot(g.walker.x - at.x, g.walker.z - at.z)).toBeGreaterThan(2);
  });
});

