import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, state } from './controls';

// Limit software-renderer pixel cost during the clock-driven control sequences.
test.use({ deviceScaleFactor: 0.5 });

test('start beside the Maluch, switch views, then race the pickup with pause and reset', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Maluch');
  await page.keyboard.press('v');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toContainText('Maluch');
  await expect(page.locator('#view')).toHaveText('First person');
  await page.keyboard.press('v');
  await driveFor(page, ['w'], 2000);
  await expect(page.locator('#speed')).not.toHaveText('0 mph');
  await page.keyboard.press('Backspace');
  await advanceTime(page, 800);
  await expect(page.locator('#speed')).toHaveText('0 mph');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('On foot');

  // Jump to the trailhead from the pause menu and take the race pickup.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Old Railroad Grade' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Trail pickup');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Trail pickup');
  await expect(page.locator('#activity')).toHaveText('Muddy time trial');
  await driveFor(page, ['w'], 4000);
  await expect(page.locator('#objective')).toContainText('Checkpoint 1');

  // Pausing freezes the clock.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const paused = await page.locator('#objective').textContent();
  const where = await state(page);
  await page.clock.runFor(600);
  expect(await page.locator('#objective').textContent()).toBe(paused);
  expect((await state(page)).z).toBe(where.z);
  await captureMouse(page, 'Resume');

  // Reset cancels the attempt.
  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText('Drive up through the start gate');
  expect(errors).toEqual([]);
});
