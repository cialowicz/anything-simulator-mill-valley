// Dogs on the object model (docs/object-model-design.md): the same barks, the same gait and no
// frozen owner, on every device.
import { describe, expect, it } from 'vitest';
import { AnimalAnimator, animalRig, gaitRate } from '../../src/gameplay/animal-motion';
import { animalModel, animalHip, dogKinds } from '../../src/world/models/animals';
import { ambientRules, ambientSounds } from '../../src/gameplay/ambient';
import { hash01 } from '../../src/net/objects';

/** One device's frames from 0 to `end`: fixed `dt`, or uneven ones, with one on each whole second. */
function frames(end: number, dt: number | (() => number)) {
  const out: number[] = [];
  for (let t = 0; t < end; ) {
    t = Math.min(end, Math.floor(t + 1e-9) + 1, t + (typeof dt === 'number' ? dt : dt()));
    out.push(t);
  }
  return out;
}
let seed = 11;
const uneven = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return 0.011 + (seed / 2147483648) * 0.04;
};

describe('dog barks', () => {
  const dogs = [
    { key: 'dog:4', x: 5, z: 0 },
    { key: 'dog:9', x: -8, z: 3 },
    { key: 'dog:12', x: 200, z: 0 },
  ];
  /** The barks one device hears over `end` s, frame by frame. */
  const heard = (times: number[]) => {
    const out: string[] = [];
    let last = 0;
    for (const t of times) {
      for (const s of ambientSounds(last, t, dogs, { x: 0, z: 0 }, ambientRules.bark)) out.push(`${s.key}@${s.at.toFixed(3)}`);
      last = t;
    }
    return out;
  };

  it('come from the same dog at the same moment on every device, and only from dogs near enough to hear', () => {
    const a = heard(frames(120, 1 / 60));
    const b = heard(frames(120, uneven));
    expect(a.length).toBeGreaterThan(5);
    expect(b).toEqual(a);
    expect(a.some((s) => s.startsWith('dog:12@'))).toBe(false);
    expect(new Set(a.map((s) => s.split('@')[0]))).toEqual(new Set(['dog:4', 'dog:9']));
  });
});

describe('dog gait', () => {
  const kind = dogKinds[0];
  const hip = animalHip(kind);
  /** The dog's speed over time: standing, walking, trotting, walking again. */
  const speedAt = (t: number) => (t < 2 ? 0 : t < 8 ? 1 : t < 14 ? 2.4 : 1.1);
  /** The owner's gait phase, stepped as the server steps it (30 times a second), from where the dog's key sets it. */
  const owner = (() => {
    const out: { t: number; gait: number }[] = [];
    let g = hash01('dog:4', 0);
    for (let k = 0; k <= 30 * 20; k++) {
      const t = k / 30;
      out.push({ t, gait: g });
      g = (g + gaitRate(hip, speedAt(t)) / 30) % 1;
    }
    return out;
  })();
  /** The gait in the snapshots (10 a second), blended at `t` as a device draws it. */
  const sent = (t: number) => {
    const snaps = owner.filter((_, k) => k % 3 === 0);
    const i = Math.min(snaps.length - 2, Math.max(0, Math.floor(t * 10)));
    const a = snaps[i],
      b = snaps[i + 1];
    let d = b.gait - a.gait;
    d -= Math.round(d);
    const f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    return (((a.gait + d * f) % 1) + 1) % 1;
  };
  /** A device drawing the dog from `start` s with its own frames: its gait phase at each whole second. */
  const device = (start: number, dt: number | (() => number)) => {
    const animator = new AnimalAnimator(animalRig(animalModel(kind)), Math.floor(hash01('dog:4', 1) * 89), 'dog');
    const out = new Map<number, number>();
    let last = start;
    for (const t of frames(20 - start, dt).map((f) => f + start)) {
      animator.update(t - last, { speed: speedAt(t), gait: sent(t) });
      last = t;
      if (Math.abs(t - Math.round(t)) < 1e-9) out.set(Math.round(t), animator.gaitPhase);
    }
    return out;
  };
  const apart = (a: number, b: number) => Math.abs(a - b - Math.round(a - b));

  it('steps the same on two devices drawing at different rates, one starting 10 s late', () => {
    const a = device(0, 1 / 60);
    const b = device(0, uneven);
    const late = device(10, 1 / 45);
    for (const t of [4, 6, 10, 12, 16, 19]) expect(apart(a.get(t)!, b.get(t)!), `at ${t} s`).toBeLessThan(0.05);
    for (const t of [12, 16, 19]) expect(apart(a.get(t)!, late.get(t)!), `late, at ${t} s`).toBeLessThan(0.05);
  });

  it("keeps close to the owner's own phase", () => {
    const a = device(0, 1 / 60);
    for (const t of [6, 12, 18]) expect(apart(a.get(t)!, owner[t * 30].gait)).toBeLessThan(0.1);
  });
});
