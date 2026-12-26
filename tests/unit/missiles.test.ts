// The F-16's Sidewinders: the seeker and the missiles' guidance (specs/39-military-vehicles.md#the-f-16).
import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { Car } from '../../src/physics/car';
import { fighterWeapons, seekerPick, seekerRules, SmokeTrails, smokeRules, steerMissile } from '../../src/gameplay/missiles';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

const rad = Math.PI / 180;
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};
const ahead = (distance: number, off: number) => new V3(-Math.sin(off * rad) * distance, 0, -Math.cos(off * rad) * distance);

describe('the seeker', () => {
  it('picks what is nearest the nose, within 12° and between 100 m and 3 km', () => {
    expect(seekerRules).toMatchObject({ cone: 12 * rad, keep: 20 * rad, range: 3000, min: 100, lockTime: 1 });
    const from = new V3(0, 0, 0),
      forward = new V3(0, 0, -1);
    expect(seekerPick(from, forward, [ahead(1000, 8), ahead(1500, 3), ahead(800, 11)])).toBe(1);
    expect(seekerPick(from, forward, [ahead(1000, 15)])).toBe(-1);
    expect(seekerPick(from, forward, [ahead(4000, 0)])).toBe(-1);
    expect(seekerPick(from, forward, [ahead(50, 0)])).toBe(-1);
    // Holding a lock, the wider cone.
    expect(seekerPick(from, forward, [ahead(1000, 15)], seekerRules.keep)).toBe(0);
  });
});

describe('guidance', () => {
  it('steers a missile onto a target crossing its path, within its turn limit', () => {
    const w = fighterWeapons.sidewinder;
    let pos = new V3(0, 300, 0),
      vel = new V3(0, 0, -200);
    let target = new V3(-200, 0, -1500);
    const targetVel = new V3(25, 0, 0);
    let closest = Infinity;
    for (let t = 0; t < 8; t += dt) {
      const before = vel;
      vel = steerMissile(pos, vel, target, targetVel, dt);
      // Never more than 30 g sideways.
      const turn = vel.sub(before).sub(before.normalize().scale(vel.sub(before).dot(before.normalize())));
      expect(turn.length() / dt).toBeLessThanOrEqual(w.turn + 1e-6);
      expect(vel.length()).toBeLessThanOrEqual(w.speed + 1e-6);
      pos = pos.addScaled(vel, dt);
      target = target.addScaled(targetVel, dt);
      closest = Math.min(closest, pos.sub(target).length());
    }
    expect(closest).toBeLessThan(w.fuse);
  });
});

describe('the smoke behind a missile', () => {
  const calm = { x: 0, z: 0 };
  const missile = (x: number, z: number, speed = 500) => ({ position: new V3(x, 300, z), velocity: new V3(0, 0, -speed) });

  it('is unbroken: a point at least every 10 m, whatever the frame rate', () => {
    for (const frame of [1 / 120, 1 / 60, 1 / 15]) {
      const trails = new SmokeTrails();
      let m = missile(0, 0);
      for (let t = 0; t < 2; t += frame) {
        trails.update([m], frame, calm);
        m = missile(0, m.position.z - 500 * frame);
      }
      expect(trails.list).toHaveLength(1);
      const { points } = trails.list[0];
      expect(points.length).toBeGreaterThan(80);
      for (let i = 1; i < points.length; i++) expect(Math.abs(points[i].z - points[i - 1].z)).toBeLessThanOrEqual(smokeRules.spacing + 1e-6);
    }
  });

  it('hangs in the air after the missile bursts, drifting with the wind, then is gone', () => {
    const trails = new SmokeTrails();
    for (let i = 0; i < 30; i++) trails.update([missile(0, -i * 8)], 1 / 60, calm);
    trails.update([], 1 / 60, calm);
    expect(trails.list[0].flying).toBe(false);
    const x = trails.list[0].points.at(-1)!.x;
    for (let t = 0; t < 2; t += 0.1) trails.update([], 0.1, { x: 3, z: 0 });
    expect(trails.list[0].points.at(-1)!.x - x).toBeCloseTo(6, 0);
    for (let t = 0; t < smokeRules.life; t += 0.1) trails.update([], 0.1, calm);
    expect(trails.list).toHaveLength(0);
  });

  it("keeps two missiles' smoke apart when the first bursts and the list closes up", () => {
    const trails = new SmokeTrails();
    for (let i = 0; i < 20; i++) trails.update([missile(0, -1000 - i * 8), missile(9, -i * 8)], 1 / 60, calm);
    for (let i = 20; i < 40; i++) trails.update([missile(9, -i * 8)], 1 / 60, calm);
    expect(trails.list).toHaveLength(2);
    expect(trails.list.filter((t) => t.flying)).toHaveLength(1);
    for (const t of trails.list) expect(new Set(t.points.map((p) => p.x)).size).toBe(1);
  });

  it('holds still while the game is paused, and never outgrows its mesh', () => {
    const trails = new SmokeTrails();
    let z = 0;
    for (let i = 0; i < 600; i++) trails.update([missile(0, (z -= 550 / 60), 550)], 1 / 60, calm);
    const n = trails.list[0].points.length;
    expect(n).toBeLessThanOrEqual(smokeRules.points);
    for (let i = 0; i < 300; i++) trails.update([missile(0, z, 550)], 0, calm);
    expect(trails.list).toHaveLength(1);
    expect(trails.list[0].points).toHaveLength(n);
  });
});

const lockOn = new Set(['KeyQ']);

