// Townspeople on the object model (docs/object-model-design.md): the same steps, and the same
// person waved at and watched, on every device.
import { describe, expect, it } from 'vitest';
import { Animator, cycleRate } from '../../src/gameplay/animation';
import { watchedBy } from '../../src/gameplay/notice';
import { hash01 } from '../../src/net/objects';

/** One device's frames from `start` to `end`, with one on each whole second. */
function frames(start: number, end: number, dt: number | (() => number)) {
  const out: number[] = [];
  for (let t = start; t < end; ) {
    t = Math.min(end, Math.floor(t + 1e-9) + 1, t + (typeof dt === 'number' ? dt : dt()));
    out.push(t);
  }
  return out;
}
let seed = 5;
const uneven = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return 0.011 + (seed / 2147483648) * 0.04;
};
const apart = (a: number, b: number) => Math.abs(a - b - Math.round(a - b));

describe('a townsperson’s steps', () => {
  const speedAt = (t: number) => (t < 2 ? 0 : t < 9 ? 1.4 : t < 13 ? 3.2 : 1.2);
  /** The owner's gait, stepped 30 times a second from where the person's key sets it. */
  const owner = (() => {
    const out: number[] = [];
    let g = hash01('person:31', 0);
    for (let k = 0; k <= 30 * 20; k++) {
      out.push(g);
      g = (g + cycleRate(speedAt(k / 30), 1.75) / 30) % 1;
    }
    return out;
  })();
  /** The gait in snapshots (10 a second), blended at `t`, the short way round. */
  const sent = (t: number) => {
    const i = Math.min(199, Math.floor(t * 10));
    const a = owner[i * 3],
      b = owner[(i + 1) * 3];
    let d = b - a;
    d -= Math.round(d);
    const g = a + d * (t * 10 - i);
    return g - Math.floor(g);
  };
  const device = (start: number, dt: number | (() => number)) => {
    const animator = new Animator(undefined, Math.floor(hash01('person:31', 1) * 97));
    const out = new Map<number, number>();
    let last = start;
    for (const t of frames(start, 20, dt)) {
      animator.update(t - last, { forward: speedAt(t), side: 0, airborne: false, vy: 0, swimming: false, height: 1.75, cycle: sent(t) });
      last = t;
      if (Math.abs(t - Math.round(t)) < 1e-9) out.set(Math.round(t), animator.cyclePhase);
    }
    return out;
  };

  it('turns its cycle as the animator does, so the owner can keep it', () => {
    const animator = new Animator(undefined, 0);
    const start = animator.cyclePhase;
    for (let k = 0; k < 120; k++) animator.update(1 / 60, { forward: 1.4, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 });
    expect(apart(animator.cyclePhase, start + cycleRate(1.4) * 2)).toBeLessThan(0.02);
  });

  it('steps the same on two devices drawing at different rates, one starting 10 s late', () => {
    const a = device(0, 1 / 60);
    const b = device(0, uneven);
    const late = device(10, 1 / 45);
    for (const t of [4, 8, 11, 15, 19]) expect(apart(a.get(t)!, b.get(t)!), `at ${t} s`).toBeLessThan(0.05);
    for (const t of [12, 15, 19]) expect(apart(a.get(t)!, late.get(t)!), `late, at ${t} s`).toBeLessThan(0.05);
  });
});

describe('who a townsperson watches', () => {
  const sam = { x: 3, y: 0, z: 0 },
    leo = { x: -4, y: 0, z: 0 },
    far = { x: 30, y: 0, z: 0 };

  it('is the nearest player on foot within reach, whichever device asks', () => {
    const person = { x: 0, z: 0 };
    expect(watchedBy([sam, leo], person, 6)).toBe(sam);
    expect(watchedBy([leo, sam], person, 6)).toBe(sam);
    expect(watchedBy([far], person, 6)).toBeNull();
    expect(watchedBy([], person, 6)).toBeNull();
  });
});
