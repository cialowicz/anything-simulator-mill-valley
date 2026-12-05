// ★★★★★: the military comes in, and shoots (specs/32-wanted.md#five-stars-the-military).
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { PoliceForce } from '../../src/gameplay/police';
import { Wanted, roadsFrom, type Cell } from '../../src/gameplay/wanted';
import { strikeRules } from '../../src/gameplay/strike-force';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import { Car } from '../../src/physics/car';
import { Plane } from '../../src/physics/plane';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import type { FlatWorldOptions } from '../../src/physics/world';
import { dt, testGame } from './helpers';

const cell: Cell = { x: 60, z: 0, yaw: 0, half: 1.5, door: { x: 60, z: -3, yaw: 0 } };

/** The flat town of wanted.test.ts: one long street north along x = 0, and a Humvee to drive. */
function town(options: FlatWorldOptions = {}) {
  const nodes = [
    { x: 0, z: 1000 },
    { x: 0, z: -3000 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [
    { id: 'maluch', model: 'maluch', x: 2, z: 0, yaw: 0 },
    { id: 'humvee', model: 'humvee', x: 2, z: 900, yaw: 0 },
  ]);
  game.resume();
  game.npcs = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  const wanted = new Wanted(roadsFrom(network), cell);
  game.wanted = wanted;
  Object.assign(game.walker, { x: 5, z: 0, yaw: 0 });
  return { game, wanted };
}

function run(game: Simulation, seconds: number, each?: () => void) {
  const keys = new Set<string>();
  for (let t = 0; t < seconds; t += dt) {
    each?.();
    game.step(dt, keys);
  }
}

/** Nothing hurts you: for checks of how they fly and drive, not of how long you last. */
function unhurt(game: Simulation) {
  (game as unknown as { hurt: () => void }).hurt = () => {};
}

/** A chase at ★★★★ with eleven takedowns, then the twelfth. */
function fiveStars(t: ReturnType<typeof town>) {
  t.game.police = new PoliceForce([{ x: 12, z: 0, yaw: 0 }]);
  t.wanted.startChase(t.game);
  t.game.police = undefined;
  t.wanted.takedowns = strikeRules.takedowns - 1;
  run(t.game, 0.5);
  expect(t.wanted.stars).toBe(4);
  t.game.offense('takedown');
  run(t.game, 0.5);
  expect(t.wanted.stars).toBe(5);
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (e: { physics: { body: { position: V3 } } }) => e.physics.body.position;
const air = (t: ReturnType<typeof town>, model: 'apache' | 'spooky') => t.wanted.strike?.air.filter((e) => e.model === model) ?? [];

describe('five stars', () => {
  it('takes twelve takedowns, and brings three Humvees in place of the cruisers, two Apaches and Spooky', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    expect(t.game.notice).toContain('Military coming in!');
    expect(t.wanted.pursuers.map((e) => e.model)).toEqual(['humvee', 'humvee', 'humvee']);
    expect(air(t, 'apache')).toHaveLength(2);
    expect(air(t, 'spooky')).toHaveLength(1);
    for (const e of t.wanted.strike!.air) expect(t.game.entry(e.id)).toBe(e);
    // The cruisers pulled back: no siren among what's left of them.
    for (const e of t.game.vehicles) if (e.model === 'police') expect(e.siren ?? false).toBe(false);
    expect(t.wanted.objective()?.text).toMatch(/Wanted ★★★★★ · Hold out (4:00|3:5\d)/);
  });

  it('Humvees hold back rather than ram, and nobody catches you', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    run(t.game, 40);
    expect(t.wanted.state).toBe('chase');
    let closest = Infinity;
    for (const e of t.wanted.pursuers) closest = Math.min(closest, near(at(e), t.game.walker));
    // Short of where they stop, as blasts throw you about.
    expect(closest).toBeGreaterThan(12);
    expect(closest).toBeLessThan(120);
  });

  it('flies the Apaches low around you and Spooky high and wide', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    run(t.game, 30);
    const me = t.game.walker;
    const apaches = air(t, 'apache');
    expect(apaches).toHaveLength(2);
    for (const e of apaches) {
      const p = at(e);
      expect(near(p, me)).toBeLessThan(400);
      const height = p.y - t.game.world.ground(p.x, p.z, 1e4).y;
      expect(height).toBeGreaterThan(40);
      expect(height).toBeLessThan(90);
      expect((e.physics as Plane).crashed).toBe(false);
    }
    const [spooky] = air(t, 'spooky');
    const s = at(spooky);
    expect(near(s, me)).toBeGreaterThan(700);
    expect(near(s, me)).toBeLessThan(1300);
    expect(s.y).toBeGreaterThan(500);
    expect((spooky.physics as Plane).crashed).toBe(false);
  });
});

