import { expect, it } from 'vitest';
import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem, Vec3 } from 'playcanvas';
import { PersonActor } from '../../src/engine/actors';
import { DinoActor } from '../../src/engine/dinos';
import { dinoModel } from '../../src/gameplay/dino-motion';
import { heroLook, personModel } from '../../src/world/models/people';

it('keeps the shoulders between both feet during a carry at different player heights', () => {
  const canvas = {} as HTMLCanvasElement;
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = new NullGraphicsDevice(canvas);
  options.componentSystems = [RenderComponentSystem];
  app.init(options);
  const ptero = new DinoActor(app, 'ptero', false);
  for (const height of [1.3, 1.94]) {
    const person = new PersonActor(app, 'carried-' + height, personModel({ ...heroLook, height }));
    for (const since of [0, 0.2, 0.7, 1.5, 3.5]) {
      ptero.update({ id: 7, x: 22, y: 48, z: 30, yaw: since, state: 'carry', since, speed: 12, distance: 12 * since }, since);
      ptero.attach(person, since);
      const [l, r] = dinoModel('ptero').legs.map(leg =>
        ptero.root.findByName(leg.lower)!.getWorldTransform().transformPoint(new Vec3(...leg.foot)));
      const grip = l.add(r).mulScalar(0.5);
      const shoulders = person.part('leftUpperArm').getPosition().clone().add(person.part('rightUpperArm').getPosition()).mulScalar(0.5);
      expect(shoulders.distance(grip)).toBeLessThan(0.015);
    }
  }
});
