// Hitting the police chasing another player in the shared town (specs/31-multiplayer.md#one-town-for-everyone).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachLobby } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import { parseClientMessage } from '../../src/net/protocol';
import { outboxRules } from '../../src/net/outbox';
import type { FootPose } from '../../src/net/presence';
import type { TownEffect } from '../../src/net/town-net';
import { escortBlast, escortHitRules, escortObstacles, escortTargets, type DrawnEscort } from '../../src/gameplay/escort-hits';
import { conditionLoss } from '../../src/gameplay/damage';
import { dt } from './helpers';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wanted, roadsFrom, type Cell } from '../../src/gameplay/wanted';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import type { RidePose } from '../../src/net/presence';
import { testGame } from './helpers';

const cell: Cell = { x: 60, z: 0, yaw: 0, half: 1.5, door: { x: 60, z: -3, yaw: 0 } };

/** A flat town with a street north along x = 0, you on foot at the origin, and the police watching for offenses. */
function town() {
  const nodes = [
    { x: 0, z: 1000 },
    { x: 0, z: -3000 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 2, z: 0, yaw: 0 }]);
  game.resume();
  game.npcs = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  const wanted = new Wanted(roadsFrom(network), cell);
  game.wanted = wanted;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  return { game, wanted };
}

/** Dad's chasing cruiser, as drawn here: 60 m north, facing north. */
const cruiser: RidePose = { k: 'ride', model: 'police', vid: 'police-chase-1', paint: null, x: 0, y: 0, z: -60, q: [0, 0, 0, 1], yaw: 0, speed: 0, steer: 0, siren: true, ramp: 0 };

function withEscort() {
  const t = town();
  const sent: { owner: string; vid: string; points: number; push: { x: number; z: number } }[] = [];
  const send = (owner: string, vid: string, points: number, push: { x: number; z: number }) => void sent.push({ owner, vid, points, push });
  const drawn: DrawnEscort[] = [{ owner: 'dad', pose: cruiser }];
  t.game.escorts = { targets: (x, z, range) => escortTargets(drawn, x, z, range, send), blast: (point, power) => escortBlast(drawn, point, power, send) };
  return { ...t, sent };
}

describe("hitting another player's police", () => {
  it('a round on their cruiser sends its wear to its owner, and makes you wanted', () => {
    const { game, wanted, sent } = withEscort();
    const hit = game.raycast(new V3(0, 1, 0), new V3(0, 0, -1), 120);
    expect(hit?.target?.kind).toBe('vehicle');
    expect(hit?.target?.police).toBe(true);
    hit!.target!.hit(25, { x: 0, z: -2 }, hit!.point, false, 'pistol');
    expect(sent).toEqual([{ owner: 'dad', vid: 'police-chase-1', points: 25 * escortHitRules.shot, push: { x: 0, z: -2 } }]);
    expect(wanted.state).toBe('chase');
  });

  it("a blast beside it sends its full force there and a shove away from it, and makes you wanted", () => {
    const { game, wanted, sent } = withEscort();
    game.blast(new V3(3, 0.5, -60), { damage: 400, radius: 9, shove: 14 });
    expect(sent).toHaveLength(1);
    expect(sent[0].points).toBeGreaterThan(200);
    expect(sent[0].points).toBeLessThan(400);
    expect(sent[0].push.x).toBeLessThan(-1);
    expect(wanted.state).toBe('chase');
  });

  it('leaves it alone when shots and blasts miss, and only reaches it within range', () => {
    const { game, wanted, sent } = withEscort();
    expect(game.raycast(new V3(10, 1, 0), new V3(0, 0, -1), 120)?.target).toBeUndefined();
    game.blast(new V3(20, 0.5, -60), { damage: 400, radius: 9, shove: 14 });
    expect(escortTargets([{ owner: 'dad', pose: cruiser }], 0, 200, 100, () => {})).toHaveLength(0);
    expect(sent).toHaveLength(0);
    expect(wanted.state).not.toBe('chase');
  });
});

