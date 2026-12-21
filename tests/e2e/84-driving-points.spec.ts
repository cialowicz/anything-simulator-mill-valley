// Driving points (specs/84-driving-points.md): a slide on screen, chained until it's banked.
import { expect, test } from '@playwright/test';
import type { DrivingPoints } from '../../src/gameplay/driving-points';
import type { Simulation } from '../../src/gameplay/simulation';
import type { MillValley } from '../../src/world/map';
import { advanceTime, driveFor, openSettings, skipDrawing, startPlaying } from './controls';

type GamePage = { simulator: { game: Simulation; world: MillValley; points: { points: DrivingPoints } } };

test('sliding a car scores a chain on screen, banked once you drive on', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const box = page.locator('#points');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator, { lagunitas } = world;
    game.takeOut('rstron', lagunitas!.pitLane);
    const car = game.car!, p = lagunitas!.lap.at(700, 0);
    car.place(world, p.x, p.z, p.yaw);
    car.body.velocity = car.body.forward.scale(24);
    car.body.wake();
  });
  await driveFor(page, ['w'], 200);
  await expect(box).toBeHidden();
  // Nose swung 35° off the way it's going, as a flick leaves it.
  await page.evaluate(() => {
    const { body } = (window as unknown as GamePage).simulator.game.car!;
    const f = body.forward, r = body.right, v = Math.hypot(body.velocity.x, body.velocity.z);
    const c = Math.cos(0.6) * v, s = Math.sin(0.6) * v;
    body.velocity.x = f.x * c + r.x * s;
    body.velocity.z = f.z * c + r.z * s;
  });
  await driveFor(page, ['w', 'a'], 900);
  await expect(box).toBeVisible();
  await expect(box.locator('b')).toHaveText(/^Slide \d+$/);
  await expect(box.locator('strong')).toHaveText(/^[\d,]+/);
  // Straight on, slowing, until it's banked.
  await driveFor(page, ['s'], 1500);
  await expect
    .poll(async () => {
      await advanceTime(page, 250);
      return page.evaluate(() => (window as unknown as GamePage).simulator.points.points.total);
    })
    .toBeGreaterThan(0);
  await expect(box).toHaveAttribute('data-is', 'banked');
  await expect(box).toContainText('Best chain!');
  await advanceTime(page, 2500);
  await expect(box).toBeHidden();

  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByRole('tab', { name: 'Activities' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Driving points' })).toContainText(/Best chain [\d,]+/);
});
