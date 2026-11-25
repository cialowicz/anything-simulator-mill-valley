import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { attachLobby } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import type { FootPose } from '../../src/net/presence';
import type { LocalSky } from '../../src/net/town-clock';

// A real HTTP server with the lobby attached, and real WebSocket clients (Node's own).
let server: Server;
let lobby: ReturnType<typeof attachLobby>;
const clients: LobbyClient[] = [];

async function start(options: Parameters<typeof attachLobby>[1] = {}) {
  server = createServer((_, res) => res.writeHead(404).end());
  lobby = attachLobby(server, options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
}

function client(url: string, token: string, name: string, sky?: LocalSky) {
  const c = new LobbyClient(url, token, () => name, { retryMs: 50, sky: sky && (() => sky) });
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
  await new Promise((r) => server?.close(r));
});

describe('the lobby server', () => {
  it('seats players, shares the lobby and the chat, and lets the host start', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.view?.players.length === 2);
    expect(sam.view!.host).toBe(dad.id);

    dad.send({ t: 'mode', mode: 'ctf' });
    await until(() => sam.view?.mode === 'ctf');
    expect(sam.view!.players.map((p) => p.team)).toEqual(['red', 'blue']);

    sam.send({ t: 'chat', text: 'hi dad' });
    await until(() => dad.chat.some((l) => l.text === 'hi dad'));
    expect(dad.chat.find((l) => l.text === 'hi dad')!.from).toBe('Sam');

    sam.send({ t: 'start' });
    await until(() => sam.error === 'Only the host can do that.');
    dad.send({ t: 'ready', ready: true });
    sam.send({ t: 'ready', ready: true });
    await until(() => dad.view!.players.every((p) => p.ready));
    dad.send({ t: 'start' });
    await until(() => sam.view?.playing === true);
  });

  it('sends the recent chat to someone who joins later', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    dad.send({ t: 'chat', text: 'welcome' });
    await until(() => dad.chat.some((l) => l.text === 'welcome'));
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.chat.some((l) => l.text === 'welcome'));
  });

  it('shares one clock: on joining, when the host changes it, and in step', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null && dad.skyNow() !== null);
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.skyNow() !== null);
    expect(sam.skyNow()!.time).toBe('cycle');
    expect(Math.abs(sam.skyNow()!.hour - dad.skyNow()!.hour)).toBeLessThan(1 / 60);
    sam.send({ t: 'sky', time: 'noon', weather: 'clear' });
    await until(() => sam.error === 'Only the host can do that.');
    dad.send({ t: 'sky', time: 'night', weather: 'stormy' });
    await until(() => sam.skyNow()?.time === 'night');
    expect(sam.skyNow()).toMatchObject({ time: 'night', weather: 'stormy', hour: 23 });
    await until(() => sam.chat.some((l) => l.text === 'Dad set the time to night.'));
  });

  it('seeds the clock from the first player in', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad', { time: 'cycle', weather: 'changing', hour: 20.5, hours: 30 });
    await until(() => dad.id !== null);
    const sam = client(url, 'token-sam-1', 'Sam', { time: 'noon', weather: 'clear', hour: 12, hours: 0 });
    await until(() => sam.skyNow() !== null && dad.skyNow() !== null && Math.abs(sam.skyNow()!.hour - 20.5) < 0.05);
    expect(sam.skyNow()!.hours).toBeCloseTo(30, 1);
    expect(sam.skyNow()!.time).toBe('cycle');
  });

  it('gives a reconnecting player the same seat, and shows them away meanwhile', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.id !== null);
    const id = sam.id;
    lobby.drop(id!);
    await until(() => dad.view!.players.find((p) => p.id === id)?.away === true || sam.status !== 'open');
    await until(() => sam.status === 'open' && dad.view!.players.find((p) => p.id === id)?.away === false);
    expect(sam.id).toBe(id);
    expect(dad.view!.players).toHaveLength(2);
  });

  it('refuses the 13th player', async () => {
    const url = await start();
    const seated = Array.from({ length: 12 }, (_, i) => client(url, 'token-player-' + i, 'P' + i));
    await until(() => seated.every((c) => c.id !== null));
    const late = client(url, 'token-late-01', 'Late');
    await until(() => late.status === 'refused');
    expect(late.error).toBe('The game is full (12 players).');
  });

  it('frees the seat of someone who leaves', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2);
    sam.leave();
    await until(() => dad.view?.players.length === 1);
    expect(dad.chat.at(-1)?.text).toBe('Sam left.');
  });

  it('ignores malformed messages and closes oversized ones', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    const raw = new WebSocket(url);
    await new Promise((r) => raw.addEventListener('open', r));
    raw.send('{"t":"mode","mode":"ctf"}');
    raw.send('garbage');
    const closed = new Promise((r) => raw.addEventListener('close', r));
    raw.send('x'.repeat(5000));
    await closed;
    // Not seated, so its mode change did nothing.
    expect(dad.view!.mode).toBe('coop');
  });

  it('refuses a connection from a page on another site', async () => {
    const url = await start();
    const { WebSocket: Ws } = await import('ws');
    const foreign = new Ws(url, { origin: 'https://evil.example' });
    const result = await new Promise((resolve) => {
      foreign.on('open', () => resolve('open'));
      foreign.on('error', () => resolve('refused'));
    });
    expect(result).toBe('refused');
  });

  it('frees a dropped seat after the grace period', async () => {
    let now = 0;
    const url = await start({ now: () => now, expireMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2);
    const samId = sam.id!;
    sam.close();
    await until(() => dad.view!.players.find((p) => p.id === samId)?.away === true);
    now = 61;
    await until(() => dad.view!.players.length === 1);
  });
});

