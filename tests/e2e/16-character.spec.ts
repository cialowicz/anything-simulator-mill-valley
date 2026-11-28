import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  hero: () => import('../../src/gameplay/character').Hero;
};
const hero = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.hero());

test('make a character in the creator, keep it after a reload, and get a haircut in town', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.getByRole('button', { name: 'Character' }).click();
  await expect(page.locator('#creator')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Max');
  await page.getByRole('button', { name: 'Next hair style' }).click();
  await page.getByRole('button', { name: 'Next shirt' }).click();
  // Long sleeves, then a hoodie, with shorts and a backpack.
  await page.getByRole('button', { name: 'Next top' }).click();
  await expect(page.locator('#creator')).toContainText('Long sleeves');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next top' }).click();
  await expect(page.locator('#creator')).toContainText('Hoodie');
  await page.getByRole('button', { name: 'Next bottoms' }).click();
  await page.getByRole('button', { name: 'Next backpack' }).click();
  const made = await hero(page);
  expect(made.name).toBe('Max');
  expect(made.look.hairStyle).not.toBe('cap');
  expect(made.look).toMatchObject({ top: 'hoodie', bottom: 'shorts', bag: 'backpack' });
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#creator')).toBeHidden();
  await expect(page.locator('#menu')).toBeVisible();

  await page.reload();
  await waitForPlay(page);
  expect(await hero(page)).toEqual(made);

  // Walk up to a barber and step inside.
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const barber = game.spots.find((s) => s.kind === 'barber')!;
    Object.assign(game.walker, { x: barber.x + 1, z: barber.z, y: world.ground(barber.x + 1, barber.z, 1e4).y });
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('E · Get a haircut at');
  await page.keyboard.press('e');
  await expect(page.locator('#creator')).toBeVisible();
  await expect(page.locator('#creator-title')).toContainText('Haircut at');
  await expect(page.getByRole('button', { name: 'Next facial hair' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next shirt' })).toBeHidden();
  await page.getByRole('button', { name: 'Next facial hair' }).click();
  expect((await hero(page)).look.beard).toBe('stubble');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#hud')).toBeVisible();
});
