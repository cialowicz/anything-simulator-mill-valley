import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket as WsClient } from 'ws';
import { attachLobby, relayable, serverRules } from '../../server/lobby-server';
import { LobbyClient } from '../../src/net/client';
import { SharedState } from '../../src/net/shared-state';
import type { StandingVehicle } from '../../src/net/lobby';
import type { FootPose } from '../../src/net/presence';
import type { LocalSky } from '../../src/net/town-clock';
import { nightRules } from '../../src/gameplay/park-night';
import { readTerrain } from './map-files';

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

// Waits here are for something to happen, with room for a busy machine (other test files, or a
// browser drawing in software alongside); a fixed sleep is only for checking nothing more happens.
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

  // Someone who became host later pushed their own Time of day and Weather onto everyone each
  // time their connection came back.
  it('doesn’t let a host who took over change the sky just by reconnecting', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-2', 'Dad', { time: 'night', weather: 'stormy', hour: 23, hours: 5 });
    await until(() => dad.id !== null && dad.skyNow()?.time === 'night');
    const sam = client(url, 'token-sam-2', 'Sam', { time: 'noon', weather: 'clear', hour: 12, hours: 0 });
    await until(() => sam.skyNow()?.time === 'night');
    dad.leave();
    await until(() => sam.host);
    lobby.drop(sam.id!);
    await until(() => sam.status !== 'open');
    await until(() => sam.status === 'open');
    await new Promise((r) => setTimeout(r, 200));
    expect(sam.skyNow()).toMatchObject({ time: 'night', weather: 'stormy' });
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

  // A blip in a match ended this device's part and started it again: a respawn at full health.
  it('says a dropped player is reconnecting, still with the game as it was, until they give up', async () => {
    const url = await start();
    const sam = client(url, 'token-sam-7', 'Sam');
    await until(() => sam.id !== null);
    expect(sam.reconnecting).toBe(false);
    lobby.drop(sam.id!);
    await until(() => sam.status !== 'open');
    expect(sam.reconnecting).toBe(true);
    expect(sam.view).not.toBeNull();
    await until(() => sam.status === 'open');
    expect(sam.reconnecting).toBe(false);
    sam.close();
    expect(sam.reconnecting).toBe(false);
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
    // The lobby goes out before the chat line that says why; on a busy machine they come apart.
    await until(() => dad.view?.players.length === 1 && dad.chat.at(-1)?.text === 'Sam left.');
    expect(dad.chat.at(-1)?.text).toBe('Sam left.');
  });

  // A browser reads a ping only as fast as its page takes in what came before it: a page busy
  // drawing (an iPad, or two pages drawn in software in the e2e) let the town's updates pile up,
  // missed two pings, and was dropped while still sending its poses 15 times a second.
  it('keeps a player who goes on sending, though their pings go unanswered, and drops one gone quiet', async () => {
    // Pings 150 ms apart and a chat line every 15 ms: a stall would have to swallow ten lines in a row.
    const url = await start({ pingMs: 150 });
    const seat = (name: string) => {
      const raw = new WsClient(url, { autoPong: false });
      raw.on('open', () => raw.send(JSON.stringify({ t: 'hello', token: `token-${name}-1`, name })));
      return raw;
    };
    const busy = seat('Busy'),
      quiet = seat('Quiet');
    let busyClosed = false,
      quietClosed = false;
    busy.on('close', () => (busyClosed = true));
    quiet.on('close', () => (quietClosed = true));
    const chatting = setInterval(() => busy.readyState === WsClient.OPEN && busy.send(JSON.stringify({ t: 'chat', text: 'still here' })), 15);
    try {
      await until(() => quietClosed, 5000);
      await new Promise((r) => setTimeout(r, 600));
      expect(busyClosed).toBe(false);
    } finally {
      clearInterval(chatting);
      busy.close();
      quiet.terminate();
    }
  });

  it('closes a connection that never says hello', async () => {
    expect(serverRules.helloMs).toBe(5000);
    // Long enough for a client's hello to arrive on a busy machine.
    const url = await start({ helloMs: 400 });
    const raw = new WsClient(url);
    let closed = false;
    raw.on('close', () => (closed = true));
    await new Promise((r) => raw.once('open', r));
    await until(() => closed, 5000);
    // One that does stays.
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    await new Promise((r) => setTimeout(r, 600));
    expect(dad.status).toBe('open');
  });

  it('refuses connections past its limit, and takes them again once some go', async () => {
    expect(serverRules.connections).toBe(32);
    const url = await start({ connections: 3 });
    const open = (raw: WsClient) => new Promise<boolean>((r) => {
      raw.once('open', () => r(true));
      raw.once('error', () => r(false));
    });
    const three = [new WsClient(url), new WsClient(url), new WsClient(url)];
    expect(await Promise.all(three.map(open))).toEqual([true, true, true]);
    const fourth = new WsClient(url);
    expect(await open(fourth)).toBe(false);
    three[0].close();
    // Taken again once the server has seen it go: try until it is.
    let fifth = new WsClient(url);
    const end = Date.now() + 5000;
    while (!(await open(fifth)) && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 50));
      fifth = new WsClient(url);
    }
    expect(fifth.readyState).toBe(WsClient.OPEN);
    for (const raw of [...three, fifth]) raw.close();
  });

  // Toggling ready 50 times a second sent the whole lobby to everyone each time.
  it('sends the lobby at most 15 times a second, and only when it changed', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    const raw = new WsClient(url);
    let views = 0;
    raw.on('message', (d) => {
      if (JSON.parse(d.toString()).t === 'view') views++;
    });
    await new Promise((r) => raw.once('open', r));
    raw.send(JSON.stringify({ t: 'hello', token: 'token-raw-1', name: 'Raw' }));
    await until(() => dad.view?.players.length === 2);
    await new Promise((r) => setTimeout(r, 150));
    views = 0;
    const began = Date.now();
    // 100 toggles in half a second, ending ready.
    for (let i = 0; i < 100; i++) {
      dad.send({ t: 'ready', ready: i % 2 === 0 });
      if (i % 10 === 9) await new Promise((r) => setTimeout(r, 50));
    }
    dad.send({ t: 'ready', ready: true });
    await until(() => dad.view?.players.find((p) => p.id === dad.id)?.ready === true);
    await new Promise((r) => setTimeout(r, 200));
    expect(views).toBeGreaterThan(0);
    // At most one each 1/15 s of the time it took (about 12 in the 0.75 s it takes when not slowed).
    expect(views).toBeLessThanOrEqual(Math.ceil((Date.now() - began) / serverRules.shareMs) + 1);
    expect(views).toBeLessThan(50);
    // Nothing changing: nothing more sent.
    views = 0;
    for (let i = 0; i < 10; i++) dad.send({ t: 'ready', ready: true });
    await new Promise((r) => setTimeout(r, 200));
    expect(views).toBe(0);
    raw.close();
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

  // Two hits a tick took a device past 60 a second, "taken in"s counted too, and the server
  // dropped the rest of the second whatever it was: a knockout, the story, a carjack.
  it("never counts a \"taken in\" against the limit, and lets 120 others a second through", async () => {
    expect(serverRules.perSecond).toBe(120);
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    const raw = new WebSocket(url);
    await new Promise((r) => raw.addEventListener('open', r));
    const pose = JSON.stringify({ t: 'pose', p: { k: 'foot', x: 5, y: 0, z: 5, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null } });
    // Within one second: seated, 300 "taken in"s, 100 poses, then a line in the chat.
    raw.send(JSON.stringify({ t: 'hello', token: 'token-raw-1', name: 'Raw' }));
    for (let i = 0; i < 300; i++) raw.send('{"t":"want"}');
    for (let i = 0; i < 100; i++) raw.send(pose);
    raw.send(JSON.stringify({ t: 'chat', text: 'made it' }));
    await until(() => dad.chat.some((l) => l.text === 'made it'));
    // Far past it, the rest of the second is dropped before it's even read.
    for (let i = 0; i < 150; i++) raw.send(pose);
    raw.send(JSON.stringify({ t: 'chat', text: 'too many' }));
    raw.send(JSON.stringify({ t: 'chat', text: 'too many' }));
    await new Promise((r) => setTimeout(r, 200));
    expect(dad.chat.some((l) => l.text === 'too many')).toBe(false);
    raw.close();
  });

  // Snapshots go out ten times a second as JSON: compressed on the wire, past 1 KB.
  it('offers compression to a connection that asks for it', async () => {
    const { WebSocket: Ws } = await import('ws');
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    await until(() => dad.id !== null);
    for (let i = 0; i < 5; i++) dad.send({ t: 'chat', text: `line ${i} `.repeat(25) });
    await until(() => dad.chat.length >= 5);
    const ws = new Ws(url, { perMessageDeflate: true });
    await new Promise((r) => ws.once('open', r));
    expect(ws.extensions).toContain('permessage-deflate');
    // A large message still arrives whole: the welcome, with the chat so far.
    const got = new Promise<string>((r) => ws.on('message', (d) => r(d.toString())));
    ws.send(JSON.stringify({ t: 'hello', token: 'token-zip-1', name: 'Zip' }));
    const welcome = await got;
    expect(welcome.length).toBeGreaterThan(1024);
    expect(JSON.parse(welcome).chat.length).toBeGreaterThanOrEqual(5);
    ws.close();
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

describe('the shared town on the server', () => {
  it('sends two players near each other the same cars, and claims a town vehicle for its driver', async () => {
    const { readFileSync } = await import('node:fs');
    const { TownHost } = await import('../../src/net/town-host');
    const { Kind } = await import('../../src/world/map');
    const bin = readTerrain();
    const town = TownHost.fromMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const url = await start({ town, townStepMs: 10, townSendMs: 30 });
    const at = town.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
    const foot = (dx: number): FootPose => ({ k: 'foot', x: at.x + dx, y: 0, z: at.z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
    const sam = client(url, 'token-sam-1', 'Sam');
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => sam.id !== null && leo.id !== null);
    sam.sendPose(foot(0));
    leo.sendPose(foot(20));
    await until(() => sam.sharedTown && leo.sharedTown, 5000);
    const ids = (c: LobbyClient) => new Set(c.town.at(c.serverNow() + 1)!.cars.filter((car) => Math.hypot(car.x - at.x, car.z - at.z) < 500).map((car) => car.i));
    await until(() => ids(sam).size > 0, 5000);
    // The newest snapshots may be a step apart: compare what both have seen near them.
    await until(() => [...ids(sam)].some((i) => ids(leo).has(i)), 5000);

    // A device that doesn't take in its snapshots gets no more of them.
    let count = 0;
    const send = leo.send.bind(leo);
    leo.send = (m) => (m.t === 'want' ? undefined : send(m));
    const add = leo.town.add.bind(leo.town);
    leo.town.add = (t, s) => {
      count++;
      add(t, s);
    };
    await new Promise((r) => setTimeout(r, 400));
    expect(count).toBeLessThanOrEqual(1);

    sam.sendPose({ k: 'ride', model: 'pickup', vid: 'pickup', paint: null, x: at.x, y: 0, z: at.z, q: [0, 0, 0, 1], yaw: 0, speed: 2, steer: 0, siren: false, ramp: 0 });
    await until(() => leo.view?.vehicles.some((v) => v.id === 'pickup' && v.by === sam.id) ?? false);
    // It parses the whole real map, which takes a few seconds on a busy machine.
  }, 120_000);
});

describe('shared state', () => {
  /** A town with nothing in it but a door anyone may open, and the power, which is the server's. */
  const stateTown = () => {
    const state = new SharedState({ door: { initial: false, allow: () => true }, power: { initial: false } });
    return {
      state,
      town: { hour: 14, state, pose() {}, leave() {}, step() {}, snapshot: () => null, effects: () => [], event: () => {} },
    };
  };
  const standing: FootPose = { k: 'foot', x: 5, y: 0, z: 5, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

  it('gives every player each change, and a later joiner all the values', async () => {
    const { town, state } = stateTown();
    const url = await start({ town, townStepMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.state.door === false && sam.state.door === false);
    sam.sendPose(standing);
    // The server's own name, and one there's no such thing as, change nothing.
    sam.send({ t: 'ask', name: 'power', value: true });
    sam.send({ t: 'ask', name: 'fences', value: true });
    sam.send({ t: 'ask', name: 'door', value: true });
    await until(() => dad.state.door === true && sam.state.door === true);
    expect(dad.state).toEqual({ door: true, power: false });
    // The server's own change goes out after its step.
    state.set('power', true);
    await until(() => dad.state.power === true && sam.state.power === true);
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => leo.state.door === true && leo.state.power === true);
  });

  it('passes plowed streets on to everyone else, and gives a later joiner all of them (specs/48-seasons.md#snow-on-the-roads)', async () => {
    const url = await start();
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    const heard: number[][][] = [[], [], []];
    dad.onPlowed = (list) => heard[0].push(...list);
    sam.onPlowed = (list) => heard[1].push(...list);
    await until(() => dad.id !== null && sam.id !== null);
    dad.sendPose(standing);
    await new Promise((r) => setTimeout(r, 50));
    // A stroke by where Dad is goes to Sam (not back to Dad); one far from him is dropped.
    dad.send({ t: 'plow', list: [[standing.x, standing.z, standing.x + 4, standing.z, 100], [standing.x + 900, standing.z, standing.x + 904, standing.z, 100]] });
    await until(() => heard[1].length === 1);
    expect(heard[1][0]).toEqual([standing.x, standing.z, standing.x + 4, standing.z, 100]);
    expect(heard[0]).toEqual([]);
    const leo = client(url, 'token-leo-1', 'Leo');
    leo.onPlowed = (list) => heard[2].push(...list);
    await until(() => heard[2].length === 1);
    // Sam's iPad sleeps and wakes: the server sends every stroke again, and Sam has each once.
    const round = sam.plowedRound;
    lobby.drop(sam.id!);
    await until(() => sam.plowedRound > round && sam.status === 'open' && heard[1].length === 2);
    expect(sam.plowed).toEqual([[standing.x, standing.z, standing.x + 4, standing.z, 100]]);
  });

  it('ignores a player who has not said where they are', async () => {
    const { town, state } = stateTown();
    const url = await start({ town });
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.state.door === false);
    sam.send({ t: 'ask', name: 'door', value: true });
    sam.send({ t: 'chat', text: 'after' });
    await until(() => sam.chat.some((l) => l.text === 'after'));
    expect(state.get('door')).toBe(false);
  });
});

describe('the island story’s dawn', () => {
  /** A town holding only the island story's stage. */
  const islandTown = () => {
    const state = new SharedState({ 'bo:stage': { initial: 'off' } });
    return { state, town: { hour: 14, state, pose() {}, leave() {}, step() {}, snapshot: () => null, effects: () => [], event: () => {} } };
  };
  const standing: FootPose = { k: 'foot', x: 5, y: 0, z: 5, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

  for (const [time, hour] of [['cycle', nightRules.dawnHour], ['night', 23]] as const)
    it(`sets a ${time} clock ${time === 'cycle' ? 'to morning' : 'nowhere'} for everyone when the story ends`, async () => {
      const { town, state } = islandTown();
      const url = await start({ town, townStepMs: 20 });
      const dad = client(url, 'token-dad-1', 'Dad', { time, weather: 'changing', hour: 14, hours: 0 });
      await until(() => dad.skyNow() !== null);
      dad.sendPose(standing);
      state.set('bo:stage', 'camp');
      await new Promise((r) => setTimeout(r, 100));
      expect(dad.skyNow()!.hour).toBeCloseTo(time === 'cycle' ? 14 : 23, 0);
      state.set('bo:stage', 'done');
      await until(() => Math.abs(dad.skyNow()!.hour - hour) < 0.2);
      const sam = client(url, 'token-sam-1', 'Sam');
      await until(() => sam.skyNow() !== null);
      expect(sam.skyNow()!.hour).toBeCloseTo(hour, 0);
    });
});

describe('the Dipsea together (specs/60-dipsea.md#together)', () => {
  it('tells everyone who’s in it, and slows the day on every device while it’s on', async () => {
    const dipsea: { race: object | null; news: { id: string; did: string }[] } = { race: null, news: [] };
    const town = { hour: 8, dipsea, pose() {}, leave() {}, step() {}, snapshot: () => null, effects: () => [], event: () => {} };
    const url = await start({ town, townStepMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad', { time: 'cycle', weather: 'changing', hour: 8, hours: 0 });
    await until(() => dad.skyNow() !== null);
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.skyNow() !== null);
    expect(sam.sky?.pace).toBeUndefined();
    dipsea.race = {};
    dipsea.news.push({ id: dad.id!, did: 'is running the Dipsea as Nora Quinn' });
    await until(() => sam.chat.some((l) => l.text === 'Dad is running the Dipsea as Nora Quinn') && sam.sky?.pace !== undefined);
    expect(sam.sky!.pace).toBeCloseTo(4 / 60);
    dipsea.race = null;
    await until(() => sam.sky?.pace === undefined);
  });
});

describe('staying in the shared town', () => {
  /** A town with nothing in it: it only answers with snapshots. */
  const emptyTown = () => {
    const events: { id: string; e: { k: string } }[] = [];
    return {
      events,
      town: {
        hour: 14,
        pose() {},
        leave() {},
        step() {},
        snapshot: () => ({ t: 0, cars: [], people: [], animals: [], monsters: [], officers: [], planes: [] }),
        effects: () => [],
        event: (id: string, e: { k: string }) => void events.push({ id, e }),
      },
    };
  };
  const standing: FootPose = { k: 'foot', x: 5, y: 0, z: 5, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: 'pistol', pitch: 0, tq: null };

  it('keeps sending snapshots to a device aiming and firing every frame', async () => {
    const { town, events } = emptyTown();
    const url = await start({ town, townSendMs: 100 });
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.id !== null);
    let snapshots = 0;
    const add = sam.town.add.bind(sam.town);
    sam.town.add = (t, s) => {
      snapshots++;
      add(t, s);
    };
    // Three seconds at 60 frames a second: a gun held up and firing, a pose every fourth frame.
    for (let frame = 0; frame < 180; frame++) {
      sam.townEvent({ k: 'menace', o: [5, 1.5, 5], d: [0, 0, -1], r: 20 });
      sam.townEvent({ k: 'alarm', x: 5, z: 5, r: 40 });
      if (frame % 4 === 0) sam.sendPose(standing);
      await new Promise((r) => setTimeout(r, 1000 / 60));
    }
    expect(sam.sharedTown).toBe(true);
    // Ten a second asked for; a busy test machine may manage fewer, but never none for long.
    expect(snapshots).toBeGreaterThan(15);
    expect(events.some((e) => e.e.k === 'menace')).toBe(true);
    expect(events.some((e) => e.e.k === 'alarm')).toBe(true);
  }, 120_000);

  // Measured against the clock, a page frozen for 2 s (its messages still waiting) counted the
  // shared town gone, tore it down and spawned a town of its own for a frame.
  it('doesn’t count the shared town gone because the page itself stalled', async () => {
    const { town } = emptyTown();
    const url = await start({ town, townSendMs: 50 });
    const leo = client(url, 'token-leo-3', 'Leo');
    await until(() => leo.id !== null);
    leo.sendPose(standing);
    await until(() => leo.sharedTown);
    // The page's clock jumps 3 s, as after a stall, before any news has come in.
    const local = performance.now() / 1000;
    Object.defineProperty(leo, 'local', { value: () => local + 3 });
    expect(leo.sharedTown).toBe(true);
  });

  // Snapshots come one at a time, each after the last was taken in: had a "taken in" ever gone
  // missing, they'd have stopped for good.
  it('asks again for snapshots when none has come for a second', async () => {
    const { town } = emptyTown();
    const url = await start({ town, townSendMs: 50 });
    const leo = client(url, 'token-leo-4', 'Leo');
    await until(() => leo.id !== null);
    leo.sendPose(standing);
    await until(() => leo.sharedTown);
    // The next "taken in" is lost.
    const send = leo.send.bind(leo);
    let lost = false;
    leo.send = (m) => {
      if (!lost && m.t === 'want') lost = true;
      else send(m);
    };
    await until(() => lost);
    let count = 0;
    const add = leo.town.add.bind(leo.town);
    leo.town.add = (t, s) => {
      count++;
      add(t, s);
    };
    const poses = setInterval(() => leo.sendPose(standing), 66);
    // About 2.5 s when not slowed; had they stopped for good, it would never get there.
    try {
      await until(() => count > 5, 15_000);
    } finally {
      clearInterval(poses);
    }
  }, 30_000);

  it('keeps sending snapshots to a device far past the message limit', async () => {
    const { town } = emptyTown();
    const url = await start({ town, townSendMs: 50 });
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => leo.id !== null);
    leo.sendPose(standing);
    await until(() => leo.sharedTown);
    let count = 0;
    const add = leo.town.add.bind(leo.town);
    leo.town.add = (t, s) => {
      count++;
      add(t, s);
    };
    // An old page aiming every frame and more: 200 messages a second, single events unbatched.
    const flood = setInterval(() => leo.send({ t: 'town', e: { k: 'menace', o: [5, 1.5, 5], d: [0, 0, -1], r: 20 } } as never), 5);
    const poses = setInterval(() => leo.sendPose(standing), 66);
    // About 3 s when not slowed, flooding all the while.
    try {
      await until(() => count > 15, 30_000);
      expect(leo.sharedTown).toBe(true);
    } finally {
      clearInterval(flood);
      clearInterval(poses);
    }
  }, 120_000);

  it("passes one player's shots, blasts, rockets and chase cars to the other, each once", async () => {
    const url = await start({ poseMs: 20 });
    const dad = client(url, 'token-dad-1', 'Dad');
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => dad.view?.players.length === 2 && sam.id !== null);
    const cruiser = { k: 'ride' as const, model: 'police', vid: 'police-chase-1', paint: null, x: 20, y: 0, z: 5, q: [0, 0, 0, 1] as [number, number, number, number], yaw: 0, speed: 15, steer: 0, siren: true, ramp: 0 };
    dad.sendPose(standing, {
      fx: [
        { k: 'shot', w: 'pistol', f: [5, 1.4, 5], t: [5, 1.4, -20], h: 'world' },
        { k: 'blast', at: [5, 0, -20] },
      ],
    });
    // The next pose, before the relay, carries more: both reach Sam. Rockets and chase cars are
    // as the newest pose has them.
    dad.sendPose(standing, { fx: [{ k: 'honk' }], rockets: [{ position: { x: 5, y: 2, z: 5 }, velocity: { x: 0, y: 0, z: -80 } }], escorts: [cruiser] });
    await until(() => sam.fx.length >= 3);
    dad.sendPose(standing);
    await new Promise((r) => setTimeout(r, 100));
    expect(sam.fx.map((f) => f.fx.k)).toEqual(['shot', 'blast', 'honk']);
    expect(sam.fx.every((f) => f.id === dad.id)).toBe(true);
    expect(sam.rockets.get(dad.id!)?.list).toEqual([[5, 2, 5, 0, 0, -80]]);
    const chase = [...sam.escorts.values()];
    expect(chase.length).toBe(1);
    expect(chase[0].owner).toBe(dad.id);
    expect(chase[0].track.sample(chase[0].track.latest)).toMatchObject({ model: 'police', siren: true });
    expect(dad.fx.length).toBe(0);
  });
});

describe('matches on the server', () => {
  it("passes one player's hit to the other, and scores their knockout", async () => {
    const url = await start();
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.id !== null);
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => leo.id !== null && sam.view?.players.length === 2);
    sam.send({ t: 'mode', mode: 'deathmatch' });
    await until(() => leo.view?.mode === 'deathmatch');
    sam.send({ t: 'ready', ready: true });
    leo.send({ t: 'ready', ready: true });
    await until(() => sam.view!.players.every((p) => p.ready));
    sam.send({ t: 'start' });
    await until(() => !!leo.view?.match);
    const pose = (x: number): FootPose => ({ k: 'foot', x, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
    sam.sendPose(pose(0));
    leo.sendPose(pose(30));
    const hits: unknown[] = [];
    leo.onEffects = (list) => hits.push(...list);
    // Give the poses a moment to land, then shoot.
    await new Promise((r) => setTimeout(r, 100));
    // Hits go out inside the next pose.
    sam.pvp(leo.id!, 20, [3, 0], 'pistol');
    sam.sendPose(pose(0));
    await until(() => hits.length > 0);
    expect(hits[0]).toEqual({ k: 'shot', by: sam.id, n: 20, push: [3, 0], w: 'pistol' });
    // A bat can't reach 30 m.
    sam.pvp(leo.id!, 34, [3, 0], 'bat');
    sam.sendPose(pose(0));
    leo.send({ t: 'down', by: sam.id });
    // The score comes with the lobby and the line in the chat apart: under load, one lands first.
    await until(() => sam.view?.match?.score[sam.id!] === 1 && sam.chat.at(-1)?.text === 'Sam knocked out Leo.');
    expect(hits).toHaveLength(1);
  });
});

describe('co-op on the server', () => {
  it("shares one player's story progress with the other, and keeps the party save on disk", async () => {
    const { mkdtempSync, readFileSync, existsSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const file = join(mkdtempSync(join(tmpdir(), 'party-')), 'party-save.json');
    const url = await start({ partyFile: file });
    const sam = client(url, 'token-sam-1', 'Sam');
    await until(() => sam.id !== null);
    const leo = client(url, 'token-leo-1', 'Leo');
    await until(() => leo.id !== null && sam.view?.players.length === 2);
    sam.send({ t: 'ready', ready: true });
    leo.send({ t: 'ready', ready: true });
    await until(() => sam.view!.players.every((p) => p.ready));
    sam.send({ t: 'start' });
    await until(() => leo.view?.party?.progress.step === 'meet');
    leo.send({ t: 'story', p: { step: 'scout', sightings: [], items: { goo: 0, firstAid: 1 }, acorns: [2], found: [] } });
    await until(() => sam.view?.party?.progress.step === 'scout');
    expect(sam.view!.party!.progress.acorns).toEqual([2]);
    await until(() => existsSync(file), 4000);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ step: 'scout', acorns: [2] });
    // A new server picks the party up where it was.
    lobby.close();
    await new Promise((r) => server.close(r));
    const again = await start({ partyFile: file });
    const ben = client(again, 'token-ben-1', 'Ben');
    await until(() => ben.id !== null);
    ben.send({ t: 'ready', ready: true });
    await until(() => ben.view?.players[0].ready ?? false);
    ben.send({ t: 'start' });
    await until(() => ben.view?.party?.progress.step === 'scout');
  });
});

describe('a server that keeps going', () => {
  // A page frozen with its socket open took nothing in, and relayed poses piled up in memory.
  it('stops relaying poses to a connection far behind on taking them in', () => {
    expect(relayable({ bufferedAmount: 0 })).toBe(true);
    expect(relayable({ bufferedAmount: serverRules.backlog })).toBe(true);
    expect(relayable({ bufferedAmount: serverRules.backlog + 1 })).toBe(false);
  });

  // One exception in a message or a town step took the server down, and the lobby, match and
  // party with it.
  it('logs a town step that throws and carries on serving', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      let steps = 0;
      const town = {
        hour: 12,
        pose() {},
        leave() {},
        step() {
          steps++;
          throw new Error('a bad step');
        },
        snapshot: () => null,
        effects: () => [],
        event() {},
      };
      const url = await start({ town, townStepMs: 10 });
      const sam = client(url, 'token-sam-9', 'Sam');
      await until(() => sam.id !== null);
      await until(() => steps > 3);
      sam.send({ t: 'chat', text: 'still here' });
      await until(() => sam.chat.some((l) => l.text === 'still here'));
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  // The server's traffic drove through cars players left in the road: it never heard of them.
  it('tells the town which vehicles players have left standing', async () => {
    let heard: StandingVehicle[] = [];
    const town = {
      hour: 12,
      pose() {},
      leave() {},
      standing(list: StandingVehicle[]) {
        heard = list;
      },
      step() {},
      snapshot: () => null,
      effects: () => [],
      event() {},
    };
    const url = await start({ town, townStepMs: 10 });
    const sam = client(url, 'token-sam-10', 'Sam');
    await until(() => sam.id !== null);
    sam.sendPose({ k: 'ride', model: 'sedan', vid: 'parked-3', paint: null, x: 40, y: 1, z: 7, q: [0, 0, 0, 1], yaw: 0, speed: 0, steer: 0, siren: false, ramp: 0 });
    await until(() => sam.view?.vehicles.some((v) => v.id === 'parked-3') ?? false);
    sam.sendPose(walking(42));
    await until(() => heard.length === 1, 4000);
    expect(heard).toEqual([{ id: 'parked-3', model: 'sedan', at: [40, 1, 7, 0, 0, 0, 1] }]);
  });

  it("records damage only to the town's own vehicles", async () => {
    const town = {
      hour: 12,
      pose() {},
      leave() {},
      step() {},
      snapshot: () => null,
      effects: () => [],
      event() {},
      townVehicle: (vid: string) => vid === 'pickup' || /^parked-\d+$/.test(vid),
    };
    const url = await start({ town, townStepMs: 10 });
    const sam = client(url, 'token-sam-10', 'Sam');
    await until(() => sam.id !== null);
    for (const vid of ['fake-1', 'fake-2', 'pickup', 'parked-7']) sam.send({ t: 'wreck', vid, cd: 40 });
    await until(() => sam.view?.vehicles.some((v) => v.id === 'parked-7') ?? false);
    expect(sam.view!.vehicles.map((v) => v.id).sort()).toEqual(['parked-7', 'pickup']);
  });

  // Ctrl+C within a second of a mission lost it: the save waited a second, and closing threw it away.
  it('writes a pending party save when it closes, by way of a temporary file', async () => {
    const { mkdtempSync, readFileSync, existsSync, readdirSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join, dirname } = await import('node:path');
    const file = join(mkdtempSync(join(tmpdir(), 'party-')), 'party-save.json');
    const url = await start({ partyFile: file });
    const sam = client(url, 'token-sam-8', 'Sam');
    await until(() => sam.id !== null);
    sam.send({ t: 'ready', ready: true });
    await until(() => sam.view?.players[0].ready ?? false);
    sam.send({ t: 'start' });
    await until(() => sam.view?.party?.progress.step === 'meet');
    sam.send({ t: 'story', p: { step: 'scout', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [5], found: [] } });
    await until(() => sam.view?.party?.progress.step === 'scout');
    expect(existsSync(file)).toBe(false);
    lobby.close();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ step: 'scout', acorns: [5] });
    expect(readdirSync(dirname(file))).toEqual(['party-save.json']);
  });
});

describe('an out-of-date page', () => {
  it("hears the server's build, and knows when it runs another", async () => {
    const url = await start({ build: 'index-new.js' });
    const fresh = new LobbyClient(url, 'token-new-1', () => 'New', { build: 'index-new.js' });
    const old = new LobbyClient(url, 'token-old-1', () => 'Old', { build: 'index-old.js' });
    clients.push(fresh, old);
    fresh.connect();
    old.connect();
    await until(() => fresh.id !== null && old.id !== null);
    expect(fresh.stale).toBe(false);
    expect(old.stale).toBe(true);
  });
});
