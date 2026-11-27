import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachLobby } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import { Lobby, lobbyRules, type GameMode } from '../../src/net/lobby';
import { parsePose, type FootPose } from '../../src/net/presence';
import { parseClientMessage } from '../../src/net/protocol';
import type { TownEffect } from '../../src/net/town-net';

// Helping each other up in co-op, over the network (specs/31-multiplayer.md#helping-each-other-up).

const standing = (x: number, z = 0): FootPose => ({ k: 'foot', x, y: 0, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
const lying = (x: number, z = 0): FootPose => ({ ...standing(x, z), y: 0.15, tq: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] });

describe('the poses', () => {
  it('carry helping someone up, and getting up from where you lay', () => {
    expect(parsePose({ ...standing(0), hp: 0.4 })).toMatchObject({ hp: 0.4 });
    const rising = parsePose({ ...lying(0), gu: 0.3, hu: 1 });
    expect(rising).toMatchObject({ gu: 0.3, hu: 1 });
  });

  it('leave out what does not look right, without losing the pose', () => {
    const odd = parsePose({ ...standing(0), hp: 3, gu: 0.5, hu: 2 });
    expect(odd).not.toBeNull();
    expect(odd).not.toHaveProperty('hp');
    // Getting up needs the lying orientation.
    expect(odd).not.toHaveProperty('gu');
    expect(odd).not.toHaveProperty('hu');
    expect(parsePose({ ...lying(0), gu: -1 })).not.toHaveProperty('gu');
  });
});

describe('the message', () => {
  it('names who you help', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'help', to: 'p2', extra: 1 }))).toEqual({ t: 'help', to: 'p2' });
    expect(parseClientMessage(JSON.stringify({ t: 'help', to: 5 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'help', to: 'x'.repeat(40) }))).toBeNull();
  });
});

describe('the lobby check', () => {
  function playing(mode: GameMode) {
    const lobby = new Lobby();
    const ids = ['a', 'b'].map((t) => {
      const r = lobby.join('token-' + t, t, 0);
      if (!r.ok) throw new Error(r.reason);
      return r.id;
    });
    lobby.setMode(ids[0], mode);
    for (const id of ids) lobby.setReady(id, true);
    expect(lobby.start(ids[0]).ok).toBe(true);
    return { lobby, a: ids[0], b: ids[1] };
  }

  it('lets a standing player help a friend lying within reach, in co-op', () => {
    const { lobby, a, b } = playing('coop');
    expect(lobby.helpOk(a, b, standing(0), lying(1.5))).toBe(true);
    expect(lobby.helpOk(a, b, standing(0), lying(lobbyRules.helpReach + 1))).toBe(false);
    // Not someone standing, or someone already getting up.
    expect(lobby.helpOk(a, b, standing(0), standing(1))).toBe(false);
    expect(lobby.helpOk(a, b, standing(0), { ...lying(1), gu: 0.2 })).toBe(false);
    // Not from the ground yourself, not yourself, and not someone who isn't here.
    expect(lobby.helpOk(a, b, lying(0), lying(1))).toBe(false);
    expect(lobby.helpOk(a, a, standing(0), lying(1))).toBe(false);
    expect(lobby.helpOk(a, 'nobody', standing(0), lying(1))).toBe(false);
  });

  it('is co-op only', () => {
    const { lobby, a, b } = playing('deathmatch');
    expect(lobby.helpOk(a, b, standing(0), lying(1))).toBe(false);
    const idle = new Lobby();
    const r1 = idle.join('token-a', 'a', 0),
      r2 = idle.join('token-b', 'b', 0);
    if (!r1.ok || !r2.ok) throw new Error('not seated');
    expect(idle.helpOk(r1.id, r2.id, standing(0), lying(1))).toBe(false);
  });
});

// A real server, as in lobby-server.test.ts.
let server: Server | undefined;
let lobby: ReturnType<typeof attachLobby> | undefined;
const clients: LobbyClient[] = [];

async function start() {
  const s = createServer((_, res) => res.writeHead(404).end());
  server = s;
  lobby = attachLobby(s);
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

describe('on the server', () => {
  it("passes a friend's help to the one lying down, with where the helper stands", async () => {
    const url = await start();
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.id !== null);
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => leo.id !== null && sam.view?.players.length === 2);
    sam.send({ t: 'ready', ready: true });
    leo.send({ t: 'ready', ready: true });
    await until(() => sam.view!.players.every((p) => p.ready));
    sam.send({ t: 'start' });
    await until(() => leo.view?.playing === true);
    const got: TownEffect[] = [];
    leo.onEffects = (list) => got.push(...list);
    sam.sendPose(standing(10, 20));
    leo.sendPose(lying(30, 20));
    await new Promise((r) => setTimeout(r, 100));
    // Too far away: nothing.
    sam.send({ t: 'help', to: leo.id! });
    sam.sendPose(standing(29, 20));
    await new Promise((r) => setTimeout(r, 100));
    sam.send({ t: 'help', to: leo.id! });
    await until(() => got.length > 0);
    expect(got).toEqual([{ k: 'help', by: sam.id, at: [29, 20] }]);
  });
});