/** The test town with the player in an F-16 at the origin facing north, and a sedan `distance` m ahead. */
function armed(distance = 1000) {
  const game = testGame({}, [
    { id: 'viper', model: 'f16', x: 0, z: 0, yaw: 0 },
    { id: 'sedan', model: 'sedan', x: 0, z: -distance, yaw: Math.PI / 2 },
  ]);
  game.resume();
  Object.assign(game.walker, game.entryPoint('viper', -1));
  game.interact();
  expect(game.mode).toBe('viper');
  return game;
}

describe('in the F-16', () => {
  it('looks only while Q is held: it locks onto a car ahead after a second, and loses it 25° off the nose', () => {
    const game = armed();
    run(game, 2);
    expect(game.seeker.state).toBe('off');
    run(game, 0.6, lockOn);
    expect(game.seeker.state).toBe('locking');
    run(game, 0.6, lockOn);
    expect(game.seeker.state).toBe('locked');
    expect(Math.abs(game.seeker.at!.z + 1000)).toBeLessThan(5);
    const sedan = game.entry('sedan')!.physics as Car;
    sedan.place(game.world, -Math.tan(25 * rad) * 1000, -1000, Math.PI / 2);
    run(game, 0.3, lockOn);
    expect(game.seeker.state).toBe('search');
    // Let go with nothing locked: the seeker goes off, and the missile stays on its rail.
    run(game, 0.3);
    expect(game.seeker.state).toBe('off');
    expect(game.rockets).toHaveLength(0);
  });

  it('fires nothing when let go before it has locked', () => {
    const game = armed();
    run(game, 0.7, lockOn);
    expect(game.seeker.state).toBe('locking');
    run(game, 0.2);
    expect(game.rockets).toHaveLength(0);
    // Holding again starts over.
    run(game, 0.7, lockOn);
    expect(game.seeker.state).toBe('locking');
  });

  it('locks again only once the next missile is ready, so a lock can always be fired', () => {
    const game = armed();
    run(game, 1.2, lockOn);
    run(game, dt);
    expect(game.rockets).toHaveLength(1);
    run(game, 1.2, lockOn);
    expect(game.seeker.state).toBe('locking');
    run(game, 0.4, lockOn);
    expect(game.seeker.state).toBe('locked');
  });

  it('goes off when you eject with a lock, and stays off, firing nothing', () => {
    const game = armed();
    run(game, 1.2, lockOn);
    expect(game.seeker.state).toBe('locked');
    game.plane!.body.velocity = game.plane!.body.forward.scale(20);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.ejection).toBeTruthy();
    run(game, dt, lockOn);
    expect(game.seeker.state).toBe('off');
    run(game, 1);
    expect(game.seeker.state).toBe('off');
    expect(game.rockets).toHaveLength(0);
  });

  it('goes off, firing nothing, when you get out, pause or the screen cuts to black with a lock', () => {
    const ways: Record<string, (game: Simulation) => void> = {
      'getting out': (game) => game.interact(),
      pausing: (game) => {
        game.pause();
        expect(game.seeker.state).toBe('off');
        game.resume();
      },
      'a cut': (game) => game.cut('Elsewhere'),
    };
    for (const [name, way] of Object.entries(ways)) {
      const game = armed();
      run(game, 1.2, lockOn);
      expect(game.seeker.state, name).toBe('locked');
      way(game);
      run(game, 0.3);
      expect(game.seeker.state, name).toBe('off');
      expect(game.rockets, name).toHaveLength(0);
    }
  });

  it('sends a locked missile into a car rolling across its path 1.5 km away, and blows it up', () => {
    const game = armed(1500);
    const sedan = game.entry('sedan')!;
    // Watch it from beside it, so it isn't sent home while it rolls.
    game.eye = { x: 30, y: 5, z: -1500, dx: -1, dz: 0 };
    run(game, 1.3, lockOn);
    expect(game.seeker.state).toBe('locked');
    sedan.physics.body.wake();
    sedan.physics.body.velocity = new V3(15, 0, 0);
    expect(game.rockets).toHaveLength(0);
    run(game, dt);
    expect(game.rockets).toHaveLength(1);
    expect(game.rockets[0].seek).toBeDefined();
    expect(game.shots.some((s) => s.weapon === 'sidewinder')).toBe(true);
    const start = sedan.physics.body.position.x;
    let blown = false,
      moved = 0;
    for (let t = 0; t < 6 && !blown; t += dt) {
      game.step(dt, new Set());
      moved = Math.max(moved, sedan.physics.body.position.x - start);
      blown = Boolean(sedan.burnt);
    }
    expect(moved).toBeGreaterThan(5);
    expect(blown).toBe(true);
  });

  it('fires straight along the nose on a tap, from the wingtips in turn, 1.5 s apart', () => {
    const game = armed();
    const tap = () => {
      run(game, dt, lockOn);
      run(game, dt);
    };
    tap();
    expect(game.rockets).toHaveLength(1);
    expect(game.rockets[0].seek).toBeUndefined();
    const first = game.rockets[0];
    const x0 = first.position.x;
    run(game, 0.5);
    expect(Math.abs(first.velocity.normalize().dot(game.plane!.body.forward))).toBeGreaterThan(0.999);
    tap();
    expect(game.rockets).toHaveLength(1);
    run(game, 1);
    tap();
    expect(game.rockets).toHaveLength(2);
    expect(Math.sign(game.rockets[1].position.x - game.plane!.body.position.x)).toBe(-Math.sign(x0 - game.plane!.body.position.x));
  });
});