describe("running into another player's police", () => {
  it('sends their cruiser the wear of a crash at that speed and a shove away from you, and makes you wanted', () => {
    const { game, wanted } = town();
    const sent: { owner: string; vid: string; points: number; push: { x: number; z: number } }[] = [];
    const drawn: DrawnEscort[] = [{ owner: 'dad', pose: cruiser }];
    game.others = { obstacles: (x, z, r) => escortObstacles(drawn, x, z, r, (owner, vid, points, push) => void sent.push({ owner, vid, points, push })) };
    // In the Maluch, 8 m short of the cruiser, at 12 m/s toward it.
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const b = game.current!.physics.body;
    b.position = new V3(0, b.position.y, -50);
    b.velocity = new V3(0, 0, -12);
    b.wake();
    for (let t = 0; t < 1.5 && !sent.length; t += dt) game.step(dt, new Set(['KeyW']));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ owner: 'dad', vid: 'police-chase-1' });
    expect(sent[0].points).toBeGreaterThan(0);
    expect(sent[0].points).toBeLessThanOrEqual(conditionLoss(14));
    expect(sent[0].push.z).toBeLessThan(0);
    expect(wanted.state).toBe('chase');
  });

  it('does nothing to it at a nudge', () => {
    const sent: unknown[] = [];
    const [box] = escortObstacles([{ owner: 'dad', pose: cruiser }], 0, -60, 10, () => void sent.push(1));
    box.onHit({ x: 0, z: -55 }, 1);
    expect(sent).toHaveLength(0);
  });
});

describe('your cruisers, hit on another device', () => {
  it('stay in your updates while they leave, and can still be hit', () => {
    const { game, wanted } = town();
    wanted.startChase(game);
    const car = wanted.pursuers[0];
    // Wrecked right beside you: it drops out of the chase but is still there until it's out of your sight.
    const b = car.physics.body;
    b.position = new V3(game.walker.x + 8, b.position.y, game.walker.z);
    car.burnt = true;
    for (let t = 0; t < 0.5; t += dt) game.step(dt, new Set());
    expect(wanted.pursuers).not.toContain(car);
    expect(wanted.cruisers()).toContain(car);
    expect(game.hitEscort(car.id, 10, { x: 0, z: 0 })).toBe(true);
  });

  it('wear down and shove, then burn once they have had enough; a made-up one is ignored', () => {
    const { game, wanted } = town();
    wanted.startChase(game);
    const car = wanted.pursuers[0];
    expect(car).toBeDefined();
    expect(game.hitEscort(car.id, 40, { x: 3, z: 0 })).toBe(true);
    expect(car.condition).toBeLessThan(100);
    expect(car.burning).toBeUndefined();
    expect(car.physics.body.velocity.x).toBeGreaterThan(0.1);
    game.hitEscort(car.id, 5000, { x: 0, z: 0 });
    expect(car.burning !== undefined || car.burnt).toBe(true);
    expect(game.hitEscort('maluch', 40, { x: 0, z: 0 })).toBe(false);
    expect(game.hitEscort('no-such-car', 40, { x: 0, z: 0 })).toBe(false);
  });
});

describe('a town vehicle’s damage on the wire', () => {
  it('is checked: a known kind of id, condition 0–100, flags only as 1', () => {
    const ok = { t: 'wreck', vid: 'rs6', cd: 40, fi: 1 };
    expect(parseClientMessage(JSON.stringify({ ...ok, extra: 2 }))).toEqual(ok);
    expect(parseClientMessage(JSON.stringify({ ...ok, cd: 140 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...ok, vid: 'no spaces' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...ok, fi: 2 }))).toBeNull();
  });
});

