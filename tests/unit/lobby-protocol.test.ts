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
      { t: 'plow', list: [[10, 20, 14, 23, 1234.5]] },
      { t: 'sky', time: 'night', weather: 'stormy' },
      { t: 'sky', time: 'cycle', weather: 'changing', hour: 23.5, hours: 120 },
      { t: 'dusk', why: 'trick', where: 'Tam Valley' },
      { t: 'dusk', why: 'haunted' },
      {
        t: 'pose',
        p: { k: 'foot', x: 1, y: 2, z: 3, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null },
      },
    ];
    for (const m of good) expect(parseClientMessage(JSON.stringify(m))).toEqual(m);
  });

  it('takes plowed strokes only as finite numbers in fives, a few at a time', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'plow', list: [[1, 2, 3]] }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'plow', list: [] }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'plow', list: [[1, 2, 3, 4, 'x']] }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'plow', list: Array.from({ length: 41 }, () => [1, 2, 3, 4, 5]) }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'plow', list: [[1e9, 2, 3, 4, 5]] }))).toBeNull();
  });

  it("takes Santa's rescue only with a known step and real reindeer", () => {
    expect(parseClientMessage(JSON.stringify({ t: 'santa', s: { step: 'reindeer', found: [4, 1, 1] } }))).toEqual({ t: 'santa', s: { step: 'reindeer', found: [1, 4] } });
    expect(parseClientMessage(JSON.stringify({ t: 'santa', s: { step: 'sleigh', found: [] } }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'santa', s: { step: 'fix', found: [9] } }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'santa' }))).toBeNull();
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
      JSON.stringify({ t: 'dusk' }),
      JSON.stringify({ t: 'dusk', why: 'party' }),
      JSON.stringify({ t: 'dusk', why: 'trick', where: 'x'.repeat(25) }),
      JSON.stringify({ t: 'dusk', why: 'trick', where: 7 }),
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

describe('town events and effects from players', () => {
  const ride = { k: 'ride', model: 'police', vid: 'police-chase-1', paint: null, x: 1, y: 0, z: 2, q: [0, 0, 0, 1], yaw: 0, speed: 20, steer: 0, siren: true, ramp: 0 };
  const foot = { k: 'foot', x: 1, y: 2, z: 3, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: 'pistol', pitch: 0, tq: null };
  const hit = { k: 'hit', on: 'person', id: 3, dmg: 20, push: [1, 0], at: [1, 1, 1], melee: false };

  it('accepts a batch of town events, dropping a bad one from it', () => {
    const list = [hit, { k: 'alarm', x: 1, z: 2, r: 40 }, { k: 'menace', o: [0, 1, 0], d: [0, 0, -1], r: 20 }];
    expect(parseClientMessage(JSON.stringify({ t: 'town', list }))).toEqual({ t: 'town', list });
    expect(parseClientMessage(JSON.stringify({ t: 'town', list: [hit, { k: 'nuke' }] }))).toEqual({ t: 'town', list: [hit] });
    // One event alone, as an older page sends it.
    expect(parseClientMessage(JSON.stringify({ t: 'town', e: hit }))).toEqual({ t: 'town', list: [hit] });
    expect(parseClientMessage(JSON.stringify({ t: 'town', list: Array(21).fill(hit) }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'town', list: [{ k: 'nuke' }] }))).toBeNull();
  });

  it('accepts a pose with shots, blasts, a horn, rockets and chase cars, with only their known fields', () => {
    const fx = [
      { k: 'shot', w: 'chaingun', f: [1, 2, 3], t: [4, 5, 6], h: 'car' },
      { k: 'shot', w: 'pistol', f: [1, 2, 3], t: [4, 5, 6] },
      { k: 'blast', at: [1, 2, 3], big: 1 },
      { k: 'blast', at: [1, 2, 3], sh: 1 },
      { k: 'honk' },
      { k: 'honk', bell: 1 },
    ];
    const m = { t: 'pose', p: foot, fx, rk: [[1, 2, 3, 40, 0, -10], [1, 2, 3, 40, 0, -300, 1]], es: [ride] };
    expect(parseClientMessage(JSON.stringify(m))).toEqual(m);
    const extra = { ...m, fx: [{ ...fx[0], boom: 9 }], es: [{ ...ride, crown: true }] };
    expect(parseClientMessage(JSON.stringify(extra))).toEqual({ ...m, fx: [fx[0]] });
  });

  it('refuses bad effects', () => {
    const bad = [
      { fx: [{ k: 'shot', w: 'laser', f: [1, 2, 3], t: [4, 5, 6] }] },
      { fx: [{ k: 'shot', w: 'pistol', f: [1, 2, 'x'], t: [4, 5, 6] }] },
      { fx: [{ k: 'shot', w: 'pistol', f: [1, 2, 3], t: [4, 5, 6], h: 'moon' }] },
      { fx: [{ k: 'blast', at: [1e9, 2, 3] }] },
      { fx: [{ k: 'fireworks' }] },
      { fx: 'boom' },
      { rk: [[1, 2, 3]] },
      { rk: [[1, 2, 3, 1e6, 0, 0]] },
      { rk: [[1, 2, 3, 4, 5, 6, 2]] },
      { rk: [[1, 2, 3, 4, 5, 6, 1, 1]] },
      { es: Array(5).fill(ride) },
      { es: [foot] },
      { es: [{ ...ride, vid: undefined }] },
    ];
    for (const b of bad) expect(parseClientMessage(JSON.stringify({ t: 'pose', p: foot, ...b })), JSON.stringify(b)).toBeNull();
  });
});
