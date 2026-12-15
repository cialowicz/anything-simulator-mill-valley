import { expect, it } from 'vitest';
import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { DinoActor } from '../../src/engine/dinos';
import { AnimalActor } from '../../src/engine/animals';
import { dinoModel, dinoPose } from '../../src/gameplay/dino-motion';

const app = new AppBase({} as HTMLCanvasElement);
const options = new AppOptions();
options.graphicsDevice = new NullGraphicsDevice({} as HTMLCanvasElement);
options.componentSystems = [RenderComponentSystem];
app.init(options);

it('compresses the supporting leg on the high side and reverses with the slope', () => {
  const model = dinoModel('rex');
  const bend = (grade: number) => {
    const pose = dinoPose(model, { state: 'watch', speed: 0, time: 0, distance: 0, ground: x => x * grade });
    return pose.joints.bll[0] - pose.joints.brl[0];
  };
  expect(Math.abs(bend(0.18))).toBeGreaterThan(3);
  expect(bend(0.18)).toBeCloseTo(-bend(-0.18));
  expect(bend(0)).toBe(0);
});

const d = { id: 4, x: 0, z: 0, yaw: 0, speed: 0, distance: 0, y: 0, state: 'watch', since: 1 } as const;
it.each([false, true])('adds a close tail bend and raises the tail above a bank, young=%s', young => {
  const actor = new DinoActor(app, 'brachio', young);
  const tail = actor.root.findByName('tail2') as import('playcanvas').Entity;
  const instance = tail.render!.meshInstances[0];
  const original = instance.mesh;
  actor.update(d, 0, undefined, 5, () => 0);
  const base = actor.root.findByName('tail1')!;
  const flat = base.getLocalEulerAngles().x;
  const tip = tail.findByName('Tail tip')!;
  expect(instance.skinInstance?.bones).toHaveLength(2);
  expect(instance.mesh!.primitive[0].count).toBe(original!.primitive[0].count);
  const first = tip.getLocalEulerAngles().y;
  for (let i = 1; i <= 60; i++) actor.update(d, i / 60, undefined, 5, (_, z) => z * 0.42);
  expect(base.getLocalEulerAngles().x).toBeLessThan(flat - 3);
  expect(Math.abs(tip.getLocalEulerAngles().y - first)).toBeGreaterThan(0.25);
  actor.update(d, 2, undefined, 400);
  expect(instance.mesh).toBe(original);
  expect(instance.skinInstance).toBeNull();
  actor.destroy();
});

it('moves the ribcage independently without scaling the legs', () => {
  const actor = new DinoActor(app, 'rex', false);
  actor.update(d, 0, undefined, 6);
  const body = actor.root.findByName('Ribcage')!;
  const first = body.getLocalScale().x;
  actor.update(d, 1, undefined, 6);
  expect(Math.abs(body.getLocalScale().x - first)).toBeGreaterThan(0.001);
  expect(actor.root.findByName('blu')!.getWorldTransform().getScale().x).toBeCloseTo(1, 5);
  actor.destroy();
});

it.each(['golden', 'buck', 'chestnut', 'lion'] as const)('ears move independently on a nearby %s and release the skin far away', kind => {
  const animal = new AnimalActor(app, kind, 'Animal', 3);
  const update = (distance: number) => animal.update(0.05, 0, 0, 0, 0, { speed: 0, alert: true }, distance);
  update(4);
  const head = animal.root.findByName('head') as import('playcanvas').Entity;
  const instance = head.render!.meshInstances[0];
  expect(instance.skinInstance?.bones).toHaveLength(3);
  const [, a, b] = instance.skinInstance!.bones;
  let diff = 0;
  for (let i = 0; i < 100; i++) {
    update(4);
    diff = Math.max(diff, Math.abs(a.getLocalEulerAngles().x - b.getLocalEulerAngles().x));
  }
  expect(diff).toBeGreaterThan(3);
  update(160);
  expect(instance.skinInstance).toBeNull();
  animal.destroy();
});

it('bends the outer wing opposite its mate in flight and tucks at the wrist in a dive', () => {
  const actor = new DinoActor(app, 'ptero', false);
  actor.update({ ...d, state: 'fly' }, 0.21, undefined, 5);
  const left = actor.root.findByName('wingl')!.findByName('Wrist')!;
  const right = actor.root.findByName('wingr')!.findByName('Wrist')!;
  expect(left.getLocalEulerAngles().z).toBeCloseTo(-right.getLocalEulerAngles().z);
  actor.update({ ...d, state: 'dive' }, 1, undefined, 5);
  expect(Math.abs(left.getLocalEulerAngles().y)).toBeGreaterThan(10);
  actor.destroy();
});

it('fits four hooves to a cross slope at rest', () => {
  const animal = new AnimalActor(app, 'doe');
  animal.update(0.05, 0, 0, 0, 0, { speed: 0 }, 5, x => 0.15 * x);
  for (const p of animal.soles()) expect(p.y).toBeCloseTo(0.15 * p.x, 2);
  animal.destroy();
});
