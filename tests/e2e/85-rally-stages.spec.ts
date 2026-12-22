// Rally stages (specs/85-rally-stages.md): to one from the Activities tab, its start, its pace
// notes and its first checkpoint.
import { expect, test, type Page } from '@playwright/test';
import type { Activities } from '../../src/gameplay/activities';
import type { Simulation } from '../../src/gameplay/simulation';
import type { MillValley } from '../../src/world/map';
import { advanceTime, driveFor, openSettings, skipDrawing, startPlaying, state } from './controls';

type GamePage = { simulator: { game: Simulation; world: MillValley; activities: Activities } };

/** Puts the car on the Rock Spring stage, `along` m from its start, stopped and facing down it. */
const put = (page: Page, along: number) =>
  page.evaluate((along) => {
    const { game, world, activities } = (window as unknown as GamePage).simulator;
    const { points } = activities.map.trials.find((t) => t.id === 'rockspring')!;
    let i = 1, left = along;
    for (; i < points.length - 1; i++) {
      const step = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      if (step >= left) break;
      left -= step;
    }
    const a = points[i - 1], b = points[i], t = left / Math.hypot(b.x - a.x, b.z - a.z);
    game.car!.place(world, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, Math.atan2(a.x - b.x, a.z - b.z));
    game.car!.body.wake();
  }, along);

test('a rally stage starts from the Activities tab’s car, calls its bends and splits at its checkpoints', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Rock Spring Drop' });
  await expect(row).toContainText('Not raced');
  await row.getByRole('button', { name: 'Go' }).click();
  await advanceTime(page, 1200);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('trial-rockspring-car');

  // Into the gate, E, and the countdown runs.
  const pace = page.locator('#pace');
  await expect(pace).toBeHidden();
  await put(page, 4);
  await advanceTime(page, 500);
  await expect(page.locator('#prompt')).toHaveText('E · Race Rock Spring Drop');
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  await expect(page.locator('#objective')).toContainText('Rock Spring Drop · get ready');
  await expect(page.locator('#countdown')).toHaveText('3');
  await advanceTime(page, 3000);
  await expect(page.locator('#objective')).toContainText('Rock Spring Drop · 0:0');
  await expect(pace.locator('strong')).toHaveText(/^(Hairpin )?(Left|Right|left|right)( [1-6])?$/);
  await driveFor(page, ['w'], 1500);
  await expect(pace).toBeVisible();

  // Further down, other bends are called, with how far off they are. (It looks for you near where you were.)
  await put(page, 120);
  await advanceTime(page, 400);
  await expect(pace.locator('b')).toHaveText('Now');
  await put(page, 170);
  await advanceTime(page, 400);
  await expect(pace.locator('b')).toHaveText(/ft$/);
  const gate = await page.evaluate(() => {
    const { map } = (window as unknown as GamePage).simulator.activities;
    const s = map.trials.find((t) => t.id === 'rockspring')!;
    return s.length / s.gates.length;
  });
  await put(page, gate);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('checkpoint 2 / ');

  // Delete goes back to the start, and X twice ends it, notes and all.
  await page.keyboard.press('Backspace');
  await advanceTime(page, 500);
  await expect(page.locator('#objective')).toContainText('get ready');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('x');
  await advanceTime(page, 400);
  await expect(pace).toBeHidden();
});
