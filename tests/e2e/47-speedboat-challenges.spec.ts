import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, state, skipDrawing, drawNow } from './controls';

// Speedboat challenges (specs/47-speedboat-challenges.md): Grandma Dot and her sugar run.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  activities: import('../../src/gameplay/activities').Activities;
  app: import('playcanvas').AppBase;
};

test("Grandma Dot's sugar run: aboard the speedboat with the sacks and gates, and delivered", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Beside Grandma on her dock in Tiburon.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const g = activities.map.dot;
    game.travel({ x: g.x + Math.sin(g.yaw) * 1.8, z: g.z + Math.cos(g.yaw) * 1.8, yaw: g.yaw });
  });
  await advanceTime(page, 600);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Grandma Dot');
  await page.locator('#dialogue-choices button', { hasText: 'Sugar Run' }).click();
  await expect(page.locator('#dialogue-text')).toContainText('sugar');
  await page.locator('#dialogue-choices button', { hasText: "Let's go!" }).click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  await expect(page.locator('#mode')).toHaveText(/Speedboat/);
  await expect(page.locator('#objective')).toHaveText(/Grandma's Sugar Run · .* · sugar 100% · gate 1 \/ 5/);
  // Three sacks aboard, and the gates' buoys out on the water.
  const drawn = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      const count = (name: string) => app.root.find((e) => e.name === name && e.enabled).length;
      return { sacks: count('Sugar sack'), buoys: count('Gate buoy'), finish: count('Finish buoy') };
    });
  const at = await drawn();
  expect(at.sacks).toBe(3);
  expect(at.buoys).toBeGreaterThanOrEqual(10);
  expect(at.finish).toBeGreaterThan(6);
  // W gets her going.
  await driveFor(page, ['w'], 3000);
  expect((await state(page)).speed).toBeGreaterThan(5);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('sugar-run.png') });
  // Set her stopped by Grandma's dock: delivered, with the results card.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const t = activities.map.courses.find((c) => c.id === 'sugarRun')!.target!;
    game.boat!.place(game.world, t.x, t.z, 0);
  });
  await advanceTime(page, 600);
  await expect(page.locator('#challenge-card')).toBeVisible();
  await expect(page.locator('#challenge-card .title')).toHaveText("Grandma's Sugar Run · Delivered");
  await expect(page.locator('#challenge-card .parts')).toContainText('Sugar');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.challenges.sugarRun?.best ?? 0)).toBeGreaterThan(50);
  // The sacks go with the run.
  expect((await drawn()).sacks).toBe(0);
});
