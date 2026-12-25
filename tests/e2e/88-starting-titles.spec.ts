// What's just started, over the game (specs/88-starting-titles.md).
import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, skipDrawing, startPlaying, state } from './controls';
import type { Activities } from '../../src/gameplay/activities';
import type { Simulation } from '../../src/gameplay/simulation';

test('a pizza shift says so over the game, which goes on, and then the title goes', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  const title = page.locator('#start-title');
  // Nothing for being let into the game.
  await expect(title).toBeHidden();
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: { game: Simulation; activities: Activities } }).simulator;
    activities.finishTalk('gio', game, true, 0);
  });
  await advanceTime(page, 100);
  await expect(title.locator('strong')).toHaveText('The pizza shift');
  await expect(title.locator('span')).not.toBeEmpty();
  await expect(page.locator('#cut')).toBeHidden();
  const before = await state(page);
  expect(before.paused).toBe(false);
  await driveFor(page, ['w'], 500);
  const after = await state(page);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.3);
  // The page's own animations run by the real clock.
  await expect(title).toBeHidden({ timeout: 10_000 });
});
