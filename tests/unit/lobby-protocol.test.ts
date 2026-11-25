import { describe, expect, it } from 'vitest';
import { parseClientMessage } from '../../src/net/protocol';

describe('messages from players', () => {
  it('accepts each well-formed message', () => {
    const good = [
      { t: 'hello', token: 'abcdefgh-1234', name: 'Sam' },
      { t: 'name', name: 'Leo' },
      { t: 'mode', mode: 'ctf' },
      { t: 'arena', arena: 'school' },
      { t: 'team', team: 'blue' },
      { t: 'shuffle' },
      { t: 'ready', ready: true },
      { t: 'start' },
      { t: 'end' },
      { t: 'leave' },
      { t: 'chat', text: 'hi' },
      { t: 'look', look: { skin: 1, hairStyle: 'short' } },
      { t: 'went', to: 'p2' },
      { t: 'sky', time: 'night', weather: 'stormy' },
      { t: 'sky', time: 'cycle', weather: 'changing', hour: 23.5, hours: 120 },
      {
        t: 'pose',
        p: { k: 'foot', x: 1, y: 2, z: 3, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null },
      },
    ];
    for (const m of good) expect(parseClientMessage(JSON.stringify(m))).toEqual(m);
  });

  it('keeps only the known fields', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'start', admin: true }))).toEqual({ t: 'start' });
  });

  it('drops anything malformed', () => {
    const bad = [
      'not json',
      'null',
      '[]',
      '"hello"',
      JSON.stringify({ t: 'hello', token: 'short', name: 'Sam' }),
      JSON.stringify({ t: 'hello', token: 'x'.repeat(65), name: 'Sam' }),
      JSON.stringify({ t: 'hello', token: 'abcdefgh-1234' }),
      JSON.stringify({ t: 'sky', time: 'dusk', weather: 'clear' }),
      JSON.stringify({ t: 'sky', time: 'night', weather: 'snow' }),
      JSON.stringify({ t: 'sky', time: 'night', weather: 'clear', hour: 25 }),
      JSON.stringify({ t: 'sky', time: 'night', weather: 'clear', hour: 'noon' }),
      JSON.stringify({ t: 'sky', time: 'night', weather: 'clear', hours: -1 }),
      JSON.stringify({ t: 'sky', time: 'night', weather: 'clear', hours: Infinity }),
      JSON.stringify({ t: 'name', name: 7 }),
      JSON.stringify({ t: 'mode', mode: 'tag' }),
      JSON.stringify({ t: 'arena', arena: 'moon' }),
      JSON.stringify({ t: 'team', team: 'green' }),
      JSON.stringify({ t: 'ready', ready: 'yes' }),
      JSON.stringify({ t: 'chat', text: 'x'.repeat(1001) }),
      JSON.stringify({ t: 'chat' }),
      JSON.stringify({ t: 'explode' }),
      JSON.stringify({ t: '__proto__' }),
      JSON.stringify({ t: 'pose', p: { k: 'foot', x: 'here' } }),
      JSON.stringify({ t: 'pose' }),
      JSON.stringify({ t: 'look', look: { a: { b: 1 } } }),
      JSON.stringify({ t: 'went', to: 'x'.repeat(40) }),
      JSON.stringify({ t: 'went' }),
    ];
    for (const raw of bad) expect(parseClientMessage(raw), raw).toBeNull();
  });
});
