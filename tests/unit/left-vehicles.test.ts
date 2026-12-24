// Vehicles another player gets out of stay where they left them, for everyone
// (docs/object-model-design.md): their own car or one they took from traffic, kept by the
// server as theirs, and a parked car, shared by its spot like the town's own vehicles.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachLobby } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import { parseClientMessage } from '../../src/net/protocol';
import type { TownEffect } from '../../src/net/town-net';
import { escortBlast, escortHitRules, escortObstacles, escortTargets } from '../../src/gameplay/escort-hits';
import { V3 } from '../../src/physics/math';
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

  it('keep up with a new coat of paint and looks put on while driving', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    lobby.claim(sam, ride('mine', 10, { ow: 1 }));
    expect(lobby.claim(sam, ride('mine', 10, { ow: 1, paint: 0xff0000, lk: '40010-ZOOM' }))).toBe(true);
    expect(lobby.claim(sam, ride('mine', 11, { ow: 1, paint: 0xff0000, lk: '40010-ZOOM' }))).toBe(false);
    lobby.claim(sam, walk);
    const left = lobby.view().vehicles[0];
    expect(left).toMatchObject({ m: 'sedan', pt: 0xff0000, lk: '40010-ZOOM' });
    expect(leftPose(left)).toMatchObject({ paint: 0xff0000, lk: '40010-ZOOM' });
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

describe("hitting another player's left car", () => {
  /** Sam's taken sedan, left 20 m east of here. */
  const theirs = [{ owner: 'p2', pose: { ...leftPose({ id: 'p2-taken-1', by: null, own: 'p2', m: 'sedan', pt: 1, at: [20, 0, 0, 0, 0, 0, 1] })!, vid: 'taken-1' } }];

  it('is something to shoot, blast and run into; each hit goes to its owner, and none of it is attacking the police', () => {
    const sent: [string, string, number][] = [];
    const send = (owner: string, vid: string, n: number) => void sent.push([owner, vid, n]);
    const targets = escortTargets(theirs, 0, 0, 50, send, false);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((t) => t.kind === 'vehicle' && !t.police)).toBe(true);
    targets[0].hit(40, { x: 1, z: 0 }, new V3(20, 1, 0), false, 'pistol');
    expect(sent).toEqual([['p2', 'taken-1', 40 * escortHitRules.shot]]);
    expect(escortBlast(theirs, new V3(22, 0.5, 0), { damage: 300, radius: 9, shove: 14 }, send)).toBe(true);
    expect(sent[1][0]).toBe('p2');
    const [box] = escortObstacles(theirs, 0, 0, 40, send, false);
    expect(box.police).toBe(false);
    box.onHit({ x: 10, z: 0 }, 12);
    expect(sent).toHaveLength(3);
  });

  it("wears and shoves it on its owner's device, and the damage goes back to the server with where it ended up", () => {
    const game = testGame();
    game.resume();
    const car = game.entry(game.layout.yours)!;
    expect(game.hitOwn(game.layout.yours, 30, { x: 4, z: 0 })).toBe(true);
    expect(car.condition).toBeLessThan(100);
    expect(car.physics.body.velocity.x).toBeGreaterThan(0);
    expect(game.wrecked.has(game.layout.yours)).toBe(true);
    // Not a town vehicle, nor the one you're driving.
    expect(game.hitOwn('nonesuch', 30, { x: 0, z: 0 })).toBe(false);
    Object.assign(game.walker, game.entryPoint(game.layout.yours, -1));
    game.interact();
    expect(game.hitOwn(game.layout.yours, 30, { x: 0, z: 0 })).toBe(false);
  });

  it('is kept by the server as its owner reports it: damage and place, only theirs', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    lobby.claim(sam, ride('taken-1', 10, { ow: 1 }));
    lobby.claim(sam, walk);
    expect(lobby.leftBy(sam, 'taken-1')?.at?.[0]).toBe(10);
    expect(lobby.recordOwn(sam, 'taken-1', { cd: 30, fi: 1 }, [12, 1, 2, 0, 0, 0, 1])).toBe(true);
    expect(lobby.leftBy(sam, 'taken-1')).toMatchObject({ dm: { cd: 30, fi: 1 }, at: [12, 1, 2, 0, 0, 0, 1], own: sam, m: 'sedan' });
    // Only worse damage; Leo can't report it; nor can anyone a car Sam doesn't have.
    expect(lobby.recordOwn(sam, 'taken-1', { cd: 90 })).toBe(false);
    expect(lobby.recordOwn(leo, 'taken-1', { cd: 0, bt: 1 })).toBe(false);
    expect(lobby.recordOwn(sam, 'taken-9', { cd: 10 })).toBe(false);
    // While Sam drives it, it's his pose that says.
    lobby.claim(sam, ride('taken-1', 13, { ow: 1 }));
    expect(lobby.leftBy(sam, 'taken-1')).toBeUndefined();
  });

  it('comes through the messages checked', () => {
    // Inside a pose (specs/31-multiplayer.md#staying-within-the-limit).
    const p = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };
    const hit = { to: 'p2', on: 'vehicle', vid: 'taken-1', n: 12, push: [1, 0] };
    expect(parseClientMessage(JSON.stringify({ t: 'pose', p, ht: [hit] }))).toMatchObject({ t: 'pose', ht: [hit] });
    expect(parseClientMessage(JSON.stringify({ t: 'pose', p, ht: [{ ...hit, vid: 'bad id!' }] }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'wreck', vid: 'taken-1', cd: 30, ow: 1, at: [1, 2, 3, 0, 0, 0, 1] }))).toEqual({ t: 'wreck', vid: 'taken-1', cd: 30, ow: 1, at: [1, 2, 3, 0, 0, 0, 1] });
    expect(parseClientMessage(JSON.stringify({ t: 'wreck', vid: 'taken-1', cd: 30, ow: 1, at: [1, 2] }))).toEqual({ t: 'wreck', vid: 'taken-1', cd: 30, ow: 1 });
  });
});

