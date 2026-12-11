import { describe, expect, it } from 'vitest';
import { LobbyClient } from '../../src/net/client';
import type { ClientMessage } from '../../src/net/protocol';
import type { FootPose } from '../../src/net/presence';
import { outboxRules } from '../../src/net/outbox';

const standing: FootPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

/** A client that records what it would send. */
function recording() {
  const c = new LobbyClient('ws://127.0.0.1:1/ws', 'token-test', () => 'Sam');
  const sent: ClientMessage[] = [];
  c.send = (m) => void sent.push(m);
  return { c, sent };
}

describe('hits on other players in a match', () => {
  // A Vulcan landing 33 rounds a second sent a message for each, past the server's limit, and
  // the rest of that second (poses, a knockout) was dropped. Then one message per player and
  // weapon: hitting two players with two weapons still sent four more a tick.
  it('go out inside the next pose, one entry per player and weapon, summed and capped', () => {
    const { c, sent } = recording();
    for (let i = 0; i < 6; i++) c.pvp('p2', 25, [1, 0], 'vehicle');
    for (let i = 0; i < 12; i++) c.pvp('p3', 25, [0, 5], 'vehicle');
    c.pvp('p2', 34, [3, 0], 'bat');
    expect(sent).toHaveLength(0);
    // And one on another player's chasing cruiser, the same way.
    c.cop('p3', 'police-chase-2', 10, [1, 0]);
    c.cop('p3', 'police-chase-2', 10, [1, 0]);
    c.sendPose(standing);
    // One message: the pose, carrying them all.
    expect(sent.map((m) => m.t)).toEqual(['pose']);
    const pose = sent[0] as Extract<ClientMessage, { t: 'pose' }>;
    expect(pose.ht).toEqual([
      { to: 'p2', on: 'player', n: 150, push: [6, 0], w: 'vehicle' },
      { to: 'p3', on: 'player', n: 200, push: [0, 50], w: 'vehicle' },
      { to: 'p2', on: 'player', n: 34, push: [3, 0], w: 'bat' },
      { to: 'p3', on: 'cruiser', vid: 'police-chase-2', n: 20, push: [2, 0] },
    ]);
    // Sent once.
    sent.length = 0;
    c.sendPose(standing);
    expect(sent.map((m) => m.t)).toEqual(['pose']);
    expect((sent[0] as Extract<ClientMessage, { t: 'pose' }>).ht).toBeUndefined();
  });

  it('past what one pose carries, the rest wait for the next', () => {
    const { c, sent } = recording();
    for (let i = 0; i < outboxRules.hits + 3; i++) c.pvp(`p${i}`, 20, [1, 0], 'pistol');
    c.sendPose(standing);
    c.sendPose(standing);
    const [first, second] = sent as Extract<ClientMessage, { t: 'pose' }>[];
    expect(first.ht).toHaveLength(outboxRules.hits);
    expect(second.ht?.map((h) => h.to)).toEqual(Array.from({ length: 3 }, (_, i) => `p${outboxRules.hits + i}`));
  });
});

describe('plowed streets on reconnecting (specs/48-seasons.md#snow-on-the-roads)', () => {
  // The server sends every stroke on each welcome: a reconnect appended them all again.
  it('start over with each welcome, and say so', () => {
    const { c } = recording();
    const recv = (m: unknown) => (c as unknown as { receive(m: unknown): void }).receive(m);
    const welcome = { t: 'welcome', id: 'p1', view: { players: [], host: 'p1', mode: 'coop', arena: 'downtown', playing: false, vehicles: [] }, chat: [] };
    const strokes = [[0, 0, 4, 0, 10], [4, 0, 8, 0, 10]];
    recv(welcome);
    recv({ t: 'plowed', list: strokes });
    const round = c.plowedRound;
    // An iPad wakes up: the same seat, and every stroke again.
    recv(welcome);
    recv({ t: 'plowed', list: strokes });
    expect(c.plowed).toEqual(strokes);
    expect(c.plowedRound).toBe(round + 1);
  });
});

describe('sky season sanitization (specs/52-autumn.md)', () => {
  it('accepts autumn and falls back to summer for an unknown season from a newer host', () => {
    const { c } = recording();
    const recv = (sky: Record<string, unknown>) =>
      (c as unknown as { receive(m: unknown): void }).receive({ t: 'sky', sky });
    recv({ at: 10, time: 'cycle', weather: 'changing', season: 'autumn', hour: 15, hours: 1 });
    expect(c.sky?.season).toBe('autumn');
    recv({ at: 20, time: 'cycle', weather: 'changing', season: 'spring', hour: 15, hours: 2 });
    expect(c.sky?.season).toBe('summer');
  });
});

describe('a message it cannot make sense of', () => {
  // One the page threw on (from a newer or broken server) stopped it taking in the rest.
  it('is passed over, and what comes after it still arrives', async () => {
    const { WebSocketServer } = await import('ws');
    const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise((r) => wss.once('listening', r));
    const port = (wss.address() as { port: number }).port;
    const view = { players: [], host: null, mode: 'coop', arena: 'downtown', playing: false, vehicles: [] };
    wss.on('connection', (ws) =>
      ws.on('message', () => {
        ws.send(JSON.stringify({ t: 'welcome', id: 'p1', view, chat: [], build: null }));
        ws.send(JSON.stringify({ t: 'sky', sky: null }));
        ws.send(JSON.stringify({ t: 'chat', line: { from: 'Dad', text: 'still here', time: 1 } }));
      }),
    );
    const c = new LobbyClient(`ws://127.0.0.1:${port}/ws`, 'token-test', () => 'Sam', { retryMs: 50 });
    const warn = console.warn;
    console.warn = () => {};
    try {
      c.connect();
      const end = Date.now() + 3000;
      while (!c.chat.some((l) => l.text === 'still here') && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
      expect(c.chat.map((l) => l.text)).toContain('still here');
      expect(c.status).toBe('open');
    } finally {
      console.warn = warn;
      c.close();
      wss.close();
    }
  });
});
