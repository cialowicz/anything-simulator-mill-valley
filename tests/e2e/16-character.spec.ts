import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, waitForPlay, skipDrawing } from './controls';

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
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.getByRole('button', { name: 'Character' }).click();
  await expect(page.locator('#creator')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Max');
  const categories = page.locator('#creator-categories');
  await categories.getByText('Costume').click();
  await expect(page.locator('#creator-rows')).toContainText('First');
  await expect(page.locator('#creator-rows')).not.toContainText('undefined');
  await categories.getByText('Face').click();
  await page.getByRole('button', { name: 'Next hair style' }).click();
  await categories.getByText('Clothes').click();
  await page.getByRole('button', { name: 'Next shirt' }).click();
  // Long sleeves, then a hoodie, with shorts and a backpack.
  await page.getByRole('button', { name: 'Next top' }).click();
  await expect(page.locator('#creator')).toContainText('Long sleeves');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next top' }).click();
  await expect(page.locator('#creator')).toContainText('Hoodie');
  await page.getByRole('button', { name: 'Next bottoms' }).click();
  await page.getByRole('button', { name: 'Next backpack' }).click();
  await categories.getByText('Face').click();
  await page.getByRole('button', { name: 'Next glasses' }).click();
  const made = await hero(page);
  expect(made.name).toBe('Max');
  expect(made.look.hairStyle).not.toBe('cap');
  expect(made.look).toMatchObject({ top: 'hoodie', bottom: 'shorts', bag: 'backpack', glasses: 'round' });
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

test('put on army gear, and see the night through the goggles', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await page.getByLabel('Time of day').selectOption('night');
  await page.getByRole('tab', { name: 'You' }).click();
  await page.getByRole('button', { name: 'Character' }).click();
  await page.locator('#creator-categories').getByText('Gear').click();
  for (const row of ['camouflage', 'boots', 'belt', 'helmet', 'night vision']) await page.getByRole('button', { name: `Next ${row}` }).click();
  expect((await hero(page)).look).toMatchObject({ camo: 'woodland', boots: 'army', belt: 'army', helmet: 'army', nvg: 'goggles' });
  await page.locator('#creator-categories').getByText('Clothes').click();
  // Camouflage and boots cover the color rows.
  await expect(page.getByRole('button', { name: 'Next shirt' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Next shoes' })).toBeDisabled();
  await page.getByRole('button', { name: 'Done' }).click();
  await captureMouse(page, 'Resume');
  // Long enough for the sky to be redrawn (every quarter second of play) as night.
  await advanceTime(page, 1000);
  await expect(page.locator('#prompt')).toContainText('Press N for night vision');
  await expect(page.locator('#keys')).toContainText('N night vision');
  const filter = () => page.locator('#game').evaluate((canvas) => getComputedStyle(canvas).filter);
  const ambient = () => page.evaluate(() => (window as unknown as { simulator: { app: { scene: { ambientLight: { r: number } } } } }).simulator.app.scene.ambientLight.r);
  expect(await filter()).toBe('none');
  const dim = await ambient();
  expect(dim).toBeLessThan(0.3);
  await page.keyboard.press('n');
  expect(await filter()).toContain('hue-rotate');
  expect(await ambient()).toBeGreaterThanOrEqual(Math.max(dim, 0.9));
  await page.keyboard.press('n');
  expect(await filter()).toBe('none');
  expect(await ambient()).toBeCloseTo(dim, 1);
  // By day they're far too bright.
  await page.keyboard.press('n');
  const brightness = async () => Number(/brightness\(([\d.]+)\)/.exec(await filter())![1]);
  const atNight = await brightness();
  await page.keyboard.press('Escape');
  await page.getByLabel('Time of day').selectOption('noon');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  expect(await brightness()).toBeGreaterThanOrEqual(atNight * 2);
});
