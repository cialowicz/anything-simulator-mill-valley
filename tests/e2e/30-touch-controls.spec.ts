import { expect, test, type Page } from '@playwright/test';

// Chromium on macOS draws in software (SwiftShader), so a start and a pause can take 30 s.
test.describe.configure({ timeout: 120_000 });

async function waitForPlay(page: Page) {
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
}

const paused = (page: Page) =>
  page.evaluate(() => (window as unknown as { simulator: { game: { paused: boolean } } }).simulator.game.paused);
const locked = (page: Page) => page.evaluate(() => document.pointerLockElement !== null);

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('Play starts without capturing the mouse, and Pause brings back the menu', async ({ page }) => {
    await page.goto('/?quality=low&input=touch');
    await waitForPlay(page);
    await expect(page.locator('#pause')).toBeHidden();
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);

    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#hud')).toBeHidden();
    expect(await paused(page)).toBe(true);
    await page.getByRole('button', { name: 'Resume' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    expect(await paused(page)).toBe(false);
  });

  test('closing the journal goes back to the game without capturing the mouse', async ({ page }) => {
    await page.goto('/?quality=low&input=touch');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await page.keyboard.press('KeyJ');
    await expect(page.locator('#journal')).toBeVisible();
    expect(await paused(page)).toBe(true);
    await page.locator('#journal-close').tap();
    await expect(page.locator('#journal')).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);
  });
});

test.describe('on an emulated tablet', () => {
  test.use({ hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium emulates mobile devices');

  test('a touch screen with no mouse gets touch controls without being told', async ({ page }) => {
    await page.goto('/?quality=low');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await locked(page)).toBe(false);
  });
});

test.describe('a touch screen that reports a fine pointer, as iPads with Apple Pencil support do', () => {
  test.use({ hasTouch: true });

  test('a finger tap on Play plays with touch controls', async ({ page }) => {
    // Desktop browsers report a fine main pointer, like the iPad's media queries the first build trusted.
    await page.goto('/?quality=low');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await paused(page)).toBe(false);
    expect(await locked(page)).toBe(false);
  });
});

test('a mouse device has no Pause button', async ({ page }) => {
  await page.goto('/?quality=low&input=mouse');
  await waitForPlay(page);
  await expect(page.locator('#pause')).toBeHidden();
});
