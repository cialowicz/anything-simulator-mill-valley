import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  walker: import('../../src/engine/actors').WalkerActor;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  settings: import('../../src/settings').Settings;
};

test('close vehicle and player draws switch in place and restore on lower presets', async ({ page, browserName }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.parkExtra({ id: 'study', model: 'plane', x: 100, z: 100, yaw: 0 });
    game.parkExtra({ id: 'wheels', model: 'sedan', x: 120, z: 100, yaw: 0 });
  });
  await advanceTime(page, 150);
  const sizes = [];
  for (const quality of ['low', 'high', 'ultra', 'medium'] as const) {
    await page.evaluate(q => {
      (window as unknown as { simulator: Sim }).simulator.settings.quality = q;
    }, quality);
    await advanceTime(page, 100);
    sizes.push(await page.evaluate(() => {
      const { walker } = (window as unknown as { simulator: Sim }).simulator;
      const skin = walker.person.root.findByName('Skin') as import('playcanvas').Entity;
      const draw = skin.render!.meshInstances[0];
      return [draw.mesh!.vertexBuffer.numVertices, draw.skinInstance!.bones!.length, skin.render!.meshInstances.length];
    }));
  }
  expect(sizes[1][0]).toBeGreaterThan(sizes[0][0]);
  expect(sizes[1].slice(1)).toEqual(sizes[0].slice(1));
  expect(sizes[1]).toEqual(sizes[2]);
  expect(sizes[0]).toEqual(sizes[3]);
  const samples = await page.evaluate(() => {
    const { vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
    const plane = vehicles.get('study')!, car = vehicles.get('wheels')!;
    const camera = app.root.findByName('Camera')!;
    (plane.entry.physics as import('../../src/physics/plane').Plane).engine = 0.75;
    return [0, 1, 0, 1].map(scale => {
      plane.update(0, plane.root.getPosition(), scale);
      car.update(0, car.root.getPosition(), scale);
      const draw = (actor: typeof plane, name: string) =>
        (actor.root.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0];
      const blade = draw(plane, 'Propeller');
      const amount = (blade.getParameter('uBladeSweep') as { data: Float32Array }).data[3];
      plane.seatView(!!scale);
      camera.setPosition(102, plane.root.getPosition().y + 4, 91);
      camera.lookAt(plane.root.getPosition());
      app.render();
      return { amount, prop: blade.mesh!.id, body: draw(plane, 'Body').mesh!.id, tire: draw(car, 'Tire').mesh!.id, car: draw(car, 'Body').mesh!.id };
    });
  });
  expect(samples[0]).toEqual(samples[2]);
  expect(samples[1]).toEqual(samples[3]);
  expect(samples[1].amount).toBeCloseTo(0.75);
  expect(samples[1].car).toBe(samples[0].car);
  for (const part of ['body', 'prop', 'tire'] as const) expect(samples[1][part]).not.toBe(samples[0][part]);
  expect(errors).toEqual([]);
});
