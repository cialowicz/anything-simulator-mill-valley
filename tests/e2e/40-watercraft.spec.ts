import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation };

/** Fast-travels to a marina and climbs aboard one of its boats from the dock. */
async function board(page: import('@playwright/test').Page, marina: string, model: string) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: marina }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const id = await page.evaluate((model) => {
    const game = (window as unknown as { simulator: Sim }).simulator.game;
    const boat = game.vehicles.find((e) => e.model === model && e.id.startsWith('marina-'))!;
    // On the dock beside it, or in the water if the dock's on its other side.
    const doors = [-1, 1].map((side) => game.entryPoint(boat.id, side));
    const door = doors.find((d) => d.y > game.world.waterLevel) ?? doors[0];
    Object.assign(game.walker, { ...door, y: Math.max(door.y, game.world.waterLevel - 1.25) });
    return boat.id;
  }, model);
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe(id);
}

test('take a bowrider out from the marina: W speeds it over the water, and E at speed is a swim', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await board(page, 'Schoonmaker Point Marina', 'runabout');
  await expect(page.locator('#mode')).toHaveText('Bowrider');
  await expect(page.locator('#activity')).toHaveText('Boating');
  // Throttle up and away from the dock.
  await driveFor(page, ['w'], 4000);
  const speed = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.boat!.speed);
  expect(speed).toBeGreaterThan(6);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.boat!.afloat)).toBe(true);
  await expect(page.locator('#speed')).toHaveText(/^[1-9]\d* mph$/);
  await expect(page.locator('#details')).toContainText('condition');
  await page.screenshot({ path: test.info().outputPath('bowrider.png') });
  // Over the side while it's moving: into the water, swimming.
  await page.keyboard.down('w');
  await advanceTime(page, 100);
  await page.keyboard.press('e');
  await page.keyboard.up('w');
  await advanceTime(page, 2500);
  const after = await page.evaluate(() => ({ mode: (window as unknown as { simulator: Sim }).simulator.game.mode, swimming: (window as unknown as { simulator: Sim }).simulator.game.walker.swimming }));
  expect(after).toEqual({ mode: 'foot', swimming: true });
});

test('the sailboat shows its sail power and the wind, and hauls its sail in on W', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await board(page, 'Clipper Yacht Harbor', 'sloop');
  await expect(page.locator('#mode')).toHaveText('Sailboat');
  await expect(page.locator('#details')).toContainText('Sail 0%');
  await expect(page.locator('#details')).toContainText('Wind');
  await driveFor(page, ['w'], 1000);
  await advanceTime(page, 200);
  await expect(page.locator('#details')).toContainText(/Sail [3-6]\d%/);
  await page.screenshot({ path: test.info().outputPath('sailboat.png') });
});
