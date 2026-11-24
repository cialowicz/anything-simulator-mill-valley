import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('start downtown and jump to each landmark from the pause menu', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await expect(page.locator('#location')).toHaveText(/Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/);
  for (const [place, label] of [
    ['Old Railroad Grade', /^Old Railroad Grade · /],
    ['Richardson Bay Airfield', /^Richardson Bay Airfield · /],
    ['Tam Valley Elementary', /· \d/],
    ['Stinson Beach', /^Stinson Beach · /],
    ['Muir Beach', /^Muir Beach · /],
    ['Sausalito', /^Sausalito · /],
    ['Downtown Mill Valley', /Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/],
  ] as const) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: place }).click();
    await captureMouse(page, 'Resume');
    await advanceTime(page, 240);
    await expect(page.locator('#location')).toHaveText(label);
    // A car waits nearby at every start.
    const car = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const w = game.walker;
      return Math.min(...game.vehicles.filter((e) => e.spec.kind === 'car' && !e.spec.bike).map((e) => Math.hypot(e.physics.body.position.x - w.x, e.physics.body.position.z - w.z)));
    });
    expect(car).toBeLessThan(40);
  }
  // The location panel also shows the time of day.
  await expect(page.locator('#location')).toHaveText(/ · \d{1,2}:\d\d (am|pm)$/);
  await expect(page.locator('#map')).toHaveAttribute('aria-label', /Local map, east -?\d+ m, north -?\d+ m/);
});