describe('the message', () => {
  // Hits ride inside the pose (specs/31-multiplayer.md#staying-within-the-limit).
  const pose = (ht: unknown) => parseClientMessage(JSON.stringify({ t: 'pose', p: standing(0), ht }));
  const hits = (ht: unknown) => {
    const m = pose(ht);
    return m?.t === 'pose' ? (m.ht ?? null) : null;
  };
  const ok = { to: 'p2', on: 'cruiser', vid: 'police-chase-1', n: 30, push: [2, -1] };
  it('carries a hit on a cruiser to its owner, its numbers in bounds', () => {
    expect(hits([{ ...ok, extra: 1 }])).toEqual([ok]);
    for (const bad of [{ n: 0 }, { n: 1e6 }, { vid: 'no spaces!' }, { push: [0, 99] }, { to: 7 }, { vid: undefined }, { on: 'house' }]) expect(pose([ok, { ...ok, ...bad }])).toBeNull();
    // On a player (in a match): with the weapon, no cruiser.
    const pvp = { to: 'p2', on: 'player', n: 20, push: [1, 0], w: 'pistol' };
    expect(hits([pvp, ok])).toEqual([pvp, ok]);
    expect(pose([{ ...pvp, w: undefined }])).toBeNull();
    // Not too many in one pose, and a list; none at all leaves it out.
    expect(pose(Array(outboxRules.hits + 1).fill(ok))).toBeNull();
    expect(pose(ok)).toBeNull();
    expect(pose([])).toEqual({ t: 'pose', p: standing(0) });
    // Hits no longer travel on their own.
    expect(parseClientMessage(JSON.stringify({ t: 'hit', ...ok }))).toBeNull();
  });
});

// A real server, as in lobby-server.test.ts.
let server: Server | undefined;
let lobby: ReturnType<typeof attachLobby> | undefined;
const clients: LobbyClient[] = [];

async function start() {
  const s = createServer((_, res) => res.writeHead(404).end());
  server = s;
  lobby = attachLobby(s, { poseMs: 20 });
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
}
function client(url: string, token: string, name: string) {
  const c = new LobbyClient(url, token, () => name, { retryMs: 50 });
  clients.push(c);
  c.connect();
  return c;
}
async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  lobby?.close();
  if (server) await new Promise((r) => server!.close(r));
  server = lobby = undefined;
});

const standing = (x: number, z = 0): FootPose => ({ k: 'foot', x, y: 0, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });

describe('town vehicles on the server', () => {
  it("keep the damage one player saw done to an idle one, and tell everyone", async () => {
    const url = await start();
    const dad = client(url, 'token-dad-2', 'Dad');
    const sam = client(url, 'token-sam-2', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null && dad.id !== null);
    dad.send({ t: 'wreck', vid: 'rs6', cd: 35, fi: 1 });
    await until(() => (sam.view?.vehicles ?? []).length > 0);
    expect(sam.view!.vehicles).toEqual([{ id: 'rs6', by: null, dm: { cd: 35, fi: 1 } }]);
  });
});

describe('on the server', () => {
  it("passes hits on a player's cruiser to that player, summed, but not on one they don't have or from too far", async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null && dad.id !== null);
    const got: TownEffect[] = [];
    dad.onEffects = (list) => got.push(...list);
    dad.sendPose(standing(0, 0), { escorts: [{ ...cruiser, x: 20, z: 5 }] });
    sam.sendPose(standing(100, 0));
    await new Promise((r) => setTimeout(r, 100));
    // Two hits on it go out together with Sam's next update.
    sam.cop(dad.id!, 'police-chase-1', 7.5, [1, 0]);
    sam.cop(dad.id!, 'police-chase-1', 7.5, [1, 0]);
    // One on a cruiser Dad doesn't have.
    sam.cop(dad.id!, 'police-chase-9', 7.5, [1, 0]);
    sam.sendPose(standing(100, 0));
    await until(() => got.length > 0);
    await new Promise((r) => setTimeout(r, 100));
    expect(got).toEqual([{ k: 'cop', by: sam.id, vid: 'police-chase-1', n: 15, push: [2, 0] }]);
    // From over 950 m away: nothing.
    sam.sendPose(standing(1200, 0));
    await new Promise((r) => setTimeout(r, 100));
    sam.cop(dad.id!, 'police-chase-1', 7.5, [1, 0]);
    sam.sendPose(standing(1200, 0));
    await new Promise((r) => setTimeout(r, 200));
    expect(got).toHaveLength(1);
  });
});
