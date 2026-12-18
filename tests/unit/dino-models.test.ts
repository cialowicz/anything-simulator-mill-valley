import { describe, expect, it } from 'vitest';
import { dinoModel, dinoSpecies, type DinoModel } from '../../src/world/models/dinosaurs';
import { dinoPose, footAt, footfalls, gaitAdvance, gaitStride, stepsPerMinute } from '../../src/gameplay/dino-motion';
import { dinoRules } from '../../src/gameplay/dinosaurs';
import { V3, Quat } from '../../src/physics/math';
import type { MeshData } from '../../src/world/lowpoly';
import { expectWellFormed } from './well-formed';

/** Each species' full length and standing height, m (specs/45-mesozoic-mountain.md#dinosaurs). */
const sizes: Record<string, [length: number, height: number]> = {
  brachio: [22, 12],
  parasaur: [9, 4],
  trike: [8, 3],
  stego: [9, 4],
  rex: [12, 5],
  raptor: [4, 1.8],
  // Its beak to its toes; the wings span farther.
  ptero: [3.8, 1.8],
  compy: [1.25, 0.55],
  mosa: [13.5, 2.4],
};

/** Every vertex of the model in its own frame, standing at rest. */
function rest(model: DinoModel) {
  const out: V3[] = [];
  const origin = new Map<string, V3>();
  for (const part of model.parts) {
    const at = (part.parent ? origin.get(part.parent)! : new V3(0, 0, 0)).add(new V3(...part.pivot));
    origin.set(part.name, at);
    const p = part.mesh.positions;
    for (let i = 0; i < p.length; i += 3) out.push(at.add(new V3(p[i], p[i + 1], p[i + 2])));
  }
  return out;
}

