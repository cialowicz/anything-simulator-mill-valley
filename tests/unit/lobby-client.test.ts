import { describe, expect, it } from 'vitest';
import { LobbyClient } from '../../src/net/client';
import type { ClientMessage } from '../../src/net/protocol';
import type { FootPose } from '../../src/net/presence';

const standing: FootPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

/** A client that records what it would send. */
function recording() {
  const c = new LobbyClient('ws://127.0.0.1:1/ws', 'token-test', () => 'Sam');
  const sent: ClientMessage[] = [];
  c.send = (m) => void sent.push(m);
  return { c, sent };
}

describe('hits on other players in a match', () => {
  // A Vulcan landing 33 rounds a second sent a message for each, past the server's 60 a second,
  // and the rest of that second (poses, a knockout) was dropped.
  it('go out with the next pose, one message per player and weapon, summed and capped', () => {
    const { c, sent } = recording();
    for (let i = 0; i < 6; i++) c.pvp('p2', 25, [1, 0], 'vehicle');
    for (let i = 0; i < 12; i++) c.pvp('p3', 25, [0, 5], 'vehicle');
    c.pvp('p2', 34, [3, 0], 'bat');
    expect(sent).toHaveLength(0);
    // And one on another player's chasing cruiser, the same way.
    c.cop('p3', 'police-chase-2', 10, [1, 0]);
    c.cop('p3', 'police-chase-2', 10, [1, 0]);
    c.sendPose(standing);
    const hits = sent.filter((m) => m.t === 'hit');
    expect(hits).toEqual([
      { t: 'hit', to: 'p2', on: 'player', n: 150, push: [6, 0], w: 'vehicle' },
      { t: 'hit', to: 'p3', on: 'player', n: 200, push: [0, 50], w: 'vehicle' },
      { t: 'hit', to: 'p2', on: 'player', n: 34, push: [3, 0], w: 'bat' },
      { t: 'hit', to: 'p3', on: 'cruiser', vid: 'police-chase-2', n: 20, push: [2, 0] },
    ]);
    // Sent once.
    sent.length = 0;
    c.sendPose(standing);
    expect(sent.filter((m) => m.t === 'hit')).toHaveLength(0);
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
