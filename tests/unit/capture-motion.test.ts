import { expect, it } from 'vitest';
import { dinoModel, dinoPose } from '../../src/gameplay/dino-motion';
import { captivePose } from '../../src/gameplay/animation';

const sample = (species: 'rex' | 'mosa' | 'ptero', since: number, time = 0) =>
  dinoPose(dinoModel(species), { state: species === 'ptero' ? 'carry' : 'hold', time, since, speed: 0, distance: 0 });

it('loads, lifts, shakes and settles on the shared hold clock independent of idle phase', () => {
  const rex = (s: number) => sample('rex', s).joints;
  expect(rex(0).neck1[0]).toBeLessThan(-20);
  expect(rex(0.6).neck1[0]).toBeGreaterThan(10);
  expect(rex(0.1).head[1]).toBe(0);
  expect(Math.abs(rex(1).head[1])).toBeGreaterThan(10);
  expect(rex(1).head).toEqual(sample('rex', 1, 8).joints.head);
  expect(Math.abs(rex(2.4).head[1])).toBeLessThan(1);
  expect(rex(2.4).jaw[0]).toBeGreaterThan(-6);
});

it('brings a swimmer to the surface before pulling down, and lowers feet for a carry', () => {
  expect(sample('mosa', 0.45).height - sample('mosa', 1.9).height).toBeGreaterThan(0.8);
  expect(sample('ptero', 0.5).joints.blu[0]).toBeGreaterThan(-25);
});

it('the carried pose has independent limbs with no displacement at the attachment', () => {
  const a = captivePose(0.4, true);
  expect(a.bob).toBe(0);
  expect(a.joints.leftUpperArm[2]).toBeLessThan(-100);
  expect(a.joints.rightUpperArm[2]).toBeGreaterThan(100);
  expect(a.joints.leftThigh).not.toEqual(captivePose(0.7, true).joints.leftThigh);
  expect(a.joints.leftUpperArm).not.toEqual(captivePose(0.4, false).joints.leftUpperArm);
});
