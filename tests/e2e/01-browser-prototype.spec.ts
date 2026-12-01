import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, state } from './controls';

// Limit software-renderer pixel cost during the clock-driven control sequences.
test.use({ deviceScaleFactor: 0.5 });

test('start beside the Maluch, switch views, then drive the trail pickup with pause and reset', async ({ page, browserName }) => {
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

  // Jump to the trailhead from the pause menu and take the pickup: just a truck now (its old
  // race gave way to the Activities tab's time trials).
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Old Railroad Grade' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('Trail pickup');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Trail pickup');
  await expect(page.locator('#activity')).toHaveText('Driving');
  const trailhead = await state(page);
  // Two seconds: still on the straight. By four it has flown off a crest at 20 m/s and may
  // have come to rest wherever it landed.
  await driveFor(page, ['w'], 2000);
  await expect(page.locator('#speed')).not.toHaveText('0 mph');
  await expect(page.locator('#objective')).not.toContainText('Checkpoint');

  // Pausing freezes it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const where = await state(page);
  await page.clock.runFor(600);
  expect((await state(page)).z).toBe(where.z);
  await captureMouse(page, 'Resume');

  // Backspace puts it back at the trailhead (where it may roll a little on the slope).
  expect(Math.hypot(where.x - trailhead.x, where.z - trailhead.z)).toBeGreaterThan(10);
  await page.keyboard.press('Backspace');
  await advanceTime(page, 800);
  const back = await state(page);
  expect(Math.hypot(back.x - trailhead.x, back.z - trailhead.z)).toBeLessThan(3);
  expect(errors).toEqual([]);
});
