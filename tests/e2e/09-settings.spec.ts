import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, waitForPlay, openSettings } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('lower the graphics and turn traffic off from the menu, and keep the choices after a reload', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '');
  await advanceTime(page, 300);
  const npcs = () =>
    page.evaluate(() => {
      const { traffic, app } = (window as unknown as { simulator: { traffic: { cars: unknown[]; people: unknown[] }; app: import('playcanvas').AppBase } }).simulator;
      const sun = app.root.findByName('Sun') as import('playcanvas').Entity;
      return { cars: traffic.cars.length, people: traffic.people.length, shadows: sun.light!.castShadows };
    });
  expect((await npcs()).cars).toBeGreaterThan(0);
  expect((await npcs()).shadows).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await openSettings(page);
  await expect(page.locator('#settings option[value="ultra"]')).toHaveCount(1);
  await page.getByLabel('Graphics').selectOption('low');
  await page.getByLabel('Traffic').uncheck();
  await expect(page.locator('#settings output').first()).toHaveText('100%');
  await advanceTime(page, 200);
  expect(await npcs()).toEqual({ cars: 0, people: 0, shadows: false });

  await page.reload();
  await waitForPlay(page);
  await openSettings(page);
  await expect(page.getByLabel('Graphics')).toHaveValue('low');
  await expect(page.getByLabel('Traffic')).not.toBeChecked();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('starts on Medium until a level is picked, lists Ultra, and keeps the pick', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await waitForPlay(page);
    await openSettings(page);
    await expect(page.getByLabel('Graphics')).toHaveValue('medium');
    // Many tablets can take Ultra: it's listed, and a pick of it is kept.
    await expect(page.locator('#settings option[value="ultra"]')).toHaveCount(1);
    await page.getByLabel('Graphics').selectOption('ultra');
    await page.reload();
    await waitForPlay(page);
    await openSettings(page);
    await expect(page.getByLabel('Graphics')).toHaveValue('ultra');
  });
});

test('on Low, the air base runway shows around you from its far end, not only near its other end', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley; scenery: unknown };
  // Stand on the north-west end of the 2.4 km runway (the other end is far past the Low radius).
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const [a, b] = world.edges.find((e) => e.name === 'Runway 15/33')!.points;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const x = a.x + ((b.x - a.x) / l) * 60,
      z = a.z + ((b.z - a.z) / l) * 60;
    Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) });
  });
  await advanceTime(page, 3000);
  const runway = await page.evaluate(() => {
    const { game, world, scenery } = (window as unknown as { simulator: Sim }).simulator;
    type Chunk = { center: { x: number; z: number }; detail: unknown; edges: { edge: { name: string } }[] };
    const chunks = (scenery as { chunks: Chunk[] }).chunks.filter((c) => c.edges.some((e) => e.edge.name === 'Runway 15/33'));
    const size = 64 * world.terrain.cell;
    const near = chunks.filter((c) => Math.hypot(c.center.x - game.walker.x, c.center.z - game.walker.z) - size * Math.SQRT1_2 < 700);
    return { chunks: chunks.length, near: near.length, built: near.filter((c) => c.detail !== null).length };
  });
  // The runway is in pieces down its length, and every piece within the radius is drawn.
  expect(runway.chunks).toBeGreaterThanOrEqual(8);
  expect(runway.near).toBeGreaterThanOrEqual(2);
  expect(runway.built).toBe(runway.near);
  await page.screenshot({ path: test.info().outputPath('runway.png') });
});
