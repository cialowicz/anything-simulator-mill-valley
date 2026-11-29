import { describe, expect, it } from 'vitest';
import { SharedState, type StateRule } from '../../src/net/shared-state';
import { parseClientMessage } from '../../src/net/protocol';

const sam = { id: 'sam', x: 0, z: 0, host: false };
const rules = (): Record<string, StateRule> => ({
  // Only the server changes the power.
  power: { initial: false },
  // A door players can work from within 3 m of it.
  'door:hut': { initial: false, allow: (_value, by) => Math.hypot(by.x - 10, by.z) <= 3 },
  stage: { initial: 0, allow: (value, by) => by.host && (value as number) > 0 },
  weather: { initial: 'calm' },
});

describe('shared state', () => {
  it('starts at each name’s first value', () => {
    expect(new SharedState(rules()).values()).toEqual({ power: false, 'door:hut': false, stage: 0, weather: 'calm' });
    expect(new SharedState().values()).toEqual({});
  });

  it('changes only declared names, to values of the same type, and says when something changed', () => {
    const s = new SharedState(rules());
    expect(s.takeChanged()).toBe(false);
    expect(s.set('power', true)).toBe(true);
    expect(s.get('power')).toBe(true);
    expect(s.takeChanged()).toBe(true);
    expect(s.takeChanged()).toBe(false);
    // Already so, unknown, or the wrong type.
    expect(s.set('power', true)).toBe(false);
    expect(s.set('fences', true)).toBe(false);
    expect(s.set('power', 1)).toBe(false);
    expect(s.set('stage', Number.NaN)).toBe(false);
    expect(s.set('__proto__', true)).toBe(false);
    expect(s.get('toString')).toBeUndefined();
    expect(s.takeChanged()).toBe(false);
  });

  it('lets a player ask only where a rule allows it', () => {
    const s = new SharedState(rules());
    expect(s.ask('power', true, { ...sam, host: true })).toBe(false);
    expect(s.ask('door:hut', true, sam)).toBe(false);
    expect(s.ask('door:hut', true, { ...sam, x: 9 })).toBe(true);
    expect(s.ask('stage', 1, sam)).toBe(false);
    expect(s.ask('stage', 1, { ...sam, host: true })).toBe(true);
    expect(s.ask('stage', -1, { ...sam, host: true })).toBe(false);
    expect(s.ask('nothing', true, sam)).toBe(false);
    expect(s.values()).toMatchObject({ power: false, 'door:hut': true, stage: 1 });
  });

  it('goes back to the first values', () => {
    const s = new SharedState(rules());
    s.set('power', true);
    s.takeChanged();
    s.reset();
    expect(s.get('power')).toBe(false);
    expect(s.takeChanged()).toBe(true);
  });

  it('accepts only well-formed requests', () => {
    const ask = (name: unknown, value: unknown) => parseClientMessage(JSON.stringify({ t: 'ask', name, value, extra: 1 }));
    expect(ask('door:hut-2', true)).toEqual({ t: 'ask', name: 'door:hut-2', value: true });
    expect(ask('stage', 3)).toEqual({ t: 'ask', name: 'stage', value: 3 });
    expect(ask('weather', 'calm')).toEqual({ t: 'ask', name: 'weather', value: 'calm' });
    for (const [name, value] of [
      ['', true],
      ['x'.repeat(33), true],
      ['Door', true],
      ['__proto__', true],
      [3, true],
      ['power', null],
      ['power', { on: true }],
      ['weather', 'x'.repeat(33)],
      ['stage', 1e12],
    ])
      expect(ask(name, value), `${String(name)} ${JSON.stringify(value)}`).toBeNull();
  });
});
