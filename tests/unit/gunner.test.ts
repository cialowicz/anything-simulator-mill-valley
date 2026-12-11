// The gunner's seat (specs/49-the-tide-things.md#dees-boat): in co-op, a friend beside the helm of
// a boat with a gun aims and fires it; the driver's gun follows them and holds its fire.
import { describe, expect, it } from 'vitest';
import { seatPoints, type Ride, type Rides } from '../../src/gameplay/seats';
import { gunOf, specs } from '../../src/gameplay/vehicles';
import { muzzleOf } from '../../src/gameplay/turrets';
import { Monsters } from '../../src/gameplay/monsters';
import { parsePose } from '../../src/net/presence';
import { Quat, V3 } from '../../src/physics/math';
import { dt, testGame } from './helpers';
import { situationOf } from '../../src/controls/touch';
import { touchButtons } from '../../src/controls/touch-layout';

const gun = gunOf(specs.seaPickle)!;

/** Another player's Sea Pickle at (20, 0), facing -z, and a zombie 25 m ahead of it. */
function setup(local: Parameters<typeof testGame>[1] = []) {
  const game = testGame({}, local);
  game.resume();
  const ride: Ride = { driver: 'p2', name: 'Sam', model: 'seaPickle', position: new V3(20, 0, 0), orientation: Quat.fromYawPitchRoll(0), velocity: new V3(0, 0, 0), airborne: false, ramp: 0, aboard: [] };
  const rides: Rides = { me: 'p5', get: (id) => (id === ride.driver ? ride : undefined), all: () => [ride] };
  game.rides = rides;
  const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
  game.monsters = monsters;
  const [zombie] = monsters.addGroup('zombie', 20, -25, 1);
  // Lying in wait, so it holds still to be shot at.
  zombie.hold = { x: 0, z: 1e4, radius: 1 };
  return { game, ride, zombie };
}

/** Into seat `seat` of the ride, from beside its door. */
function sitIn(game: ReturnType<typeof setup>['game'], ride: Ride, seat: number) {
  const p = seatPoints(specs.seaPickle)[seat];
  Object.assign(game.walker, { x: ride.position.x + (p[0] < 0 ? -1 : 1) * 1.8, y: 0, z: ride.position.z + p[2] });
  game.interact();
  expect(game.mode).toBe('passenger');
  expect(game.passenger?.seat).toBe(seat);
}

const fire = (game: ReturnType<typeof setup>['game'], seconds: number) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, new Set(['Mouse0']));
};

describe("the Sea Pickle's gunner's seat", () => {
  it('mans the gun from the seat beside the helm: aimed by the look, fired from its muzzle, hitting what it points at', () => {
    const { game, ride, zombie } = setup();
    expect(gun.gunner).toBe(1);
    sitIn(game, ride, 1);
    // Looking at the zombie, ahead.
    game.aimRay = { origin: new V3(20, 2.5, 3), dir: new V3(0, -0.06, -1).normalize() };
    fire(game, 2);
    expect(game.gunnerAim).not.toBeNull();
    expect(Math.abs(game.gunnerAim!.yaw)).toBeLessThan(0.1);
    expect(zombie.health).toBeLessThan(60);
    const m = muzzleOf(gun, game.gunnerAim!);
    const shot = game.shots[game.shots.length - 1];
    expect(Math.hypot(shot.from.x - (20 + m.x), shot.from.y - m.y, shot.from.z - m.z)).toBeLessThan(0.3);
  });

  it('shows Fire on a touch screen at the helm and in the gunner’s seat, not in another seat', () => {
    const fires = (g: ReturnType<typeof setup>['game']) => touchButtons(situationOf(g, false)).some((b) => b.id === 'fire');
    const { game, ride } = setup();
    sitIn(game, ride, 1);
    expect(fires(game)).toBe(true);
    const other = setup();
    sitIn(other.game, other.ride, 2);
    expect(fires(other.game)).toBe(false);
    const helm = setup([{ id: 'pickle', model: 'seaPickle', x: 0, z: 0, yaw: 0 }]);
    helm.game.rides = undefined;
    Object.assign(helm.game.walker, helm.game.entryPoint('pickle', -1));
    helm.game.interact();
    expect(helm.game.mode).toBe('pickle');
    expect(fires(helm.game)).toBe(true);
  });

  it("doesn't from any other seat", () => {
    const { game, ride, zombie } = setup();
    sitIn(game, ride, 2);
    game.aimRay = { origin: new V3(20, 2.5, 3), dir: new V3(0, -0.06, -1).normalize() };
    fire(game, 2);
    expect(game.gunnerAim).toBeNull();
    expect(zombie.health).toBe(60);
  });

  it("the driver's gun follows a gunner's aim and holds its fire; with no gunner, the driver fires it", () => {
    const { game } = setup([{ id: 'pickle', model: 'seaPickle', x: 0, z: 0, yaw: 0 }]);
    game.rides = undefined;
    Object.assign(game.walker, game.entryPoint('pickle', -1));
    game.interact();
    expect(game.mode).toBe('pickle');
    game.crewAim = { yaw: 0.6, pitch: 0.1 };
    fire(game, 1);
    const c = game.entry('pickle')!;
    expect(c.turret).toEqual({ yaw: 0.6, pitch: 0.1 });
    expect(game.shots).toHaveLength(0);
    game.crewAim = null;
    fire(game, 1);
    expect(game.shots.length).toBeGreaterThan(0);
  });

  it("sends the gunner's aim in the seat's pose", () => {
    expect(parsePose({ k: 'seat', of: 'p2', seat: 1, x: 1, y: 2, z: 3, yaw: 0, tu: [0.5, 0.1] })).toMatchObject({ tu: [0.5, 0.1] });
    expect(parsePose({ k: 'seat', of: 'p2', seat: 1, x: 1, y: 2, z: 3, yaw: 0, tu: [99, 0.1] })).toBeNull();
  });
});