describe('on the server', () => {
  let server: Server | undefined;
  let lobbyServer: ReturnType<typeof attachLobby> | undefined;
  const clients: LobbyClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    lobbyServer?.close();
    if (server) await new Promise((r) => server!.close(r));
    server = lobbyServer = undefined;
  });
  const until = async (check: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  it("passes a hit on a player's left car to them, not on one they're driving or haven't left, nor from too far", async () => {
    const s = createServer((_, res) => res.writeHead(404).end());
    server = s;
    lobbyServer = attachLobby(s, { poseMs: 20 });
    await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
    const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
    const client = (token: string, name: string) => {
      const c = new LobbyClient(url, token, () => name, { retryMs: 50 });
      clients.push(c);
      c.connect();
      return c;
    };
    const dad = client('token-dad-4', 'Dad');
    const sam = client('token-sam-4', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null && dad.id !== null);
    const got: TownEffect[] = [];
    dad.onEffects = (list) => got.push(...list);
    dad.sendPose(ride('taken-1', 20, { ow: 1 }));
    await new Promise((r) => setTimeout(r, 80));
    // Driven: not left, so nothing.
    sam.sendPose({ ...walk, x: 0 });
    sam.car(dad.id!, 'taken-1', 10, [1, 0]);
    sam.sendPose({ ...walk, x: 0 });
    await new Promise((r) => setTimeout(r, 150));
    expect(got).toEqual([]);
    // Left: Sam's two hits arrive together.
    dad.sendPose({ ...walk, x: 40 });
    await until(() => sam.view?.vehicles.some((v) => v.by === null) ?? false);
    sam.car(dad.id!, 'taken-1', 10, [1, 0]);
    sam.car(dad.id!, 'taken-1', 5, [1, 0]);
    sam.car(dad.id!, 'taken-7', 5, [1, 0]);
    sam.sendPose({ ...walk, x: 0 });
    await until(() => got.length > 0);
    await new Promise((r) => setTimeout(r, 100));
    expect(got).toEqual([{ k: 'wear', by: sam.id, vid: 'taken-1', n: 15, push: [2, 0] }]);
    // From over 950 m away: nothing.
    sam.sendPose({ ...walk, x: 1500 });
    await new Promise((r) => setTimeout(r, 80));
    sam.car(dad.id!, 'taken-1', 10, [1, 0]);
    sam.sendPose({ ...walk, x: 1500 });
    await new Promise((r) => setTimeout(r, 200));
    expect(got).toHaveLength(1);
  });
});
