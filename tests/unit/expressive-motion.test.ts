import { expect, it } from 'vitest';
import { Animator, clipLength, type Motion } from '../../src/gameplay/animation';
import { AnimalAnimator, animalRig, footOf, legs, styleOf } from '../../src/gameplay/animal-motion';
import { animalModel } from '../../src/world/models';

const standing: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 };
const span = (values: number[]) => Math.max(...values) - Math.min(...values);

it('faces a listener ahead, varying emphasis between sentences with feet still', () => {
  const actor = new Animator(), rest = new Animator();
  const dt = clipLength('talk') / 88;
  const poses = Array.from({ length: 264 }, () => {
    const talk = actor.update(dt, { ...standing, gesture: 'talk' });
    expect(talk.joints.leftThigh).toEqual(rest.update(dt, standing).joints.leftThigh);
    return talk.joints;
  });
  const gaze = poses.map(j => j.chest[1] + j.head[1]);
  expect(Math.abs(gaze.reduce((a, b) => a + b) / gaze.length)).toBeLessThan(4);
  expect(span(poses.map(j => j.chest[1]))).toBeGreaterThan(4);
  expect(Math.max(...poses.slice(88).map((j, i) => Math.abs(j.head[0] - poses[i].head[0])))).toBeGreaterThan(3);
});

it('lets a seated retriever cock its head without shifting its paws', () => {
  const rig = animalRig(animalModel('golden'));
  const dog = new AnimalAnimator(rig, 1, styleOf('golden'));
  const poses = Array.from({ length: 420 }, () => dog.update(1 / 60, { speed: 0, sit: true, wag: true })).slice(60);
  expect(span(poses.map(p => p.joints.head[2]))).toBeGreaterThan(9);
  for (const leg of legs) expect(span(poses.map(p => footOf(rig, p, leg).y))).toBeLessThan(0.002);
});

it('lets the neck extend and recover during a horse gallop', () => {
  const rig = animalRig(animalModel('chestnut'));
  const horse = new AnimalAnimator(rig, 3, 'horse');
  const poses = Array.from({ length: 240 }, () => horse.update(1 / 60, { speed: 15 })).slice(120);
  expect(span(poses.map(p => p.joints.neck[0]))).toBeGreaterThan(5);
  expect(span(poses.map(p => p.joints.head[0]))).toBeGreaterThan(2);
});
