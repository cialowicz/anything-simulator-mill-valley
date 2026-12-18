import { expect, it } from 'vitest';
import { dinoModel, dinoPose, gaitAdvance, type DinoMotion } from '../../src/gameplay/dino-motion';

function frame(species: Parameters<typeof dinoModel>[0], state: string, speed: number, t: number, biteAge?: number) {
  const model = dinoModel(species);
  const motion: DinoMotion = { state, speed, time: t, since: t, distance: gaitAdvance(model, speed, speed * t), biteAge };
  return dinoPose(model, motion);
}

it.each([
  ['raptor', 'stalk', 0], ['raptor', 'stalk', 1], ['raptor', 'hunt', 8], ['raptor', 'lunge', 10],
  ['compy', 'walk', 0.45], ['compy', 'hunt', 4], ['trike', 'charge', 7], ['stego', 'walk', 1],
  ['parasaur', 'flee', 7], ['brachio', 'walk', 1.4], ['ptero', 'walk', 1.5],
  ['raptor', 'walk', 10], ['compy', 'walk', 6], ['trike', 'walk', 9],
  ['trike', 'charge', 15], ['stego', 'walk', 4], ['brachio', 'walk', 3],
] as const)('%s %s at %s m/s keeps supporting feet at ground level', (species, state, speed) => {
  const model = dinoModel(species);
  const rad = Math.PI / 180;
  let error = 0;
  for (const hz of [30, 60, 120]) for (let tick = 0; tick < 2 * hz; tick++) {
    const pose = frame(species, state, speed, tick / hz + 0.0017);
    for (const [i, leg] of model.legs.entries()) {
      if (!pose.planted[i]) continue;
      const hip = model.parts.find(p => p.name === leg.upper)!.pivot;
      const pitch = rad * pose.pitch;
      const a = pitch + pose.joints[leg.upper][0] * rad;
      const b = a + pose.joints[leg.lower][0] * rad;
      const knee = pose.height + hip[1] * Math.cos(pitch) - hip[2] * Math.sin(pitch)
        + leg.knee[1] * Math.cos(a) - leg.knee[2] * Math.sin(a);
      const p = model.parts.find(p => p.name === leg.lower)!.mesh.positions;
      let lowest = Infinity;
      for (let j = 0; j < p.length; j += 3) lowest = Math.min(lowest, knee + p[j + 1] * Math.cos(b) - p[j + 2] * Math.sin(b));
      error = Math.max(error, Math.abs(lowest));
    }
  }
  expect(error).toBeLessThan(model.hip < 1.5 ? 0.02 : 0.05);
});

it('holds the gaze, then gives a compy quick scanning turns', () => {
  const scan = (t: number) => frame('compy', 'watch', 0, t).joints.head[1];
  const values = Array.from({ length: 150 }, (_, i) => scan(i / 60));
  expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(40);
  expect(values.some((v, i) => v === values[i + 6])).toBe(true);
});

it('shows the raised foreleg during a warning stamp', () => {
  const p = frame('trike', 'warn', 0, 0.17);
  expect(p.planted.filter(v => !v)).toHaveLength(1);
});

it('recoils from a bite once and keeps feeding after the last bite', () => {
  for (const state of ['hunt', 'eat']) {
    const jaw = (age: number) => frame('rex', state, 0, 1, age).joints.jaw[0];
    expect(jaw(0.04)).toBeGreaterThan(-4);
    expect(jaw(0.22)).toBeLessThan(-16);
    expect(jaw(0.6)).toBeCloseTo(frame('rex', state, 0, 1).joints.jaw[0]);
  }
  expect(frame('rex', 'eat', 0, 12).joints.neck1[0]).toBeLessThan(-28);
});

it('sweeps the rear paddles after the front pair and eases the wings into a dive', () => {
  const swim = frame('mosa', 'hunt', 4, 1).joints;
  expect(swim.finfl[2]).not.toBeCloseTo(swim.finbl[2]);
  expect(swim.finfl[2]).toBeCloseTo(-swim.finfr[2]);
  expect(frame('ptero', 'dive', 8, 0).pitch).toBeCloseTo(0);
  expect(frame('ptero', 'dive', 8, 0.4).pitch).toBe(-28);
});

it('distinguishes lightweight compys and narrow-faced raptors at the same scale', () => {
  const head = (species: 'compy' | 'raptor') => dinoModel(species).parts.find(p => p.name === 'head')!.mesh;
  const raptor = head('raptor'), compy = head('compy');
  expect(compy.bounds().max[0] / 0.10).toBeLessThan(raptor.bounds().max[0] / 0.33 * 0.9);
  const snout = raptor.positions.filter((_, i, p) => i % 3 === 0 && p[i + 2] < -0.51);
  expect(Math.max(...snout.map(Math.abs))).toBeLessThan(0.065);
  expect(raptor.colors.some((n, i, c) => i % 4 === 0 && n > 215 && c[i + 1] > 125 && c[i + 2] < 75)).toBe(true);
  for (const [species, cap] of [['compy', 850], ['raptor', 1500]] as const)
    expect(dinoModel(species).parts.reduce((n, p) => n + p.mesh.triangleCount, 0)).toBeLessThanOrEqual(cap);
});

it('loads the raptor legs before extending through the lunge with no sudden hip jump', () => {
  const p = (t: number) => frame('raptor', 'lunge', 12, t);
  expect(p(0).height).toBeLessThan(p(0.14).height - 0.05);
  expect(p(0).pitch).toBeCloseTo(0);
  expect(p(0.14).pitch).toBeGreaterThan(4);
  expect(p(0.39).pitch).toBeLessThan(2);
});

it.each([30, 60, 120])('keeps a running rex focused between calls at %i Hz', hz => {
  const sample = (t: number) => frame('rex', 'chase', 17, t).joints;
  const stride = Array.from({ length: hz }, (_, i) => sample(2 + i / hz));
  const range = (v: number[]) => Math.max(...v) - Math.min(...v);
  expect(range(stride.map(j => j.neck1[0]))).toBeGreaterThan(5);
  expect(range(stride.map(j => j.neck1[0] + j.head[0]))).toBeLessThan(3);
  // Roar on entry and again at the existing seven-second call interval.
  expect(sample(0.45).jaw[0]).toBeLessThan(-32);
  expect(sample(7.45).jaw[0]).toBeLessThan(-32);
  expect(sample(6.9).jaw[0]).toBeGreaterThan(-22);
  expect(sample(1.6).jaw[0]).toBeGreaterThan(-22);
});

it('lets a watching rex settle into a stare, then tracks without a repeated wide head sweep', () => {
  const watch = (t: number) => frame('rex', 'watch', 0, t).joints;
  expect(watch(0.18).neck1[0]).toBeGreaterThan(watch(0.8).neck1[0] + 5);
  for (let i = 0; i < 120; i++) expect(Math.abs(watch(0.8 + i / 60).head[1])).toBeLessThan(4);
});

it('stabilizes a stalking raptor’s muzzle and lets its tail follow the spring', () => {
  for (let i = 0; i < 100; i++)
    expect(Math.abs(frame('raptor', 'stalk', 1, i / 30).joints.head[1])).toBeLessThan(6);
  const p = (t: number) => frame('raptor', 'lunge', 10, t).joints;
  expect(Math.abs(p(0.12).tail1[0])).toBeGreaterThan(5);
  expect(Math.abs(p(0.21).tail2[0])).toBeGreaterThan(4);
  expect(Math.abs(p(0.6).tail1[0])).toBeLessThan(1);
});
