import { describe, expect, it } from 'vitest';
import { dinoModel, dinoSpecies, type DinoModel } from '../../src/world/models/dinosaurs';
import { dinoPose, footAt, footfalls, gaitStride } from '../../src/gameplay/dino-motion';
import { V3, Quat } from '../../src/physics/math';
import { MeshData } from '../../src/world/lowpoly';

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
      expect(m.vertexCount % 3).toBe(0);
      expect(m.colors.length).toBe(m.vertexCount * 4);
      expect(m.positions.every(Number.isFinite)).toBe(true);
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
      let distance = 0;
      for (let i = 0; i < 200; i++) {
        distance += 0.02;
        const pose = dinoPose(model, { state: 'walk', speed, distance, time: distance / speed });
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

  it('steps a T. rex\'s footfalls just as each drawn foot plants, walking and running (specs/45-mesozoic-mountain.md#footfalls)', () => {
    const model = dinoModel('rex');
    for (const speed of [1.5, 4, 9, 17]) {
      let distance = 0.37,
        was = dinoPose(model, { state: 'walk', speed, distance, time: 0 }).planted,
        planted = 0,
        heard = 0;
      for (let i = 0; i < 2000; i++) {
        const next = (distance + speed / 60) % (8 * model.stride);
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

  it('steps sparsely as a T. rex prowls and quickly as it runs, its running stride twice its walking one', () => {
    const model = dinoModel('rex');
    const perSecond = (speed: number) => (2 * speed) / gaitStride(model, speed);
    expect(perSecond(1.5)).toBeLessThan(1);
    expect(perSecond(17)).toBeGreaterThan(3.5);
    expect(perSecond(17)).toBeLessThan(5);
    expect(gaitStride(model, 17)).toBeCloseTo(2 * model.stride, 5);
    expect(gaitStride(model, 2)).toBe(model.stride);
  });

  it.each(dinoSpecies.map((s) => [s] as const))('%s walks and runs whole strides in the distance its walked distance wraps at', (species) => {
    const model = dinoModel(species);
    const runs = (8 * model.stride) / gaitStride(model, 100);
    expect(Math.abs(runs - Math.round(runs)), species).toBeLessThan(1e-9);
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