const walking = (x: number): FootPose => ({
  k: 'foot',
  x,
  y: 5,
  z: 0,
  yaw: 0,
  fw: 1,
  sd: 0,
  vy: 0,
  air: false,
  swim: false,
  dive: false,
  fall: 0,
  open: 0,
  w: null,
  pitch: 0,
  tq: null,
});

describe('players in the town', () => {
  it("passes each player's pose to the others, not back to themselves", async () => {
    const url = await start({ poseMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null);
    dad.sendPose(walking(12));
    await until(() => sam.tracks.get(dad.id!)?.size === 1);
    const time = sam.tracks.get(dad.id!)!.latest;
    expect((sam.tracks.get(dad.id!)!.sample(time) as FootPose).x).toBe(12);
    await new Promise((r) => setTimeout(r, 100));
    expect(dad.tracks.has(dad.id!)).toBe(false);
  });

  it('stops passing on a pose that is three seconds old', async () => {
    let now = 100;
    const url = await start({ poseMs: 20, now: () => now });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null);
    dad.sendPose(walking(3));
    await until(() => sam.tracks.get(dad.id!)?.size === 1);
    now = 103.5;
    await new Promise((r) => setTimeout(r, 100));
    expect(sam.tracks.get(dad.id!)?.size).toBe(1);
  });

  it('shares looks through the lobby, and drops bad poses', async () => {
    const url = await start({ poseMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null);
    dad.send({ t: 'look', look: { skin: 7 } });
    await until(() => sam.view!.players.find((p) => p.id === dad.id)?.look?.skin === 7);
    dad.send({ t: 'pose', p: { ...walking(1), x: 1e9 } } as never);
    await new Promise((r) => setTimeout(r, 100));
    expect(sam.tracks.has(dad.id!)).toBe(false);
  });

  it('forgets the track of someone who leaves', async () => {
    const url = await start({ poseMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null);
    const dadId = dad.id!;
    dad.sendPose(walking(1));
    await until(() => sam.tracks.has(dadId));
    dad.leave();
    await until(() => !sam.tracks.has(dadId));
  });
});
