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
      JSON.stringify({ t: 'name', name: 7 }),
      JSON.stringify({ t: 'mode', mode: 'tag' }),
      JSON.stringify({ t: 'arena', arena: 'moon' }),
      JSON.stringify({ t: 'team', team: 'green' }),
      JSON.stringify({ t: 'ready', ready: 'yes' }),
      JSON.stringify({ t: 'chat', text: 'x'.repeat(1001) }),
      JSON.stringify({ t: 'chat' }),
      JSON.stringify({ t: 'explode' }),
      JSON.stringify({ t: '__proto__' }),
    ];
    for (const raw of bad) expect(parseClientMessage(raw), raw).toBeNull();
  });
});
