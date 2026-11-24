import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

const sound = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { simulator: { audio: { state: { context: string; engine: string; engineFreq: number; engineGain: number; horn: boolean } } } })
        .simulator.audio.state,
  );

test('sound starts with Play, the modeled engine loads, the Maluch revs as it speeds up, and H sounds the horn', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  await expect.poll(async () => (await sound(page)).engine).toBe('modeled');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const idle = await sound(page);
  expect(idle.engineGain).toBeGreaterThan(0);
  await page.keyboard.down('w');
  await advanceTime(page, 2500);
  const revving = await sound(page);
  await page.keyboard.up('w');
  expect(revving.engineFreq).toBeGreaterThan(idle.engineFreq * 1.5);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).horn).toBe(true);
  await driveFor(page, ['Space'], 200);
});
