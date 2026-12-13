import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';
import type { AppBase, Entity } from 'playcanvas';
import type { Simulation } from '../../src/gameplay/simulation';
import type { MillValley } from '../../src/world/map';

type Sim = { app: AppBase; game: Simulation; world: MillValley };

test.use({ deviceScaleFactor: 0.5 });

test('the shipped rex keeps its footing at toe-off and opens its jaw on the roar', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  // Research switches are ignored by a normal build.
  await startPlaying(page, browserName, '?quality=low&traffic=off&backend=webgpu&skin=blend');
  const backend = await page.evaluate(() => {
    const { app, game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.mesozoic!.paddocks[0];
    game.travel({ x: p.x, z: p.z + 15, yaw: 0 });
    const herd = game.dinos!;
    const rex = herd.dinos.find(d => d.species === 'rex' && !d.young)!;
    herd.dinos.splice(0, herd.dinos.length, rex);
    herd.step = () => {};
    Object.assign(rex, { x: p.x, z: p.z, y: world.terrain.heightAt(p.x, p.z), yaw: Math.PI, speed: 20, state: 'chase' });
    return app.graphicsDevice.deviceType;
  });
  expect(backend).toBe('webgl2');

  const pose = async (state: 'roar' | 'chase', since: number) => {
    await page.evaluate(({ state, since }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.dinos!.dinos[0], { state, since, speed: state === 'chase' ? 20 : 0, distance: since * 4.025 * 88 / 120 });
    }, { state, since });
    await advanceTime(page, 80);
    return page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      const actor = app.root.findByName('Dinosaur')!;
      const body = actor.findByName('body')!;
      const jaw = actor.findByName('jaw') as Entity;
      return { height: body.getLocalPosition().y, angle: jaw.getLocalEulerAngles().x, meshes: jaw.render?.meshInstances.length };
    });
  };
  const before = await pose('chase', 0.1995);
  const after = await pose('chase', 0.2005);
  expect(Math.abs(after.height - before.height)).toBeLessThan(0.02);
  expect(before.meshes).toBe(1);
  expect((await pose('roar', 0.12)).angle).toBeGreaterThan(-5);
  expect((await pose('roar', 0.55)).angle).toBeLessThan(-36);
  expect((await pose('roar', 1.9)).angle).toBeGreaterThan(-8);
});
