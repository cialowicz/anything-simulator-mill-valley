import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
};

/** Talks to someone and says yes. */
async function agree(page: Page, speaker: string, yes: string) {
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText(speaker);
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const answer = page.locator('#dialogue-choices button', { hasText: yes });
    await ((await answer.count()) ? answer : page.locator('#dialogue-choices button').first()).click();
  }
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
}

/** Sets the car you drive down, stopped, at a point. */
async function parkAt(page: Page, at: { x: number; z: number }) {
  await page.evaluate((at) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    game.car!.place(world, at.x, at.z, 0);
  }, at);
  await advanceTime(page, 400);
}

test('drive a taxi fare for Lou: pick them up at the curb and drop them off for stars', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Lou at the gas station gives the job.
  const lou = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.lou);
  await page.evaluate((lou) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: lou.x + 1.5, z: lou.z, yaw: Math.PI / 2 });
  }, lou);
  await advanceTime(page, 600);
  await agree(page, 'Lou', "Let's roll!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Pick up your fare · .* · 1 \/ 5/);
  // Into the nearest car, then to the fare.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const car = game.vehicles
      .filter((v) => v.spec.kind === 'car' && !v.spec.bike && v.spec.seats > 1)
      .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
    Object.assign(w, game.entryPoint(car.id, -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const fare = await page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await parkAt(page, fare);
  await expect(page.locator('#objective')).toHaveText(/Drive your fare to .* · 1 \/ 5/);
  const drop = await page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await parkAt(page, drop);
  await expect(page.locator('#objective')).toHaveText(/Pick up your fare · .* · 2 \/ 5/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.taxi.runs)).toBe(1);
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal-errands')).toContainText('1 fare driven');
});
