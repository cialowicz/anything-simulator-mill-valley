// A friend's dents arrive as they're taken, but their vehicle is drawn a moment behind: pressed
// in on arrival, one came before the vehicle was drawn and was dropped, or was smoothed out
// again at once as a repair, the drawn pose not counting it yet (specs/31-multiplayer.md).
import { describe, expect, it } from 'vitest';
import { EarlyDents, earlyDentRules } from '../../src/net/early-dents';

const dent = (x: number) => ({ point: [x, 0.5, -1] as [number, number, number], normal: [-1, 0, 0] as [number, number, number], depth: 0.08 });

describe("dents in a friend's vehicle, drawn a moment behind", () => {
  it('are held until the drawn pose counts them, then pressed in once, oldest first', () => {
    const early = new EarlyDents();
    early.add(dent(0.1), 10);
    early.add(dent(0.2), 10.05);
    // Not drawn yet, or drawn from before either: none due.
    expect(early.take(10.1, 0)).toEqual([]);
    expect(early.take(10.15, 1).map((d) => d.point[0])).toEqual([0.1]);
    expect(early.take(10.2, 1).map((d) => d.point[0])).toEqual([0.2]);
    expect(early.take(10.3, 5)).toEqual([]);
  });

  it('are let go if never drawn in time, and keep only the last dozen', () => {
    const early = new EarlyDents();
    early.add(dent(0.1), 10);
    expect(early.take(10 + earlyDentRules.keep + 0.1, 5)).toEqual([]);
    for (let i = 0; i < 20; i++) early.add(dent(i), 20);
    expect(early.take(20.1, 99).map((d) => d.point[0])).toEqual([...Array(earlyDentRules.most).keys()].map((i) => i + 20 - earlyDentRules.most));
  });
});
