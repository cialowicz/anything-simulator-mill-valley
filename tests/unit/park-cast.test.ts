// Mesozoic Mountain's cast in the shared town (docs/object-model-design.md): one Jamie and
// Officer Brooks, and one Dr. Vance, each with one player, whose device runs them.
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachLobby } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import { TownHost } from '../../src/net/town-host';
import type { MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { SharedState } from '../../src/net/shared-state';
import { blackoutState } from '../../src/gameplay/blackout';
import { castRole, vanceTo, castRules } from '../../src/gameplay/park-cast';
import { parseCast, fitPose, outboxRules } from '../../src/net/outbox';
import type { FootPose } from '../../src/net/presence';

const at = (id: string) => ({ id, x: 0, z: 0, host: false });

describe('who has the cast', () => {
  it('is whoever took them while nobody had them, until they hand them on or let them go', () => {
    const s = new SharedState(blackoutState());
    expect(s.get('park:guide')).toBe('');
    expect(s.ask('park:guide', 'p1', at('p1'))).toBe(true);
    // Not someone else's to take, nor to hand to themselves.
    expect(s.ask('park:guide', 'p2', at('p2'))).toBe(false);
    // The one who has them may hand them on, or let them go.
    expect(s.ask('park:guide', 'p2', at('p1'))).toBe(true);
    expect(s.ask('park:guide', '', at('p1'))).toBe(false);
    expect(s.ask('park:guide', '', at('p2'))).toBe(true);
    // Dr. Vance the same.
    expect(s.ask('park:vance', 'p3', at('p3'))).toBe(true);
    expect(s.ask('park:vance', 'p1', at('p3'))).toBe(true);
    expect(s.ask('park:vance', 'p3', at('p3'))).toBe(false);
  });

  it('brought to the landing counts for everyone, said by the one they were with', () => {
    const s = new SharedState(blackoutState());
    s.ask('park:guide', 'p1', at('p1'));
    expect(s.ask('park:safe', true, at('p2'))).toBe(false);
    expect(s.ask('park:safe', true, at('p1'))).toBe(true);
  });

  it('tells each device whether a companion is its own to run, another player’s to draw, or nobody’s', () => {
    expect(castRole(null, 'p1')).toBe('alone');
    expect(castRole('', 'p1')).toBe('free');
    expect(castRole('p1', 'p1')).toBe('mine');
    expect(castRole('p2', 'p1')).toBe('theirs');
  });

  it('hands Dr. Vance to another player only when they are clearly nearer to him', () => {
    const vance = { x: 0, z: 0 };
    const me = { x: 10, z: 0 };
    expect(vanceTo(vance, me, [{ id: 'p2', x: 0, z: 5 }])).toBeNull();
    expect(vanceTo(vance, me, [{ id: 'p2', x: 0, z: 2 }, { id: 'p3', x: 50, z: 0 }])).toBeNull();
    expect(vanceTo(vance, { x: 40, z: 0 }, [{ id: 'p2', x: 0, z: 2 }, { id: 'p3', x: 1, z: 0 }])).toBe('p3');
    expect(castRules.handover).toBeGreaterThan(10);
  });
});

describe('the cast on the wire', () => {
  const brooks = { w: 1 as const, x: 10.5, y: 2, z: -3.25, h: 0.5, v: 1.4, ap: 0.1, rc: 0.5 };
  it('carries up to three of them, their aim, and the darts, and rejects nonsense', () => {
    expect(parseCast({ c: [brooks], d: [[1, 2, 3, 4, 5, 6, 1, 7]] })).toEqual({ c: [brooks], d: [[1, 2, 3, 4, 5, 6, 1, 7]] });
    expect(parseCast({ c: [{ ...brooks, w: 5 }] })).toBeNull();
    expect(parseCast({ c: [brooks, brooks, brooks, brooks] })).toBeNull();
    expect(parseCast({ c: [{ ...brooks, x: 'a' }] })).toBeNull();
    expect(parseCast({ c: [brooks], d: [[1, 2, 3]] })).toBeNull();
  });

  it('goes with your pose, within the limit', () => {
    const foot: FootPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };
    const m = fitPose(foot, [], [], [], { c: [brooks, { ...brooks, w: 0 }, { ...brooks, w: 2 }], d: [[1, 2, 3, 4, 5, 6, 1, 7]] });
    expect(m.cs?.c).toHaveLength(3);
    expect(JSON.stringify({ t: 'pose', ...m }).length).toBeLessThan(outboxRules.maxBytes);
  });
});

describe('on the server', () => {
  it('frees the cast a player had when they leave', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    const h = TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    h.state.ask('park:guide', 'p1', at('p1'));
    h.state.ask('park:vance', 'p2', at('p2'));
    h.leave('p1');
    expect(h.state.get('park:guide')).toBe('');
    expect(h.state.get('park:vance')).toBe('p2');
  }, 120_000);

  let server: Server | undefined;
  let lobby: ReturnType<typeof attachLobby> | undefined;
  const clients: LobbyClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    lobby?.close();
    if (server) await new Promise((r) => server!.close(r));
    server = lobby = undefined;
  });

  it("passes one player's cast on to the others with their pose", async () => {
    const s = createServer((_, res) => res.writeHead(404).end());
    server = s;
    lobby = attachLobby(s, { poseMs: 20 });
    await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
    const url = `ws://127.0.0.1:${(s.address() as AddressInfo).port}/ws`;
    const client = (token: string, name: string) => {
      const c = new LobbyClient(url, token, () => name, { retryMs: 50 });
      clients.push(c);
      c.connect();
      return c;
    };
    const until = async (check: () => boolean) => {
      const end = Date.now() + 3000;
      while (!check()) {
        if (Date.now() > end) throw new Error('timed out');
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    const dad = client('token-dad-3', 'Dad');
    const sam = client('token-sam-3', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null && dad.id !== null);
    const foot: FootPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };
    const cast = { c: [{ w: 1 as const, x: 3, y: 0, z: 1, h: 0, v: 0, ap: 0.2, rc: 1 }], d: [[0, 1.4, 0, 9, 1, 9, 1, 1] as [number, number, number, number, number, number, 0 | 1, number]] };
    dad.sendPose(foot, { cast });
    await until(() => sam.casts.has(dad.id!));
    expect(sam.casts.get(dad.id!)!.cast).toEqual(cast);
    // A pose without one: gone.
    dad.sendPose(foot);
    await until(() => !sam.casts.has(dad.id!));
  });
});
