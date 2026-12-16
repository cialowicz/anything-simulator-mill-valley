import { expect, it } from 'vitest';
import { dinoModel, dinoPose, TailBalance } from '../../src/gameplay/dino-motion';

function turn(species: 'rex' | 'raptor' | 'compy', rate: number, hz = 60) {
  const tail = new TailBalance();
  const sample = (t: number, yaw: number, speed: number) => {
    const pose = dinoPose(dinoModel(species), { state: 'walk', speed, time: 0, distance: 0 });
    const base = pose.joints.tail1[1], tip = pose.joints.tail2[1];
    tail.apply(species, t, yaw, speed, pose);
    return [pose.joints.tail1[1] - base, pose.joints.tail2[1] - tip, pose.joints.tail1[0]];
  };
  expect(sample(0, 0, 5)).toEqual([0, 0, 0]);
  for (let i = 1; i < hz / 2; i++) sample(i / hz, rate * i / hz, 5);
  const mid = sample(0.5, rate / 2, 5);
  const stop = sample(0.52, rate / 2 + 2 * Math.PI, 0);
  expect(sample(0.52, rate / 2, 0)).toEqual(stop);
  for (let i = 1; i < 4 * hz; i++) sample(0.52 + i / hz, rate / 2, 0);
  for (const a of sample(4.52, rate / 2, 0)) expect(Math.abs(a)).toBeLessThan(0.01);
  return { mid, stop };
}

it('tails lag a turn, follow through at the tip and react to braking independently of display rate', () => {
  const { mid, stop } = turn('rex', 1);
  expect(mid[0]).toBeLessThan(-5);
  expect(stop[0]).toBeGreaterThan(mid[0]);
  expect(stop[1]).toBeLessThan(-3);
  expect(Math.abs(stop[2])).toBeGreaterThan(0.1);
  expect(turn('rex', -1).mid[0]).toBeCloseTo(-mid[0]);
  expect(Math.abs(turn('rex', 1, 30).mid[1] - turn('rex', 1, 120).mid[1])).toBeLessThan(0.4);
  expect(Math.abs(turn('raptor', 1).mid[1])).toBeLessThan(Math.abs(turn('compy', 1).mid[1]));
});

it('predator necks flare at the shoulders and the thigh has a fuller middle above the knee', () => {
  for (const s of ['rex', 'raptor'] as const) {
    const { parts } = dinoModel(s);
    for (const name of ['neck1', 'blu']) {
      const p = parts.find(part => part.name === name)!.mesh.positions;
      const radii = new Set(p.filter((_, i) => i % 3 === 0).map(x => Math.abs(x).toFixed(3)));
      expect(radii.size).toBeGreaterThan(8);
    }
  }
});

it('reuses joint buffers without leaking a held jaw or sleep pose into walking', () => {
  const model = dinoModel('rex');
  const sample = (state: string) => ({ state, speed: 0, distance: 0, time: 1 });
  const buffer = dinoPose(model, sample('hold'));
  const jaw = buffer.joints.jaw;
  for (const state of ['asleep', 'hold', 'walk', 'graze']) {
    const pose = dinoPose(model, sample(state), buffer);
    expect(pose.joints.jaw).toBe(jaw);
    expect(pose).toEqual(dinoPose(model, sample(state)));
  }
});