describe('their fire', () => {
  it('knocks you out standing in the open in 15 to 90 s, and that is busted', () => {
    const t = town();
    fiveStars(t);
    let time = 0;
    while (t.game.knockedOut <= 0 && t.wanted.state === 'chase' && time < 120) {
      t.game.step(dt, new Set());
      time += dt;
    }
    expect(time).toBeGreaterThan(15);
    expect(time).toBeLessThan(90);
    run(t.game, 0.5);
    expect(t.wanted.state).toBe('jail');
    expect(t.game.notice).toContain('Busted!');
    // Every aircraft gone with the chase, and nobody chasing.
    for (const e of t.game.vehicles) expect(['apache', 'spooky']).not.toContain(e.model);
    expect(t.wanted.pursuers).toHaveLength(0);
  });

  it('lets you last a minute driving fast in a Humvee in the open', () => {
    const t = town();
    Object.assign(t.game.walker, t.game.entryPoint('humvee', -1));
    t.game.interact();
    expect(t.game.mode).toBe('humvee');
    fiveStars(t);
    const p = t.game.current!.physics as Car;
    let z = at(t.game.current!).z;
    run(t.game, 60, () => {
      // North at 25 m/s across the open ground beside the street, where they come from.
      z -= 25 * dt;
      const b = p.body;
      b.position = new V3(80, b.position.y, z);
      b.velocity = b.forward.scale(25);
    });
    expect(t.wanted.state).toBe('chase');
    expect(t.game.knockedOut).toBe(0);
    expect(t.game.current?.model).toBe('humvee');
  });

  it('never hurts their own, and what it knocks over is not on your record', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    // An officer near you, in the line of fire.
    t.game.police = new PoliceForce([{ x: 20, z: 6, yaw: 0 }]);
    run(t.game, 45);
    expect(t.wanted.takedowns).toBe(strikeRules.takedowns);
    // Barely scratched: bumping each other, never by their own fire.
    for (const e of [...t.wanted.pursuers, ...t.wanted.strike!.air]) expect(e.condition, e.id).toBeGreaterThan(95);
  });

  it('can’t hit you behind walls', () => {
    const [x, z] = [150, 0];
    const t = town({
      boxes: [
        [x - 7, z - 7, x - 5, z + 7, 10],
        [x + 5, z - 7, x + 7, z + 7, 10],
        [x - 5, z - 7, x + 5, z - 5, 10],
        [x - 5, z + 5, x + 5, z + 7, 10],
      ],
    });
    Object.assign(t.game.walker, { x, z });
    fiveStars(t);
    // Only the Humvees: the aircraft taken away (and not back for 30 s).
    for (const e of [...t.wanted.strike!.air]) t.wanted.strike!.remove(t.game, e);
    run(t.game, 15);
    expect(t.game.health).toBe(100);
    // They were there, within reach of their guns.
    expect(t.wanted.pursuers).toHaveLength(3);
    expect(Math.min(...t.wanted.pursuers.map((e) => near(at(e), t.game.walker)))).toBeLessThan(strikeRules.guns.lmg.range);
  });
});

describe('holding out', () => {
  it('can’t be hidden from', () => {
    const t = town({ boxes: [[140, -10, 160, 10, 10]] });
    unhurt(t.game);
    fiveStars(t);
    // Off behind a block, far from the street.
    Object.assign(t.game.walker, { x: 150, z: 20 });
    run(t.game, 120);
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(5);
  });

  it('after four minutes the military pulls out, back to four stars', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    run(t.game, strikeRules.holdOut - 1);
    expect(t.wanted.stars).toBe(5);
    expect(t.wanted.objective()?.text).toMatch(/Hold out 0:0\d/);
    run(t.game, 1.5);
    expect(t.game.notice).toContain('You held them off!');
    expect(t.wanted.state).toBe('chase');
    expect(t.wanted.stars).toBe(4);
    expect(t.wanted.strike).toBe(null);
    run(t.game, 1);
    expect(t.wanted.pursuers.every((e) => e.model === 'police')).toBe(true);
    expect(t.wanted.pursuers.length).toBeGreaterThan(0);
  });
});

describe('shooting them down', () => {
  /** What a hit near (x, z) would strike. */
  const targets = (g: Simulation, x: number, z: number) => (g as unknown as { targetsNear(x: number, z: number, r: number): Target[] }).targetsNear(x, z, 1);

  it('an Apache you wreck falls, is a takedown, and another comes 30 s later; Spooky is never replaced', () => {
    const t = town();
    unhurt(t.game);
    fiveStars(t);
    run(t.game, 2);
    for (const model of ['apache', 'spooky'] as const) {
      const [e] = air(t, model);
      const c = at(e);
      const hit = targets(t.game, c.x, c.z).find((x) => x.kind === 'vehicle' && x.police && c.y > x.y0 - 1 && c.y < x.y1 + 1)!;
      expect(hit, model).toBeDefined();
      const before = t.wanted.takedowns;
      hit.hit(10, { x: 0, z: -1 }, new V3(c.x, c.y, c.z), false, 'rifle');
      t.game.damageVehicle(e, 100_000);
      run(t.game, 1);
      expect(air(t, model), model).not.toContain(e);
      expect(t.wanted.takedowns, model).toBe(before + 1);
      // Out of the sky: falling, no longer flown.
      expect(e.flown ?? false).toBe(false);
      expect(e.physics.body.velocity.y).toBeLessThan(0);
    }
    expect(t.wanted.stars).toBe(5);
    run(t.game, strikeRules.apacheBack + 1);
    expect(air(t, 'apache')).toHaveLength(2);
    expect(air(t, 'spooky')).toHaveLength(0);
  });
});
