// Vehicles another player gets out of stay where they left them, for everyone
// (docs/object-model-design.md): their own car or one they took from traffic, kept by the
// server as theirs, and a parked car, shared by its spot like the town's own vehicles.
import { describe, expect, it } from 'vitest';
import { Lobby, lobbyRules } from '../../src/net/lobby';
import { parsePose, type NetPose } from '../../src/net/presence';
import { leftPose, localPose } from '../../src/engine/remote-players';
import { Quat, Vec3 } from 'playcanvas';
import { hold, testGame } from './helpers';

function seat(lobby: Lobby, token: string, name: string, now = 0) {
  const r = lobby.join(token, name, now);
  if (!r.ok) throw new Error(r.reason);
  return r.id;
}
const ride = (vid: string | undefined, x: number, more: Partial<NetPose> = {}): NetPose =>
  ({ k: 'ride', model: 'sedan', ...(vid ? { vid } : {}), paint: 0x336699, x, y: 1, z: 2, q: [0, 0, 0, 1], yaw: 0, speed: 3, steer: 0, siren: false, ramp: 0, ...more }) as NetPose;
const walk: NetPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

describe("a player's own vehicles on the server", () => {
  it('are kept, once they get out, where they left them: whose, which model and paint, and its damage', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    expect(lobby.claim(sam, ride('taken-3', 10, { ow: 1 }))).toBe(true);
    expect(lobby.view().vehicles).toEqual([{ id: `${sam}-taken-3`, by: sam, own: sam, m: 'sedan', pt: 0x336699 }]);
    lobby.claim(sam, ride('taken-3', 30, { ow: 1, cd: 40 }));
    expect(lobby.claim(sam, walk)).toBe(true);
    expect(lobby.view().vehicles).toEqual([{ id: `${sam}-taken-3`, by: null, own: sam, m: 'sedan', pt: 0x336699, at: [30, 1, 2, 0, 0, 0, 1], dm: { cd: 40 } }]);
  });

  it("are nobody else's to take, never go home by themselves, and go when their owner leaves", () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    lobby.claim(sam, ride('mine', 10, { ow: 1 }), 0);
    lobby.claim(sam, walk, 1);
    // Leo's own car of the same name is his, not Sam's.
    lobby.claim(leo, ride('mine', 50, { ow: 1 }), 2);
    expect(lobby.view().vehicles.map((v) => [v.id, v.by])).toEqual([
      [`${sam}-mine`, null],
      [`${leo}-mine`, leo],
    ]);
    // Asking for Sam's by its full name, as a town vehicle, gets nothing.
    expect(lobby.claim(leo, ride(`${sam}-mine`, 10), 3)).toBe(true);
    expect(lobby.view().vehicles.find((v) => v.id === `${sam}-mine`)!.by).toBeNull();
    expect(lobby.expireVehicles(1 + lobbyRules.vehicleRecord + 1)).toBe(false);
    lobby.leave(sam, 1000);
    expect(lobby.view().vehicles.map((v) => v.id)).toEqual([`${leo}-mine`]);
  });

  it('keeps only a few per player, letting the oldest go', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    for (let i = 0; i < lobbyRules.ownVehicles + 3; i++) {
      lobby.claim(sam, ride(`taken-${i}`, i, { ow: 1 }), i * 2);
      lobby.claim(sam, walk, i * 2 + 1);
    }
    const kept = lobby.view().vehicles.map((v) => v.id);
    expect(kept).toHaveLength(lobbyRules.ownVehicles);
    expect(kept).toContain(`${sam}-taken-${lobbyRules.ownVehicles + 2}`);
    expect(kept).not.toContain(`${sam}-taken-0`);
  });

  it('come through a pose checked', () => {
    expect(parsePose({ ...ride('taken-3', 1), ow: 1 })).toMatchObject({ vid: 'taken-3', ow: 1 });
    expect(parsePose({ ...ride('taken-3', 1), ow: 2 })).not.toHaveProperty('ow');
  });
});

describe('the vehicle you drive, in your pose', () => {
  const drawn = (game: ReturnType<typeof testGame>) => (id: string) => {
    const b = game.entry(id)!.physics.body;
    return { position: new Vec3(b.position.x, b.position.y, b.position.z), rotation: new Quat(b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w) };
  };

  it("names your own car or a taken one as yours, a parked car by its spot, a town vehicle by its id", () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint(game.layout.yours, -1));
    game.interact();
    expect(localPose(game, drawn(game), undefined)).toMatchObject({ vid: game.layout.yours, ow: 1 });
    game.interact();
    game.parked = [{ id: 7, style: 'pickup', paint: 0xaa3322, x: game.walker.x + 6, z: game.walker.z, yaw: 0, where: 'curb' }];
    hold(game, [], 1);
    const parked = game.entry('parked-7')!;
    expect(parked).toBeDefined();
    expect(game.isTownVehicle(parked)).toBe(true);
  });
});

describe('a parked car someone else drives', () => {
  it('goes from its spot here while they drive it, and stands where they leave it', () => {
    const game = testGame();
    game.parked = [{ id: 3, style: 'pickup', paint: 0xaa3322, x: 400, z: -20, yaw: 0, where: 'driveway' }];
    game.resume();
    hold(game, [], 1);
    expect(game.parkedLive.has(3)).toBe(false);
    // Taken far off by another player: the spot here empties (no scenery copy left behind).
    expect(game.driveElsewhere('parked-3')).toBe(true);
    expect(game.parkedLive.has(3)).toBe(true);
    expect(game.entry('parked-3')).toBeUndefined();
    // Left elsewhere: here it is, there, and it stays even far from you (the server keeps it there).
    game.recorded.add('parked-3');
    game.leftElsewhere('parked-3', [600, 0, -80, 0, 0, 0, 1]);
    const e = game.entry('parked-3')!;
    expect(e.physics.body.position.x).toBeCloseTo(600, 0);
    hold(game, [], 2);
    expect(game.entry('parked-3')).toBeDefined();
  });

  it("takes the server's record of its damage once it's woken here", () => {
    const game = testGame();
    game.parked = [{ id: 4, style: 'pickup', paint: 0xaa3322, x: 400, z: -20, yaw: 0, where: 'driveway' }];
    game.resume();
    game.applyRecord('parked-4', { cd: 30, fi: 1 });
    expect(game.entry('parked-4')).toBeUndefined();
    Object.assign(game.walker, { x: 395, z: -20 });
    hold(game, [], 1);
    const e = game.entry('parked-4')!;
    expect(e.condition).toBe(30);
    expect(e.burning).toBeDefined();
  });
});

describe("another player's own vehicle, left", () => {
  it('is drawn standing where they left it, engine off, as damaged as it was; not while they drive it', () => {
    const v = { id: 'p2-taken-1', by: null, own: 'p2', m: 'sedan', pt: 0x336699, at: [5, 1, 7, 0, 0, 0, 1] as [number, number, number, number, number, number, number], dm: { cd: 20, fi: 1 as const } };
    expect(leftPose(v)).toMatchObject({ k: 'ride', model: 'sedan', paint: 0x336699, x: 5, y: 1, z: 7, speed: 0, cd: 20, fi: 1, en: 0, nv: 0 });
    expect(leftPose({ ...v, by: 'p2' })).toBeNull();
    // A town vehicle is each device's own copy, not drawn this way; nor is a model this build doesn't know.
    expect(leftPose({ id: 'pickup', by: null, at: v.at })).toBeNull();
    expect(leftPose({ ...v, m: 'hovercraft' })).toBeNull();
  });
});
