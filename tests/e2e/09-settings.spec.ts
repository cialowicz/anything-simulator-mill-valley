import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, waitForPlay } from './controls';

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
  await page.locator('#settings-panel summary').click();
  await page.getByLabel('Graphics').selectOption('low');
  await page.getByLabel('Traffic').uncheck();
  await expect(page.locator('#settings output').first()).toHaveText('100%');
  await advanceTime(page, 200);
  expect(await npcs()).toEqual({ cars: 0, people: 0, shadows: false });

  await page.reload();
  await waitForPlay(page);
  await page.locator('#settings-panel summary').click();
  await expect(page.getByLabel('Graphics')).toHaveValue('low');
  await expect(page.getByLabel('Traffic')).not.toBeChecked();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('starts on Low until a level is picked, then keeps the pick', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await waitForPlay(page);
    await page.locator('#settings-panel summary').click();
    await expect(page.getByLabel('Graphics')).toHaveValue('low');
    await page.getByLabel('Graphics').selectOption('medium');
    await page.reload();
    await waitForPlay(page);
    await page.locator('#settings-panel summary').click();
    await expect(page.getByLabel('Graphics')).toHaveValue('medium');
  });
});
