// Ridden horses' calls and hoofbeats, and crashes, heard the same by every player
// (docs/object-model-design.md).
import { describe, expect, it } from 'vitest';
import { ridingCalls, hoofBeats } from '../../src/gameplay/ambient';
import { crashLayers } from '../../src/audio/events';
import { seeded } from '../../src/net/objects';
import { parseFx } from '../../src/net/outbox';

/** One device's frames to `end`: steps of `dt`, or uneven ones. */
function frames(end: number, dt: number | (() => number)) {
  const out: number[] = [];
  for (let t = 0; t < end; ) out.push((t = Math.min(end, t + (typeof dt === 'number' ? dt : dt()))));
  return out;
}
let s = 9;
const uneven = () => ((s = (s * 1103515245 + 12345) % 2147483648), 0.01 + (s / 2147483648) * 0.05);

describe('a ridden horse’s calls', () => {
  const heard = (times: number[]) => {
    const out: string[] = [];
    let last = 0;
    for (const t of times) {
      for (const c of ridingCalls('horse:comet', last, t)) out.push(`${c.kind}@${c.at.toFixed(3)}`);
      last = t;
    }
    return out;
  };

  it('come at the same moments, snort or whinny alike, on every device', () => {
    const a = heard(frames(600, 1 / 60));
    expect(heard(frames(600, uneven))).toEqual(a);
    // About one every 12–35 s, a quarter of them whinnies.
    expect(a.length).toBeGreaterThan(600 / 35);
    expect(a.length).toBeLessThan(600 / 12);
    const whinnies = a.filter((c) => c.startsWith('whinny')).length;
    expect(whinnies).toBeGreaterThan(0);
    expect(whinnies).toBeLessThan(a.length / 2);
  });
});

describe('hoofbeats', () => {
  it('fall with the gait: four to a walking or trotting stride, one a galloping stride', () => {
    expect(hoofBeats(0.1, 0.2, false)).toBe(0);
    expect(hoofBeats(0.2, 0.3, false)).toBe(1);
    expect(hoofBeats(0.9, 0.05, false)).toBe(1);
    expect(hoofBeats(0.1, 0.9, false)).toBe(3);
    expect(hoofBeats(0.8, 0.95, true)).toBe(0);
    expect(hoofBeats(0.95, 0.05, true)).toBe(1);
  });
});

describe('crashes', () => {
  it('sound the same layers at the same moments for the same crash', () => {
    const a = crashLayers(20, seeded(0.4321)),
      b = crashLayers(20, seeded(0.4321));
    expect(b).toEqual(a);
    expect(a.hits.length).toBe(4);
  });

  it('go out with a pose: where, how hard and its choice, checked', () => {
    expect(parseFx([{ k: 'crash', at: [1, 2, 3], i: 14.5, c: 0.25 }])).toEqual([{ k: 'crash', at: [1, 2, 3], i: 14.5, c: 0.25 }]);
    expect(parseFx([{ k: 'crash', at: [1, 2, 3], i: 500, c: 0.25 }])).toBeNull();
    expect(parseFx([{ k: 'crash', at: [1, 2, 3], i: 10, c: 2 }])).toBeNull();
  });
});