describe('dinosaur models', () => {
  it.each(dinoSpecies.map((s) => [s] as const))('%s is well formed, in budget, at its size and on its feet', (species) => {
    const model = dinoModel(species);
    let triangles = 0;
    const seen = new Set<string>();
    for (const part of model.parts) {
      const m: MeshData = part.mesh;
      // No face inside out (the pterosaur had two).
      expectWellFormed(m, `${species} ${part.name}`);
      triangles += m.triangleCount;
      // Each part's parent comes before it.
      if (part.parent) expect(seen.has(part.parent), `${part.name} under ${part.parent}`).toBe(true);
      seen.add(part.name);
    }
    expect(triangles).toBeLessThan(2500);
    const points = rest(model);
    const lo = (k: 'x' | 'y' | 'z') => Math.min(...points.map((p) => p[k]));
    const hi = (k: 'x' | 'y' | 'z') => Math.max(...points.map((p) => p[k]));
    const [length, height] = sizes[species];
    expect(Math.abs(hi('z') - lo('z') - length)).toBeLessThan(length * 0.15);
    expect(Math.abs(hi('y') - height)).toBeLessThan(height * 0.15);
    // Feet on the ground (the swimmer has none).
    if (species !== 'mosa') expect(Math.abs(lo('y'))).toBeLessThan(0.15);
    // The head is forward (−z), the tail behind.
    expect(lo('z')).toBeLessThan(-length * 0.25);
  });

  it.each(dinoSpecies.filter((s) => s !== 'mosa').map((s) => [s] as const))('%s plants each foot while walking, keeping pace with its speed', (species) => {
    const model = dinoModel(species);
    const speed = 1.5;
    for (const [k, leg] of model.legs.entries()) {
      // Through a stance, the foot stays where it is on the ground as the body walks over it.
      const world: number[] = [];
      let distance = 0,
        gait = 0;
      for (let i = 0; i < 200; i++) {
        distance += 0.02;
        gait += gaitAdvance(model, speed, 0.02);
        const pose = dinoPose(model, { state: 'walk', speed, distance: gait, time: distance / speed });
        if (!pose.planted[k]) {
          if (world.length > 4) break;
          world.length = 0;
          continue;
        }
        // The body has gone `distance` along −z.
        world.push(footAt(model, leg, pose).z - distance);
      }
      expect(world.length).toBeGreaterThan(4);
      expect(Math.max(...world) - Math.min(...world), `${species} leg ${k}`).toBeLessThan(0.15);
    }
  });

  it.each([
    ['brachio', 39], ['stego', 53], ['trike', 60], ['parasaur', 68], ['raptor', 110], ['compy', 156],
  ] as const)('%s covers more ground per stride without shuffling at full speed', (species, cadence) => {
    const model = dinoModel(species);
    const { walk, run } = dinoRules.species[species];
    const stridesPerMinute = (speed: number) => gaitAdvance(model, speed, speed * 60) / model.stride;
    expect(stridesPerMinute(run)).toBeCloseTo(cadence, 0);
    expect(gaitStride(model, run)).toBeGreaterThan(gaitStride(model, walk) * 1.2);
    if (species === 'trike') expect(stridesPerMinute(15)).toBeCloseTo(70);
    for (let speed = walk; speed < run; speed += 0.1) {
      expect(stridesPerMinute(speed + 0.1)).toBeGreaterThanOrEqual(stridesPerMinute(speed) - 1e-8);
    }
  });

  it('steps a T. rex\'s footfalls just as each drawn foot plants, walking and running (specs/45-mesozoic-mountain.md#footfalls)', () => {
    const model = dinoModel('rex');
    for (const speed of [1.5, 4, 9, 17, 20]) {
      let distance = 0.37,
        was = dinoPose(model, { state: 'walk', speed, distance, time: 0 }).planted,
        planted = 0,
        heard = 0;
      for (let i = 0; i < 2000; i++) {
        const next = (distance + gaitAdvance(model, speed, speed / 60)) % (8 * model.stride);
        const pose = dinoPose(model, { state: 'walk', speed, distance: next, time: i / 60 });
        const now = pose.planted.filter((p, k) => p && !was[k]).length;
        const steps = footfalls(model, distance, next, speed);
        // The same frame, every time.
        expect(steps, `${speed} m/s, frame ${i}`).toBe(now);
        planted += now;
        heard += steps;
        was = pose.planted;
        distance = next;
      }
      // Two to a stride.
      const covered = (2000 * speed) / 60;
      expect(heard).toBeGreaterThan((2 * covered) / gaitStride(model, speed) - 2);
      expect(heard).toBeLessThan((2 * covered) / gaitStride(model, speed) + 2);
      expect(planted).toBe(heard);
    }
  });

  it('steps sparsely as a T. rex prowls, and lengthens its stride to run rather than quickening it: about 88 a minute at full chase', () => {
    const model = dinoModel('rex');
    expect(stepsPerMinute(model, 1.5)).toBeLessThan(60);
    expect(stepsPerMinute(model, 17)).toBeGreaterThan(80);
    expect(stepsPerMinute(model, 20)).toBeGreaterThan(85);
    expect(stepsPerMinute(model, 20)).toBeLessThan(92);
    let last = 0;
    for (let v = 0.5; v <= 30; v += 0.25) {
      const spm = stepsPerMinute(model, v);
      expect(spm, `${v} m/s`).toBeLessThanOrEqual(95);
      // Never quicker going slower: the stride only grows.
      expect(spm, `${v} m/s`).toBeGreaterThanOrEqual(last - 1e-9);
      expect(gaitStride(model, v)).toBeGreaterThanOrEqual(model.stride - 1e-9);
      last = spm;
    }
    expect(gaitStride(model, 2)).toBe(model.stride);
    // The raptors, for one, still trot.
    const raptor = dinoModel('raptor');
    expect(stepsPerMinute(raptor, 8.4)).toBeGreaterThan(200);
  });

  it('keeps a running T. rex\'s planted foot where it landed, down for no more than its leg reaches, and up in the air between footfalls', () => {
    const model = dinoModel('rex');
    for (const speed of [9, 17, 20]) {
      const pose = (gait: number) => dinoPose(model, { state: 'hunt', speed, distance: gait, time: 0 });
      for (const [k, leg] of model.legs.entries()) {
        const world: number[] = [];
        let gait = 0,
          ground = 0,
          span = 0;
        for (let i = 0; i < 4000; i++) {
          const step = speed / 600;
          gait += gaitAdvance(model, speed, step);
          ground += step;
          const p = pose(gait);
          if (!p.planted[k]) {
            if (world.length > 4) break;
            world.length = 0;
            continue;
          }
          world.push(footAt(model, leg, p).z - ground);
          span = world.length * step;
        }
        expect(world.length, `${speed} m/s leg ${k}`).toBeGreaterThan(4);
        expect(Math.max(...world) - Math.min(...world), `${speed} m/s leg ${k}`).toBeLessThan(0.3);
        expect(span, `${speed} m/s leg ${k}`).toBeLessThanOrEqual(4.2);
      }
      // Up in the air between footfalls: the body rises off its landing height.
      const heights: number[] = [];
      let airborne = 0;
      for (let g = 0; g < model.stride; g += model.stride / 400) {
        const p = pose(g);
        heights.push(p.height);
        if (p.planted.every((on) => !on)) airborne++;
      }
      expect(airborne / 400, `${speed} m/s`).toBeGreaterThan(0.3);
      expect(Math.max(...heights) - Math.min(...heights), `${speed} m/s`).toBeGreaterThan(0.15);
      expect(Math.max(...heights) - model.hip, `${speed} m/s`).toBeLessThan(0.8);
    }
  });

  it('never skips or doubles a T. rex\'s step as it speeds up and slows down', () => {
    const model = dinoModel('rex');
    let gait = 0.5,
      was = dinoPose(model, { state: 'walk', speed: 2, distance: gait, time: 0 }).planted,
      heard = 0,
      expected = 0;
    for (let i = 0; i < 60 * 40; i++) {
      // 2 → 20 → 2 m/s over 40 s.
      const t = i / 60;
      const speed = 2 + 18 * Math.sin((Math.PI * t) / 40);
      const next = (gait + gaitAdvance(model, speed, speed / 60)) % (8 * model.stride);
      const pose = dinoPose(model, { state: 'walk', speed, distance: next, time: t });
      const now = pose.planted.filter((p, k) => p && !was[k]).length;
      expect(footfalls(model, gait, next, speed), `frame ${i}`).toBe(now);
      heard += now;
      expected += (2 * speed) / 60 / gaitStride(model, speed);
      was = pose.planted;
      gait = next;
    }
    expect(Math.abs(heard - expected)).toBeLessThan(3);
  });

  it('keeps the mosasaur’s tail and paddles in phase as its distance wraps', () => {
    const model = dinoModel('mosa');
    const swim = (distance: number) => dinoPose(model, { state: 'fly', speed: 4, distance, time: 2 }).joints;
    const before = swim(8 * model.stride - 0.001), after = swim(0);
    for (const name of ['tail1', 'tail2', 'finfl', 'finfr', 'finbl', 'finbr']) {
      before[name].forEach((angle, i) => expect(Math.abs(angle - after[name][i]), name).toBeLessThan(0.1));
    }
  });

  it('lies down asleep, lowering its head, and stands up again', () => {
    for (const species of dinoSpecies.filter((s) => s !== 'mosa' && s !== 'ptero')) {
      const model = dinoModel(species);
      const awake = dinoPose(model, { state: 'graze', speed: 0, distance: 0, time: 10 });
      const asleep = dinoPose(model, { state: 'asleep', speed: 0, distance: 0, time: 10 });
      expect(asleep.height, species).toBeLessThan(awake.height * 0.6);
    }
  });

  it('turns joints the way PlayCanvas does', () => {
    // A positive turn about x lifts what's ahead (−z).
    const q = Quat.axisAngle(new V3(1, 0, 0), 0.3);
    expect(q.rotate(new V3(0, 0, -1)).y).toBeGreaterThan(0);
  });
});

it('reuses a live pose including its foot contacts without retaining the previous stride', () => {
  const model = dinoModel('rex');
  const pose = dinoPose(model, { state: 'walk', speed: 3, distance: 1, time: 0 });
  const planted = pose.planted;
  const next = { state: 'asleep', speed: 0, distance: 1, time: 2 };
  expect(dinoPose(model, next, pose)).toBe(pose);
  expect(pose.planted).toBe(planted);
  expect(pose).toEqual(dinoPose(model, next));
});
