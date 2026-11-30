// The shared object core (docs/object-model-design.md): what every device works out the same
// way from an object's key and the shared clock, and one-off events played once.
import { describe, expect, it } from 'vitest';
import { ambientCalls, EventBuffer, EventLog, hash01, phaseAt } from '../../src/net/objects';

/** Steps from 0 to `end` in steps of `dt` (or uneven ones from `steps`), gathering ambient calls. */
function gather(key: string, end: number, steps: () => number) {
  const out: number[] = [];
  for (let t = 0; t < end; ) {
    const next = Math.min(end, t + steps());
    out.push(...ambientCalls(key, t, next, 4, 0.5));
    t = next;
  }
  return out;
}

describe('the shared hash', () => {
  it('is the same for the same key and counter, spread over [0, 1), and differs between keys', () => {
    expect(hash01('dog:12', 3)).toBe(hash01('dog:12', 3));
    expect(hash01('dog:12', 3)).not.toBe(hash01('dog:13', 3));
    expect(hash01('dog:12', 3)).not.toBe(hash01('dog:12', 4));
    const many = Array.from({ length: 4000 }, (_, i) => hash01('k', i));
    expect(Math.min(...many)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...many)).toBeLessThan(1);
    const mean = many.reduce((a, b) => a + b, 0) / many.length;
    expect(mean).toBeGreaterThan(0.47);
    expect(mean).toBeLessThan(0.53);
  });
});

describe('ambient calls', () => {
  it('fall at the same moments on every device, however its frames fall', () => {
    let seed = 7;
    const uneven = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return 0.005 + (seed / 2147483648) * 0.1;
    };
    const a = gather('dog:12', 120, () => 1 / 60);
    const b = gather('dog:12', 120, () => 1 / 30);
    const c = gather('dog:12', 120, uneven);
    expect(a.length).toBeGreaterThan(5);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it('come at most once a period, about as often as asked, and differ between objects', () => {
    const calls = ambientCalls('deer:3', 0, 4000, 4, 0.25);
    expect(calls.length).toBeGreaterThan(200);
    expect(calls.length).toBeLessThan(300);
    for (let i = 1; i < calls.length; i++) expect(Math.floor(calls[i] / 4)).toBeGreaterThan(Math.floor(calls[i - 1] / 4));
    expect(ambientCalls('deer:4', 0, 4000, 4, 0.25)).not.toEqual(calls);
  });
});

describe('animation phase', () => {
  it('counts from when the action began on the shared clock, from a start set by the key', () => {
    const seed = hash01('dino:2', 0);
    expect(phaseAt(seed, 10, 10, 2)).toBeCloseTo(seed, 9);
    expect(phaseAt(seed, 10, 10.25, 2)).toBeCloseTo((seed + 0.5) % 1, 9);
    expect(phaseAt(seed, 10, 11, 2)).toBeCloseTo(seed, 9);
  });
});

describe('one-off events', () => {
  it('are kept by the owner for a while, stamped and numbered, then dropped', () => {
    const buffer = new EventBuffer(0.5);
    buffer.push('dog', 12, 'yelp', 10);
    buffer.push('person', 4, 'hurt', 10.2);
    expect(buffer.recent(10.3)).toEqual([
      { k: 'dog', i: 12, e: 'yelp', t: 10, n: 1 },
      { k: 'person', i: 4, e: 'hurt', t: 10.2, n: 2 },
    ]);
    expect(buffer.recent(10.6)).toEqual([{ k: 'person', i: 4, e: 'hurt', t: 10.2, n: 2 }]);
    expect(buffer.recent(11)).toEqual([]);
  });

  it('play once on a device though several messages carry them, each when its time comes', () => {
    const log = new EventLog();
    const yelp = { k: 'dog', i: 12, e: 'yelp', t: 10, n: 1 };
    const cry = { k: 'person', i: 4, e: 'hurt', t: 10.2, n: 2 };
    log.add([yelp, cry]);
    log.add([yelp, cry]);
    expect(log.due(9.9)).toEqual([]);
    expect(log.due(10.1)).toEqual([yelp]);
    log.add([cry]);
    expect(log.due(10.4)).toEqual([cry]);
    expect(log.due(11)).toEqual([]);
  });

  it('forgets ones too old to play, rather than playing them late', () => {
    const log = new EventLog();
    log.add([{ k: 'dog', i: 1, e: 'yelp', t: 1, n: 1 }]);
    expect(log.due(30)).toEqual([]);
  });
});
