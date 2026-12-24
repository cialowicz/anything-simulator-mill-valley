import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

const yours = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry(game.layout.yours)!;
    const s = game.layout.vehicles.find((v) => v.id === game.layout.yours)!;
    const b = e.physics.body.position;
    return { model: e.model, paint: e.paint, mode: game.mode, fromStart: Math.hypot(b.x - s.x, b.z - s.z) };
  });

test('make a car yours at a garage, watch it go home, then pick another from the menu and keep it after a reload', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // Park the sports car on a garage pad and get in.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const g = game.garages[0];
    game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
    const e = game.entry('sport')!;
    e.physics.place(world, g.x, g.z, g.yaw);
    e.physics.body.wake();
    Object.assign(game.walker, game.entryPoint('sport', -1));
    game.interact();
  });
  await advanceTime(page, 2000);
  await expect(page.locator('#garage')).toBeVisible();
  await expect(page.locator('#garage-mine')).toHaveText('Make this my car');
  await page.getByRole('button', { name: 'Looks' }).click();
  await page.getByLabel('Blue', { exact: true }).check();
  await page.locator('#garage-mine').click();
  await expect(page.locator('#garage-mine')).toHaveText('This is your car');
  await expect(page.locator('#garage-mine')).toBeDisabled();
  await page.locator('#garage-done').click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  let mine = await yours(page);
  expect(mine).toMatchObject({ model: 'sport', paint: 0x2c5fb8, mode: 'mine' });
  expect(mine.fromStart).toBeGreaterThan(50);

  // Step out and fast travel to the airfield: once out of sight, it's back downtown.
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 2500);
  mine = await yours(page);
  expect(mine.model).toBe('sport');
  expect(mine.fromStart).toBeLessThan(16.5);

  // Pick a dirt bike from the pause menu.
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  // The list comes in sections, the dirt bike under Two Wheels.
  await expect(page.locator('#your-car optgroup')).toHaveCount(7);
  await expect(page.locator('#your-car optgroup').first()).toHaveAttribute('label', 'Everyday');
  await expect(page.locator('#your-car optgroup[label="Two Wheels"] option[value="dirtBike"]')).toHaveCount(1);
  await page.locator('#your-car').selectOption('dirtBike');
  mine = await yours(page);
  expect(mine).toMatchObject({ model: 'dirtBike', paint: undefined });
  expect(mine.fromStart).toBeLessThan(16.5);

  // It's still yours after a reload.
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  expect((await yours(page)).model).toBe('dirtBike');
  await expect(page.locator('#your-car')).toHaveValue('dirtBike');
});
