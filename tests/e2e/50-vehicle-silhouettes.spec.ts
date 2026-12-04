import { expect, test } from '@playwright/test';
import { modelIds, specs } from '../../src/gameplay/vehicles';
import { vehicleModel } from '../../src/world/models/vehicles';
import { advanceTime, startPlaying } from './controls';

test('every vehicle uploads its fitted default mesh and keeps its moving parts', async ({ page, browserName }) => {
  test.setTimeout(90000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate((ids) => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    for (const [i, model] of ids.entries()) game.parkExtra({ id: 'comparison-' + model, model, x: 100 + i * 50, z: 100, yaw: 0 });
  }, modelIds);
  await advanceTime(page, 100);
  const meshes = await page.evaluate((ids) => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return ids.map((id) => {
      const root = app.root.find((e) => e.name === id && e.children.some((c) => c.name === 'Body')).at(-1);
      if (!root) throw Error('Missing rig ' + id);
      const entity = root.children.find((c) => c.name === 'Body') as import('playcanvas').Entity;
      const p: number[] = [];
      entity.render!.meshInstances[0].mesh!.getPositions(p);
      const bits = new Uint32Array(new Float32Array(p).buffer);
      return {
        id,
        hash: bits.reduce((h, n) => Math.imul(h ^ n, 16777619), 0),
        count: p.length,
        wheels: root.children.filter((c) => c.name === 'Wheel').length,
        children: root.children.map((c) => c.name),
        legs: root.find((e) => e.name === 'Reindeer leg').length,
        deer: root.children.filter((c) => c.name === 'Reindeer').length,
      };
    });
  }, modelIds);
  for (const { id, hash, count, wheels, deer, children, legs } of meshes) {
    const m = vehicleModel(specs[id]);
    const bits = new Uint32Array(new Float32Array(m.body.positions).buffer);
    expect(count, id).toBe(bits.length);
    expect(hash, id).toBe(bits.reduce((h, n) => Math.imul(h ^ n, 16777619), 0));
    expect(wheels, id).toBe(m.hiddenWheels ? 0 : m.wheels.length);
    expect(deer, id).toBe(id === 'sleigh' ? 8 : 0);
    expect(legs, id).toBe(deer * 4);
    for (const [name, expected] of Object.entries({
      Propeller: m.propellers?.hubs.length ?? Number(!!m.propeller),
      'Gear leg': m.gear?.length ?? 0,
      rotor: Number(!!m.rotor),
      tailRotor: Number(!!m.tailRotor),
      Ramp: Number(!!m.ramp),
      Mainsail: Number(!!m.sails),
      Jib: Number(!!m.sails),
      Turret: Number(!!m.turret),
      Lamps: Number(!!m.lamps?.vertexCount),
    })) expect(children.filter((child) => child === name), id + ' ' + name).toHaveLength(expected);
  }
});
