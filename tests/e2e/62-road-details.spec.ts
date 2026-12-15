import { expect, test } from '@playwright/test';
import { advanceTime, skipDrawing, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
};

test('door pulls dent and repair with the original body through a detail switch', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const cars = ['sedan', 'pickup', 'coupe', 'sport', 'maluch'] as const;
  await page.evaluate(ids => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    ids.forEach((model, i) => game.parkExtra({ id: 'door-' + model, model, x: 90 + 10 * i, z: 100, yaw: 0 }));
  }, cars);
  await advanceTime(page, 180);
  const result = await page.evaluate(ids => {
    const { vehicles } = (window as unknown as { simulator: Sim }).simulator;
    return ids.map(id => {
      const a = vehicles.get('door-' + id)!;
      const [y, z] = { sedan: [0.86, 0.54], pickup: [1.205, 0.23], coupe: [0.78, 0.24], sport: [0.79, 0.3], maluch: [0.754, 0.2] }[id];
      const body = (a.root.findByName('Body') as import('playcanvas').Entity).render!;
      const mesh = body.meshInstances[0].mesh!;
      const maxX = () => {
        const v: number[] = [];
        mesh.getPositions(v);
        let x = 0;
        for (let i = 0; i < v.length; i += 3) {
          if (Math.abs(v[i + 1] - y) < 0.035 && Math.abs(v[i + 2] - z) < 0.11) x = Math.max(x, v[i]);
        }
        return x;
      };
      const before = maxX();
      a.entry.dents.push({ point: [before, y, z], normal: [-1, 0, 0], depth: 0.12 });
      a.update(0, a.root.getPosition(), 1);
      const dented = maxX();
      a.entry.dents.length = 0;
      a.update(0);
      return { id, before, dented, after: maxX(), same: body.meshInstances.length === 1 && mesh === body.meshInstances[0].mesh };
    });
  }, cars);
  for (const car of result) {
    expect(car.same, car.id).toBe(true);
    expect(car.before, car.id).toBeGreaterThan(0.5);
    expect(car.dented, car.id).toBeLessThan(car.before - 0.025);
    expect(car.after, car.id).toBeCloseTo(car.before, 5);
  }
});
