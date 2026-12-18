import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state, skipDrawing } from './controls';

// Limit software-renderer pixel cost during the clock-driven control sequences.
test.use({ deviceScaleFactor: 0.5 });

test('start beside the Maluch, switch views, then drive the trail pickup with pause and reset', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName);
  await skipDrawing(page);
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
  // Give the pickup time to cover 10 m while still on the straight, before the crest.
  await driveFor(page, ['w'], 2500);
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

/** The camera's heading, and the glance and look the simulation holds. */
async function view(page: Page) {
  return page.evaluate(() => {
    const { game, cameraRig } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation; cameraRig: import('../../src/engine/camera').CameraRig } }).simulator;
    const f = cameraRig.camera.forward;
    return { heading: Math.atan2(-f.x, -f.z), yaw: game.active.yaw, lookYaw: game.lookYaw, glancing: game.glancing };
  });
}
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// specs/01-browser-prototype.md#camera-and-mouse
test('holding the right button glances around on foot and driving, and lets go back to ahead', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 160);

  for (const where of ['foot', 'car'] as const) {
    if (where === 'car') {
      await page.keyboard.press('e');
      await advanceTime(page, 400);
      await expect(page.locator('#mode')).toContainText('Maluch');
    }
    const before = await view(page);
    await page.mouse.down({ button: 'right' });
    await advanceTime(page, 50);
    await look(page, 400, 0);
    await advanceTime(page, 50);
    const glancing = await view(page);
    expect(glancing.glancing).toBe(true);
    // The view turned well round; you, the car and its cabin look did not.
    expect(turned(glancing.heading, before.heading)).toBeGreaterThan(0.6);
    expect(turned(glancing.yaw, before.yaw)).toBeLessThan(0.02);
    expect(glancing.lookYaw).toBe(before.lookYaw);
    await page.mouse.up({ button: 'right' });
    await advanceTime(page, 600);
    const after = await view(page);
    expect(after.glancing).toBe(false);
    expect(turned(after.heading, before.heading)).toBeLessThan(0.1);
  }
  expect(errors).toEqual([]);
});

test('desktop hints keep shortcuts with their actions and refresh when driving', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 200);
  const bar = page.locator('#keys');
  await expect(bar.locator('kbd').first()).toHaveText('WASD');
  await expect(bar.locator('> span').filter({ hasText: 'Space jump' })).toHaveCount(1);
  expect(await bar.evaluate((el) => {
    const bounds = el.getBoundingClientRect();
    const hints = Array.from(el.children, (hint) => hint.getBoundingClientRect());
    return bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight &&
      new Set(hints.map((h) => h.top)).size <= 2 && hints.every((h) => h.height === hints[0].height);
  })).toBe(true);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(bar.locator('kbd').first()).toHaveText('W');
  await expect(bar).toContainText('Space handbrake');
});
